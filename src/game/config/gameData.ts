import { PALETTE } from './constants';
import { TranslationKey } from '../i18n/I18nManager';
import type { HeroId } from './heroes';

export type TurretType = 'archer' | 'frost' | 'mortar';
export type EnemyType =
    | 'infantry'
    | 'scout'
    | 'siege'
    | 'spear'
    | 'shield'
    | 'kite'
    | 'sapper'
    | 'drummer'
    | 'infiltrator'
    | 'bomber'
    | 'mender'
    | 'crane'
    | 'colossus'
    | 'mothership'
    | 'siegeTower';

/** Boss types in wave order: wave 5 Colossus, wave 10 Mothership, wave 15 Siege Tower, then the cycle repeats in endless. */
export const BOSS_ROTATION: EnemyType[] = ['colossus', 'mothership', 'siegeTower'];
export type WeaponForm =
    | 'longbow'
    | 'triple'
    | 'crossbow'
    | 'sword'
    | 'twinblades'
    | 'greataxe'
    | 'nailgun'
    | 'scattergun'
    | 'rivetcannon'
    | 'ruler'
    | 'ruler3';

export interface TurretLevelStat {
    damage: number;
    range: number;
    fireInterval: number;
    upgradeCost: number;
    splashRadius?: number;
    slowFactor?: number;
    slowDuration?: number;
    /** Extra enemies an arrow passes through (Piercer branch) */
    pierce?: number;
    /** Arrows per shot, fanned out (Volley branch) */
    volley?: number;
    /** Frost: instead of an orb, drops a patch of icicles on the target area (Icicle branch) */
    icicleRain?: boolean;
}

/** Level 3 specialisation: chosen when upgrading Lv.2 -> Lv.3 */
export type TowerBranch = 'a' | 'b';

export interface TowerBranchDef {
    nameKey: TranslationKey;
    descKey: TranslationKey;
    damageMult: number;
    intervalMult: number;
    rangeBonus: number;
    splashMult: number;
    /** Overrides the slow strength (lower = stronger) */
    slowFactor?: number;
    slowDurationBonus: number;
    pierce: number;
    volley?: number;
    icicleRain?: boolean;
}

const BRANCH_DEFAULTS = { damageMult: 1, intervalMult: 1, rangeBonus: 0, splashMult: 1, slowDurationBonus: 0, pierce: 0 };

export const TOWER_BRANCHES: Record<TurretType, Record<TowerBranch, TowerBranchDef>> = {
    archer: {
        // Piercer: heavy bolts that go through the front line
        a: { ...BRANCH_DEFAULTS, nameKey: 'branch.archer.a.name', descKey: 'branch.archer.a.desc', damageMult: 1.25, pierce: 2 },
        // Volley: 3 arrows per shot in a fan, each 40% damage (all 3 on one target ~ +17% DPS; spread hits more enemies)
        b: { ...BRANCH_DEFAULTS, nameKey: 'branch.archer.b.name', descKey: 'branch.archer.b.desc', damageMult: 0.4, volley: 3 },
    },
    frost: {
        // Deep Freeze: stronger, longer, wider slow
        a: { ...BRANCH_DEFAULTS, nameKey: 'branch.frost.a.name', descKey: 'branch.frost.a.desc', slowFactor: 0.4, slowDurationBonus: 1.2, splashMult: 1.15 },
        // Icicle Tower: every 2.4s a patch of icicles crashes down on the target area (same area DPS as the old x2.2 lance)
        b: { ...BRANCH_DEFAULTS, nameKey: 'branch.frost.b.name', descKey: 'branch.frost.b.desc', damageMult: 6.6, intervalMult: 3, slowFactor: 0.72, splashMult: 0.85, icicleRain: true },
    },
    mortar: {
        // Siege Gun: long reach, heavy slow shells
        a: { ...BRANCH_DEFAULTS, nameKey: 'branch.mortar.a.name', descKey: 'branch.mortar.a.desc', damageMult: 1.45, intervalMult: 1.2, rangeBonus: 90, splashMult: 0.9 },
        // Barrage: rapid lighter shells
        b: { ...BRANCH_DEFAULTS, nameKey: 'branch.mortar.b.name', descKey: 'branch.mortar.b.desc', damageMult: 0.7, intervalMult: 0.6 },
    },
};

/** Level-3 stats after a branch's changes (pure; used by towers, UI and tests). */
export function applyTowerBranch(stats: TurretLevelStat, def: TowerBranchDef): TurretLevelStat {
    return {
        ...stats,
        damage: Math.round(stats.damage * def.damageMult),
        fireInterval: stats.fireInterval * def.intervalMult,
        range: stats.range + def.rangeBonus,
        splashRadius: stats.splashRadius !== undefined ? Math.round(stats.splashRadius * def.splashMult) : undefined,
        slowFactor: def.slowFactor ?? stats.slowFactor,
        slowDuration: stats.slowDuration !== undefined ? stats.slowDuration + def.slowDurationBonus : undefined,
        pierce: def.pierce,
        volley: def.volley,
        icicleRain: def.icicleRain,
    };
}

