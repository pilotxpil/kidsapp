/** Sticker swaps between siblings: one spare for one spare of the same rarity, when both agree. */
import {
  STICKER_BY_ID,
  STICKER_GOLD_COUNT,
  STICKER_SETS,
  TRADE_DAYS,
  TRADE_MAX_OPEN,
  isSpareSticker,
  openStickerVolume,
  type FamilyKid,
  type StickerDrop,
  type StickerTrade as TradePayload,
  type TradeOptions,
  type TradeSticker,
} from '@kidsapp/shared';
import { User, type IUser } from '../models/User';
import { KidAlbum, type IKidAlbum } from '../models/KidPlay';
import { StickerTrade, type IStickerTrade } from '../models/FamilyPlay';
import { familyKids, isId } from './siblings';
import { settleSticker } from './stickers';
import { pushToUsers } from './push';

type Fail = { ok: false; error: string };
type Counts = Map<string, number>;

const cutoff = () => new Date(Date.now() - TRADE_DAYS * 86400_000);
const isOpen = (t: IStickerTrade) => t.status === 'pending' && t.createdAt >= cutoff();
const setById = new Map(STICKER_SETS.map((s) => [s.id, s]));

/** A kid can only get stickers of albums that are already open for them. */
function canReceive(stickerId: string, counts: Counts): boolean {
  const set = setById.get(STICKER_BY_ID[stickerId]?.setId ?? '');
  if (!set) return false;
  return !!set.event || set.volume <= openStickerVolume((id) => (counts.get(id) ?? 0) > 0);
}

function card(id: string, owner: Counts, other: Counts): TradeSticker {
  const st = STICKER_BY_ID[id]!;
  return { id, emoji: st.emoji, name: st.name, rarity: st.rarity, count: owner.get(id) ?? 0, isNew: !(other.get(id) ?? 0) };
}

const spares = (owner: Counts, other: Counts): TradeSticker[] =>
  [...owner]
    .filter(([id, n]) => STICKER_BY_ID[id] && isSpareSticker(n, STICKER_GOLD_COUNT) && canReceive(id, other))
    .map(([id]) => card(id, owner, other))
    .sort((a, b) => Number(b.isNew) - Number(a.isNew));

const countsOf = async (kidId: IUser['_id'] | string): Promise<Counts> => (await KidAlbum.findOne({ kidId }))?.stickers ?? new Map();

export async function tradeOptions(kid: IUser, otherId: unknown): Promise<Fail | ({ ok: true } & TradeOptions)> {
  const { cards } = await familyKids(kid.familyId);
  const other = isId(otherId) && otherId !== String(kid._id) ? cards.get(otherId) : undefined;
  if (!other) return { ok: false, error: 'הילד לא נמצא' };
  const [mine, theirs] = await Promise.all([countsOf(kid._id), countsOf(other.kidId)]);
  // What they want back must be new to them, otherwise there is no point.
  return { ok: true, kid: other, mine: spares(mine, theirs), theirs: spares(theirs, mine).filter((s) => s.isNew) };
}

export async function offerTrade(kid: IUser, body: unknown): Promise<Fail | { ok: true }> {
  const raw = (body ?? {}) as Record<string, unknown>;
  const options = await tradeOptions(kid, raw.to);
  if (!options.ok) return options;
  const give = options.mine.find((s) => s.id === raw.give);
  const want = options.theirs.find((s) => s.id === raw.want);
  if (!give || !want) return { ok: false, error: 'אפשר להחליף רק מדבקות כפולות' };
  if (give.rarity !== want.rarity) return { ok: false, error: 'מחליפים רק מדבקות מאותה נדירות' };
  const open = await StickerTrade.find({ fromId: kid._id, status: 'pending', createdAt: { $gte: cutoff() } });
  if (open.length >= TRADE_MAX_OPEN) return { ok: false, error: 'יש כבר 3 הצעות שמחכות לתשובה' };
  if (open.some((t) => String(t.toId) === raw.to && t.give === give.id && t.want === want.id)) return { ok: false, error: 'ההצעה הזאת כבר נשלחה' };
  await StickerTrade.create({ familyId: kid.familyId, fromId: kid._id, toId: options.kid.kidId, give: give.id, want: want.id });
  pushToUsers([options.kid.kidId], {
    title: `${kid.displayName} רוצה להחליף מדבקות! 🔄`,
    body: `${give.emoji} ${give.name} תמורת ${want.emoji} ${want.name}`,
    data: { type: 'trade_offer' },
  });
  return { ok: true };
}

