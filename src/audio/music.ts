import type { Rng } from '../sim/rng';
import type { Sim } from '../sim/sim';
import { SIM_HZ } from '../sim/loop';

export type MusicMode = 'explore' | 'combat' | 'boss' | 'silent';
type Playing = Exclude<MusicMode, 'silent'>;

/** Seconds a mode change takes to fade one mode out and the next in. */
export const CROSSFADE_S = 2;
/** How far ahead notes are scheduled; update() must run more often than this. */
const LOOKAHEAD_S = 0.25;
/** D3: the root of the in scale. */
const ROOT_HZ = 146.83;
/** The in scale: 1, ♭2, 4, 5, ♭6 (semitones). */
const IN_SCALE = [0, 1, 5, 7, 8] as const;

interface ModeSpec {
  bpm: number;
  /** Chance of a pluck on each eighth note. */
  pluck: number;
  /** Scale degrees the plucks choose from, as offsets into the scale over two octaves. */
  range: readonly [number, number];
  /** One bar of eighths: 0 rest, 1 soft taiko, 2 accented taiko. */
  drums: readonly number[];
  padGain: number;
}

const MODES: Readonly<Record<Playing, ModeSpec>> = {
  explore: {
    bpm: 84,
    pluck: 0.28,
    range: [3, 12],
    drums: [0, 0, 0, 0, 0, 0, 0, 0],
    padGain: 0.07,
  },
  combat: {
    bpm: 112,
    pluck: 0.45,
    range: [2, 11],
    drums: [2, 0, 1, 0, 2, 0, 1, 1],
    padGain: 0.06,
  },
  boss: { bpm: 128, pluck: 0.5, range: [0, 9], drums: [2, 1, 1, 2, 1, 1, 2, 1], padGain: 0.07 },
};

interface Lane {
  mode: Playing;
  bus: GainNode;
  next: number;
  step: number;
  /** When a fading-out lane falls silent and can be dropped. */
  endsAt: number | null;
}

/** Frequency of a scale degree counted up from the root (5 degrees per octave). */
function degreeHz(d: number): number {
  const oct = Math.floor(d / IN_SCALE.length);
  const semis = IN_SCALE[d % IN_SCALE.length] ?? 0;
  return ROOT_HZ * 2 ** (oct + semis / 12);
}

/**
 * Adaptive music: koto-like Karplus–Strong plucks in the in scale over a warm pad, with taiko.
 * Each mode is its own lane and bus, so a switch crossfades the two for CROSSFADE_S.
 */
export class Music {
  /** Notes scheduled so far (plucks, pads, drums). */
  scheduledNotes = 0;
  private mode: MusicMode = 'silent';
  private readonly lanes = new Map<Playing, Lane>();
  private readonly plucks = new Map<number, AudioBuffer>();

  constructor(
    private readonly ctx: AudioContext,
    private readonly out: AudioNode,
    private readonly rng: Rng,
  ) {}

  get current(): MusicMode {
    return this.mode;
  }

  setMode(m: MusicMode): void {
    if (m === this.mode) return;
    const now = this.ctx.currentTime;
    const old = this.mode === 'silent' ? undefined : this.lanes.get(this.mode);
    if (old) {
      this.fade(old.bus, 0, now);
      old.endsAt = now + CROSSFADE_S;
    }
    this.mode = m;
    if (m === 'silent') return;
    let lane = this.lanes.get(m);
    if (!lane) {
      const bus = this.ctx.createGain();
      bus.gain.value = 0;
      bus.connect(this.out);
      lane = { mode: m, bus, next: now + 0.05, step: 0, endsAt: null };
      this.lanes.set(m, lane);
    }
    lane.endsAt = null;
    this.fade(lane.bus, 1, now);
  }

  /** Call every frame: schedules the next notes of every audible lane. */
  update(): void {
    const now = this.ctx.currentTime;
    for (const lane of this.lanes.values()) {
      if (lane.endsAt !== null && now > lane.endsAt) {
        lane.bus.disconnect();
        this.lanes.delete(lane.mode);
        continue;
      }
      const spec = MODES[lane.mode];
      const eighth = 60 / spec.bpm / 2;
      // After a stall (hidden tab), skip ahead instead of firing a backlog of notes at once.
      if (lane.next < now) lane.next = now + 0.02;
      while (lane.next < now + LOOKAHEAD_S) {
        this.scheduleStep(lane, spec, lane.next, eighth);
        lane.next += eighth;
        lane.step++;
      }
    }
  }

