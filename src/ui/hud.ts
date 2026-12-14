import { phaseStartHealth } from '../sim/boss/badger';
import { overlaps } from '../sim/collision';
import { bodyBox } from '../sim/body';
import type { Sim } from '../sim/sim';
import type { BombKind } from '../sim/throwables';
import { promptText, type Device } from './glyphs';

/** Constant icon markup only: never pass text that came from outside the program. */
function icon(markup: string, cls = ''): HTMLSpanElement {
  const s = document.createElement('span');
  if (cls) s.className = cls;
  s.innerHTML = markup;
  return s;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls: string,
  text = '',
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  if (text) e.textContent = text;
  return e;
}

const INK = '#3a2412';
const acornSvg = (nut: string, cap: string, shine: boolean, cls: string) =>
  `<svg class="${cls}" viewBox="0 0 32 36" aria-hidden="true">` +
  `<path d="M16 5Q17 1 21 1" stroke="${INK}" stroke-width="2.6" fill="none" stroke-linecap="round"/>` +
  `<path d="M6 15Q6 30 16 34Q26 30 26 15Z" fill="${nut}" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/>` +
  `<path d="M3 16Q4 5 16 4.5Q28 5 29 16Z" fill="${cap}" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/>` +
  `<path d="M8 11h16M7 14h18" stroke="${INK}" stroke-opacity=".35" stroke-width="1.6"/>` +
  (shine ? '<ellipse cx="11" cy="22" rx="2.2" ry="4.2" fill="#ffe0ae" opacity=".8"/>' : '') +
  '</svg>';

/** A green spiky burr split open on a glossy chestnut, with a lit fuse. */
function burrSvg(): string {
  const spikes: string[] = [];
  const n = 14;
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2;
    const r = i % 2 === 0 ? 14.5 : 10.5;
    spikes.push(`${(16 + Math.sin(a) * r).toFixed(1)},${(21 - Math.cos(a) * r).toFixed(1)}`);
  }
  return (
    '<svg viewBox="0 0 32 36" aria-hidden="true">' +
    `<polygon points="${spikes.join(' ')}" fill="#8cc24a" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>` +
    `<circle cx="16" cy="21" r="9.5" fill="#6fa83a"/>` +
    `<ellipse cx="16" cy="20" rx="7" ry="6.4" fill="#7a3a1a" stroke="${INK}" stroke-width="2"/>` +
    '<ellipse cx="13.2" cy="18" rx="1.8" ry="2.6" fill="#e9b48a" opacity=".85"/>' +
    `<path d="M16 13.8Q16 8 20.5 5.5" stroke="${INK}" stroke-width="3.6" fill="none" stroke-linecap="round"/>` +
    '<path d="M16 13.8Q16 8 20.5 5.5" stroke="#e3c48e" stroke-width="1.8" fill="none" stroke-linecap="round"/>' +
    '<circle cx="21.5" cy="4.6" r="2.6" fill="#ffd34d"/><circle cx="21.5" cy="4.6" r="1.2" fill="#fff6d0"/>' +
    '</svg>'
  );
}

