/**
 * Balance model (`npm run sim`): an analytic, per-wave view of the numbers in constants.ts / gameData.ts.
 *
 * It does NOT simulate movement, pathing or targeting. It answers trend questions:
 * how fast enemy HP grows vs. income, what level the player is at, and whether a few reference
 * builds have enough damage output to kill a wave about as fast as it spawns.
 *
 * Two extra columns model a real run more closely:
 *  - "auto": a build that spends income as it comes in, following AUTO_PLAN (towers, upgrades,
 *    forge/temper, weapons, then overclocks), keeping a share of income for repairs.
 *  - "auto+c": the same build times an estimated card multiplier (cardGain ^ cards picked so far).
 *
 * Usage: npm run sim -- [maxWave] [--heat=N] [--card-gain=1.06] [--repair-share=0.15]
 */
import { BALANCE } from '../src/game/config/constants';
import { ENEMY_CONFIGS, EnemyType, TURRET_CONFIGS, TurretType } from '../src/game/config/gameData';
import { heatModifiers } from '../src/game/systems/HeatLevels';
import { RunState } from '../src/game/state/RunState';
import { expectedKillGold, scaledEnemyStats } from '../src/game/systems/EnemyScaling';
import {
    bossTypeForWave,
    buildWaveQueue,
    decidePattern,
    isBossWave,
    PatternHistory,
    Rng,
    SpawnEntry,
} from '../src/game/systems/WaveRules';

const SAMPLES = 400;

/**
 * Ceiling for the card multiplier: roughly every tower damage/fire-rate card at max stacks
 * (Tower Craft (1.15 x 1.18)^4 x Royal Arsenal 1.3^3 ~= 7.5). Past that, picks stop adding damage.
 */
const CARD_MULT_CAP = 7.5;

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

/** What each Boss summons (mirrors BossController's profiles) */
const BOSS_SUMMON: Partial<Record<EnemyType, EnemyType>> = { colossus: 'infantry', mothership: 'kite', siegeTower: 'sapper' };

