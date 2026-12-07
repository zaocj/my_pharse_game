import { PALETTE } from './constants';
import { TranslationKey } from '../i18n/I18nManager';

export type TurretType = 'archer' | 'frost' | 'mortar';
export type EnemyType = 'infantry' | 'scout' | 'siege' | 'spear' | 'shield' | 'kite' | 'colossus';
export type WeaponForm = 'longbow' | 'triple' | 'crossbow';

export interface TurretLevelStat {
    damage: number;
    range: number;
    fireInterval: number;
    upgradeCost: number;
    splashRadius?: number;
    slowFactor?: number;
    slowDuration?: number;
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
            { damage: 18, range: 280, fireInterval: 0.56, upgradeCost: 55 },
            { damage: 28, range: 325, fireInterval: 0.44, upgradeCost: 85 },
            { damage: 42, range: 370, fireInterval: 0.34, upgradeCost: 0 },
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
            { damage: 18, range: 270, fireInterval: 0.90, upgradeCost: 95, splashRadius: 112, slowFactor: 0.6, slowDuration: 3.0 },
            { damage: 27, range: 305, fireInterval: 0.76, upgradeCost: 0, splashRadius: 132, slowFactor: 0.55, slowDuration: 3.6 },
        ],
    },
    mortar: {
        type: 'mortar',
        nameKey: 'turret.mortar.name',
        descKey: 'turret.mortar.desc',
        buildCost: 70,
        accentColor: PALETTE.mortarClay,
        levels: [
            { damage: 58, range: 350, fireInterval: 2.05, upgradeCost: 80, splashRadius: 86 },
            { damage: 90, range: 400, fireInterval: 1.75, upgradeCost: 115, splashRadius: 102 },
            { damage: 132, range: 445, fireInterval: 1.48, upgradeCost: 0, splashRadius: 120 },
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
};

export const DISCOVERY_ENEMY_TIPS: Partial<Record<EnemyType, TranslationKey>> = {
    shield: 'enemy.shield.tip',
    kite: 'enemy.kite.tip',
    colossus: 'enemy.colossus.tip',
};

export interface LevelUpCard {
    id: string;
    titleKey: TranslationKey;
    tagKey: TranslationKey;
    descKey: TranslationKey;
    accent: 'sage' | 'gold' | 'frost' | 'coral';
}

export const LEVEL_UP_CARDS: LevelUpCard[] = [
    {
        id: 'rapid_fire',
        titleKey: 'card.rapid_fire.title',
        tagKey: 'card.tag.heroOffense',
        descKey: 'card.rapid_fire.desc',
        accent: 'sage',
    },
    {
        id: 'piercing_arrows',
        titleKey: 'card.piercing_arrows.title',
        tagKey: 'card.tag.projectile',
        descKey: 'card.piercing_arrows.desc',
        accent: 'sage',
    },
    {
        id: 'masonry_mastery',
        titleKey: 'card.masonry_mastery.title',
        tagKey: 'card.tag.fortification',
        descKey: 'card.masonry_mastery.desc',
        accent: 'frost',
    },
    {
        id: 'magnetic_aura',
        titleKey: 'card.magnetic_aura.title',
        tagKey: 'card.tag.economy',
        descKey: 'card.magnetic_aura.desc',
        accent: 'gold',
    },
    {
        id: 'sharpshooter',
        titleKey: 'card.sharpshooter.title',
        tagKey: 'card.tag.heroOffense',
        descKey: 'card.sharpshooter.desc',
        accent: 'coral',
    },
    {
        id: 'tower_craft',
        titleKey: 'card.tower_craft.title',
        tagKey: 'card.tag.turrets',
        descKey: 'card.tower_craft.desc',
        accent: 'frost',
    },
    {
        id: 'swift_stride',
        titleKey: 'card.swift_stride.title',
        tagKey: 'card.tag.mobility',
        descKey: 'card.swift_stride.desc',
        accent: 'sage',
    },
    {
        id: 'war_chest',
        titleKey: 'card.war_chest.title',
        tagKey: 'card.tag.economy',
        descKey: 'card.war_chest.desc',
        accent: 'gold',
    },
    {
        id: 'skyward_volley',
        titleKey: 'card.skyward_volley.title',
        tagKey: 'card.tag.antiAir',
        descKey: 'card.skyward_volley.desc',
        accent: 'frost',
    },
    {
        id: 'shrapnel_shells',
        titleKey: 'card.shrapnel_shells.title',
        tagKey: 'card.tag.artillery',
        descKey: 'card.shrapnel_shells.desc',
        accent: 'coral',
    },
    {
        id: 'armor_piercer',
        titleKey: 'card.armor_piercer.title',
        tagKey: 'card.tag.antiShield',
        descKey: 'card.armor_piercer.desc',
        accent: 'gold',
    },
];

export interface MetaUpgradeDef {
    id: 'startingGold' | 'heroMight' | 'wallArmor';
    nameKey: TranslationKey;
    descKey: TranslationKey;
    effectKey: TranslationKey;
    effectPerLevel: number;
    maxLevel: number;
    baseCost: number;
    costStep: number;
}

export const META_UPGRADES: MetaUpgradeDef[] = [
    {
        id: 'startingGold',
        nameKey: 'meta.startingGold.name',
        descKey: 'meta.startingGold.desc',
        effectKey: 'meta.startingGold.effect',
        effectPerLevel: 25,
        maxLevel: 5,
        baseCost: 50,
        costStep: 45,
    },
    {
        id: 'heroMight',
        nameKey: 'meta.heroMight.name',
        descKey: 'meta.heroMight.desc',
        effectKey: 'meta.heroMight.effect',
        effectPerLevel: 12,
        maxLevel: 5,
        baseCost: 60,
        costStep: 55,
    },
    {
        id: 'wallArmor',
        nameKey: 'meta.wallArmor.name',
        descKey: 'meta.wallArmor.desc',
        effectKey: 'meta.wallArmor.effect',
        effectPerLevel: 15,
        maxLevel: 5,
        baseCost: 55,
        costStep: 50,
    },
];
