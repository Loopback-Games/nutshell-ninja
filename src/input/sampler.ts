import {
  ACTION_BIT,
  KEY_BINDINGS,
  PAD_BUTTONS,
  nextFrame,
  type InputFrame,
} from '../sim/input';

const STICK_X_DEAD = 0.25;
const STICK_Y_DEAD = 0.5;
const TRIGGER_ON = 0.5;
const BOMB_BUTTON = 7;

/**
 * Turns keyboard events and polled gamepads into one InputFrame per sim tick. Every connected
 * pad is merged, so a second controller (or a macro pad that registers as one) cannot cancel
 * the first. This is the browser-only half of input; the sim never sees a DOM event.
 */
export class InputSampler {
  lastDevice: 'keyboard' | 'gamepad' = 'keyboard';
  private readonly keys = new Set<string>();
  private prevHeld = 0;

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (!(e.code in KEY_BINDINGS)) return;
    e.preventDefault();
    this.keys.add(e.code);
    this.lastDevice = 'keyboard';
  };
  private readonly onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };
  private readonly onBlur = (): void => {
    this.keys.clear();
  };

  constructor(
    private readonly target: Window,
    private readonly getPads: () => readonly (Gamepad | null)[],
  ) {
    target.addEventListener('keydown', this.onKeyDown);
    target.addEventListener('keyup', this.onKeyUp);
    target.addEventListener('blur', this.onBlur);
  }

  sample(): InputFrame {
    const [held, axis] = this.read();
    const f = nextFrame(this.prevHeld, held, axis);
    this.prevHeld = f.held;
    return f;
  }

  /** Whatever is held right now counts as already held: no presses on resume or respawn. */
  rebaseline(): void {
    this.prevHeld = this.read()[0];
  }

  dispose(): void {
    this.target.removeEventListener('keydown', this.onKeyDown);
    this.target.removeEventListener('keyup', this.onKeyUp);
    this.target.removeEventListener('blur', this.onBlur);
  }

  private read(): [held: number, axisX: number] {
    let held = 0;
    for (const code of this.keys) {
      const a = KEY_BINDINGS[code];
      if (a) held |= ACTION_BIT[a];
    }
    let keyAxis = 0;
    if (held & ACTION_BIT.left) keyAxis -= 1;
    if (held & ACTION_BIT.right) keyAxis += 1;

    let padAxis = 0;
    for (const pad of this.getPads()) {
      if (!pad) continue;
      let active = false;
      pad.buttons.forEach((b, i) => {
        const a = PAD_BUTTONS[i];
        const on = i === BOMB_BUTTON ? b.value > TRIGGER_ON || b.pressed : b.pressed;
        if (a && on) {
          held |= ACTION_BIT[a];
          active = true;
        }
      });
      const sx = pad.axes[0] ?? 0;
      const sy = pad.axes[1] ?? 0;
      if (Math.abs(sx) > STICK_X_DEAD) {
        const v = (Math.sign(sx) * (Math.abs(sx) - STICK_X_DEAD)) / (1 - STICK_X_DEAD);
        if (Math.abs(v) > Math.abs(padAxis)) padAxis = v;
        held |= sx < 0 ? ACTION_BIT.left : ACTION_BIT.right;
        active = true;
      }
      if (sy < -STICK_Y_DEAD) held |= ACTION_BIT.up;
      if (sy > STICK_Y_DEAD) held |= ACTION_BIT.down;
      if (Math.abs(sy) > STICK_Y_DEAD) active = true;
      if (active) this.lastDevice = 'gamepad';
    }
    // D-pad and keys give full deflection; the analog stick wins only if it is pushed further.
    let digital = 0;
    if (held & ACTION_BIT.left) digital -= 1;
    if (held & ACTION_BIT.right) digital += 1;
    const axis = Math.abs(padAxis) > Math.abs(keyAxis) ? padAxis : digital;
    return [held, axis];
  }
}
