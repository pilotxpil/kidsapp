/** One call for the kid home: Piko, the first-week quest, album progress and the running event. */
import { activeRiddleEvent, riddleEventDay, type KidPlayHub } from '@kidsapp/shared';
import type { IUser } from '../models/User';
import { todayString } from '../utils/format';
import { getPet } from './pet';
import { getWelcomeQuest } from './welcomeQuest';
import { getStickerAlbum } from './stickers';

export async function getPlayHub(kid: IUser): Promise<KidPlayHub> {
  const today = todayString();
  const [pet, quest, album] = await Promise.all([getPet(kid), getWelcomeQuest(kid), getStickerAlbum(kid)]);
  const event = activeRiddleEvent(today);
  return {
    pet,
    quest,
    album: { owned: album.owned, total: album.total },
    ...(event
      ? { event: { id: event.id, title: event.title, day: riddleEventDay(event, today), days: riddleEventDay(event, event.to) } }
      : {}),
  };
}

