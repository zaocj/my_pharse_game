import { goldDropChance, luckGoldMult } from '../systems/EnemyScaling';
import { BALANCE } from '../config/constants';
import {
    CARD_RARITY_ORDER,
    CARD_RARITY_WEIGHTS,
    CardRarity,
    CardEvolutionDef,
    EvolutionId,
    LEVEL_UP_CARDS,
    LevelUpCard,
    TurretType,
    WeaponForm,
    evolutionsForHero,
} from '../config/gameData';
import { HERO_DEFS, HeroDef, HeroId, LAST_STAND, SKILL_DEFS, SkillDef, WEAPON_STATS } from '../config/heroes';
import { createEmptyDamageTotals, DamageSource, DamageTotals } from './DamageStats';
import { MetaSaveData } from './MetaSaveManager';

/** In-tier draw weight of hero-exclusive cards (shared cards weigh 1). */
export const HERO_CARD_WEIGHT = 0.45;

export class RunState {
    public gold: number;
    public totalGoldEarned: number;
    public xp: number;
    public xpToNext: number;
    public level: number;
    public wave: number;
    public kills: number;
    /** Effective enemy damage dealt this run, grouped by source (no overkill inflation) */
    public damageBySource: DamageTotals;

    // Hero identity
    public readonly heroId: HeroId;
    public readonly heroDef: HeroDef;

    // Hero combat modifiers
    public weaponForm: WeaponForm;
    public unlockedWeapons: Set<WeaponForm>;
    /**
     * Damage is split into an additive bucket (talents & gold purchases) and a multiplicative bucket
     * (level-up cards), so the final value never depends on the order things were bought or picked.
     */
    public heroDamageBonus: number;
    public heroDamageCardMult: number;
    public heroFireRateMult: number;
    public heroSpeedMult: number;
    public heroBonusRange: number;
    public heroPierce: number;
    public heroMaxHpBonus: number;

    // Melee (Vanguard) modifiers
    public heroLifestealBonus = 0;
    public heroDamageReductionBonus = 0;
    public meleeArcBonusDeg = 0;
    public meleeReachBonus = 0;
    /** Thorns: each melee hit taken deals this x hero damage back to the attacker */
    public heroThornsMult = 0;
    public hasCleaveWave = false;
    public hasBattleTrance = false;
    public tranceStacks = 0;
    public tranceTimer = 0;
    public hasUndyingOath = false;
    public hasBloodRage = false;
    /** Ranger Storm Quiver shot counter */
    public heroShotCounter = 0;

    // Active skill & Engineer modifiers
    public skillCooldownMult = 1;
    /** Storm of Arrows stacks (Ranger skill card) */
    public arrowRainStacks = 0;
    /** Unbroken stacks (Vanguard skill card, id kept as 'juggernaut' for saves/logs) */
    public juggernautStacks = 0;
    /** Seconds of Last Stand left (Vanguard skill) */
    public lastStandTimer = 0;
    public buildCostCardMult = 1;
    public repairCostCardMult = 1;
    public sentryDurationBonus = 0;
    public sentryPowerMult = 1;
    public sentryRateMult = 1;
    public sentryCount = 1;
    public hasSelfRepair = false;

    // Economy & defense modifiers
    public pickupRadiusMult: number;
    public xpGainMult: number;
    public goldGainMult: number;
    public turretDamageBonus: number;
    public turretDamageCardMult: number;
    public turretFireRateMult: number;
    public structureHpMult: number;

    // Counter-card & tower-mechanic modifiers
    public airDamageMult: number;
    /** Lucky Charm stacks: higher gold drop chance & bigger drops */
    public luckStacks: number;
    public mortarDamageMult: number;
    public mortarSplashMult: number;
    public heroShieldIgnore: number;
    public brittleFrostBonus: number;
    public hasShatterFrost: boolean;
    public hasScorchedEarth: boolean;
    public hasClusterShells: boolean;
    public hasTwinBowstring: boolean;
    public archerRicochetCount: number;

    // Lone Hero & Golden Bastion dynamic build state
    public hasLoneHero: boolean;
    public loneHeroRatio: number;
    public hasGoldenBastion: boolean;

    // Citadel gold sinks & War Drum Overdrive
    public citadelBlessingsBought: number;
    public citadelHeroTemperLevel: number;
    public overdriveTimer: number;

