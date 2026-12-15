import { BALANCE } from '../config/constants';
import { EliteAffix, isEliteAffix } from '../config/eliteAffixes';
import { EnemyType, META_UPGRADES, metaUpgradeCost } from '../config/gameData';
import { clampHeat, MAX_HEAT } from '../systems/HeatLevels';
import { HERO_DEFS, HeroId, isHeroId } from '../config/heroes';
import { platformStorage } from '../platform/CrazyGames';

export interface MetaSaveData {
    bestWave: number;
    bankedGold: number;
    muted: boolean;
    /** 0..1 */
    musicVolume: number;
    /** 0..1 */
    sfxVolume: number;
    /** Turns off camera shake and hit-stop freezes */
    reduceShake: boolean;
    /** First-run tutorial finished or skipped (Settings can reset it) */
    tutorialDone: boolean;
    locale: 'en' | 'zh';
    seenEnemies: EnemyType[];
    /** Elite affixes the player has met (first sighting shows a tip) */
    seenAffixes: EliteAffix[];
    /** Number of runs that reached the victory wave */
    victories: number;
    /** Highest Beacon Level the player may choose (0 = none yet; the first victory unlocks 1) */
    heatUnlocked: number;
    /** Beacon Level chosen for the next run (always <= heatUnlocked) */
    heatSelected: number;
    /** Heroes bought with banked gold (the Ranger is always included) */
    heroesUnlocked: HeroId[];
    /** Hero for the next run (always unlocked) */
    heroSelected: HeroId;
    /** Best wave reached with each hero */
    heroBestWave: Partial<Record<HeroId, number>>;
    /** Local YYYY-MM-DD when the daily supply bonus was last claimed */
    lastDailyClaimDay: string;
    /** Consecutive days the daily supply bonus has been claimed */
    dailyStreak: number;
    talents: {
        startingGold: number;
        heroMight: number;
        wallArmor: number;
        extraSlot: number;
        heroVitality: number;
        scholar: number;
        turretMight: number;
        extraReroll: number;
    };
}

type TalentId = keyof MetaSaveData['talents'];

const STORAGE_KEY = 'bastion_and_beyond_save_v1';
/** Pre-save-field coach flag (f4d29fa); a player who finished/hid the old coach counts as done */
const LEGACY_COACH_KEY = 'bastion_and_beyond_coach_v1';

function legacyCoachDone(): boolean {
    try {
        return window.localStorage.getItem(LEGACY_COACH_KEY) === 'done';
    } catch {
        return false;
    }
}

