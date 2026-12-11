import { TranslationKey } from '../i18n/en';

export const GAME_WIDTH = 1280;
export const GAME_HEIGHT = 720;

/** In-world map text (citadel / forge names, zone + spawn + gate signs). Off for a cleaner board. */
export const SHOW_WORLD_LABELS = false;

export type Side = 'left' | 'right';

export interface OutpostSlotDef {
    id: string;
    x: number;
    y: number;
    labelKey: TranslationKey;
}

export interface TurretSlotDef {
    id: string;
    x: number;
    y: number;
    initialUnlocked: boolean;
    labelKey: TranslationKey;
}

export interface FrontDef {
    side: Side;
    /** Direction pointing from Citadel outward toward the wilds: left = -1, right = +1 */
    dir: -1 | 1;
    wallLineX: number;
    spawnMinX: number;
    spawnMaxX: number;
    outposts: OutpostSlotDef[];
    turretSlots: TurretSlotDef[];
}

export const PALETTE = {
    bg: 0xf5f2eb,
    bgHex: '#F5F2EB',
    safeZoneBg: 0xefebe1,
    gridLine: 0xe8e3d9,
    roadTint: 0xeae5da,

    slateDark: 0x2f3542,
    slateDarkHex: '#2F3542',
    slateMid: 0x57606f,
    slateMidHex: '#57606F',
    slateLight: 0x8395a7,
    paperWhite: 0xfdfcf9,

    heroSage: 0x00b894,
    heroSageDark: 0x00997a,
    heroSageHex: '#00B894',

    frostBlue: 0x74b9ff,
    frostBlueDark: 0x4b9ae8,
    frostBlueHex: '#74B9FF',

    mortarClay: 0xd9825b,
    mortarBody: 0x57606f,

    enemyCoral: 0xe17055,
    enemyCoralHex: '#E17055',
    enemyScout: 0xee856e,
    enemyHeavy: 0xc0563e,
    enemySpear: 0xd6634b,
    enemyEliteRing: 0xfdcb6e,

    goldMustard: 0xfdcb6e,
    goldMustardDark: 0xe1ad4b,
    goldMustardHex: '#FDCB6E',

    xpMint: 0x55efc4,
    xpMintDark: 0x2ecfa5,
    xpMintHex: '#55EFC4',

    shadowColor: 0x2f3542,
    shadowAlpha: 0.14,
    shadowOffsetX: 3,
    shadowOffsetY: 5,
} as const;

export const MAP = {
    safeZoneMinX: 460,
    safeZoneMaxX: 820,
    wallHalfWidth: 18,
    playTopY: 64,
    playBottomY: 688,

    citadelPos: { x: 640, y: 366 },
    citadelRadius: 56,

    forgePos: { x: 640, y: 545 },
    forgeRadius: 42,

    heroSpawnPos: { x: 640, y: 450 },

    gateTopY: 306,
    gateBottomY: 426,
    gateCenterY: 366,

    wallSegmentsTemplate: [
        { suffix: 'wall-n1', y: 126, height: 120, isGate: false },
        { suffix: 'wall-n2', y: 246, height: 120, isGate: false },
        { suffix: 'city-gate', y: 366, height: 120, isGate: true },
        { suffix: 'wall-s1', y: 491, height: 130, isGate: false },
        { suffix: 'wall-s2', y: 621, height: 130, isGate: false },
    ],
} as const;

