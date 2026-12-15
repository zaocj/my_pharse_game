import { describe, expect, it } from 'vitest';
import { BALANCE } from '../../config/constants';
import { evolutionsForHero, LEVEL_UP_CARDS } from '../../config/gameData';
import { MetaSaveData } from '../MetaSaveManager';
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

describe('RunState roguelite card pool, evolutions, reroll/banish & Lone Hero', () => {
    it('enforces maxStacks for unique and stackable cards', () => {
        const rs = new RunState(makeMeta());
        const shatter = LEVEL_UP_CARDS.find((c) => c.id === 'shatter_frost')!;
        const piercer = LEVEL_UP_CARDS.find((c) => c.id === 'armor_piercer')!;

        expect(rs.isCardEligible(shatter)).toBe(true);
        rs.recordCardPick(shatter.id);
        expect(rs.getCardStacks(shatter.id)).toBe(1);
        expect(rs.isCardEligible(shatter)).toBe(false);

        expect(rs.isCardEligible(piercer)).toBe(true);
        rs.recordCardPick(piercer.id);
        expect(rs.isCardEligible(piercer)).toBe(true);
        rs.recordCardPick(piercer.id);
        expect(rs.isCardEligible(piercer)).toBe(false);
    });

    it("unlocks every Ranger dual-card evolution and hints partner cards beforehand", () => {
        const rs = new RunState(makeMeta());

        for (const evo of evolutionsForHero('ranger')) {
            const [first, second] = evo.requires;
            expect(rs.getPendingEvolutionForCard(first)).toBeNull();
            expect(rs.getPendingEvolutionForCard(second)).toBeNull();

            const unlockedFirst = rs.recordCardPick(first);
            expect(unlockedFirst).toHaveLength(0);
            expect(rs.getPendingEvolutionForCard(second)?.id).toBe(evo.id);

            const unlockedSecond = rs.recordCardPick(second);
            expect(unlockedSecond.map((e) => e.id)).toEqual([evo.id]);
            expect(rs.hasEvolution(evo.id)).toBe(true);
            // Already unlocked -> no longer pending or double-triggered
            expect(rs.getPendingEvolutionForCard(second)).toBeNull();
            expect(rs.recordCardPick(first)).toHaveLength(0);
        }
    });

    it('handles free rerolls, escalating gold rerolls, and banishes cleanly', () => {
        const rs = new RunState(makeMeta());
        rs.gold = 40;

        // 2 free rerolls
        expect(rs.getRerollCost()).toBe(0);
        expect(rs.consumeReroll()).toBe(true);
        expect(rs.freeRerollsLeft).toBe(1);
        expect(rs.consumeReroll()).toBe(true);
        expect(rs.freeRerollsLeft).toBe(0);

        // Paid rerolls: 15g, then 30g (cannot afford 30g with 25g left)
        expect(rs.getRerollCost()).toBe(15);
        expect(rs.consumeReroll()).toBe(true);
        expect(rs.gold).toBe(25);
        expect(rs.getRerollCost()).toBe(30);
        expect(rs.canReroll()).toBe(false);
        expect(rs.consumeReroll()).toBe(false);

        // Banish: 5 free banishes, then paid banishes (20g, 40g, ...)
        expect(rs.banishesLeft).toBe(5);
        expect(rs.getBanishCost()).toBe(0);
        for (let i = 0; i < 5; i++) {
            const c = LEVEL_UP_CARDS[i];
            expect(rs.banishCard(c.id)).toBe(true);
            expect(rs.isCardEligible(c)).toBe(false);
        }
        expect(rs.banishesLeft).toBe(0);
        // Duplicate banish rejected even with gold
        expect(rs.banishCard(LEVEL_UP_CARDS[0].id)).toBe(false);

        // 6th banish costs 20g (we have 25g left)
        expect(rs.getBanishCost()).toBe(20);
        expect(rs.canBanish()).toBe(true);
        expect(rs.banishCard(LEVEL_UP_CARDS[5].id)).toBe(true);
        expect(rs.gold).toBe(5);

        // 7th banish costs 40g -> cannot afford with 5g left
        expect(rs.getBanishCost()).toBe(40);
        expect(rs.canBanish()).toBe(false);
        expect(rs.banishCard(LEVEL_UP_CARDS[6].id)).toBe(false);
    });

    it('falls back safely when every card is maxed or banished', () => {
        const rs = new RunState(makeMeta());
        for (const c of LEVEL_UP_CARDS) {
            rs.banishedCardIds.add(c.id);
        }
        const choices = rs.drawLevelUpChoices(3);
        expect(choices).toHaveLength(1);
        expect(choices[0].id).toBe('war_chest');
    });

    it('scales Lone Hero comprehensively as towers & walls decrease while keeping move speed modest', () => {
        const rs = new RunState(makeMeta());
        const baseDmg = rs.getHeroDamage();
        const baseInterval = rs.getHeroFireInterval();
        const baseRange = rs.getHeroRange();
        const baseSpeed = rs.getHeroSpeed();
        const baseHp = rs.getHeroMaxHp();

        // Inactive before picking lone_hero
        rs.updateLoneHeroRatio(0, 10, 0, 8);
        expect(rs.loneHeroRatio).toBe(0);
        expect(rs.getHeroDamage()).toBe(baseDmg);

        // Activate Lone Hero
        rs.hasLoneHero = true;

        // Full fortress (10 intact walls, 8 built turrets) => 0% bonus
        rs.updateLoneHeroRatio(10, 10, 8, 8);
        expect(rs.loneHeroRatio).toBe(0);
        expect(rs.getHeroDamage()).toBe(baseDmg);
        expect(rs.getHeroSpeed()).toBe(baseSpeed);

        // No turrets, all 10 walls intact => 8/18 solitude
        rs.updateLoneHeroRatio(10, 10, 0, 8);
        expect(rs.loneHeroRatio).toBeCloseTo(8 / 18, 5);
        expect(rs.getHeroDamage()).toBe(Math.round(BALANCE.heroBaseDamage * (1 + (8 / 18) * BALANCE.loneHeroDmgBonus)));
        expect(rs.getHeroSpeed()).toBeCloseTo(BALANCE.heroBaseSpeed * (1 + (8 / 18) * 0.22), 5);

        // No turrets, 0 intact walls => 100% solitude (max boost)
        rs.updateLoneHeroRatio(0, 10, 0, 8);
        expect(rs.loneHeroRatio).toBe(1);
        expect(rs.getLoneHeroDamageBonusPct()).toBe(100);
        expect(rs.getHeroDamage()).toBe(Math.round(BALANCE.heroBaseDamage * 2.0));
        expect(rs.getHeroFireInterval()).toBeCloseTo(baseInterval / 1.6, 5);
        expect(rs.getHeroRange()).toBe(baseRange + 120);
        expect(rs.getHeroMaxHp()).toBe(baseHp + 180);
        expect(rs.getHeroBonusRegen()).toBe(14);
        // Move speed boost stays strictly capped at +22%
        expect(rs.getHeroSpeed()).toBeCloseTo(baseSpeed * 1.22, 5);
    });

    it('switches between already-purchased forge weapons for free without repaying', () => {
        const rs = new RunState(makeMeta());
        rs.gold = 250;

        // First purchase deducts gold and unlocks triple
        expect(rs.unlockAndEquipWeapon('triple', 105)).toBe(true);
        expect(rs.weaponForm).toBe('triple');
        expect(rs.gold).toBe(145);
        expect(rs.isWeaponUnlocked('triple')).toBe(true);

        // Purchase crossbow
        expect(rs.unlockAndEquipWeapon('crossbow', 130)).toBe(true);
        expect(rs.weaponForm).toBe('crossbow');
        expect(rs.gold).toBe(15);

        // Switching back to triple is free even when gold < 105
        expect(rs.unlockAndEquipWeapon('triple', 105)).toBe(true);
        expect(rs.weaponForm).toBe('triple');
        expect(rs.gold).toBe(15);

        // Switching back to crossbow is also free
        expect(rs.unlockAndEquipWeapon('crossbow', 130)).toBe(true);
        expect(rs.weaponForm).toBe('crossbow');
        expect(rs.gold).toBe(15);
    });

    it('applies Golden Bastion gold-scaling damage cap and War Drum Overdrive attack speed timer', () => {
        const rs = new RunState(makeMeta());
        const baseHeroDmg = rs.getHeroDamage();
        const baseInterval = rs.getHeroFireInterval();

        // Inactive before picking golden_bastion
        rs.gold = 550;
        expect(rs.getGoldenBastionBonus()).toBe(0);
        expect(rs.getHeroDamage()).toBe(baseHeroDmg);

        // Activate Golden Bastion: 550g -> 5 * 6% = +30%
        rs.hasGoldenBastion = true;
        expect(rs.getGoldenBastionBonusPct()).toBe(30);
        expect(rs.getHeroDamage()).toBe(Math.round(BALANCE.heroBaseDamage * 1.3));
        expect(rs.getEffectiveTurretDamageMult()).toBeCloseTo(1.3, 5);

        // Cap at +42% when gold >= 700
        rs.gold = 1200;
        expect(rs.getGoldenBastionBonusPct()).toBe(42);
        expect(rs.getEffectiveTurretDamageMult()).toBeCloseTo(1.42, 5);

        // Citadel gold sink escalating costs
        expect(rs.getCitadelBlessingCost()).toBe(140);
        rs.citadelBlessingsBought = 2;
        expect(rs.getCitadelBlessingCost()).toBe(300);

        expect(rs.getCitadelHeroTemperCost()).toBe(80);
        rs.citadelHeroTemperLevel = 3;
        expect(rs.getCitadelHeroTemperCost()).toBe(330);

        // War Drum Overdrive (+40% attack speed for hero & turrets) and dt decay
        expect(rs.getOverdriveSpeedMult()).toBe(1);
        rs.overdriveTimer = 18;
        expect(rs.getOverdriveSpeedMult()).toBe(1.4);
        expect(rs.getHeroFireInterval()).toBeCloseTo(baseInterval / 1.4, 5);
        expect(rs.getEffectiveTurretFireRateMult()).toBeCloseTo(1.4, 5);

        rs.tickTimers(10);
        expect(rs.overdriveTimer).toBe(8);
        rs.tickTimers(12);
        expect(rs.overdriveTimer).toBe(0);
        expect(rs.getOverdriveSpeedMult()).toBe(1);
    });
});

describe('RunState damage stacking & Tax Caravan', () => {
    it('gives the same damage whatever order gold upgrades and cards are taken in', () => {
        const a = new RunState(makeMeta());
        a.heroDamageBonus += 0.18;
        a.heroDamageCardMult *= 1.22;
        a.turretDamageBonus += 0.25;
        a.turretDamageCardMult *= 1.3;

        const b = new RunState(makeMeta());
        b.heroDamageCardMult *= 1.22;
        b.heroDamageBonus += 0.18;
        b.turretDamageCardMult *= 1.3;
        b.turretDamageBonus += 0.25;

        expect(a.heroDamageMult).toBeCloseTo(b.heroDamageMult);
        expect(a.heroDamageMult).toBeCloseTo(1.18 * 1.22);
        expect(a.turretDamageMult).toBeCloseTo(b.turretDamageMult);
        expect(a.turretDamageMult).toBeCloseTo(1.25 * 1.3);
    });

    it('scales the Tax Caravan payout with the wave', () => {
        const rs = new RunState(makeMeta());
        rs.wave = 1;
        expect(rs.getWarChestGold()).toBe(52);
        rs.wave = 10;
        expect(rs.getWarChestGold()).toBe(160);
    });
});
