import { TranslationKey } from '../i18n/en';

/**
 * Beacon Levels ("烽火等级"): optional difficulty tiers unlocked by winning. Level N includes every rule of
 * levels 1..N, and banks more gold per run. Pure data/logic so the balance model and tests can use it.
 */

export const MAX_HEAT = 5;

export interface HeatModifiers {
    level: number;
    /** All enemies, Bosses included */
    enemyHpMult: number;
    enemyDmgMult: number;
    /** Added to the between-wave break (negative = shorter) */
    intermissionDelta: number;
    /** Extra elites per wave (from wave 2), on top of the normal cap */
    extraElites: number;
    /** Bosses only, on top of enemyHpMult */
    bossHpMult: number;
    bossExtraSummonRounds: number;
    /** Multiplies the gold banked at settlement (and the victory bonus) */
    bankMult: number;
}

/** The rule each level adds, in order (index 0 = level 1). */
export const HEAT_RULE_KEYS: TranslationKey[] = ['heat.rule1', 'heat.rule2', 'heat.rule3', 'heat.rule4', 'heat.rule5'];

export function clampHeat(level: number): number {
    if (!Number.isFinite(level)) return 0;
    return Math.max(0, Math.min(MAX_HEAT, Math.floor(level)));
}

export function heatModifiers(rawLevel: number): HeatModifiers {
    const level = clampHeat(rawLevel);
    return {
        level,
        enemyHpMult: level >= 1 ? 1.15 : 1,
        intermissionDelta: level >= 2 ? -4 : 0,
        extraElites: level >= 3 ? 1 : 0,
        enemyDmgMult: level >= 4 ? 1.2 : 1,
        bossHpMult: level >= 5 ? 1.3 : 1,
        bossExtraSummonRounds: level >= 5 ? 2 : 0,
        bankMult: 1 + 0.15 * level,
    };
}
