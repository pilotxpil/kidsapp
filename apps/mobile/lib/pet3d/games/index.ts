import type { PetGameId } from '@kidsapp/shared';
import type { GameOptions, PetGame } from './base';
import { CatchGame } from './catch';
import { GatesGame } from './gates';
import { JumpGame } from './jump';
import { RunGame } from './run';

export { RunGame } from './run';
export type { GhostRun } from './ghost';
export type { GameHooks, GameOptions, GameStatus, PetGame, Swipe } from './base';

export function createPetGame(id: PetGameId, opts: GameOptions): PetGame {
  if (id === 'run') return new RunGame(opts);
  if (id === 'jump') return new JumpGame(opts);
  if (id === 'gates') return new GatesGame(opts);
  return new CatchGame(opts);
}
