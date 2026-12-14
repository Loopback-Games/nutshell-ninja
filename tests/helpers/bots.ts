import { ACTION_BIT, nextFrame, type Action } from '../../src/sim/input';
import {
  findScript,
  held,
  REACH_TICKS,
  REACH_TOLERANCE,
  type ScriptState,
} from '../../src/sim/reach';
import { ReplayRecorder, simForReplay, type ReplayFile } from '../../src/sim/replay';
import { simHash } from '../../src/sim/hash';
import type { LevelDef, Vec2 } from '../../src/sim/level';
import type { Sim } from '../../src/sim/sim';
import type { Difficulty } from '../../src/sim/difficulty';

/** A bot decides the held buttons for the next tick from the sim as it is now. */
export type Bot = (sim: Sim) => Action[];

/** Runs a bot from a fresh sim until `done` or `maxTicks`, recording a replay. */
export function record(
  level: LevelDef,
  meta: { difficulty: Difficulty; seed: number; start?: Vec2 },
  bot: Bot,
  done: (sim: Sim) => boolean,
  maxTicks: number,
): { file: ReplayFile; sim: Sim; ok: boolean } {
  const base = { version: 1 as const, level: level.id, runs: [], ...meta };
  const sim = simForReplay(level, base);
  const rec = new ReplayRecorder({
    seed: meta.seed,
    level: level.id,
    difficulty: meta.difficulty,
    ...(meta.start ? { start: meta.start } : {}),
  });
  let prev = 0;
  let ok = false;
  for (let t = 0; t < maxTicks; t++) {
    const mask = bot(sim).reduce((m, a) => m | ACTION_BIT[a], 0);
    const axis = (mask & ACTION_BIT.right ? 1 : 0) - (mask & ACTION_BIT.left ? 1 : 0);
    const f = nextFrame(prev, mask, axis);
    prev = mask;
    rec.push(f);
    sim.step(f);
    sim.drainEvents();
    if (done(sim)) {
      ok = true;
      break;
    }
  }
  return { file: rec.toFile(simHash(sim)), sim, ok };
}

/** Follows the level's route edges with the validator's own jump scripts, hopping enemies. */
export function routeBot(level: LevelDef): Bot {
  let edge = 0;
  let plan: {
    script: Parameters<typeof held>[0];
    k: number;
    to: Vec2;
    s: ScriptState;
    t: number;
  } | null = null;
  const arrived = (sim: Sim, to: Vec2) => {
    const b = sim.player.body;
    return (
      b.grounded &&
      Math.abs(b.x - to.x) <= REACH_TOLERANCE &&
      Math.abs(b.y - to.y) <= REACH_TOLERANCE
    );
  };
  const start = (sim: Sim, to: Vec2) => {
    const b = sim.player.body;
    const found = findScript(level, { x: b.x, y: b.y }, to);
    const dir = found?.dir ?? (to.x >= b.x ? 1 : -1);
    plan = {
      script: found?.script ?? 'doubleGlide',
      k: found?.k ?? 0,
      to,
      t: 0,
      s: { dir, jumpedAt: -1, doubled: false, prevJump: false, passed: false },
    };
  };
  return (sim) => {
    const p = sim.player;
    if (p.state === 'ko' || sim.respawning > 0) {
      plan = null;
      return [];
    }
    const b = p.body;
    // An enemy on the ground just ahead: hop it with a double jump and a glide.
    const dir = b.x <= (level.route[edge]?.to.x ?? b.x) ? 1 : -1;
    const threat = sim.actors.find(
      (a) =>
        a.health > 0 &&
        (a.body.x - b.x) * dir > 0 &&
        Math.abs(a.body.x - b.x) < 3.2 &&
        Math.abs(a.body.y - b.y) < 1,
    );
    if (threat && b.grounded && plan?.script !== 'doubleGlide') {
      plan = {
        script: 'doubleGlide',
        k: 0,
        to: { x: threat.body.x + dir * 4, y: b.y },
        t: 0,
        s: { dir, jumpedAt: -1, doubled: false, prevJump: false, passed: false },
      };
    }
    const target = level.route[edge];
    if (!target) return [];
    if (!plan) start(sim, target.to);
    const cur = plan;
    if (!cur) return [];
    if (arrived(sim, cur.to) || cur.t > REACH_TICKS * 1.5) {
      if (arrived(sim, target.to)) edge++;
      plan = null;
      return [];
    }
    const out = held(cur.script, cur.k, cur.t, p, cur.s, cur.to);
    cur.s.prevJump = out.includes('jump');
    cur.t++;
    return out;
  };
}

/**
 * Fights the Bramble Badger: walks in, keeps close and strings light attacks, jumps
 * shockwaves and charges, steps off vine tells, and taps block through the claw combo so the
 * strikes are parried.
 */
export function bossBot(): Bot {
  let t = 0;
  let jumpHold = 0;
  return (sim) => {
    t++;
    const p = sim.player;
    const b = p.body;
    const boss = sim.boss;
    if (p.state === 'ko' || sim.respawning > 0) return [];
    if (!boss) return ['right'];
    if (boss.kind !== 'badger' || sim.bossDefeated || boss.state === 'ko') return [];
    const out: Action[] = [];
    if (jumpHold > 0) {
      jumpHold--;
      out.push('jump');
    }
    const dx = boss.body.x - b.x;
    const toward: Action = dx > 0 ? 'right' : 'left';
    const away: Action = dx > 0 ? 'left' : 'right';
    const arena = sim.arenaLocked;
    // Vines: step clear of any tell or standing vine near her.
    const vine = boss.vines.find((v) => Math.abs(v.x - b.x) < 1.5);
    if (vine) {
      const roomLeft = arena ? b.x - arena.minX : 10;
      const roomRight = arena ? arena.maxX - b.x : 10;
      const side: Action = (vine.x > b.x ? roomLeft > 2 : roomRight < 2) ? 'left' : 'right';
      return [...out, side];
    }
    // Shockwaves and the charge: jump them when they are close.
    const wave = boss.waves.find((w) => (b.x - w.x) * w.dir > 0 && Math.abs(b.x - w.x) < 1.8);
    const charging = boss.state === 'charge' && Math.abs(dx) < 3.2;
    if ((wave || charging) && b.grounded && jumpHold === 0) {
      jumpHold = charging ? 30 : 18;
      return ['jump'];
    }
    if (boss.state === 'clawTell' || boss.state === 'claw') {
      // A fresh press every few ticks keeps a parry ready for each strike.
      if (t % 5 === 0) out.push('block');
      return out;
    }
    if (
      boss.state === 'chargeWindup' ||
      boss.state === 'slamWindup' ||
      boss.state === 'slamAir'
    ) {
      // Back off a little; the jump above handles what comes.
      if (Math.abs(dx) < 3) out.push(away);
      return out;
    }
    if (Math.abs(dx) > 1.25) out.push(toward);
    else if (p.facing !== (dx > 0 ? 1 : -1)) out.push(toward);
    if (Math.abs(dx) < 1.6 && t % 8 < 4) out.push('light');
    return out;
  };
}
