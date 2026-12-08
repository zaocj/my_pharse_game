import type { TranslationKey } from '../i18n/I18nManager';
import type { WeaponForm } from './gameData';

/**
 * Playable heroes. Everything that differs between heroes lives here as data, so adding a third
 * hero means one more entry plus its art, weapons and exclusive cards.
 */
export type HeroId = 'ranger' | 'vanguard';

export type AttackStyle = 'ranged' | 'melee';

export interface HeroDef {
    id: HeroId;
    nameKey: TranslationKey;
    roleKey: TranslationKey;
    descKey: TranslationKey;
    /** Permanent (banked) gold to unlock; 0 = available from the start */
    unlockCost: number;
    style: AttackStyle;
    baseMaxHp: number;
    baseDamage: number;
    /** Multiplies BALANCE.heroBaseSpeed */
    speedMult: number;
    /** Fraction of damage dealt returned as HP */
    baseLifesteal: number;
    /** Fraction of incoming damage ignored */
    baseDamageReduction: number;
    /** First weapon is the starting weapon; the rest are bought at the Forge */
    weapons: WeaponForm[];
}

export const HERO_DEFS: Record<HeroId, HeroDef> = {
    ranger: {
        id: 'ranger',
        nameKey: 'hero.ranger.name',
        roleKey: 'hero.ranger.role',
        descKey: 'hero.ranger.desc',
        unlockCost: 0,
        style: 'ranged',
        baseMaxHp: 120,
        baseDamage: 24,
        speedMult: 1,
        baseLifesteal: 0,
        baseDamageReduction: 0,
        weapons: ['longbow', 'triple', 'crossbow'],
    },
    vanguard: {
        id: 'vanguard',
        nameKey: 'hero.vanguard.name',
        roleKey: 'hero.vanguard.role',
        descKey: 'hero.vanguard.desc',
        unlockCost: 450,
        style: 'melee',
        baseMaxHp: 175,
        baseDamage: 30,
        speedMult: 1.06,
        baseLifesteal: 0.05,
        baseDamageReduction: 0.12,
        weapons: ['sword', 'twinblades', 'greataxe'],
    },
};

export const HERO_ORDER: HeroId[] = ['ranger', 'vanguard'];

export function isHeroId(v: unknown): v is HeroId {
    return typeof v === 'string' && v in HERO_DEFS;
}

export interface WeaponStats {
    /** Multiplies the hero's base damage */
    damageMult: number;
    /** Seconds between shots / swings */
    interval: number;
    /** Forge price (0 for a starting weapon) */
    forgeCost: number;
    nameKey: TranslationKey;
    // ranged
    /** Added to BALANCE.heroBaseRange */
    rangeBonus?: number;
    pierceBonus?: number;
    // melee
    /** Reach from the hero's center to the enemy's edge, px */
    reach?: number;
    /** Swing width, degrees */
    arcDeg?: number;
    /** Push-back on hit, px */
    knockback?: number;
    /** Multiplies the hero's lifesteal */
    lifestealMult?: number;
}

export const WEAPON_STATS: Record<WeaponForm, WeaponStats> = {
    longbow: { damageMult: 1, interval: 0.42, forgeCost: 0, nameKey: 'weapon.longbow' },
    triple: { damageMult: 0.72, interval: 0.5, forgeCost: 105, nameKey: 'weapon.triple' },
    crossbow: { damageMult: 1.95, interval: 0.62, forgeCost: 130, nameKey: 'weapon.crossbow', rangeBonus: 55, pierceBonus: 2 },
    sword: { damageMult: 1, interval: 0.45, forgeCost: 0, nameKey: 'weapon.sword', reach: 58, arcDeg: 120, knockback: 6 },
    twinblades: {
        damageMult: 0.55,
        interval: 0.22,
        forgeCost: 105,
        nameKey: 'weapon.twinblades',
        reach: 50,
        arcDeg: 90,
        knockback: 0,
        lifestealMult: 1.5,
    },
    greataxe: { damageMult: 2.2, interval: 0.9, forgeCost: 130, nameKey: 'weapon.greataxe', reach: 72, arcDeg: 170, knockback: 22 },
};
