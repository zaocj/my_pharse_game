import { shakeCamera } from './ScreenShake';
import Phaser from 'phaser';
import { BALANCE, FRONTS, PALETTE } from '../config/constants';
import { SoundSynth } from '../audio/SoundSynth';
import { TurretSlot, WallSegment } from '../entities/DefenseStructures';
import { Enemy } from '../entities/Enemy';
import { Hero } from '../entities/Hero';
import { EnemyType } from '../config/gameData';
import { outward } from './FrontGeometry';
import { heatModifiers } from './HeatLevels';

/** What each Boss type does. Every Boss summons; then exactly one signature skill once/while enraged. */
interface BossProfile {
    summonType: EnemyType;
    /** Flying Bosses keep summoning after crossing the wall; ground Bosses only summon outside it */
    summonAnywhere: boolean;
    skill: 'slam' | 'bombard' | 'none';
    /** Summon cooldown multiplier once enraged (< 50% HP) */
    enragedSummonCdMult: number;
}

const BOSS_PROFILES: Partial<Record<EnemyType, BossProfile>> = {
    colossus: { summonType: 'infantry', summonAnywhere: false, skill: 'slam', enragedSummonCdMult: 1 },
    mothership: { summonType: 'kite', summonAnywhere: true, skill: 'none', enragedSummonCdMult: 0.6 },
    siegeTower: { summonType: 'sapper', summonAnywhere: false, skill: 'bombard', enragedSummonCdMult: 1 },
};
const DEFAULT_PROFILE: BossProfile = BOSS_PROFILES.colossus!;

export interface BossHudSnapshot {
    nameKey: Enemy['nameKey'];
    hp: number;
    maxHp: number;
    enraged: boolean;
}

export class BossController {
    private scene: Phaser.Scene;
    private sound = SoundSynth.getInstance();
    private telegraphGfx: Phaser.GameObjects.Graphics;

    private activeBoss: Enemy | null = null;
    private bossWave = 5;
    private summonTimer: number = BALANCE.bossSummonCooldownSeconds;
    private summonRoundsUsed = 0;
    private slamTimer: number = BALANCE.bossSlamCooldownSeconds;
    private slamState: 'idle' | 'windup' = 'idle';
    private slamWindupElapsed = 0;
    private slamAnimTriggered = false;
    private slamCenterX = 0;
    private slamCenterY = 0;
    private heat = 0;
    private bombardTimer: number = BALANCE.bossBombardCooldownSeconds;
    private bombardState: 'idle' | 'windup' = 'idle';
    private bombardElapsed = 0;
    private bombardTarget: TurretSlot | null = null;

    /** Game-feel hook: brief freeze-frame on heavy impacts (slam landing, Boss death). Set by the scene. */
    public onHitStop: ((ms: number) => void) | null = null;

    constructor(scene: Phaser.Scene) {
        this.scene = scene;
        this.telegraphGfx = scene.add.graphics().setDepth(26);
    }

    public attachBoss(boss: Enemy, waveNumber: number, heat = 0): void {
        this.activeBoss = boss;
        this.bossWave = waveNumber;
        this.heat = heat;
        this.bombardTimer = BALANCE.bossBombardCooldownSeconds;
        this.bombardState = 'idle';
        this.bombardElapsed = 0;
        this.bombardTarget = null;
        this.summonTimer = BALANCE.bossSummonCooldownSeconds;
        this.summonRoundsUsed = 0;
        this.slamTimer = BALANCE.bossSlamCooldownSeconds;
        this.slamState = 'idle';
        this.slamWindupElapsed = 0;
        this.telegraphGfx.clear();

        const pan = boss.side === 'left' ? -0.6 : 0.6;
        this.sound.play('bossHorn', pan);
    }

    public getHudSnapshot(): BossHudSnapshot | null {
        if (!this.activeBoss || !this.activeBoss.alive) return null;
        return {
            nameKey: this.activeBoss.nameKey,
            hp: Math.max(0, this.activeBoss.hp),
            maxHp: this.activeBoss.maxHp,
            enraged: this.activeBoss.enraged,
        };
    }

