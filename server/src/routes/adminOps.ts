/**
 * Operator console: families, users, data problems and messages. Mounted by routes/admin.ts at
 * /admin/api/ops after the ADMIN_TOKEN check, so every handler here is already authenticated.
 * Growth numbers live in GET /admin/api/metrics (services/metrics.ts); this router is about
 * looking up a family and fixing things for it.
 *
 *   GET    /system                       config flags, DB size, error counts
 *   GET    /errors   DELETE /errors      recent server errors and warnings (in memory)
 *   GET    /log?familyId                 admin audit log
 *   GET    /families?q&plan&sort&page    search and list
 *   GET    /families/:id                 everything about one family
 *   PATCH  /families/:id                 { name?, plan?, premiumUntil? }
 *   POST   /families/:id/invite-code     issue a new family code
 *   POST   /families/:id/billing-refresh re-read the Google Play subscription
 *   POST   /families/:id/push            { audience, title, body }
 *   DELETE /families/:id                 { confirmName }
 *   PATCH  /users/:id                    parent { displayName?, email? } · kid { displayName?, grade? }
 *   POST   /users/:id/password           parent { password }
 *   POST   /users/:id/pin                kid { pin }
 *   POST   /users/:id/points             kid { amount, reason, notify? }
 *   DELETE /users/:id
 *   GET    /checks   POST /checks/:id/fix   data consistency checks
 *   POST   /broadcast                    { audience, title, body, send? }
 *
 * Every change writes an AdminLog row. Responses never include password/PIN hashes or purchase tokens.
 */
import fs from 'fs';
import os from 'os';
import bcrypt from 'bcryptjs';
import express, { Request, Response, NextFunction } from 'express';
import mongoose, { Types } from 'mongoose';
import { MIN_PASSWORD_LENGTH, type PushNotificationType } from '@kidsapp/shared';
import { Family } from '../models/Family';
import { User, type IUser } from '../models/User';
import { AdminLog } from '../models/AdminLog';
import { PushToken } from '../models/PushToken';
import { PointTransaction } from '../models/PointTransaction';
import { Task } from '../models/Task';
import { TaskCompletion } from '../models/TaskCompletion';
import { TaskTemplate } from '../models/TaskTemplate';
import { Reward } from '../models/Reward';
import { Redemption } from '../models/Redemption';
import { DailyWordClaim } from '../models/DailyWordClaim';
import { DailyRiddleClaim } from '../models/DailyRiddleClaim';
import { ShopDailyDeal } from '../models/ShopDailyDeal';
import { FamilyChallenge } from '../models/FamilyChallenge';
import { FamilyLearningPack } from '../models/FamilyLearningPack';
import { FamilyHiddenLearningPack } from '../models/FamilyHiddenLearningPack';
import { LearningAssignment } from '../models/LearningAssignment';
import { LearningPackSettings } from '../models/LearningPackSettings';
import { LearningProgress } from '../models/LearningProgress';
import { KidAlbum, KidPet, WordGame, DailyLesson, WelcomeQuest } from '../models/KidPlay';
import { BossWeek, Duel, FamilyRiddle, StickerTrade } from '../models/FamilyPlay';
import { isFamilyPremium } from '../services/entitlements';
import { deleteFamilyData, deleteKidData, deleteParentAccount } from '../services/accountDeletion';
import { awardPoints, deductPoints } from '../services/gamification';
import { notifyUsers, pushBonusAwarded, type PushPayload } from '../services/push';
import { isMailerConfigured } from '../services/mailer';
import { playBillingConfigured, refreshPlayFamily } from '../services/playBilling';
import { clearServerLogs, countServerErrorsSince, recentServerLogs, serverStartedAt } from '../services/serverLog';
import { generateUniqueInviteCode } from '../utils/inviteCode';

const router = express.Router();

const wrap =
  (fn: (req: Request, res: Response) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) =>
    fn(req, res).catch(next);

const DAY = 24 * 60 * 60 * 1000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PAGE_SIZE = 30;

class AdminError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function objectId(raw: unknown): Types.ObjectId {
  const s = String(raw ?? '');
  if (!Types.ObjectId.isValid(s) || String(new Types.ObjectId(s)) !== s) throw new AdminError('מזהה לא תקין');
  return new Types.ObjectId(s);
}

function text(raw: unknown, label: string, max: number, min = 1): string {
  const s = String(raw ?? '').trim();
  if (s.length < min) throw new AdminError(`חסר ${label}`);
  if (s.length > max) throw new AdminError(`${label} ארוך מדי (עד ${max} תווים)`);
  return s;
}

async function audit(
  req: Request,
  action: string,
  summary: string,
  refs: { familyId?: Types.ObjectId | string; userId?: Types.ObjectId | string } = {}
) {
  try {
    await AdminLog.create({ action, summary, ...refs, ip: req.ip });
  } catch (err) {
    console.error('[admin] audit log write failed', err);
  }
}

const iso = (d?: Date | null) => (d ? new Date(d).toISOString() : null);

/** Plan as the app sees it today: an ended manual/Play premium counts as 'expired'. */
function planState(f: { plan?: string; premiumUntil?: Date | null }): 'free' | 'premium' | 'founder' | 'expired' {
  if (f.plan === 'founder') return 'founder';
  if (f.plan === 'premium') return isFamilyPremium(f as never) ? 'premium' : 'expired';
  return 'free';
}

// ─── system ──────────────────────────────────────────────────────────────────────────────

