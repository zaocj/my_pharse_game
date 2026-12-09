import { BALANCE, Side } from '../config/constants';
import { BOSS_ROTATION, EnemyType } from '../config/gameData';
import { EliteAffix, rollEliteAffixes } from '../config/eliteAffixes';

/**
 * Pure wave-composition rules (no Phaser objects, injectable RNG) so they can be unit-tested and reused
 * by the balance model in `scripts/`. `WaveManager` owns timing, spawning and HUD state on top of this.
 */

export type WavePattern = 'right' | 'left' | 'split' | 'pincer';
export type Rng = () => number;

export interface SpawnEntry {
    type: EnemyType;
    side: Side;
    isElite: boolean;
    delay: number;
    /** Elite traits rolled for this unit (elites only, from wave 6) */
    affixes?: EliteAffix[];
}

/** Memory of recent single-side waves, so the same side can't be hit alone more than twice in a row */
export interface PatternHistory {
    lastSingleSide: Side | null;
    consecutiveSingleCount: number;
}

export interface PatternDecision {
    pattern: WavePattern;
    leftRatio: number;
    bossSide: Side | null;
    history: PatternHistory;
}

export function isBossWave(wave: number): boolean {
    return wave % 5 === 0;
}

/** Which Boss leads a Boss wave: Colossus (5), Mothership (10), Siege Tower (15), then the cycle repeats. */
export function bossTypeForWave(wave: number): EnemyType {
    const idx = Math.max(0, Math.floor(wave / 5) - 1) % BOSS_ROTATION.length;
    return BOSS_ROTATION[idx];
}

/** Head-count multiplier for a wave: ramps up over the first waves (`earlyCountMults`), then `enemyCountMult`. */
export function countMultForWave(wave: number): number {
    return BALANCE.earlyCountMults[wave - 1] ?? BALANCE.enemyCountMult;
}

/**
 * Regular (non-elite, non-kite, non-boss) enemies in a wave; Boss waves trim 30% to keep pacing fair.
 * Endless waves (after the victory wave) also grow the head count by `endlessCountGrowth` per extra wave.
 */
export function regularCount(wave: number): number {
    const extra = Math.max(0, wave - BALANCE.victoryWave);
    const mult = countMultForWave(wave);
    const raw = Math.round((6 + wave * 3) * mult * Math.pow(BALANCE.endlessCountGrowth, extra));
    return isBossWave(wave) ? Math.max(Math.round(4 * mult), Math.round(raw * 0.7)) : raw;
}

/**
 * Elites per wave: wave/2 (rounded down), capped at `eliteCapBase` through the victory wave. In endless the
 * cap rises by `eliteCapEndlessPerWave` per extra wave (up to `eliteCapEndless`) and the count follows it.
 */
export function eliteCount(wave: number, extraElites = 0): number {
    if (wave < 2) return 0;
    const extra = Math.max(0, wave - BALANCE.victoryWave);
    if (extra === 0) return Math.min(BALANCE.eliteCapBase, Math.floor(wave / 2)) + extraElites;
    const cap = Math.min(BALANCE.eliteCapEndless, BALANCE.eliteCapBase + extra * BALANCE.eliteCapEndlessPerWave);
    return Math.min(cap, Math.floor(wave / 2) + extra) + extraElites;
}

/** Infiltrator squad on the wave before each Boss (4, 9, 14, ...): 2 at first, +1 per chapter. */
export function infiltratorCount(wave: number): number {
    if (wave < 4 || wave % 5 !== 4) return 0;
    return 2 + Math.floor(wave / 5);
}

/** Probability that a wave contains a Paper Kite flock, and its size */
export function kiteFlockChance(wave: number): number {
    return wave >= 7 ? 0.4 : 0;
}

export function kiteFlockSize(wave: number): number {
    return 3 + Math.floor(wave / 6);
}

/** From wave 11, half of the air flocks are Paper Cranes (tower hunters) instead of Kites, in smaller groups. */
export function craneFlockChance(wave: number): number {
    return wave >= 11 ? 0.5 : 0;
}

export function craneFlockSize(wave: number): number {
    return 2 + Math.floor(wave / 8);
}

