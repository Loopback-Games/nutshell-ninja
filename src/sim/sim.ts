import { bodyBox } from './body';
import { Badger } from './boss/badger';
import { Skunk } from './boss/skunk';
import { CollisionWorld, overlaps, type Box, type Collider } from './collision';
import { applyKnockback, resolveHits, type Actor, type Attack } from './combat';
import { spawnEnemy } from './enemies';
import { DIFFICULTY, type Difficulty, type DifficultyParams } from './difficulty';
import type { InputFrame } from './input';
import { solid, type LevelDef } from './level';
import { Player } from './player';
import { Rng } from './rng';
import { RunStats } from './stats';
import { StyleMeter } from './style';
import { collectPickups, touchCheckpoints, type Checkpoint, type PickupState } from './pickups';
import {
  CONFUSE_LINGER_TICKS,
  Drop,
  INVENTORY_START,
  PROJECTILE_HIT_BASE,
  Projectile,
  REFLECTED_STINGER,
  rollDrop,
  type Cloud,
  type DropKind,
  type ProjectileKind,
} from './throwables';

export interface SimEvent {
  type: string;
  x: number;
  y: number;
  data?: Record<string, number | string>;
}

const PARRY_STUN_TICKS = 60;
const PARRY_SLOWMO_TICKS = 60;
const BLOCK_HITSTOP_TICKS = 4;
const SHIELD_HITSTOP_TICKS = 3;
/** A shell bounces the attacker back by this, away from the shell. */
const SHELL_RECOIL = { x: 4, y: 3 };
/** Water: health lost, then a fade of this long before she is back at the checkpoint. */
export const WATER_DAMAGE = 2;
export const RESPAWN_FADE_TICKS = 60;
/** A knocked-out player lies this long before the respawn fade starts. */
export const KO_LIE_TICKS = 90;
export const THORN_DAMAGE = 1;
export const THORN_KNOCKBACK = { x: 0, y: 8 };
export const THORN_GRACE_TICKS = 60;

/**
 * The whole game state, advanced one fixed tick at a time from input frames. Nothing here reads
 * a clock, the DOM, or an unseeded random source, so the same inputs replay the same game.
 */
export class Sim {
  tick = 0;
  readonly world: CollisionWorld;
  readonly player: Player;
  readonly params: DifficultyParams;
  readonly style = new StyleMeter();
  /** Tallies for the results screen; not part of the replay hash. */
  readonly stats = new RunStats();
  readonly actors: Actor[] = [];
  readonly projectiles: Projectile[] = [];
  readonly clouds: Cloud[] = [];
  readonly drops: Drop[] = [];
  readonly pickups: PickupState[];
  /** Score from berries. */
  score = 0;
  /** Level pickup indexes of the scrolls found, ascending. */
  readonly scrolls: number[] = [];
  /** Where the next respawn puts her: the level spawn until a checkpoint is lit. */
  checkpoint: Checkpoint;
  /** Fade ticks left before she reappears at the checkpoint; the world holds still meanwhile. */
  respawning = 0;
  /**
   * Buttons held when she respawned. They don't count as presses until released, so a button
   * held through the fade can't fire on arrival.
   */
  suppressed = 0;
  rng: Rng;
  /** Ticks left in which nothing moves (impact freeze). */
  hitstop = 0;
  /** Ticks left of parry slow motion: actors update on even ticks only. */
  slowmoTicks = 0;
  private events: SimEvent[] = [];
  private landed = new Set<string>();
  /** Presses that arrived during frozen ticks, delivered on the next live tick. */
  private pendingPressed = 0;
  private nextId = 1;
  private respawnFull = false;
  private koTicks = 0;
  private thornGrace = 0;
  /** Which level enemy entry each live actor came from, for section resets. */
  private readonly spawnIndex = new Map<number, number>();
  /** The arena boss stays available through the victory animation. */
  boss: Badger | Skunk | null = null;
  /** The arena while its walls are closed. */
  arenaLocked: Box | null = null;
  bossDefeated = false;
  /** The tick the boss fell: the run's clear time. */
  finishTick: number | null = null;
  /** Knockouts and fatal falls this run. */
  deaths = 0;
  private arenaWalls: Collider[] = [];