router.get('/system', wrap(async (_req: Request, res: Response) => {
  const db = mongoose.connection.db;
  let storage: Record<string, number> | null = null;
  const collections: Array<{ name: string; count: number; sizeMb: number | null }> = [];
  if (db) {
    try {
      const s = await db.stats();
      storage = {
        dataMb: +(s.dataSize / 1e6).toFixed(1),
        storageMb: +(s.storageSize / 1e6).toFixed(1),
        indexMb: +(s.indexSize / 1e6).toFixed(1),
        objects: s.objects,
      };
    } catch {
      storage = null;
    }
    const list = await db.listCollections({}, { nameOnly: true }).toArray();
    for (const { name } of list) {
      if (name.startsWith('system.')) continue;
      const coll = db.collection(name);
      let sizeMb: number | null = null;
      try {
        const [st] = await coll.aggregate([{ $collStats: { storageStats: {} } }]).toArray();
        sizeMb = st?.storageStats?.size != null ? +(st.storageStats.size / 1e6).toFixed(2) : null;
      } catch {
        sizeMb = null;
      }
      collections.push({ name, count: await coll.estimatedDocumentCount(), sizeMb });
    }
    collections.sort((a, b) => (b.sizeMb ?? 0) - (a.sizeMb ?? 0) || b.count - a.count);
  }

  let builtAt: string | null = null;
  try {
    builtAt = fs.statSync(__filename).mtime.toISOString();
  } catch {
    builtAt = null;
  }

  const mem = process.memoryUsage();
  res.json({
    process: {
      startedAt: serverStartedAt.toISOString(),
      uptimeSec: Math.round(process.uptime()),
      node: process.version,
      env: process.env.NODE_ENV || 'development',
      builtAt,
      rssMb: Math.round(mem.rss / 1e6),
      heapMb: Math.round(mem.heapUsed / 1e6),
      hostFreeMb: Math.round(os.freemem() / 1e6),
      hostTotalMb: Math.round(os.totalmem() / 1e6),
      load: os.loadavg().map((n) => +n.toFixed(2)),
    },
    db: {
      name: mongoose.connection.name,
      connected: mongoose.connection.readyState === 1,
      storage,
      collections,
    },
    config: {
      pushDisabled: process.env.PUSH_DISABLED === 'true',
      cronDisabled: process.env.CRON_DISABLED === 'true',
      mailer: isMailerConfigured(),
      playBilling: playBillingConfigured(),
      googleSignIn: Boolean(process.env.GOOGLE_WEB_CLIENT_ID),
      storeVersionAndroid: process.env.STORE_VERSION_ANDROID || null,
      storeVersionIos: process.env.STORE_VERSION_IOS || null,
    },
    errors: {
      last24h: countServerErrorsSince(new Date(Date.now() - DAY)),
      lastHour: countServerErrorsSince(new Date(Date.now() - 60 * 60 * 1000)),
    },
  });
}));

router.get('/errors', (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ startedAt: serverStartedAt.toISOString(), items: recentServerLogs() });
});

router.delete('/errors', wrap(async (req: Request, res: Response) => {
  clearServerLogs();
  await audit(req, 'errors.clear', 'ניקוי רשימת השגיאות');
  res.json({ ok: true });
}));

router.get('/log', wrap(async (req: Request, res: Response) => {
  const filter: Record<string, unknown> = {};
  if (req.query.familyId) filter.familyId = objectId(req.query.familyId);
  const rows = await AdminLog.find(filter).sort({ createdAt: -1 }).limit(300).lean();
  res.json({
    items: rows.map((r) => ({
      id: String(r._id),
      at: iso(r.createdAt),
      action: r.action,
      summary: r.summary,
      familyId: r.familyId ? String(r.familyId) : null,
      ip: r.ip ?? null,
    })),
  });
}));

// ─── families ────────────────────────────────────────────────────────────────────────────

type MemberRow = { role: 'parent' | 'kid'; displayName: string; email?: string; username?: string };
type FamilyAgg = {
  _id: Types.ObjectId;
  parents: number;
  kids: number;
  lastLogin: Date | null;
  lastActive: string | null;
  members: MemberRow[];
};

