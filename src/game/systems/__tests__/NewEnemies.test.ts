import { describe, expect, it } from 'vitest';
import { DISCOVERY_ENEMY_TIPS, ENEMY_CONFIGS } from '../../config/gameData';
import { buildWaveQueue, craneFlockSize, regularTypeWeights, rollRegularType } from '../WaveRules';

function seq(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

describe('Powder Keg, Talisman Mender, Paper Crane', () => {
    it('join the regular mix at waves 7 and 8, weights still sum to 1', () => {
        for (let w = 1; w <= 20; w++) {
            const weights = regularTypeWeights(w);
            const sum = weights.reduce((s, [, p]) => s + p, 0);
            expect(sum).toBeCloseTo(1, 6);
            const types = weights.map(([t]) => t);
            expect(types.includes('bomber')).toBe(w >= 7);
            expect(types.includes('mender')).toBe(w >= 8);
        }
        const rng = seq(3);
        const seen = new Set<string>();
        for (let i = 0; i < 3000; i++) seen.add(rollRegularType(12, rng));
        expect(seen.has('bomber') && seen.has('mender')).toBe(true);
    });

    it('cranes only fly in from wave 11, as a flock', () => {
        let cranesBefore = 0;
        let cranesLate = 0;
        for (let seed = 1; seed <= 60; seed++) {
            for (let w = 1; w <= 10; w++) {
                cranesBefore += buildWaveQueue(w, 'right', 0, null, seq(seed * 31 + w)).filter((e) => e.type === 'crane').length;
            }
            const q = buildWaveQueue(12, 'right', 0, null, seq(seed));
            const c = q.filter((e) => e.type === 'crane').length;
            if (c > 0) expect(c).toBe(craneFlockSize(12));
            cranesLate += c;
        }
        expect(cranesBefore).toBe(0);
        expect(cranesLate).toBeGreaterThan(0);
    });

    it('have their defining traits and a first-sight tip', () => {
        expect(ENEMY_CONFIGS.bomber.selfDestruct).toBe(true);
        expect(ENEMY_CONFIGS.mender.healRadius).toBeGreaterThan(0);
        expect(ENEMY_CONFIGS.crane.isFlying && ENEMY_CONFIGS.crane.huntsTowers).toBe(true);
        for (const t of ['bomber', 'mender', 'crane'] as const) expect(DISCOVERY_ENEMY_TIPS[t]).toBeTruthy();
    });
});
