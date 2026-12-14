import { buttonDown } from '../input/gamepad';
import { CAMPAIGN, levelById } from '../levels';
import type { LevelDef } from '../sim/level';
import './ui.css';
import type { Difficulty } from '../sim/difficulty';
import type { RunResults } from '../sim/results';
import { Hud } from './hud';
import { buildPause, buildResults, buildTitle, type Menu } from './screens';
import { buildSettings } from './settings';
import { loadSave, writeSave, type SaveData, type Settings } from './storage';

export type Screen = 'title' | 'playing' | 'paused' | 'settings' | 'results';

export interface UiHooks {
  /** Re-baselined whenever play resumes, so a button held in a menu is not a fresh press. */
  input: { rebaseline(): void };
  storage: Storage;
  getPads: () => readonly (Gamepad | null)[];
  initialLevel?: LevelDef;
  onStart: (difficulty: Difficulty, level: LevelDef) => void;
  onRestartCheckpoint: () => void;
  onQuitToTitle: () => void;
  onReplay: () => void;
  onSettings: (s: Settings) => void;
  /** A menu sound: a move between or within rows, or a choice. */
  onNav?: (kind: 'move' | 'select') => void;
  /** Title key art; defaults to the bundled painting. */
  titleArt?: string;
}

type Nav = 'up' | 'down' | 'left' | 'right' | 'ok' | 'back' | 'start';

const KEY_NAV: Readonly<Record<string, Nav>> = {
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  Enter: 'ok',
  NumpadEnter: 'ok',
  Space: 'ok',
  Escape: 'back',
  Backspace: 'back',
};

/** Standard-mapping buttons for menus: A, B, Start, D-pad. */
const PAD_NAV: ReadonlyArray<[number, Nav]> = [
  [0, 'ok'],
  [1, 'back'],
  [9, 'start'],
  [12, 'up'],
  [13, 'down'],
  [14, 'left'],
  [15, 'right'],
];
const STICK = 0.5;

/**
 * The HTML overlay: title, HUD, pause, settings and results, driven by keyboard, gamepad or
 * mouse. It owns the save; main.ts owns the game and acts on the hooks.
 */
export class Ui {
  screen: Screen = 'playing';
  readonly hud = new Hud();
  save: SaveData;
  private menu: Menu | null = null;
  private selected = 0;
  private level: LevelDef;
  private settingsReturn: 'title' | 'paused' = 'title';
  private padHeld = new Set<Nav>();
  private readonly layer: HTMLElement;

  private readonly onKey = (e: KeyboardEvent): void => {
    // Esc pauses straight from the key event: a tap shorter than a frame still counts.
    if (this.screen === 'playing' && e.code === 'Escape' && !e.repeat) {
      this.pause();
      return;
    }
    if (!this.menu) return;
    const nav = KEY_NAV[e.code];
    if (!nav) return;
    // Space and Enter would also click a focused button: the menu handles them once.
    e.preventDefault();
    if (e.repeat && (nav === 'ok' || nav === 'back')) return;
    this.nav(nav);
  };

  constructor(
    private readonly root: HTMLElement,
    private readonly hooks: UiHooks,
  ) {
    this.save = loadSave(hooks.storage);
    this.level = hooks.initialLevel ?? CAMPAIGN[0];
    root.classList.add('nn-ui');
    this.layer = document.createElement('div');
    root.append(this.hud.root, this.layer);
    window.addEventListener('keydown', this.onKey);
  }

