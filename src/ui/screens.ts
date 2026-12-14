import type { Difficulty } from '../sim/difficulty';
import { SIM_HZ } from '../sim/loop';
import type { RunResults } from '../sim/results';

/** One selectable row: Enter or A activates it, Left/Right adjusts it. */
export interface MenuItem {
  el: HTMLElement;
  activate?: () => void;
  adjust?: (dir: -1 | 1) => void;
  /** Re-reads the value it shows (after a setting changed elsewhere). */
  refresh?: () => void;
}

export interface Menu {
  el: HTMLElement;
  items: MenuItem[];
  /** Esc or B. Absent: nothing to go back to. */
  back?: () => void;
  /** Laid out in a row: Left/Right move between items, Up/Down do nothing. */
  horizontal?: boolean;
}

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls = '',
  text = '',
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

export function action(label: string, activate: () => void): MenuItem {
  const b = el('button', 'nn-item nn-outline', label);
  b.type = 'button';
  return { el: b, activate };
}

/** A row that steps through options: Left/Right step, Enter steps forward. */
export function cycler<T extends string>(
  label: string,
  options: ReadonlyArray<{ value: T; label: string }>,
  get: () => T,
  set: (v: T) => void,
): MenuItem {
  const b = el('button', 'nn-item nn-outline');
  b.type = 'button';
  // Every option sits in the same grid cell, invisible, so the row is as wide as the longest
  // one and does not change size as the choice changes.
  const value = el('span', 'value');
  const current = el('span', 'nn-current');
  const sizers = options.map((o) => {
    const s = el('span', 'nn-sizer', o.label);
    s.setAttribute('aria-hidden', 'true');
    return s;
  });
  value.append(...sizers, current);
  b.append(el('span', '', label), value);
  const refresh = () => {
    current.textContent = options.find((o) => o.value === get())?.label ?? '';
  };
  const adjust = (dir: -1 | 1) => {
    const i = options.findIndex((o) => o.value === get());
    const next = options[(i + dir + options.length) % options.length];
    if (next) set(next.value);
    refresh();
  };
  refresh();
  return { el: b, adjust, activate: () => adjust(1), refresh };
}

/** A 0–1 volume row: Left/Right step by a tenth; the mouse can drag the range. */
export function slider(label: string, get: () => number, set: (v: number) => void): MenuItem {
  // A row, not a button: a range input may not sit inside a button.
  const b = el('div', 'nn-item nn-outline');
  const id = `nn-${label.toLowerCase().replace(/\W+/g, '-')}`;
  const name = el('label', '', label);
  name.htmlFor = id;
  const range = el('input');
  range.type = 'range';
  range.id = id;
  range.min = '0';
  range.max = '10';
  range.step = '1';
  b.append(name, range);
  const refresh = () => {
    range.value = String(Math.round(get() * 10));
    range.setAttribute('aria-valuetext', `${Math.round(get() * 100)}%`);
  };
  range.addEventListener('input', () => {
    set(Number(range.value) / 10);
    refresh();
  });
  const adjust = (dir: -1 | 1) => {
    set(Math.min(1, Math.max(0, Math.round(get() * 10 + dir) / 10)));
    refresh();
  };
  refresh();
  return { el: b, adjust, refresh };
}

export function menuList(items: MenuItem[]): HTMLUListElement {
  const ul = el('ul', 'nn-menu');
  for (const it of items) {
    const li = el('li');
    li.append(it.el);
    ul.append(li);
  }
  return ul;
}

export const DIFFICULTY_OPTIONS: ReadonlyArray<{ value: Difficulty; label: string }> = [
  { value: 'story', label: 'Story' },
  { value: 'normal', label: 'Normal' },
  { value: 'ninja', label: 'Ninja' },
];

export const DIFFICULTY_NOTES: Readonly<Record<Difficulty, string>> = {
  story: 'Extra acorns of health, gentler foes, and combos on a held button.',
  normal: 'The adventure as intended.',
  ninja: 'Fierce foes, fewer acorns, and bosses that reward precise parries.',
};

export function buildTitle(
  artUrl: string,
  hooks: {
    start: () => void;
    levels: ReadonlyArray<{ value: string; label: string }>;
    getLevel: () => string;
    setLevel: (id: string) => void;
    getDifficulty: () => Difficulty;
    setDifficulty: (d: Difficulty) => void;
    settings: () => void;
  },
): Menu {
  const root = el('section', 'nn-screen nn-title');
  root.dataset.screen = 'title';
  root.setAttribute('aria-label', 'Title');
  root.style.backgroundImage = `url("${encodeURI(artUrl)}")`;
  const col = el('div', 'nn-title-col');
  const logo = el('h1', 'nn-logo');
  logo.setAttribute('aria-label', 'Nutshell Ninja');
  for (const word of ['Nutshell', 'Ninja']) {
    // Two copies of each line in one box: the ink stroke underneath, the gradient on top.
    const line = el('span', 'nn-logo-line');
    line.setAttribute('aria-hidden', 'true');
    line.append(el('span', 'nn-logo-stroke', word), el('span', 'nn-logo-fill', word));
    logo.append(line);
  }
  const note = el('p', 'nn-note nn-outline');
  const difficulty = cycler('Difficulty', DIFFICULTY_OPTIONS, hooks.getDifficulty, (d) => {
    hooks.setDifficulty(d);
    note.textContent = DIFFICULTY_NOTES[d];
  });
  note.textContent = DIFFICULTY_NOTES[hooks.getDifficulty()];
  const level = cycler('Level', hooks.levels, hooks.getLevel, hooks.setLevel);
  const items = [
    action('Start', hooks.start),
    difficulty,
    level,
    action('Settings', hooks.settings),
  ];
  col.append(logo, menuList(items), note);
  const version = el('p', 'nn-version nn-outline', `v${__APP_VERSION__}`);
  root.append(col, version);
  return { el: root, items };
}

