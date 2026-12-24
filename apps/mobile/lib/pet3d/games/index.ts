import type { PetGameId } from '@kidsapp/shared';
import type { GameOptions, PetGame } from './base';
import { CatchGame } from './catch';
import { JumpGame } from './jump';
import { RunGame } from './run';

export type { GameHooks, GameOptions, GameStatus, PetGame, Swipe } from './base';

export function createPetGame(id: PetGameId, opts: GameOptions): PetGame {
  if (id === 'run') return new RunGame(opts);
  if (id === 'jump') return new JumpGame(opts);
  return new CatchGame(opts);
}