  constructor(
    readonly level: LevelDef,
    readonly difficulty: Difficulty,
    readonly seed: number,
  ) {
    this.params = DIFFICULTY[difficulty];
    this.world = new CollisionWorld(level.colliders);
    this.player = new Player(level.spawn.x, level.spawn.y, this.params.playerHealth);
    this.rng = new Rng(seed);
    this.checkpoint = { id: 'spawn', x: level.spawn.x, y: level.spawn.y };
    this.pickups = level.pickups.map((p, index) => ({ ...p, index, collected: false }));
    level.enemies.forEach((_, i) => this.spawnEntry(i));
  }

  private spawnEntry(i: number): void {
    const e = this.level.enemies[i];
    if (!e) return;
    const a = spawnEnemy(e.kind, this.nextId, e.x, e.y, e.perch);
    this.spawnIndex.set(a.id, i);
    this.addActor(a);
  }

  /** A fresh actor or projectile id. */
  allocId(): number {
    return this.nextId++;
  }

  addActor(a: Actor): void {
    this.nextId = Math.max(this.nextId, a.id + 1);
    this.actors.push(a);
  }

  addProjectile(
    kind: ProjectileKind,
    team: 'player' | 'enemy',
    ownerId: number,
    x: number,
    y: number,
    vx: number,
    vy: number,
  ): Projectile {
    const p = new Projectile(this.nextId++, kind, team, ownerId, x, y, vx, vy);
    this.projectiles.push(p);
    return p;
  }

  spawnDrop(kind: DropKind, x: number, y: number): Drop {
    const d = new Drop(this.nextId++, kind, x, y);
    this.drops.push(d);
    return d;
  }

  step(input: InputFrame): void {
    if (this.hitstop > 0) {
      this.hitstop--;
      this.pendingPressed |= input.pressed;
      this.tick++;
      return;
    }
    if (this.respawning > 0) {
      this.respawning--;
      if (this.respawning > 0) {
        this.tick++;
        return;
      }
      this.respawn();
      this.suppressed = input.held;
    }
    const pressed = (input.pressed | this.pendingPressed) & ~this.suppressed;
    this.suppressed &= input.held;
    const frame: InputFrame = { ...input, pressed };
    this.pendingPressed = 0;
    const slow = this.slowmoTicks > 0;
    if (slow) this.slowmoTicks--;
    const actorsRun = !slow || this.tick % 2 === 0;

    this.stepPlayer(frame);
    this.stepWorld();
    this.stepClouds();
    if (actorsRun) for (const a of this.actors) a.update(this);
    for (let i = this.actors.length - 1; i >= 0; i--) {
      const a = this.actors[i];
      if (!a?.removed) continue;
      this.actors.splice(i, 1);
      this.spawnIndex.delete(a.id);
      if (a === this.boss) {
        this.defeatBoss();
        continue;
      }
      const p = this.player;
      const kind = rollDrop(this.rng, p.health < p.maxHealth);
      if (kind) this.spawnDrop(kind, a.body.x, a.body.y + 0.2);
    }
    // Iterate by index: a pinecone adds bomblets while the list is being updated.
    for (let i = 0; i < this.projectiles.length; i++) this.projectiles[i]?.update(this);
    for (const d of this.drops) d.update(this);
    this.resolveCombat(actorsRun);
    prune(this.projectiles);
    prune(this.drops);
    this.style.update();
    this.tick++;
  }

  /** Pickups, checkpoints, hazards and the KO countdown: what the player touches. */
  private stepWorld(): void {
    const p = this.player;
    if (this.thornGrace > 0) this.thornGrace--;
    if (p.state === 'ko') {
      if (++this.koTicks >= KO_LIE_TICKS) {
        this.deaths++;
        this.startRespawn(true);
      }
      return;
    }
    if (p.body.y < this.level.bounds.minY) {
      this.deaths++;
      this.startRespawn(true);
      return;
    }
    collectPickups(this);
    touchCheckpoints(this);
    this.touchTriggers();
    const { x, y } = p.body;
    if (p.body.hazard === 'water') {
      p.health = Math.max(0, p.health - WATER_DAMAGE);
      this.style.onHurt();
      this.emit('splash', x, y, { damage: WATER_DAMAGE });
      if (p.health <= 0) this.deaths++;
      this.startRespawn(p.health <= 0);
    } else if (p.body.hazard === 'thorns' && this.thornGrace === 0 && !p.invulnerable) {
      this.thornGrace = THORN_GRACE_TICKS;
      this.style.onHurt();
      const result = p.takeHit(THORN_DAMAGE, THORN_KNOCKBACK);
      this.emit('thorns', x, y, { damage: THORN_DAMAGE });
      if (result === 'ko') this.emit('playerKo', x, y);
    }
  }