    /** Cancels active Boss attack telegraphs and delays next cast (used after Citadel revive). */
    public resetTelegraphs(): void {
        this.slamState = 'idle';
        this.slamWindupElapsed = 0;
        this.slamTimer = Math.max(this.slamTimer, 2.5);
        this.bombardState = 'idle';
        this.bombardElapsed = 0;
        this.bombardTarget = null;
        this.bombardTimer = Math.max(this.bombardTimer, 2.5);
        this.telegraphGfx.clear();
    }

    public update(
        dt: number,
        hero: Hero,
        walls: WallSegment[],
        turrets: TurretSlot[],
        allEnemies: Enemy[],
        onSpawnSummon: (summon: Enemy) => void,
        onSpawnShards: (x: number, y: number, color: number, count: number) => void
    ): void {
        const boss = this.activeBoss;
        if (!boss || !boss.alive) {
            this.telegraphGfx.clear();
            this.slamState = 'idle';
            return;
        }

        // Skill 1: War Drum Summon (ground Bosses only while outside their own front wall)
        const profile = BOSS_PROFILES[boss.type] ?? DEFAULT_PROFILE;
        const front = FRONTS[boss.side];
        const maxRounds = BALANCE.bossMaxSummonRounds + heatModifiers(this.heat).bossExtraSummonRounds;
        const canSummonHere = profile.summonAnywhere || outward(boss.x, front) > 0;
        if (canSummonHere && this.summonRoundsUsed < maxRounds) {
            this.summonTimer -= dt;
            if (this.summonTimer <= 0) {
                this.summonTimer =
                    BALANCE.bossSummonCooldownSeconds * (boss.enraged ? profile.enragedSummonCdMult : 1);
                let aliveSummons = 0;
                for (const e of allEnemies) {
                    if (e.alive && e.isSummon) aliveSummons += 1;
                }
                const wantCount = this.bossWave >= 10 ? 3 : 2;
                const canSpawn = Math.max(0, Math.min(wantCount, BALANCE.bossMaxSummons - aliveSummons));
                for (let i = 0; i < canSpawn; i++) {
                    const offsetY = (i - (canSpawn - 1) / 2) * 34;
                    const offsetX = front.dir * 26;
                    const summon = new Enemy(
                        this.scene,
                        profile.summonType,
                        boss.side,
                        boss.x + offsetX,
                        Phaser.Math.Clamp(boss.y + offsetY, 84, 668),
                        this.bossWave,
                        false,
                        true,
                        this.heat
                    );
                    onSpawnSummon(summon);
                }
                if (canSpawn > 0) {
                    this.summonRoundsUsed += 1;
                    if (boss.type === 'mothership') {
                        boss.playAttack(boss.x + boss.getFaceDir() * 48, boss.y);
                    }
                    const pan = boss.side === 'left' ? -0.5 : 0.5;
                    this.sound.play('bossHorn', pan);
                    onSpawnShards(boss.x, boss.y, PALETTE.goldMustard, 6);
                }
            }
        }

        // Skill 2: Enrage at < 50% HP -> +25% speed + Slam every 6s
        if (!boss.enraged && boss.hp / boss.maxHp < 0.5) {
            boss.setEnraged(true);
            this.slamTimer = 1.6;
            const pan = boss.side === 'left' ? -0.5 : 0.5;
            this.sound.play('bossHorn', pan);
        }

        if (profile.skill === 'bombard') {
            this.updateBombard(dt, boss, turrets, onSpawnShards);
            return;
        }
        if (profile.skill !== 'slam' || !boss.enraged) {
            this.telegraphGfx.clear();
            return;
        }

        if (this.slamState === 'idle') {
            this.telegraphGfx.clear();
            this.slamTimer -= dt;
            if (this.slamTimer <= 0) {
                this.slamState = 'windup';
                this.slamWindupElapsed = 0;
                this.slamAnimTriggered = false;
                this.slamCenterX = boss.x;
                this.slamCenterY = boss.y;
            }
            return;
        }

        // Windup phase (1.1s non-flashing coral telegraph ring, alpha 0.10 -> 0.22)
        this.slamWindupElapsed += dt;
        const progress = Math.min(1, this.slamWindupElapsed / BALANCE.bossSlamWindupSeconds);
        this.drawSlamTelegraph(this.slamCenterX, this.slamCenterY, progress);

        // Start Colossus 4-frame overhead slam clip ~0.28s before impact so fists smash down right on hit!
        if (!this.slamAnimTriggered && this.slamWindupElapsed >= BALANCE.bossSlamWindupSeconds - 0.28) {
            this.slamAnimTriggered = true;
            boss.playAttack(this.slamCenterX + boss.getFaceDir() * 48, this.slamCenterY);
        }

        if (this.slamWindupElapsed >= BALANCE.bossSlamWindupSeconds) {
            this.executeSlam(boss, hero, walls, turrets, onSpawnShards);
            this.slamState = 'idle';
            this.slamTimer = BALANCE.bossSlamCooldownSeconds;
            this.telegraphGfx.clear();
        }
    }

