import type { Preset } from '../view/quality';
import { CONTROL_ROWS, glyphFor } from './glyphs';
import { DIFFICULTY_OPTIONS, action, cycler, el, menuList, slider, type Menu } from './screens';
import type { Settings } from './storage';

const QUALITY_OPTIONS: ReadonlyArray<{ value: Preset | 'auto'; label: string }> = [
  { value: 'auto', label: 'Auto' },
  { value: 'high', label: 'High' },
  { value: 'medium', label: 'Medium' },
  { value: 'low', label: 'Low' },
];

function controlsTable(): HTMLTableElement {
  const t = el('table', 'nn-controls');
  const head = el('tr');
  for (const h of ['Action', 'Keyboard', 'Gamepad']) {
    const th = el('th', '', h);
    th.scope = 'col';
    head.append(th);
  }
  const thead = el('thead');
  thead.append(head);
  const body = el('tbody');
  for (const row of CONTROL_ROWS) {
    const tr = el('tr');
    tr.append(
      el('td', '', row.label),
      el('td', '', glyphFor(row.actions, 'keyboard')),
      el('td', '', glyphFor(row.actions, 'gamepad')),
    );
    body.append(tr);
  }
  t.append(thead, body);
  return t;
}

/**
 * Difficulty, quality, three volumes and the controls reference. Difficulty applies from the
 * next start, quality from the next load: both are baked into the running game.
 */
export function buildSettings(
  get: () => Settings,
  change: (patch: Partial<Settings>) => void,
  back: () => void,
): Menu {
  const root = el('section', 'nn-screen nn-dim');
  root.dataset.screen = 'settings';
  const panel = el('div', 'nn-panel');
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Settings');
  const items = [
    cycler(
      'Difficulty',
      DIFFICULTY_OPTIONS,
      () => get().difficulty,
      (difficulty) => change({ difficulty }),
    ),
    cycler(
      'Quality',
      QUALITY_OPTIONS,
      () => get().preset,
      (preset) => change({ preset }),
    ),
    slider(
      'Master',
      () => get().master,
      (master) => change({ master }),
    ),
    slider(
      'Music',
      () => get().music,
      (music) => change({ music }),
    ),
    slider(
      'Sound effects',
      () => get().sfx,
      (sfx) => change({ sfx }),
    ),
    cycler(
      'Gamepad',
      [
        { value: 'auto', label: 'Auto' },
        { value: 'standard', label: 'Standard' },
        { value: 'linux', label: 'Linux raw' },
      ] as const,
      () => get().layout,
      (layout) => change({ layout }),
    ),
    action('Back', back),
  ];
  const left = el('div');
  left.append(
    menuList(items),
    el(
      'p',
      'nn-note',
      'Difficulty applies from your next start; quality after the page reloads.',
    ),
  );
  const grid = el('div', 'nn-settings');
  grid.append(left, controlsTable());
  panel.append(el('h2', 'nn-outline', 'Settings'), grid);
  root.append(panel);
  return { el: root, items, back };
}
