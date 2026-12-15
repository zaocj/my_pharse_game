import { afterEach, describe, expect, it } from 'vitest';
import { BALANCE } from '../../config/constants';
import { cardsForHero, LEVEL_UP_CARDS } from '../../config/gameData';
import { HERO_DEFS, HERO_ORDER, LAST_STAND, SKILL_DEFS, WEAPON_STATS } from '../../config/heroes';
import { MetaSaveData, MetaSaveManager } from '../MetaSaveManager';
import { RunState } from '../RunState';

function meta(over: Partial<MetaSaveData> = {}): MetaSaveData {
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
        ...over,
    };
}

describe('multi-hero RunState', () => {
    it('starts each hero with its own weapon, HP and damage', () => {
        const ranger = new RunState(meta(), 'ranger');
        const vanguard = new RunState(meta(), 'vanguard');
        expect(ranger.weaponForm).toBe('longbow');
        expect(vanguard.weaponForm).toBe('sword');
        expect(vanguard.isMelee).toBe(true);
        expect(vanguard.getHeroMaxHp()).toBe(HERO_DEFS.vanguard.baseMaxHp);
        expect(ranger.getHeroMaxHp()).toBe(HERO_DEFS.ranger.baseMaxHp);
        expect(vanguard.getHeroDamage()).toBe(HERO_DEFS.vanguard.baseDamage);
        // melee targeting range is the swing reach, not the bow range
        expect(vanguard.getHeroRange()).toBe(WEAPON_STATS.sword.reach);
    });

    it('only offers each hero its own exclusive cards', () => {
        const ranger = new RunState(meta(), 'ranger');
        const vanguard = new RunState(meta(), 'vanguard');
        const bloodThirst = LEVEL_UP_CARDS.find((c) => c.id === 'blood_thirst')!;
        const piercing = LEVEL_UP_CARDS.find((c) => c.id === 'piercing_arrows')!;
        expect(ranger.isCardEligible(bloodThirst)).toBe(false);
        expect(vanguard.isCardEligible(bloodThirst)).toBe(true);
        expect(vanguard.isCardEligible(piercing)).toBe(false);
        for (let i = 0; i < 40; i++) {
            for (const c of vanguard.drawLevelUpChoices(3)) expect(!c.heroes || c.heroes.includes('vanguard')).toBe(true);
            for (const c of ranger.drawLevelUpChoices(3)) expect(!c.heroes || c.heroes.includes('ranger')).toBe(true);
        }
        expect(cardsForHero('vanguard').some((c) => c.id === 'undying_oath')).toBe(true);
    });

    it('unlocks hero-specific evolutions only for that hero', () => {
        const vanguard = new RunState(meta(), 'vanguard');
        vanguard.recordCardPick('whirlwind');
        const evos = vanguard.recordCardPick('blood_thirst');
        expect(evos.map((e) => e.id)).toEqual(['crimson_tempest']);

        // Storm Quiver needs Sharpshooter, which the Vanguard never sees; even forced picks don't unlock it
        vanguard.recordCardPick('rapid_fire');
        vanguard.recordCardPick('sharpshooter');
        expect(vanguard.hasEvolution('storm_quiver')).toBe(false);

        const ranger = new RunState(meta(), 'ranger');
        ranger.recordCardPick('rapid_fire');
        expect(ranger.recordCardPick('sharpshooter').map((e) => e.id)).toEqual(['storm_quiver']);
    });

    it('derives melee stats from the weapon and cards', () => {
        const v = new RunState(meta(), 'vanguard');
        expect(v.getHeroLifesteal()).toBeCloseTo(0.05);
        v.heroLifestealBonus += 0.04;
        v.unlockedWeapons.add('twinblades');
        v.weaponForm = 'twinblades';
        expect(v.getHeroLifesteal()).toBeCloseTo(0.09 * 1.5);
        v.meleeArcBonusDeg += 500;
        expect(v.getMeleeArc()).toBeCloseTo(Math.PI * 2);
        v.heroDamageReductionBonus = 5;
        expect(v.getHeroDamageTakenMult()).toBeCloseTo(0.4);
        v.hasBloodRage = true;
        expect(v.getBloodRageMult(1)).toBe(1);
        expect(v.getBloodRageMult(0)).toBeCloseTo(1.8);
    });
});