  get settings(): Settings {
    return this.save.settings;
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKey);
    this.root.replaceChildren();
    this.root.classList.remove('nn-ui');
  }

  showTitle(): void {
    this.screen = 'title';
    this.hud.root.hidden = true;
    const levels = CAMPAIGN.includes(this.level) ? CAMPAIGN : [...CAMPAIGN, this.level];
    this.open(
      buildTitle(this.hooks.titleArt ?? `${import.meta.env.BASE_URL}ui/title.jpg`, {
        levels: levels.map(({ id, name }) => ({ value: id, label: name })),
        getLevel: () => this.level.id,
        setLevel: (id) => {
          this.level = levelById(id);
        },
        start: () => {
          this.hooks.onStart(this.settings.difficulty, this.level);
          this.play();
        },
        getDifficulty: () => this.settings.difficulty,
        setDifficulty: (difficulty) => this.change({ difficulty }),
        settings: () => this.showSettings('title'),
      }),
    );
  }

  /** Into the game: no menu, HUD on, held buttons re-baselined. */
  play(): void {
    this.screen = 'playing';
    this.open(null);
    this.hud.root.hidden = false;
    this.hooks.input.rebaseline();
  }

  pause(): void {
    if (this.screen !== 'playing') return;
    this.screen = 'paused';
    this.open(
      buildPause({
        resume: () => this.play(),
        restart: () => {
          this.hooks.onRestartCheckpoint();
          this.play();
        },
        settings: () => this.showSettings('paused'),
        quit: () => {
          this.hooks.onQuitToTitle();
          this.showTitle();
        },
      }),
    );
  }

  showResults(
    levelId: string,
    levelName: string,
    r: RunResults,
    difficulty = this.settings.difficulty,
  ): void {
    const prev = this.save.best[levelId];
    const ranks = 'DCBAS';
    const better =
      !prev ||
      ranks.indexOf(r.rank) > ranks.indexOf(prev.rank) ||
      (r.rank === prev.rank && r.timeTicks < prev.timeTicks);
    const scrolls = r.scrollsFound.map((g, i) => g || (prev?.scrolls[i] ?? false));
    this.save.best[levelId] = better
      ? { timeTicks: r.timeTicks, rank: r.rank, scrolls }
      : { ...(prev ?? { timeTicks: r.timeTicks, rank: r.rank }), scrolls };
    writeSave(this.hooks.storage, this.save);
    this.screen = 'results';
    this.hud.root.hidden = true;
    const index = CAMPAIGN.findIndex((level) => level.id === levelId);
    const next = index >= 0 ? CAMPAIGN[index + 1] : undefined;
    this.open(
      buildResults(levelName, r, better && prev !== undefined, {
        next: next
          ? () => {
              this.level = next;
              this.hooks.onStart(difficulty, next);
              this.play();
            }
          : undefined,
        replay: () => {
          this.hooks.onReplay();
          this.play();
        },
        title: () => {
          this.hooks.onQuitToTitle();
          this.showTitle();
        },
      }),
    );
  }

  /** Once per rendered frame: gamepad menu input and nothing else. */
  update(): void {
    const now = new Set<Nav>();
    for (const pad of this.hooks.getPads()) {
      if (!pad) continue;
      for (const [i, nav] of PAD_NAV)
        if (buttonDown(pad, i, this.settings.layout)) now.add(nav);
      const [sx = 0, sy = 0] = pad.axes;
      if (sy < -STICK) now.add('up');
      if (sy > STICK) now.add('down');
      if (sx < -STICK) now.add('left');
      if (sx > STICK) now.add('right');
    }
    // Edges only, and tracked during play too, so the Start that paused is not a fresh press.
    const fresh = [...now].filter((n) => !this.padHeld.has(n));
    this.padHeld = now;
    if (this.screen === 'playing' && fresh.includes('start')) this.pause();
    else if (this.menu) for (const n of fresh) this.nav(n);
  }

  /** The HUD and prompts follow whichever device was used last. */
  updateHud(...args: Parameters<Hud['update']>): void {
    if (this.screen === 'playing' || this.screen === 'paused') this.hud.update(...args);
  }

  private showSettings(from: 'title' | 'paused'): void {
    this.settingsReturn = from;
    this.screen = 'settings';
    this.open(
      buildSettings(
        () => this.settings,
        (patch) => this.change(patch),
        () => (this.settingsReturn === 'title' ? this.showTitle() : this.reopenPause()),
      ),
    );
  }

  private reopenPause(): void {
    this.screen = 'playing';
    this.pause();
  }

  private change(patch: Partial<Settings>): void {
    this.save.settings = { ...this.save.settings, ...patch };
    writeSave(this.hooks.storage, this.save);
    this.hooks.onSettings(this.save.settings);
  }

  private open(menu: Menu | null): void {
    this.menu = menu;
    this.selected = 0;
    this.layer.replaceChildren(...(menu ? [menu.el] : []));
    if (!menu) return;
    menu.items.forEach((it, i) => {
      it.el.addEventListener('pointerenter', () => this.select(i));
      if (it.activate && it.el instanceof HTMLButtonElement) {
        const activate = it.activate;
        it.el.addEventListener('click', (e) => {
          // Keyboard activation goes through nav(); only real clicks land here.
          if (e.detail === 0) return;
          this.select(i);
          this.hooks.onNav?.('select');
          activate();
        });
      }
    });
    this.select(0);
  }

  private select(i: number): void {
    const items = this.menu?.items ?? [];
    this.selected = (i + items.length) % Math.max(1, items.length);
    items.forEach((it, j) => it.el.classList.toggle('selected', j === this.selected));
  }

  private nav(n: Nav): void {
    const menu = this.menu;
    if (!menu) return;
    const item = menu.items[this.selected];
    if (menu.horizontal) {
      if (n === 'up' || n === 'down') return;
      if (n === 'left') n = 'up';
      else if (n === 'right') n = 'down';
    }
    this.hooks.onNav?.(n === 'ok' || n === 'start' || n === 'back' ? 'select' : 'move');
    switch (n) {
      case 'up':
        this.select(this.selected - 1);
        break;
      case 'down':
        this.select(this.selected + 1);
        break;
      case 'left':
        item?.adjust?.(-1);
        break;
      case 'right':
        item?.adjust?.(1);
        break;
      case 'ok':
        item?.activate?.();
        break;
      case 'back':
        menu.back?.();
        break;
      case 'start':
        if (this.screen === 'paused') this.play();
        else item?.activate?.();
        break;
    }
  }
}
