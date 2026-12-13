export type Action =
  | 'left'
  | 'right'
  | 'up'
  | 'down'
  | 'jump'
  | 'light'
  | 'heavy'
  | 'block'
  | 'shuriken'
  | 'bomb'
  | 'dodge'
  | 'swap'
  | 'pause'
  | 'cycle';

const ORDER: readonly Action[] = [
  'left',
  'right',
  'up',
  'down',
  'jump',
  'light',
  'heavy',
  'block',
  'shuriken',
  'bomb',
  'dodge',
  'swap',
  'pause',
  // New actions go last, so recorded replays keep their bits.
  'cycle',
];

export const ACTION_BIT = Object.fromEntries(ORDER.map((a, i) => [a, 1 << i])) as Record<
  Action,
  number
>;

/** One sim tick of input. Masks are ACTION_BIT unions; axisX is quantized to 1/AXIS_STEPS. */
export interface InputFrame {
  held: number;
  pressed: number;
  released: number;
  axisX: number;
}

export const AXIS_STEPS = 64;
export const EMPTY_FRAME: InputFrame = { held: 0, pressed: 0, released: 0, axisX: 0 };

export function quantizeAxis(x: number): number {
  const k = Math.round(Math.max(-1, Math.min(1, x)) * AXIS_STEPS);
  return k / AXIS_STEPS;
}

export function nextFrame(prevHeld: number, held: number, axisX: number): InputFrame {
  return {
    held,
    pressed: held & ~prevHeld,
    released: prevHeld & ~held,
    axisX: quantizeAxis(axisX),
  };
}

export function has(mask: number, a: Action): boolean {
  return (mask & ACTION_BIT[a]) !== 0;
}

export const KEY_BINDINGS: Readonly<Record<string, Action>> = {
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
  KeyW: 'up',
  ArrowUp: 'up',
  KeyS: 'down',
  ArrowDown: 'down',
  Space: 'jump',
  KeyJ: 'light',
  KeyK: 'heavy',
  KeyU: 'block',
  KeyL: 'shuriken',
  KeyI: 'bomb',
  ShiftLeft: 'dodge',
  ShiftRight: 'dodge',
  KeyQ: 'swap',
  KeyE: 'cycle',
  Escape: 'pause',
};

/**
 * Standard Gamepad mapping button indices. Up and down come from the stick only: D-pad up swaps
 * weapons and D-pad down cycles the selected bomb.
 */
export const PAD_BUTTONS: Readonly<Record<number, Action>> = {
  0: 'jump',
  1: 'dodge',
  2: 'light',
  3: 'heavy',
  4: 'block',
  5: 'shuriken',
  7: 'bomb',
  9: 'pause',
  12: 'swap',
  13: 'cycle',
  14: 'left',
  15: 'right',
};