  /** Arena lock and boss start: the player walking into the clearing begins the fight. */
  private touchTriggers(): void {
    const arena = this.level.arena;
    if (!arena || this.bossDefeated) return;
    const box = bodyBox(this.player.body);
    for (const t of this.level.triggers) {
      if (!overlaps(t.box, box)) continue;
      if (t.kind === 'arenaLock' && !this.arenaLocked) this.lockArena(arena);
      if (t.kind === 'bossStart' && !this.boss) {
        if (!this.arenaLocked) this.lockArena(arena);
        this.boss =
          t.value === 'skunk'
            ? new Skunk(this.allocId(), arena, this.params)
            : new Badger(this.allocId(), arena, this.params);
        this.addActor(this.boss);
        this.emit('bossStart', this.boss.body.x, this.boss.body.y, { boss: t.value });
      }
    }
  }

  private lockArena(arena: Box): void {
    const top = arena.maxY + 10;
    this.arenaWalls = [
      solid(arena.minX - 1, arena.minX, top, arena.minY - 6),
      solid(arena.maxX, arena.maxX + 1, top, arena.minY - 6),
    ];
    for (const w of this.arenaWalls) this.world.add(w);
    this.arenaLocked = arena;
    // Once the walls shut, losing restarts inside them, not back in the gauntlet.
    this.checkpoint = { id: 'arena', x: arena.minX + 2, y: arena.minY };
    this.emit('arenaLock', arena.minX, arena.minY);
  }

  private defeatBoss(): void {
    this.bossDefeated = true;
    this.stats.bossDefeated = true;
    this.finishTick = this.tick;
    for (const w of this.arenaWalls) this.world.remove(w);
    this.arenaWalls = [];
    this.arenaLocked = null;
    const b = this.boss?.body;
    this.emit('bossDefeated', b?.x ?? 0, b?.y ?? 0);
  }

  /** The pause menu's Restart from Checkpoint: a full reset that is not counted as a death. */
  restartFromCheckpoint(): void {
    if (this.respawning > 0) return;
    this.stats.restarts++;
    this.startRespawn(true);
  }

  private startRespawn(full: boolean): void {
    this.respawning = RESPAWN_FADE_TICKS;
    this.respawnFull = full;
    this.koTicks = 0;
    this.emit('fade', this.player.body.x, this.player.body.y);
  }

  /**
   * Back at the active checkpoint. After a KO: full health, ammo topped up to the starting
   * kit and the checkpoint's section's enemies reset. Collected pickups stay collected.
   */
  private respawn(): void {
    const p = this.player;
    const cp = this.checkpoint;
    p.respawn(cp.x, cp.y, this.respawnFull ? p.maxHealth : p.health);
    if (this.respawnFull) {
      const inv = p.inventory;
      inv.shurikens = Math.max(inv.shurikens, INVENTORY_START.shurikens);
      for (const k of ['chestnut', 'pinecone', 'puffball'] as const) {
        inv.bombs[k] = Math.max(inv.bombs[k], INVENTORY_START.bombs[k]);
      }
      this.resetSection(cp.x);
      const boss = this.boss;
      // A boss already knocked out (say, by a bomb while Hazel was down) stays down.
      if (boss && !this.bossDefeated && boss.state !== 'ko' && boss.health > 0) {
        // The fight restarts from the top of the boss's current phase.
        if (boss.kind === 'badger') {
          boss.clearHazards(this);
          const gone = new Set(boss.summoned);
          for (let i = this.actors.length - 1; i >= 0; i--) {
            const a = this.actors[i];
            if (a && gone.has(a.id)) this.actors.splice(i, 1);
          }
        }
        boss.resetToPhaseStart();
      }
    }
    this.projectiles.length = 0;
    this.clouds.length = 0;
    this.hitstop = 0;
    this.slowmoTicks = 0;
    this.landed.clear();
    this.emit('respawn', cp.x, cp.y, { checkpoint: cp.id });
  }