export interface TurretConfig {
    type: TurretType;
    nameKey: TranslationKey;
    descKey: TranslationKey;
    buildCost: number;
    accentColor: number;
    levels: [TurretLevelStat, TurretLevelStat, TurretLevelStat];
}

export const TURRET_CONFIGS: Record<TurretType, TurretConfig> = {
    archer: {
        type: 'archer',
        nameKey: 'turret.archer.name',
        descKey: 'turret.archer.desc',
        buildCost: 45,
        accentColor: PALETTE.heroSage,
        levels: [
            { damage: 18, range: 280, fireInterval: 0.56, upgradeCost: 60 },
            // Lv.2/3 nerfed after run logs (8 Lv.3 archers held waves 5-15 alone): Lv.3 DPS 124 -> 95
            { damage: 26, range: 325, fireInterval: 0.46, upgradeCost: 95 },
            { damage: 36, range: 360, fireInterval: 0.38, upgradeCost: 0 },
        ],
    },
    frost: {
        type: 'frost',
        nameKey: 'turret.frost.name',
        descKey: 'turret.frost.desc',
        buildCost: 55,
        accentColor: PALETTE.frostBlue,
        levels: [
            { damage: 11, range: 235, fireInterval: 1.05, upgradeCost: 65, splashRadius: 92, slowFactor: 0.6, slowDuration: 2.4 },
            { damage: 16, range: 270, fireInterval: 0.90, upgradeCost: 100, splashRadius: 112, slowFactor: 0.6, slowDuration: 3.0 },
            { damage: 23, range: 305, fireInterval: 0.80, upgradeCost: 0, splashRadius: 132, slowFactor: 0.55, slowDuration: 3.6 },
        ],
    },
    mortar: {
        type: 'mortar',
        nameKey: 'turret.mortar.name',
        descKey: 'turret.mortar.desc',
        buildCost: 70,
        accentColor: PALETTE.mortarClay,
        levels: [
            // Nerfed after play logs: enemies bunch up at the walls, so each shell landed on ~3.3 enemies (2x Archer value per gold)
            { damage: 46, range: 320, fireInterval: 2.05, upgradeCost: 80, splashRadius: 74 },
            { damage: 68, range: 360, fireInterval: 1.75, upgradeCost: 125, splashRadius: 88 },
            { damage: 98, range: 400, fireInterval: 1.55, upgradeCost: 0, splashRadius: 104 },
        ],
    },
};

export interface EnemyConfig {
    type: EnemyType;
    nameKey: TranslationKey;
    maxHp: number;
    speed: number;
    damage: number;
    attackInterval: number;
    attackRange: number;
    radius: number;
    goldReward: number;
    xpReward: number;
    wallDamageMult: number;
    color: number;
    isFlying?: boolean;
    frontalReduction?: number;
    frontalConeDeg?: number;
    slowFloor?: number;
    isBoss?: boolean;
    /** Boss HP relative to the shared Boss HP curve (e.g. a flying Boss that mortars can't hit has less) */
    bossHpMult?: number;
    /** Damage multiplier against towers (Sapper) */
    turretDamageMult?: number;
    /** Speed aura: allies within `auraRadius` move `auraSpeedMult` faster (War Drummer) */
    auraRadius?: number;
    auraSpeedMult?: number;
    /** Infiltrator: slips past walls, towers can't target it (splash still hits), goes for towers behind the walls */
    stealth?: boolean;
    /** Powder Keg: its first strike is a one-off blast, then it is gone (no reward). Shot down, it bursts on nearby foes. */
    selfDestruct?: boolean;
    /** Mender: every `healInterval` s heals allies within `healRadius` by `healRatio` of their max HP */
    healRadius?: number;
    healInterval?: number;
    healRatio?: number;
    /** Paper Crane (flying): hunts the nearest built tower instead of the Citadel */
    huntsTowers?: boolean;
}