    // Roguelite drafting, stacking, reroll, banish & evolutions
    public pickedCards: Map<string, number>;
    public banishedCardIds: Set<string>;
    public unlockedEvolutions: Set<EvolutionId>;
    public freeRerollsLeft: number;
    public paidRerollsUsed: number;
    public banishesLeft: number;
    public paidBanishesUsed: number;

    // Forge purchases
    public forgeTurretDamageLevel: number;
    /** Forge Fortify purchases this run (no cap) */
    public fortifyLevel = 0;
    public unlockedExtraSlotsCount: number;

    constructor(meta: MetaSaveData, heroId: HeroId = meta.heroSelected ?? 'ranger') {
        this.heroId = HERO_DEFS[heroId] ? heroId : 'ranger';
        this.heroDef = HERO_DEFS[this.heroId];
        const startGoldBonus = meta.talents.startingGold * 25;
        this.gold = BALANCE.baseStartingGold + startGoldBonus;
        this.totalGoldEarned = 0;
        this.xp = 0;
        this.xpToNext = BALANCE.baseXpToLevel;
        this.level = 1;
        this.wave = 0;
        this.kills = 0;
        this.damageBySource = createEmptyDamageTotals();

        this.weaponForm = this.heroDef.weapons[0];
        this.unlockedWeapons = new Set<WeaponForm>([this.weaponForm]);
        this.heroDamageBonus = meta.talents.heroMight * 0.12;
        this.heroDamageCardMult = 1;
        this.heroFireRateMult = 1;
        this.heroSpeedMult = 1;
        this.heroBonusRange = 0;
        this.heroPierce = 0;
        this.heroMaxHpBonus = meta.talents.heroVitality * 15;

        this.pickupRadiusMult = 1;
        this.xpGainMult = 1 + meta.talents.scholar * 0.06;
        this.goldGainMult = 1;
        this.turretDamageBonus = meta.talents.turretMight * 0.08;
        this.turretDamageCardMult = 1;
        this.turretFireRateMult = 1;
        this.structureHpMult = 1 + meta.talents.wallArmor * 0.15;

        this.airDamageMult = 1;
        this.luckStacks = 0;
        this.mortarDamageMult = 1;
        this.mortarSplashMult = 1;
        this.heroShieldIgnore = 0;
        this.brittleFrostBonus = 0;
        this.hasShatterFrost = false;
        this.hasScorchedEarth = false;
        this.hasClusterShells = false;
        this.hasTwinBowstring = false;
        this.archerRicochetCount = 0;

        this.hasLoneHero = false;
        this.loneHeroRatio = 0;
        this.hasGoldenBastion = false;

        this.citadelBlessingsBought = 0;
        this.citadelHeroTemperLevel = 0;
        this.overdriveTimer = 0;

        this.pickedCards = new Map();
        this.banishedCardIds = new Set();
        this.unlockedEvolutions = new Set();
        this.freeRerollsLeft = 2 + meta.talents.extraReroll;
        this.paidRerollsUsed = 0;
        this.banishesLeft = 5;
        this.paidBanishesUsed = 0;

        this.forgeTurretDamageLevel = 0;
        this.unlockedExtraSlotsCount = 0;
    }

    /** Hero damage multiplier: (1 + talents + Temper Hero tiers) x product of damage cards. */
    public get heroDamageMult(): number {
        return (1 + this.heroDamageBonus) * this.heroDamageCardMult;
    }

    /** Tower damage multiplier: (1 + Forge tower-damage tiers) x product of damage cards x Fortify tiers. */
    public get turretDamageMult(): number {
        return (1 + this.turretDamageBonus) * this.turretDamageCardMult * Math.pow(BALANCE.fortifyDamageMult, this.fortifyLevel);
    }

    /** Forge "Fortify": repeatable, price grows x1.25 per purchase (rounded to 5g). */
    public getFortifyCost(): number {
        return Math.round((BALANCE.fortifyBaseCost * Math.pow(BALANCE.fortifyCostGrowth, this.fortifyLevel)) / 5) * 5;
    }

    public addGold(rawAmount: number, applyMultiplier = true): number {
        const gained = Math.max(1, Math.round(rawAmount * (applyMultiplier ? this.goldGainMult : 1)));
        this.gold += gained;
        this.totalGoldEarned += gained;
        return gained;
    }