router.get('/families', wrap(async (req: Request, res: Response) => {
  const q = String(req.query.q ?? '').trim().slice(0, 80);
  const planFilter = String(req.query.plan ?? '');
  const sort = String(req.query.sort ?? 'new');
  const page = Math.max(1, parseInt(String(req.query.page ?? '1'), 10) || 1);

  let familyFilter: Record<string, unknown> = {};
  if (q) {
    const rx = new RegExp(escapeRegex(q), 'i');
    const isId = Types.ObjectId.isValid(q) && q.length === 24;
    const users = await User.find({
      $or: [{ email: rx }, { displayName: rx }, { username: rx }, ...(isId ? [{ _id: q }] : [])],
    })
      .select('familyId')
      .limit(500)
      .lean();
    familyFilter = {
      $or: [
        { name: rx },
        { inviteCode: q.replace(/\s/g, '') },
        { _id: { $in: users.map((u) => u.familyId) } },
        ...(isId ? [{ _id: q }] : []),
      ],
    };
  }

  const families = await Family.find(familyFilter)
    .select('name inviteCode plan premiumUntil premiumWillRenew billingSource createdAt')
    .lean();
  const ids = families.map((f) => f._id);
  const agg = await User.aggregate<FamilyAgg>([
    { $match: { familyId: { $in: ids } } },
    {
      $group: {
        _id: '$familyId',
        parents: { $sum: { $cond: [{ $eq: ['$role', 'parent'] }, 1, 0] } },
        kids: { $sum: { $cond: [{ $eq: ['$role', 'kid'] }, 1, 0] } },
        lastLogin: { $max: '$lastLoginAt' },
        lastActive: { $max: '$lastActiveDate' },
        members: { $push: { role: '$role', displayName: '$displayName', email: '$email', username: '$username' } },
      },
    },
  ]);
  const byFamily = new Map(agg.map((a) => [String(a._id), a]));

  let rows = families.map((f) => {
    const a = byFamily.get(String(f._id));
    const login = a?.lastLogin ? new Date(a.lastLogin).toISOString() : '';
    const active = a?.lastActive ? `${a.lastActive}T00:00:00.000Z` : '';
    const lastSeen = login > active ? login : active;
    const members = a?.members ?? [];
    return {
      id: String(f._id),
      name: f.name,
      inviteCode: f.inviteCode ?? null,
      plan: planState(f),
      billingSource: f.billingSource ?? null,
      premiumUntil: iso(f.premiumUntil),
      createdAt: iso(f.createdAt),
      parents: a?.parents ?? 0,
      kids: a?.kids ?? 0,
      lastSeen: lastSeen || null,
      parentEmails: members.filter((m) => m.role === 'parent').map((m) => m.email || m.displayName).slice(0, 2),
      kidNames: members.filter((m) => m.role === 'kid').map((m) => m.displayName).slice(0, 6),
    };
  });

  if (planFilter === 'play') rows = rows.filter((r) => r.billingSource === 'play' && r.plan === 'premium');
  else if (planFilter === 'noKids') rows = rows.filter((r) => r.kids === 0);
  else if (planFilter === 'noParents') rows = rows.filter((r) => r.parents === 0);
  else if (['free', 'premium', 'founder', 'expired'].includes(planFilter)) rows = rows.filter((r) => r.plan === planFilter);

  const by = <T,>(key: (r: (typeof rows)[number]) => T, dir: 1 | -1) =>
    rows.sort((a, b) => {
      const x = key(a), y = key(b);
      return x === y ? 0 : (x > y ? 1 : -1) * dir;
    });
  if (sort === 'old') by((r) => r.createdAt ?? '', 1);
  else if (sort === 'active') by((r) => r.lastSeen ?? '', -1);
  else if (sort === 'idle') by((r) => r.lastSeen ?? '', 1);
  else if (sort === 'kids') by((r) => r.kids, -1);
  else if (sort === 'name') rows.sort((a, b) => a.name.localeCompare(b.name, 'he'));
  else by((r) => r.createdAt ?? '', -1);

  const total = rows.length;
  res.json({ total, page, pageSize: PAGE_SIZE, items: rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE) });
}));

async function loadFamily(id: Types.ObjectId) {
  const family = await Family.findById(id);
  if (!family) throw new AdminError('המשפחה לא נמצאה', 404);
  return family;
}

router.get('/families/:id', wrap(async (req: Request, res: Response) => {
  const fid = objectId(req.params.id);
  const family = await Family.findById(fid).select('+playPurchaseToken').lean();
  if (!family) throw new AdminError('המשפחה לא נמצאה', 404);

  const users = await User.find({ familyId: fid })
    .select(
      'role displayName avatar email googleId username grade points level xp streak lastActiveDate learningStreak ' +
        'lastLoginAt createdAt acceptedTermsAt badges uiTheme passwordHash pinHash passwordResetExpires passwordResetAttempts playSettings'
    )
    .lean();
  const userIds = users.map((u) => u._id);

  const [tokens, lastTx, pets, recent, counts, log] = await Promise.all([
    PushToken.find({ userId: { $in: userIds } }).select('userId platform updatedAt').lean(),
    PointTransaction.aggregate<{ _id: Types.ObjectId; at: Date; n: number }>([
      { $match: { familyId: fid } },
      { $group: { _id: '$kidId', at: { $max: '$createdAt' }, n: { $sum: 1 } } },
    ]),
    KidPet.find({ familyId: fid }).select('kidId name xp').lean(),
    PointTransaction.find({ familyId: fid }).sort({ createdAt: -1 }).limit(40).lean(),
    Promise.all([
      Task.countDocuments({ familyId: fid, isActive: true }),
      TaskCompletion.countDocuments({ familyId: fid, status: 'pending' }),
      TaskCompletion.countDocuments({ familyId: fid, status: 'approved' }),
      Reward.countDocuments({ familyId: fid, isActive: true }),
      Redemption.countDocuments({ familyId: fid, status: 'pending' }),
      FamilyLearningPack.countDocuments({ familyId: fid }),
      LearningAssignment.countDocuments({ familyId: fid }),
      LearningProgress.countDocuments({ familyId: fid, completedAt: { $exists: true } }),
    ]),
    AdminLog.find({ familyId: fid }).sort({ createdAt: -1 }).limit(30).lean(),
  ]);

  const devicesBy = new Map<string, Array<{ platform: string; updatedAt: string | null }>>();
  for (const t of tokens) {
    const k = String(t.userId);
    if (!devicesBy.has(k)) devicesBy.set(k, []);
    devicesBy.get(k)!.push({ platform: t.platform, updatedAt: iso(t.updatedAt) });
  }
  const txBy = new Map(lastTx.map((t) => [String(t._id), t]));
  const petBy = new Map(pets.map((p) => [String(p.kidId), p]));
  const nameBy = new Map(users.map((u) => [String(u._id), u.displayName]));

  const parents = users
    .filter((u) => u.role === 'parent')
    .map((u) => ({
      id: String(u._id),
      displayName: u.displayName,
      avatar: u.avatar,
      email: u.email ?? null,
      hasPassword: Boolean(u.passwordHash),
      google: Boolean(u.googleId),
      lastLoginAt: iso(u.lastLoginAt),
      createdAt: iso(u.createdAt),
      acceptedTermsAt: iso(u.acceptedTermsAt),
      resetPending: Boolean(u.passwordResetExpires && u.passwordResetExpires > new Date()),
      resetAttempts: u.passwordResetAttempts ?? 0,
      devices: devicesBy.get(String(u._id)) ?? [],
    }));
  const kids = users
    .filter((u) => u.role === 'kid')
    .map((u) => {
      const tx = txBy.get(String(u._id));
      const pet = petBy.get(String(u._id));
      return {
        id: String(u._id),
        displayName: u.displayName,
        avatar: u.avatar,
        username: u.username ?? null,
        grade: u.grade ?? null,
        points: u.points,
        level: u.level,
        xp: u.xp,
        streak: u.streak,
        learningStreak: u.learningStreak ?? 0,
        badges: u.badges?.length ?? 0,
        theme: u.uiTheme ?? null,
        hasPin: Boolean(u.pinHash),
        lastActiveDate: u.lastActiveDate ?? null,
        lastEarnedAt: iso(tx?.at),
        transactions: tx?.n ?? 0,
        pet: pet ? { name: pet.name, xp: pet.xp } : null,
        createdAt: iso(u.createdAt),
        devices: devicesBy.get(String(u._id)) ?? [],
      };
    });

  const [activeTasks, pendingTasks, approvedTasks, activeRewards, pendingRedemptions, customPacks, assignments, packsDone] = counts;
  res.json({
    family: {
      id: String(family._id),
      name: family.name,
      inviteCode: family.inviteCode ?? null,
      createdAt: iso(family.createdAt),
      plan: family.plan ?? null,
      planState: planState(family),
      premiumUntil: iso(family.premiumUntil),
      premiumWillRenew: family.premiumWillRenew ?? null,
      billingSource: family.billingSource ?? null,
      billingProductId: family.billingProductId ?? null,
      billingUpdatedAt: iso(family.billingUpdatedAt),
      hasPlayPurchase: Boolean(family.playPurchaseToken),
      kidReminderAt: iso(family.kidReminderAt),
      parentIds: (family.parentIds ?? []).map(String),
      signup: family.signup ?? null,
    },
    parents,
    kids,
    counts: { activeTasks, pendingTasks, approvedTasks, activeRewards, pendingRedemptions, customPacks, assignments, packsDone },
    recent: recent.map((t) => ({
      at: iso(t.createdAt),
      kid: nameBy.get(String(t.kidId)) ?? '—',
      amount: t.amount,
      type: t.type,
      description: t.description,
    })),
    log: log.map((r) => ({ at: iso(r.createdAt), action: r.action, summary: r.summary })),
    playBillingConfigured: playBillingConfigured(),
  });
}));

