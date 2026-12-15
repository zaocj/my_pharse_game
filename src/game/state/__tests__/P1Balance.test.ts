import { describe, expect, it } from 'vitest';
import { BALANCE } from '../../config/constants';
import { CARD_RARITY_WEIGHTS, CardRarity, LEVEL_UP_CARDS, META_UPGRADES, metaUpgradeCost } from '../../config/gameData';
import { MetaSaveData, MetaSaveManager } from '../MetaSaveManager';
import { RunState } from '../RunState';

function makeMeta(): MetaSaveData {
    return {
        bestWave: 0,
        bankedGold: 0,
        muted: false,
        musicVolume: 0.7,
        sfxVolume: 0.8,
        reduceShake: false,
        tutorialDone: false,
        locale: 'en',
        seenEnemies: [],
        seenAffixes: [],
        victories: 0,
        heatUnlocked: 0,
        heatSelected: 0,
        heroesUnlocked: ['ranger'],
        heroSelected: 'ranger',
        heroBestWave: {},
        lastDailyClaimDay: '',
        dailyStreak: 0,
        talents: {
            startingGold: 0,
            heroMight: 0,
            wallArmor: 0,
            extraSlot: 0,
            heroVitality: 0,
            scholar: 0,
            turretMight: 0,
            extraReroll: 0,
        },
    };
}