    /** Gold handed back (dismantle refund): spendable again, but not income, so it doesn't count toward banking. */
    public refundGold(amount: number): void {
        this.gold += Math.max(0, Math.round(amount));
    }

    public spendGold(cost: number): boolean {
        if (this.gold < cost) return false;
        this.gold -= cost;
        return true;
    }

    public recordDamage(source: DamageSource, amount: number): void {
        if (amount <= 0 || !Number.isFinite(amount)) return;
        this.damageBySource[source] += Math.round(amount);
    }

    /** XP required to go from `level` to `level + 1` (linear curve). */
    public static xpRequiredForLevel(level: number): number {
        return BALANCE.baseXpToLevel + BALANCE.xpPerLevel * Math.max(0, level - 1);
    }

    /** Adds XP and returns how many levels were gained (can be more than 1 for a big XP pickup). */
    public addXp(amount: number): number {
        this.xp += amount * this.xpGainMult;
        let gained = 0;
        while (this.xp >= this.xpToNext) {
            this.xp -= this.xpToNext;
            this.level += 1;
            this.xpToNext = RunState.xpRequiredForLevel(this.level);
            gained += 1;
        }
        return gained;
    }

    // ---------- Card Stacking, Evolutions, Reroll & Banish ----------

    public getCardStacks(cardId: string): number {
        return this.pickedCards.get(cardId) ?? 0;
    }

    public isCardEligible(card: LevelUpCard): boolean {
        if (card.heroes && !card.heroes.includes(this.heroId)) return false;
        if (this.banishedCardIds.has(card.id)) return false;
        // one weapon-form card per run: once the hero has switched form, the other form cards leave the pool
        if (card.weaponForm && this.weaponForm !== this.heroDef.weapons[0]) return false;
        return this.getCardStacks(card.id) < card.maxStacks;
    }

    public hasEvolution(id: EvolutionId): boolean {
        return this.unlockedEvolutions.has(id);
    }

    /** Returns the evolution that picking `cardId` right now would immediately unlock, if any. */
    public getPendingEvolutionForCard(cardId: string): CardEvolutionDef | null {
        for (const evo of evolutionsForHero(this.heroId)) {
            if (this.unlockedEvolutions.has(evo.id)) continue;
            const [a, b] = evo.requires;
            if (cardId === a && this.getCardStacks(b) > 0) return evo;
            if (cardId === b && this.getCardStacks(a) > 0) return evo;
        }
        return null;
    }

    /** Records a picked card stack and unlocks any newly completed dual-card evolutions. */
    public recordCardPick(cardId: string): CardEvolutionDef[] {
        this.pickedCards.set(cardId, this.getCardStacks(cardId) + 1);
        const newlyUnlocked: CardEvolutionDef[] = [];
        for (const evo of evolutionsForHero(this.heroId)) {
            if (this.unlockedEvolutions.has(evo.id)) continue;
            const [a, b] = evo.requires;
            if (this.getCardStacks(a) > 0 && this.getCardStacks(b) > 0) {
                this.unlockedEvolutions.add(evo.id);
                newlyUnlocked.push(evo);
            }
        }
        return newlyUnlocked;
    }

    public getRerollCost(): number {
        if (this.freeRerollsLeft > 0) return 0;
        return 15 + this.paidRerollsUsed * 15;
    }

    public canReroll(): boolean {
        if (this.freeRerollsLeft > 0) return true;
        return this.gold >= this.getRerollCost();
    }

    public consumeReroll(): boolean {
        if (this.freeRerollsLeft > 0) {
            this.freeRerollsLeft -= 1;
            return true;
        }
        const cost = this.getRerollCost();
        if (!this.spendGold(cost)) return false;
        this.paidRerollsUsed += 1;
        return true;
    }

    public getBanishCost(): number {
        if (this.banishesLeft > 0) return 0;
        return 20 + this.paidBanishesUsed * 20;
    }

    public canBanish(): boolean {
        if (this.banishesLeft > 0) return true;
        return this.gold >= this.getBanishCost();
    }

    public banishCard(cardId: string): boolean {
        if (this.banishedCardIds.has(cardId)) return false;
        if (this.banishesLeft > 0) {
            this.banishesLeft -= 1;
            this.banishedCardIds.add(cardId);
            return true;
        }
        const cost = this.getBanishCost();
        if (!this.spendGold(cost)) return false;
        this.paidBanishesUsed += 1;
        this.banishedCardIds.add(cardId);
        return true;
    }