router.patch('/families/:id', wrap(async (req: Request, res: Response) => {
  const fid = objectId(req.params.id);
  const family = await loadFamily(fid);
  const body = (req.body ?? {}) as { name?: unknown; plan?: unknown; premiumUntil?: unknown };
  const changes: string[] = [];

  if (body.name !== undefined) {
    const name = text(body.name, 'שם משפחה', 60);
    if (name !== family.name) {
      changes.push(`שם: "${family.name}" ← "${name}"`);
      family.name = name;
    }
  }

  if (body.plan !== undefined) {
    const plan = String(body.plan);
    const before = `${planState(family)}${family.premiumUntil ? ' עד ' + family.premiumUntil.toISOString().slice(0, 10) : ''}`;
    if (plan === 'premium') {
      let until: Date | undefined;
      if (body.premiumUntil) {
        until = new Date(String(body.premiumUntil));
        if (Number.isNaN(until.getTime())) throw new AdminError('תאריך לא תקין');
        if (until.getTime() <= Date.now()) throw new AdminError('תאריך הסיום חייב להיות בעתיד');
      }
      family.plan = 'premium';
      family.billingSource = 'manual';
      family.premiumUntil = until;
      family.premiumWillRenew = undefined;
    } else if (plan === 'founder') {
      family.plan = 'founder';
      family.billingSource = 'founder';
      family.premiumUntil = undefined;
      family.premiumWillRenew = undefined;
    } else if (plan === 'free') {
      family.plan = 'free';
      // No billing source, so a later Google Play purchase can switch premium on again.
      family.billingSource = undefined;
      family.premiumUntil = undefined;
      family.premiumWillRenew = undefined;
    } else {
      throw new AdminError('מסלול לא מוכר');
    }
    family.billingUpdatedAt = new Date();
    const after = `${plan}${family.premiumUntil ? ' עד ' + family.premiumUntil.toISOString().slice(0, 10) : ''}`;
    changes.push(`מסלול: ${before} ← ${after}`);
  }

  if (!changes.length) return res.json({ ok: true, changed: false });
  await family.save();
  await audit(req, 'family.update', `${family.name}: ${changes.join(' · ')}`, { familyId: fid });
  res.json({ ok: true, changed: true });
}));

router.post('/families/:id/invite-code', wrap(async (req: Request, res: Response) => {
  const fid = objectId(req.params.id);
  const family = await loadFamily(fid);
  const old = family.inviteCode;
  family.inviteCode = await generateUniqueInviteCode();
  await family.save();
  await audit(req, 'family.inviteCode', `${family.name}: קוד משפחה חדש (${old ?? '—'} ← ${family.inviteCode})`, { familyId: fid });
  res.json({ ok: true, inviteCode: family.inviteCode });
}));

router.post('/families/:id/billing-refresh', wrap(async (req: Request, res: Response) => {
  const fid = objectId(req.params.id);
  if (!playBillingConfigured()) throw new AdminError('Google Play Billing לא מוגדר בשרת הזה');
  const before = await loadFamily(fid);
  try {
    await refreshPlayFamily(String(fid));
  } catch (err) {
    throw new AdminError(`הבדיקה מול Google Play נכשלה: ${(err as Error).message}`, 502);
  }
  const after = await loadFamily(fid);
  await audit(
    req,
    'family.billingRefresh',
    `${after.name}: רענון Google Play (${planState(before)} ← ${planState(after)}${after.premiumUntil ? ' עד ' + after.premiumUntil.toISOString().slice(0, 10) : ''})`,
    { familyId: fid }
  );
  res.json({ ok: true, plan: planState(after), premiumUntil: iso(after.premiumUntil) });
}));

