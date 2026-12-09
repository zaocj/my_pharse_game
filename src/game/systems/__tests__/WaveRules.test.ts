import { describe, expect, it } from 'vitest';
import { BALANCE } from '../../config/constants';
import {
    bossTypeForWave,
    buildWaveQueue,
    decidePattern,
    eliteCount,
    PatternHistory,
    regularCount,
    rollRegularType,
    Rng, countMultForWave } from '../WaveRules';

function mulberry32(seed: number): Rng {
    return () => {
        seed |= 0;
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** Plays out the pattern sequence for waves 1..n the way WaveManager does */
function patterns(n: number, seed: number) {
    const rng = mulberry32(seed);
    let history: PatternHistory = { lastSingleSide: null, consecutiveSingleCount: 0 };
    const out = [];
    for (let w = 1; w <= n; w++) {
        const d = decidePattern(w, history, rng);
        history = d.history;
        out.push({ wave: w, ...d });
    }
    return out;
}

describe('WaveRules: direction schedule', () => {
    it('sends waves 1-3 from the right only and wave 4 from the left', () => {
        const p = patterns(4, 1);
        expect(p.slice(0, 3).map((x) => x.pattern)).toEqual(['right', 'right', 'right']);
        expect(p[3].pattern).toBe('left');
    });

    it('makes every 5th wave a two-sided Boss pincer (W5 Boss right, W10 Boss left)', () => {
        const p = patterns(30, 2);
        for (const x of p) {
            if (x.wave % 5 === 0) {
                expect(x.pattern).toBe('pincer');
                expect(x.bossSide).not.toBeNull();
            } else {
                expect(x.bossSide).toBeNull();
            }
        }
        expect(p[4].bossSide).toBe('right');
        expect(p[9].bossSide).toBe('left');
    });

    it('never hits the same single side alone more than twice in a row (wave 6+)', () => {
        for (let seed = 1; seed <= 50; seed++) {
            const p = patterns(60, seed).filter((x) => x.wave >= 5);
            let run = 0;
            let last: string | null = null;
            for (const x of p) {
                if (x.pattern === 'left' || x.pattern === 'right') {
                    run = x.pattern === last ? run + 1 : 1;
                    last = x.pattern;
                    expect(run).toBeLessThanOrEqual(2);
                } else {
                    run = 0;
                    last = null;
                }
            }
        }
    });
});

describe('WaveRules: composition', () => {
    it('spawns only right-side units on a right wave and exactly one Boss on Boss waves', () => {
        const rng = mulberry32(3);
        const q2 = buildWaveQueue(2, 'right', 0, null, rng);
        expect(q2.every((e) => e.side === 'right')).toBe(true);
        expect(q2.some((e) => e.type === 'colossus')).toBe(false);

        const q10 = buildWaveQueue(10, 'pincer', 0.5, 'left', rng);
        const bosses = q10.filter((e) => e.type === 'mothership');
        expect(bosses).toHaveLength(1);
        expect(bosses[0].side).toBe('left');
        expect(q10.some((e) => e.side === 'left') && q10.some((e) => e.side === 'right')).toBe(true);
    });

    it('ramps the head count over the first waves, then uses the full multiplier', () => {
        expect(countMultForWave(1)).toBe(1.4);
        expect(countMultForWave(3)).toBe(1.4);
        expect(countMultForWave(4)).toBe(1.7);
        expect(countMultForWave(5)).toBe(1.7);
        expect(countMultForWave(6)).toBe(BALANCE.enemyCountMult);
        expect(regularCount(1)).toBe(Math.round(9 * 1.4));
        expect(regularCount(4)).toBe(Math.round(18 * 1.7));
        expect(regularCount(6)).toBe(24 * BALANCE.enemyCountMult);
    });

    it('trims regular units by 30% on Boss waves and caps elites at 6 until victory, then raises the cap every endless wave', () => {
        const k = BALANCE.enemyCountMult;
        expect(regularCount(9)).toBe(33 * k);
        expect(regularCount(10)).toBe(Math.round(36 * k * 0.7));
        expect(regularCount(15)).toBe(Math.round(51 * k * 0.7));
        // Endless: head count compounds per extra wave
        expect(regularCount(18)).toBe(Math.round(60 * k * BALANCE.endlessCountGrowth ** 3));
        expect(eliteCount(1)).toBe(0);
        expect(eliteCount(6)).toBe(3);
        expect(eliteCount(12)).toBe(6);
        expect(eliteCount(15)).toBe(6);
        expect(eliteCount(16)).toBe(7);
        expect(eliteCount(17)).toBe(8);
        expect(eliteCount(20)).toBe(11);
        expect(eliteCount(60)).toBe(BALANCE.eliteCapEndless);
    });

    it('introduces Shieldbearers only from wave 6 and Kites only from wave 7', () => {
        for (let seed = 1; seed <= 30; seed++) {
            const rng = mulberry32(seed);
            for (let w = 1; w <= 6; w++) {
                const q = buildWaveQueue(w, 'right', 0, null, rng);
                expect(q.some((e) => e.type === 'kite')).toBe(false);
                if (w < 6) expect(q.some((e) => e.type === 'shield')).toBe(false);
            }
        }
        const rng = mulberry32(5);
        const types = new Set<string>();
        for (let i = 0; i < 2000; i++) types.add(rollRegularType(6, rng));
        expect(types.has('shield')).toBe(true);
    });

    it('elites in the shield pool appear from wave 8, drawn at random', () => {
        let shieldElitesAt8 = 0;
        for (let seed = 1; seed <= 40; seed++) {
            const q7 = buildWaveQueue(7, 'right', 0, null, mulberry32(seed));
            expect(q7.some((e) => e.isElite && e.type === 'shield')).toBe(false);
            const q8 = buildWaveQueue(8, 'right', 0, null, mulberry32(seed));
            if (q8.some((e) => e.isElite && e.type === 'shield')) shieldElitesAt8 += 1;
        }
        expect(shieldElitesAt8).toBeGreaterThan(0);
    });

    it('rotates Bosses: Colossus, Mothership, Siege Tower, then repeats', () => {
        expect(bossTypeForWave(5)).toBe('colossus');
        expect(bossTypeForWave(10)).toBe('mothership');
        expect(bossTypeForWave(15)).toBe('siegeTower');
        expect(bossTypeForWave(20)).toBe('colossus');
        const q15 = buildWaveQueue(15, 'pincer', 0.5, 'right', mulberry32(4));
        expect(q15.filter((e) => e.type === 'siegeTower')).toHaveLength(1);
    });

    it('introduces Sappers and War Drummers only from wave 9', () => {
        const rng = mulberry32(11);
        const early = new Set<string>();
        const late = new Set<string>();
        for (let i = 0; i < 3000; i++) {
            early.add(rollRegularType(8, rng));
            late.add(rollRegularType(9, rng));
        }
        expect(early.has('sapper') || early.has('drummer')).toBe(false);
        expect(late.has('sapper') && late.has('drummer')).toBe(true);
    });

    it('adds Beacon Level extra elites on top of the cap', () => {
        expect(eliteCount(1, 1)).toBe(0);
        expect(eliteCount(10, 1)).toBe(6);
        const base = buildWaveQueue(10, 'right', 0, null, mulberry32(2)).filter((e) => e.isElite).length;
        const hot = buildWaveQueue(10, 'right', 0, null, mulberry32(2), 1).filter((e) => e.isElite).length;
        expect(hot).toBe(base + 1);
    });
});