    public getTotalPickedCards(): number {
        let total = 0;
        for (const count of this.pickedCards.values()) total += count;
        return total;
    }

    public drawLevelUpChoices(
        count: number,
        excludeIds: Set<string> = new Set(),
        builtTurretTypes: Set<TurretType> = new Set(),
        rng: () => number = Math.random
    ): LevelUpCard[] {
        const pool = LEVEL_UP_CARDS.filter((c) => this.isCardEligible(c) && !excludeIds.has(c.id));
        const picked: LevelUpCard[] = [];

        const weightedIndex = (weights: number[]): number => {
            const total = weights.reduce((a, b) => a + b, 0);
            let roll = rng() * total;
            for (let i = 0; i < weights.length; i++) {
                roll -= weights[i];
                if (roll <= 0) return i;
            }
            return weights.length - 1;
        };

        while (picked.length < count && pool.length > 0) {
            // Step 1: roll a rarity tier, only among tiers that still have eligible cards
            const tiers: CardRarity[] = CARD_RARITY_ORDER.filter((r) => pool.some((c) => c.rarity === r));
            const tier = tiers[weightedIndex(tiers.map((r) => CARD_RARITY_WEIGHTS[r]))];

            // Step 2: pick a card inside that tier; tower affinity & evolution completion only reweight within the tier
            const tierCards = pool.filter((c) => c.rarity === tier);
            const cardWeights = tierCards.map((c) => {
                // Hero-exclusive cards are many (Vanguard has 10); damp them so shared tower cards still show up as often as for the Ranger
                let w = (c.drawWeight ?? 1) * (c.heroes ? HERO_CARD_WEIGHT : 1);
                if (c.towerAffinity && builtTurretTypes.has(c.towerAffinity)) w *= 1.25;
                if (this.getPendingEvolutionForCard(c.id)) w *= 1.45;
                return w;
            });
            const card = tierCards[weightedIndex(cardWeights)];
            picked.push(card);
            pool.splice(pool.indexOf(card), 1);
        }

        // Never soft-lock if all cards are maxed/banished on extreme endless waves
        if (picked.length === 0 && excludeIds.size === 0) {
            const fallback = LEVEL_UP_CARDS.find((c) => c.id === 'war_chest') ?? LEVEL_UP_CARDS[0];
            picked.push(fallback);
        }

        return picked;
    }

    // ---------- Lone Hero Dynamic Scaling ----------

    public updateLoneHeroRatio(
        intactWalls: number,
        totalWalls: number,
        builtTurrets: number,
        totalTurretSlots: number
    ): void {
        if (!this.hasLoneHero) {
            this.loneHeroRatio = 0;
            return;
        }
        const totalDefenses = totalWalls + totalTurretSlots;
        if (totalDefenses <= 0) {
            this.loneHeroRatio = 0;
            return;
        }
        const missingWalls = Math.max(0, totalWalls - intactWalls);
        const missingTurrets = Math.max(0, totalTurretSlots - builtTurrets);
        this.loneHeroRatio = Math.min(1, Math.max(0, (missingWalls + missingTurrets) / totalDefenses));
    }

    public getLoneHeroDamageBonusPct(): number {
        return Math.round(this.loneHeroRatio * BALANCE.loneHeroDmgBonus * 100);
    }

    /** Tax Caravan payout: grows with the wave so the card stays relevant late in the run. */
    public getWarChestGold(): number {
        return 40 + 12 * Math.max(1, this.wave);
    }

    /** Live numbers interpolated into card descriptions (e.g. Tax Caravan's current payout). */
    public getCardDescParams(): Record<string, number> {
        return {
            gold: this.getWarChestGold(),
            luckChance: Math.round(goldDropChance(this.luckStacks + 1) * 100),
            luckGold: Math.round((luckGoldMult(this.luckStacks + 1) - 1) * 100),
        };
    }

    public getGoldenBastionBonus(): number {
        if (!this.hasGoldenBastion) return 0;
        return Math.min(0.42, Math.floor(this.gold / 100) * 0.06);
    }

    public getGoldenBastionBonusPct(): number {
        return Math.round(this.getGoldenBastionBonus() * 100);
    }

