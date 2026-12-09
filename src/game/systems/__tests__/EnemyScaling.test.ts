import { describe, expect, it } from 'vitest';
import { BALANCE } from '../../config/constants';
import { ENEMY_CONFIGS } from '../../config/gameData';
import { endlessDmgMult, endlessHpMult, expectedKillGold, goldDropChance, lateRewardMult, midHpMult, rollKillGold, scaledEnemyStats } from '../EnemyScaling';

describe('EnemyScaling', () => {
    it('scales regular HP +22% per wave and elites x2.3', () => {
        expect(scaledEnemyStats('infantry', 1, false).maxHp).toBe(ENEMY_CONFIGS.infantry.maxHp);
        expect(scaledEnemyStats('infantry', 7, false).maxHp).toBe(Math.round(ENEMY_CONFIGS.infantry.maxHp * 2.32));
        expect(scaledEnemyStats('infantry', 11, false).maxHp).toBe(Math.round(ENEMY_CONFIGS.infantry.maxHp * 3.2 * midHpMult(11)));
        expect(scaledEnemyStats('infantry', 1, true).maxHp).toBe(Math.round(ENEMY_CONFIGS.infantry.maxHp * 2.3));
    });

    it('uses the dedicated Boss HP formula', () => {
        expect(scaledEnemyStats('colossus', 5, false).maxHp).toBe(BALANCE.bossBaseHp);
        expect(scaledEnemyStats('colossus', 10, false).maxHp).toBe(Math.round((BALANCE.bossBaseHp + 5 * BALANCE.bossHpPerWave) * midHpMult(10)));
    });

    it('grows gold drops per wave, then tapers kill gold & XP late', () => {
        const g1 = scaledEnemyStats('siege', 1, false).goldReward;
        const g7 = scaledEnemyStats('siege', 7, false).goldReward;
        expect(g7).toBe(Math.round(g1 * (1 + 6 * BALANCE.goldRewardPerWave)));
        expect(lateRewardMult(BALANCE.lateRewardStartWave - 1)).toBe(1);
        expect(lateRewardMult(BALANCE.lateRewardStartWave)).toBeCloseTo(1 - BALANCE.lateRewardTaper);
        expect(lateRewardMult(40)).toBe(BALANCE.lateRewardFloor);
        const g11 = scaledEnemyStats('siege', 11, false).goldReward;
        expect(g11).toBe(Math.round(g1 * (1 + 10 * BALANCE.goldRewardPerWave) * lateRewardMult(11)));
    });

    it('gives Boss summons no gold and half XP', () => {
        const normal = scaledEnemyStats('infantry', 10, false);
        const summon = scaledEnemyStats('infantry', 10, false, true);
        expect(summon.goldReward).toBe(0);
        expect(Math.abs(summon.xpReward - normal.xpReward * 0.5)).toBeLessThanOrEqual(1);
        expect(summon.maxHp).toBe(normal.maxHp);
    });

    it('ramps HP from midHpGrowthStartWave and freezes the ramp at the victory wave', () => {
        const s = BALANCE.midHpGrowthStartWave;
        expect(midHpMult(s)).toBe(1);
        expect(midHpMult(s + 1)).toBeCloseTo(BALANCE.midHpGrowth);
        const l = BALANCE.lateHpGrowthStartWave;
        expect(midHpMult(l + 1) / midHpMult(l)).toBeCloseTo(BALANCE.midHpGrowth * BALANCE.lateHpGrowth);
        const late = BALANCE.lateHpGrowth ** (BALANCE.victoryWave - BALANCE.lateHpGrowthStartWave);
        const atVictory = BALANCE.midHpGrowth ** (BALANCE.victoryWave - s) * late;
        expect(midHpMult(BALANCE.victoryWave)).toBeCloseTo(atVictory);
        expect(midHpMult(BALANCE.victoryWave + 5)).toBeCloseTo(atVictory);
        // Elites ramp faster; Bosses follow the regular ramp
        expect(midHpMult(BALANCE.victoryWave, true)).toBeCloseTo(BALANCE.midHpGrowthElite ** (BALANCE.victoryWave - s) * late);
        const regular = scaledEnemyStats('infantry', 12, false).maxHp;
        expect(scaledEnemyStats('infantry', 12, true).maxHp).toBe(
            Math.round(ENEMY_CONFIGS.infantry.maxHp * (1 + 11 * 0.22) * 2.3 * midHpMult(12, true))
        );
        expect(regular).toBe(Math.round(ENEMY_CONFIGS.infantry.maxHp * (1 + 11 * 0.22) * midHpMult(12)));
    });

    it('compounds HP only after the victory wave (endless mode)', () => {
        const v = BALANCE.victoryWave;
        expect(endlessHpMult(v)).toBe(1);
        expect(endlessHpMult(v + 2)).toBeCloseTo(BALANCE.endlessHpGrowth ** 2);
        const linear = ENEMY_CONFIGS.infantry.maxHp * (1 + (v + 1) * 0.22);
        expect(scaledEnemyStats('infantry', v + 2, false).maxHp).toBe(Math.round(linear * BALANCE.endlessHpGrowth ** 2 * midHpMult(v)));
        const bossLinear = BALANCE.bossBaseHp + (v + 5 - 5) * BALANCE.bossHpPerWave;
        expect(scaledEnemyStats('colossus', v + 5, false).maxHp).toBe(Math.round(bossLinear * BALANCE.endlessHpGrowth ** 5 * midHpMult(v)));
    });

    it('compounds damage only after the victory wave (endless mode)', () => {
        const v = BALANCE.victoryWave;
        expect(endlessDmgMult(v)).toBe(1);
        expect(endlessDmgMult(v + 4)).toBeCloseTo(BALANCE.endlessDmgGrowth ** 4);
        const linear = ENEMY_CONFIGS.infantry.damage * (1 + (v + 3) * 0.1);
        expect(scaledEnemyStats('infantry', v + 4, false).damage).toBe(Math.round(linear * BALANCE.endlessDmgGrowth ** 4));
    });

    it('regular kills drop gold only by chance, elites & Bosses always; Lucky Charm raises chance and amount', () => {
        expect(goldDropChance(0)).toBeCloseTo(BALANCE.goldDropChance);
        expect(goldDropChance(2)).toBeCloseTo(BALANCE.goldDropChance + 2 * BALANCE.luckDropChancePerStack);
        // rng just under / at the chance
        expect(rollKillGold(10, false, false, 0, () => BALANCE.goldDropChance - 0.001)).toBe(10);
        expect(rollKillGold(10, false, false, 0, () => BALANCE.goldDropChance)).toBe(0);
        expect(rollKillGold(10, true, false, 0, () => 0.99)).toBe(10);
        expect(rollKillGold(100, false, true, 0, () => 0.99)).toBe(100);
        expect(rollKillGold(10, true, false, 1, () => 0.99)).toBe(Math.round(10 * (1 + BALANCE.luckGoldMultPerStack)));
        expect(expectedKillGold(10, false, false)).toBeCloseTo(10 * BALANCE.goldDropChance);
        // Elites carry a big fixed multiple; regular XP is cut so doubled waves don't double level-ups
        const reg = scaledEnemyStats('infantry', 5, false);
        const eli = scaledEnemyStats('infantry', 5, true);
        expect(Math.abs(eli.goldReward - reg.goldReward * BALANCE.eliteGoldMult)).toBeLessThanOrEqual(BALANCE.eliteGoldMult);
        expect(reg.xpReward).toBe(Math.round(ENEMY_CONFIGS.infantry.xpReward * BALANCE.regularXpMult));
    });
});
