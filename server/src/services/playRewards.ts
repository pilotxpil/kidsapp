/** What every daily success gives on top of its coins: a sticker for the album and pet growth. */
import type { PetXpSource, StickerDrop, StickerSource } from '@kidsapp/shared';
import type { IUser } from '../models/User';
import { dropSticker } from './stickers';
import { petCheer } from './pet';
import { checkBoss } from './boss';

export interface WinExtras {
  sticker?: StickerDrop;
  /** New pet stage, when this win made Piko grow. */
  petGrewTo?: number;
}

export async function winExtras(kid: IUser, source: StickerSource & PetXpSource): Promise<WinExtras> {
  // A failure here must never cost the kid the win they already got.
  // One after the other: a gold sticker adds sparkles to the same pet document petCheer saves.
  const sticker = await dropSticker(kid, source).catch((err) => {
    console.error('[play] sticker drop failed', err);
    return undefined;
  });
  const petGrewTo = await petCheer(kid, source).catch((err) => {
    console.error('[play] pet cheer failed', err);
    return undefined;
  });
  checkBoss(kid.familyId);
  return { ...(sticker ? { sticker } : {}), ...(petGrewTo != null ? { petGrewTo } : {}) };
}
