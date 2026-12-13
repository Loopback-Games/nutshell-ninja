import { SIM_HZ } from '../sim/loop';
import type { Player } from '../sim/player';
import type { AnimKey } from './clip-map';

/** The first ticks after a throw restart the throw clip. */
const THROW_RESTART_FROM = 19;

/** Which animation the player's sim state shows; `restart` replays a one-shot on entry. */
export function animForPlayer(p: Player): { key: AnimKey; restart: boolean } {
  const entered = p.stateTicks <= 1;
  const freeHands =
    p.state === 'idle' ||
    p.state === 'run' ||
    p.state === 'jump' ||
    p.state === 'fall' ||
    p.state === 'glide';
  if (freeHands && (p.throwAnim > 0 || p.bombCharge >= 0)) {
    return { key: 'throw', restart: p.throwAnim >= THROW_RESTART_FROM };
  }
  switch (p.state) {
    case 'idle':
      return {
        key: p.stateTicks % (24 * SIM_HZ) >= 9 * SIM_HZ ? 'idleLook' : 'idle',
        restart: false,
      };
    case 'run':
      return { key: 'run', restart: false };
    case 'jump':
      return { key: p.body.vy > 0 ? 'jump' : 'fall', restart: entered };
    case 'fall':
      return { key: 'fall', restart: false };
    case 'doubleJump':
      return { key: 'flip', restart: entered };
    case 'wallCling':
      return { key: 'wallCling', restart: false };
    case 'glide':
      return { key: 'glide', restart: false };
    case 'dodge':
      return { key: 'dodge', restart: entered };
    case 'slide':
      return { key: 'slide', restart: entered };
    case 'hurt':
      return { key: 'hurt', restart: entered };
    case 'ko':
      return { key: 'ko', restart: entered };
    case 'block':
      return { key: 'block', restart: entered };
    case 'throw':
      return { key: 'throw', restart: entered };
    case 'attack':
      return { key: p.move?.anim ?? 'light1', restart: entered };
  }
}