describe('skills and the Engineer', () => {
    it('gives every hero a skill and valid weapons', () => {
        for (const id of HERO_ORDER) {
            const def = HERO_DEFS[id];
            expect(SKILL_DEFS[def.skill]).toBeDefined();
            expect(def.weapons.length).toBeGreaterThan(0);
            for (const w of def.weapons) expect(WEAPON_STATS[w]).toBeDefined();
            expect(WEAPON_STATS[def.weapons[0]].forgeCost).toBe(0);
        }
    });

    it('applies skill cooldown cards', () => {
        const rs = new RunState(meta(), 'ranger');
        expect(rs.getSkillCooldown()).toBe(SKILL_DEFS.arrowRain.cooldown);
        rs.skillCooldownMult *= 0.85;
        expect(rs.getSkillCooldown()).toBeCloseTo(SKILL_DEFS.arrowRain.cooldown * 0.85);
    });

    it('Last Stand boosts Vanguard damage and attack speed only while active', () => {
        const rs = new RunState(meta(), 'vanguard');
        expect(rs.skill.id).toBe('lastStand');
        const dmg = rs.getHeroDamage();
        const interval = rs.getHeroFireInterval();
        expect(rs.getLastStandDuration()).toBe(LAST_STAND.duration);
        rs.lastStandTimer = rs.getLastStandDuration();
        expect(rs.getHeroDamage()).toBe(Math.round(dmg * LAST_STAND.damageMult));
        expect(rs.getHeroFireInterval()).toBeCloseTo(interval / LAST_STAND.attackSpeedMult);
        rs.juggernautStacks = 1;
        expect(rs.getLastStandDuration()).toBe(LAST_STAND.duration + LAST_STAND.durationPerCard);
        rs.lastStandTimer = 0;
        expect(rs.getHeroDamage()).toBe(dmg);
    });

    it('keeps shared tower cards showing up for heroes with many exclusive cards', () => {
        const towerTags = ['card.tag.mortarTower', 'card.tag.archerTower', 'card.tag.frostTower', 'card.tag.allTowers', 'card.tag.archerAndHero'];
        let seed = 11;
        const rng = () => {
            seed = (seed * 16807) % 2147483647;
            return seed / 2147483647;
        };
        const share = (hero: 'ranger' | 'vanguard') => {
            const rs = new RunState(meta(), hero);
            let tower = 0;
            let total = 0;
            for (let i = 0; i < 3000; i++) {
                for (const c of rs.drawLevelUpChoices(3, new Set(), new Set(), rng)) {
                    total += 1;
                    if (towerTags.includes(c.tagKeys[0])) tower += 1;
                }
            }
            return tower / total;
        };
        expect(share('vanguard')).toBeGreaterThan(share('ranger') * 0.85);
    });

    it('discounts Engineer building but never below the dismantle refund', () => {
        const ranger = new RunState(meta(), 'ranger');
        const eng = new RunState(meta(), 'engineer');
        expect(ranger.priceBuild(100)).toBe(100);
        expect(eng.priceBuild(100)).toBe(85);
        expect(eng.priceRepair(100)).toBe(80);
        eng.buildCostCardMult = 0.5;
        // floor at 65%: a dismantle refunds 60% of list price, so building is never a profit
        expect(eng.priceBuild(100)).toBe(65);
        expect(eng.priceBuild(0)).toBe(0);
    });

    it('scales sentries with cards, not with the equipped gun', () => {
        const eng = new RunState(meta(), 'engineer');
        const base = eng.getSentryDamage();
        eng.unlockedWeapons.add('rivetcannon');
        eng.weaponForm = 'rivetcannon';
        expect(eng.getSentryDamage()).toBe(base);
        eng.sentryPowerMult *= 1.25;
        expect(eng.getSentryDamage()).toBeGreaterThan(base);
        expect(eng.getSentryDuration()).toBe(12);
        eng.sentryDurationBonus += 4;
        expect(eng.getSentryDuration()).toBe(16);
    });

    it('offers Engineer cards only to the Engineer', () => {
        const eng = new RunState(meta(), 'engineer');
        const ranger = new RunState(meta(), 'ranger');
        const twin = LEVEL_UP_CARDS.find((c) => c.id === 'twin_sentries')!;
        expect(eng.isCardEligible(twin)).toBe(true);
        expect(ranger.isCardEligible(twin)).toBe(false);
        eng.recordCardPick('field_repairs');
        expect(eng.recordCardPick('bulk_order').map((e) => e.id)).toEqual(['scrap_economy']);
    });
});

describe('hero unlocks in the save', () => {
    const KEY = 'bastion_and_beyond_save_v1';
    afterEach(() => {
        (MetaSaveManager as unknown as { instance: MetaSaveManager | null }).instance = null;
        delete (globalThis as unknown as { window?: unknown }).window;
    });

    function mgrWith(saved: object): MetaSaveManager {
        const store = new Map<string, string>([[KEY, JSON.stringify(saved)]]);
        (globalThis as unknown as { window: unknown }).window = {
            localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) },
        };
        (MetaSaveManager as unknown as { instance: MetaSaveManager | null }).instance = null;
        return MetaSaveManager.getInstance();
    }

    it('buys a hero with banked gold and selects it', () => {
        const m = mgrWith({ bankedGold: HERO_DEFS.vanguard.unlockCost - 1 });
        expect(m.getSelectedHero()).toBe('ranger');
        expect(m.unlockHero('vanguard')).toBe(false);
        expect(m.selectHero('vanguard')).toBe(false);
        const m2 = mgrWith({ bankedGold: HERO_DEFS.vanguard.unlockCost + 10 });
        expect(m2.unlockHero('vanguard')).toBe(true);
        expect(m2.getData().bankedGold).toBe(10);
        expect(m2.getSelectedHero()).toBe('vanguard');
        expect(m2.unlockHero('vanguard')).toBe(false);
    });

    it('repairs bad hero data from a hand-edited save', () => {
        const m = mgrWith({ heroesUnlocked: ['wizard', 'vanguard'], heroSelected: 'wizard', heroBestWave: { vanguard: 9.7, nope: 3 } });
        const d = m.getData();
        expect(d.heroesUnlocked).toEqual(['ranger', 'vanguard']);
        expect(d.heroSelected).toBe('ranger');
        expect(d.heroBestWave).toEqual({ vanguard: 9 });
        m.recordHeroWave('vanguard', 4);
        expect(m.getData().heroBestWave.vanguard).toBe(9);
        m.recordHeroWave('vanguard', 12);
        expect(m.getData().heroBestWave.vanguard).toBe(12);
    });
});

describe('Forge Fortify', () => {
    it('has no cap, grows in price and multiplies tower damage', () => {
        const rs = new RunState(meta(), 'ranger');
        const base = rs.turretDamageMult;
        const c0 = rs.getFortifyCost();
        rs.fortifyLevel = 3;
        expect(rs.getFortifyCost()).toBeGreaterThan(c0);
        expect(rs.turretDamageMult).toBeCloseTo(base * BALANCE.fortifyDamageMult ** 3);
        rs.fortifyLevel = 30;
        expect(Number.isFinite(rs.getFortifyCost())).toBe(true);
    });
});