type Audience = 'parents' | 'kids' | 'all';
function audienceRoles(raw: unknown): Array<'parent' | 'kid'> {
  const a = String(raw ?? '') as Audience;
  if (a === 'parents') return ['parent'];
  if (a === 'kids') return ['kid'];
  if (a === 'all') return ['parent', 'kid'];
  throw new AdminError('בחרו למי לשלוח');
}

function messagePayload(body: { title?: unknown; body?: unknown }): PushPayload {
  return {
    title: text(body.title, 'כותרת', 60),
    body: text(body.body, 'תוכן ההודעה', 240),
    data: { type: 'admin_message' satisfies PushNotificationType },
  };
}

router.post('/families/:id/push', wrap(async (req: Request, res: Response) => {
  const fid = objectId(req.params.id);
  const family = await loadFamily(fid);
  const roles = audienceRoles(req.body?.audience);
  const payload = messagePayload(req.body ?? {});
  const users = await User.find({ familyId: fid, role: { $in: roles } }).select('_id').lean();
  const ids = users.map((u) => String(u._id));
  const devices = await PushToken.countDocuments({ userId: { $in: users.map((u) => u._id) } });
  if (!devices) throw new AdminError('אין למשתמשים האלה מכשיר רשום לקבלת התראות');
  await notifyUsers(ids, payload);
  await audit(req, 'family.push', `${family.name}: התראה ל-${devices} מכשירים — "${payload.title}"`, { familyId: fid });
  res.json({ ok: true, devices });
}));

router.delete('/families/:id', wrap(async (req: Request, res: Response) => {
  const fid = objectId(req.params.id);
  const family = await loadFamily(fid);
  if (String(req.body?.confirmName ?? '').trim() !== family.name.trim()) {
    throw new AdminError('כדי למחוק, הקלידו את שם המשפחה בדיוק');
  }
  const [parents, kids] = await Promise.all([
    User.find({ familyId: fid, role: 'parent' }).select('email displayName').lean(),
    User.countDocuments({ familyId: fid, role: 'kid' }),
  ]);
  await deleteFamilyData(String(fid));
  await audit(
    req,
    'family.delete',
    `מחיקת המשפחה "${family.name}" (קוד ${family.inviteCode ?? '—'}, ${parents.length} הורים: ${parents.map((p) => p.email || p.displayName).join(', ')}, ${kids} ילדים)`,
    { familyId: fid }
  );
  res.json({ ok: true });
}));

// ─── users ───────────────────────────────────────────────────────────────────────────────

async function loadUser(id: Types.ObjectId): Promise<IUser> {
  const user = await User.findById(id);
  if (!user) throw new AdminError('המשתמש לא נמצא', 404);
  return user;
}

const who = (u: IUser) => (u.role === 'kid' ? `הילד/ה ${u.displayName}` : `ההורה ${u.displayName}`);

router.patch('/users/:id', wrap(async (req: Request, res: Response) => {
  const user = await loadUser(objectId(req.params.id));
  const body = (req.body ?? {}) as { displayName?: unknown; email?: unknown; grade?: unknown };
  const changes: string[] = [];

  if (body.displayName !== undefined) {
    const name = text(body.displayName, 'שם', 30);
    if (name !== user.displayName) {
      changes.push(`שם: "${user.displayName}" ← "${name}"`);
      user.displayName = name;
    }
  }
  if (body.email !== undefined) {
    if (user.role !== 'parent') throw new AdminError('רק להורה יש אימייל');
    const email = String(body.email ?? '').trim().toLowerCase();
    if (!EMAIL_RE.test(email)) throw new AdminError('כתובת אימייל לא תקינה');
    if (email !== user.email) {
      if (await User.exists({ email, _id: { $ne: user._id } })) throw new AdminError('האימייל הזה כבר רשום לחשבון אחר');
      changes.push(`אימייל: ${user.email ?? '—'} ← ${email}`);
      user.email = email;
    }
  }
  if (body.grade !== undefined) {
    if (user.role !== 'kid') throw new AdminError('כיתה מוגדרת רק לילדים');
    const grade = body.grade === null || body.grade === '' ? undefined : Number(body.grade);
    if (grade !== undefined && !(Number.isInteger(grade) && grade >= 1 && grade <= 6)) throw new AdminError('כיתה בין 1 ל-6');
    if (grade !== user.grade) {
      changes.push(`כיתה: ${user.grade ?? '—'} ← ${grade ?? '—'}`);
      user.grade = grade;
    }
  }

  if (!changes.length) return res.json({ ok: true, changed: false });
  await user.save();
  await audit(req, 'user.update', `${who(user)}: ${changes.join(' · ')}`, { familyId: user.familyId, userId: user._id });
  res.json({ ok: true, changed: true });
}));

router.post('/users/:id/password', wrap(async (req: Request, res: Response) => {
  const user = await loadUser(objectId(req.params.id));
  if (user.role !== 'parent') throw new AdminError('סיסמה מוגדרת רק להורים');
  const password = String(req.body?.password ?? '');
  if (password.length < MIN_PASSWORD_LENGTH) throw new AdminError(`סיסמה של ${MIN_PASSWORD_LENGTH} תווים לפחות`);
  if (password.length > 128) throw new AdminError('הסיסמה ארוכה מדי');
  user.passwordHash = await bcrypt.hash(password, 10);
  user.passwordResetHash = undefined;
  user.passwordResetExpires = undefined;
  user.passwordResetAttempts = undefined;
  await user.save();
  await audit(req, 'user.password', `${who(user)} (${user.email ?? '—'}): הוגדרה סיסמה חדשה`, { familyId: user.familyId, userId: user._id });
  res.json({ ok: true });
}));

