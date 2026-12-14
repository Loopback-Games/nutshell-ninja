import type { SimEvent } from '../sim/sim';

export type SfxName =
  | 'swing'
  | 'hit'
  | 'heavyHit'
  | 'shellBlock'
  | 'parry'
  | 'jump'
  | 'doubleJump'
  | 'land'
  | 'glide'
  | 'throw'
  | 'explosion'
  | 'puff'
  | 'collect'
  | 'heal'
  | 'secret'
  | 'fanfare'
  | 'hurt'
  | 'ko'
  | 'checkpoint'
  | 'hornetBuzz'
  | 'crowCaw'
  | 'pigeonCoo'
  | 'beetleScuttle'
  | 'bossRoar'
  | 'bossSlam'
  | 'uiMove'
  | 'uiSelect';

export const ALL_SFX: readonly SfxName[] = [
  'swing',
  'hit',
  'heavyHit',
  'shellBlock',
  'parry',
  'jump',
  'doubleJump',
  'land',
  'glide',
  'throw',
  'explosion',
  'puff',
  'collect',
  'heal',
  'secret',
  'fanfare',
  'hurt',
  'ko',
  'checkpoint',
  'hornetBuzz',
  'crowCaw',
  'pigeonCoo',
  'beetleScuttle',
  'bossRoar',
  'bossSlam',
  'uiMove',
  'uiSelect',
];

export interface SfxOptions {
  pan?: number;
  gain?: number;
  pitch?: number;
}

/** SimEvent.type → sound. sfxFor refines a few by their data. */
export const EVENT_SFX: Readonly<Record<string, SfxName>> = {
  swing: 'swing',
  hit: 'hit',
  shellBlock: 'shellBlock',
  block: 'shellBlock',
  parry: 'parry',
  stagger: 'parry',
  jump: 'jump',
  doubleJump: 'doubleJump',
  land: 'land',
  dodge: 'glide',
  slide: 'glide',
  throw: 'throw',
  explode: 'explosion',
  cloud: 'puff',
  spray: 'puff',
  split: 'puff',
  splash: 'puff',
  stick: 'shellBlock',
  pickup: 'collect',
  playerHurt: 'hurt',
  thorns: 'hurt',
  playerKo: 'ko',
  enemyKo: 'ko',
  checkpoint: 'checkpoint',
  sting: 'hornetBuzz',
  hiss: 'glide',
  coo: 'pigeonCoo',
  toss: 'throw',
  swoop: 'crowCaw',
  summon: 'beetleScuttle',
  vineTell: 'beetleScuttle',
  roar: 'bossRoar',
  bossPhase: 'bossRoar',
  bossWindup: 'bossRoar',
  slam: 'bossSlam',
  slamLand: 'bossSlam',
  wallStun: 'bossSlam',
  vineErupt: 'bossSlam',
  // The claw combo's tell is a bright ping: the cue to get ready to parry.
  clawTell: 'uiSelect',
  bossDefeated: 'fanfare',
  swap: 'uiMove',
  cycle: 'uiMove',
  empty: 'uiMove',
};

/** Events that are deliberately quiet: the music, the fade or another sound covers them. */
export const SILENT_EVENTS: ReadonlySet<string> = new Set([
  'fade',
  'respawn',
  'arenaLock',
  'bossStart',
]);

/** Per-event loudness and pitch, so shared sounds still read differently. */
const EVENT_TWEAK: Readonly<Record<string, SfxOptions>> = {
  block: { gain: 0.7, pitch: 1.3 },
  stagger: { pitch: 0.7 },
  dodge: { gain: 0.6, pitch: 1.2 },
  slide: { gain: 0.5, pitch: 0.8 },
  split: { gain: 0.6, pitch: 1.4 },
  splash: { pitch: 0.6 },
  spray: { pitch: 1.25, gain: 1.4 },
  stick: { gain: 0.5, pitch: 1.6 },
  enemyKo: { gain: 0.7, pitch: 1.5 },
  thorns: { pitch: 1.2 },
  vineTell: { gain: 0.8, pitch: 0.7 },
  bossWindup: { gain: 0.45, pitch: 1.5 },
  slamLand: { gain: 0.55, pitch: 1.4 },
  wallStun: { pitch: 0.8 },
  vineErupt: { gain: 0.7, pitch: 1.5 },
  clawTell: { gain: 0.8, pitch: 1.6 },
  empty: { gain: 0.5, pitch: 0.6 },
};

/** The sound an event makes, or null when it is silent or unknown. */
export function sfxFor(e: SimEvent): { name: SfxName; opts: SfxOptions } | null {
  let name = EVENT_SFX[e.type];
  if (!name) return null;
  const opts: SfxOptions = { ...EVENT_TWEAK[e.type] };
  const d = e.data;
  if (e.type === 'hit' && typeof d?.damage === 'number' && d.damage >= 3) name = 'heavyHit';
  if (e.type === 'pickup') {
    const kind = d?.kind;
    if (kind === 'scroll') name = 'secret';
    else if (kind === 'acorn') name = 'heal';
    else if (kind !== 'berry') opts.pitch = 0.8; // ammo
  }
  if (e.type === 'swing' && typeof d?.move === 'string' && d.move.includes('heavy'))
    opts.pitch = 0.75;
  return { name, opts };
}

