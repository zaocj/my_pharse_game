import { BALANCE } from './constants';
import type { TranslationKey } from '../i18n/I18nManager';

/**
 * Elite affixes: from mid-game on, elites roll one or two extra traits so later waves don't feel the same.
 * Pure data + rolling rules (injectable RNG), so the rules are unit-tested and the sim could reuse them.
 */
export type EliteAffix = 'swift' | 'frenzy' | 'vampiric' | 'splitting' | 'shieldAura';

export interface EliteAffixDef {
    id: EliteAffix;
    nameKey: TranslationKey;
    tipKey: TranslationKey;
    /** First wave this affix can appear on */
    unlockWave: number;
    /** Pip colour (world marker + HUD badge) */
    color: number;
}

export const ELITE_AFFIX_DEFS: Record<EliteAffix, EliteAffixDef> = {
    swift: { id: 'swift', nameKey: 'affix.swift.name', tipKey: 'affix.swift.tip', unlockWave: 6, color: 0x5b9bd5 },
    frenzy: { id: 'frenzy', nameKey: 'affix.frenzy.name', tipKey: 'affix.frenzy.tip', unlockWave: 6, color: 0xe0583e },
    vampiric: { id: 'vampiric', nameKey: 'affix.vampiric.name', tipKey: 'affix.vampiric.tip', unlockWave: 8, color: 0xa3243b },
    splitting: { id: 'splitting', nameKey: 'affix.splitting.name', tipKey: 'affix.splitting.tip', unlockWave: 10, color: 0xd9a13b },
    shieldAura: { id: 'shieldAura', nameKey: 'affix.shieldAura.name', tipKey: 'affix.shieldAura.tip', unlockWave: 12, color: 0x3fa39b },
};

export const ELITE_AFFIX_ORDER: EliteAffix[] = ['swift', 'frenzy', 'vampiric', 'splitting', 'shieldAura'];

/** Effect numbers, in one place for tuning. */
export const AFFIX_TUNING = {
    swiftSpeedMult: 1.3,
    /** Frenzy kicks in at or below this HP ratio */
    frenzyHpRatio: 0.5,
    frenzySpeedMult: 1.4,
    frenzyAttackIntervalMult: 0.6,
    /** Vampiric heals this share of max HP on every strike */
    vampiricHealRatio: 0.06,
    /** Splitting spawns this many half-reward summons of the same type on death */
    splitCount: 2,
    shieldAuraRadius: 105,
    /** Damage taken multiplier for allies inside a Shield Aura (the carrier itself is not covered) */
    shieldAuraDamageMult: 0.7,
} as const;

export function isEliteAffix(v: unknown): v is EliteAffix {
    return typeof v === 'string' && (ELITE_AFFIX_ORDER as string[]).includes(v);
}

/** Affixes that can roll on this wave. */
export function affixPool(wave: number): EliteAffix[] {
    return ELITE_AFFIX_ORDER.filter((a) => ELITE_AFFIX_DEFS[a].unlockWave <= wave);
}

/**
 * How many affixes an elite gets: none before wave 6, one through wave 10,
 * one with a 35% chance of two through the victory wave, two in endless.
 */
export function affixCount(wave: number, rng: () => number): number {
    if (wave < 6) return 0;
    if (wave <= 10) return 1;
    if (wave <= BALANCE.victoryWave) return rng() < 0.35 ? 2 : 1;
    return 2;
}

/** Rolls distinct affixes for one elite (Bosses never get any; callers only pass elites). */
export function rollEliteAffixes(wave: number, rng: () => number): EliteAffix[] {
    const count = affixCount(wave, rng);
    const pool = affixPool(wave);
    const out: EliteAffix[] = [];
    for (let i = 0; i < count && pool.length > 0; i++) {
        const idx = Math.floor(rng() * pool.length);
        out.push(pool.splice(idx, 1)[0]);
    }
    return out;
}
