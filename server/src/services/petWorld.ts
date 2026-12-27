/**
 * Piko's world (2.8), the pure part: today's missions, sparkles and the payload the app reads.
 * Everything here mutates the pet document in memory; the callers save it.
 */
import {
  PET_CHAR_BY_ID,
  PET_GAME_IDS,
  PET_MISSION_GAMES,
  PET_PLACES,
  cleanRoom,
  ownedFurniture,
  PET_GAME_SPARKLES_PER_DAY,
  PET_MISSION_SPARKLES,
  PET_MISSIONS_BONUS_SPARKLES,
  PET_MISSIONS_BONUS_XP,
  PET_PLACE_BY_ID,
  petLevelFor,
  petNextRank,
  petRankFor,
  petScoreGoal,
  type KidPetWorld,
  type PetCharId,
  type PetGameId,
  type PetMissionKind,
  type PetPlaceId,
} from '@kidsapp/shared';
import type { IKidPet, PetDay } from '../models/KidPlay';
import { todayString } from '../utils/format';

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Missions that work without the games (the parents can close them). */
const NO_GAME_MISSIONS: PetMissionKind[] = ['learn', 'feed'];

/** Always one learning mission, one about scores and one about playing or caring. */
function missionsFor(pet: IKidPet, date: string): PetDay['missions'] {
  const seed = `${pet.kidId}:${date}:pet-missions`;
  const game = PET_MISSION_GAMES[hash(seed) % PET_MISSION_GAMES.length]!;
  const others: Array<{ id: PetMissionKind; target: number }> = [
    { id: 'feed', target: 1 },
    { id: 'plays', target: 3 },
    { id: 'collect', target: 60 },
    { id: 'all_games', target: 3 },
  ];
  const other = others[hash(`${seed}:2`) % others.length]!;
  return [
    { id: 'learn', target: 1, progress: 0 },
    { id: game, target: petScoreGoal(game, pet.best?.[game] ?? 0), progress: 0 },
    { ...other, progress: 0 },
  ];
}

/** Today's state, started fresh on the first touch of a new day. */
export function petDay(pet: IKidPet): PetDay {
  const today = todayString();
  if (pet.day?.date !== today) {
    pet.day = { date: today, sparkles: 0, xp: 0, missions: missionsFor(pet, today), played: [], bonusPaid: false };
  }
  return pet.day!;
}

/** The missions the kid sees: with the games closed, feeding stands in for the game missions. */
function visibleMissions(day: PetDay, gamesEnabled: boolean): PetDay['missions'] {
  if (gamesEnabled) return day.missions;
  return day.missions.filter((m) => NO_GAME_MISSIONS.includes(m.id));
}

const isDone = (m: { target: number; progress: number }) => m.progress >= m.target;

/**
 * Add progress and pay for whatever it finished. Counting missions (learn, feed, plays, collect)
 * add up; scores (run, jump, catch) and all_games keep the highest value.
 */
export function missionProgress(
  pet: IKidPet,
  gamesEnabled: boolean,
  add: Partial<Record<PetMissionKind, number>>
): { done: PetMissionKind[]; all: boolean } {
  const day = petDay(pet);
  const list = visibleMissions(day, gamesEnabled);
  const done: PetMissionKind[] = [];
  for (const m of list) {
    const value = add[m.id];
    if (!value || isDone(m)) continue;
    const best = m.id === 'run' || m.id === 'jump' || m.id === 'catch' || m.id === 'all_games';
    m.progress = Math.min(m.target, best ? Math.max(m.progress, value) : m.progress + value);
    if (isDone(m)) {
      done.push(m.id);
      pet.sparkles = (pet.sparkles ?? 0) + PET_MISSION_SPARKLES;
    }
  }
  let all = false;
  if (done.length && !day.bonusPaid && list.every(isDone)) {
    all = true;
    day.bonusPaid = true;
    pet.sparkles += PET_MISSIONS_BONUS_SPARKLES;
    pet.xp += PET_MISSIONS_BONUS_XP;
  }
  pet.markModified('day');
  return { done, all };
}

export function petChar(pet: IKidPet): PetCharId {
  return pet.char && PET_CHAR_BY_ID[pet.char] ? pet.char : 'star';
}

export function worldPayload(pet: IKidPet, gamesEnabled: boolean): KidPetWorld {
  const { level, into, need } = petLevelFor(pet.xp);
  const day = petDay(pet);
  const place: PetPlaceId = pet.place && PET_PLACE_BY_ID[pet.place] ? pet.place : 'home';
  const best = Object.fromEntries(PET_GAME_IDS.map((g) => [g, pet.best?.[g] ?? 0])) as Record<PetGameId, number>;
  return {
    level,
    levelXp: into,
    levelNeed: need,
    rank: petRankFor(level),
    nextRank: petNextRank(level),
    sparkles: pet.sparkles ?? 0,
    char: petChar(pet),
    chars: pet.chars?.length ? [...pet.chars] : ['star'],
    place,
    // free places belong to everyone
    places: PET_PLACES.filter((p) => p.cost === 0 || pet.places?.includes(p.id)).map((p) => p.id),
    giftsWaiting: Math.max(0, level - (pet.claimedLevel ?? 1)),
    missions: visibleMissions(day, gamesEnabled).map((m) => ({ id: m.id, target: m.target, progress: m.progress, done: isDone(m) })),
    best,
    gameSparklesLeft: Math.max(0, PET_GAME_SPARKLES_PER_DAY - day.sparkles),
    gamesEnabled,
    room: cleanRoom(pet.room, ownedFurniture(pet.furniture)),
    furniture: ownedFurniture(pet.furniture),
  };
}