/** Enough to cover a busy fight; past this a new sound is dropped, not queued. */
const MAX_VOICES = 32;

/**
 * Synthesized effects: every sound is built from oscillators and one shared noise buffer, a
 * fresh small graph per play that disconnects itself when it ends.
 */
export class Sfx {
  /** Sounds playing now. */
  voices = 0;
  private readonly noise: AudioBuffer;

  constructor(
    private readonly ctx: BaseAudioContext,
    private readonly out: AudioNode,
  ) {
    const len = Math.floor(ctx.sampleRate * 1.5);
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const ch = this.noise.getChannelData(0);
    // Looks only: a fixed LCG, so the noise is the same every load.
    let s = 12345;
    for (let i = 0; i < len; i++) {
      s = (s * 1103515245 + 12345) >>> 0;
      ch[i] = (s / 0xffffffff) * 2 - 1;
    }
  }

  play(name: SfxName, o: SfxOptions = {}): void {
    // An offline context (tests) renders whatever was scheduled before it starts.
    const live = !(this.ctx instanceof OfflineAudioContext);
    if ((live && this.ctx.state !== 'running') || this.voices >= MAX_VOICES) return;
    const t = this.ctx.currentTime + 0.005;
    const p = o.pitch ?? 1;
    const bus = this.ctx.createGain();
    bus.gain.value = o.gain ?? 1;
    const pan = this.ctx.createStereoPanner();
    pan.pan.value = Math.max(-1, Math.min(1, o.pan ?? 0));
    bus.connect(pan).connect(this.out);
    const end = this.voice(name, bus, t, p);
    this.voices++;
    const done = this.ctx.createConstantSource();
    done.onended = () => {
      this.voices--;
      bus.disconnect();
      pan.disconnect();
    };
    done.start(t);
    done.stop(end + 0.05);
  }

