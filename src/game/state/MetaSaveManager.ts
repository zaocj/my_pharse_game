import { META_UPGRADES } from '../config/gameData';

export interface MetaSaveData {
    bestWave: number;
    bankedGold: number;
    muted: boolean;
    locale: 'en' | 'zh';
    talents: {
        startingGold: number;
        heroMight: number;
        wallArmor: number;
    };
}

const STORAGE_KEY = 'bastion_and_beyond_save_v1';

const DEFAULT_SAVE: MetaSaveData = {
    bestWave: 0,
    bankedGold: 0,
    muted: false,
    locale: 'en',
    talents: {
        startingGold: 0,
        heroMight: 0,
        wallArmor: 0,
    },
};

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
            const raw = window.localStorage.getItem(STORAGE_KEY);
            if (!raw) return structuredClone(DEFAULT_SAVE);
            const parsed = JSON.parse(raw) as Partial<MetaSaveData>;
            return {
                bestWave: typeof parsed.bestWave === 'number' ? Math.max(0, Math.floor(parsed.bestWave)) : 0,
                bankedGold: typeof parsed.bankedGold === 'number' ? Math.max(0, Math.floor(parsed.bankedGold)) : 0,
                muted: Boolean(parsed.muted),
                locale: parsed.locale === 'zh' ? 'zh' : 'en',
                talents: {
                    startingGold: Math.max(0, Math.min(5, Math.floor(parsed.talents?.startingGold ?? 0))),
                    heroMight: Math.max(0, Math.min(5, Math.floor(parsed.talents?.heroMight ?? 0))),
                    wallArmor: Math.max(0, Math.min(5, Math.floor(parsed.talents?.wallArmor ?? 0))),
                },
            };
        } catch {
            return structuredClone(DEFAULT_SAVE);
        }
    }

    private persist(): void {
        try {
            window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
        } catch {
            // Ignore quota/private-mode storage errors
        }
    }

    public getData(): MetaSaveData {
        return {
            bestWave: this.data.bestWave,
            bankedGold: this.data.bankedGold,
            muted: this.data.muted,
            locale: this.data.locale,
            talents: { ...this.data.talents },
        };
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

    public recordRunResult(waveReached: number, runGoldEarned: number): { isNewBest: boolean; bankedAdded: number } {
        const isNewBest = waveReached > this.data.bestWave;
        if (isNewBest) {
            this.data.bestWave = waveReached;
        }
        const bankedAdded = Math.max(15, Math.floor(runGoldEarned * 0.45) + waveReached * 10);
        this.data.bankedGold += bankedAdded;
        this.persist();
        return { isNewBest, bankedAdded };
    }

    public getUpgradeCost(id: keyof MetaSaveData['talents']): number {
        const def = META_UPGRADES.find((u) => u.id === id);
        if (!def) return 9999;
        const level = this.data.talents[id];
        if (level >= def.maxLevel) return 0;
        return def.baseCost + level * def.costStep;
    }

    public purchaseUpgrade(id: keyof MetaSaveData['talents']): boolean {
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