function averageWave(wave: number, samples: number, heat: number): WaveStats {
    const mods = heatModifiers(heat);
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
        const queue: SpawnEntry[] = buildWaveQueue(
            wave,
            decision.pattern,
            decision.leftRatio,
            decision.bossSide,
            rng,
            mods.extraElites
        );
        if (decision.pattern === 'left' || decision.pattern === 'right') single += 1;
        for (const e of queue) {
            const st = scaledEnemyStats(e.type, wave, e.isElite, false, heat);
            enemies += 1;
            totalHp += st.maxHp;
            spawnSeconds += e.delay;
            gold += expectedKillGold(st.goldReward, e.isElite, Boolean(ENEMY_CONFIGS[e.type].isBoss));
            xp += st.xpReward;
        }
    }
    if (isBossWave(wave)) {
        // Boss summons: up to bossMaxSummonRounds rounds of 2 (3 from wave 10), no gold, half XP
        const perRound = wave >= 10 ? 3 : 2;
        const summonType = BOSS_SUMMON[bossTypeForWave(wave)] ?? 'infantry';
        const summon = scaledEnemyStats(summonType, wave, false, true, heat);
        const n = (BALANCE.bossMaxSummonRounds + mods.bossExtraSummonRounds) * perRound * samples;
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

/** Mirrors TurretSlot.overclockCostAt (that module pulls in Phaser) */
function overclockCost(level: number): number {
    return Math.round((BALANCE.overclockBaseCost * Math.pow(BALANCE.overclockCostGrowth, level)) / 5) * 5;
}

function towerDps(t: TowerSpec, towerDmgMult: number): number {
    if (t.level < 1) return 0;
    const st = TURRET_CONFIGS[t.type].levels[t.level - 1];
    const oc = t.overclock ?? 0;
    const dmg = st.damage * towerDmgMult * (1 + oc * BALANCE.overclockDamagePerLevel) * (SPLASH_TARGETS[t.type] ?? 1);
    return dmg / (st.fireInterval / (1 + oc * BALANCE.overclockRatePerLevel));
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
        for (let o = 0; o < (t.overclock ?? 0); o++) gold += overclockCost(o);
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
    const towerMult = 1 + b.forgeTiers * BALANCE.forgeTowerDmgPerTier;
    const towers = b.towers.reduce((s, t) => s + towerDps(t, towerMult), 0);
    const engaged = singleSideShare * 0.5 + (1 - singleSideShare) * 1;
    return heroDps(b) + towers * engaged;
}

// ---------- Auto-spend build ----------

/** One purchase on the auto build's shopping list. `apply` mutates the build; `cost` is read before it. */
interface PlanStep {
    label: string;
    cost: (b: Build, slotsBought: number) => number;
    apply: (b: Build) => void;
}

function towerStep(type: TurretType): PlanStep {
    return {
        label: `+${type}`,
        cost: (b, slotsBought) =>
            TURRET_CONFIGS[type].buildCost +
            (b.towers.length >= 2 ? BALANCE.slotUnlockBaseCost + slotsBought * 25 : 0),
        apply: (b) => {
            b.towers.push({ type, level: 1 });
        },
    };
}

function upgradeStep(index: number): PlanStep {
    return {
        label: `up#${index}`,
        cost: (b) => {
            const t = b.towers[index];
            return t && t.level < 3 ? TURRET_CONFIGS[t.type].levels[t.level - 1].upgradeCost : Infinity;
        },
        apply: (b) => {
            const t = b.towers[index];
            if (t && t.level < 3) t.level = (t.level + 1) as 1 | 2 | 3;
        },
    };
}

const forgeStep: PlanStep = {
    label: 'forge',
    cost: (b) => (b.forgeTiers < BALANCE.globalUpgradeMaxTier ? RunState.globalUpgradeCost(BALANCE.forgeTowerDmgBaseCost, b.forgeTiers) : Infinity),
    apply: (b) => {
        b.forgeTiers += 1;
    },
};

const temperStep: PlanStep = {
    label: 'temper',
    cost: (b) => (b.temperTiers < BALANCE.globalUpgradeMaxTier ? RunState.globalUpgradeCost(BALANCE.temperHeroBaseCost, b.temperTiers) : Infinity),
    apply: (b) => {
        b.temperTiers += 1;
    },
};

function weaponStep(weapon: 'triple' | 'crossbow', cost: number): PlanStep {
    return { label: weapon, cost: () => cost, apply: (b) => { b.weapon = weapon; } };
}

/** A sensible order a player might buy things in. After the list ends, gold goes to overclocks. */
const AUTO_PLAN: PlanStep[] = [
    towerStep('archer'), towerStep('archer'),
    upgradeStep(0), upgradeStep(1), towerStep('frost'), towerStep('mortar'), temperStep, forgeStep,
    upgradeStep(0), upgradeStep(1), weaponStep('triple', 105), towerStep('mortar'), towerStep('frost'),
    forgeStep, upgradeStep(2), upgradeStep(3), upgradeStep(4), upgradeStep(5), temperStep, forgeStep,
    towerStep('archer'), towerStep('mortar'), upgradeStep(2), upgradeStep(3), upgradeStep(4), upgradeStep(5),
    upgradeStep(6), upgradeStep(7), upgradeStep(6), upgradeStep(7), forgeStep, forgeStep,
    weaponStep('crossbow', 130), temperStep, temperStep, temperStep,
];

class AutoBuilder {
    public readonly build: Build = { name: 'auto', towers: [], forgeTiers: 0, temperTiers: 0, weapon: 'longbow' };
    private gold = BALANCE.baseStartingGold;
    private step = 0;
    private slotsBought = 0;
    private nextOverclock = 0;

    public addIncome(gold: number, repairShare: number): void {
        this.gold += gold * (1 - repairShare);
        this.spend();
    }

    private spend(): void {
        for (;;) {
            if (this.step < AUTO_PLAN.length) {
                const s = AUTO_PLAN[this.step];
                const cost = s.cost(this.build, this.slotsBought);
                if (!Number.isFinite(cost)) {
                    this.step += 1;
                    continue;
                }
                if (this.gold < cost) return;
                const hadTowers = this.build.towers.length;
                this.gold -= cost;
                s.apply(this.build);
                if (this.build.towers.length > hadTowers && hadTowers >= 2) this.slotsBought += 1;
                this.step += 1;
                continue;
            }
            // Shopping list done: overclock maxed towers round-robin
            const maxed = this.build.towers.filter((t) => t.level === 3 && (t.overclock ?? 0) < BALANCE.overclockMaxLevel);
            if (maxed.length === 0) return;
            const t = maxed[this.nextOverclock % maxed.length];
            const oc = t.overclock ?? 0;
            const cost = overclockCost(oc);
            if (this.gold < cost) return;
            this.gold -= cost;
            t.overclock = oc + 1;
            this.nextOverclock += 1;
        }
    }
}

function parseFlag(args: string[], name: string, fallback: number): number {
    const hit = args.find((a) => a.startsWith(`--${name}=`));
    const v = hit ? Number(hit.split('=')[1]) : NaN;
    return Number.isFinite(v) ? v : fallback;
}

// ---------- Report ----------

function pad(v: string | number, n: number): string {
    return String(v).padStart(n);
}

export function main(args: string[]): void {
    const positional = args.filter((a) => !a.startsWith('--'));
    const maxWave = Math.max(1, Number(positional[0]) || 20);
    const heat = parseFlag(args, 'heat', 0);
    const cardGain = parseFlag(args, 'card-gain', 1.06);
    const repairShare = parseFlag(args, 'repair-share', 0.15);
    const costs = BUILDS.map(buildCost);
    const auto = new AutoBuilder();

    console.log('\nMidnight Desk Wars balance model (analytic; no movement or talents)');
    console.log(
        `Averages over ${SAMPLES} random wave rolls. Victory wave: ${BALANCE.victoryWave}. Beacon Level: ${heat}. ` +
            `Card gain: x${cardGain}/card. Repair share: ${Math.round(repairShare * 100)}%.`
    );
    console.log('Builds (gold to reach):');
    BUILDS.forEach((b, i) => console.log(`  ${b.name.padEnd(8)} ${pad(costs[i], 5)}g  ${b.towers.length} towers, forge T${b.forgeTiers}, temper T${b.temperTiers}, ${b.weapon}`));
    console.log('\n"need" = DPS to kill the wave as fast as it spawns. Build columns = their DPS / need');
    console.log('(>= 1.2 comfortable, 0.8-1.2 tight, < 0.8 falls behind). "$" = affordable by income so far.\n');

    const header =
        'wave  foes   totalHP  spawn_s   need  gold  sumGold  lvl   ' +
        BUILDS.map((b) => b.name.padStart(10)).join(' ') +
        '  cards×      auto    auto+c';
    console.log(header);
    console.log('-'.repeat(header.length));

    let cumulativeGold = BALANCE.baseStartingGold;
    let xp = 0;
    let level = 1;
    let need = RunState.xpRequiredForLevel(1);

    for (let w = 1; w <= maxWave; w++) {
        const s = averageWave(w, SAMPLES, heat);
        const wave1Bonus = w === 1 ? BALANCE.wave1ClearBonus : 0;
        const chapterGold = isBossWave(w) ? BALANCE.chapterGoldBase + BALANCE.chapterGoldPerChapter * (w / BALANCE.chapterWaves) : 0;
        const extraGold = wave1Bonus + chapterGold;
        cumulativeGold += s.gold + extraGold;
        xp += s.xp;
        while (xp >= need) {
            xp -= need;
            level += 1;
            need = RunState.xpRequiredForLevel(level);
        }
        const needDps = s.totalHp / Math.max(1, s.spawnSeconds);
        // The auto build fights wave w with what it owned before the wave, then banks this wave's income
        const cardsPicked = level - 1 + Math.floor((w - 1) / 5);
        const cardMult = Math.min(CARD_MULT_CAP, Math.pow(cardGain, cardsPicked));
        const autoRatio = effectiveDps(auto.build, s.singleSideShare) / needDps;
        const autoMark = (r: number) => (r >= 1.2 ? ' ' : r >= 0.8 ? '~' : '!');
        const autoCols = `${pad(cardMult.toFixed(2), 7)} ${`${autoRatio.toFixed(2)}${autoMark(autoRatio)}`.padStart(9)} ${`${(autoRatio * cardMult).toFixed(2)}${autoMark(autoRatio * cardMult)}`.padStart(9)}`;
        auto.addIncome(s.gold + extraGold, repairShare);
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
            )} ${pad(needDps.toFixed(0), 6)} ${pad((s.gold + extraGold).toFixed(0), 5)} ${pad(cumulativeGold.toFixed(0), 8)} ${pad(level, 4)}   ${cols.join(' ')} ${autoCols}`
        );
    }
    console.log('\nB = Boss wave. ~ tight, ! falls behind. Reference builds assume no repairs; "auto" keeps the repair share aside.');
    console.log(
        `cards× = estimated card multiplier (card gain ^ cards picked before the wave: level-ups + Boss rewards), capped at x${CARD_MULT_CAP}.`
    );
    const b = auto.build;
    console.log(
        `Auto build at the end: ${b.towers.map((t) => `${t.type}${t.level}${t.overclock ? `+${t.overclock}` : ''}`).join(' ')}, ` +
            `forge T${b.forgeTiers}, temper T${b.temperTiers}, ${b.weapon}`
    );
}