export const FRONTS: Record<Side, FrontDef> = {
    left: {
        side: 'left',
        dir: -1,
        wallLineX: 440,
        spawnMinX: 15,
        spawnMaxX: 65,
        outposts: [
            { id: 'L-outpost-n', x: 230, y: 235, labelKey: 'outpost.L.n' },
            { id: 'L-outpost-s', x: 230, y: 497, labelKey: 'outpost.L.s' },
        ],
        turretSlots: [
            { id: 'L-slot-n1', x: 440, y: 150, initialUnlocked: false, labelKey: 'slot.L.n1' },
            { id: 'L-slot-n2', x: 440, y: 260, initialUnlocked: true, labelKey: 'slot.L.n2' },
            { id: 'L-slot-s1', x: 440, y: 472, initialUnlocked: false, labelKey: 'slot.L.s1' },
            { id: 'L-slot-s2', x: 440, y: 582, initialUnlocked: false, labelKey: 'slot.L.s2' },
        ],
    },
    right: {
        side: 'right',
        dir: 1,
        wallLineX: 840,
        spawnMinX: 1215,
        spawnMaxX: 1265,
        outposts: [
            { id: 'R-outpost-n', x: 1050, y: 235, labelKey: 'outpost.R.n' },
            { id: 'R-outpost-s', x: 1050, y: 497, labelKey: 'outpost.R.s' },
        ],
        turretSlots: [
            { id: 'R-slot-n1', x: 840, y: 150, initialUnlocked: false, labelKey: 'slot.R.n1' },
            { id: 'R-slot-n2', x: 840, y: 260, initialUnlocked: true, labelKey: 'slot.R.n2' },
            { id: 'R-slot-s1', x: 840, y: 472, initialUnlocked: false, labelKey: 'slot.R.s1' },
            { id: 'R-slot-s2', x: 840, y: 582, initialUnlocked: false, labelKey: 'slot.R.s2' },
        ],
    },
};

export const ALL_FRONTS: FrontDef[] = [FRONTS.left, FRONTS.right];

