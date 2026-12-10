import { describe, expect, it } from 'vitest';
import { applyTowerBranch, ENEMY_CONFIGS, TOWER_BRANCHES, TURRET_CONFIGS, TurretType } from '../../config/gameData';
import { en } from '../../i18n/en';
import { zh } from '../../i18n/zh';
import { buildWaveQueue, infiltratorCount } from '../WaveRules';

const rng = () => 0.42;

describe('Infiltrators', () => {
    it('come only on the wave before each Boss, growing per chapter', () => {
        expect(infiltratorCount(3)).toBe(0);
        expect(infiltratorCount(4)).toBe(2);
        expect(infiltratorCount(5)).toBe(0);
        expect(infiltratorCount(9)).toBe(3);
        expect(infiltratorCount(14)).toBe(4);
        expect(infiltratorCount(19)).toBe(5);
    });

    it('arrive as one squad on one side', () => {
        const q = buildWaveQueue(9, 'split', 0.5, null, rng);
        const squad = q.filter((e) => e.type === 'infiltrator');
        expect(squad).toHaveLength(3);
        expect(new Set(squad.map((e) => e.side)).size).toBe(1);
        expect(buildWaveQueue(8, 'split', 0.5, null, rng).some((e) => e.type === 'infiltrator')).toBe(false);
        expect(ENEMY_CONFIGS.infiltrator.stealth).toBe(true);
    });
});

describe('Lv.3 tower branches', () => {
    const types: TurretType[] = ['archer', 'frost', 'mortar'];

    it('every tower has two named paths in both languages', () => {
        for (const type of types) {
            for (const b of ['a', 'b'] as const) {
                const def = TOWER_BRANCHES[type][b];
                expect(en[def.nameKey]).toBeTruthy();
                expect(zh[def.descKey]).toBeTruthy();
            }
        }
    });

    it('keeps each path within a sane power band of the base Lv.3 tower', () => {
        for (const type of types) {
            const base = TURRET_CONFIGS[type].levels[2];
            const baseDps = base.damage / base.fireInterval;
            for (const b of ['a', 'b'] as const) {
                const s = applyTowerBranch(base, TOWER_BRANCHES[type][b]);
                const ratio = (s.damage * (s.volley ?? 1)) / s.fireInterval / baseDps;
                expect(ratio).toBeGreaterThan(0.95);
                expect(ratio).toBeLessThan(2.4);
            }
        }
        const pierce = applyTowerBranch(TURRET_CONFIGS.archer.levels[2], TOWER_BRANCHES.archer.a);
        expect(pierce.pierce).toBe(2);
        const freeze = applyTowerBranch(TURRET_CONFIGS.frost.levels[2], TOWER_BRANCHES.frost.a);
        expect(freeze.slowFactor).toBeLessThan(TURRET_CONFIGS.frost.levels[2].slowFactor!);
    });
});
