/**
 * The secret word (2.5): today's daily word as a Wordle-style game. The definition is the clue;
 * after a few misses the example sentence (word masked) helps. Winning counts as the daily word
 * (an approved DailyWordClaim), so the parent view and older apps agree.
 */
import {
  DAILY_WORD_POINTS,
  WORD_GAME_HINT_AFTER,
  WORD_GAME_MAX_GUESSES,
  scoreWordGuess,
  wordLetters,
  type BadgeUnlock,
  type DailyWordEntry,
  type KidWordGame,
} from '@kidsapp/shared';
import type { IUser } from '../models/User';
import { DailyWordClaim } from '../models/DailyWordClaim';
import { WordGame, type IWordGame } from '../models/KidPlay';
import { todayString } from '../utils/format';
import { awardPoints } from './gamification';
import { wordById } from './contentStore';
import { entryForKid, expireStaleAsks, wonWordIdsFor } from './dailyWord';
import { winExtras, type WinExtras } from './playRewards';

/** The example sentence with the word (and anything glued to it) hidden. */
function maskedHint(entry: DailyWordEntry): string {
  const blank = '_'.repeat(Math.max(3, wordLetters(entry.word).length));
  return entry.hint.split(entry.word).join(blank);
}

async function todaysEntry(kid: IUser, date: string, game: IWordGame | null): Promise<{ entry: DailyWordEntry; approved: boolean }> {
  await expireStaleAsks([kid._id], date);
  const claims = await DailyWordClaim.find({ kidId: kid._id, date });
  const approved = claims.some((c) => c.status === 'approved');
  if (game) {
    const pinned = wordById(game.wordId);
    if (pinned) return { entry: pinned, approved };
  }
  return { entry: entryForKid(kid, date, claims, await wonWordIdsFor(kid._id.toString())), approved };
}

function payload(date: string, entry: DailyWordEntry, game: IWordGame | null, approvedElsewhere: boolean): KidWordGame {
  const secret = wordLetters(entry.word);
  const guesses = (game?.guesses ?? []).map((g) => {
    const letters = [...g];
    return { letters, marks: scoreWordGuess(secret, letters) };
  });
  const status = approvedElsewhere && game?.status !== 'lost' ? 'won' : game?.status ?? 'open';
  const done = status !== 'open';
  const misses = guesses.length;
  return {
    date,
    length: secret.length,
    definition: entry.definition,
    ...(done || misses >= WORD_GAME_HINT_AFTER ? { hint: maskedHint(entry) } : {}),
    guesses,
    maxGuesses: WORD_GAME_MAX_GUESSES,
    status,
    points: DAILY_WORD_POINTS,
    ...(done ? { word: entry.word, example: entry.hint } : {}),
  };
}

export async function getWordGame(kid: IUser): Promise<KidWordGame> {
  const date = todayString();
  const game = await WordGame.findOne({ kidId: kid._id, date });
  const { entry, approved } = await todaysEntry(kid, date, game);
  return payload(date, entry, game, approved);
}

export async function guessWord(
  kid: IUser,
  raw: unknown
): Promise<
  | ({ ok: true; correct: boolean; game: KidWordGame; pointsAwarded?: number; points?: number; level?: number; xp?: number; newBadges?: BadgeUnlock[] } & WinExtras)
  | { ok: false; error: string }
> {
  const date = todayString();
  let game = await WordGame.findOne({ kidId: kid._id, date });
  const { entry, approved } = await todaysEntry(kid, date, game);
  const current = payload(date, entry, game, approved);
  if (current.status !== 'open') return { ok: true, correct: current.status === 'won', game: current };

  const letters = wordLetters(typeof raw === 'string' ? raw : '');
  const secret = wordLetters(entry.word);
  if (letters.length !== secret.length) return { ok: false, error: `המילה הסודית היא בת ${secret.length} אותיות` };

  if (!game) {
    try {
      game = await WordGame.create({ kidId: kid._id, familyId: kid.familyId, date, wordId: entry.id, guesses: [] });
    } catch {
      game = await WordGame.findOne({ kidId: kid._id, date });
      if (!game) throw new Error('word game race');
    }
  }
  const correct = letters.join('') === secret.join('');
  game.guesses.push(letters.join(''));
  if (correct) game.status = 'won';
  else if (game.guesses.length >= WORD_GAME_MAX_GUESSES) game.status = 'lost';
  await game.save();

  if (!correct) return { ok: true, correct: false, game: payload(date, entry, game, false) };

  // Record it as today's daily word, so the parent's daily-word card shows it as done.
  const claim = await DailyWordClaim.findOneAndUpdate(
    { kidId: kid._id, date },
    { $set: { wordId: entry.id, status: 'approved', reviewedAt: new Date() }, $setOnInsert: { familyId: kid.familyId } },
    { upsert: true, new: true }
  );
  const newBadges = await awardPoints(kid, DAILY_WORD_POINTS, 'bonus', 'מילה יומית', claim?._id.toString());
  const extras = await winExtras(kid, 'word');
  return {
    ok: true,
    correct: true,
    game: payload(date, entry, game, true),
    pointsAwarded: DAILY_WORD_POINTS,
    points: kid.points,
    level: kid.level,
    xp: kid.xp,
    newBadges,
    ...extras,
  };
}