    public handleBossDefeated(
        boss: Enemy,
        onSpawnShards: (x: number, y: number, color: number, count: number) => void,
        onBonusLevelUp: () => void
    ): void {
        if (this.activeBoss === boss) {
            this.activeBoss = null;
        }
        this.slamState = 'idle';
        this.telegraphGfx.clear();

        // Large paper shard scatter + subtle camera shake + guaranteed bonus level-up choice
        onSpawnShards(boss.x, boss.y, PALETTE.enemyHeavy, 14);
        onSpawnShards(boss.x, boss.y, PALETTE.goldMustard, 10);
        shakeCamera(this.scene, 220, 0.004);
        this.onHitStop?.(90);
        this.sound.play('levelup');
        onBonusLevelUp();
    }

    /**
     * Siege Tower skill: picks the nearest built tower on its front within range, shows a warning ring under
     * it for a moment, then shells it. Fires faster once enraged. The ring never flashes.
     */
    private updateBombard(
        dt: number,
        boss: Enemy,
        turrets: TurretSlot[],
        onSpawnShards: (x: number, y: number, color: number, count: number) => void
    ): void {
        if (this.bombardState === 'idle') {
            this.telegraphGfx.clear();
            this.bombardTimer -= dt;
            if (this.bombardTimer > 0) return;
            let best: TurretSlot | null = null;
            let bestDist: number = BALANCE.bossBombardRange;
            for (const t of turrets) {
                if (!t.turretType || t.side !== boss.side) continue;
                const d = Phaser.Math.Distance.Between(boss.x, boss.y, t.x, t.y);
                if (d <= bestDist) {
                    bestDist = d;
                    best = t;
                }
            }
            if (!best) {
                this.bombardTimer = 0.5; // nothing in range yet: look again shortly
                return;
            }
            this.bombardTarget = best;
            this.bombardState = 'windup';
            this.bombardElapsed = 0;
            return;
        }

        const target = this.bombardTarget;
        this.bombardElapsed += dt;
        const progress = Math.min(1, this.bombardElapsed / BALANCE.bossBombardWindupSeconds);
        if (target && target.turretType) {
            const g = this.telegraphGfx;
            g.clear();
            g.fillStyle(PALETTE.enemyCoral, Phaser.Math.Linear(0.08, 0.2, progress));
            g.fillCircle(target.x, target.y, 34);
            g.lineStyle(2.5, PALETTE.enemyCoral, 0.78);
            g.strokeCircle(target.x, target.y, 34);
            g.lineStyle(1.8, PALETTE.enemyHeavy, 0.45);
            g.strokeCircle(target.x, target.y, Math.max(6, 34 * progress));
        }
        if (this.bombardElapsed < BALANCE.bossBombardWindupSeconds) return;

        if (target && target.turretType) {
            boss.playAttack(target.x, target.y);
            target.takeDamage(Math.round(boss.damage * BALANCE.bossBombardDamageMult));
            onSpawnShards(target.x, target.y, PALETTE.mortarClay, 10);
            this.sound.play('mortarHit', boss.side === 'left' ? -0.5 : 0.5);
            shakeCamera(this.scene, 120, 0.0025);
            this.onHitStop?.(45);
        }
        this.telegraphGfx.clear();
        this.bombardState = 'idle';
        this.bombardTarget = null;
        this.bombardTimer = BALANCE.bossBombardCooldownSeconds * (boss.enraged ? BALANCE.bossBombardEnragedCdMult : 1);
    }

