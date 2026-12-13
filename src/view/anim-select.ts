import type { Player } from '../sim/player';
import type { AnimKey } from './clip-map';

/** Which animation the player's sim state shows; `restart` replays a one-shot on entry. */
export function animForPlayer(p: Player): { key: AnimKey; restart: boolean } {
  const entered = p.stateTicks <= 1;
  switch (p.state) {
    case 'idle':
      return { key: 'idle', restart: false };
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
