import { describe, expect, it } from 'vitest';
import { whisperingOaks } from '../src/levels/whispering-oaks';
import { Sim } from '../src/sim/sim';
import { Pad } from './helpers/pad';

/** Hazel on the canopy floor just short of the two trunks, with no enemies about. */
function setup() {
  const sim = new Sim({ ...whisperingOaks, enemies: [] }, 'normal', 1);
  sim.player.body.x = 143;
  sim.player.body.y = 0;
  const pad = new Pad(sim);
  pad.run(20);
  return { sim, pad };
}

describe('canopy trunks', () => {
  it('stop a run: the gap under them is only slide-high', () => {
    const { sim, pad } = setup();
    pad.run(360, () => ['right']);
    expect(sim.player.body.x).toBeLessThan(146);
  });

  it('let a slide through both', () => {
    const { sim, pad } = setup();
    pad.run(600, (t) => (t % 60 === 0 ? ['right', 'down', 'dodge'] : ['right', 'down']));
    expect(sim.player.body.x).toBeGreaterThan(152.5);
  });
});