const DEFAULT_SAVE: MetaSaveData = {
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

const DAILY_REWARDS: readonly number[] = [50, 80, 110, 140, 175];

function localDayKey(date: Date): string {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function clampVolume(raw: unknown, fallback: number): number {
    if (typeof raw !== 'number' || !Number.isFinite(raw)) return fallback;
    return Math.max(0, Math.min(1, raw));
}

function clampTalent(id: TalentId, raw: unknown): number {
    const max = META_UPGRADES.find((u) => u.id === id)?.maxLevel ?? 0;
    const n = typeof raw === 'number' && Number.isFinite(raw) ? Math.floor(raw) : 0;
    return Math.max(0, Math.min(max, n));
}

export class MetaSaveManager {
    private static instance: MetaSaveManager | null = null;
    private data: MetaSaveData;

    private constructor() {
        this.data = this.load();
    }

    public static getInstance(): MetaSaveManager {
        if (!MetaSaveManager.instance) {
            MetaSaveManager.instance = new MetaSaveManager();
        }
        return MetaSaveManager.instance;
    }

    private load(): MetaSaveData {
        try {
            const raw = platformStorage.getItem(STORAGE_KEY);
            // First run is always English (jack's call, even when the CrazyGames SDK reports another language)
            if (!raw) return structuredClone(DEFAULT_SAVE);
            const parsed = JSON.parse(raw) as Partial<MetaSaveData>;
            const victories =
                typeof parsed.victories === 'number' ? Math.max(0, Math.floor(parsed.victories)) : 0;
            // Saves from before Beacon Levels: an earlier victory already unlocks level 1
            const heatUnlocked =
                typeof parsed.heatUnlocked === 'number' ? clampHeat(parsed.heatUnlocked) : victories > 0 ? 1 : 0;
            const heatSelected = Math.min(
                heatUnlocked,
                typeof parsed.heatSelected === 'number' ? clampHeat(parsed.heatSelected) : 0
            );
            const heroesUnlocked: HeroId[] = ['ranger'];
            if (Array.isArray(parsed.heroesUnlocked)) {
                for (const h of parsed.heroesUnlocked) if (isHeroId(h) && !heroesUnlocked.includes(h)) heroesUnlocked.push(h);
            }
            const heroSelected: HeroId =
                isHeroId(parsed.heroSelected) && heroesUnlocked.includes(parsed.heroSelected) ? parsed.heroSelected : 'ranger';
            const heroBestWave: Partial<Record<HeroId, number>> = {};
            if (parsed.heroBestWave && typeof parsed.heroBestWave === 'object') {
                for (const [k, v] of Object.entries(parsed.heroBestWave)) {
                    if (isHeroId(k) && typeof v === 'number' && Number.isFinite(v)) heroBestWave[k] = Math.max(0, Math.floor(v));
                }
            }
            const lastDailyClaimDay = typeof parsed.lastDailyClaimDay === 'string' ? parsed.lastDailyClaimDay : '';
            const dailyStreak =
                typeof parsed.dailyStreak === 'number' && Number.isFinite(parsed.dailyStreak)
                    ? Math.max(0, Math.floor(parsed.dailyStreak))
                    : 0;
            return {
                bestWave: typeof parsed.bestWave === 'number' ? Math.max(0, Math.floor(parsed.bestWave)) : 0,
                bankedGold: typeof parsed.bankedGold === 'number' ? Math.max(0, Math.floor(parsed.bankedGold)) : 0,
                muted: Boolean(parsed.muted),
                musicVolume: clampVolume(parsed.musicVolume, DEFAULT_SAVE.musicVolume),
                sfxVolume: clampVolume(parsed.sfxVolume, DEFAULT_SAVE.sfxVolume),
                reduceShake: Boolean(parsed.reduceShake),
                // Saves from before this field: returning players (or anyone who closed the old coach) skip it
                tutorialDone:
                    typeof parsed.tutorialDone === 'boolean'
                        ? parsed.tutorialDone
                        : legacyCoachDone() || (typeof parsed.bestWave === 'number' && parsed.bestWave > 0),
                locale: parsed.locale === 'zh' ? 'zh' : 'en',
                seenEnemies: Array.isArray(parsed.seenEnemies)
                    ? parsed.seenEnemies.filter((v): v is EnemyType => typeof v === 'string')
                    : [],
                seenAffixes: Array.isArray(parsed.seenAffixes) ? parsed.seenAffixes.filter(isEliteAffix) : [],
                victories,
                heatUnlocked,
                heatSelected,
                heroesUnlocked,
                heroSelected,
                heroBestWave,
                lastDailyClaimDay,
                dailyStreak,
                talents: {
                    startingGold: clampTalent('startingGold', parsed.talents?.startingGold),
                    heroMight: clampTalent('heroMight', parsed.talents?.heroMight),
                    wallArmor: clampTalent('wallArmor', parsed.talents?.wallArmor),
                    extraSlot: clampTalent('extraSlot', parsed.talents?.extraSlot),
                    heroVitality: clampTalent('heroVitality', parsed.talents?.heroVitality),
                    scholar: clampTalent('scholar', parsed.talents?.scholar),
                    turretMight: clampTalent('turretMight', parsed.talents?.turretMight),
                    extraReroll: clampTalent('extraReroll', parsed.talents?.extraReroll),
                },
            };
        } catch {
            return structuredClone(DEFAULT_SAVE);
        }
    }

    private persist(): void {
        try {
            platformStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
        } catch {
            // Ignore quota/private-mode storage errors
        }
    }

    public getData(): MetaSaveData {
        return {
            bestWave: this.data.bestWave,
            bankedGold: this.data.bankedGold,
            muted: this.data.muted,
            musicVolume: this.data.musicVolume,
            sfxVolume: this.data.sfxVolume,
            reduceShake: this.data.reduceShake,
            tutorialDone: this.data.tutorialDone,
            locale: this.data.locale,
            seenEnemies: [...this.data.seenEnemies],
            seenAffixes: [...this.data.seenAffixes],
            victories: this.data.victories,
            heatUnlocked: this.data.heatUnlocked,
            heatSelected: this.data.heatSelected,
            heroesUnlocked: [...this.data.heroesUnlocked],
            heroSelected: this.data.heroSelected,
            heroBestWave: { ...this.data.heroBestWave },
            lastDailyClaimDay: this.data.lastDailyClaimDay,
            dailyStreak: this.data.dailyStreak,
            talents: { ...this.data.talents },
        };
    }

    public hasSeenEnemy(type: EnemyType): boolean {
        return this.data.seenEnemies.includes(type);
    }

    /** Marks an enemy type as seen and returns true if this was the first time ever. */
    public markEnemySeen(type: EnemyType): boolean {
        if (this.data.seenEnemies.includes(type)) return false;
        this.data.seenEnemies.push(type);
        this.persist();
        return true;
    }

    /** Marks an elite affix as seen and returns true if this was the first time ever. */
    public markAffixSeen(affix: EliteAffix): boolean {
        if (this.data.seenAffixes.includes(affix)) return false;
        this.data.seenAffixes.push(affix);
        this.persist();
        return true;
    }

    public getLocale(): 'en' | 'zh' {
        return this.data.locale;
    }

    public setLocale(locale: 'en' | 'zh'): void {
        this.data.locale = locale;
        this.persist();
    }

    public isMuted(): boolean {
        return this.data.muted;
    }

    public setMuted(muted: boolean): void {
        this.data.muted = muted;
        this.persist();
    }

    public getMusicVolume(): number {
        return this.data.musicVolume;
    }

    public getSfxVolume(): number {
        return this.data.sfxVolume;
    }

    public isReduceShake(): boolean {
        return this.data.reduceShake;
    }

    /** Volume setters apply at once; pass persist=false while a slider is being dragged */
    public setMusicVolume(v: number, persist = true): void {
        this.data.musicVolume = clampVolume(v, this.data.musicVolume);
        if (persist) this.persist();
    }

    public setSfxVolume(v: number, persist = true): void {
        this.data.sfxVolume = clampVolume(v, this.data.sfxVolume);
        if (persist) this.persist();
    }

    public setReduceShake(on: boolean): void {
        this.data.reduceShake = on;
        this.persist();
    }

    public isTutorialDone(): boolean {
        return this.data.tutorialDone;
    }

    /** true = finished/skipped; false = show the first-run tutorial again on the next wave-1 run */
    public setTutorialDone(done: boolean): void {
        this.data.tutorialDone = done;
        this.persist();
    }

    /** Banked-gold reward for a run's totals (before subtracting anything already paid out mid-run). */
    public static runBankReward(waveReached: number, runGoldEarned: number, bankMult = 1): number {
        const base = Math.max(15, Math.floor(runGoldEarned * BALANCE.bankGoldRate) + waveReached * 10);
        return Math.floor(base * bankMult);
    }

    /** Chooses the Beacon Level for the next run (clamped to what's unlocked). */
    public setHeatSelected(level: number): void {
        this.data.heatSelected = Math.min(this.data.heatUnlocked, clampHeat(level));
        this.persist();
    }

    /**
     * Settles a run into the bank. `alreadyBanked` is what this run already paid out at an earlier
     * settlement (victory, then continuing in endless mode), so the same gold is never banked twice.
     */
    public recordRunResult(
        waveReached: number,
        runGoldEarned: number,
        alreadyBanked = 0,
        bankMult = 1
    ): { isNewBest: boolean; bankedAdded: number } {
        const isNewBest = waveReached > this.data.bestWave;
        if (isNewBest) {
            this.data.bestWave = waveReached;
        }
        const bankedAdded = Math.max(0, MetaSaveManager.runBankReward(waveReached, runGoldEarned, bankMult) - alreadyBanked);
        this.data.bankedGold += bankedAdded;
        this.persist();
        return { isNewBest, bankedAdded };
    }

    /** Adds extra banked gold (e.g. from a settlement rewarded-ad bonus). */
    public addBankedGold(amount: number): void {
        const extra = Math.max(0, Math.floor(amount));
        if (extra <= 0) return;
        this.data.bankedGold += extra;
        this.persist();
    }

    /** Returns today's daily supply claim status and tomorrow's D1 return reward preview. */
    public getDailyStatus(now = new Date()): {
        claimable: boolean;
        reward: number;
        streak: number;
        tomorrowReward: number;
    } {
        const today = localDayKey(now);
        const claimedToday = this.data.lastDailyClaimDay === today;
        if (claimedToday) {
            const streak = Math.max(1, this.data.dailyStreak);
            const tomorrowStreak = Math.min(DAILY_REWARDS.length, streak + 1);
            const tomorrowReward = DAILY_REWARDS[tomorrowStreak - 1];
            return { claimable: false, reward: tomorrowReward, streak, tomorrowReward };
        }
        const yesterday = localDayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
        const nextStreak =
            this.data.lastDailyClaimDay === yesterday ? Math.min(DAILY_REWARDS.length, this.data.dailyStreak + 1) : 1;
        const reward = DAILY_REWARDS[nextStreak - 1];
        const tomorrowStreak = Math.min(DAILY_REWARDS.length, nextStreak + 1);
        return {
            claimable: true,
            reward,
            streak: nextStreak,
            tomorrowReward: DAILY_REWARDS[tomorrowStreak - 1],
        };
    }

    /** Claims today's daily supply bonus if unclaimed; returns `{ claimed, reward, streak }`. */
    public claimDailyBonus(now = new Date()): { claimed: boolean; reward: number; streak: number } {
        const status = this.getDailyStatus(now);
        if (!status.claimable) return { claimed: false, reward: 0, streak: status.streak };
        this.data.lastDailyClaimDay = localDayKey(now);
        this.data.dailyStreak = status.streak;
        this.data.bankedGold += status.reward;
        this.persist();
        return { claimed: true, reward: status.reward, streak: status.streak };
    }

    /**
     * Records a victory at Beacon Level `heat`, pays the victory bonus into the bank, and unlocks the next
     * Beacon Level when this was the highest one unlocked. Returns the newly unlocked level, or 0.
     */
    public recordVictory(bonus: number, heat = 0): number {
        this.data.victories += 1;
        this.data.bankedGold += bonus;
        let unlocked = 0;
        if (heat >= this.data.heatUnlocked && this.data.heatUnlocked < MAX_HEAT) {
            this.data.heatUnlocked += 1;
            unlocked = this.data.heatUnlocked;
        }
        this.persist();
        return unlocked;
    }

    // ---------- Heroes ----------

    public isHeroUnlocked(id: HeroId): boolean {
        return this.data.heroesUnlocked.includes(id);
    }

    public getSelectedHero(): HeroId {
        return this.data.heroSelected;
    }

    /** Spends banked gold on a hero. Returns false if already owned or too poor. */
    public unlockHero(id: HeroId): boolean {
        if (this.isHeroUnlocked(id)) return false;
        const cost = HERO_DEFS[id].unlockCost;
        if (this.data.bankedGold < cost) return false;
        this.data.bankedGold -= cost;
        this.data.heroesUnlocked.push(id);
        this.data.heroSelected = id;
        this.persist();
        return true;
    }

    public selectHero(id: HeroId): boolean {
        if (!this.isHeroUnlocked(id)) return false;
        this.data.heroSelected = id;
        this.persist();
        return true;
    }

    public recordHeroWave(id: HeroId, wave: number): void {
        if (wave <= (this.data.heroBestWave[id] ?? 0)) return;
        this.data.heroBestWave[id] = wave;
        this.persist();
    }

    public getUpgradeCost(id: TalentId): number {
        const def = META_UPGRADES.find((u) => u.id === id);
        if (!def) return 9999;
        const level = this.data.talents[id];
        if (level >= def.maxLevel) return 0;
        return metaUpgradeCost(def, level);
    }

    public purchaseUpgrade(id: TalentId): boolean {
        const def = META_UPGRADES.find((u) => u.id === id);
        if (!def) return false;
        const level = this.data.talents[id];
        if (level >= def.maxLevel) return false;
        const cost = this.getUpgradeCost(id);
        if (this.data.bankedGold < cost) return false;
        this.data.bankedGold -= cost;
        this.data.talents[id] = level + 1;
        this.persist();
        return true;
    }
}
