export const GAME_WIDTH = 1280;
export const GAME_HEIGHT = 720;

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
    safeZoneMaxX: 360,
    wallLineX: 390,
    wallHalfWidth: 18,
    wallOuterX: 408,
    wallInnerX: 372,
    wildMinX: 420,
    spawnMinX: 1215,
    spawnMaxX: 1265,
    playTopY: 64,
    playBottomY: 688,

    citadelPos: { x: 148, y: 366 },
    citadelRadius: 56,

    forgePos: { x: 240, y: 525 },
    forgeRadius: 42,

    gateTopY: 306,
    gateBottomY: 426,
    gateCenterY: 366,

    turretSlotPositions: [
        { id: 'slot-n1', x: 390, y: 112, initialUnlocked: false, labelKey: 'slot.n1' as const },
        { id: 'slot-n2', x: 390, y: 190, initialUnlocked: false, labelKey: 'slot.n2' as const },
        { id: 'slot-n3', x: 390, y: 266, initialUnlocked: true, labelKey: 'slot.n3' as const },
        { id: 'slot-s1', x: 390, y: 466, initialUnlocked: true, labelKey: 'slot.s1' as const },
        { id: 'slot-s2', x: 390, y: 542, initialUnlocked: false, labelKey: 'slot.s2' as const },
        { id: 'slot-s3', x: 390, y: 620, initialUnlocked: false, labelKey: 'slot.s3' as const },
    ],

    outpostPositions: [
        { id: 'outpost-n', x: 690, y: 235, labelKey: 'outpost.n' as const },
        { id: 'outpost-s', x: 690, y: 497, labelKey: 'outpost.s' as const },
    ],
} as const;

export const BALANCE = {
    heroBaseSpeed: 245,
    heroBaseMaxHp: 120,
    heroBaseDamage: 24,
    heroBaseFireInterval: 0.42,
    heroBaseRange: 305,
    heroRespawnSeconds: 5.0,
    heroBasePickupRadius: 96,
    heroRadius: 16,

    citadelBaseMaxHp: 500,
    wallSegmentBaseHp: 260,
    gateBaseHp: 340,
    barricadeBaseHp: 210,

    repairCostPer100Hp: 14,
    rebuildWallCost: 35,
    barricadeBuildCost: 40,
    slotUnlockBaseCost: 55,

    baseStartingGold: 90,
    baseXpToLevel: 45,
    xpLevelScale: 1.35,

    waveIntermissionSeconds: 14,
    earlyWaveBonusBase: 18,
    proximityRadius: 68,
} as const;
