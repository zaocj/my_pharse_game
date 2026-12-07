import Phaser from 'phaser';
import { BALANCE, FRONTS, MAP, Side } from '../config/constants';
import { EnemyType } from '../config/gameData';
import { Enemy } from '../entities/Enemy';
import { SoundSynth } from '../audio/SoundSynth';

export type WavePattern = 'right' | 'left' | 'split' | 'pincer';
export type WaveDirectionSummary = 'left' | 'right' | 'both';

export interface WavePlan {
    waveNumber: number;
    pattern: WavePattern;
    leftRatio: number;
    leftCount: number;
    rightCount: number;
}

interface SpawnEntry {
    type: EnemyType;
    side: Side;
    isElite: boolean;
    delay: number;
}

export interface WaveHudSnapshot {
    wave: number;
    isWaveActive: boolean;
    remaining: number;
    total: number;
    intermissionTimer: number;
    earlyBonusGold: number;
    activeDirection: WaveDirectionSummary;
    nextDirection: WaveDirectionSummary;
    warningVisible: boolean;
    warningLeftCount: number;
    warningRightCount: number;
}

export function planDirectionSummary(plan: WavePlan): WaveDirectionSummary {
    if (plan.leftCount > 0 && plan.rightCount > 0) return 'both';
    return plan.leftCount > 0 ? 'left' : 'right';
}

export class WaveManager {
    private scene: Phaser.Scene;
    private sound = SoundSynth.getInstance();

    public currentWave = 0;
    public isWaveActive = false;
    public intermissionTimer = 5.0; // Brief opening prep before Wave 1
    public totalInWave = 0;

    private spawnQueue: SpawnEntry[] = [];
    private spawnTimer = 0;
    private postStartWarningTimer = 0;

    private activePlan: WavePlan;
    private nextPlan: WavePlan;
    private nextQueue: SpawnEntry[] = [];

    private lastSingleSide: Side | null = null;
    private consecutiveSingleCount = 0;

    constructor(scene: Phaser.Scene) {
        this.scene = scene;
        const first = this.prepareWave(1);
        this.nextPlan = first.plan;
        this.nextQueue = first.queue;
        this.activePlan = first.plan;
    }

    public getEarlyBonusGold(): number {
        if (this.isWaveActive || this.intermissionTimer <= 0.5) return 0;
        return Math.max(8, Math.round(BALANCE.earlyWaveBonusBase + this.intermissionTimer * 1.5));
    }

    public triggerNextWaveEarly(): number {
        if (this.isWaveActive) return 0;
        const bonus = this.getEarlyBonusGold();
        this.startNextWave();
        return bonus;
    }

    public startNextWave(): void {
        this.currentWave = this.nextPlan.waveNumber;
        this.activePlan = this.nextPlan;
        this.spawnQueue = this.nextQueue;
        this.totalInWave = this.spawnQueue.length;
        this.isWaveActive = true;
        this.intermissionTimer = 0;
        this.spawnTimer = 0.2;
        this.postStartWarningTimer = BALANCE.waveWarningPostStartSeconds;

        // Play directional stereo-panned wave horn
        const dir = planDirectionSummary(this.activePlan);
        const pan = dir === 'left' ? -0.6 : dir === 'right' ? 0.6 : 0;
        this.sound.play('wave', pan);

        // Pre-plan upcoming wave immediately so HUD & edge arrows always know what's next
        const upcoming = this.prepareWave(this.currentWave + 1);
        this.nextPlan = upcoming.plan;
        this.nextQueue = upcoming.queue;
    }

    public update(dt: number, aliveEnemies: number, onSpawn: (enemy: Enemy) => void): void {
        if (!this.isWaveActive) {
            this.intermissionTimer = Math.max(0, this.intermissionTimer - dt);
            if (this.intermissionTimer <= 0) {
                this.startNextWave();
            }
            return;
        }

        if (this.postStartWarningTimer > 0) {
            this.postStartWarningTimer = Math.max(0, this.postStartWarningTimer - dt);
        }

        if (this.spawnQueue.length > 0) {
            this.spawnTimer -= dt;
            if (this.spawnTimer <= 0) {
                const entry = this.spawnQueue.shift()!;
                const front = FRONTS[entry.side];
                const sx = Phaser.Math.Between(front.spawnMinX, front.spawnMaxX);
                const sy = Phaser.Math.Between(MAP.playTopY + 34, MAP.playBottomY - 34);
                const enemy = new Enemy(this.scene, entry.type, entry.side, sx, sy, this.currentWave, entry.isElite);
                onSpawn(enemy);
                this.spawnTimer = this.spawnQueue.length > 0 ? this.spawnQueue[0].delay : 0;
            }
        } else if (aliveEnemies === 0) {
            // Wave cleared!
            this.isWaveActive = false;
            this.postStartWarningTimer = 0;
            this.intermissionTimer = BALANCE.waveIntermissionSeconds;
        }
    }

    public getSnapshot(aliveEnemies: number): WaveHudSnapshot {
        const warningVisible = !this.isWaveActive || this.postStartWarningTimer > 0;
        const warningPlan = this.isWaveActive ? this.activePlan : this.nextPlan;

        return {
            wave: Math.max(1, this.currentWave),
            isWaveActive: this.isWaveActive,
            remaining: this.spawnQueue.length + aliveEnemies,
            total: Math.max(1, this.totalInWave),
            intermissionTimer: this.intermissionTimer,
            earlyBonusGold: this.getEarlyBonusGold(),
            activeDirection: planDirectionSummary(this.activePlan),
            nextDirection: planDirectionSummary(this.nextPlan),
            warningVisible,
            warningLeftCount: warningVisible ? warningPlan.leftCount : 0,
            warningRightCount: warningVisible ? warningPlan.rightCount : 0,
        };
    }

