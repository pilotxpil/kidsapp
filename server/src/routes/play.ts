/**
 * Kid play layer (2.5), mounted under /kids next to the kid routes:
 * hub, sticker album, Piko the pet, champion riddle, riddle board, secret word, daily lesson,
 * first-week quest. Everything here is for the signed-in kid only (the :id must be theirs).
 */
import { Router, Request, Response } from 'express';
import { authenticate } from '../middleware/auth';
import { User, type IUser } from '../models/User';
import { getPlayHub } from '../services/playHub';
import { getStickerAlbum } from '../services/stickers';
import { buyPetItem, equipPetItem, feedPet, getPet, playWithPet, renamePet } from '../services/pet';
import { getPetWorld, openPetGifts, reportPetRun, setPetLook } from '../services/petGames';
import { buyFurniture, savePetRoom } from '../services/petGames';
import { getFamilyBoss, openBossTreasure } from '../services/boss';
import { answerDuel, duelGhost, markDuelsSeen, startDuel } from '../services/duels';
import { answerTrade, offerTrade, tradeOptions } from '../services/trades';
import { guessFamilyRiddle } from '../services/familyRiddles';
import { getKidSocial } from '../services/familyHub';
import { sendPremiumRequired } from '../services/entitlements';
import { getChampionRiddle, guessChampionRiddle } from '../services/championRiddle';
import { getRiddleBoard } from '../services/riddleBoard';
import { getWordGame, guessWord } from '../services/wordGame';
import { answerDailyLesson, getDailyLesson } from '../services/dailyLesson';
import { claimQuestStep, getWelcomeQuest, openQuestChest } from '../services/welcomeQuest';

const router = Router();

type Handler = (kid: IUser, req: Request, res: Response) => Promise<unknown>;

/** Resolve the signed-in kid for /:id/... routes, or answer 403/404 and stop. */
function kidRoute(errorText: string, handler: Handler) {
  return async (req: Request, res: Response) => {
    try {
      const kidId = req.params.id as string;
      if (req.user!.role !== 'kid' || req.user!.userId !== kidId) {
        return res.status(403).json({ error: 'זה זמין רק לילד עצמו' });
      }
      const kid = await User.findOne({ _id: kidId, familyId: req.user!.familyId, role: 'kid' });
      if (!kid) return res.status(404).json({ error: 'ילד לא נמצא' });
      await handler(kid, req, res);
    } catch (err) {
      console.error(err);
      if (!res.headersSent) res.status(500).json({ error: errorText });
    }
  };
}

function send<T extends { ok: boolean }>(res: Response, result: T) {
  if (!result.ok) return res.status(400).json({ error: (result as unknown as { error: string }).error });
  const { ok: _ok, ...rest } = result as T & Record<string, unknown>;
  return res.json(rest);
}

router.get('/:id/play', authenticate, kidRoute('שגיאה בטעינה', async (kid, _req, res) => res.json(await getPlayHub(kid))));

router.get('/:id/album', authenticate, kidRoute('שגיאה בטעינת האלבום', async (kid, _req, res) => res.json({ album: await getStickerAlbum(kid) })));

router.get('/:id/pet', authenticate, kidRoute('שגיאה בטעינת פיקו', async (kid, _req, res) => res.json({ pet: await getPet(kid) })));
router.post('/:id/pet/feed', authenticate, kidRoute('שגיאה בהאכלה', async (kid, _req, res) => {
  const r = await feedPet(kid);
  return r.ok ? res.json(r.result) : res.status(400).json({ error: r.error });
}));
router.post('/:id/pet/play', authenticate, kidRoute('שגיאה במשחק', async (kid, _req, res) => {
  const r = await playWithPet(kid);
  return r.ok ? res.json(r.result) : res.status(400).json({ error: r.error });
}));
router.patch('/:id/pet', authenticate, kidRoute('שגיאה בשמירת השם', async (kid, req, res) => send(res, await renamePet(kid, req.body?.name))));

router.post('/:id/pet/items/:itemId/buy', authenticate, kidRoute('שגיאה בקנייה', async (kid, req, res) => {
  const r = await buyPetItem(kid, req.params.itemId as string);
  if (r.ok) return res.json(r.result);
  if (r.premiumRequired) return sendPremiumRequired(res, 'themes', r.error);
  return res.status(400).json({ error: r.error });
}));
router.post('/:id/pet/equip', authenticate, kidRoute('שגיאה בהלבשה', async (kid, req, res) => {
  const r = await equipPetItem(kid, req.body?.slot, req.body?.itemId);
  return r.ok ? res.json(r.result) : res.status(400).json({ error: r.error });
}));

// Piko's world (2.8): endless levels, mini games, characters and places
router.get('/:id/pet/world', authenticate, kidRoute('שגיאה בטעינת העולם של פיקו', async (kid, _req, res) => res.json(await getPetWorld(kid))));
router.post('/:id/pet/run', authenticate, kidRoute('שגיאה בשמירת המשחק', async (kid, req, res) => send(res, await reportPetRun(kid, req.body))));
router.post('/:id/pet/gifts', authenticate, kidRoute('שגיאה בפתיחת המתנות', async (kid, _req, res) => send(res, await openPetGifts(kid))));
router.post('/:id/pet/look', authenticate, kidRoute('שגיאה בהחלפה', async (kid, req, res) =>
  send(res, await setPetLook(kid, req.body?.kind, req.body?.id, req.body?.buy === true))
));

