import { describe, expect, it } from 'vitest';
import {
    buildDamageBreakdown,
    cloneDamageTotals,
    createEmptyDamageTotals,
    DAMAGE_SOURCE_META,
    DAMAGE_SOURCE_ORDER,
    formatDamage,
} from '../DamageStats';
import { RunState } from '../RunState';
import { MetaSaveData } from '../MetaSaveManager';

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

describe('DamageStats', () => {
    it('returns an empty breakdown with null MVP when no damage has been dealt', () => {
        const bd = buildDamageBreakdown(createEmptyDamageTotals());
        expect(bd.total).toBe(0);
        expect(bd.mvp).toBeNull();
        expect(bd.entries).toEqual([]);
    });

    it('sorts non-zero sources descending, picks MVP, and keeps integer percents summing to 100', () => {
        const totals = createEmptyDamageTotals();
        totals.hero = 333;
        totals.archer = 333;
        totals.mortar = 334;
        const bd = buildDamageBreakdown(totals);

        expect(bd.total).toBe(1000);
        expect(bd.entries.map((e) => e.source)).toEqual(['mortar', 'hero', 'archer']);
        expect(bd.mvp?.source).toBe('mortar');
        expect(bd.entries[0].isMvp).toBe(true);
        expect(bd.entries[1].isMvp).toBe(false);
        expect(bd.entries.reduce((s, e) => s + e.percent, 0)).toBe(100);
    });

    it('breaks ties deterministically using DAMAGE_SOURCE_ORDER', () => {
        const totals = createEmptyDamageTotals();
        totals.frost = 500;
        totals.hero = 500;
        const bd = buildDamageBreakdown(totals);
        expect(bd.mvp?.source).toBe('hero');
        expect(bd.entries.map((e) => e.source)).toEqual(['hero', 'frost']);
        expect(bd.entries.map((e) => e.percent)).toEqual([50, 50]);
    });

    it('clones totals independently and defines Morandi metadata for every source', () => {
        const orig = createEmptyDamageTotals();
        orig.sentry = 420;
        const copy = cloneDamageTotals(orig);
        copy.sentry = 999;
        expect(orig.sentry).toBe(420);
        for (const s of DAMAGE_SOURCE_ORDER) {
            expect(DAMAGE_SOURCE_META[s].color).toMatch(/^#[0-9A-Fa-f]{6}$/);
        }
    });

    it('formats damage numbers compactly', () => {
        expect(formatDamage(0)).toBe('0');
        expect(formatDamage(845)).toBe('845');
        expect(formatDamage(1000)).toBe('1k');
        expect(formatDamage(12450)).toBe('12.5k');
        expect(formatDamage(150400)).toBe('150k');
        expect(formatDamage(1_250_000)).toBe('1.25M');
    });

    it('accumulates damage on RunState and ignores non-positive amounts', () => {
        const rs = new RunState(makeMeta(), 'ranger');
        rs.recordDamage('hero', 120.4);
        rs.recordDamage('skill', 260);
        rs.recordDamage('mortar', -50);
        rs.recordDamage('frost', 0);
        expect(rs.damageBySource).toEqual({
            hero: 120,
            skill: 260,
            archer: 0,
            frost: 0,
            mortar: 0,
            sentry: 0,
        });
    });
});