  private resetSection(x: number): void {
    const section = this.level.sections.find((s) => x >= s.fromX && x < s.toX);
    if (!section) return;
    const inSection = (i: number) => {
      const e = this.level.enemies[i];
      return e !== undefined && e.x >= section.fromX && e.x < section.toX;
    };
    for (let i = this.actors.length - 1; i >= 0; i--) {
      const a = this.actors[i];
      const idx = a ? this.spawnIndex.get(a.id) : undefined;
      if (a && idx !== undefined && inSection(idx)) {
        this.actors.splice(i, 1);
        this.spawnIndex.delete(a.id);
      }
    }
    this.level.enemies.forEach((_, i) => {
      if (inSection(i)) this.spawnEntry(i);
    });
  }

  emit(type: string, x: number, y: number, data?: SimEvent['data']): void {
    if (type === 'enemyKo' && typeof data?.id === 'number') {
      const idx = this.spawnIndex.get(data.id);
      if (idx !== undefined) this.stats.recordDefeat(idx);
    }
    this.events.push(data ? { type, x, y, data } : { type, x, y });
  }

  drainEvents(): SimEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  private stepPlayer(input: InputFrame): void {
    const p = this.player;
    const wasGrounded = p.body.grounded;
    const before = p.state;
    const serial = p.moveSerial;
    p.update(input, this.world, { tick: this.tick, params: this.params });
    if (p.state !== before) {
      if (
        p.state === 'jump' ||
        p.state === 'doubleJump' ||
        p.state === 'dodge' ||
        p.state === 'slide'
      ) {
        this.emit(p.state, p.body.x, p.body.y);
      }
    }
    if (p.moveSerial !== serial && p.move) {
      this.emit('swing', p.body.x, p.body.y, { move: p.move.name });
    }
    for (const cue of p.cues) this.emit(cue, p.body.x, p.body.y);
    p.cues.length = 0;
    for (const t of p.throws) {
      const pr = this.addProjectile(t.kind, 'player', p.id, t.x, t.y, t.vx, t.vy);
      pr.throwKind = t.kind;
      pr.throwId = this.stats.recordThrow(t.kind);
      this.emit('throw', t.x, t.y, { kind: t.kind });
    }
    p.throws.length = 0;
    if (!wasGrounded && p.body.grounded) this.emit('land', p.body.x, p.body.y);
  }

  /** Puffball clouds tick down and confuse every actor inside them. */
  private stepClouds(): void {
    for (let i = this.clouds.length - 1; i >= 0; i--) {
      const c = this.clouds[i];
      if (!c) continue;
      if (--c.ticks <= 0) {
        this.clouds.splice(i, 1);
        continue;
      }
      for (const a of this.actors) {
        const b = a.body;
        if (Math.hypot(b.x - c.x, b.y + b.height / 2 - c.y) <= c.radius) {
          a.confuse?.(CONFUSE_LINGER_TICKS);
        }
      }
    }
  }

  /** Applies a landed hit to an actor: damage, knockback, hitstop, style and the event. */
  landHit(target: Actor, atk: Attack, damage: number, moveName: string): void {
    const dealt = target.onHit?.(atk, damage) ?? damage;
    if (atk.hitId >= PROJECTILE_HIT_BASE) {
      const pr = this.projectileFor(atk);
      if (pr && pr.throwId >= 0) this.stats.recordThrowHit(pr.throwId);
    } else if (moveName !== 'slide') {
      this.stats.recordMelee(this.player.weapon);
    }
    target.health -= dealt;
    applyKnockback(target, atk);
    this.hitstop = Math.max(this.hitstop, atk.hitstopTicks);
    this.style.onHit(moveName, dealt);
    this.emit('hit', target.body.x, target.body.y + target.body.height / 2, {
      target: target.id,
      damage: dealt,
      move: moveName,
      hitstop: atk.hitstopTicks,
    });
  }

  private projectileFor(atk: Attack): Projectile | undefined {
    if (atk.hitId < PROJECTILE_HIT_BASE) return undefined;
    return this.projectiles.find((p) => p.id === atk.hitId - PROJECTILE_HIT_BASE);
  }

