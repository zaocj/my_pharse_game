import { describe, expect, it } from 'vitest';
import { affixCount, affixPool, ELITE_AFFIX_DEFS, ELITE_AFFIX_ORDER, rollEliteAffixes } from '../../config/eliteAffixes';
import { buildWaveQueue } from '../WaveRules';
import { BALANCE } from '../../config/constants';
import { en } from '../../i18n/en';
import { zh } from '../../i18n/zh';

function mulberry32(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

describe('elite affixes', () => {
    it('has no affixes before wave 6 and unlocks the pool step by step', () => {
        for (let w = 1; w < 6; w++) {
            expect(affixCount(w, () => 0)).toBe(0);
            expect(rollEliteAffixes(w, Math.random)).toEqual([]);
        }
        expect(affixPool(6)).toEqual(['swift', 'frenzy']);
        expect(affixPool(10)).toContain('splitting');
        expect(affixPool(11)).not.toContain('shieldAura');
        expect(affixPool(12)).toEqual(ELITE_AFFIX_ORDER);
    });

    it('rolls one affix mid-game, sometimes two late, always two in endless', () => {
        expect(affixCount(8, () => 0)).toBe(1);
        expect(affixCount(13, () => 0.1)).toBe(2);
        expect(affixCount(13, () => 0.9)).toBe(1);
        expect(affixCount(BALANCE.victoryWave + 1, () => 0.9)).toBe(2);
    });

    it('never repeats an affix and only uses unlocked ones', () => {
        const rng = mulberry32(7);
        for (let i = 0; i < 300; i++) {
            const w = 6 + (i % 20);
            const got = rollEliteAffixes(w, rng);
            expect(new Set(got).size).toBe(got.length);
            for (const a of got) expect(ELITE_AFFIX_DEFS[a].unlockWave).toBeLessThanOrEqual(w);
        }
    });

    it('wave queues give affixes to elites only', () => {
        const q = buildWaveQueue(16, 'pincer', 0.5, null, mulberry32(3));
        const elites = q.filter((e) => e.isElite);
        expect(elites.length).toBeGreaterThan(0);
        for (const e of elites) expect(e.affixes?.length).toBe(2);
        for (const e of q.filter((x) => !x.isElite)) expect(e.affixes ?? []).toEqual([]);
        const early = buildWaveQueue(4, 'right', 0, null, mulberry32(3));
        for (const e of early) expect(e.affixes ?? []).toEqual([]);
    });

    it('every affix has en and zh text', () => {
        for (const a of ELITE_AFFIX_ORDER) {
            const d = ELITE_AFFIX_DEFS[a];
            expect(en[d.nameKey]).toBeTruthy();
            expect(zh[d.tipKey]).toBeTruthy();
        }
    });
});
