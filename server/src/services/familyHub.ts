/** What the kid home and the family screens show of races, swaps, the boss and the parents' riddles. */
import { resolveKidPlaySettings, type KidSocial, type PlayHubFamily } from '@kidsapp/shared';
import type { IUser } from '../models/User';
import { getFamilyBoss } from './boss';
import { duelCounts, listDuels, paidDuelsLeft } from './duels';
import { kidFamilyRiddles } from './familyRiddles';
import { familyKids } from './siblings';
import { listTrades, tradesWaiting } from './trades';

export async function getFamilyHub(kid: IUser): Promise<PlayHubFamily> {
  const [boss, duels, trades, riddles] = await Promise.all([getFamilyBoss(kid), duelCounts(kid), tradesWaiting(kid), kidFamilyRiddles(kid)]);
  const games = resolveKidPlaySettings(kid.playSettings).petGames;
  const from = boss.kids.find((k) => k.kidId === duels.fromId)?.name;
  return {
    siblings: boss.kids.length - 1,
    boss,
    duelsWaiting: games ? duels.waiting : 0,
    ...(from ? { duelFrom: from } : {}),
    duelResults: duels.results,
    tradesWaiting: trades,
    riddles,
  };
}

export async function getKidSocial(kid: IUser): Promise<KidSocial> {
  const { cards } = await familyKids(kid.familyId);
  const [duels, trades, left] = await Promise.all([listDuels(kid, cards), listTrades(kid, cards), paidDuelsLeft(kid._id)]);
  return {
    siblings: [...cards.values()].filter((c) => c.kidId !== String(kid._id)),
    duels,
    trades,
    paidDuelsLeft: left,
    gamesEnabled: resolveKidPlaySettings(kid.playSettings).petGames,
  };
}