export const ENEMY_CONFIGS: Record<EnemyType, EnemyConfig> = {
    infantry: {
        type: 'infantry',
        nameKey: 'enemy.infantry.name',
        maxHp: 56,
        speed: 74,
        damage: 14,
        attackInterval: 1.05,
        attackRange: 26,
        radius: 13,
        goldReward: 8,
        xpReward: 10,
        wallDamageMult: 1.0,
        color: PALETTE.enemyCoral,
    },
    scout: {
        type: 'scout',
        nameKey: 'enemy.scout.name',
        maxHp: 34,
        speed: 134,
        damage: 10,
        attackInterval: 0.78,
        attackRange: 24,
        radius: 11,
        goldReward: 7,
        xpReward: 9,
        wallDamageMult: 0.85,
        color: PALETTE.enemyScout,
    },
    siege: {
        type: 'siege',
        nameKey: 'enemy.siege.name',
        maxHp: 175,
        speed: 44,
        damage: 24,
        attackInterval: 1.55,
        attackRange: 30,
        radius: 18,
        goldReward: 20,
        xpReward: 24,
        wallDamageMult: 2.0,
        color: PALETTE.enemyHeavy,
    },
    spear: {
        type: 'spear',
        nameKey: 'enemy.spear.name',
        maxHp: 48,
        speed: 68,
        damage: 13,
        attackInterval: 1.65,
        attackRange: 220,
        radius: 12,
        goldReward: 12,
        xpReward: 14,
        wallDamageMult: 0.9,
        color: PALETTE.enemySpear,
    },
    shield: {
        type: 'shield',
        nameKey: 'enemy.shield.name',
        maxHp: 95,
        speed: 58,
        damage: 16,
        attackInterval: 1.2,
        attackRange: 26,
        radius: 15,
        goldReward: 14,
        xpReward: 16,
        wallDamageMult: 1.1,
        color: PALETTE.enemyCoral,
        frontalReduction: 0.8,
        frontalConeDeg: 65,
    },
    kite: {
        type: 'kite',
        nameKey: 'enemy.kite.name',
        maxHp: 30,
        speed: 96,
        damage: 12,
        attackInterval: 1.0,
        attackRange: 30,
        radius: 12,
        goldReward: 9,
        xpReward: 11,
        wallDamageMult: 0,
        color: PALETTE.enemyScout,
        isFlying: true,
        // Frost can't slow it: Deep Freeze towers next to the walls left Kites crawling at the wall,
        // which read as "blocked". It flies straight to the Citadel; only towers and the hero can hit it.
        slowFloor: 1,
    },
    sapper: {
        type: 'sapper',
        nameKey: 'enemy.sapper.name',
        maxHp: 46,
        speed: 90,
        damage: 12,
        attackInterval: 0.9,
        attackRange: 26,
        radius: 12,
        goldReward: 11,
        xpReward: 13,
        wallDamageMult: 0.6,
        color: PALETTE.mortarClay,
        turretDamageMult: 1.6,
    },
    drummer: {
        type: 'drummer',
        nameKey: 'enemy.drummer.name',
        maxHp: 82,
        speed: 56,
        damage: 10,
        attackInterval: 1.4,
        attackRange: 26,
        radius: 14,
        goldReward: 15,
        xpReward: 18,
        wallDamageMult: 0.7,
        color: PALETTE.enemyHeavy,
        auraRadius: 130,
        auraSpeedMult: 1.22,
    },
    infiltrator: {
        type: 'infiltrator',
        nameKey: 'enemy.infiltrator.name',
        maxHp: 64,
        speed: 88,
        damage: 14,
        attackInterval: 0.9,
        attackRange: 24,
        radius: 13,
        goldReward: 14,
        xpReward: 15,
        wallDamageMult: 0,
        color: PALETTE.slateMid,
        turretDamageMult: 1.5,
        stealth: true,
    },
    bomber: {
        type: 'bomber',
        nameKey: 'enemy.bomber.name',
        maxHp: 40,
        speed: 112,
        damage: 30,
        attackInterval: 1.0,
        attackRange: 24,
        radius: 13,
        goldReward: 10,
        xpReward: 11,
        wallDamageMult: 2.4,
        color: PALETTE.enemyHeavy,
        selfDestruct: true,
    },
    mender: {
        type: 'mender',
        nameKey: 'enemy.mender.name',
        maxHp: 72,
        speed: 60,
        damage: 8,
        attackInterval: 1.3,
        attackRange: 26,
        radius: 13,
        goldReward: 15,
        xpReward: 17,
        wallDamageMult: 0.5,
        color: PALETTE.heroSage,
        healRadius: 125,
        healInterval: 2.6,
        healRatio: 0.07,
    },
    crane: {
        type: 'crane',
        nameKey: 'enemy.crane.name',
        maxHp: 40,
        speed: 112,
        damage: 10,
        attackInterval: 0.9,
        attackRange: 26,
        radius: 14,
        goldReward: 11,
        xpReward: 12,
        wallDamageMult: 0,
        color: PALETTE.enemySpear,
        isFlying: true,
        turretDamageMult: 1.4,
        huntsTowers: true,
    },
    colossus: {
        type: 'colossus',
        nameKey: 'enemy.colossus.name',
        maxHp: 1100,
        speed: 34,
        damage: 40,
        attackInterval: 1.8,
        attackRange: 44,
        radius: 30,
        goldReward: 150,
        xpReward: 120,
        wallDamageMult: 3.0,
        color: PALETTE.enemyHeavy,
        isBoss: true,
        slowFloor: 0.8,
    },
    mothership: {
        type: 'mothership',
        nameKey: 'enemy.mothership.name',
        maxHp: 1100,
        speed: 30,
        damage: 30,
        attackInterval: 1.6,
        attackRange: 40,
        radius: 30,
        goldReward: 150,
        xpReward: 120,
        wallDamageMult: 0,
        color: PALETTE.enemyScout,
        isFlying: true,
        isBoss: true,
        slowFloor: 0.8,
        bossHpMult: 0.75,
    },
    siegeTower: {
        type: 'siegeTower',
        nameKey: 'enemy.siegeTower.name',
        maxHp: 1100,
        speed: 28,
        damage: 44,
        attackInterval: 2.0,
        attackRange: 46,
        radius: 32,
        goldReward: 170,
        xpReward: 130,
        wallDamageMult: 3.0,
        color: PALETTE.slateMid,
        isBoss: true,
        slowFloor: 0.8,
        bossHpMult: 1.15,
    },
};

