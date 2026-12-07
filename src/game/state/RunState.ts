import { BALANCE } from '../config/constants';
import { WeaponForm } from '../config/gameData';
import { MetaSaveData } from './MetaSaveManager';

export class RunState {
    public gold: number;
    public totalGoldEarned: number;
    public xp: number;
    public xpToNext: number;
    public level: number;
    public wave: number;
    public kills: number;

    // Hero combat modifiers
    public weaponForm: WeaponForm;
    public heroDamageMult: number;
    public heroFireRateMult: number;
    public heroSpeedMult: number;
    public heroBonusRange: number;
    public heroPierce: number;
    public heroMaxHpBonus: number;

    // Economy & defense modifiers
    public pickupRadiusMult: number;
    public goldGainMult: number;
    public turretDamageMult: number;
    public turretFireRateMult: number;
    public structureHpMult: number;

    // Counter-card modifiers
    public airDamageMult: number;
    public mortarDamageMult: number;
    public mortarSplashMult: number;
    public heroShieldIgnore: number;

    // Forge purchases
    public forgeTurretDamageLevel: number;
    public unlockedExtraSlotsCount: number;

    constructor(meta: MetaSaveData) {
        const startGoldBonus = meta.talents.startingGold * 25;
        this.gold = BALANCE.baseStartingGold + startGoldBonus;
        this.totalGoldEarned = 0;
        this.xp = 0;
        this.xpToNext = BALANCE.baseXpToLevel;
        this.level = 1;
        this.wave = 0;
        this.kills = 0;

        this.weaponForm = 'longbow';
        this.heroDamageMult = 1 + meta.talents.heroMight * 0.12;
        this.heroFireRateMult = 1;
        this.heroSpeedMult = 1;
        this.heroBonusRange = 0;
        this.heroPierce = 0;
        this.heroMaxHpBonus = 0;

        this.pickupRadiusMult = 1;
        this.goldGainMult = 1;
        this.turretDamageMult = 1;
        this.turretFireRateMult = 1;
        this.structureHpMult = 1 + meta.talents.wallArmor * 0.15;

        this.airDamageMult = 1;
        this.mortarDamageMult = 1;
        this.mortarSplashMult = 1;
        this.heroShieldIgnore = 0;

        this.forgeTurretDamageLevel = 0;
        this.unlockedExtraSlotsCount = 0;
    }

    public addGold(rawAmount: number, applyMultiplier = true): number {
        const gained = Math.max(1, Math.round(rawAmount * (applyMultiplier ? this.goldGainMult : 1)));
        this.gold += gained;
        this.totalGoldEarned += gained;
        return gained;
    }

    public spendGold(cost: number): boolean {
        if (this.gold < cost) return false;
        this.gold -= cost;
        return true;
    }

    /** Returns true if a level-up was triggered */
    public addXp(amount: number): boolean {
        this.xp += amount;
        if (this.xp >= this.xpToNext) {
            this.xp -= this.xpToNext;
            this.level += 1;
            this.xpToNext = Math.round(BALANCE.baseXpToLevel * Math.pow(BALANCE.xpLevelScale, this.level - 1));
            return true;
        }
        return false;
    }

    public getHeroFireInterval(): number {
        let base: number = BALANCE.heroBaseFireInterval;
        if (this.weaponForm === 'triple') base = 0.50;
        if (this.weaponForm === 'crossbow') base = 0.62;
        return Math.max(0.14, base / this.heroFireRateMult);
    }

    public getHeroDamage(): number {
        let base: number = BALANCE.heroBaseDamage;
        if (this.weaponForm === 'triple') base = BALANCE.heroBaseDamage * 0.72;
        if (this.weaponForm === 'crossbow') base = BALANCE.heroBaseDamage * 1.95;
        return Math.round(base * this.heroDamageMult);
    }

    public getHeroPierce(): number {
        return this.heroPierce + (this.weaponForm === 'crossbow' ? 2 : 0);
    }

    public getHeroSpeed(): number {
        return BALANCE.heroBaseSpeed * this.heroSpeedMult;
    }

    public getHeroRange(): number {
        return BALANCE.heroBaseRange + this.heroBonusRange + (this.weaponForm === 'crossbow' ? 55 : 0);
    }

    public getPickupRadius(): number {
        return BALANCE.heroBasePickupRadius * this.pickupRadiusMult;
    }

    public getNextSlotUnlockCost(): number {
        return BALANCE.slotUnlockBaseCost + this.unlockedExtraSlotsCount * 25;
    }

    public getForgeTurretUpgradeCost(): number {
        return 75 + this.forgeTurretDamageLevel * 60;
    }
}