export function baseSpawnInterval(wave: number): number {
    // Gaps shrink with the head-count multiplier so a bigger wave arrives in the same time (denser)
    return (Math.max(0.38, 1.05 - wave * 0.055) * BALANCE.twoSidedSpawnDelayMult) / countMultForWave(wave);
}

export function elitePool(wave: number): EnemyType[] {
    if (wave >= 11) return ['infantry', 'siege', 'spear', 'shield', 'sapper', 'drummer'];
    if (wave >= 8) return ['infantry', 'siege', 'spear', 'shield'];
    if (wave >= 3) return ['infantry', 'siege', 'spear'];
    return ['infantry', 'scout'];
}

/** Regular-unit mix per wave as [type, probability] pairs (probabilities sum to 1). */
export function regularTypeWeights(wave: number): [EnemyType, number][] {
    if (wave === 1) return [['infantry', 0.72], ['scout', 0.28]];
    if (wave === 2) return [['infantry', 0.45], ['scout', 0.31], ['spear', 0.24]];
    if (wave < 6) return [['infantry', 0.36], ['scout', 0.26], ['spear', 0.2], ['siege', 0.18]];
    const raw: [EnemyType, number][] =
        wave >= 9
            ? // Wave 9+: Sappers (tower breakers) and War Drummers (speed aura) join the mix
              [
                  ['infantry', 0.25],
                  ['scout', 0.17],
                  ['spear', 0.15],
                  ['siege', 0.12],
                  ['shield', 0.13],
                  ['sapper', 0.1],
                  ['drummer', 0.08],
              ]
            : [
                  ['infantry', 0.28],
                  ['scout', 0.2],
                  ['spear', 0.17],
                  ['siege', 0.13],
                  ['shield', 0.14],
              ];
    // Wave 7+: Powder Kegs (wall breakers); wave 8+: Talisman Menders (healers)
    if (wave >= 7) raw.push(['bomber', 0.08]);
    if (wave >= 8) raw.push(['mender', 0.07]);
    const total = raw.reduce((s, [, p]) => s + p, 0);
    return raw.map(([type, p]) => [type, p / total]);
}

export function rollRegularType(wave: number, rng: Rng): EnemyType {
    const weights = regularTypeWeights(wave);
    let roll = rng();
    for (const [type, p] of weights) {
        roll -= p;
        if (roll < 0) return type;
    }
    return weights[weights.length - 1][0];
}

export function shuffleInPlace<T>(arr: T[], rng: Rng): T[] {
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}

/**
 * W1-3: right only (tutorial cadence). W4: first left assault. Every 5th wave: two-sided pincer + Boss
 * (W5 right, W10 left, later random). Other waves: random right / left / 60-40 split, never the same
 * single side more than twice in a row.
 */
export function decidePattern(wave: number, history: PatternHistory, rng: Rng): PatternDecision {
    if (wave <= 3) {
        return { pattern: 'right', leftRatio: 0, bossSide: null, history: { lastSingleSide: 'right', consecutiveSingleCount: wave } };
    }
    if (wave === 4) {
        return { pattern: 'left', leftRatio: 1, bossSide: null, history: { lastSingleSide: 'left', consecutiveSingleCount: 1 } };
    }
    if (isBossWave(wave)) {
        const bossSide: Side = wave === 5 ? 'right' : wave === 10 ? 'left' : rng() < 0.5 ? 'left' : 'right';
        return { pattern: 'pincer', leftRatio: 0.5, bossSide, history: { lastSingleSide: null, consecutiveSingleCount: 0 } };
    }

    const candidates = (['right', 'left', 'split'] as const).filter((p) => {
        if (p === 'split') return true;
        return !(history.lastSingleSide === p && history.consecutiveSingleCount >= 2);
    });
    const picked = candidates[Math.floor(rng() * candidates.length)];
    if (picked === 'split') {
        return {
            pattern: 'split',
            leftRatio: rng() < 0.5 ? 0.6 : 0.4,
            bossSide: null,
            history: { lastSingleSide: null, consecutiveSingleCount: 0 },
        };
    }
    const consecutive = history.lastSingleSide === picked ? history.consecutiveSingleCount + 1 : 1;
    return {
        pattern: picked,
        leftRatio: picked === 'left' ? 1 : 0,
        bossSide: null,
        history: { lastSingleSide: picked, consecutiveSingleCount: consecutive },
    };
}