export const DISCOVERY_ENEMY_TIPS: Partial<Record<EnemyType, TranslationKey>> = {
    shield: 'enemy.shield.tip',
    kite: 'enemy.kite.tip',
    sapper: 'enemy.sapper.tip',
    drummer: 'enemy.drummer.tip',
    infiltrator: 'enemy.infiltrator.tip',
    bomber: 'enemy.bomber.tip',
    mender: 'enemy.mender.tip',
    crane: 'enemy.crane.tip',
    colossus: 'enemy.colossus.tip',
    mothership: 'enemy.mothership.tip',
    siegeTower: 'enemy.siegeTower.tip',
};

export type CardRarity = 'common' | 'rare' | 'epic' | 'legendary';

/**
 * Chance of each rarity TIER per draw (a tier is rolled first, then a card inside that tier), so the
 * odds don't depend on how many cards each tier happens to contain. Sums to 100.
 */
export const CARD_RARITY_WEIGHTS: Record<CardRarity, number> = {
    common: 50,
    rare: 30,
    epic: 15,
    legendary: 5,
};

export const CARD_RARITY_ORDER: CardRarity[] = ['common', 'rare', 'epic', 'legendary'];

export interface LevelUpCard {
    id: string;
    rarity: CardRarity;
    maxStacks: number;
    titleKey: TranslationKey;
    tagKeys: [TranslationKey, TranslationKey];
    descKey: TranslationKey;
    /** Optional tower affinity for slight smart-draw weighting when built */
    towerAffinity?: TurretType;
    /** Optional within-tier roll weight multiplier (default 1; does not change tier rarity odds) */
    drawWeight?: number;
    /** Only offered to these heroes (omitted = every hero) */
    heroes?: HeroId[];
    /**
     * Weapon-form card: picking it switches the hero's attack to this form for the run. Only one form card per run
     * (the hero's sprite always holds the same weapon, so forms only change what is fired).
     */
    weaponForm?: WeaponForm;
}

