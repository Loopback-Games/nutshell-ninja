import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { InputSampler } from '../src/input/sampler';
import { ACTION_BIT } from '../src/sim/input';
import type { RunResults } from '../src/sim/results';
import { Ui, type UiHooks } from '../src/ui/ui';

/** The spec's sketch: every row filled. */
const RESULTS: RunResults = {
  timeTicks: 4 * 60 * 120 + 12 * 120,
  parTicks: 6 * 60 * 120,
  berries: 64,
  berriesTotal: 80,
  scrolls: 2,
  scrollsTotal: 5,
  scrollsFound: [true, false, true, false, false],
  acorns: 4,
  acornsTotal: 6,
  bestCombo: 14,
  deaths: 2,
  rank: 'A',
  stats: {
    thrown: { shuriken: 23, chestnut: 5, pinecone: 1, puffball: 1 },
    hits: { shuriken: 14, chestnut: 4, pinecone: 1 },
    melee: { katana: 88, nunchaku: 31 },
    parries: 6,
    restarts: 1,
    defeated: 21,
    enemiesTotal: 25,
    hasNunchaku: true,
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
    // Start, Difficulty, Level, Settings.
    key('keydown', 'ArrowDown');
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

  it('starts either campaign level from the title without exposing the sandbox', () => {
    const started: string[] = [];
    const { ui } = setup({ onStart: (_, level) => started.push(level.id) });
    for (let i = 0; i < 2; i++) {
      ui.showTitle();
      for (const code of [
        'ArrowDown',
        'ArrowDown',
        'ArrowRight',
        'ArrowUp',
        'ArrowUp',
        'Enter',
      ])
        key('keydown', code);
    }
    expect(started).toEqual(['lantern-lane', 'whispering-oaks']);
  });

  it('the title shows the game version from package.json', async () => {
    const { root, ui } = setup();
    ui.showTitle();
    const { version } = (await import('../package.json')).default;
    const tag = root.querySelector('[data-screen="title"] .nn-version');
    expect(version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(tag?.textContent).toBe(`v${version}`);
  });

  it('title buttons keep their size whichever level and difficulty are picked', () => {
    const { root, ui } = setup();
    ui.showTitle();
    const title = root.querySelector<HTMLElement>('[data-screen="title"]');
    const widths = () =>
      [...(title?.querySelectorAll<HTMLElement>('.nn-item') ?? [])].map((b) => b.offsetWidth);
    const before = widths();
    expect(before.length).toBe(4);
    key('keydown', 'ArrowDown');
    key('keydown', 'ArrowDown');
    for (let i = 0; i < 2; i++) {
      key('keydown', 'ArrowRight');
      expect(widths()).toEqual(before);
    }
    key('keydown', 'ArrowUp');
    for (let i = 0; i < 3; i++) {
      key('keydown', 'ArrowRight');
      expect(widths()).toEqual(before);
    }
    // The visible value still names the choice.
    expect(title?.querySelector('.nn-item.selected .value')?.textContent).toContain('Normal');
  });

  it('keeps best ranks and scrolls separate between levels', () => {
    const { ui } = setup();
    ui.showResults('whispering-oaks', 'Whispering Oaks', RESULTS);
    ui.showResults('lantern-lane', 'Lantern Lane', {
      ...RESULTS,
      rank: 'B',
      scrollsFound: [false, true, false, true, false],
    });
    expect(ui.save.best['whispering-oaks']).toMatchObject({
      rank: 'A',
      scrolls: RESULTS.scrollsFound,
    });
    expect(ui.save.best['lantern-lane']).toMatchObject({
      rank: 'B',
      scrolls: [false, true, false, true, false],
    });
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

  it('results show every stat group', () => {
    const { ui } = setup();
    ui.showResults('test', 'Test', {
      ...RESULTS,
      stats: { ...RESULTS.stats, hasNunchaku: false, melee: { katana: 88, nunchaku: 0 } },
    });
    const screen = document.querySelector('[data-screen="results"]');
    if (!screen) throw new Error('no results screen');
    const groups = [...screen.querySelectorAll('section[aria-labelledby]')].map((g) => {
      const id = g.getAttribute('aria-labelledby') ?? '';
      const heading = document.getElementById(id);
      const rows = [...g.querySelectorAll('dt')].map(
        (dt) => `${dt.textContent} ${dt.nextElementSibling?.textContent ?? ''}`,
      );
      return { heading: heading?.textContent ?? '', inside: g.contains(heading), rows };
    });
    expect(groups.map((g) => g.heading)).toEqual(['Run', 'Collected', 'Foes', 'Arsenal']);
    expect(groups.every((g) => g.inside)).toBe(true);
    const rows = groups.flatMap((g) => g.rows);
    for (const row of [
      'Berries 64 / 80',
      'Scrolls 2 / 5',
      'Acorns 4 / 6',
      'Restarts 1',
      'Shuriken 23 thrown · 14 hit',
      'Puffball 1 dropped',
    ]) {
      expect(rows).toContain(row);
    }
  });

  it('a weapon never found shows a dash and reads as not found', () => {
    const { ui } = setup();
    ui.showResults('test', 'Test', {
      ...RESULTS,
      stats: { ...RESULTS.stats, hasNunchaku: false, melee: { katana: 88, nunchaku: 0 } },
    });
    const dt = [...document.querySelectorAll('[data-screen="results"] dt')].find(
      (d) => d.textContent === 'Nunchaku',
    );
    const dd = dt?.nextElementSibling;
    if (!dd) throw new Error('no nunchaku row');
    const hidden = (n: Node) =>
      n instanceof Element && n.getAttribute('aria-hidden') === 'true';
    const spoken = [...dd.childNodes]
      .filter((n) => !hidden(n))
      .map((n) => n.textContent)
      .join('')
      .trim();
    const shown = [...dd.childNodes]
      .filter((n) => hidden(n) || !(n instanceof Element && n.classList.contains('nn-sr')))
      .map((n) => n.textContent)
      .join('')
      .trim();
    expect(spoken).toBe('not found');
    expect(shown).toBe('—');
  });

  it('results fit at 1280×720', async () => {
    await page.viewport(1280, 720);
    const { ui, calls } = setup();
    ui.showResults('Whispering Oaks', 'Whispering Oaks', RESULTS);
    const panel = document.querySelector('[data-screen="results"] .nn-panel');
    if (!(panel instanceof HTMLElement)) throw new Error('no results panel');
    const box = panel.getBoundingClientRect();
    expect(box.top).toBeGreaterThanOrEqual(0);
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.bottom).toBeLessThanOrEqual(720);
    expect(box.right).toBeLessThanOrEqual(1280);
    expect(panel.scrollHeight).toBeLessThanOrEqual(panel.clientHeight);
    expect(panel.scrollWidth).toBeLessThanOrEqual(panel.clientWidth);
    key('keydown', 'ArrowRight');
    key('keydown', 'Enter');
    expect(calls).toContain('quit');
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