export function buildPause(hooks: {
  resume: () => void;
  restart: () => void;
  settings: () => void;
  quit: () => void;
}): Menu {
  const root = el('section', 'nn-screen nn-dim');
  root.dataset.screen = 'paused';
  const panel = el('div', 'nn-panel');
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Paused');
  const items = [
    action('Resume', hooks.resume),
    action('Restart from Checkpoint', hooks.restart),
    action('Settings', hooks.settings),
    action('Quit to Title', hooks.quit),
  ];
  panel.append(el('h2', 'nn-outline', 'Paused'), menuList(items));
  root.append(panel);
  return { el: root, items, back: hooks.resume };
}

export function formatTime(ticks: number): string {
  const total = ticks / SIM_HZ;
  const m = Math.floor(total / 60);
  const s = Math.floor(total % 60);
  const cs = Math.floor((total * 100) % 100);
  return `${m}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

/** A dash on screen that a screen reader reads as "not found". */
function notFound(): Node[] {
  const dash = el('span', '', '—');
  dash.setAttribute('aria-hidden', 'true');
  return [dash, el('span', 'nn-sr', 'not found')];
}

/** One labeled group of the results screen: a heading over its rows. */
function statGroup(
  id: string,
  title: string,
  rows: Array<[string, string | Node[]]>,
): HTMLElement {
  const group = el('section', `nn-group nn-group-${id}`);
  const heading = el('h3', 'nn-outline', title);
  heading.id = `nn-results-${id}`;
  group.setAttribute('aria-labelledby', heading.id);
  const list = el('dl', 'nn-stats nn-outline');
  for (const [k, v] of rows) {
    const dd = typeof v === 'string' ? el('dd', '', v) : el('dd');
    if (typeof v !== 'string') dd.append(...v);
    list.append(el('dt', '', k), dd);
  }
  group.append(heading, list);
  return group;
}

export function buildResults(
  levelName: string,
  r: RunResults,
  newBest: boolean,
  hooks: { next: (() => void) | undefined; replay: () => void; title: () => void },
): Menu {
  const root = el('section', 'nn-screen nn-dim');
  root.dataset.screen = 'results';
  const panel = el('div', 'nn-panel');
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Results');
  const grid = el('div', 'nn-results');
  const rank = el('div', 'nn-rank nn-outline', r.rank);
  rank.setAttribute('aria-label', `Rank ${r.rank}`);
  const st = r.stats;
  const hits = (n: number) => `${n} ${n === 1 ? 'hit' : 'hits'}`;
  const throws = (thrown: number, hit: number) => `${thrown} thrown · ${hit} hit`;
  const groups = el('div', 'nn-result-groups');
  groups.append(
    statGroup('run', 'Run', [
      ['Time', formatTime(r.timeTicks)],
      ['Deaths', String(r.deaths)],
      ['Restarts', String(st.restarts)],
      ['Best combo', String(r.bestCombo)],
    ]),
    statGroup('collected', 'Collected', [
      ['Berries', `${r.berries} / ${r.berriesTotal}`],
      ['Scrolls', `${r.scrolls} / ${r.scrollsTotal}`],
      ['Acorns', `${r.acorns} / ${r.acornsTotal}`],
    ]),
    statGroup('foes', 'Foes', [
      ['Defeated', `${st.defeated} / ${st.enemiesTotal}`],
      ['Parries', String(st.parries)],
    ]),
    statGroup('arsenal', 'Arsenal', [
      ['Shuriken', throws(st.thrown.shuriken, st.hits.shuriken)],
      ['Chestnut bomb', throws(st.thrown.chestnut, st.hits.chestnut)],
      ['Pinecone', throws(st.thrown.pinecone, st.hits.pinecone)],
      ['Puffball', `${st.thrown.puffball} dropped`],
      ['Katana', hits(st.melee.katana)],
      // A weapon she never had shows a dash, not a zero, and says so to a screen reader.
      ['Nunchaku', st.hasNunchaku ? hits(st.melee.nunchaku) : notFound()],
    ]),
  );
  const items = [action('Replay Level', hooks.replay), action('Title', hooks.title)];
  if (hooks.next) items.unshift(action('Next Level', hooks.next));
  grid.append(rank, groups);
  if (newBest) grid.append(el('p', 'nn-new-best nn-outline', 'New best!'));
  grid.append(menuList(items));
  panel.append(el('h2', 'nn-outline', `${levelName} cleared!`), grid);
  root.append(panel);
  return { el: root, items, horizontal: true };
}