export const LEVEL_UP_CARDS: LevelUpCard[] = [
    {
        id: 'rapid_fire',
        rarity: 'common',
        maxStacks: 5,
        titleKey: 'card.rapid_fire.title',
        tagKeys: ['card.tag.hero', 'card.tag.attackSpeed'],
        descKey: 'card.rapid_fire.desc',
    },
    {
        id: 'swift_stride',
        rarity: 'common',
        maxStacks: 4,
        titleKey: 'card.swift_stride.title',
        tagKeys: ['card.tag.hero', 'card.tag.moveSpeed'],
        descKey: 'card.swift_stride.desc',
    },
    {
        id: 'war_chest',
        rarity: 'common',
        maxStacks: 6,
        drawWeight: 1.6,
        titleKey: 'card.war_chest.title',
        tagKeys: ['card.tag.citadel', 'card.tag.goldRepair'],
        descKey: 'card.war_chest.desc',
    },
    {
        id: 'lucky_charm',
        rarity: 'rare',
        maxStacks: 3,
        drawWeight: 2.6,
        titleKey: 'card.lucky_charm.title',
        tagKeys: ['card.tag.goldRepair', 'card.tag.luck'],
        descKey: 'card.lucky_charm.desc',
    },
    {
        id: 'sharpshooter',
        rarity: 'rare',
        maxStacks: 4,
        heroes: ['ranger'],
        titleKey: 'card.sharpshooter.title',
        tagKeys: ['card.tag.hero', 'card.tag.damageUp'],
        descKey: 'card.sharpshooter.desc',
    },
    {
        id: 'shrapnel_shells',
        rarity: 'rare',
        maxStacks: 3,
        titleKey: 'card.shrapnel_shells.title',
        tagKeys: ['card.tag.mortarTower', 'card.tag.damageUp'],
        descKey: 'card.shrapnel_shells.desc',
        towerAffinity: 'mortar',
    },
    {
        id: 'skyward_volley',
        rarity: 'rare',
        maxStacks: 3,
        titleKey: 'card.skyward_volley.title',
        tagKeys: ['card.tag.archerAndHero', 'card.tag.antiAirDmg'],
        descKey: 'card.skyward_volley.desc',
        towerAffinity: 'archer',
    },
    {
        id: 'masonry_mastery',
        rarity: 'rare',
        maxStacks: 4,
        titleKey: 'card.masonry_mastery.title',
        tagKeys: ['card.tag.fortress', 'card.tag.fortifyHp'],
        descKey: 'card.masonry_mastery.desc',
    },
    {
        id: 'brittle_frost',
        rarity: 'rare',
        maxStacks: 2,
        titleKey: 'card.brittle_frost.title',
        tagKeys: ['card.tag.frostTower', 'card.tag.vulnerable'],
        descKey: 'card.brittle_frost.desc',
        towerAffinity: 'frost',
    },
    {
        id: 'twin_bowstring',
        rarity: 'rare',
        maxStacks: 1,
        titleKey: 'card.twin_bowstring.title',
        tagKeys: ['card.tag.archerTower', 'card.tag.multishot'],
        descKey: 'card.twin_bowstring.desc',
        towerAffinity: 'archer',
    },
    {
        id: 'armor_piercer',
        rarity: 'epic',
        maxStacks: 2,
        titleKey: 'card.armor_piercer.title',
        tagKeys: ['card.tag.hero', 'card.tag.shieldBreak'],
        descKey: 'card.armor_piercer.desc',
    },
    {
        id: 'tower_craft',
        rarity: 'epic',
        maxStacks: 4,
        titleKey: 'card.tower_craft.title',
        tagKeys: ['card.tag.allTowers', 'card.tag.damageAndSpeed'],
        descKey: 'card.tower_craft.desc',
    },
    {
        id: 'shatter_frost',
        rarity: 'epic',
        maxStacks: 1,
        titleKey: 'card.shatter_frost.title',
        tagKeys: ['card.tag.frostTower', 'card.tag.shatter'],
        descKey: 'card.shatter_frost.desc',
        towerAffinity: 'frost',
    },
    {
        id: 'scorched_earth',
        rarity: 'epic',
        maxStacks: 1,
        titleKey: 'card.scorched_earth.title',
        tagKeys: ['card.tag.mortarTower', 'card.tag.burnZone'],
        descKey: 'card.scorched_earth.desc',
        towerAffinity: 'mortar',
    },
    {
        id: 'ricochet_arrows',
        rarity: 'epic',
        maxStacks: 2,
        titleKey: 'card.ricochet_arrows.title',
        tagKeys: ['card.tag.archerTower', 'card.tag.ricochet'],
        descKey: 'card.ricochet_arrows.desc',
        towerAffinity: 'archer',
    },
    {
        id: 'piercing_arrows',
        rarity: 'legendary',
        maxStacks: 3,
        heroes: ['ranger'],
        titleKey: 'card.piercing_arrows.title',
        tagKeys: ['card.tag.hero', 'card.tag.pierce'],
        descKey: 'card.piercing_arrows.desc',
    },
    {
        id: 'royal_arsenal',
        rarity: 'legendary',
        maxStacks: 3,
        titleKey: 'card.royal_arsenal.title',
        tagKeys: ['card.tag.allTowers', 'card.tag.damageUp'],
        descKey: 'card.royal_arsenal.desc',
    },
    {
        id: 'cluster_shells',
        rarity: 'legendary',
        maxStacks: 1,
        titleKey: 'card.cluster_shells.title',
        tagKeys: ['card.tag.mortarTower', 'card.tag.cluster'],
        descKey: 'card.cluster_shells.desc',
        towerAffinity: 'mortar',
    },
    {
        id: 'lone_hero',
        rarity: 'legendary',
        maxStacks: 1,
        titleKey: 'card.lone_hero.title',
        tagKeys: ['card.tag.hero', 'card.tag.loneHero'],
        descKey: 'card.lone_hero.desc',
    },
    {
        id: 'golden_bastion',
        rarity: 'legendary',
        maxStacks: 1,
        drawWeight: 2.0,
        titleKey: 'card.golden_bastion.title',
        tagKeys: ['card.tag.economy', 'card.tag.goldPower'],
        descKey: 'card.golden_bastion.desc',
    },

    // ---- Vanguard (melee) exclusives ----
    {
        id: 'blood_thirst',
        rarity: 'common',
        maxStacks: 4,
        heroes: ['vanguard'],
        titleKey: 'card.blood_thirst.title',
        tagKeys: ['card.tag.melee', 'card.tag.lifesteal'],
        descKey: 'card.blood_thirst.desc',
    },
    {
        id: 'iron_hide',
        rarity: 'common',
        maxStacks: 5,
        heroes: ['vanguard'],
        titleKey: 'card.iron_hide.title',
        tagKeys: ['card.tag.melee', 'card.tag.maxHp'],
        descKey: 'card.iron_hide.desc',
    },
    {
        id: 'heavy_swing',
        rarity: 'rare',
        maxStacks: 4,
        heroes: ['vanguard'],
        titleKey: 'card.heavy_swing.title',
        tagKeys: ['card.tag.melee', 'card.tag.damageUp'],
        descKey: 'card.heavy_swing.desc',
    },
    {
        id: 'whirlwind',
        rarity: 'rare',
        maxStacks: 2,
        heroes: ['vanguard'],
        titleKey: 'card.whirlwind.title',
        tagKeys: ['card.tag.melee', 'card.tag.wideSwing'],
        descKey: 'card.whirlwind.desc',
    },
    {
        id: 'thorn_mail',
        rarity: 'rare',
        maxStacks: 3,
        heroes: ['vanguard'],
        titleKey: 'card.thorn_mail.title',
        tagKeys: ['card.tag.melee', 'card.tag.thorns'],
        descKey: 'card.thorn_mail.desc',
    },
    {
        id: 'cleave_wave',
        rarity: 'epic',
        maxStacks: 1,
        heroes: ['vanguard'],
        titleKey: 'card.cleave_wave.title',
        tagKeys: ['card.tag.melee', 'card.tag.slashWave'],
        descKey: 'card.cleave_wave.desc',
    },
    {
        id: 'battle_trance',
        rarity: 'epic',
        maxStacks: 1,
        heroes: ['vanguard'],
        titleKey: 'card.battle_trance.title',
        tagKeys: ['card.tag.melee', 'card.tag.attackSpeed'],
        descKey: 'card.battle_trance.desc',
    },
    {
        id: 'undying_oath',
        rarity: 'legendary',
        maxStacks: 1,
        heroes: ['vanguard'],
        titleKey: 'card.undying_oath.title',
        tagKeys: ['card.tag.melee', 'card.tag.cheatDeath'],
        descKey: 'card.undying_oath.desc',
    },
    {
        id: 'juggernaut',
        rarity: 'rare',
        maxStacks: 2,
        heroes: ['vanguard'],
        titleKey: 'card.juggernaut.title',
        tagKeys: ['card.tag.melee', 'card.tag.skill'],
        descKey: 'card.juggernaut.desc',
    },
    {
        id: 'blood_rage',
        rarity: 'legendary',
        maxStacks: 1,
        heroes: ['vanguard'],
        titleKey: 'card.blood_rage.title',
        tagKeys: ['card.tag.melee', 'card.tag.lowHpPower'],
        descKey: 'card.blood_rage.desc',
    },

    // ---- Skills (shared) & Ranger skill card ----
    {
        id: 'tactical_focus',
        rarity: 'rare',
        maxStacks: 2,
        titleKey: 'card.tactical_focus.title',
        tagKeys: ['card.tag.hero', 'card.tag.skill'],
        descKey: 'card.tactical_focus.desc',
    },
    {
        id: 'storm_of_arrows',
        rarity: 'rare',
        maxStacks: 2,
        heroes: ['ranger'],
        titleKey: 'card.storm_of_arrows.title',
        tagKeys: ['card.tag.hero', 'card.tag.skill'],
        descKey: 'card.storm_of_arrows.desc',
    },

    // ---- Weapon-form cards (one per run) ----
    {
        id: 'form_triple',
        rarity: 'epic',
        maxStacks: 1,
        heroes: ['ranger'],
        weaponForm: 'triple',
        titleKey: 'card.form_triple.title',
        tagKeys: ['card.tag.hero', 'card.tag.multishot'],
        descKey: 'card.form_triple.desc',
    },
    {
        id: 'form_crossbow',
        rarity: 'epic',
        maxStacks: 1,
        heroes: ['ranger'],
        weaponForm: 'crossbow',
        titleKey: 'card.form_crossbow.title',
        tagKeys: ['card.tag.hero', 'card.tag.pierce'],
        descKey: 'card.form_crossbow.desc',
    },
    {
        id: 'form_ruler3',
        rarity: 'epic',
        maxStacks: 1,
        heroes: ['engineer'],
        weaponForm: 'ruler3',
        titleKey: 'card.form_ruler3.title',
        tagKeys: ['card.tag.engineer', 'card.tag.multishot'],
        descKey: 'card.form_ruler3.desc',
    },

    // ---- Engineer exclusives ----
    {
        id: 'field_repairs',
        rarity: 'common',
        maxStacks: 3,
        heroes: ['engineer'],
        titleKey: 'card.field_repairs.title',
        tagKeys: ['card.tag.engineer', 'card.tag.repairCost'],
        descKey: 'card.field_repairs.desc',
    },
    {
        id: 'spare_parts',
        rarity: 'common',
        maxStacks: 3,
        heroes: ['engineer'],
        titleKey: 'card.spare_parts.title',
        tagKeys: ['card.tag.engineer', 'card.tag.sentry'],
        descKey: 'card.spare_parts.desc',
    },
    {
        id: 'calibrated_tools',
        rarity: 'rare',
        maxStacks: 4,
        heroes: ['engineer'],
        titleKey: 'card.calibrated_tools.title',
        tagKeys: ['card.tag.engineer', 'card.tag.damageUp'],
        descKey: 'card.calibrated_tools.desc',
    },
    {
        id: 'bulk_order',
        rarity: 'rare',
        maxStacks: 2,
        heroes: ['engineer'],
        titleKey: 'card.bulk_order.title',
        tagKeys: ['card.tag.engineer', 'card.tag.buildCost'],
        descKey: 'card.bulk_order.desc',
    },
    {
        id: 'overclocked_sentry',
        rarity: 'rare',
        maxStacks: 3,
        heroes: ['engineer'],
        titleKey: 'card.overclocked_sentry.title',
        tagKeys: ['card.tag.engineer', 'card.tag.sentry'],
        descKey: 'card.overclocked_sentry.desc',
    },
    {
        id: 'twin_sentries',
        rarity: 'epic',
        maxStacks: 1,
        heroes: ['engineer'],
        titleKey: 'card.twin_sentries.title',
        tagKeys: ['card.tag.engineer', 'card.tag.sentry'],
        descKey: 'card.twin_sentries.desc',
    },
    {
        id: 'self_repair',
        rarity: 'legendary',
        maxStacks: 1,
        heroes: ['engineer'],
        titleKey: 'card.self_repair.title',
        tagKeys: ['card.tag.engineer', 'card.tag.selfRepair'],
        descKey: 'card.self_repair.desc',
    },
];

