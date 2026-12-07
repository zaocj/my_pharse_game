import Phaser from 'phaser';
import { BALANCE, MAP } from '../config/constants';
import { EnemyType } from '../config/gameData';
import { Enemy } from '../entities/Enemy';
import { SoundSynth } from '../audio/SoundSynth';

interface SpawnEntry {
    type: EnemyType;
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

    constructor(scene: Phaser.Scene) {
        this.scene = scene;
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
        this.currentWave += 1;
        this.isWaveActive = true;
        this.intermissionTimer = 0;
        this.spawnQueue = this.buildWaveQueue(this.currentWave);
        this.totalInWave = this.spawnQueue.length;
        this.spawnTimer = 0.2;
        this.sound.play('wave');
    }

    public update(dt: number, aliveEnemies: number, onSpawn: (enemy: Enemy) => void): void {
        if (!this.isWaveActive) {
            this.intermissionTimer = Math.max(0, this.intermissionTimer - dt);
            if (this.intermissionTimer <= 0) {
                this.startNextWave();
            }
            return;
        }

        if (this.spawnQueue.length > 0) {
            this.spawnTimer -= dt;
            if (this.spawnTimer <= 0) {
                const entry = this.spawnQueue.shift()!;
                const sx = Phaser.Math.Between(MAP.spawnMinX, MAP.spawnMaxX);
                const sy = Phaser.Math.Between(MAP.playTopY + 34, MAP.playBottomY - 34);
                const enemy = new Enemy(this.scene, entry.type, sx, sy, this.currentWave, entry.isElite);
                onSpawn(enemy);
                this.spawnTimer = this.spawnQueue.length > 0 ? this.spawnQueue[0].delay : 0;
            }
        } else if (aliveEnemies === 0) {
            // Wave cleared!
            this.isWaveActive = false;
            this.intermissionTimer = BALANCE.waveIntermissionSeconds;
        }
    }

    public getSnapshot(aliveEnemies: number): WaveHudSnapshot {
        return {
            wave: Math.max(1, this.currentWave),
            isWaveActive: this.isWaveActive,
            remaining: this.spawnQueue.length + aliveEnemies,
            total: Math.max(1, this.totalInWave),
            intermissionTimer: this.intermissionTimer,
            earlyBonusGold: this.getEarlyBonusGold(),
        };
    }

    private buildWaveQueue(wave: number): SpawnEntry[] {
        const list: SpawnEntry[] = [];
        const baseCount = 6 + wave * 3;
        const baseInterval = Math.max(0.38, 1.05 - wave * 0.055);
        const eliteCount = wave >= 2 ? Math.min(4, Math.floor(wave / 2)) : 0;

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
                isElite: false,
                delay: baseInterval * (0.75 + Math.random() * 0.5),
            });
        }

        // Inject elite units near the latter half of the wave
        for (let e = 0; e < eliteCount; e++) {
            const eliteTypes: EnemyType[] = wave >= 3 ? ['infantry', 'siege', 'spear'] : ['infantry', 'scout'];
            const picked = eliteTypes[e % eliteTypes.length];
            const idx = Math.max(1, list.length - 1 - e * 2);
            list.splice(idx, 0, {
                type: picked,
                isElite: true,
                delay: baseInterval * 1.1,
            });
        }

        return list;
    }
}
