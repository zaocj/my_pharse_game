/**
 * Per-run balance log: what happened in each wave, which cards were taken, how the run ended.
 * Recorded every run (cheap), kept for the last MAX_RUNS runs in localStorage, and exported as JSON
 * from the pause / settlement screens in dev builds (or with ?log in the URL) for number tuning.
 */

import type { DamageTotals } from './DamageStats';

export const RUN_LOG_STORAGE_KEY = 'bastion_and_beyond_runlogs_v1';
export const RUN_LOG_VERSION = 1;
const MAX_RUNS = 30;

export interface RunSnapshot {
    wave: number;
    gold: number;
    goldEarned: number;
    kills: number;
    level: number;
    citadelHp: number;
    citadelMaxHp: number;
    wallsIntact: number;
    wallsTotal: number;
    /** Sum of wall HP / sum of wall max HP, 0..1 */
    wallHpRatio: number;
    /** e.g. ["archer3", "frost2", "mortar3+1"] */
    turrets: string[];
    cardsTotal: number;
    /** Effective enemy damage dealt so far, grouped by source */
    damageBySource?: DamageTotals;
}

export interface WaveLog {
    wave: number;
    /** Run time (seconds of game time) when the wave started */
    startSec: number;
    durationSec: number;
    citadelHpStart: number;
    citadelHpEnd: number;
    /** Lowest Citadel HP seen during the wave */
    citadelHpMin: number;
    citadelMaxHp: number;
    wallsIntactStart: number;
    wallsIntactEnd: number;
    wallHpRatioEnd: number;
    goldStart: number;
    goldEnd: number;
    goldEarned: number;
    /** Gold earned after the wave ended and before the next began (leftover pickups, chapter bonus, early-call bonus) */
    goldEarnedAfter?: number;
    kills: number;
    heroDeaths: number;
    levelEnd: number;
    turretsEnd: string[];
    /** Cards picked during the wave, plus level-ups resolved right after it */
    cardsPicked: string[];
}

export interface CardPickLog {
    wave: number;
    sec: number;
    id: string;
    rarity: string;
    source: string;
    offered: string[];
}

export type RunResult = 'victory' | 'defeat' | 'quit';

export interface RunLogData {
    version: number;
    id: string;
    startedAt: string;
    heat: number;
    startWave: number;
    /** Hero played this run (missing in logs from before multiple heroes = ranger) */
    hero?: string;
    talents: Record<string, number>;
    waves: WaveLog[];
    cards: CardPickLog[];
    /** Reached the victory wave (the run may continue into endless afterwards) */
    victoryAtSec: number | null;
    result: RunResult | null;
    endedAt: string | null;
    totalSec: number;
    final: RunSnapshot | null;
}

interface OpenWave {
    start: RunSnapshot;
    startSec: number;
    citadelHpMin: number;
    heroDeaths: number;
    cards: string[];
}

export class RunLog {
    private static current: RunLog | null = null;

    public readonly data: RunLogData;
    private open: OpenWave | null = null;
    /** Last finished wave, which collects what happens between waves */
    private lastClosed: { log: WaveLog; goldEarnedAtEnd: number } | null = null;
    private heroWasDead = false;
    private storage: Storage | null;

    constructor(opts: { heat: number; startWave: number; talents: Record<string, number>; hero?: string }, storage: Storage | null = safeStorage(), now = new Date()) {
        this.storage = storage;
        this.data = {
            version: RUN_LOG_VERSION,
            id: `${now.getTime().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`,
            startedAt: now.toISOString(),
            heat: opts.heat,
            startWave: opts.startWave,
            hero: opts.hero,
            talents: { ...opts.talents },
            waves: [],
            cards: [],
            victoryAtSec: null,
            result: null,
            endedAt: null,
            totalSec: 0,
            final: null,
        };
        RunLog.current = this;
    }

    static getCurrent(): RunLog | null {
        return RunLog.current;
    }

    /** Call once per simulated frame with game-time dt. */
    tick(dt: number, citadelHp: number, heroDead: boolean): void {
        this.data.totalSec += dt;
        if (this.open) {
            this.open.citadelHpMin = Math.min(this.open.citadelHpMin, citadelHp);
            if (heroDead && !this.heroWasDead) this.open.heroDeaths += 1;
        }
        this.heroWasDead = heroDead;
    }

