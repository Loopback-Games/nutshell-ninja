import { moveBody } from '../body';
import type { Attack } from '../combat';
import { DT } from '../loop';
import type { Sim } from '../sim';
import { BOMB_GRAVITY } from '../throwables';
import { Enemy } from './enemy';

/** Alley cats crouch before springing. The direction locks while the tail twitches. */
export class AlleyCat extends Enemy {
  readonly kind = 'cat';
  state: 'watch' | 'crouch' | 'pounce' | 'recover' | 'ko' = 'watch';
  private serial = 0;

  constructor(id: number, x: number, y: number) {
    super(id, x, y, 6, 0.43, 0.72);
  }

  protected override calm() {
    this.enter('recover');
  }

  protected override strike(sim: Sim): Attack[] {
    return this.state === 'pounce' ? [this.contact(sim, 2, this.serial, true)] : [];
  }

  protected think(sim: Sim) {
    const b = this.body;
    const dx = sim.player.body.x - b.x;
    b.vx = 0;
    switch (this.state) {
      case 'watch':
        this.facing = dx < 0 ? -1 : 1;
        if (b.grounded && Math.abs(dx) < 5.2 && Math.abs(sim.player.body.y - b.y) < 1.7) {
          this.enter('crouch');
          sim.emit('hiss', b.x, b.y);
        }
        break;
      case 'crouch':
        if (this.stateTicks >= 56) {
          b.grounded = false;
          b.vy = 8.5;
          this.serial++;
          this.enter('pounce');
        }
        break;
      case 'pounce':
        if (b.grounded || b.wall !== 0) this.enter('recover');
        else b.vx = this.facing * 9.5 * sim.params.enemySpeedMul;
        break;
      case 'recover':
        if (this.stateTicks > 95 / sim.params.aggression) this.enter('watch');
        break;
    }
    this.fall(sim);
  }
}

/** A market scavenger aims at the last place it saw Hazel, then ducks for another fruit. */
export class Raccoon extends Enemy {
  readonly kind = 'raccoon';
  state: 'watch' | 'aim' | 'rummage' | 'ko' = 'watch';
  private target = { x: 0, y: 0 };

  constructor(id: number, x: number, y: number) {
    super(id, x, y, 5, 0.39, 0.91);
  }

  protected override calm() {
    this.enter('rummage');
  }

  protected think(sim: Sim) {
    const b = this.body;
    const p = sim.player.body;
    b.vx = 0;
    this.fall(sim);
    if (this.state === 'watch') {
      this.facing = p.x < b.x ? -1 : 1;
      if (b.grounded && Math.abs(p.x - b.x) < 8 && Math.abs(p.y - b.y) < 4) {
        this.target = { x: p.x, y: p.y + 0.28 };
        this.enter('aim');
      }
    } else if (this.state === 'aim' && this.stateTicks >= 60) {
      const x = b.x + this.facing * 0.33;
      const y = b.y + 0.89;
      const time = 0.68 / sim.params.enemySpeedMul;
      const vx = (this.target.x - x) / time;
      const vy = (this.target.y - y) / time + (BOMB_GRAVITY * (time + DT)) / 2;
      sim.addProjectile('persimmon', 'enemy', this.id, x, y, vx, vy);
      sim.emit('toss', x, y);
      this.enter('rummage');
    } else if (this.state === 'rummage' && this.stateTicks >= 155 / sim.params.aggression) {
      this.enter('watch');
    }
  }
}

/** A pigeon flutters above its perch, dives in a straight line, then flaps home. */
export class Pigeon extends Enemy {
  readonly kind = 'pigeon';
  protected override readonly flies = true;
  state: 'perch' | 'flutter' | 'dive' | 'return' | 'ko' = 'perch';
  private serial = 0;

  constructor(id: number, x: number, y: number) {
    super(id, x, y, 4, 0.31, 0.55);
  }

  protected override calm() {
    this.enter('return');
  }

  protected override strike(sim: Sim): Attack[] {
    return this.state === 'dive' ? [this.contact(sim, 2, this.serial, true)] : [];
  }

  protected think(sim: Sim) {
    const b = this.body;
    const dx = sim.player.body.x - b.x;
    const dy = sim.player.body.y + 0.15 - b.y;
    const distance = Math.hypot(dx, dy);
    if (this.state === 'perch') {
      this.facing = dx < 0 ? -1 : 1;
      b.vx = b.vy = 0;
      if (this.stateTicks > 65 && distance < 6.5) {
        this.enter('flutter');
        sim.emit('coo', b.x, b.y);
      }
    } else if (this.state === 'flutter') {
      this.facing = dx < 0 ? -1 : 1;
      b.vy = this.stateTicks < 45 ? 3.4 : 0;
      if (this.stateTicks >= 82) {
        const speed = (9 * sim.params.enemySpeedMul) / Math.max(distance, 0.1);
        b.vx = dx * speed;
        b.vy = dy * speed;
        this.serial++;
        this.enter('dive');
      }
    } else if (this.state === 'dive') {
      if (b.grounded || b.wall !== 0 || this.stateTicks > 82) this.enter('return');
    } else if (this.state === 'return') {
      const x = this.home.x - b.x;
      const y = this.home.y - b.y;
      const speed = 4.2;
      const dist = Math.hypot(x, y);
      if (dist < speed * DT) {
        b.x = this.home.x;
        b.y = this.home.y;
        b.vx = b.vy = 0;
        this.enter('perch');
      } else {
        this.facing = x < 0 ? -1 : 1;
        b.vx = (speed * x) / dist;
        b.vy = (speed * y) / dist;
      }
    }
    // A dive can finish above another balcony. Descend through it on the way home.
    moveBody(b, sim.world, DT, { dropThrough: this.state === 'return' });
  }
}