    public destroy(): void {
        this.activeBoss = null;
        this.bombardTarget = null;
        this.bombardState = 'idle';
        this.slamState = 'idle';
        this.telegraphGfx.clear();
    }

    private drawSlamTelegraph(cx: number, cy: number, progress: number): void {
        const g = this.telegraphGfx;
        const r = BALANCE.bossSlamRadius;
        const fillAlpha = Phaser.Math.Linear(0.1, 0.22, progress);

        g.clear();
        g.fillStyle(PALETTE.enemyCoral, fillAlpha);
        g.fillCircle(cx, cy, r);
        g.lineStyle(2.5, PALETTE.enemyCoral, 0.78);
        g.strokeCircle(cx, cy, r);

        // Smoothly expanding inner ring showing windup timing without flashing
        g.lineStyle(1.8, PALETTE.enemyHeavy, 0.45);
        g.strokeCircle(cx, cy, Math.max(8, r * progress));
    }

    private executeSlam(
        boss: Enemy,
        hero: Hero,
        walls: WallSegment[],
        turrets: TurretSlot[],
        onSpawnShards: (x: number, y: number, color: number, count: number) => void
    ): void {
        const cx = this.slamCenterX;
        const cy = this.slamCenterY;
        const r = BALANCE.bossSlamRadius;
        const heroDmg = BALANCE.bossSlamDamage;
        const structDmg = Math.round(BALANCE.bossSlamDamage * BALANCE.bossSlamStructureMult);

        if (!hero.isDead) {
            const dh = Phaser.Math.Distance.Between(cx, cy, hero.x, hero.y);
            if (dh <= r + hero.radius) {
                hero.takeDamage(heroDmg);
            }
        }

        for (const tSlot of turrets) {
            if (!tSlot.turretType) continue;
            const dt = Phaser.Math.Distance.Between(cx, cy, tSlot.x, tSlot.y);
            if (dt <= r + 20) {
                tSlot.takeDamage(structDmg);
            }
        }

        for (const w of walls) {
            if (!w.isIntact) continue;
            const nearestX = Phaser.Math.Clamp(cx, w.x - w.width / 2, w.x + w.width / 2);
            const nearestY = Phaser.Math.Clamp(cy, w.top, w.bottom);
            const dw = Phaser.Math.Distance.Between(cx, cy, nearestX, nearestY);
            if (dw <= r) {
                w.takeDamage(structDmg);
            }
        }

        const pan = boss.side === 'left' ? -0.5 : 0.5;
        this.sound.play('slam', pan);
        shakeCamera(this.scene, 160, 0.003);
        this.onHitStop?.(60);
        onSpawnShards(cx, cy, PALETTE.enemyCoral, 10);

        const impactRing = this.scene.add
            .circle(cx, cy, 18, PALETTE.enemyCoral, 0.14)
            .setStrokeStyle(2.5, PALETTE.enemyHeavy, 0.65)
            .setDepth(34);
        this.scene.tweens.add({
            targets: impactRing,
            scale: r / 18,
            alpha: 0,
            duration: 240,
            ease: 'Cubic.easeOut',
            onComplete: () => impactRing.destroy(),
        });
    }
}