export async function listTrades(kid: IUser, cards: Map<string, FamilyKid>): Promise<TradePayload[]> {
  const list = await StickerTrade.find({
    familyId: kid.familyId,
    $or: [{ fromId: kid._id }, { toId: kid._id }],
    status: { $in: ['pending', 'done'] },
    createdAt: { $gte: cutoff() },
  })
    .sort({ createdAt: -1 })
    .limit(12);
  if (!list.length) return [];
  const albums = await KidAlbum.find({ familyId: kid.familyId });
  const counts = (id: unknown): Counts => albums.find((a) => String(a.kidId) === String(id))?.stickers ?? new Map();
  return list.flatMap((t) => {
    const from = cards.get(String(t.fromId));
    const to = cards.get(String(t.toId));
    if (!from || !to || !STICKER_BY_ID[t.give] || !STICKER_BY_ID[t.want]) return [];
    const [a, b] = [counts(t.fromId), counts(t.toId)];
    return [{ id: String(t._id), from, to, give: card(t.give, a, b), want: card(t.want, b, a), status: t.status, createdAt: t.createdAt.toISOString() }];
  });
}

export const tradesWaiting = (kid: IUser) =>
  StickerTrade.countDocuments({ familyId: kid.familyId, toId: kid._id, status: 'pending', createdAt: { $gte: cutoff() } });

/** Take one spare and add the other sticker, only if the spare is still a spare. */
async function swap(kidId: IUser['_id'], out: string, into: string): Promise<IKidAlbum | null> {
  return KidAlbum.findOneAndUpdate(
    { kidId, [`stickers.${out}`]: { $gte: 2, $ne: STICKER_GOLD_COUNT } },
    { $inc: { [`stickers.${out}`]: -1, [`stickers.${into}`]: 1 } },
    { new: false }
  );
}

export async function answerTrade(kid: IUser, id: unknown, action: unknown): Promise<Fail | { ok: true; sticker?: StickerDrop }> {
  const t = isId(id) ? await StickerTrade.findOne({ _id: id, familyId: kid.familyId }) : null;
  const mine = t && String(t.fromId) === String(kid._id);
  const forMe = t && String(t.toId) === String(kid._id);
  if (!t || !isOpen(t) || (!mine && !forMe)) return { ok: false, error: 'ההצעה הזאת כבר לא פתוחה' };
  if (action === 'cancel' || action === 'decline') {
    if ((action === 'cancel') !== !!mine) return { ok: false, error: 'אי אפשר לעשות את זה' };
    await StickerTrade.updateOne({ _id: t._id, status: 'pending' }, { $set: { status: action === 'cancel' ? 'cancelled' : 'declined' } });
    return { ok: true };
  }
  if (action !== 'accept' || !forMe) return { ok: false, error: 'אי אפשר לעשות את זה' };

  // Claim the offer first, so two taps can't run it twice.
  const claimed = await StickerTrade.findOneAndUpdate({ _id: t._id, status: 'pending' }, { $set: { status: 'done' } });
  if (!claimed) return { ok: false, error: 'ההצעה הזאת כבר לא פתוחה' };
  const undo = async (): Promise<Fail> => {
    await StickerTrade.updateOne({ _id: t._id }, { $set: { status: 'cancelled' } });
    return { ok: false, error: 'למישהו מכם כבר אין את המדבקה הזאת כפולה' };
  };
  const giver = await User.findOne({ _id: t.fromId, familyId: kid.familyId, role: 'kid' });
  if (!giver) return undo();
  const beforeA = await swap(giver._id, t.give, t.want);
  if (!beforeA) return undo();
  const beforeB = await swap(kid._id, t.want, t.give);
  if (!beforeB) {
    await KidAlbum.updateOne({ kidId: giver._id }, { $inc: { [`stickers.${t.give}`]: 1, [`stickers.${t.want}`]: -1 } });
    return undo();
  }
  await settleSticker(giver, t.want, beforeA);
  const sticker = await settleSticker(kid, t.give, beforeB);
  const got = STICKER_BY_ID[t.want]!;
  pushToUsers([String(giver._id)], {
    title: 'ההחלפה הצליחה! 🔄',
    body: `${kid.displayName} הסכים. ${got.emoji} ${got.name} מחכה לך באלבום.`,
    data: { type: 'trade_done' },
  });
  return { ok: true, sticker };
}
