import { describe, expect, it } from 'vitest';
import { loadRunLogs, RunLog, RunSnapshot } from '../RunLog';

class MemoryStorage {
    private m = new Map<string, string>();
    get length() {
        return this.m.size;
    }
    clear() {
        this.m.clear();
    }
    getItem(k: string) {
        return this.m.get(k) ?? null;
    }
    key(i: number) {
        return [...this.m.keys()][i] ?? null;
    }
    removeItem(k: string) {
        this.m.delete(k);
    }
    setItem(k: string, v: string) {
        this.m.set(k, v);
    }
}

function snap(over: Partial<RunSnapshot> = {}): RunSnapshot {
    return {
        wave: 1,
        gold: 100,
        goldEarned: 0,
        kills: 0,
        level: 1,
        citadelHp: 500,
        citadelMaxHp: 500,
        wallsIntact: 6,
        wallsTotal: 6,
        wallHpRatio: 1,
        turrets: [],
        cardsTotal: 0,
        ...over,
    };
}

describe('RunLog', () => {
    it('records a wave with duration, lowest Citadel HP, hero deaths and cards', () => {
        const storage = new MemoryStorage() as unknown as Storage;
        const log = new RunLog({ heat: 2, startWave: 1, talents: { treasury: 1 } }, storage);
        log.beginWave(snap());
        log.tick(5, 420, false);
        log.tick(5, 380, true);
        log.tick(5, 390, false);
        log.recordCard(1, 'rapid_fire', 'common', 'level', ['rapid_fire', 'war_chest', 'piercing_arrows']);
        log.tick(5, 400, true);
        log.endWave(snap({ citadelHp: 400, gold: 160, goldEarned: 90, kills: 12, level: 2, turrets: ['archer2'] }));

        const w = log.data.waves[0];
        expect(w.durationSec).toBe(20);
        expect(w.citadelHpMin).toBe(380);
        expect(w.citadelHpEnd).toBe(400);
        expect(w.heroDeaths).toBe(2);
        expect(w.goldEarned).toBe(90);
        expect(w.kills).toBe(12);
        expect(w.cardsPicked).toEqual(['rapid_fire']);
        expect(log.data.cards[0].offered).toHaveLength(3);
    });

    it('credits between-wave gold and level-up cards to the wave that just ended', () => {
        const log = new RunLog({ heat: 0, startWave: 1, talents: {} }, new MemoryStorage() as unknown as Storage);
        log.beginWave(snap({ wave: 1 }));
        log.endWave(snap({ wave: 1, goldEarned: 50 }));
        log.recordCard(1, 'rapid_fire', 'common', 'level', ['rapid_fire']);
        log.beginWave(snap({ wave: 2, goldEarned: 80 }));
        log.endWave(snap({ wave: 2, goldEarned: 120 }));
        log.finish('quit', snap({ wave: 2, goldEarned: 125 }));
        expect(log.data.waves[0].goldEarnedAfter).toBe(30);
        expect(log.data.waves[0].cardsPicked).toEqual(['rapid_fire']);
        expect(log.data.waves[1].goldEarned).toBe(40);
        expect(log.data.waves[1].goldEarnedAfter).toBe(5);
    });

    it('closes the open wave and saves on finish, keeping the stored list capped', () => {
        const storage = new MemoryStorage() as unknown as Storage;
        for (let i = 0; i < 35; i++) {
            const log = new RunLog({ heat: 0, startWave: 1, talents: {} }, storage);
            log.beginWave(snap());
            log.tick(3, 500, false);
            log.finish('defeat', snap({ citadelHp: 0 }));
        }
        const runs = loadRunLogs(storage);
        expect(runs).toHaveLength(30);
        expect(runs[29].result).toBe('defeat');
        expect(runs[29].waves).toHaveLength(1);
        expect(runs[29].final?.citadelHp).toBe(0);
    });
});
