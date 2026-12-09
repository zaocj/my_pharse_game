import { describe, expect, it } from 'vitest';
import { BALANCE } from '../../config/constants';
import { ENEMY_CONFIGS } from '../../config/gameData';
import { scaledEnemyStats, midHpMult } from '../EnemyScaling';
import { clampHeat, heatModifiers, MAX_HEAT } from '../HeatLevels';

describe('Beacon Levels', () => {
    it('stacks rules cumulatively and clamps the level', () => {
        expect(heatModifiers(0)).toMatchObject({ enemyHpMult: 1, intermissionDelta: 0, extraElites: 0, enemyDmgMult: 1, bankMult: 1 });
        expect(heatModifiers(3)).toMatchObject({ enemyHpMult: 1.15, intermissionDelta: -4, extraElites: 1, enemyDmgMult: 1 });
        expect(heatModifiers(MAX_HEAT)).toMatchObject({ enemyDmgMult: 1.2, bossHpMult: 1.3, bossExtraSummonRounds: 2 });
        expect(clampHeat(99)).toBe(MAX_HEAT);
        expect(clampHeat(-2)).toBe(0);
        expect(heatModifiers(2).bankMult).toBeCloseTo(1.3);
    });

    it('scales enemy HP and damage, and Boss HP on top at level 5', () => {
        const base = scaledEnemyStats('infantry', 5, false);
        const hot = scaledEnemyStats('infantry', 5, false, false, 4);
        expect(hot.maxHp).toBe(Math.round(ENEMY_CONFIGS.infantry.maxHp * (1 + 4 * 0.22) * 1.15));
        expect(hot.damage).toBe(Math.round(base.damage * 1.2));
        const boss5 = scaledEnemyStats('colossus', 5, false, false, 5);
        expect(boss5.maxHp).toBe(Math.round(BALANCE.bossBaseHp * 1.3 * 1.15));
    });

    it('gives each Boss type its own HP share', () => {
        const curve = (BALANCE.bossBaseHp + 5 * BALANCE.bossHpPerWave) * midHpMult(10);
        expect(scaledEnemyStats('mothership', 10, false).maxHp).toBe(Math.round(curve * 0.75));
        expect(scaledEnemyStats('siegeTower', 10, false).maxHp).toBe(Math.round(curve * 1.15));
    });
});