  private resolveCombat(actorsRun: boolean): void {
    const p = this.player;
    const mine = p.activeAttacks();
    const shots: Attack[] = [];
    const theirs: Attack[] = [];
    for (const pr of this.projectiles) {
      const at = pr.attack(this.tick);
      if (!at) continue;
      if (pr.team === 'player') shots.push(at);
      else theirs.push(at);
    }
    if (actorsRun) {
      const mul = this.params.enemyDamageMul;
      for (const a of this.actors) {
        if ((a.confused ?? 0) > 0) continue;
        for (const at of a.attacks(this)) {
          theirs.push({ ...at, damage: Math.max(1, Math.round(at.damage * mul)) });
        }
      }
      // Attack windows are contiguous, so with nothing active no recorded hit can recur.
      // Projectile hit ids are never reused, so they need no such care.
      if (mine.length === 0 && theirs.length === 0 && shots.length === 0) this.landed.clear();
    }

    for (const h of resolveHits(shots, this.actors, this.landed)) {
      const target = this.actors.find((a) => a.id === h.targetId);
      const atk = shots.find((a) => a.hitId === h.hitId);
      if (!target || !atk) continue;
      const pr = this.projectileFor(atk);
      if (pr) pr.removed = true;
      if (h.shielded) {
        this.emit('shellBlock', target.body.x, target.body.y + target.body.height / 2, {
          target: target.id,
        });
        continue;
      }
      this.landHit(target, atk, h.damage, 'shuriken');
    }

    const moveName = p.move?.name ?? (p.state === 'slide' ? 'slide' : '');
    for (const h of resolveHits(mine, this.actors, this.landed)) {
      const target = this.actors.find((a) => a.id === h.targetId);
      const atk = mine.find((a) => a.hitId === h.hitId);
      if (!target || !atk) continue;
      const { x, y } = target.body;
      if (h.shielded) {
        const dir = x >= p.body.x ? 1 : -1;
        p.recoil(-dir * SHELL_RECOIL.x, SHELL_RECOIL.y);
        this.hitstop = Math.max(this.hitstop, SHIELD_HITSTOP_TICKS);
        this.emit('shellBlock', x, y + target.body.height / 2, { target: target.id });
        continue;
      }
      this.landHit(target, atk, h.damage, moveName);
    }

    for (const h of resolveHits(theirs, [p], this.landed)) {
      const atk = theirs.find((a) => a.ownerId === h.attackerId && a.hitId === h.hitId);
      if (!atk) continue;
      const shot = this.projectileFor(atk);
      if (shot) shot.removed = true;
      const { x, y } = p.body;
      if (h.parried) {
        const attacker = this.actors.find((a) => a.id === h.attackerId);
        if (attacker?.onParried) attacker.onParried();
        else if (attacker) attacker.stunned = PARRY_STUN_TICKS;
        if (shot && attacker) {
          const b = attacker.body;
          shot.reflect(
            { x: b.x, y: b.y + b.height / 2 },
            REFLECTED_STINGER.speed,
            REFLECTED_STINGER.damage,
          );
        }
        this.slowmoTicks = PARRY_SLOWMO_TICKS;
        this.stats.parries++;
        this.emit('parry', x, y, { attacker: h.attackerId });
        continue;
      }
      if (h.blocked) {
        p.health = Math.max(0, p.health - h.damage);
        p.body.vx = atk.knockback.x * 0.4;
        this.hitstop = Math.max(this.hitstop, BLOCK_HITSTOP_TICKS);
        this.emit('block', x, y, { damage: h.damage });
        if (p.health <= 0 && p.takeHit(0, atk.knockback) === 'ko') this.emit('playerKo', x, y);
        continue;
      }
      const result = p.takeHit(h.damage, atk.knockback);
      this.style.onHurt();
      this.hitstop = Math.max(this.hitstop, atk.hitstopTicks);
      this.emit(result === 'ko' ? 'playerKo' : 'playerHurt', x, y, { damage: h.damage });
    }
  }
}

/** Removes entries flagged `removed`, in place. */
function prune(list: Array<{ removed: boolean }>): void {
  for (let i = list.length - 1; i >= 0; i--) if (list[i]?.removed) list.splice(i, 1);
}