router.post('/users/:id/pin', wrap(async (req: Request, res: Response) => {
  const user = await loadUser(objectId(req.params.id));
  if (user.role !== 'kid') throw new AdminError('PIN מוגדר רק לילדים');
  const pin = String(req.body?.pin ?? '').trim();
  if (!/^\d{4,8}$/.test(pin)) throw new AdminError('PIN של 4 ספרות (עד 8)');
  user.pinHash = await bcrypt.hash(pin, 10);
  await user.save();
  await audit(req, 'user.pin', `${who(user)} (${user.username ?? '—'}): הוגדר PIN חדש`, { familyId: user.familyId, userId: user._id });
  res.json({ ok: true });
}));

router.post('/users/:id/points', wrap(async (req: Request, res: Response) => {
  const user = await loadUser(objectId(req.params.id));
  if (user.role !== 'kid') throw new AdminError('נקודות יש רק לילדים');
  const amount = Number(req.body?.amount);
  if (!Number.isInteger(amount) || amount === 0 || Math.abs(amount) > 10000) {
    throw new AdminError('כמות נקודות: מספר שלם, לא 0, עד 10,000');
  }
  const reason = text(req.body?.reason, 'סיבה (הילד רואה אותה בהיסטוריה)', 60);
  const before = user.points;
  if (amount > 0) {
    await awardPoints(user, amount, 'bonus', reason);
    if (req.body?.notify) pushBonusAwarded(String(user._id), amount, reason);
  } else {
    if (before + amount < 0) throw new AdminError(`אי אפשר לרדת מתחת לאפס (יש ${before} נקודות)`);
    await deductPoints(user, -amount, reason);
  }
  await audit(
    req,
    'user.points',
    `${who(user)}: ${amount > 0 ? '+' : ''}${amount} נקודות (${before} ← ${user.points}) — ${reason}`,
    { familyId: user.familyId, userId: user._id }
  );
  res.json({ ok: true, points: user.points });
}));

router.delete('/users/:id', wrap(async (req: Request, res: Response) => {
  const user = await loadUser(objectId(req.params.id));
  const familyId = String(user.familyId);
  if (user.role === 'kid') {
    await deleteKidData(familyId, String(user._id));
  } else {
    const parents = await User.countDocuments({ familyId: user.familyId, role: 'parent' });
    if (parents <= 1) throw new AdminError('זה ההורה היחיד במשפחה. כדי להסיר אותו, מחקו את המשפחה כולה.');
    await deleteParentAccount(String(user._id), familyId);
  }
  await audit(
    req,
    'user.delete',
    `מחיקת ${who(user)} (${user.email || user.username || '—'})`,
    { familyId: user.familyId, userId: user._id }
  );
  res.json({ ok: true });
}));

// ─── data checks ─────────────────────────────────────────────────────────────────────────

type CheckItem = { label: string; familyId?: string };
type Check = {
  id: string;
  severity: 'error' | 'warn' | 'info';
  title: string;
  detail: string;
  count: number;
  items: CheckItem[];
  fix?: string;
};

const FAMILY_SCOPED = [
  Task, TaskCompletion, TaskTemplate, Reward, Redemption, PointTransaction, PushToken, DailyWordClaim,
  DailyRiddleClaim, ShopDailyDeal, FamilyChallenge, FamilyLearningPack, FamilyHiddenLearningPack,
  LearningAssignment, LearningPackSettings, LearningProgress, KidAlbum, KidPet, WordGame, DailyLesson, WelcomeQuest,
  Duel, StickerTrade, BossWeek, FamilyRiddle,
].map((m) => m.collection);

/** Collections whose docs also belong to one user: kidId, or userId for push tokens. */
const USER_FIELD = new Map<string, 'kidId' | 'userId'>([
  ...[TaskCompletion, Redemption, PointTransaction, DailyWordClaim, DailyRiddleClaim, ShopDailyDeal,
    LearningAssignment, LearningProgress, KidAlbum, KidPet, WordGame, DailyLesson, WelcomeQuest, FamilyRiddle,
  ].map((m) => [m.collection.collectionName, 'kidId'] as [string, 'kidId']),
  [PushToken.collection.collectionName, 'userId'],
]);

/** Per collection: docs that point at a family or user that no longer exists (each doc counted once). */
async function orphanData(familyIds: Set<string>, userIds: Set<string>) {
  const out: Array<{ coll: (typeof FAMILY_SCOPED)[number]; filter: Record<string, unknown>; count: number }> = [];
  for (const coll of FAMILY_SCOPED) {
    const or: Record<string, unknown>[] = [];
    const goneFamilies = ((await coll.distinct('familyId')) as unknown[]).filter((id) => id && !familyIds.has(String(id)));
    if (goneFamilies.length) or.push({ familyId: { $in: goneFamilies } });
    const userField = USER_FIELD.get(coll.collectionName);
    if (userField) {
      const goneUsers = ((await coll.distinct(userField)) as unknown[]).filter((id) => id && !userIds.has(String(id)));
      if (goneUsers.length) or.push({ [userField]: { $in: goneUsers } });
    }
    if (!or.length) continue;
    const filter = or.length === 1 ? or[0] : { $or: or };
    const count = await coll.countDocuments(filter);
    if (count) out.push({ coll, filter, count });
  }
  return out;
}

async function loadCheckData() {
  const [families, users] = await Promise.all([
    Family.find({}).select('name parentIds parentId inviteCode plan premiumUntil billingSource').lean(),
    User.find({})
      .select('familyId role displayName email username points pinHash passwordHash googleId')
      .lean(),
  ]);
  return { families, users };
}