router.put('/:id/pet/room', authenticate, kidRoute('שגיאה בשמירת החדר', async (kid, req, res) => send(res, await savePetRoom(kid, req.body))));
router.post('/:id/pet/furniture/:itemId/buy', authenticate, kidRoute('שגיאה בקנייה', async (kid, req, res) => send(res, await buyFurniture(kid, req.params.itemId as string))));

// Between siblings (2.9): races, sticker swaps, the weekly boss and riddles from the parents
router.get('/:id/social', authenticate, kidRoute('שגיאה בטעינה', async (kid, _req, res) => res.json(await getKidSocial(kid))));
router.post('/:id/duels', authenticate, kidRoute('שגיאה בשליחת הקרב', async (kid, req, res) => send(res, await startDuel(kid, req.body))));
router.post('/:id/duels/seen', authenticate, kidRoute('שגיאה', async (kid, _req, res) => send(res, await markDuelsSeen(kid))));
router.get('/:id/duels/:duelId', authenticate, kidRoute('שגיאה בטעינת הקרב', async (kid, req, res) => send(res, await duelGhost(kid, req.params.duelId))));
router.post('/:id/duels/:duelId/answer', authenticate, kidRoute('שגיאה בשמירת הקרב', async (kid, req, res) => send(res, await answerDuel(kid, req.params.duelId, req.body))));
router.get('/:id/trades/with/:otherId', authenticate, kidRoute('שגיאה בטעינת המדבקות', async (kid, req, res) => send(res, await tradeOptions(kid, req.params.otherId))));
router.post('/:id/trades', authenticate, kidRoute('שגיאה בשליחת ההצעה', async (kid, req, res) => send(res, await offerTrade(kid, req.body))));
router.post('/:id/trades/:tradeId', authenticate, kidRoute('שגיאה בהחלפה', async (kid, req, res) => send(res, await answerTrade(kid, req.params.tradeId, req.body?.action))));
router.get('/:id/boss', authenticate, kidRoute('שגיאה בטעינת הבוס', async (kid, _req, res) => res.json({ boss: await getFamilyBoss(kid) })));
router.post('/:id/boss/treasure', authenticate, kidRoute('שגיאה בפתיחת האוצר', async (kid, _req, res) => send(res, await openBossTreasure(kid))));
router.post('/:id/family-riddles/:riddleId/guess', authenticate, kidRoute('שגיאה בבדיקת התשובה', async (kid, req, res) =>
  send(res, await guessFamilyRiddle(kid, req.params.riddleId, req.body?.guess))
));

router.get('/:id/champion-riddle', authenticate, kidRoute('שגיאה בטעינת חידת האלוף', async (kid, _req, res) => res.json({ champion: await getChampionRiddle(kid) })));
router.post('/:id/champion-riddle/guess', authenticate, kidRoute('שגיאה בבדיקת התשובה', async (kid, req, res) => send(res, await guessChampionRiddle(kid, req.body?.guess))));

router.get('/:id/riddle-board', authenticate, kidRoute('שגיאה בטעינת הלוח', async (kid, _req, res) => res.json({ board: await getRiddleBoard(kid.familyId.toString()) })));

router.get('/:id/word-game', authenticate, kidRoute('שגיאה בטעינת המילה הסודית', async (kid, _req, res) => res.json({ game: await getWordGame(kid) })));
router.post('/:id/word-game/guess', authenticate, kidRoute('שגיאה בבדיקת המילה', async (kid, req, res) => send(res, await guessWord(kid, req.body?.guess))));

router.get('/:id/daily-lesson', authenticate, kidRoute('שגיאה בטעינת השיעור', async (kid, _req, res) => res.json({ lesson: await getDailyLesson(kid) })));
router.post('/:id/daily-lesson/answer', authenticate, kidRoute('שגיאה בבדיקת התשובה', async (kid, req, res) =>
  send(res, await answerDailyLesson(kid, req.body?.activityId, req.body?.answer))
));

router.get('/:id/welcome-quest', authenticate, kidRoute('שגיאה בטעינת המסע', async (kid, _req, res) => res.json({ quest: await getWelcomeQuest(kid) })));
router.post('/:id/welcome-quest/claim', authenticate, kidRoute('שגיאה בקבלת הפרס', async (kid, req, res) => {
  const r = await claimQuestStep(kid, req.body?.step);
  return r.ok ? res.json(r.result) : res.status(400).json({ error: r.error });
}));
router.post('/:id/welcome-quest/chest', authenticate, kidRoute('שגיאה בפתיחת התיבה', async (kid, _req, res) => {
  const r = await openQuestChest(kid);
  return r.ok ? res.json(r.result) : res.status(400).json({ error: r.error });
}));

export default router;