export const BALANCE = {
    heroBaseSpeed: 245,
    heroBaseMaxHp: 120,
    heroBaseDamage: 24,
    heroBaseFireInterval: 0.42,
    heroBaseRange: 305,
    heroRespawnSeconds: 5.0,
    /** Invulnerability after taking a hit (s); the hero turns red then pulses translucent */
    heroHitInvuln: 0.5,
    heroBasePickupRadius: 96,
    heroRadius: 16,

    citadelBaseMaxHp: 500,
    wallSegmentBaseHp: 260,
    gateBaseHp: 340,
    barricadeBaseHp: 210,

    repairCostPer100Hp: 14,
    minRepairCost: 10,
    /** Minimum gold to rebuild a breached wall/gate */
    rebuildWallCost: 35,
    /** Rebuilding a breached wall costs this multiple of a full repair, so it is never cheaper than repairing */
    rebuildWallPremium: 1.25,
    barricadeBuildCost: 40,
    slotUnlockBaseCost: 55,

    baseStartingGold: 0,
    /** Guaranteed clear bounty after Wave 1 so 0g starts can build a first tower before Wave 2 */
    wave1ClearBonus: 35,
    /** XP needed for Lv.1 -> Lv.2. Each further level needs `xpPerLevel` more (linear, not exponential,
     *  so early levels don't come every few seconds and late waves still grant roughly one level each). */
    baseXpToLevel: 70,
    xpPerLevel: 46,

    waveIntermissionSeconds: 14,
    waveWarningPostStartSeconds: 3.0,
    earlyWaveBonusBase: 18,
    twoSidedSpawnDelayMult: 1.25,
    proximityRadius: 68,

    /** Citadel "Temper Hero" and Forge "All Tower DMG" each stop at this many tiers; price grows x1.6 per tier */
    globalUpgradeMaxTier: 5,
    globalUpgradeCostGrowth: 1.6,
    temperHeroBaseCost: 80,
    forgeTowerDmgBaseCost: 75,
    /** Forge "All Tower DMG": additive tower damage per tier (was +25%: towers carried runs, the hero didn't matter) */
    forgeTowerDmgPerTier: 0.15,
    /** Lv.3 tower Overclock: capped (was uncapped: one Archer reached +9 = ~5x DPS), price grows per level */
    overclockMaxLevel: 3,
    overclockBaseCost: 150,
    overclockCostGrowth: 1.6,
    overclockDamagePerLevel: 0.15,
    overclockRatePerLevel: 0.05,
    /** Regular enemies drop gold only this often (jack, 2026-12-09: gold piled up 3000-4000 unspent) */
    goldDropChance: 0.15,
    /** "Lucky Charm" card, per stack: + drop chance for regular enemies, + gold per drop (all kills) */
    luckDropChancePerStack: 0.08,
    luckGoldMultPerStack: 0.3,
    /** Elites always drop gold, this many times a regular enemy's amount; Bosses multiply their own drop */
    eliteGoldMult: 4,
    bossGoldMult: 2.5,
    /** Regular enemies per wave are multiplied by this (spawn gaps shrink by the same factor, so waves last as long) */
    enemyCountMult: 2,
    /** Early ramp of `enemyCountMult` (jack 2026-12-09): waves 1-3 x1.4, waves 4-5 x1.7, wave 6+ full */
    earlyCountMults: [1.4, 1.4, 1.4, 1.7, 1.7] as readonly number[],
    /** Spear throwers deal this share of their damage to towers (they also prefer the Hero when in range) */
    spearTurretDamageMult: 0.5,
    /** XP per regular (non-elite, non-Boss) kill, so doubled head counts don't double the card flow */
    regularXpMult: 0.5,
    /** Enemy gold drops grow +2% per wave (was 3%: late runs banked 2000-3000 unspent gold) */
    goldRewardPerWave: 0.02,
    /** From this wave on, kill gold & XP taper by `lateRewardTaper` per wave, down to `lateRewardFloor` */
    lateRewardStartWave: 8,
    lateRewardTaper: 0.035,
    lateRewardFloor: 0.7,
    /** Forge "Fortify" (repeatable gold sink): towers +7% damage, structures +6% max HP per tier */
    fortifyBaseCost: 140,
    fortifyCostGrowth: 1.25,
    fortifyDamageMult: 1.07,
    fortifyHpMult: 1.06,

    /** Clearing this wave wins the run (the player may continue in endless mode) */
    victoryWave: 15,
    victoryBankBonus: 150,
    /** Share of a run's earned gold that is banked for permanent talents (plus 10 per wave reached) */
    bankGoldRate: 0.15,
    /** Mid-game HP ramp: from this wave on, enemy & Boss HP multiply by `midHpGrowth` per wave (compounding, frozen after victoryWave) */
    midHpGrowthStartWave: 8,
    midHpGrowth: 1.1,
    /** Elites ramp faster from the same start wave (jack 2026-12-09): wave 15 = 1.2^7 ≈ x3.58 on top of the elite x2.3 */
    midHpGrowthElite: 1.2,
    /** Late HP ramp: from this wave on, every enemy & Boss HP is additionally x`lateHpGrowth` per wave (on top of midHpGrowth, frozen after victoryWave; wave 15 = 1.26^5 ≈ x3.18) */
    lateHpGrowthStartWave: 10,
    lateHpGrowth: 1.26,
    /** Lone Bastion card at full ratio (no towers, no walls): hero damage +100%, fire rate +60% */
    loneHeroDmgBonus: 1.0,
    loneHeroRateBonus: 0.6,
    /** Endless mode (waves after victoryWave): enemy & Boss HP multiply by this per extra wave (compounding) */
    endlessHpGrowth: 1.18,
    /** Endless mode: enemy damage multiplies by this per extra wave (compounding) */
    endlessDmgGrowth: 1.06,
    /** Endless mode: regular enemy count multiplies by this per extra wave (compounding) */
    endlessCountGrowth: 1.04,
    /** Elite cap per wave up to victoryWave; endless adds `eliteCapEndlessPerWave` per extra wave, up to the endless cap */
    eliteCapBase: 6,
    eliteCapEndlessPerWave: 1,
    eliteCapEndless: 24,
    /** Every Nth wave (the Boss wave) closes a chapter and pays a gold bonus */
    chapterWaves: 5,
    chapterGoldBase: 50,
    chapterGoldPerChapter: 25,

    bossBaseHp: 1100,
    bossHpPerWave: 260,
    bossSlamRadius: 110,
    bossSlamDamage: 45,
    bossSlamStructureMult: 1.5,
    bossSlamWindupSeconds: 1.1,
    bossSlamCooldownSeconds: 6.0,
    bossSummonCooldownSeconds: 9.0,
    bossMaxSummons: 8,
    /** Each Boss may summon at most this many times, so it can't be stalled outside the wall as a farm */
    bossMaxSummonRounds: 4,
    bossEnrageSpeedMult: 1.25,
    /** Siege Tower "Bombard": shells the nearest tower on its front within range after a warning */
    bossBombardRange: 460,
    bossBombardWindupSeconds: 1.0,
    bossBombardCooldownSeconds: 6.0,
    bossBombardEnragedCdMult: 0.6,
    bossBombardDamageMult: 1.0,
} as const;