const CHECK_IDS = [
  'orphan-users', 'no-parent', 'parent-ids', 'missing-invite', 'kids-no-pin', 'parents-no-login',
  'negative-points', 'play-stale', 'orphan-data',
] as const;
type CheckId = (typeof CHECK_IDS)[number];

async function runChecks(): Promise<Check[]> {
  const { families, users } = await loadCheckData();
  const familyIds = new Set(families.map((f) => String(f._id)));
  const userIds = new Set(users.map((u) => String(u._id)));
  const famName = new Map(families.map((f) => [String(f._id), f.name]));
  const userLabel = (u: (typeof users)[number]) =>
    `${u.role === 'kid' ? 'ילד/ה' : 'הורה'} ${u.displayName}${u.email ? ` · ${u.email}` : u.username ? ` · ${u.username}` : ''}`;
  const famItem = (id: string, extra = ''): CheckItem => ({ familyId: id, label: `${famName.get(id) ?? id}${extra}` });

  const parentsBy = new Map<string, string[]>();
  for (const u of users) {
    if (u.role !== 'parent') continue;
    const k = String(u.familyId);
    if (!parentsBy.has(k)) parentsBy.set(k, []);
    parentsBy.get(k)!.push(String(u._id));
  }

  const orphanUsers = users.filter((u) => !familyIds.has(String(u.familyId)));
  const noParent = families.filter((f) => !(parentsBy.get(String(f._id))?.length));
  const idsMismatch = families.filter((f) => {
    const actual = new Set(parentsBy.get(String(f._id)) ?? []);
    const listed = new Set((f.parentIds ?? []).map(String));
    if (!actual.size) return false; // reported by no-parent
    return actual.size !== listed.size || [...actual].some((id) => !listed.has(id));
  });
  const missingInvite = families.filter((f) => !f.inviteCode);
  const kidsNoPin = users.filter((u) => u.role === 'kid' && !u.pinHash && familyIds.has(String(u.familyId)));
  const parentsNoLogin = users.filter(
    (u) => u.role === 'parent' && !u.passwordHash && !u.googleId && familyIds.has(String(u.familyId))
  );
  const negative = users.filter((u) => u.role === 'kid' && (u.points ?? 0) < 0);
  const staleCut = Date.now() - DAY;
  const playStale = families.filter(
    (f) => f.billingSource === 'play' && f.plan === 'premium' && f.premiumUntil && new Date(f.premiumUntil).getTime() < staleCut
  );
  const orphans = await orphanData(familyIds, userIds);
  const orphanCount = orphans.reduce((n, o) => n + o.count, 0);

  const checks: Check[] = [
    {
      id: 'orphan-users',
      severity: 'error',
      title: 'משתמשים בלי משפחה',
      detail: 'חשבונות ששייכים למשפחה שכבר לא קיימת. הם לא יכולים להשתמש באפליקציה. התיקון מוחק אותם ואת הנתונים שלהם.',
      count: orphanUsers.length,
      items: orphanUsers.slice(0, 50).map((u) => ({ label: userLabel(u) })),
      fix: 'מחיקת המשתמשים',
    },
    {
      id: 'no-parent',
      severity: 'warn',
      title: 'משפחות בלי הורה',
      detail: 'אין אף הורה שיכול לנהל את המשפחה. אפשר לפתוח את המשפחה ולמחוק אותה, או להשאיר אם הילדים עדיין פעילים.',
      count: noParent.length,
      items: noParent.slice(0, 50).map((f) => famItem(String(f._id))),
    },
    {
      id: 'parent-ids',
      severity: 'warn',
      title: 'רשימת ההורים במשפחה לא מסונכרנת',
      detail: 'רשימת ההורים ששמורה במשפחה לא תואמת להורים בפועל (משפיע על "הזמנת הורה שני"). התיקון מעדכן את הרשימה.',
      count: idsMismatch.length,
      items: idsMismatch.slice(0, 50).map((f) => famItem(String(f._id))),
      fix: 'סנכרון הרשימות',
    },
    {
      id: 'missing-invite',
      severity: 'warn',
      title: 'משפחות בלי קוד משפחה',
      detail: 'בלי קוד משפחה הילדים לא יכולים להתחבר. התיקון יוצר קוד חדש.',
      count: missingInvite.length,
      items: missingInvite.slice(0, 50).map((f) => famItem(String(f._id))),
      fix: 'יצירת קודים',
    },
    {
      id: 'kids-no-pin',
      severity: 'warn',
      title: 'ילדים בלי PIN',
      detail: 'הילדים האלה לא יכולים להתחבר. פתחו את המשפחה והגדירו להם PIN.',
      count: kidsNoPin.length,
      items: kidsNoPin.slice(0, 50).map((u) => famItem(String(u.familyId), ` — ${u.displayName}`)),
    },
    {
      id: 'parents-no-login',
      severity: 'warn',
      title: 'הורים בלי סיסמה ובלי Google',
      detail: 'אין להורים האלה דרך להתחבר. פתחו את המשפחה והגדירו סיסמה זמנית.',
      count: parentsNoLogin.length,
      items: parentsNoLogin.slice(0, 50).map((u) => famItem(String(u.familyId), ` — ${u.email ?? u.displayName}`)),
    },
    {
      id: 'negative-points',
      severity: 'warn',
      title: 'ילדים עם יתרה שלילית',
      detail: 'יתרת הנקודות ירדה מתחת לאפס. בדקו את ההיסטוריה במשפחה ותקנו בנקודות ידניות.',
      count: negative.length,
      items: negative.slice(0, 50).map((u) => famItem(String(u.familyId), ` — ${u.displayName} (${u.points})`)),
    },
    {
      id: 'play-stale',
      severity: 'warn',
      title: 'מנויי Google Play שלא התעדכנו',
      detail: 'פרימיום מ-Google Play שתאריך הסיום שלו עבר לפני יותר מיום. הבדיקה האוטומטית (כל 6 שעות) הייתה אמורה לחדש או לבטל. התיקון בודק מול Google עכשיו.',
      count: playStale.length,
      items: playStale.slice(0, 50).map((f) => famItem(String(f._id), ` — עד ${new Date(f.premiumUntil!).toISOString().slice(0, 10)}`)),
      ...(playBillingConfigured() ? { fix: 'בדיקה מול Google Play' } : {}),
    },
    {
      id: 'orphan-data',
      severity: 'info',
      title: 'נתונים יתומים',
      detail: 'רשומות (משימות, נקודות, מכשירים, נתוני משחק…) של משפחות או ילדים שנמחקו. לא מזיקות, רק תופסות מקום. התיקון מוחק אותן.',
      count: orphanCount,
      items: orphans.map((o) => ({ label: `${o.coll.collectionName}: ${o.count}` })),
      fix: 'ניקוי',
    },
  ];
  return checks;
}