export type EvolutionId =
    | 'thermal_shock'
    | 'shield_shatter'
    | 'sky_net'
    | 'storm_quiver'
    | 'crimson_tempest'
    | 'bulwark_of_thorns'
    | 'executioner'
    | 'fortress_protocol'
    | 'scrap_economy';

export interface CardEvolutionDef {
    id: EvolutionId;
    requires: [string, string];
    titleKey: TranslationKey;
    descKey: TranslationKey;
    /** Hero-specific evolution (omitted = shared tower evolution) */
    heroes?: HeroId[];
}

export const CARD_EVOLUTIONS: CardEvolutionDef[] = [
    {
        id: 'thermal_shock',
        requires: ['shrapnel_shells', 'brittle_frost'],
        titleKey: 'evo.thermal_shock.title',
        descKey: 'evo.thermal_shock.desc',
    },
    {
        id: 'shield_shatter',
        requires: ['piercing_arrows', 'armor_piercer'],
        heroes: ['ranger'],
        titleKey: 'evo.shield_shatter.title',
        descKey: 'evo.shield_shatter.desc',
    },
    {
        id: 'sky_net',
        requires: ['skyward_volley', 'ricochet_arrows'],
        titleKey: 'evo.sky_net.title',
        descKey: 'evo.sky_net.desc',
    },
    {
        id: 'storm_quiver',
        requires: ['rapid_fire', 'sharpshooter'],
        heroes: ['ranger'],
        titleKey: 'evo.storm_quiver.title',
        descKey: 'evo.storm_quiver.desc',
    },
    {
        id: 'crimson_tempest',
        requires: ['whirlwind', 'blood_thirst'],
        heroes: ['vanguard'],
        titleKey: 'evo.crimson_tempest.title',
        descKey: 'evo.crimson_tempest.desc',
    },
    {
        id: 'bulwark_of_thorns',
        requires: ['thorn_mail', 'iron_hide'],
        heroes: ['vanguard'],
        titleKey: 'evo.bulwark_of_thorns.title',
        descKey: 'evo.bulwark_of_thorns.desc',
    },
    {
        id: 'executioner',
        requires: ['heavy_swing', 'blood_rage'],
        heroes: ['vanguard'],
        titleKey: 'evo.executioner.title',
        descKey: 'evo.executioner.desc',
    },
    {
        id: 'fortress_protocol',
        requires: ['twin_sentries', 'overclocked_sentry'],
        heroes: ['engineer'],
        titleKey: 'evo.fortress_protocol.title',
        descKey: 'evo.fortress_protocol.desc',
    },
    {
        id: 'scrap_economy',
        requires: ['field_repairs', 'bulk_order'],
        heroes: ['engineer'],
        titleKey: 'evo.scrap_economy.title',
        descKey: 'evo.scrap_economy.desc',
    },
];

