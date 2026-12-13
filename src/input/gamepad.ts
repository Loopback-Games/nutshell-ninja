export const LAYOUTS = ['auto', 'standard', 'linux'] as const;
export type PadLayout = (typeof LAYOUTS)[number];

// Unmapped Linux pads can retain BTN_C and BTN_Z slots before the shoulders.
// Translate the physical layout once for both menu navigation and gameplay.
const RAW_BUTTONS = [0, 1, 3, 4, 6, 7, 8, 9, 10, 11, 13, 14, 15, 16, 17, 18];

export function buttonDown(pad: Gamepad, index: number, layout: PadLayout = 'auto'): boolean {
  const raw =
    layout === 'linux' || (layout === 'auto' && pad.mapping === '' && pad.buttons.length >= 15);
  if (raw && index >= 12 && pad.axes.length >= 8) {
    const hat = pad.axes[index < 14 ? 7 : 6] ?? 0;
    if (index % 2 === 0 ? hat < -0.5 : hat > 0.5) return true;
  }
  const button = pad.buttons[raw ? (RAW_BUTTONS[index] ?? index) : index];
  return !!button && (button.pressed || (index === 7 && button.value > 0.5));
}