    public getOverdriveSpeedMult(): number {
        return this.overdriveTimer > 0 ? 1.4 : 1;
    }

    public tickTimers(dt: number): void {
        if (this.overdriveTimer > 0) {
            this.overdriveTimer = Math.max(0, this.overdriveTimer - dt);
        }
        if (this.tranceTimer > 0) {
            this.tranceTimer = Math.max(0, this.tranceTimer - dt);
            if (this.tranceTimer === 0) this.tranceStacks = 0;
        }
    }

    /** Battle Trance: a kill near the hero adds a stack (max 5) and refreshes the 4s timer */
    public addTranceStack(): void {
        if (!this.hasBattleTrance) return;
        this.tranceStacks = Math.min(5, this.tranceStacks + 1);
        this.tranceTimer = 4;
    }

    public getCitadelBlessingCost(): number {
        return 140 + this.citadelBlessingsBought * 80;
    }

    /** Price of tier `tier` (0-based) of a capped global upgrade, rounded to 5g. */
    public static globalUpgradeCost(baseCost: number, tier: number): number {
        return Math.round((baseCost * Math.pow(BALANCE.globalUpgradeCostGrowth, tier)) / 5) * 5;
    }

    public isHeroTemperMaxed(): boolean {
        return this.citadelHeroTemperLevel >= BALANCE.globalUpgradeMaxTier;
    }

    public getCitadelHeroTemperCost(): number {
        return RunState.globalUpgradeCost(BALANCE.temperHeroBaseCost, this.citadelHeroTemperLevel);
    }

    public getOverdriveCost(): number {
        return 100;
    }

    // ---------- Derived Hero & Tower Stats ----------

    public get skill(): SkillDef {
        return SKILL_DEFS[this.heroDef.skill];
    }

    public getSkillCooldown(): number {
        return this.skill.cooldown * this.skillCooldownMult;
    }

    /** Tower build / upgrade / slot price after the Engineer discount (never below 65%, so a refund can't profit) */
    public priceBuild(cost: number): number {
        if (cost <= 0) return cost;
        const mult = Math.max(0.65, this.heroDef.buildCostMult * this.buildCostCardMult);
        return Math.max(1, Math.round(cost * mult));
    }

    public priceRepair(cost: number): number {
        if (cost <= 0) return cost;
        const mult = Math.max(0.4, this.heroDef.repairCostMult * this.repairCostCardMult);
        return Math.max(1, Math.round(cost * mult));
    }

    // ---- Engineer sentry ----
    public getSentryDuration(): number {
        return 12 + this.sentryDurationBonus;
    }

    public getSentryDamage(): number {
        // Scales with hero damage upgrades but not with the equipped gun
        return Math.round(this.heroDef.baseDamage * 1.5 * this.heroDamageMult * this.sentryPowerMult);
    }

    public getSentryInterval(): number {
        return 0.4 / (this.sentryRateMult * this.getOverdriveSpeedMult());
    }

    public getSentryRange(): number {
        return 270 + (this.hasEvolution('fortress_protocol') ? 60 : 0);
    }

    public get isMelee(): boolean {
        return this.heroDef.style === 'melee';
    }

    public getHeroFireInterval(): number {
        const base = WEAPON_STATS[this.weaponForm].interval;
        const loneRateMult = 1 + this.loneHeroRatio * BALANCE.loneHeroRateBonus;
        const tranceMult = 1 + this.tranceStacks * 0.06;
        const standMult = this.lastStandActive ? LAST_STAND.attackSpeedMult : 1;
        return Math.max(0.08, base / (this.heroFireRateMult * loneRateMult * this.getOverdriveSpeedMult() * tranceMult * standMult));
    }

    public getHeroDamage(): number {
        const base = this.heroDef.baseDamage * WEAPON_STATS[this.weaponForm].damageMult;
        const loneDmgMult = 1 + this.loneHeroRatio * BALANCE.loneHeroDmgBonus;
        const goldDmgMult = 1 + this.getGoldenBastionBonus();
        const standMult = this.lastStandActive ? LAST_STAND.damageMult : 1;
        return Math.round(base * this.heroDamageMult * loneDmgMult * goldDmgMult * standMult);
    }

    public get lastStandActive(): boolean {
        return this.lastStandTimer > 0;
    }

