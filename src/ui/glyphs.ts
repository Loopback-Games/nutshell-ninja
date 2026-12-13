import type { Action } from '../sim/input';

export type Device = 'keyboard' | 'gamepad';

/** Key and button names per action, as the HUD and the controls table show them. */
export const GLYPHS: Readonly<Record<Device, Readonly<Record<Action, string>>>> = {
  keyboard: {
    left: 'A / ←',
    right: 'D / →',
    up: 'W / ↑',
    down: 'S / ↓',
    jump: 'Space',
    light: 'J',
    heavy: 'K',
    block: 'U',
    shuriken: 'L',
    bomb: 'I',
    dodge: 'Shift',
    swap: 'Q',
    pause: 'Esc',
  },
  gamepad: {
    left: 'Left stick ◀',
    right: 'Left stick ▶',
    up: 'Left stick ▲',
    down: 'D-pad ▼',
    jump: 'Ⓐ',
    light: 'Ⓧ',
    heavy: 'Ⓨ',
    block: 'LB',
    shuriken: 'RB',
    bomb: 'RT',
    dodge: 'Ⓑ',
    swap: 'D-pad ▲',
    pause: 'Start',
  },
};

/** The rows of the controls reference, in the order a new player learns them. */
export const CONTROL_ROWS: ReadonlyArray<{ label: string; actions: readonly Action[] }> = [
  { label: 'Move', actions: ['left', 'right'] },
  { label: 'Jump / double jump', actions: ['jump'] },
  { label: 'Glide (hold in the air)', actions: ['jump'] },
  { label: 'Light attack', actions: ['light'] },
  { label: 'Heavy attack', actions: ['heavy'] },
  { label: 'Block / parry', actions: ['block'] },
  { label: 'Dodge roll', actions: ['dodge'] },
  { label: 'Shuriken', actions: ['shuriken'] },
  { label: 'Bomb (hold to aim)', actions: ['bomb'] },
  { label: 'Swap weapon', actions: ['swap'] },
  { label: 'Pause', actions: ['pause'] },
];

type Prompt = { text: string; actions: readonly Action[] };

/** `{k}` is replaced by the device's keys or buttons for the actions. */
const PROMPTS: Readonly<Record<string, Prompt>> = {
  move: { text: '{k} to run', actions: ['left', 'right'] },
  jump: { text: 'Press {k} to jump', actions: ['jump'] },
  doubleJump: { text: 'Press {k} again in the air to flip higher', actions: ['jump'] },
  glide: { text: 'Hold {k} in the air to glide on your tail', actions: ['jump'] },
  light: { text: 'Press {k} to slash; keep pressing for a combo', actions: ['light'] },
  heavy: { text: 'Press {k} for a heavy strike that breaks guards', actions: ['heavy'] },
  dodge: { text: 'Press {k} to roll through danger', actions: ['dodge'] },
  block: { text: 'Hold {k} to block; tap it just before a hit to parry', actions: ['block'] },
  shuriken: { text: 'Press {k} to throw an acorn-cap shuriken', actions: ['shuriken'] },
  bomb: { text: 'Hold {k} to aim an acorn bomb, release to throw', actions: ['bomb'] },
};

export const PROMPT_IDS: readonly string[] = Object.keys(PROMPTS);

/** The keys or buttons for some actions, joined for reading. */
export function glyphFor(actions: readonly Action[], device: Device): string {
  if (actions.includes('left') && actions.includes('right'))
    return device === 'gamepad' ? 'Left stick or D-pad' : 'A / D or ← / →';
  return [...new Set(actions.map((a) => GLYPHS[device][a]))].join(' / ');
}

/** The tutorial bubble for a prompt id, naming the right keys or buttons; '' when unknown. */
export function promptText(id: string, device: Device): string {
  const p = PROMPTS[id];
  return p ? p.text.replace('{k}', glyphFor(p.actions, device)) : '';
}