export function buildWaveQueue(
    wave: number,
    pattern: WavePattern,
    leftRatio: number,
    bossSide: Side | null,
    rng: Rng,
    extraElites = 0
): SpawnEntry[] {
    const list: SpawnEntry[] = [];
    const baseCount = regularCount(wave);
    const baseInterval = baseSpawnInterval(wave);

    // Assign regular unit sides according to pattern & ratio
    const targetLeftBase =
        pattern === 'right' ? 0 : pattern === 'left' ? baseCount : Math.round(baseCount * leftRatio);
    const sides: Side[] = [];
    for (let i = 0; i < baseCount; i++) {
        sides.push(i < targetLeftBase ? 'left' : 'right');
    }
    if (pattern === 'split' || pattern === 'pincer') {
        shuffleInPlace(sides, rng);
    }

    for (let i = 0; i < baseCount; i++) {
        list.push({
            type: rollRegularType(wave, rng),
            side: sides[i],
            isElite: false,
            delay: baseInterval * (0.75 + rng() * 0.5),
        });
    }

    // Inject elite units near the latter half
    const pool = elitePool(wave);
    const elites = eliteCount(wave, extraElites);
    for (let e = 0; e < elites; e++) {
        const picked = pool[Math.floor(rng() * pool.length)];
        let side: Side;
        if (pattern === 'left') side = 'left';
        else if (pattern === 'right') side = 'right';
        else if (pattern === 'pincer') side = e % 2 === 0 ? 'left' : 'right';
        else side = e % 2 === 0 ? (leftRatio >= 0.5 ? 'left' : 'right') : leftRatio >= 0.5 ? 'right' : 'left';

        const idx = Math.max(1, list.length - 1 - e * 2);
        const affixes = rollEliteAffixes(wave, rng);
        list.splice(idx, 0, { type: picked, side, isElite: true, delay: baseInterval * 1.1, affixes });
    }

    // Paper Kite flock
    if (rng() < kiteFlockChance(wave)) {
        const cranes = craneFlockChance(wave) > 0 && rng() < craneFlockChance(wave);
        const flockType: EnemyType = cranes ? 'crane' : 'kite';
        const flockSize = cranes ? craneFlockSize(wave) : kiteFlockSize(wave);
        const flockSide: Side =
            pattern === 'left' ? 'left' : pattern === 'right' ? 'right' : leftRatio >= 0.5 ? 'left' : 'right';
        const insertAt = Math.floor(list.length * 0.55);
        const kiteEntries: SpawnEntry[] = [];
        for (let k = 0; k < flockSize; k++) {
            const side = pattern === 'pincer' ? (k % 2 === 0 ? 'left' : 'right') : flockSide;
            kiteEntries.push({ type: flockType, side, isElite: false, delay: k === 0 ? baseInterval * 0.8 : 0.25 });
        }
        list.splice(insertAt, 0, ...kiteEntries);
    }

    // Infiltrator squad (wave before a Boss): one side, close together, around 60% of the queue
    const squad = infiltratorCount(wave);
    if (squad > 0) {
        const squadSide: Side =
            pattern === 'left' ? 'left' : pattern === 'right' ? 'right' : rng() < 0.5 ? 'left' : 'right';
        const at = Math.floor(list.length * 0.6);
        const entries: SpawnEntry[] = [];
        for (let k = 0; k < squad; k++) {
            entries.push({ type: 'infiltrator', side: squadSide, isElite: false, delay: k === 0 ? baseInterval : 0.45 });
        }
        list.splice(at, 0, ...entries);
    }

    // Boss wave: insert this wave's Boss at ~40% of the spawn queue
    if (bossSide) {
        const bossIdx = Math.max(1, Math.floor(list.length * 0.4));
        list.splice(bossIdx, 0, { type: bossTypeForWave(wave), side: bossSide, isElite: false, delay: baseInterval * 1.2 });
    }

    return list;
}