    public getLastStandDuration(): number {
        return LAST_STAND.duration + LAST_STAND.durationPerCard * this.juggernautStacks;
    }

    /** Blood Rage: up to +80% damage as HP runs out */
    public getBloodRageMult(hpRatio: number): number {
        if (!this.hasBloodRage) return 1;
        return 1 + 0.8 * Math.max(0, Math.min(1, 1 - hpRatio));
    }

    /** Melee reach from the hero's center to an enemy's edge */
    public getMeleeReach(): number {
        const w = WEAPON_STATS[this.weaponForm];
        return (w.reach ?? 0) + this.meleeReachBonus + Math.round(this.loneHeroRatio * 24);
    }

    /** Melee swing width in radians (capped at a full circle) */
    public getMeleeArc(): number {
        const deg = Math.min(360, (WEAPON_STATS[this.weaponForm].arcDeg ?? 0) + this.meleeArcBonusDeg);
        return (deg * Math.PI) / 180;
    }

    public getMeleeKnockback(): number {
        return WEAPON_STATS[this.weaponForm].knockback ?? 0;
    }

    public getHeroLifesteal(): number {
        const stand = this.lastStandActive ? LAST_STAND.lifestealPerCard * this.juggernautStacks : 0;
        return (this.heroDef.baseLifesteal + this.heroLifestealBonus + stand) * (WEAPON_STATS[this.weaponForm].lifestealMult ?? 1);
    }

    /** Multiplier on damage the hero takes (armor), never below 0.4 */
    public getHeroDamageTakenMult(): number {
        return 1 - Math.min(0.6, this.heroDef.baseDamageReduction + this.heroDamageReductionBonus);
    }

    public getEffectiveTurretDamageMult(): number {
        return this.turretDamageMult * (1 + this.getGoldenBastionBonus());
    }

    public getEffectiveTurretFireRateMult(): number {
        return this.turretFireRateMult * this.getOverdriveSpeedMult();
    }

    public getHeroPierce(): number {
        return this.heroPierce + (WEAPON_STATS[this.weaponForm].pierceBonus ?? 0);
    }

    public getHeroSpeed(): number {
        // Lone Hero intentionally caps movement speed bonus at +22% so controls stay crisp
        const loneSpeedMult = 1 + this.loneHeroRatio * 0.22;
        return BALANCE.heroBaseSpeed * this.heroDef.speedMult * this.heroSpeedMult * loneSpeedMult;
    }

    /** Targeting range: bow range for the Ranger, swing reach for melee heroes */
    public getHeroRange(): number {
        if (this.isMelee) return this.getMeleeReach();
        const loneRangeBonus = Math.round(this.loneHeroRatio * 120);
        return BALANCE.heroBaseRange + this.heroBonusRange + loneRangeBonus + (WEAPON_STATS[this.weaponForm].rangeBonus ?? 0);
    }

    public getHeroMaxHp(): number {
        const loneHpBonus = Math.round(this.loneHeroRatio * 180);
        return this.heroDef.baseMaxHp + this.heroMaxHpBonus + loneHpBonus;
    }

    public getHeroBonusRegen(): number {
        return this.loneHeroRatio * 14;
    }

    public getPickupRadius(): number {
        return BALANCE.heroBasePickupRadius * this.pickupRadiusMult;
    }

    public getNextSlotUnlockCost(): number {
        return BALANCE.slotUnlockBaseCost + this.unlockedExtraSlotsCount * 25;
    }

    public isForgeTowerDmgMaxed(): boolean {
        return this.forgeTurretDamageLevel >= BALANCE.globalUpgradeMaxTier;
    }

    public getForgeTurretUpgradeCost(): number {
        return RunState.globalUpgradeCost(BALANCE.forgeTowerDmgBaseCost, this.forgeTurretDamageLevel);
    }

    public isWeaponUnlocked(form: WeaponForm): boolean {
        return this.unlockedWeapons.has(form);
    }

    /** Equips an already-unlocked weapon for free, or purchases, unlocks & equips it once. */
    public unlockAndEquipWeapon(form: WeaponForm, cost: number): boolean {
        if (this.weaponForm === form) return false;
        if (this.unlockedWeapons.has(form)) {
            this.weaponForm = form;
            return true;
        }
        if (!this.spendGold(cost)) return false;
        this.unlockedWeapons.add(form);
        this.weaponForm = form;
        return true;
    }
}