export const ICONS = {
  acornEmpty: acornSvg('#4a3a2c', '#3a2c20', false, 'empty'),
  acornFull: acornSvg('#d48a40', '#7a4a24', true, 'full'),
  katana:
    `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M27 3L11 19l2 2L29 5z" fill="#eef4f6" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>` +
    `<path d="M9 17l6 6" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/>` +
    `<path d="M11 21l-6 6" stroke="#7a4a24" stroke-width="5" stroke-linecap="round"/><path d="M11 21l-6 6" stroke="${INK}" stroke-width="1.5" stroke-dasharray="2 2"/></svg>`,
  nunchaku:
    `<svg viewBox="0 0 32 32" aria-hidden="true"><rect x="3" y="15" width="7" height="15" rx="3" transform="rotate(-20 6 22)" fill="#b8692f" stroke="${INK}" stroke-width="2"/>` +
    `<rect x="20" y="2" width="7" height="15" rx="3" transform="rotate(25 23 9)" fill="#b8692f" stroke="${INK}" stroke-width="2"/>` +
    `<path d="M9 15Q13 9 19 12" stroke="${INK}" stroke-width="2" fill="none" stroke-dasharray="2.5 1.5"/></svg>`,
  shuriken:
    `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 2l3 10 11 4-11 3-3 11-3-11-11-3 11-4z" fill="#c8823e" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>` +
    `<circle cx="16" cy="16" r="3" fill="${INK}"/></svg>`,
  chestnut: burrSvg(),
  pinecone:
    `<svg viewBox="0 0 32 36" aria-hidden="true"><path d="M16 2C25 8 27 22 16 34C5 22 7 8 16 2z" fill="#9a5a2c" stroke="${INK}" stroke-width="2.4"/>` +
    `<path d="M9 13l7 4 7-4M8 20l8 5 8-5M10 27l6 4 6-4" stroke="${INK}" stroke-width="1.8" fill="none"/></svg>`,
  puffball:
    `<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="17" r="12" fill="#e9e2cf" stroke="${INK}" stroke-width="2.4"/>` +
    `<circle cx="11" cy="14" r="1.8" fill="#b9ad90"/><circle cx="19" cy="12" r="1.4" fill="#b9ad90"/><circle cx="20" cy="21" r="2" fill="#b9ad90"/><circle cx="12" cy="22" r="1.3" fill="#b9ad90"/></svg>`,
} as const;

const BOMBS: readonly BombKind[] = ['chestnut', 'pinecone', 'puffball'];
/** A combo counter shows from this many hits. */
const COMBO_SHOW = 2;

/** Restarts a CSS animation class on an element. */
function punch(e: HTMLElement): void {
  e.classList.remove('punch');
  void e.offsetWidth; // reflow, so removing and re-adding the class restarts the animation
  e.classList.add('punch');
}

/** Health, kit, combo and style, boss bar and the tutorial bubble. Touches the DOM only on change. */
export class Hud {
  readonly root = el('div', 'nn-hud');
  private readonly health = el('div', 'nn-health');
  private acorns: HTMLSpanElement[] = [];
  private readonly weapon = el('span', 'nn-weapon');
  private readonly shuriken = el('span', 'nn-ammo shurikens');
  private readonly shurikenCount = el('span', '');
  private readonly bombs = new Map<
    BombKind,
    { box: HTMLSpanElement; count: HTMLSpanElement }
  >();
  private readonly combo = el('div', 'nn-combo nn-outline');
  private readonly comboCount = el('b', '');
  private readonly style = el('div', 'nn-style nn-outline');
  private readonly boss = el('div', 'nn-boss nn-outline');
  private readonly bossName = el('div', '');
  private readonly bossFill = el('div', 'nn-boss-fill');
  private readonly prompt = el('div', 'nn-prompt');
  private last = new Map<string, string | number>();

  constructor() {
    this.health.setAttribute('role', 'img');
    const left = el('div', 'nn-hud-left');
    const kit = el('div', 'nn-kit nn-outline');
    this.weapon.setAttribute('role', 'img');
    this.shuriken.append(icon(ICONS.shuriken), this.shurikenCount);
    this.shuriken.setAttribute('aria-label', 'Shurikens');
    kit.append(this.weapon, this.shuriken);
    for (const k of BOMBS) {
      const box = el('span', 'nn-ammo');
      const count = el('span', '');
      box.setAttribute('aria-label', `${k} bombs`);
      box.append(icon(ICONS[k]), count);
      kit.append(box);
      this.bombs.set(k, { box, count });
    }
    left.append(this.health, kit);

    const right = el('div', 'nn-hud-right');
    this.combo.append(this.comboCount, document.createTextNode('hits'));
    this.style.setAttribute('aria-label', 'Style rank');
    right.append(this.combo, this.style);

    const bar = el('div', 'nn-boss-bar');
    bar.append(this.bossFill);
    for (const phase of [2, 3] as const) {
      const notch = el('div', 'nn-boss-notch');
      notch.dataset.phase = String(phase);
      bar.append(notch);
    }
    this.boss.append(this.bossName, bar);
    this.prompt.setAttribute('role', 'status');
    this.root.append(left, right, this.boss, this.prompt);
  }

