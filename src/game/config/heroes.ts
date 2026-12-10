import type { TranslationKey } from '../i18n/I18nManager';
import type { WeaponForm } from './gameData';

/**
 * Playable heroes. Everything that differs between heroes lives here as data, so adding a third
 * hero means one more entry plus its art, weapons and exclusive cards.
 */
export type HeroId = 'ranger' | 'vanguard' | 'engineer';

export type AttackStyle = 'ranged' | 'melee';

/** Active skill on Q / the skill button */
export type SkillId = 'arrowRain' | 'lastStand' | 'deploySentry';

export interface SkillDef {
    id: SkillId;
    nameKey: TranslationKey;
    descKey: TranslationKey;
    /** Base cooldown, seconds */
    cooldown: number;
}

export const SKILL_DEFS: Record<SkillId, SkillDef> = {
    arrowRain: { id: 'arrowRain', nameKey: 'skill.arrowRain.name', descKey: 'skill.arrowRain.desc', cooldown: 11 },
    lastStand: { id: 'lastStand', nameKey: 'skill.lastStand.name', descKey: 'skill.lastStand.desc', cooldown: 20 },
    deploySentry: { id: 'deploySentry', nameKey: 'skill.deploySentry.name', descKey: 'skill.deploySentry.desc', cooldown: 16 },
};

/** Last Stand (Vanguard skill) tuning */
export const LAST_STAND = {
    duration: 3,
    /** +1 s per Unbroken card */
    durationPerCard: 1,
    damageMult: 1.5,
    attackSpeedMult: 1.4,
    /** Extra lifesteal per Unbroken card while active */
    lifestealPerCard: 0.1,
} as const;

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
    skill: SkillId;
    /** Multiplies tower build / upgrade / slot prices (Engineer discount) */
    buildCostMult: number;
    /** Multiplies repair prices */
    repairCostMult: number;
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
        skill: 'arrowRain',
        buildCostMult: 1,
        repairCostMult: 1,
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
        weapons: ['sword'],
        skill: 'lastStand',
        buildCostMult: 1,
        repairCostMult: 1,
    },
    engineer: {
        id: 'engineer',
        nameKey: 'hero.engineer.name',
        roleKey: 'hero.engineer.role',
        descKey: 'hero.engineer.desc',
        unlockCost: 650,
        style: 'ranged',
        baseMaxHp: 130,
        baseDamage: 15,
        speedMult: 1,
        baseLifesteal: 0,
        baseDamageReduction: 0.05,
        weapons: ['ruler', 'ruler3'],
        skill: 'deploySentry',
        buildCostMult: 0.85,
        repairCostMult: 0.8,
    },
};

export const HERO_ORDER: HeroId[] = ['ranger', 'vanguard', 'engineer'];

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
    /** Projectiles per shot and the angle between them (radians) */
    pellets?: number;
    spread?: number;
    projectile?: 'heroArrow' | 'heroBolt' | 'heroNail';
    projectileSpeed?: number;
    /** Push-back per hit, px (ranged) */
    shotKnockback?: number;
    /** Thrown set-square: flies out to range, turns and homes back to the hero, hitting everything on both legs */
    boomerang?: boolean;
    sound?: 'shoot' | 'crossbow';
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
    longbow: { damageMult: 1, interval: 0.42, forgeCost: 0, nameKey: 'weapon.longbow', projectile: 'heroArrow', projectileSpeed: 580 },
    triple: {
        damageMult: 0.72,
        interval: 0.5,
        forgeCost: 105,
        nameKey: 'weapon.triple',
        pellets: 3,
        spread: 0.17,
        projectile: 'heroArrow',
        projectileSpeed: 560,
    },
    crossbow: {
        damageMult: 1.95,
        interval: 0.62,
        forgeCost: 130,
        nameKey: 'weapon.crossbow',
        rangeBonus: 55,
        pierceBonus: 2,
        projectile: 'heroBolt',
        projectileSpeed: 720,
        shotKnockback: 12,
        sound: 'crossbow',
    },
    nailgun: {
        damageMult: 1,
        interval: 0.24,
        forgeCost: 0,
        nameKey: 'weapon.nailgun',
        rangeBonus: -55,
        projectile: 'heroNail',
        projectileSpeed: 640,
    },
    scattergun: {
        damageMult: 0.55,
        interval: 0.6,
        forgeCost: 105,
        nameKey: 'weapon.scattergun',
        rangeBonus: -100,
        pellets: 5,
        spread: 0.13,
        projectile: 'heroNail',
        projectileSpeed: 600,
        shotKnockback: 4,
    },
    rivetcannon: {
        damageMult: 2.5,
        interval: 0.75,
        forgeCost: 130,
        nameKey: 'weapon.rivetcannon',
        rangeBonus: 10,
        pierceBonus: 1,
        projectile: 'heroBolt',
        projectileSpeed: 700,
        shotKnockback: 16,
        sound: 'crossbow',
    },
    ruler: {
        damageMult: 0.9,
        interval: 0.5,
        forgeCost: 0,
        nameKey: 'weapon.ruler',
        rangeBonus: -40,
        projectileSpeed: 520,
        boomerang: true,
    },
    ruler3: {
        damageMult: 0.6,
        interval: 0.6,
        forgeCost: 0,
        nameKey: 'weapon.ruler3',
        rangeBonus: -40,
        pellets: 3,
        spread: 0.38,
        projectileSpeed: 520,
        boomerang: true,
    },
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