  /** Builds one sound into `bus` starting at t; returns when it ends. */
  private voice(name: SfxName, bus: AudioNode, t: number, p: number): number {
    switch (name) {
      case 'swing':
        return this.sweep(bus, t, 0.16, 900 * p, 3400 * p, 1.3, 'bandpass', 3);
      case 'glide':
        return this.sweep(bus, t, 0.3, 500 * p, 1400 * p, 0.9, 'bandpass', 1.5);
      case 'throw':
        return this.sweep(bus, t, 0.12, 2000 * p, 5000 * p, 0.35, 'highpass', 1);
      case 'hit':
        this.thump(bus, t, 140 * p, 55 * p, 0.12, 0.9);
        return this.burst(bus, t, 0.03, 3000 * p, 0.5, 'highpass');
      case 'heavyHit':
        this.thump(bus, t, 110 * p, 40 * p, 0.22, 1.1);
        this.burst(bus, t, 0.08, 1800 * p, 0.6, 'bandpass');
        return this.burst(bus, t, 0.04, 4000 * p, 0.4, 'highpass');
      case 'shellBlock':
        this.tone(bus, t, 'square', 520 * p, 0.06, 0.18);
        return this.tone(bus, t, 'triangle', 780 * p, 0.09, 0.25);
      case 'parry':
        this.bell(bus, t, 1568 * p, 0.9, 0.5);
        this.bell(bus, t, 2349 * p, 0.6, 0.25);
        return Math.max(
          t + 0.9,
          this.sweep(bus, t, 0.4, 3000 * p, 400 * p, 0.35, 'bandpass', 2),
        );
      case 'jump':
        return this.slide(bus, t, 'triangle', 300 * p, 620 * p, 0.12, 0.35);
      case 'doubleJump':
        this.slide(bus, t, 'triangle', 420 * p, 880 * p, 0.14, 0.3);
        return this.sweep(bus, t, 0.18, 1200 * p, 3000 * p, 0.2, 'bandpass', 2);
      case 'land':
        this.thump(bus, t, 90 * p, 45 * p, 0.09, 0.5);
        return this.burst(bus, t, 0.06, 700 * p, 0.25, 'lowpass');
      case 'explosion':
        this.thump(bus, t, 90 * p, 28 * p, 0.7, 1.2);
        return this.burst(bus, t, 0.6, 1200 * p, 0.9, 'lowpass');
      case 'puff':
        return this.burst(bus, t, 0.35, 900 * p, 0.9, 'lowpass');
      case 'collect':
        this.tone(bus, t, 'sine', 1320 * p, 0.08, 0.3);
        return this.tone(bus, t + 0.06, 'sine', 1760 * p, 0.12, 0.3);
      // A found scroll and the boss falling share the bell run.
      case 'secret':
      case 'fanfare':
        [523, 659, 784, 1047].forEach((f, i) => this.bell(bus, t + i * 0.08, f * p, 0.8, 0.35));
        return t + 1.1;
      case 'heal':
        this.slide(bus, t, 'sine', 500 * p, 900 * p, 0.15, 0.35);
        return this.tone(bus, t + 0.12, 'sine', 1200 * p, 0.15, 0.25);
      case 'hurt':
        this.slide(bus, t, 'sawtooth', 440 * p, 220 * p, 0.18, 0.25);
        return this.thump(bus, t, 120 * p, 60 * p, 0.1, 0.6);
      case 'ko':
        return this.slide(bus, t, 'triangle', 520 * p, 110 * p, 0.6, 0.4);
      case 'checkpoint':
        [392, 523, 659].forEach((f, i) => this.bell(bus, t + i * 0.1, f * p, 1.2, 0.35));
        return t + 1.4;
      case 'hornetBuzz':
        // A quick soft "zip" as the stinger leaves: rounder and shorter than a buzz, so a
        // hornet shooting often doesn't grate.
        this.slide(bus, t, 'triangle', 620 * p, 380 * p, 0.1, 0.09);
        return this.slide(bus, t, 'sine', 1240 * p, 760 * p, 0.07, 0.03);
      case 'pigeonCoo':
        this.slide(bus, t, 'sine', 420 * p, 520 * p, 0.18, 0.18);
        return this.slide(bus, t + 0.15, 'sine', 500 * p, 330 * p, 0.32, 0.16);
      case 'crowCaw':
        this.slide(bus, t, 'sawtooth', 900 * p, 520 * p, 0.22, 0.18);
        this.burst(bus, t, 0.22, 1500 * p, 0.25, 'bandpass');
        return this.slide(bus, t + 0.26, 'sawtooth', 850 * p, 500 * p, 0.2, 0.15);
      case 'beetleScuttle':
        for (let i = 0; i < 6; i++)
          this.burst(bus, t + i * 0.045, 0.02, 2500 * p, 0.7, 'bandpass');
        return t + 0.3;
      case 'bossRoar':
        this.slide(bus, t, 'sawtooth', 110 * p, 70 * p, 1.1, 0.35);
        this.slide(bus, t, 'sawtooth', 113 * p, 66 * p, 1.1, 0.3);
        return this.burst(bus, t, 1.1, 600 * p, 0.5, 'lowpass');
      case 'bossSlam':
        this.thump(bus, t, 70 * p, 25 * p, 0.6, 1.3);
        return this.burst(bus, t, 0.4, 500 * p, 0.8, 'lowpass');
      case 'uiMove':
        return this.tone(bus, t, 'triangle', 880 * p, 0.05, 0.2);
      case 'uiSelect':
        this.tone(bus, t, 'triangle', 988 * p, 0.07, 0.25);
        return this.tone(bus, t + 0.06, 'triangle', 1319 * p, 0.12, 0.25);
    }
  }

  private env(t: number, dur: number, peak: number, attack = 0.004): GainNode {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    return g;
  }

  private tone(
    bus: AudioNode,
    t: number,
    type: OscillatorType,
    f: number,
    dur: number,
    peak: number,
  ) {
    return this.slide(bus, t, type, f, f, dur, peak);
  }

  private slide(
    bus: AudioNode,
    t: number,
    type: OscillatorType,
    from: number,
    to: number,
    dur: number,
    peak: number,
  ): number {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    if (to !== from) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    o.connect(this.env(t, dur, peak)).connect(bus);
    o.start(t);
    o.stop(t + dur + 0.02);
    return t + dur;
  }

  /** A sine with a fast pitch drop: the body of hits, landings and drums. */
  private thump(
    bus: AudioNode,
    t: number,
    from: number,
    to: number,
    dur: number,
    peak: number,
  ) {
    return this.slide(bus, t, 'sine', from, to, dur, peak);
  }

  /** A bell: a sine and its inharmonic partial, long decay. */
  private bell(bus: AudioNode, t: number, f: number, dur: number, peak: number): number {
    this.tone(bus, t, 'sine', f, dur, peak);
    this.tone(bus, t, 'sine', f * 2.76, dur * 0.4, peak * 0.3);
    return t + dur;
  }

  private burst(
    bus: AudioNode,
    t: number,
    dur: number,
    freq: number,
    peak: number,
    type: BiquadFilterType,
  ): number {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    src
      .connect(f)
      .connect(this.env(t, dur, peak, 0.002))
      .connect(bus);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
    return t + dur;
  }

  /** Filtered noise whose filter sweeps: swings and whooshes. */
  private sweep(
    bus: AudioNode,
    t: number,
    dur: number,
    from: number,
    to: number,
    peak: number,
    type: BiquadFilterType,
    q: number,
  ): number {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + dur);
    src
      .connect(f)
      .connect(this.env(t, dur, peak, dur * 0.3))
      .connect(bus);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
    return t + dur;
  }
}
