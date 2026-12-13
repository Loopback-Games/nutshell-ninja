import { afterEach, describe, expect, it } from 'vitest';
import { InputSampler } from '../src/input/sampler';
import { ACTION_BIT } from '../src/sim/input';
import type { RunResults } from '../src/sim/results';
import { Ui, type UiHooks } from '../src/ui/ui';

const RESULTS: RunResults = {
  timeTicks: 6000,
  parTicks: 6000,
  berries: 1,
  berriesTotal: 2,
  scrolls: 0,
  scrollsTotal: 1,
  scrollsFound: [false],
  acorns: 1,
  acornsTotal: 2,
  bestCombo: 3,
  deaths: 0,
  rank: 'B',
  stats: {
    thrown: { shuriken: 4, chestnut: 1, pinecone: 0, puffball: 0 },
    hits: { shuriken: 2, chestnut: 1, pinecone: 0 },
    melee: { katana: 12, nunchaku: 0 },
    parries: 1,
    restarts: 0,
    defeated: 5,
    enemiesTotal: 9,
    hasNunchaku: false,
  },
};

function key(type: 'keydown' | 'keyup', code: string, k = code): void {
  window.dispatchEvent(new KeyboardEvent(type, { code, key: k, bubbles: true }));
}

const cleanup: Array<() => void> = [];
afterEach(() => {
  for (const f of cleanup.splice(0)) f();
});

function setup(over: Partial<UiHooks> = {}) {
  const root = document.createElement('div');
  document.body.append(root);
  const input = new InputSampler(window, () => []);
  const calls: string[] = [];
  const ui = new Ui(root, {
    input,
    storage: window.sessionStorage,
    getPads: () => [],
    onStart: (d) => calls.push(`start:${d}`),
    onRestartCheckpoint: () => calls.push('restart'),
    onQuitToTitle: () => calls.push('quit'),
    onReplay: () => calls.push('replay'),
    onSettings: () => calls.push('settings'),
    ...over,
  });
  cleanup.push(() => {
    ui.dispose();
    input.dispose();
    root.remove();
    window.sessionStorage.clear();
  });
  return { root, ui, input, calls };
}

describe('Ui', () => {
  it('menu navigable by keyboard', () => {
    const { root, ui } = setup();
    ui.showTitle();
    expect(ui.screen).toBe('title');
    // Start, Difficulty, Settings: two steps down reaches Settings.
    key('keydown', 'ArrowDown');
    key('keydown', 'ArrowDown');
    key('keydown', 'Enter');
    expect(ui.screen).toBe('settings');
    const settings = root.querySelector<HTMLElement>('[data-screen="settings"]');
    expect(settings?.hidden).toBe(false);
    // Esc goes back to where Settings was opened from.
    key('keydown', 'Escape');
    expect(ui.screen).toBe('title');
  });

  it('Start begins a run with the chosen difficulty', () => {
    const { ui, calls } = setup();
    ui.showTitle();
    key('keydown', 'ArrowDown');
    key('keydown', 'ArrowRight');
    key('keydown', 'ArrowUp');
    key('keydown', 'Enter');
    expect(calls).toContain('start:ninja');
    expect(ui.screen).toBe('playing');
  });

  it('results buttons sit in a row: Left/Right move between them, Up/Down do not', () => {
    const { ui, calls } = setup();
    ui.showResults('test', 'Test', RESULTS);
    // Replay Level, Title: Down stays put, Right reaches Title.
    key('keydown', 'ArrowDown');
    key('keydown', 'ArrowRight');
    key('keydown', 'Enter');
    expect(calls).toContain('quit');
    ui.showResults('test', 'Test', RESULTS);
    key('keydown', 'ArrowRight');
    key('keydown', 'ArrowLeft');
    key('keydown', 'Enter');
    expect(calls).toContain('replay');
  });

  it('pause rebaselines input', () => {
    const { ui, input } = setup();
    ui.play();
    ui.pause();
    expect(ui.screen).toBe('paused');
    // Light is pressed and still held while the pause menu is up.
    key('keydown', 'KeyJ');
    key('keydown', 'Enter'); // Resume
    key('keyup', 'Enter');
    expect(ui.screen).toBe('playing');
    const f = input.sample();
    expect(f.held & ACTION_BIT.light).toBeTruthy();
    expect(f.pressed & ACTION_BIT.light).toBe(0);
    key('keyup', 'KeyJ');
  });

  it('gamepad D-pad and A drive the pause menu', () => {
    let pressed: number[] = [];
    const pad = () => ({
      buttons: Array.from({ length: 17 }, (_, i) => ({
        pressed: pressed.includes(i),
        value: pressed.includes(i) ? 1 : 0,
      })),
      axes: [0, 0, 0, 0],
      mapping: 'standard',
    });
    const { ui, calls } = setup({
      getPads: () => [pad() as unknown as Gamepad],
    });
    ui.play();
    ui.pause();
    for (const step of [[13], [], [0], []]) {
      pressed = step;
      ui.update();
    }
    expect(calls).toContain('restart');
    expect(ui.screen).toBe('playing');
  });

  it('a quick Esc tap during play opens the pause menu', () => {
    const { ui } = setup();
    ui.play();
    key('keydown', 'Escape');
    key('keyup', 'Escape');
    expect(ui.screen).toBe('paused');
    key('keydown', 'Escape');
    expect(ui.screen).toBe('playing');
  });

  it('raw RT stays in gameplay while raw Start pauses', () => {
    let index = 9;
    const { ui } = setup({
      getPads: () => [
        {
          mapping: '',
          axes: [],
          buttons: Array.from({ length: 17 }, (_, i) => ({
            pressed: i === index,
            value: i === index ? 1 : 0,
          })),
        } as unknown as Gamepad,
      ],
    });
    ui.play();
    ui.update();
    expect(ui.screen).toBe('playing');
    index = 11;
    ui.update();
    expect(ui.screen).toBe('paused');
  });

  it('gamepad Start pauses, and the same held Start does not resume', () => {
    let pressed: number[] = [];
    const pad = () => ({
      buttons: Array.from({ length: 17 }, (_, i) => ({
        pressed: pressed.includes(i),
        value: 0,
      })),
      axes: [0, 0, 0, 0],
      mapping: 'standard',
    });
    const { ui } = setup({ getPads: () => [pad() as unknown as Gamepad] });
    ui.play();
    pressed = [9];
    ui.update();
    expect(ui.screen).toBe('paused');
    ui.update();
    expect(ui.screen).toBe('paused');
    pressed = [];
    ui.update();
    pressed = [9];
    ui.update();
    expect(ui.screen).toBe('playing');
  });

  it('menu moves and selections ask for their sounds', () => {
    const sounds: string[] = [];
    const { ui } = setup({ onNav: (k) => sounds.push(k) });
    ui.showTitle();
    key('keydown', 'ArrowDown');
    key('keydown', 'ArrowRight');
    key('keydown', 'Enter');
    expect(sounds).toEqual(['move', 'move', 'select']);
  });
});