/** Cards and evolutions this hero can ever see */
export function cardsForHero(hero: HeroId): LevelUpCard[] {
    return LEVEL_UP_CARDS.filter((c) => !c.heroes || c.heroes.includes(hero));
}

export function evolutionsForHero(hero: HeroId): CardEvolutionDef[] {
    return CARD_EVOLUTIONS.filter((e) => !e.heroes || e.heroes.includes(hero));
}

export interface MetaUpgradeDef {
    id: 'startingGold' | 'heroMight' | 'wallArmor' | 'extraSlot' | 'heroVitality' | 'scholar' | 'turretMight' | 'extraReroll';
    nameKey: TranslationKey;
    descKey: TranslationKey;
    effectKey: TranslationKey;
    effectPerLevel: number;
    maxLevel: number;
    /** Price of the first level */
    baseCost: number;
    /** Each further level costs this many times the previous one (geometric, so the last levels take several runs) */
    costGrowth: number;
}

/** Talent price for buying level `level + 1` (geometric, rounded to 5g). */
export function metaUpgradeCost(def: MetaUpgradeDef, level: number): number {
    return Math.round((def.baseCost * Math.pow(def.costGrowth, level)) / 5) * 5;
}

export const META_UPGRADES: MetaUpgradeDef[] = [
    {
        id: 'startingGold',
        nameKey: 'meta.startingGold.name',
        descKey: 'meta.startingGold.desc',
        effectKey: 'meta.startingGold.effect',
        effectPerLevel: 25,
        maxLevel: 5,
        baseCost: 45,
        costGrowth: 2.0,
    },
    {
        id: 'heroMight',
        nameKey: 'meta.heroMight.name',
        descKey: 'meta.heroMight.desc',
        effectKey: 'meta.heroMight.effect',
        effectPerLevel: 12,
        maxLevel: 5,
        baseCost: 50,
        costGrowth: 2.0,
    },
    {
        id: 'wallArmor',
        nameKey: 'meta.wallArmor.name',
        descKey: 'meta.wallArmor.desc',
        effectKey: 'meta.wallArmor.effect',
        effectPerLevel: 15,
        maxLevel: 5,
        baseCost: 50,
        costGrowth: 2.0,
    },
    {
        id: 'extraSlot',
        nameKey: 'meta.extraSlot.name',
        descKey: 'meta.extraSlot.desc',
        effectKey: 'meta.extraSlot.effect',
        effectPerLevel: 1,
        maxLevel: 2,
        baseCost: 200,
        costGrowth: 3.0,
    },
    {
        id: 'heroVitality',
        nameKey: 'meta.heroVitality.name',
        descKey: 'meta.heroVitality.desc',
        effectKey: 'meta.heroVitality.effect',
        effectPerLevel: 15,
        maxLevel: 5,
        baseCost: 45,
        costGrowth: 2.0,
    },
    {
        id: 'scholar',
        nameKey: 'meta.scholar.name',
        descKey: 'meta.scholar.desc',
        effectKey: 'meta.scholar.effect',
        effectPerLevel: 6,
        maxLevel: 5,
        baseCost: 55,
        costGrowth: 2.0,
    },
    {
        id: 'turretMight',
        nameKey: 'meta.turretMight.name',
        descKey: 'meta.turretMight.desc',
        effectKey: 'meta.turretMight.effect',
        effectPerLevel: 8,
        maxLevel: 5,
        baseCost: 55,
        costGrowth: 2.0,
    },
    {
        id: 'extraReroll',
        nameKey: 'meta.extraReroll.name',
        descKey: 'meta.extraReroll.desc',
        effectKey: 'meta.extraReroll.effect',
        effectPerLevel: 1,
        maxLevel: 3,
        baseCost: 120,
        costGrowth: 2.2,
    },
];

/** Turret slots pre-unlocked by the "extraSlot" talent, in order (gate-south towers, threatened side first). */
export const META_EXTRA_SLOT_ORDER: string[] = ['R-slot-s1', 'L-slot-s1'];
