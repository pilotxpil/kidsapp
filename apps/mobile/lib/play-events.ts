/**
 * Tiny event bus for the 2.5 play layer.
 * - presentWinExtras: a win came back with a sticker and/or Piko grew; the kid layout's
 *   PlayRewardHost shows the reveal, wherever the win happened.
 * - notifyPlayChanged: something on the kid home changed (a game finished), so its cards refresh.
 * - presentLevelUp: the kid reached a new level (queued with the rest, never on top of them).
 * - setCelebrationBusy: another celebration (badges) is on screen; the queue waits for it.
 */
import type { StickerDrop } from '@kidsapp/shared';

export interface WinExtras {
  sticker?: StickerDrop;
  petGrewTo?: number;
  levelUp?: number;
}

type Listener<T> = (value: T) => void;

const extrasListeners = new Set<Listener<WinExtras>>();
const changeListeners = new Set<Listener<void>>();

export function presentWinExtras(extras: WinExtras | null | undefined): void {
  if (!extras || (!extras.sticker && extras.petGrewTo == null && extras.levelUp == null)) return;
  const payload = { sticker: extras.sticker, petGrewTo: extras.petGrewTo, levelUp: extras.levelUp };
  extrasListeners.forEach((l) => l(payload));
}

export function presentLevelUp(level: number): void {
  presentWinExtras({ levelUp: level });
}

const busy = new Set<string>();
const busyListeners = new Set<Listener<void>>();

export function setCelebrationBusy(key: string, on: boolean): void {
  if (on === busy.has(key)) return;
  if (on) busy.add(key);
  else busy.delete(key);
  busyListeners.forEach((l) => l());
}

export function isCelebrationBusy(): boolean {
  return busy.size > 0;
}

export function subscribeCelebrationBusy(listener: Listener<void>): () => void {
  busyListeners.add(listener);
  return () => busyListeners.delete(listener);
}

export function subscribeWinExtras(listener: Listener<WinExtras>): () => void {
  extrasListeners.add(listener);
  return () => extrasListeners.delete(listener);
}

export function notifyPlayChanged(): void {
  changeListeners.forEach((l) => l());
}

export function subscribePlayChanged(listener: Listener<void>): () => void {
  changeListeners.add(listener);
  return () => changeListeners.delete(listener);
}

const happyListeners = new Set<Listener<void>>();

/** A celebration just closed (sticker, level, Piko grew): a good moment to ask for something. */
export function notifyHappyMoment(): void {
  happyListeners.forEach((l) => l());
}

export function subscribeHappyMoment(listener: Listener<void>): () => void {
  happyListeners.add(listener);
  return () => happyListeners.delete(listener);
}
