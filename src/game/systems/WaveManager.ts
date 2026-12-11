import Phaser from 'phaser';
import { BALANCE, FRONTS, MAP, Side } from '../config/constants';
import { Enemy } from '../entities/Enemy';
import { SoundSynth } from '../audio/SoundSynth';
import { ENEMY_CONFIGS } from '../config/gameData';
import { heatModifiers, HeatModifiers } from './HeatLevels';
import { buildWaveQueue, decidePattern, PatternHistory, SpawnEntry, WavePattern } from './WaveRules';

export type { WavePattern } from './WaveRules';
export type WaveDirectionSummary = 'left' | 'right' | 'both';

export interface WavePlan {
    waveNumber: number;
    pattern: WavePattern;
    leftRatio: number;
    leftCount: number;
    rightCount: number;
    bossSide: Side | null;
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
    isBossWave: boolean;
    nextIsBossWave: boolean;
    warningVisible: boolean;
    warningLeftCount: number;
    warningRightCount: number;
    warningBossSide: Side | null;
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
    public intermissionTimer = 5.0; // Brief opening prep before first wave
    /** Freezes the between-wave countdown (the tutorial sets it while a "do this first" tip is up) */
    public holdCountdown = false;
    public totalInWave = 0;

    private spawnQueue: SpawnEntry[] = [];
    private spawnTimer = 0;
    private postStartWarningTimer = 0;

    private activePlan: WavePlan;
    private nextPlan: WavePlan;
    private nextQueue: SpawnEntry[] = [];

    private patternHistory: PatternHistory = { lastSingleSide: null, consecutiveSingleCount: 0 };
    private heat: HeatModifiers;

    constructor(scene: Phaser.Scene, initialWave = 1, heat = 0) {
        this.scene = scene;
        this.heat = heatModifiers(heat);
        const startWave = Math.max(1, Math.floor(initialWave));
        this.currentWave = startWave - 1;
        if (startWave > 1) {
            this.intermissionTimer = 3.0;
        }
        const first = this.prepareWave(startWave);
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
            if (this.holdCountdown) return;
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
                const sy =
                    ENEMY_CONFIGS[entry.type].isBoss
                        ? MAP.gateCenterY
                        : Phaser.Math.Between(MAP.playTopY + 34, MAP.playBottomY - 34);
                const enemy = new Enemy(
                    this.scene,
                    entry.type,
                    entry.side,
                    sx,
                    sy,
                    this.currentWave,
                    entry.isElite,
                    false,
                    this.heat.level,
                    entry.affixes ?? []
                );
                onSpawn(enemy);
                this.spawnTimer = this.spawnQueue.length > 0 ? this.spawnQueue[0].delay : 0;
            }
        } else if (aliveEnemies === 0) {
            // Wave cleared!
            this.isWaveActive = false;
            this.postStartWarningTimer = 0;
            this.intermissionTimer = Math.max(6, BALANCE.waveIntermissionSeconds + this.heat.intermissionDelta);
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
            isBossWave: this.activePlan.bossSide !== null,
            nextIsBossWave: this.nextPlan.bossSide !== null,
            warningVisible,
            warningLeftCount: warningVisible ? warningPlan.leftCount : 0,
            warningRightCount: warningVisible ? warningPlan.rightCount : 0,
            warningBossSide: warningVisible ? warningPlan.bossSide : null,
        };
    }

    private prepareWave(wave: number): { plan: WavePlan; queue: SpawnEntry[] } {
        const decision = decidePattern(wave, this.patternHistory, Math.random);
        this.patternHistory = decision.history;
        const { pattern, leftRatio, bossSide } = decision;
        const queue = buildWaveQueue(wave, pattern, leftRatio, bossSide, Math.random, this.heat.extraElites);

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
                bossSide,
            },
            queue,
        };
    }
}