    private decidePattern(wave: number): { pattern: WavePattern; leftRatio: number } {
        // Waves 1–3: right-only tutorial cadence
        if (wave <= 3) {
            this.lastSingleSide = 'right';
            this.consecutiveSingleCount = wave;
            return { pattern: 'right', leftRatio: 0 };
        }
        // Wave 4: first left-side assault
        if (wave === 4) {
            this.lastSingleSide = 'left';
            this.consecutiveSingleCount = 1;
            return { pattern: 'left', leftRatio: 1 };
        }
        // Every 5th wave (5, 10, 15...): balanced two-sided pincer
        if (wave % 5 === 0) {
            this.lastSingleSide = null;
            this.consecutiveSingleCount = 0;
            return { pattern: 'pincer', leftRatio: 0.5 };
        }

        // Wave 6+ (non-5th): random among right / left / split(60/40), max 2 consecutive from same single side
        const candidates: ('right' | 'left' | 'split')[] = ['right', 'left', 'split'];
        const filtered = candidates.filter((p) => {
            if (p === 'left' && this.lastSingleSide === 'left' && this.consecutiveSingleCount >= 2) return false;
            if (p === 'right' && this.lastSingleSide === 'right' && this.consecutiveSingleCount >= 2) return false;
            return true;
        });

        const picked = filtered[Math.floor(Math.random() * filtered.length)];
        if (picked === 'split') {
            this.lastSingleSide = null;
            this.consecutiveSingleCount = 0;
            return { pattern: 'split', leftRatio: Math.random() < 0.5 ? 0.6 : 0.4 };
        }

        if (this.lastSingleSide === picked) {
            this.consecutiveSingleCount += 1;
        } else {
            this.lastSingleSide = picked;
            this.consecutiveSingleCount = 1;
        }
        return { pattern: picked, leftRatio: picked === 'left' ? 1 : 0 };
    }

    private prepareWave(wave: number): { plan: WavePlan; queue: SpawnEntry[] } {
        const { pattern, leftRatio } = this.decidePattern(wave);
        const queue = this.buildWaveQueue(wave, pattern, leftRatio);

        let leftCount = 0;
        let rightCount = 0;
        for (const entry of queue) {
            if (entry.side === 'left') leftCount += 1;
            else rightCount += 1;
        }

        return {
            plan: {
                waveNumber: wave,
                pattern,
                leftRatio,
                leftCount,
                rightCount,
            },
            queue,
        };
    }

    private buildWaveQueue(wave: number, pattern: WavePattern, leftRatio: number): SpawnEntry[] {
        const list: SpawnEntry[] = [];
        const baseCount = 6 + wave * 3;
        const baseInterval = Math.max(0.38, 1.05 - wave * 0.055) * BALANCE.twoSidedSpawnDelayMult;
        const eliteCount = wave >= 2 ? Math.min(4, Math.floor(wave / 2)) : 0;

        // Assign regular unit sides according to pattern & ratio
        const targetLeftBase =
            pattern === 'right' ? 0 : pattern === 'left' ? baseCount : Math.round(baseCount * leftRatio);
        const sides: Side[] = [];
        for (let i = 0; i < baseCount; i++) {
            sides.push(i < targetLeftBase ? 'left' : 'right');
        }
        if (pattern === 'split' || pattern === 'pincer') {
            Phaser.Utils.Array.Shuffle(sides);
        }

        for (let i = 0; i < baseCount; i++) {
            const roll = Math.random();
            let type: EnemyType = 'infantry';
            if (wave === 1) {
                type = roll < 0.72 ? 'infantry' : 'scout';
            } else if (wave === 2) {
                if (roll < 0.45) type = 'infantry';
                else if (roll < 0.76) type = 'scout';
                else type = 'spear';
            } else {
                if (roll < 0.36) type = 'infantry';
                else if (roll < 0.62) type = 'scout';
                else if (roll < 0.82) type = 'spear';
                else type = 'siege';
            }
            list.push({
                type,
                side: sides[i],
                isElite: false,
                delay: baseInterval * (0.75 + Math.random() * 0.5),
            });
        }

        // Inject elite units near the latter half; pincer distributes elites evenly across both sides
        for (let e = 0; e < eliteCount; e++) {
            const eliteTypes: EnemyType[] = wave >= 3 ? ['infantry', 'siege', 'spear'] : ['infantry', 'scout'];
            const picked = eliteTypes[e % eliteTypes.length];
            let side: Side;
            if (pattern === 'left') side = 'left';
            else if (pattern === 'right') side = 'right';
            else if (pattern === 'pincer') side = e % 2 === 0 ? 'left' : 'right';
            else side = e % 2 === 0 ? (leftRatio >= 0.5 ? 'left' : 'right') : leftRatio >= 0.5 ? 'right' : 'left';

            const idx = Math.max(1, list.length - 1 - e * 2);
            list.splice(idx, 0, {
                type: picked,
                side,
                isElite: true,
                delay: baseInterval * 1.1,
            });
        }

        return list;
    }
}
