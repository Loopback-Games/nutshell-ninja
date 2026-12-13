export type Difficulty = 'story' | 'normal' | 'ninja';

export interface DifficultyParams {
  /** In half-acorns. */
  playerHealth: number;
  enemyDamageMul: number;
  enemySpeedMul: number;
  aggression: number;
  parryWindowTicks: number;
  /** Holding light continues a string without re-pressing. */
  autoCombo: boolean;
  bossHealth: number;
  bossP3NeedsParry: boolean;
}

export const DIFFICULTY: Record<Difficulty, DifficultyParams> = {
  story: {
    playerHealth: 20,
    enemyDamageMul: 0.5,
    enemySpeedMul: 0.8,
    aggression: 0.5,
    parryWindowTicks: 14,
    autoCombo: true,
    bossHealth: 80,
    bossP3NeedsParry: false,
  },
  normal: {
    playerHealth: 12,
    enemyDamageMul: 1,
    enemySpeedMul: 1,
    aggression: 1,
    parryWindowTicks: 10,
    autoCombo: false,
    bossHealth: 120,
    bossP3NeedsParry: false,
  },
  ninja: {
    playerHealth: 8,
    enemyDamageMul: 1.5,
    enemySpeedMul: 1.15,
    aggression: 1.5,
    parryWindowTicks: 6,
    autoCombo: false,
    bossHealth: 150,
    bossP3NeedsParry: true,
  },
};
