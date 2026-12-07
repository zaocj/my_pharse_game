/**
 * Balance model (`npm run sim`): an analytic, per-wave view of the numbers in constants.ts / gameData.ts.
 *
 * It does NOT simulate movement, pathing, targeting or cards. It answers trend questions:
 * how fast enemy HP grows vs. income, what level the player is at, and whether a few reference
 * builds have enough damage output to kill a wave about as fast as it spawns.
 */
import { BALANCE } from '../src/game/config/constants';
import { TURRET_CONFIGS, TurretType } from '../src/game/config/gameData';
import { RunState } from '../src/game/state/RunState';
import { scaledEnemyStats } from '../src/game/systems/EnemyScaling';
import {
    buildWaveQueue,
    decidePattern,
    isBossWave,
    PatternHistory,
    Rng,
    SpawnEntry,
} from '../src/game/systems/WaveRules';

const SAMPLES = 400;

function mulberry32(seed: number): Rng {
    return () => {
        seed |= 0;
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

interface WaveStats {
    wave: number;
    enemies: number;
    totalHp: number;
    spawnSeconds: number;
    gold: number;
    xp: number;
    /** Share of waves (over the samples) that attack from one side only */
    singleSideShare: number;
}

function averageWave(wave: number, samples: number): WaveStats {
    let enemies = 0, totalHp = 0, spawnSeconds = 0, gold = 0, xp = 0, single = 0;
    for (let s = 0; s < samples; s++) {
        const rng = mulberry32(wave * 100_003 + s);
        // Replay the pattern history so the single-side cap behaves like in a real run
        let history: PatternHistory = { lastSingleSide: null, consecutiveSingleCount: 0 };
        let decision = decidePattern(1, history, rng);
        for (let w = 1; w <= wave; w++) {
            decision = decidePattern(w, history, rng);
            history = decision.history;
        }
        const queue: SpawnEntry[] = buildWaveQueue(wave, decision.pattern, decision.leftRatio, decision.bossSide, rng);
        if (decision.pattern === 'left' || decision.pattern === 'right') single += 1;
        for (const e of queue) {
            const st = scaledEnemyStats(e.type, wave, e.isElite);
            enemies += 1;
            totalHp += st.maxHp;
            spawnSeconds += e.delay;
            gold += st.goldReward;
            xp += st.xpReward;
        }
    }
    if (isBossWave(wave)) {
        // Boss summons: up to bossMaxSummonRounds rounds of 2 (3 from wave 10) infantry, no gold, half XP
        const perRound = wave >= 10 ? 3 : 2;
        const summon = scaledEnemyStats('infantry', wave, false, true);
        const n = BALANCE.bossMaxSummonRounds * perRound * samples;
        enemies += n;
        totalHp += summon.maxHp * n;
        xp += summon.xpReward * n;
    }
    return {
        wave,
        enemies: enemies / samples,
        totalHp: totalHp / samples,
        spawnSeconds: spawnSeconds / samples,
        gold: gold / samples,
        xp: xp / samples,
        singleSideShare: single / samples,
    };
}

// ---------- Reference builds ----------

interface TowerSpec {
    type: TurretType;
    level: 1 | 2 | 3;
    overclock?: number;
}

interface Build {
    name: string;
    towers: TowerSpec[];
    forgeTiers: number;
    temperTiers: number;
    weapon: 'longbow' | 'triple' | 'crossbow';
}

/** Rough number of enemies an area hit lands on (frost & mortar splash) */
const SPLASH_TARGETS: Partial<Record<TurretType, number>> = { frost: 2, mortar: 2.5 };

function towerDps(t: TowerSpec, towerDmgMult: number): number {
    const st = TURRET_CONFIGS[t.type].levels[t.level - 1];
    const oc = t.overclock ?? 0;
    const dmg = st.damage * towerDmgMult * (1 + oc * 0.22) * (SPLASH_TARGETS[t.type] ?? 1);
    return dmg / (st.fireInterval / (1 + oc * 0.08));
}

function heroDps(b: Build): number {
    const dmgMult = 1 + b.temperTiers * 0.18;
    const base: Record<Build['weapon'], [number, number, number]> = {
        // [damage factor, fire interval, projectiles that usually connect]
        longbow: [1, BALANCE.heroBaseFireInterval, 1],
        triple: [0.72, 0.5, 2],
        crossbow: [1.95, 0.62, 1.5],
    };
    const [f, interval, hits] = base[b.weapon];
    return (BALANCE.heroBaseDamage * f * dmgMult * hits) / interval;
}

/** Gold spent to reach a build (unlocks beyond the 2 starting slots, towers, upgrades, forge & temper) */
function buildCost(b: Build): number {
    let gold = 0;
    const extraSlots = Math.max(0, b.towers.length - 2);
    for (let i = 0; i < extraSlots; i++) gold += BALANCE.slotUnlockBaseCost + i * 25;
    for (const t of b.towers) {
        const cfg = TURRET_CONFIGS[t.type];
        gold += cfg.buildCost;
        for (let l = 1; l < t.level; l++) gold += cfg.levels[l - 1].upgradeCost;
        for (let o = 0; o < (t.overclock ?? 0); o++) gold += 130 + o * 65;
    }
    for (let i = 0; i < b.forgeTiers; i++) gold += RunState.globalUpgradeCost(BALANCE.forgeTowerDmgBaseCost, i);
    for (let i = 0; i < b.temperTiers; i++) gold += RunState.globalUpgradeCost(BALANCE.temperHeroBaseCost, i);
    if (b.weapon === 'triple') gold += 105;
    if (b.weapon === 'crossbow') gold += 130;
    return gold;
}

const BUILDS: Build[] = [
    { name: 'A start', towers: [{ type: 'archer', level: 1 }, { type: 'archer', level: 1 }], forgeTiers: 0, temperTiers: 0, weapon: 'longbow' },
    {
        name: 'B early',
        towers: [{ type: 'archer', level: 2 }, { type: 'archer', level: 2 }, { type: 'frost', level: 1 }, { type: 'mortar', level: 1 }],
        forgeTiers: 1, temperTiers: 1, weapon: 'longbow',
    },
    {
        name: 'C mid',
        towers: [
            { type: 'archer', level: 3 }, { type: 'archer', level: 3 }, { type: 'frost', level: 2 },
            { type: 'frost', level: 2 }, { type: 'mortar', level: 2 }, { type: 'mortar', level: 2 },
        ],
        forgeTiers: 3, temperTiers: 2, weapon: 'triple',
    },
    {
        name: 'D late',
        towers: [
            { type: 'archer', level: 3, overclock: 2 }, { type: 'archer', level: 3, overclock: 2 },
            { type: 'frost', level: 3, overclock: 1 }, { type: 'frost', level: 3, overclock: 1 },
            { type: 'mortar', level: 3, overclock: 2 }, { type: 'mortar', level: 3, overclock: 2 },
            { type: 'archer', level: 3, overclock: 1 }, { type: 'mortar', level: 3, overclock: 1 },
        ],
        forgeTiers: 5, temperTiers: 5, weapon: 'crossbow',
    },
];

/**
 * Towers sit on both walls; a one-sided wave is only in range of about half of them.
 * Effective DPS = hero + towers * (engaged share), with engaged share 0.5 for one-sided waves and 1 for two-sided.
 */
function effectiveDps(b: Build, singleSideShare: number): number {
    const towerMult = 1 + b.forgeTiers * 0.25;
    const towers = b.towers.reduce((s, t) => s + towerDps(t, towerMult), 0);
    const engaged = singleSideShare * 0.5 + (1 - singleSideShare) * 1;
    return heroDps(b) + towers * engaged;
}

// ---------- Report ----------

function pad(v: string | number, n: number): string {
    return String(v).padStart(n);
}

export function main(args: string[]): void {
    const maxWave = Math.max(1, Number(args[0]) || 20);
    const costs = BUILDS.map(buildCost);

    console.log('\nBastion & Beyond balance model (analytic; no movement, cards or talents)');
    console.log(`Averages over ${SAMPLES} random wave rolls. Victory wave: ${BALANCE.victoryWave}.`);
    console.log('Builds (gold to reach):');
    BUILDS.forEach((b, i) => console.log(`  ${b.name.padEnd(8)} ${pad(costs[i], 5)}g  ${b.towers.length} towers, forge T${b.forgeTiers}, temper T${b.temperTiers}, ${b.weapon}`));
    console.log('\n"need" = DPS to kill the wave as fast as it spawns. Build columns = their DPS / need');
    console.log('(>= 1.2 comfortable, 0.8-1.2 tight, < 0.8 falls behind). "$" = affordable by income so far.\n');

    const header =
        'wave  foes   totalHP  spawn_s   need  gold  sumGold  lvl   ' + BUILDS.map((b) => b.name.padStart(10)).join(' ');
    console.log(header);
    console.log('-'.repeat(header.length));

    let cumulativeGold = BALANCE.baseStartingGold;
    let xp = 0;
    let level = 1;
    let need = RunState.xpRequiredForLevel(1);

    for (let w = 1; w <= maxWave; w++) {
        const s = averageWave(w, SAMPLES);
        const chapterGold = isBossWave(w) ? BALANCE.chapterGoldBase + BALANCE.chapterGoldPerChapter * (w / BALANCE.chapterWaves) : 0;
        cumulativeGold += s.gold + chapterGold;
        xp += s.xp;
        while (xp >= need) {
            xp -= need;
            level += 1;
            need = RunState.xpRequiredForLevel(level);
        }
        const needDps = s.totalHp / Math.max(1, s.spawnSeconds);
        const cols = BUILDS.map((b, i) => {
            const ratio = effectiveDps(b, s.singleSideShare) / needDps;
            const mark = ratio >= 1.2 ? ' ' : ratio >= 0.8 ? '~' : '!';
            const afford = cumulativeGold >= costs[i] ? '$' : ' ';
            return `${afford}${ratio.toFixed(2)}${mark}`.padStart(10);
        });
        console.log(
            `${pad(w, 4)}${isBossWave(w) ? 'B' : ' '} ${pad(s.enemies.toFixed(0), 4)} ${pad(s.totalHp.toFixed(0), 9)} ${pad(
                s.spawnSeconds.toFixed(1),
                8
            )} ${pad(needDps.toFixed(0), 6)} ${pad((s.gold + chapterGold).toFixed(0), 5)} ${pad(cumulativeGold.toFixed(0), 8)} ${pad(level, 4)}   ${cols.join(' ')}`
        );
    }
    console.log('\nB = Boss wave. ~ tight, ! falls behind. Gold assumes every drop is collected and nothing is spent on repairs.');
}
