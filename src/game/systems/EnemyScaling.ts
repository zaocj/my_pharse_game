import { BALANCE } from '../config/constants';
import { ENEMY_CONFIGS, EnemyType } from '../config/gameData';
import { heatModifiers } from './HeatLevels';

/** Wave-scaled combat & reward numbers for one enemy (pure, shared by `Enemy` and the balance model). */
export interface ScaledEnemyStats {
    maxHp: number;
    damage: number;
    speed: number;
    radius: number;
    goldReward: number;
    xpReward: number;
}

/**
 * Endless mode (after the victory wave): HP compounds per extra wave so the player's multiplicative card
 * stacking can't outgrow the linear base curve forever. 1 up to and including the victory wave.
 */
export function endlessHpMult(wave: number): number {
    const extra = wave - BALANCE.victoryWave;
    return extra > 0 ? Math.pow(BALANCE.endlessHpGrowth, extra) : 1;
}

/**
 * Mid-game HP ramp (jack 2026-12-09): from `midHpGrowthStartWave` HP compounds by `midHpGrowth` per wave,
 * so card stacking doesn't outpace the linear curve before endless. Frozen at the victory wave (endless has its own growth).
 * Elites (not Bosses) use `midHpGrowthElite`. 1 up to and including the start wave; wave 15 = 1.1^7 ≈ 1.95 (elites 1.2^7 ≈ 3.58).
 * Late ramp: from `lateHpGrowthStartWave` everyone (elites, Bosses too) also gets x`lateHpGrowth` per wave (wave 15 x1.4^5 ≈ 5.38).
 */
export function midHpMult(wave: number, elite = false): number {
    const steps = Math.min(wave, BALANCE.victoryWave) - BALANCE.midHpGrowthStartWave;
    const mid = steps > 0 ? Math.pow(elite ? BALANCE.midHpGrowthElite : BALANCE.midHpGrowth, steps) : 1;
    const lateSteps = Math.min(wave, BALANCE.victoryWave) - BALANCE.lateHpGrowthStartWave;
    return lateSteps > 0 ? mid * Math.pow(BALANCE.lateHpGrowth, lateSteps) : mid;
}

/** Endless mode: enemy damage compounds per extra wave too, so a fully built defense still takes hits. */
export function endlessDmgMult(wave: number): number {
    const extra = wave - BALANCE.victoryWave;
    return extra > 0 ? Math.pow(BALANCE.endlessDmgGrowth, extra) : 1;
}

/** Late-wave reward taper for kill gold & XP: 1 before `lateRewardStartWave`, then down to the floor. */
export function lateRewardMult(wave: number): number {
    const over = wave - BALANCE.lateRewardStartWave + 1;
    if (over <= 0) return 1;
    return Math.max(BALANCE.lateRewardFloor, 1 - BALANCE.lateRewardTaper * over);
}

export function scaledEnemyStats(
    type: EnemyType,
    wave: number,
    isElite: boolean,
    isSummon = false,
    heat = 0
): ScaledEnemyStats {
    const cfg = ENEMY_CONFIGS[type];
    const isBoss = Boolean(cfg.isBoss);
    const elite = isElite && !isBoss;
    const waveHpScale = 1 + (wave - 1) * 0.22;
    const waveDmgScale = 1 + (wave - 1) * 0.1;
    const waveGoldScale = 1 + Math.max(0, wave - 1) * BALANCE.goldRewardPerWave;
    const lateMult = lateRewardMult(wave);
    // Boss summons drop no gold and half XP, so stalling a Boss to farm its summons doesn't pay
    const summonGoldMult = isSummon ? 0 : 1;
    const summonXpMult = isSummon ? 0.5 : 1;
    const endlessHp = endlessHpMult(wave);
    const mods = heatModifiers(heat);
    const hpMult = endlessHp * midHpMult(wave, elite) * mods.enemyHpMult;

    return {
        // Boss uses a dedicated HP progression formula
        maxHp: isBoss
            ? Math.round(
                  Math.max(400, BALANCE.bossBaseHp + (wave - 5) * BALANCE.bossHpPerWave) *
                      (cfg.bossHpMult ?? 1) *
                      mods.bossHpMult *
                      hpMult
              )
            : Math.round(cfg.maxHp * waveHpScale * (isElite ? 2.3 : 1) * hpMult),
        damage: Math.round(cfg.damage * waveDmgScale * (elite ? 1.45 : 1) * mods.enemyDmgMult * endlessDmgMult(wave)),
        speed: cfg.speed * (elite ? 0.94 : 1),
        radius: Math.round(cfg.radius * (elite ? 1.26 : 1)),
        goldReward: Math.round(
            cfg.goldReward * (elite ? BALANCE.eliteGoldMult : 1) * (isBoss ? BALANCE.bossGoldMult : 1) * waveGoldScale * summonGoldMult * lateMult
        ),
        xpReward: Math.round(
            cfg.xpReward * (elite ? 2.3 : isBoss ? 1 : BALANCE.regularXpMult) * summonXpMult * lateMult
        ),
    };
}

/** Chance that a regular (non-elite, non-Boss) kill drops gold, raised by Lucky Charm stacks. */
export function goldDropChance(luckStacks: number): number {
    return Math.min(1, BALANCE.goldDropChance + luckStacks * BALANCE.luckDropChancePerStack);
}

/** Gold per drop multiplier from Lucky Charm stacks (applies to every kill, elites & Bosses too). */
export function luckGoldMult(luckStacks: number): number {
    return 1 + luckStacks * BALANCE.luckGoldMultPerStack;
}

/**
 * Gold a kill actually drops: regular enemies only drop with `goldDropChance`, elites and Bosses always do.
 * `rng` is injectable for tests.
 */
export function rollKillGold(goldReward: number, isElite: boolean, isBoss: boolean, luckStacks: number, rng: () => number = Math.random): number {
    if (goldReward <= 0) return 0;
    if (!isElite && !isBoss && rng() >= goldDropChance(luckStacks)) return 0;
    return Math.round(goldReward * luckGoldMult(luckStacks));
}

/** Average gold of one kill (balance model). */
export function expectedKillGold(goldReward: number, isElite: boolean, isBoss: boolean, luckStacks = 0): number {
    const chance = isElite || isBoss ? 1 : goldDropChance(luckStacks);
    return goldReward * luckGoldMult(luckStacks) * chance;
}