    /** Credits between-wave gold to the wave that just ended. */
    private settleBetween(s: RunSnapshot): void {
        if (!this.lastClosed) return;
        this.lastClosed.log.goldEarnedAfter = s.goldEarned - this.lastClosed.goldEarnedAtEnd;
    }

    beginWave(s: RunSnapshot): void {
        if (this.open) this.endWave(s);
        this.settleBetween(s);
        this.lastClosed = null;
        this.open = { start: s, startSec: this.data.totalSec, citadelHpMin: s.citadelHp, heroDeaths: 0, cards: [] };
    }

    endWave(s: RunSnapshot): void {
        const o = this.open;
        if (!o) return;
        this.open = null;
        const log: WaveLog = {
            wave: o.start.wave,
            startSec: round1(o.startSec),
            durationSec: round1(this.data.totalSec - o.startSec),
            citadelHpStart: Math.round(o.start.citadelHp),
            citadelHpEnd: Math.round(s.citadelHp),
            citadelHpMin: Math.round(Math.min(o.citadelHpMin, s.citadelHp)),
            citadelMaxHp: s.citadelMaxHp,
            wallsIntactStart: o.start.wallsIntact,
            wallsIntactEnd: s.wallsIntact,
            wallHpRatioEnd: round2(s.wallHpRatio),
            goldStart: o.start.gold,
            goldEnd: s.gold,
            goldEarned: s.goldEarned - o.start.goldEarned,
            kills: s.kills - o.start.kills,
            heroDeaths: o.heroDeaths,
            levelEnd: s.level,
            turretsEnd: [...s.turrets],
            cardsPicked: [...o.cards],
        };
        this.data.waves.push(log);
        this.lastClosed = { log, goldEarnedAtEnd: s.goldEarned };
    }

    recordCard(wave: number, id: string, rarity: string, source: string, offered: string[]): void {
        this.data.cards.push({ wave, sec: round1(this.data.totalSec), id, rarity, source, offered: [...offered] });
        if (this.open) this.open.cards.push(id);
        else if (this.lastClosed) this.lastClosed.log.cardsPicked.push(id);
    }

    recordVictory(): void {
        if (this.data.victoryAtSec === null) this.data.victoryAtSec = round1(this.data.totalSec);
        this.save();
    }

    finish(result: RunResult, s: RunSnapshot): void {
        if (this.open) this.endWave(s);
        this.settleBetween(s);
        this.data.result = result;
        this.data.endedAt = new Date().toISOString();
        this.data.totalSec = round1(this.data.totalSec);
        this.data.final = s;
        this.save();
    }

    /** Upsert this run into the stored list (newest last, capped). */
    save(): void {
        if (!this.storage) return;
        const runs = loadRunLogs(this.storage).filter((r) => r.id !== this.data.id);
        runs.push(JSON.parse(JSON.stringify(this.data)) as RunLogData);
        while (runs.length > MAX_RUNS) runs.shift();
        try {
            this.storage.setItem(RUN_LOG_STORAGE_KEY, JSON.stringify(runs));
        } catch {
            // storage full or blocked: logging must never break the game
        }
    }
}

export function loadRunLogs(storage: Storage | null = safeStorage()): RunLogData[] {
    if (!storage) return [];
    try {
        const raw = storage.getItem(RUN_LOG_STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? (parsed as RunLogData[]) : [];
    } catch {
        return [];
    }
}

/** Export is shown in dev builds, or in any build opened with ?log in the URL. */
export function isRunLogExportEnabled(): boolean {
    try {
        if (import.meta.env?.DEV) return true;
        return new URLSearchParams(window.location.search).has('log');
    } catch {
        return false;
    }
}

/** Saves the run in progress, then downloads every stored run as one JSON file. */
export function downloadRunLogs(): void {
    RunLog.getCurrent()?.save();
    const runs = loadRunLogs();
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), runs }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
    a.href = url;
    a.download = `bastion-runlogs-${stamp}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function safeStorage(): Storage | null {
    try {
        return typeof localStorage !== 'undefined' ? localStorage : null;
    } catch {
        return null;
    }
}

function round1(n: number): number {
    return Math.round(n * 10) / 10;
}

function round2(n: number): number {
    return Math.round(n * 100) / 100;
}
