import type { Sim } from './sim';

const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

function mix(h: number, n: number): number {
  let v = n | 0;
  for (let i = 0; i < 4; i++) {
    h ^= v & 0xff;
    h = Math.imul(h, FNV_PRIME) >>> 0;
    v >>>= 8;
  }
  return h;
}

function mixString(h: number, s: string): number {
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, FNV_PRIME) >>> 0;
  }
  return h;
}

/** Quantized (×1000) state of every entity, FNV-1a. Equal hashes mean equal games. */
export function simHash(sim: Sim): string {
  let h = FNV_OFFSET;
  h = mix(h, sim.tick);
  h = mix(h, sim.rng.state);
  const p = sim.player;
  for (const n of [p.body.x, p.body.y, p.body.vx, p.body.vy]) h = mix(h, Math.round(n * 1000));
  h = mix(h, p.facing);
  h = mixString(h, p.state);
  h = mix(h, p.health);
  h = mix(h, p.moveTick);
  h = mix(h, sim.hitstop);
  h = mix(h, sim.slowmoTicks);
  h = mix(h, Math.round(sim.style.points));
  for (const a of sim.actors) {
    for (const n of [a.body.x, a.body.y, a.body.vx, a.body.vy])
      h = mix(h, Math.round(n * 1000));
    h = mix(h, Math.round(a.health * 1000));
  }
  h = mix(h, sim.arenaLocked ? 1 : 0);
  if (sim.boss) {
    h = mixString(h, sim.boss.state);
    h = mix(h, sim.boss.phase);
    if (sim.boss.kind === 'skunk') {
      h = mix(h, sim.boss.facing);
      h = mix(h, sim.boss.stateTicks);
    } else {
      for (const v of sim.boss.vines) h = mix(h, Math.round(v.x * 1000) + v.ticks);
      for (const w of sim.boss.waves) h = mix(h, Math.round(w.x * 1000));
    }
  }
  h = mix(h, p.inventory.shurikens);
  for (const n of Object.values(p.inventory.bombs)) h = mix(h, n);
  h = mix(h, p.bombCharge);
  for (const pr of sim.projectiles) {
    h = mixString(h, pr.kind);
    for (const n of [pr.body.x, pr.body.y]) h = mix(h, Math.round(n * 1000));
  }
  for (const c of sim.clouds) h = mix(h, c.ticks);
  h = mix(h, sim.score);
  h = mix(h, sim.respawning);
  h = mix(h, sim.suppressed);
  h = mixString(h, p.weapon + sim.checkpoint.id);
  for (const pk of sim.pickups) h = mix(h, pk.collected ? 1 : 0);
  for (const d of sim.drops) h = mix(h, Math.round(d.body.x * 1000));
  return h.toString(16).padStart(8, '0');
}