  private fade(g: GainNode, to: number, now: number): void {
    g.gain.cancelScheduledValues(now);
    g.gain.setValueAtTime(g.gain.value, now);
    g.gain.linearRampToValueAtTime(to, now + CROSSFADE_S);
  }

  private scheduleStep(lane: Lane, spec: ModeSpec, t: number, eighth: number): void {
    const inBar = lane.step % 8;
    if (lane.step % 16 === 0) {
      // A two-bar pad chord: root and fifth, or the ♭6 for colour.
      const base = this.rng.next() < 0.7 ? 0 : 4;
      this.pad(lane.bus, t, eighth * 16, [degreeHz(base), degreeHz(base + 3)], spec.padGain);
    }
    const hit = spec.drums[inBar] ?? 0;
    if (hit > 0) this.taiko(lane.bus, t, hit === 2 ? 0.55 : 0.3);
    if (lane.mode === 'explore' && lane.step % 32 === 0) this.taiko(lane.bus, t, 0.3);
    if (this.rng.next() < spec.pluck) {
      const [lo, hi] = spec.range;
      this.pluck(lane.bus, t, this.rng.int(lo, hi + 1), 0.22 + this.rng.next() * 0.12);
    }
  }

  private pluckBuffer(degree: number): AudioBuffer {
    const cached = this.plucks.get(degree);
    if (cached) return cached;
    const sr = this.ctx.sampleRate;
    const n = Math.max(2, Math.round(sr / degreeHz(degree)));
    const len = Math.floor(sr * 1.8);
    const buf = this.ctx.createBuffer(1, len, sr);
    const y = buf.getChannelData(0);
    for (let i = 0; i < n; i++) y[i] = this.rng.next() * 2 - 1;
    // Karplus–Strong: each sample averages the two a period back, a little damped.
    for (let i = n; i < len; i++) y[i] = 0.4985 * ((y[i - n] ?? 0) + (y[i - n - 1] ?? 0));
    this.plucks.set(degree, buf);
    return buf;
  }

  private pluck(bus: AudioNode, t: number, degree: number, peak: number): void {
    const src = this.ctx.createBufferSource();
    src.buffer = this.pluckBuffer(degree);
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 3200;
    const g = this.ctx.createGain();
    g.gain.value = peak;
    src.connect(f).connect(g).connect(bus);
    src.start(t);
    this.scheduledNotes++;
  }

  private pad(bus: AudioNode, t: number, dur: number, freqs: number[], peak: number): void {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + dur * 0.3);
    g.gain.setValueAtTime(peak, t + dur * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 650;
    f.connect(g).connect(bus);
    for (const hz of freqs) {
      for (const detune of [-7, 7]) {
        const o = this.ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = hz / 2;
        o.detune.value = detune;
        o.connect(f);
        o.start(t);
        o.stop(t + dur + 0.05);
      }
    }
    this.scheduledNotes++;
  }

  /** A taiko: a sine with a pitch drop under a short noise skin. */
  private taiko(bus: AudioNode, t: number, peak: number): void {
    const o = this.ctx.createOscillator();
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(48, t + 0.35);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(peak, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    o.connect(g).connect(bus);
    o.start(t);
    o.stop(t + 0.55);
    const skin = this.ctx.createOscillator();
    skin.type = 'square';
    skin.frequency.value = 95;
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(peak * 0.15, t);
    sg.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
    skin.connect(sg).connect(bus);
    skin.start(t);
    skin.stop(t + 0.08);
    this.scheduledNotes++;
  }
}

/** Combat music holds this long after the last enemy was near, so it does not flicker. */
export const COMBAT_LINGER_TICKS = 4 * SIM_HZ;
/** An awake enemy this close to Hazel means a fight. */
const COMBAT_RANGE = 9;

/** Picks the music for the moment: the boss fight, a nearby fight, or exploring. */
export class MusicDirector {
  private lastFight = -Infinity;

  update(sim: Sim): Playing {
    if (sim.boss && !sim.bossDefeated) return 'boss';
    const p = sim.player.body;
    const near = sim.actors.some(
      (a) =>
        a.health > 0 && Math.abs(a.body.x - p.x) < COMBAT_RANGE && Math.abs(a.body.y - p.y) < 6,
    );
    if (near) this.lastFight = sim.tick;
    return sim.tick - this.lastFight < COMBAT_LINGER_TICKS ? 'combat' : 'explore';
  }

  reset(): void {
    this.lastFight = -Infinity;
  }
}