router.get('/checks', wrap(async (_req: Request, res: Response) => {
  res.json({ checkedAt: new Date().toISOString(), items: await runChecks() });
}));

router.post('/checks/:id/fix', wrap(async (req: Request, res: Response) => {
  const id = req.params.id as CheckId;
  if (!CHECK_IDS.includes(id)) throw new AdminError('בדיקה לא מוכרת', 404);
  const { families, users } = await loadCheckData();
  const familyIds = new Set(families.map((f) => String(f._id)));
  const userIds = new Set(users.map((u) => String(u._id)));
  let fixed = 0;

  if (id === 'orphan-users') {
    for (const u of users.filter((x) => !familyIds.has(String(x.familyId)))) {
      if (u.role === 'kid') await deleteKidData(String(u.familyId), String(u._id));
      else {
        await PushToken.deleteMany({ userId: u._id });
        await User.deleteOne({ _id: u._id });
      }
      fixed++;
    }
  } else if (id === 'parent-ids') {
    for (const f of families) {
      const actual = users.filter((u) => u.role === 'parent' && String(u.familyId) === String(f._id)).map((u) => String(u._id));
      if (!actual.length) continue;
      const listed = (f.parentIds ?? []).map(String);
      const same = actual.length === listed.length && actual.every((x) => listed.includes(x));
      if (same) continue;
      const ordered = [...listed.filter((x) => actual.includes(x)), ...actual.filter((x) => !listed.includes(x))];
      const parentId = f.parentId && ordered.includes(String(f.parentId)) ? f.parentId : new Types.ObjectId(ordered[0]);
      await Family.updateOne({ _id: f._id }, { $set: { parentIds: ordered.map((x) => new Types.ObjectId(x)), parentId } });
      fixed++;
    }
  } else if (id === 'missing-invite') {
    for (const f of families.filter((x) => !x.inviteCode)) {
      await Family.updateOne({ _id: f._id }, { $set: { inviteCode: await generateUniqueInviteCode() } });
      fixed++;
    }
  } else if (id === 'play-stale') {
    if (!playBillingConfigured()) throw new AdminError('Google Play Billing לא מוגדר בשרת הזה');
    const cut = Date.now() - DAY;
    for (const f of families) {
      if (f.billingSource !== 'play' || f.plan !== 'premium' || !f.premiumUntil || new Date(f.premiumUntil).getTime() >= cut) continue;
      try {
        await refreshPlayFamily(String(f._id));
        fixed++;
      } catch (err) {
        console.error('[admin] play refresh failed', String(f._id), err);
      }
    }
  } else if (id === 'orphan-data') {
    for (const o of await orphanData(familyIds, userIds)) {
      const r = await o.coll.deleteMany(o.filter);
      fixed += r.deletedCount ?? 0;
    }
  } else {
    throw new AdminError('לבדיקה הזו אין תיקון אוטומטי. פתחו את המשפחה ותקנו ידנית.');
  }

  await audit(req, `checks.fix.${id}`, `תיקון "${id}": ${fixed} פריטים`);
  res.json({ ok: true, fixed });
}));

// ─── broadcast ───────────────────────────────────────────────────────────────────────────

let lastBroadcastAt = 0;

router.post('/broadcast', wrap(async (req: Request, res: Response) => {
  const roles = audienceRoles(req.body?.audience);
  const payload = messagePayload(req.body ?? {});
  const users = await User.find({ role: { $in: roles } }).select('_id').lean();
  const devices = await PushToken.countDocuments({ userId: { $in: users.map((u) => u._id) } });
  if (!req.body?.send) return res.json({ ok: true, dryRun: true, users: users.length, devices });

  if (!devices) throw new AdminError('אין מכשירים רשומים לקבלת התראות');
  if (Date.now() - lastBroadcastAt < 60_000) throw new AdminError('נשלחה הודעה לפני פחות מדקה. חכו רגע ונסו שוב.', 429);
  lastBroadcastAt = Date.now();
  const ids = users.map((u) => String(u._id));
  notifyUsers(ids, payload).catch((err) => console.error('[admin] broadcast failed', err));
  const label = roles.length === 2 ? 'כולם' : roles[0] === 'parent' ? 'כל ההורים' : 'כל הילדים';
  await audit(req, 'broadcast', `הודעה ל${label} (${devices} מכשירים): "${payload.title}" — ${payload.body}`);
  res.json({ ok: true, dryRun: false, users: users.length, devices });
}));

router.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
  if (err instanceof AdminError) return res.status(err.status).json({ error: err.message });
  next(err);
});

export default router;