  private changed(key: string, v: string | number): boolean {
    if (this.last.get(key) === v) return false;
    this.last.set(key, v);
    return true;
  }

  /** Forget what is shown, so the next update redraws everything (a new run). */
  reset(): void {
    this.last.clear();
  }

  update(sim: Sim, device: Device): void {
    const p = sim.player;
    if (this.changed('max', p.maxHealth)) {
      const n = Math.ceil(p.maxHealth / 2);
      this.acorns = Array.from({ length: n }, () =>
        icon(ICONS.acornEmpty + ICONS.acornFull, 'nn-acorn'),
      );
      this.health.replaceChildren(...this.acorns);
      this.last.delete('hp');
    }
    const hp = Math.max(0, Math.ceil(p.health));
    if (this.changed('hp', hp)) {
      const order = ['none', 'half', 'full'];
      this.acorns.forEach((a, i) => {
        const left = hp - i * 2;
        const fill = left >= 2 ? 'full' : left === 1 ? 'half' : 'none';
        const before = a.dataset.fill;
        a.dataset.fill = fill;
        if (before && order.indexOf(fill) < order.indexOf(before)) {
          a.classList.remove('hurt');
          void a.offsetWidth; // reflow, to restart the shake
          a.classList.add('hurt');
        }
      });
      this.health.setAttribute('aria-label', `Health ${hp / 2} of ${p.maxHealth / 2} acorns`);
    }
    if (this.changed('weapon', p.weapon)) {
      this.weapon.replaceChildren(icon(p.weapon === 'katana' ? ICONS.katana : ICONS.nunchaku));
      this.weapon.setAttribute(
        'aria-label',
        p.weapon === 'katana' ? 'Twig Katana' : 'Hazelnut Nunchaku',
      );
      punch(this.weapon);
    }
    const inv = p.inventory;
    if (this.changed('shur', inv.shurikens)) {
      this.shurikenCount.textContent = String(inv.shurikens);
      this.shuriken.classList.toggle('empty', inv.shurikens === 0);
    }
    for (const [k, b] of this.bombs) {
      const n = inv.bombs[k];
      if (this.changed(`bomb-${k}`, n)) {
        b.count.textContent = String(n);
        b.box.classList.toggle('empty', n === 0);
      }
      b.box.classList.toggle('current', k === p.selectedBomb);
    }

    const combo = sim.style.combo;
    if (this.changed('combo', combo)) {
      this.combo.hidden = combo < COMBO_SHOW;
      this.comboCount.textContent = String(combo);
      if (combo >= COMBO_SHOW) punch(this.combo);
    }
    const rank = sim.style.rank;
    if (this.changed('rank', rank)) {
      this.style.textContent = rank;
      this.style.dataset.rank = rank;
      punch(this.style);
    }

    const boss = sim.boss;
    const showBoss = boss !== null && !sim.bossDefeated;
    if (this.changed('bossOn', showBoss ? 1 : 0)) {
      this.boss.hidden = !showBoss;
      this.bossName.textContent = boss?.kind === 'skunk' ? 'Sable the Skunk' : 'Bramble Badger';
      const max = sim.params.bossHealth;
      for (const n of this.boss.querySelectorAll<HTMLElement>('.nn-boss-notch')) {
        const phase = n.dataset.phase === '2' ? 2 : 3;
        n.style.left = `${(100 * phaseStartHealth(max, phase)) / max}%`;
      }
    }
    if (boss && showBoss) {
      const frac = Math.max(0, boss.health) / sim.params.bossHealth;
      if (this.changed('bossHp', Math.round(frac * 1000)))
        this.bossFill.style.transform = `scaleX(${frac})`;
    }

    const text = this.promptFor(sim, device);
    if (this.changed('prompt', text)) {
      if (text) this.prompt.textContent = text;
      this.prompt.classList.toggle('show', text !== '');
    }
  }

  private promptFor(sim: Sim, device: Device): string {
    if (sim.player.state === 'ko' || sim.respawning > 0) return '';
    const box = bodyBox(sim.player.body);
    const t = sim.level.triggers.find((t) => t.kind === 'prompt' && overlaps(t.box, box));
    return t ? promptText(t.value, device) : '';
  }
}