/** Deterministic PRNG so the distribution test is stable */
function mulberry32(seed: number): () => number {
    return () => {
        seed |= 0;
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

describe('P1: linear XP curve', () => {
    it('needs baseXpToLevel XP for Lv.2 and xpPerLevel more per level after that', () => {
        const base = BALANCE.baseXpToLevel;
        const step = BALANCE.xpPerLevel;
        expect(RunState.xpRequiredForLevel(1)).toBe(base);
        expect(RunState.xpRequiredForLevel(2)).toBe(base + step);
        expect(RunState.xpRequiredForLevel(10)).toBe(base + step * 9);
    });

    it('grants several levels from one big XP gain instead of only one', () => {
        const base = BALANCE.baseXpToLevel;
        const rs = new RunState(makeMeta());
        const gained = rs.addXp(base + (base + BALANCE.xpPerLevel) + 5);
        expect(gained).toBe(2);
        expect(rs.level).toBe(3);
        expect(rs.xp).toBe(5);
        expect(rs.xpToNext).toBe(base + 2 * BALANCE.xpPerLevel);
    });

    it('applies the War College talent to XP gains', () => {
        const meta = makeMeta();
        meta.talents.scholar = 5;
        const rs = new RunState(meta);
        rs.addXp(30);
        expect(rs.xp).toBeCloseTo(39);
    });
});

describe('P1: rarity rolled per tier', () => {
    it('matches the tier weights regardless of how many cards a tier has', () => {
        const rs = new RunState(makeMeta());
        const rng = mulberry32(42);
        const counts: Record<CardRarity, number> = { common: 0, rare: 0, epic: 0, legendary: 0 };
        const N = 20000;
        for (let i = 0; i < N; i++) {
            counts[rs.drawLevelUpChoices(1, new Set(), new Set(), rng)[0].rarity] += 1;
        }
        for (const r of Object.keys(counts) as CardRarity[]) {
            expect(counts[r] / N).toBeCloseTo(CARD_RARITY_WEIGHTS[r] / 100, 1);
        }
    });

    it('falls back to other tiers when a tier is exhausted', () => {
        const rs = new RunState(makeMeta());
        for (const c of LEVEL_UP_CARDS) if (c.rarity === 'common') rs.banishedCardIds.add(c.id);
        const rng = mulberry32(7);
        for (let i = 0; i < 200; i++) {
            expect(rs.drawLevelUpChoices(1, new Set(), new Set(), rng)[0].rarity).not.toBe('common');
        }
    });

    it('boosts gold-drop card (lucky_charm) appearance rate within its tier', () => {
        const rs = new RunState(makeMeta());
        const rng = mulberry32(99);
        let luckyCount = 0;
        let otherRareCount = 0;
        for (let i = 0; i < 8000; i++) {
            const card = rs.drawLevelUpChoices(1, new Set(), new Set(), rng)[0];
            if (card.id === 'lucky_charm') luckyCount += 1;
            else if (card.id === 'shrapnel_shells') otherRareCount += 1;
        }
        expect(luckyCount).toBeGreaterThan(otherRareCount * 2);
    });
});

describe('P1: capped global upgrades', () => {
    it('prices Temper Hero 80 / 130 / 205 / 330 / 525 and caps at 5 tiers', () => {
        const rs = new RunState(makeMeta());
        const prices: number[] = [];
        for (let i = 0; i < BALANCE.globalUpgradeMaxTier; i++) {
            rs.citadelHeroTemperLevel = i;
            prices.push(rs.getCitadelHeroTemperCost());
        }
        expect(prices).toEqual([80, 130, 205, 330, 525]);
        rs.citadelHeroTemperLevel = 5;
        expect(rs.isHeroTemperMaxed()).toBe(true);
        rs.forgeTurretDamageLevel = 5;
        expect(rs.isForgeTowerDmgMaxed()).toBe(true);
    });
});

describe('P1: victory then endless never banks the same gold twice', () => {
    it('subtracts what was already banked at the victory screen', () => {
        const mgr = MetaSaveManager.getInstance();
        const before = mgr.getData().bankedGold;
        const atVictory = mgr.recordRunResult(15, 1000);
        expect(atVictory.bankedAdded).toBe(MetaSaveManager.runBankReward(15, 1000));
        const atGameOver = mgr.recordRunResult(18, 1400, atVictory.bankedAdded);
        expect(atGameOver.bankedAdded).toBe(MetaSaveManager.runBankReward(18, 1400) - atVictory.bankedAdded);
        expect(mgr.getData().bankedGold - before).toBe(MetaSaveManager.runBankReward(18, 1400));
    });
});

describe('Beacon Level unlocks', () => {
    it('unlocks the next level only by winning at the highest unlocked level', () => {
        const mgr = MetaSaveManager.getInstance();
        const start = mgr.getData().heatUnlocked;
        expect(mgr.recordVictory(0, start)).toBe(start + 1);
        expect(mgr.recordVictory(0, 0)).toBe(0);
        expect(mgr.getData().heatUnlocked).toBe(start + 1);
        mgr.setHeatSelected(99);
        expect(mgr.getData().heatSelected).toBe(start + 1);
    });

    it('multiplies banked gold by the Beacon Level bonus', () => {
        expect(MetaSaveManager.runBankReward(15, 1000, 1.3)).toBe(Math.floor(MetaSaveManager.runBankReward(15, 1000) * 1.3));
    });
});

describe('Permanent talents take several runs to max', () => {
    it('prices levels geometrically', () => {
        for (const def of META_UPGRADES) {
            for (let l = 1; l < def.maxLevel; l++) {
                expect(metaUpgradeCost(def, l)).toBeGreaterThanOrEqual(metaUpgradeCost(def, l - 1) * 1.8);
            }
        }
    });

    it('a heat-0 victory (about 7500 gold earned) buys well under a fifth of all talent levels', () => {
        const total = META_UPGRADES.reduce((s, d) => {
            for (let l = 0; l < d.maxLevel; l++) s += metaUpgradeCost(d, l);
            return s;
        }, 0);
        const oneWin = MetaSaveManager.runBankReward(BALANCE.victoryWave, 7500) + BALANCE.victoryBankBonus;
        expect(BALANCE.bankGoldRate).toBeGreaterThanOrEqual(0.15);
        expect(BALANCE.bankGoldRate).toBeLessThanOrEqual(0.2);
        expect(oneWin / total).toBeLessThan(0.15);
    });

    it('applies turretMight (+8%/lv tower damage) and extraReroll (+1/lv free rerolls)', () => {
        const meta = makeMeta();
        meta.talents.turretMight = 5;
        meta.talents.extraReroll = 3;
        const rs = new RunState(meta);
        expect(rs.turretDamageMult).toBeCloseTo(1.4);
        expect(rs.freeRerollsLeft).toBe(5);
    });
});
