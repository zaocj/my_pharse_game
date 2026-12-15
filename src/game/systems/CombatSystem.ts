import Phaser from 'phaser';
import { rollKillGold } from './EnemyScaling';
import { FeedbackFx } from './FeedbackFx';
import { BlastFx, FireField } from './BlastFx';
import { bossConfetti, bossEntrance } from './StructureFx';
import { shakeCamera } from './ScreenShake';
import { distanceToSegment, leadAimPoint } from './Aiming';
import { LAST_STAND, WEAPON_STATS } from '../config/heroes';
import { BALANCE, FRONTS, PALETTE, Side } from '../config/constants';
import { SoundSynth } from '../audio/SoundSynth';
import { panFromX } from '../audio/SoundMath';
import { t } from '../i18n/I18nManager';
import { CitadelCore, OutpostBarricade, TurretSlot, WallSegment } from '../entities/DefenseStructures';
import { Enemy } from '../entities/Enemy';
import { AFFIX_TUNING, ELITE_AFFIX_DEFS } from '../config/eliteAffixes';
import { Hero } from '../entities/Hero';
import { Pickup } from '../entities/Pickup';
import { Projectile, ProjectileKind } from '../entities/Projectile';
import type { DamageSource } from '../state/DamageStats';
import { RunState } from '../state/RunState';
import {
    innerEdgeX,
    isFrontalHit,
    outerEdgeX,
    outward,
    outwardFrom,
    regionOf,
    stopXOutside,
    stopXOutsideBarricade,
} from './FrontGeometry';

export interface CombatCallbacks {
    onLevelUp: () => void;
    onCitadelDestroyed: () => void;
    onBossKilled: (boss: Enemy) => void;
}

interface ScorchZone {
    x: number;
    y: number;
    radius: number;
    dps: number;
    remaining: number;
    duration: number;
    tickAccum: number;
    field: FireField;
}

/** Engineer's thrown set square: out to range, then homes back to the hero; hits each enemy once per leg. */
interface ThrownRuler {
    x: number;
    y: number;
    sx: number;
    sy: number;
    dx: number;
    dy: number;
    dist: number;
    t: number;
    outTime: number;
    returning: boolean;
    speed: number;
    retSpeed: number;
    damage: number;
    hitOut: Set<Enemy>;
    hitBack: Set<Enemy>;
    gfx: Phaser.GameObjects.Graphics;
    spin: number;
    life: number;
}

/** Hit radius of a thrown set square (added to the enemy radius) */
const RULER_HIT_RADIUS = 13;

/** Folded-paper 30-60-90 set square with its cut-out and tick marks, centred on its centroid. */
function drawSetSquare(g: Phaser.GameObjects.Graphics): void {
    const cx = -2.7;
    const cy = 2.7;
    const P = (x: number, y: number) => ({ x: x - cx, y: y - cy });
    const a = P(-10, 10);
    const b = P(13, 10);
    const c = P(-10, -13);
    g.fillStyle(PALETTE.slateDark, 0.18);
    g.fillTriangle(a.x + 2, a.y + 3, b.x + 2, b.y + 3, c.x + 2, c.y + 3);
    g.fillStyle(PALETTE.goldMustard, 1);
    g.fillTriangle(a.x, a.y, b.x, b.y, c.x, c.y);
    g.fillStyle(PALETTE.goldMustardDark, 1);
    g.fillTriangle(a.x, a.y, b.x, b.y, (a.x + b.x + c.x) / 3, (a.y + b.y + c.y) / 3);
    const i1 = P(-5.5, 5.5);
    const i2 = P(3, 5.5);
    const i3 = P(-5.5, -3);
    g.fillStyle(PALETTE.bg, 1);
    g.fillTriangle(i1.x, i1.y, i2.x, i2.y, i3.x, i3.y);
    g.lineStyle(1.2, PALETTE.slateDark, 0.55);
    g.strokeTriangle(a.x, a.y, b.x, b.y, c.x, c.y);
    for (let k = 1; k < 6; k++) {
        const t = P(-10 + k * 3.8, 10);
        g.lineBetween(t.x, t.y, t.x, t.y - (k % 2 ? 2 : 3.4));
    }
}

/** Icicle Tower strike: a telegraph ring, icicles fall, then a frost splash lands. */
interface IcicleStrike {
    x: number;
    y: number;
    t: number;
    radius: number;
    damage: number;
    slowFactor: number;
    slowDuration: number;
    landed: boolean;
    gfx: Phaser.GameObjects.Graphics;
    shards: { ox: number; oy: number; delay: number; len: number }[];
}

/** seconds from cast to impact (icicles fall during the last ~0.25s) */
const ICICLE_LAND_T = 0.42;
const ICICLE_END_T = 0.85;

interface ClusterBomb {
    startX: number;
    startY: number;
    targetX: number;
    targetY: number;
    x: number;
    y: number;
    elapsed: number;
    duration: number;
    damage: number;
    splashRadius: number;
    shape: Phaser.GameObjects.Graphics;
}

const DAMAGE_NUMBER_POOL = 36;
const CALLOUT_POOL = 8;
const POSITIVE_HIT_STOP_COOLDOWN = 0.16;
const KILL_STREAK_WINDOW = 2.6;
const DAMAGE_NUMBER_COLORS = {
    hero: '#008F72',
    melee: '#2F3542',
    mortar: '#C0563E',
    crossbow: '#B9852E',
    shatter: '#4B9AE8',
    execute: '#C0563E',
    streak: '#D9822B',
} as const;

const HERO_ARROW_SPEED = 580;
const HERO_TRIPLE_SPEED = 560;
const HERO_WAVE_SPEED = 520;
/** Melee heroes start swinging when an enemy edge is this close beyond their reach (auto-aim) */
const MELEE_ENGAGE_SLACK = 26;
const SLASH_POOL = 4;

export class CombatSystem {
    private scene: Phaser.Scene;
    private sound = SoundSynth.getInstance();
    private trailGfx: Phaser.GameObjects.Graphics;
    /** One emitter per shard shape: an emitter's texture applies to all of its live particles, so switching
     *  the texture of a shared emitter would reshape shards that are already flying. */
    private shardEmitters: Phaser.GameObjects.Particles.ParticleEmitter[];
    private fx: FeedbackFx;
    private blast: BlastFx;

    public enemies: Enemy[] = [];
    public projectiles: Projectile[] = [];
    public pickups: Pickup[] = [];
    private scorchZones: ScorchZone[] = [];
    private rulers: ThrownRuler[] = [];
    private icicles: IcicleStrike[] = [];
    private clusterBombs: ClusterBomb[] = [];
    /** Recycled floating damage numbers, shown only for big hits (mortar, heavy crossbow, glacial shatter) */
    private damageTexts: Phaser.GameObjects.Text[] = [];
    private damageTextCursor = 0;
    /** Recycled crisp impact callout tags (BREAK!, SHATTER!, EXECUTE!) */
    private calloutTexts: Phaser.GameObjects.Text[] = [];
    private calloutCursor = 0;
    /** Optional hit-stop callback for positive impact punctuation (25ms on shatter/break/execute) */
    public onHitStop: ((ms: number) => void) | null = null;
    private positiveHitStopCd = 0;
    /** Melee swing arcs, recycled */
    private slashGfx: Phaser.GameObjects.Graphics[] = [];
    private slashCursor = 0;
    private meleeSwingCount = 0;
    private bulwarkCooldown = 0;
    private killStreak = 0;
    private killStreakTimer = 0;
    /** Latest hero & run state, for hooks fired outside update's direct call chain (hero hurt, kills) */
    private heroRef: Hero | null = null;
    private runStateRef: RunState | null = null;

    constructor(scene: Phaser.Scene) {
        this.scene = scene;
        this.trailGfx = scene.add.graphics().setDepth(36);
        this.fx = new FeedbackFx(scene);
        this.blast = new BlastFx(scene);
        this.shardEmitters = ['shard-square', 'shard-tri'].map((texture) =>
            scene.add
                .particles(0, 0, texture, {
                    speed: { min: 45, max: 140 },
                    lifespan: { min: 260, max: 460 },
                    scale: { start: 0.95, end: 0 },
                    alpha: { start: 0.92, end: 0 },
                    rotate: { min: 0, max: 360 },
                    emitting: false,
                })
                .setDepth(42)
        );
    }

    public addEnemy(enemy: Enemy): void {
        this.enemies.push(enemy);
        if (enemy.isBoss) bossEntrance(this.scene, enemy.x, enemy.y, enemy.side === 'left' ? 1 : -1);
    }

    public getAliveEnemyCount(): number {
        return this.enemies.length;
    }

    public update(
        dt: number,
        runState: RunState,
        hero: Hero,
        citadel: CitadelCore,
        walls: WallSegment[],
        turrets: TurretSlot[],
        barricades: OutpostBarricade[],
        callbacks: CombatCallbacks
    ): void {
        this.heroRef = hero;
        this.runStateRef = runState;
        if (!hero.onHurt) hero.onHurt = () => this.onHeroHurt();
        this.bulwarkCooldown = Math.max(0, this.bulwarkCooldown - dt);
        this.positiveHitStopCd = Math.max(0, this.positiveHitStopCd - dt);
        if (this.killStreakTimer > 0) {
            this.killStreakTimer = Math.max(0, this.killStreakTimer - dt);
            if (this.killStreakTimer === 0) this.killStreak = 0;
        }
        if (runState.isMelee) this.updateHeroMelee(hero, runState);
        else this.updateHeroFiring(hero, runState);
        this.updateTurretFiring(dt, turrets, runState);
        this.updateProjectiles(dt, runState, hero, turrets);
        this.updateRulers(dt, hero, runState);
        this.updateIcicles(dt, runState);
        this.updateClusterBombs(dt, runState);
        this.updateScorchZones(dt, runState);
        this.updateEnemies(dt, hero, citadel, walls, turrets, barricades, callbacks);
        if (this.blast.hasBurning()) {
            for (const e of this.enemies) this.blast.trackBurning(e, e.x, e.y, e.alive);
        }
        this.blast.update(dt);
        this.blast.drawFrost(this.enemies);
        this.updatePickups(dt, hero, runState, callbacks);
        this.cleanupDeadEntities(runState, callbacks);
        this.drawTrails();
    }

    private updateHeroFiring(hero: Hero, runState: RunState): void {
        if (hero.isDead) return;

        let targetAngle: number | null = null;
        const range = runState.getHeroRange();

        if (hero.manualAimActive) {
            targetAngle = Phaser.Math.Angle.Between(hero.x, hero.y, hero.manualAimPoint.x, hero.manualAimPoint.y);
            hero.setAimAngle(targetAngle);
        } else {
            const target = this.findBestHeroTarget(hero.x, hero.y, range);
            if (target) {
                // Lead the target: aim where it will be when the arrow arrives, not where it is now
                const speed = WEAPON_STATS[runState.weaponForm].projectileSpeed ?? HERO_ARROW_SPEED;
                const aim = leadAimPoint(hero.x, hero.y, target.x, target.y, target.velX, target.velY, speed);
                targetAngle = Phaser.Math.Angle.Between(hero.x, hero.y, aim.x, aim.y);
                hero.setAimAngle(targetAngle);
            }
        }

        if (targetAngle !== null && hero.fireCooldown <= 0) {
            hero.fireCooldown = runState.getHeroFireInterval();
            hero.playShootRecoil(hero.fireCooldown);

            const damage = runState.getHeroDamage();
            const pierce = runState.getHeroPierce();

            // Storm Quiver evolution: every 6th shot adds a 5-arrow fan
            runState.heroShotCounter += 1;
            if (runState.hasEvolution('storm_quiver') && runState.heroShotCounter % 6 === 0) {
                const fanDmg = Math.max(1, Math.round(damage * 0.6));
                for (const off of [-0.3, -0.15, 0, 0.15, 0.3]) {
                    this.spawnHeroProjectile(hero.x, hero.y, targetAngle + off, HERO_TRIPLE_SPEED, fanDmg, pierce, 'heroArrow');
                }
            }

            const w = WEAPON_STATS[runState.weaponForm];
            const kind = w.projectile ?? 'heroArrow';
            const speed = w.projectileSpeed ?? HERO_ARROW_SPEED;
            const pellets = w.pellets ?? 1;
            const spread = w.spread ?? 0;
            for (let i = 0; i < pellets; i++) {
                const off = (i - (pellets - 1) / 2) * spread;
                if (w.boomerang) {
                    this.spawnRuler(hero.x, hero.y, targetAngle + off, speed, damage, range);
                } else {
                    this.spawnHeroProjectile(hero.x, hero.y, targetAngle + off, speed, damage, pierce, kind, w.shotKnockback ?? 0);
                }
            }
            this.sound.play(w.sound ?? 'shoot', panFromX(hero.x));
        }
    }

    // ---------------------------------------------------------------- melee hero

    private updateHeroMelee(hero: Hero, runState: RunState): void {
        if (hero.isDead) return;
        const reach = runState.getMeleeReach();
        const arc = runState.getMeleeArc();

        let targetAngle: number | null = null;
        if (hero.manualAimActive) {
            targetAngle = Phaser.Math.Angle.Between(hero.x, hero.y, hero.manualAimPoint.x, hero.manualAimPoint.y);
            hero.setAimAngle(targetAngle);
        } else {
            // Nearest enemy (by edge distance) close enough to be worth turning toward
            let best: Enemy | null = null;
            let bestGap = reach + MELEE_ENGAGE_SLACK;
            for (const e of this.enemies) {
                if (!e.alive) continue;
                const gap = Phaser.Math.Distance.Between(hero.x, hero.y, e.x, e.y) - e.radius;
                if (gap <= bestGap) {
                    bestGap = gap;
                    best = e;
                }
            }
            if (best) {
                targetAngle = Phaser.Math.Angle.Between(hero.x, hero.y, best.x, best.y);
                hero.setAimAngle(targetAngle);
            }
        }
        if (targetAngle === null || hero.fireCooldown > 0) return;

        const hits = this.enemiesInSwing(hero.x, hero.y, targetAngle, reach, arc);
        // Auto-aim waits until something is actually in reach; a held pointer swings anyway
        if (hits.length === 0 && !hero.manualAimActive) return;

        const interval = runState.getHeroFireInterval();
        hero.fireCooldown = interval;
        hero.playSwing(arc, Math.min(170, interval * 1000 * 0.55));
        this.showSlash(hero.x, hero.y, targetAngle, reach, arc);
        this.sound.play('slash', panFromX(hero.x));

        const baseDmg = runState.getHeroDamage() * runState.getBloodRageMult(hero.hp / Math.max(1, hero.maxHp));
        const knock = runState.getMeleeKnockback();
        const executioner = runState.hasEvolution('executioner');
        const isGreataxe = runState.weaponForm === 'greataxe';
        let totalDealt = 0;
        let anyBlocked = false;
        let executedEnemy: Enemy | null = null;
        for (const e of hits) {
            let dmg = baseDmg;
            if (e.isFlying) dmg *= runState.airDamageMult;
            const ang = Phaser.Math.Angle.Between(hero.x, hero.y, e.x, e.y);
            const ux = Math.cos(ang);
            const uy = Math.sin(ang);
            // Shieldbearers block a melee hit from the front like an arrow
            if (e.frontalReduction > 0 && e.frontalConeDeg > 0 && isFrontalHit(e.getFaceDir(), ux, uy, e.frontalConeDeg)) {
                const reduction = e.frontalReduction * (1 - runState.heroShieldIgnore);
                dmg *= 1 - reduction;
                if (reduction > 0.05) anyBlocked = true;
            }
            let executed = false;
            if (executioner) {
                if (!e.isBoss && e.hp / e.maxHp <= 0.25) {
                    dmg = Math.max(dmg, e.hp);
                    executed = true;
                } else if (e.isBoss) {
                    dmg *= 1.3;
                }
            }
            const dealt = this.applyDamageToEnemy(
                e,
                Math.max(1, Math.round(dmg)),
                runState,
                'hero',
                runState.lastStandActive,
                ux,
                uy,
                isGreataxe || executed
            );
            totalDealt += dealt;
            if (executed) {
                executedEnemy = e;
                this.spawnShards(e.x, e.y, PALETTE.enemyHeavy, 6);
                this.showImpactCallout(e.x, e.y - e.radius - 10, t('fx.execute'), DAMAGE_NUMBER_COLORS.execute);
            } else if (e.alive) {
                this.spawnShards(e.x - ux * e.radius * 0.6, e.y - uy * e.radius * 0.6, e.color, 2);
            }
            if (knock > 0 && !e.isBoss) e.knockback(ux * knock, uy * knock);
            if (isGreataxe) {
                this.showDamageNumber(e.x, e.y - e.radius, dealt, DAMAGE_NUMBER_COLORS.melee);
            }
        }
        if (executedEnemy) {
            this.sound.play('execute', panFromX(executedEnemy.x));
            this.triggerPositiveHitStop(25);
            shakeCamera(this.scene, 65, 0.0015);
        } else if (hits.length > 0) {
            this.sound.play(anyBlocked ? 'block' : 'hit', panFromX(hero.x));
            if (isGreataxe && hits.length >= 3) {
                this.triggerPositiveHitStop(22);
                shakeCamera(this.scene, 60, 0.0014);
            }
        }

        let heal = totalDealt * runState.getHeroLifesteal();
        if (hits.length >= 3 && runState.hasEvolution('crimson_tempest')) heal += hero.maxHp * 0.04;
        hero.heal(heal);

        // Sword Wave: every 3rd swing launches a piercing crescent
        this.meleeSwingCount += 1;
        if (runState.hasCleaveWave && this.meleeSwingCount % 3 === 0) {
            const a = targetAngle;
            this.projectiles.push(
                new Projectile(this.scene, {
                    kind: 'heroWave',
                    x: hero.x + Math.cos(a) * 20,
                    y: hero.y + Math.sin(a) * 20,
                    vx: Math.cos(a) * HERO_WAVE_SPEED,
                    vy: Math.sin(a) * HERO_WAVE_SPEED,
                    damage: Math.max(1, Math.round(baseDmg * 0.7)),
                    color: PALETTE.paperWhite,
                    radius: 12,
                    pierce: 99,
                    maxLife: 0.45,
                })
            );
        }
    }

    /** Living enemies whose body overlaps the swing sector */
    private enemiesInSwing(x: number, y: number, angle: number, reach: number, arc: number): Enemy[] {
        const out: Enemy[] = [];
        const fullCircle = arc >= Phaser.Math.TAU - 0.01;
        for (const e of this.enemies) {
            if (!e.alive) continue;
            const d = Phaser.Math.Distance.Between(x, y, e.x, e.y);
            if (d - e.radius > reach) continue;
            if (!fullCircle && d > e.radius) {
                const diff = Math.abs(Phaser.Math.Angle.Wrap(Phaser.Math.Angle.Between(x, y, e.x, e.y) - angle));
                // allow the enemy's own width to poke into the sector
                const slack = Math.asin(Math.min(1, e.radius / d));
                if (diff > arc / 2 + slack) continue;
            }
            out.push(e);
        }
        return out;
    }

    /** Paper-white crescent along the swing, fading in ~160ms (no flash) */
    private showSlash(x: number, y: number, angle: number, reach: number, arc: number): void {
        let g = this.slashGfx[this.slashCursor];
        if (!g) {
            g = this.scene.add.graphics().setDepth(36);
            this.slashGfx[this.slashCursor] = g;
        }
        this.slashCursor = (this.slashCursor + 1) % SLASH_POOL;
        const half = Math.min(arc, Phaser.Math.TAU) / 2;
        const r = reach * 0.92 + 8;
        g.clear();
        g.lineStyle(8, PALETTE.paperWhite, 0.8);
        g.beginPath();
        g.arc(0, 0, r - 3, -half, half, false);
        g.strokePath();
        g.lineStyle(2, PALETTE.heroSage, 0.75);
        g.beginPath();
        g.arc(0, 0, r + 2, -half, half, false);
        g.strokePath();
        this.scene.tweens.killTweensOf(g);
        g.setPosition(x, y).setRotation(angle).setAlpha(1).setScale(0.9).setVisible(true);
        this.scene.tweens.add({
            targets: g,
            alpha: 0,
            scale: 1.06,
            duration: 170,
            ease: 'Quad.easeOut',
            onComplete: () => g.setVisible(false),
        });
    }

    /** Hero took damage: Bulwark of Thorns spike burst */
    private onHeroHurt(): void {
        const hero = this.heroRef;
        const rs = this.runStateRef;
        if (!hero || !rs || hero.isDead) return;
        if (!rs.hasEvolution('bulwark_of_thorns') || this.bulwarkCooldown > 0) return;
        this.bulwarkCooldown = 2;
        const dmg = Math.round(hero.maxHp * 0.3);
        for (const e of this.enemies) {
            if (!e.alive) continue;
            if (Phaser.Math.Distance.Between(hero.x, hero.y, e.x, e.y) - e.radius > 85) continue;
            this.applyDamageToEnemy(e, dmg, rs, 'hero', false, e.x - hero.x, e.y - hero.y, true);
            this.spawnShards(e.x, e.y, PALETTE.heroSage, 2);
        }
        for (let i = 0; i < 8; i++) {
            const a = (i / 8) * Phaser.Math.TAU;
            this.spawnShards(hero.x + Math.cos(a) * 30, hero.y + Math.sin(a) * 30, PALETTE.heroSageDark, 1);
        }
        this.sound.play('mortarHit', panFromX(hero.x));
    }

    private spawnIcicleStrike(x: number, y: number, radius: number, damage: number, slowFactor: number, slowDuration: number): void {
        const shards: IcicleStrike['shards'] = [];
        const n = 9;
        for (let i = 0; i < n; i++) {
            const a = (i / n) * Math.PI * 2 + Math.random() * 0.6;
            const r = i === 0 ? 0 : radius * (0.35 + Math.random() * 0.5);
            shards.push({ ox: Math.cos(a) * r, oy: Math.sin(a) * r * 0.7, delay: Math.random() * 0.12, len: 22 + Math.random() * 10 });
        }
        this.icicles.push({
            x,
            y,
            t: 0,
            radius,
            damage,
            slowFactor,
            slowDuration,
            landed: false,
            gfx: this.scene.add.graphics({ x, y }).setDepth(33),
            shards,
        });
    }

    private updateIcicles(dt: number, runState: RunState): void {
        for (let i = this.icicles.length - 1; i >= 0; i--) {
            const s = this.icicles[i];
            s.t += dt;
            if (!s.landed && s.t >= ICICLE_LAND_T) {
                s.landed = true;
                this.detonateSplash(s.x, s.y, s.radius, s.damage, PALETTE.frostBlue, s.slowFactor, s.slowDuration, true, false, runState, 1, undefined, 'frost');
                shakeCamera(this.scene, 60, 0.0012);
            }
            if (s.t >= ICICLE_END_T) {
                s.gfx.destroy();
                this.icicles.splice(i, 1);
                continue;
            }
            const g = s.gfx;
            g.clear();
            if (!s.landed) {
                // telegraph: pale frost ellipse closing in on the target area
                const k = s.t / ICICLE_LAND_T;
                g.fillStyle(PALETTE.frostBlue, 0.1 + 0.1 * k);
                g.fillEllipse(0, 0, s.radius * 2, s.radius * 1.4);
                g.lineStyle(2, PALETTE.frostBlue, 0.35 + 0.4 * k);
                g.strokeEllipse(0, 0, s.radius * 2 * (1.15 - 0.15 * k), s.radius * 1.4 * (1.15 - 0.15 * k));
            }
            for (const sh of s.shards) {
                const fallStart = ICICLE_LAND_T - 0.26 + sh.delay;
                const p = Phaser.Math.Clamp((s.t - fallStart) / (ICICLE_LAND_T - fallStart), 0, 1);
                if (s.t < fallStart) continue;
                const fade = s.landed ? 1 - (s.t - ICICLE_LAND_T) / (ICICLE_END_T - ICICLE_LAND_T) : 1;
                const drop = (1 - p * p) * 90;
                const tipX = sh.ox;
                const tipY = sh.oy - drop;
                const w = sh.len * 0.34;
                // paper icicle: light face + darker fold, tip pointing down
                g.fillStyle(0xeaf7fd, fade);
                g.fillTriangle(tipX - w, tipY - sh.len, tipX, tipY - sh.len, tipX, tipY);
                g.fillStyle(PALETTE.frostBlue, fade);
                g.fillTriangle(tipX, tipY - sh.len, tipX + w, tipY - sh.len, tipX, tipY);
                if (s.landed) {
                    g.fillStyle(PALETTE.slateDark, 0.12 * fade);
                    g.fillEllipse(tipX, tipY + 1, w * 2.4, 3);
                }
            }
        }
    }

    private spawnRuler(x: number, y: number, angle: number, speed: number, damage: number, range: number): void {
        const dist = Math.max(90, range);
        const gfx = this.scene.add.graphics({ x, y }).setDepth(38);
        drawSetSquare(gfx);
        this.rulers.push({
            x,
            y,
            sx: x,
            sy: y,
            dx: Math.cos(angle),
            dy: Math.sin(angle),
            dist,
            t: 0,
            // decelerating out-leg: x(u) = 1 - (1 - u)^2 starts at `speed` and stops at the far end
            outTime: (2 * dist) / speed,
            returning: false,
            speed,
            retSpeed: 0,
            damage,
            hitOut: new Set(),
            hitBack: new Set(),
            gfx,
            spin: angle,
            life: 0,
        });
    }

    private updateRulers(dt: number, hero: Hero, runState: RunState): void {
        for (let i = this.rulers.length - 1; i >= 0; i--) {
            const r = this.rulers[i];
            r.life += dt;
            r.spin += dt * 17;
            const px = r.x;
            const py = r.y;
            if (!r.returning) {
                r.t += dt;
                const u = Math.min(1, r.t / r.outTime);
                const k = 1 - (1 - u) * (1 - u);
                r.x = r.sx + r.dx * r.dist * k;
                r.y = r.sy + r.dy * r.dist * k;
                if (u >= 1) r.returning = true;
            } else {
                if (hero.isDead || r.life > 5) {
                    r.gfx.destroy();
                    this.rulers.splice(i, 1);
                    continue;
                }
                r.retSpeed = Math.min(r.speed * 1.2, r.retSpeed + r.speed * 3 * dt);
                const tx = hero.x - r.x;
                const ty = hero.y - r.y;
                const d = Math.hypot(tx, ty);
                if (d < 16) {
                    r.gfx.destroy();
                    this.rulers.splice(i, 1);
                    continue;
                }
                const step = Math.min(d, r.retSpeed * dt);
                r.x += (tx / d) * step;
                r.y += (ty / d) * step;
            }
            r.gfx.setPosition(r.x, r.y).setRotation(r.spin);

            const hitSet = r.returning ? r.hitBack : r.hitOut;
            const vx = r.x - px;
            const vy = r.y - py;
            for (const e of this.enemies) {
                if (!e.alive || hitSet.has(e)) continue;
                if (Phaser.Math.Distance.Between(r.x, r.y, e.x, e.y) > e.radius + RULER_HIT_RADIUS) continue;
                hitSet.add(e);
                let dmg = r.damage * (e.isFlying ? runState.airDamageMult : 1);
                // shieldbearers still block from the front, like a nail would (shield-ignore cards apply)
                if (e.frontalReduction > 0 && e.frontalConeDeg > 0 && isFrontalHit(e.getFaceDir(), vx, vy, e.frontalConeDeg)) {
                    dmg *= 1 - e.frontalReduction * (1 - runState.heroShieldIgnore);
                }
                dmg = Math.max(1, Math.round(dmg));
                const dealt = this.applyDamageToEnemy(e, dmg, runState, 'hero', false, vx, vy);
                if (dealt > 0 && e.alive) this.spawnShards(e.x, e.y, e.color, 2);
                this.sound.play('hit', panFromX(e.x));
            }
        }
    }

    private spawnHeroProjectile(
        x: number,
        y: number,
        angle: number,
        speed: number,
        damage: number,
        pierce: number,
        kind: 'heroArrow' | 'heroBolt' | 'heroNail',
        knockback = 0
    ): void {
        const muzzleX = x + Math.cos(angle) * 18;
        const muzzleY = y + Math.sin(angle) * 18;
        this.projectiles.push(
            new Projectile(this.scene, {
                kind,
                x: muzzleX,
                y: muzzleY,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                damage,
                color: kind === 'heroBolt' ? PALETTE.goldMustardDark : kind === 'heroNail' ? PALETTE.slateMid : PALETTE.heroSage,
                radius: kind === 'heroBolt' ? 6 : kind === 'heroNail' ? 4 : 5,
                pierce,
                knockback,
                maxLife: 1.5,
            })
        );
    }

    private findBestHeroTarget(hx: number, hy: number, range: number): Enemy | null {
        let best: Enemy | null = null;
        let bestScore = Infinity;
        for (const e of this.enemies) {
            if (!e.alive) continue;
            const d = Phaser.Math.Distance.Between(hx, hy, e.x, e.y);
            if (d > range) continue;
            // Prioritize Boss & Elites while still favoring nearby threats
            const weight = e.isBoss ? 0.5 : e.isStealth ? 0.45 : e.isElite ? 0.55 : 1;
            const score = d * weight;
            if (score < bestScore) {
                bestScore = score;
                best = e;
            }
        }
        return best;
    }

    private updateTurretFiring(dt: number, turrets: TurretSlot[], runState: RunState): void {
        for (const slot of turrets) {
            const stats = slot.getCurrentStats();
            if (!slot.turretType || !stats) continue;

            slot.fireCooldown = Math.max(0, slot.fireCooldown - dt);

            // Mortars cannot target flying enemies; Archer & Frost can hit air
            const canHitAir = slot.turretType !== 'mortar';
            const target = this.findNearestEnemy(slot.x, slot.y, stats.range, canHitAir);
            if (!target) continue;

            const angle = Phaser.Math.Angle.Between(slot.x, slot.y, target.x, target.y);
            slot.setAimAngle(angle);
            if (slot.fireCooldown > 0) continue;

            slot.recoil();
            const effectiveRate = runState.getEffectiveTurretFireRateMult() * slot.getEffectiveFireRateMult();
            slot.fireCooldown = Math.max(0.12, stats.fireInterval / effectiveRate);

            const baseDmg = stats.damage * runState.getEffectiveTurretDamageMult() * slot.getEffectiveDamageMult();
            const mx = slot.x + Math.cos(angle) * 18;
            const my = slot.y + Math.sin(angle) * 18;

            if (slot.turretType === 'archer') {
                slot.shotCounter += 1;
                const isTwinShot = runState.hasTwinBowstring && slot.shotCounter % 3 === 0;
                // Volley fans its arrows; Twin Bowstring adds one more arrow to the fan
                const count = (stats.volley ?? 1) + (isTwinShot ? 1 : 0);
                const fanStep = 0.13;
                const angles: number[] = [];
                for (let i = 0; i < count; i++) angles.push(angle + (i - (count - 1) / 2) * fanStep);
                for (const a of angles) {
                    const amx = slot.x + Math.cos(a) * 18;
                    const amy = slot.y + Math.sin(a) * 18;
                    this.projectiles.push(
                        new Projectile(this.scene, {
                            kind: 'archerArrow',
                            x: amx,
                            y: amy,
                            vx: Math.cos(a) * 540,
                            vy: Math.sin(a) * 540,
                            damage: Math.round(baseDmg),
                            color: PALETTE.heroSageDark,
                            radius: 4.5,
                            bounces: runState.archerRicochetCount,
                            pierce: stats.pierce ?? 0,
                            maxLife: 1.4,
                        })
                    );
                }
                this.sound.play('shoot', panFromX(slot.x));
            } else if (slot.turretType === 'frost' && stats.icicleRain) {
                this.spawnIcicleStrike(
                    target.x,
                    target.y,
                    stats.splashRadius ?? 96,
                    Math.round(baseDmg),
                    stats.slowFactor ?? 0.6,
                    stats.slowDuration ?? 2.4
                );
                this.sound.play('frost', panFromX(slot.x));
            } else if (slot.turretType === 'frost') {
                this.projectiles.push(
                    new Projectile(this.scene, {
                        kind: 'frostOrb',
                        x: mx,
                        y: my,
                        vx: Math.cos(angle) * 390,
                        vy: Math.sin(angle) * 390,
                        damage: Math.round(baseDmg),
                        color: PALETTE.frostBlue,
                        radius: 6.5,
                        splashRadius: stats.splashRadius ?? 96,
                        slowFactor: stats.slowFactor ?? 0.6,
                        slowDuration: stats.slowDuration ?? 2.4,
                        maxLife: 1.5,
                    })
                );
                this.sound.play('frost', panFromX(slot.x));
            } else {
                const mortarDmg = Math.round(baseDmg * runState.mortarDamageMult);
                const mortarSplash = Math.round((stats.splashRadius ?? 90) * runState.mortarSplashMult);
                this.projectiles.push(
                    new Projectile(this.scene, {
                        kind: 'mortarShell',
                        x: mx,
                        y: my,
                        vx: 0,
                        vy: 0,
                        damage: mortarDmg,
                        color: PALETTE.mortarClay,
                        radius: 7.5,
                        splashRadius: mortarSplash,
                        targetX: target.x,
                        targetY: target.y,
                    })
                );
                this.sound.play('mortar', panFromX(slot.x));
            }
        }
    }

    private findNearestEnemy(x: number, y: number, range: number, canHitAir = true): Enemy | null {
        let best: Enemy | null = null;
        let bestDist = range;
        for (const e of this.enemies) {
            if (!e.alive) continue;
            if (!canHitAir && e.isFlying) continue;
            // Towers can't see Infiltrators (their splash still lands on them)
            if (e.isStealth) continue;
            const d = Phaser.Math.Distance.Between(x, y, e.x, e.y);
            if (d <= bestDist) {
                bestDist = d;
                best = e;
            }
        }
        return best;
    }

    private updateProjectiles(dt: number, runState: RunState, hero: Hero, turrets: TurretSlot[]): void {
        for (const p of this.projectiles) {
            if (!p.alive) continue;
            const mortarLanded = p.update(dt);

            if (p.kind === 'mortarShell') {
                if (mortarLanded) {
                    this.handlePrimaryMortarImpact(p, runState);
                }
                continue;
            }

            if (p.isHostile) {
                // Enemy spears can hit Hero or built Turrets
                if (!hero.isDead) {
                    const dh = Phaser.Math.Distance.Between(p.x, p.y, hero.x, hero.y);
                    if (dh <= hero.radius + p.radius) {
                        hero.takeDamage(p.damage);
                        this.sound.play('hit', panFromX(hero.x));
                        p.alive = false;
                        continue;
                    }
                }
                for (const t of turrets) {
                    if (!t.turretType) continue;
                    const dtT = Phaser.Math.Distance.Between(p.x, p.y, t.x, t.y);
                    if (dtT <= 20 + p.radius) {
                        t.takeDamage(p.damage * BALANCE.spearTurretDamageMult);
                        this.sound.play('wallHit', panFromX(t.x));
                        p.alive = false;
                        break;
                    }
                }
                continue;
            }

            // Friendly projectile vs Enemies
            for (const e of this.enemies) {
                if (!e.alive || p.hitEnemies.has(e)) continue;
                // Swept test along this frame's path, so fast shots can't skip past an enemy between frames
                const dist = distanceToSegment(e.x, e.y, p.prevX, p.prevY, p.x, p.y);
                if (dist <= e.radius + p.radius + 2) {
                    p.hitEnemies.add(e);
                    if (p.kind === 'frostOrb') {
                        // Frost splash ignores shields and hits air (hitsAir = true)
                        this.detonateSplash(
                            p.x,
                            p.y,
                            p.splashRadius,
                            p.damage,
                            PALETTE.frostBlue,
                            p.slowFactor,
                            p.slowDuration,
                            true,
                            false,
                            runState,
                            1,
                            undefined,
                            'frost'
                        );
                        p.alive = false;
                        break;
                    } else {
                        let dmg = p.damage;
                        // Skyward Volley bonus for Hero & Archer Tower vs flying units
                        if (
                            e.isFlying &&
                            (p.kind === 'heroArrow' || p.kind === 'heroBolt' || p.kind === 'heroNail' || p.kind === 'heroWave' || p.kind === 'archerArrow')
                        ) {
                            dmg = Math.round(dmg * runState.airDamageMult);
                        }

                        // Skyward Net evolution: Archer arrows hitting air gain +35% crit & +2 extra ricochets
                        if (e.isFlying && p.kind === 'archerArrow' && runState.hasEvolution('sky_net')) {
                            dmg = Math.round(dmg * 1.35);
                            if (!p.skyNetBoosted) {
                                p.skyNetBoosted = true;
                                p.bouncesLeft += 2;
                            }
                        }

                        // Shieldbreaker Volley evolution: Hero arrows shatter shields & emit shard burst
                        let triggeredShieldShatter = false;
                        if (
                            (p.kind === 'heroArrow' || p.kind === 'heroBolt') &&
                            e.frontalReduction > 0 &&
                            runState.hasEvolution('shield_shatter')
                        ) {
                            if (e.shatterShield()) {
                                triggeredShieldShatter = true;
                                this.spawnShards(e.x, e.y, PALETTE.slateDark, 8);
                                this.spawnShards(e.x, e.y, PALETTE.goldMustard, 4);
                                this.showImpactCallout(e.x, e.y - e.radius - 10, t('fx.break'), DAMAGE_NUMBER_COLORS.crossbow);
                                this.triggerPositiveHitStop(25);
                                shakeCamera(this.scene, 75, 0.0018);
                                this.detonateSplash(
                                    e.x,
                                    e.y,
                                    75,
                                    Math.max(1, Math.round(p.damage * 0.45)),
                                    PALETTE.goldMustardDark,
                                    1,
                                    0,
                                    true,
                                    false,
                                    runState,
                                    1,
                                    undefined,
                                    'hero'
                                );
                            }
                        }

                        // Frontal shield check (Shieldbearer)
                        let wasBlocked = false;
                        if (
                            !triggeredShieldShatter &&
                            e.frontalReduction > 0 &&
                            e.frontalConeDeg > 0 &&
                            isFrontalHit(e.getFaceDir(), p.vx, p.vy, e.frontalConeDeg)
                        ) {
                            let reduction = e.frontalReduction;
                            if (p.kind === 'heroBolt') {
                                reduction *= 0.5;
                            }
                            if ((p.kind === 'heroArrow' || p.kind === 'heroBolt' || p.kind === 'heroNail') && runState.heroShieldIgnore > 0) {
                                reduction *= 1 - runState.heroShieldIgnore;
                            }
                            dmg = Math.max(1, Math.round(dmg * (1 - reduction)));
                            wasBlocked = reduction > 0.05;
                        }

                        const dealt = this.applyDamageToEnemy(
                            e,
                            dmg,
                            runState,
                            sourceForProjectile(p.kind),
                            false,
                            p.vx,
                            p.vy,
                            p.kind === 'heroBolt' || triggeredShieldShatter
                        );
                        // paper chips fly off on every direct hit (pooled particles, cheap)
                        if (dealt > 0 && e.alive) this.spawnShards(p.x, p.y, e.color, 2);

                        if (p.kind === 'heroBolt') {
                            this.showDamageNumber(e.x, e.y - e.radius, dealt, DAMAGE_NUMBER_COLORS.crossbow, true);
                        } else if (
                            p.kind === 'heroArrow' ||
                            p.kind === 'heroNail' ||
                            p.kind === 'heroWave'
                        ) {
                            const isFatal = !e.alive;
                            this.showDamageNumber(
                                e.x,
                                e.y - e.radius,
                                dealt,
                                isFatal ? DAMAGE_NUMBER_COLORS.crossbow : DAMAGE_NUMBER_COLORS.hero,
                                isFatal || triggeredShieldShatter
                            );
                        }
                        if (!e.alive && (p.kind === 'heroArrow' || p.kind === 'heroBolt' || p.kind === 'heroNail' || p.kind === 'heroWave')) {
                            this.spawnHitRing(e.x, e.y, PALETTE.heroSage, Math.max(18, e.radius + 6));
                        }
                        if (p.knockback > 0 && !e.isBoss) {
                            const speed = Math.hypot(p.vx, p.vy) || 1;
                            e.knockback((p.vx / speed) * p.knockback, (p.vy / speed) * p.knockback);
                        }
                        // Fortress Protocol: sentry shots chill
                        if (p.kind === 'sentryShot' && runState.hasEvolution('fortress_protocol') && e.alive) {
                            e.applySlow(0.6, 1.2);
                        }

                        if (wasBlocked) {
                            if (e.blockFxCooldown <= 0) {
                                e.blockFxCooldown = 0.08;
                                const face = e.getFaceDir();
                                this.spawnShards(e.x + face * (e.radius + 4), e.y, PALETTE.slateMid, 3);
                                this.sound.play('block', panFromX(e.x));
                            }
                        } else {
                            this.sound.play(triggeredShieldShatter ? 'shatter' : 'hit', panFromX(e.x));
                        }

                        // Ricochet Arrows (Archer Tower)
                        if (p.kind === 'archerArrow' && p.bouncesLeft > 0) {
                            const preferAir = runState.hasEvolution('sky_net');
                            const nextTarget = this.findRicochetTarget(e.x, e.y, 185, p.hitEnemies, preferAir);
                            if (nextTarget) {
                                p.bouncesLeft -= 1;
                                p.damage = Math.max(1, Math.round(p.damage * 0.5));
                                const ang = Phaser.Math.Angle.Between(p.x, p.y, nextTarget.x, nextTarget.y);
                                p.redirectTo(Math.cos(ang) * 560, Math.sin(ang) * 560, 0.7);
                                this.spawnShards(e.x, e.y, PALETTE.heroSage, 3);
                                break;
                            }
                        }

                        if (p.pierceLeft > 0) {
                            p.pierceLeft -= 1;
                        } else {
                            p.alive = false;
                            break;
                        }
                    }
                }
            }
        }
    }

    /** Hero skill damage entry point (same Brittle Frost rules as everything else). */
    public dealSkillDamage(e: Enemy, damage: number, runState: RunState, hitDirX = 0, hitDirY = 0, heavy = true): number {
        return this.applyDamageToEnemy(e, damage, runState, 'skill', false, hitDirX, hitDirY, heavy);
    }

    public addProjectile(p: Projectile): void {
        this.projectiles.push(p);
    }

    private triggerPositiveHitStop(ms: number): void {
        if (this.positiveHitStopCd > 0 || !this.onHitStop) return;
        this.positiveHitStopCd = POSITIVE_HIT_STOP_COOLDOWN;
        this.onHitStop(ms);
    }

    /**
     * Applies damage (with Brittle Frost), records effective (non-overkill) damage by source,
     * and returns the mitigated hit amount. When Vanguard's Last Stand is active, the bonus
     * portion of melee damage is credited to `skill`.
     */
    private applyDamageToEnemy(
        e: Enemy,
        rawDamage: number,
        runState: RunState,
        source: DamageSource,
        splitLastStand = false,
        hitDirX = 0,
        hitDirY = 0,
        heavy = false
    ): number {
        if (!e.alive) return 0;
        const brittleMult = e.isSlowed && runState.brittleFrostBonus > 0 ? 1 + runState.brittleFrostBonus : 1;
        const dealt = Math.max(1, Math.round(rawDamage * brittleMult));
        const final = e.mitigate(dealt);
        const effective = Math.min(e.hp, final);
        e.lastHitSource = source;
        e.takeDamage(dealt, hitDirX, hitDirY, heavy);
        if (effective > 0) {
            if (splitLastStand && source === 'hero' && LAST_STAND.damageMult > 1) {
                const skillShare = Math.round(effective * (1 - 1 / LAST_STAND.damageMult));
                runState.recordDamage('skill', skillShare);
                runState.recordDamage('hero', effective - skillShare);
            } else {
                runState.recordDamage(source, effective);
            }
        }
        return final;
    }

    /** Public wrapper so the scene can show crisp Morandi paper callouts (e.g. Wave Cleared). */
    public showBannerCallout(x: number, y: number, label: string, color: string): void {
        this.showImpactCallout(x, y, label, color);
    }

    /** Subtle expanding paper-crisp impact ring (zero neon glow, clean Morandi stroke). */
    private spawnHitRing(x: number, y: number, color: number, maxRadius: number): void {
        const ring = this.scene.add
            .circle(x, y, 6, color, 0.12)
            .setStrokeStyle(2, color, 0.72)
            .setDepth(38);
        this.scene.tweens.add({
            targets: ring,
            scale: maxRadius / 6,
            alpha: 0,
            duration: 190,
            ease: 'Cubic.easeOut',
            onComplete: () => ring.destroy(),
        });
    }

    /** Crisp paper-outlined callout badge for high-impact events (BREAK!, SHATTER!, EXECUTE!, STREAK!). */
    private showImpactCallout(x: number, y: number, label: string, color: string): void {
        let txt = this.calloutTexts[this.calloutCursor];
        if (!txt) {
            txt = this.scene.add
                .text(0, 0, '', {
                    fontFamily: 'system-ui, -apple-system, sans-serif',
                    fontSize: '13px',
                    fontStyle: 'bold',
                    stroke: PALETTE.bgHex,
                    strokeThickness: 4,
                    letterSpacing: 0.8,
                })
                .setOrigin(0.5)
                .setDepth(45);
            this.calloutTexts[this.calloutCursor] = txt;
        }
        this.calloutCursor = (this.calloutCursor + 1) % CALLOUT_POOL;

        this.scene.tweens.killTweensOf(txt);
        txt.setText(label)
            .setColor(color)
            .setPosition(x, y)
            .setAlpha(1)
            .setScale(0.75)
            .setVisible(true);
        this.scene.tweens.add({
            targets: txt,
            y: y - 28,
            scale: 1.08,
            alpha: 0,
            duration: 680,
            ease: 'Cubic.easeOut',
            onComplete: () => txt.setVisible(false),
        });
    }

    /** Small paper-white-outlined number that pops up and drifts away. Pooled, so a big blast can't flood the scene. */
    private showDamageNumber(x: number, y: number, amount: number, color: string, big = false): void {
        let txt = this.damageTexts[this.damageTextCursor];
        if (!txt) {
            txt = this.scene.add
                .text(0, 0, '', {
                    fontFamily: 'system-ui, -apple-system, sans-serif',
                    fontSize: '13px',
                    fontStyle: 'bold',
                    stroke: PALETTE.bgHex,
                    strokeThickness: 3.5,
                })
                .setOrigin(0.5)
                .setDepth(44);
            this.damageTexts[this.damageTextCursor] = txt;
        }
        this.damageTextCursor = (this.damageTextCursor + 1) % DAMAGE_NUMBER_POOL;

        this.scene.tweens.killTweensOf(txt);
        txt.setText(big ? `${amount}!` : String(amount))
            .setColor(color)
            .setPosition(x + Phaser.Math.Between(-7, 7), y)
            .setAlpha(1)
            .setScale(big ? 1.32 : 0.96)
            .setVisible(true);
        this.scene.tweens.add({
            targets: txt,
            y: y - (big ? 32 : 24),
            scale: big ? 1.04 : 0.92,
            alpha: 0,
            duration: big ? 680 : 540,
            ease: 'Cubic.easeOut',
            onComplete: () => txt.setVisible(false),
        });
    }

    private findRicochetTarget(
        x: number,
        y: number,
        range: number,
        exclude: Set<Enemy>,
        preferAir: boolean
    ): Enemy | null {
        let bestAir: Enemy | null = null;
        let bestAirDist = range;
        let bestAny: Enemy | null = null;
        let bestAnyDist = range;

        for (const e of this.enemies) {
            if (!e.alive || exclude.has(e)) continue;
            const d = Phaser.Math.Distance.Between(x, y, e.x, e.y);
            if (d > range) continue;
            if (preferAir && e.isFlying && d < bestAirDist) {
                bestAirDist = d;
                bestAir = e;
            }
            if (d < bestAnyDist) {
                bestAnyDist = d;
                bestAny = e;
            }
        }
        return bestAir ?? bestAny;
    }

    private handlePrimaryMortarImpact(p: Projectile, runState: RunState): void {
        let blastRadius = p.splashRadius;
        let hasThermalShock = false;

        if (runState.hasEvolution('thermal_shock')) {
            for (const e of this.enemies) {
                if (!e.alive || e.isFlying || !e.isSlowed) continue;
                if (Phaser.Math.Distance.Between(p.x, p.y, e.x, e.y) <= blastRadius + e.radius) {
                    hasThermalShock = true;
                    break;
                }
            }
            if (hasThermalShock) {
                blastRadius = Math.round(blastRadius * 1.25);
            }
        }

        // Mortar splash ignores shields AND excludes flying units (hitsAir = false)
        const splashRes = this.detonateSplash(
            p.x,
            p.y,
            blastRadius,
            p.damage,
            PALETTE.mortarClay,
            1,
            0,
            false,
            true,
            runState,
            hasThermalShock ? 1.45 : 1,
            DAMAGE_NUMBER_COLORS.mortar,
            'mortar'
        );
        if (splashRes.kills >= 3) {
            this.showImpactCallout(p.x, p.y - 22, t('fx.multiKill'), DAMAGE_NUMBER_COLORS.mortar);
            this.triggerPositiveHitStop(26);
            shakeCamera(this.scene, 90, 0.0022);
        }

        if (hasThermalShock) {
            const frostRing = this.scene.add
                .circle(p.x, p.y, 14, PALETTE.frostBlue, 0.14)
                .setStrokeStyle(3, PALETTE.frostBlue, 0.85)
                .setDepth(39);
            this.scene.tweens.add({
                targets: frostRing,
                scale: blastRadius / 14,
                alpha: 0,
                duration: 280,
                ease: 'Cubic.easeOut',
                onComplete: () => frostRing.destroy(),
            });
            this.spawnShards(p.x, p.y, PALETTE.frostBlue, 6);
        }

        if (runState.hasScorchedEarth) {
            this.spawnScorchZone(p.x, p.y, Math.round(p.splashRadius * 0.85), p.damage * 0.32, 3.5);
        }

        if (runState.hasClusterShells) {
            this.spawnClusterBombs(p.x, p.y, Math.max(1, Math.round(p.damage * 0.4)));
        }
    }

    private spawnScorchZone(x: number, y: number, radius: number, dps: number, duration: number): void {
        const field = this.blast.addFireField(x, y, radius, duration);

        this.scorchZones.push({
            x,
            y,
            radius,
            dps,
            remaining: duration,
            duration,
            tickAccum: 0.15,
            field,
        });
    }

    private updateScorchZones(dt: number, runState: RunState): void {
        const tickInterval = 0.25;
        for (let i = this.scorchZones.length - 1; i >= 0; i--) {
            const z = this.scorchZones[i];
            z.remaining -= dt;
            z.tickAccum += dt;

            if (z.tickAccum >= tickInterval) {
                z.tickAccum -= tickInterval;
                const tickDmg = Math.max(1, Math.round(z.dps * tickInterval));
                for (const e of this.enemies) {
                    if (!e.alive || e.isFlying) continue;
                    if (Phaser.Math.Distance.Between(z.x, z.y, e.x, e.y) <= z.radius + e.radius) {
                        this.blast.setBurning(e, e.x, e.y, e.radius);
                        this.applyDamageToEnemy(e, tickDmg, runState, 'mortar');
                    }
                }
            }

            if (z.remaining <= 0) {
                this.blast.removeFireField(z.field);
                this.scorchZones.splice(i, 1);
            }
        }
    }

    private spawnClusterBombs(x: number, y: number, damage: number): void {
        const baseAngle = Math.random() * Phaser.Math.TAU;
        for (let i = 0; i < 3; i++) {
            const ang = baseAngle + (i * Phaser.Math.TAU) / 3 + Phaser.Math.FloatBetween(-0.22, 0.22);
            const dist = Phaser.Math.FloatBetween(42, 62);
            const tx = Phaser.Math.Clamp(x + Math.cos(ang) * dist, 24, 1256);
            const ty = Phaser.Math.Clamp(y + Math.sin(ang) * dist, 76, 680);

            const shape = this.scene.add.graphics({ x, y }).setDepth(38);
            shape.fillStyle(PALETTE.slateDark, 1);
            shape.fillCircle(0, 0, 5);
            shape.fillStyle(PALETTE.goldMustard, 1);
            shape.fillCircle(-1, -1, 2.5);

            this.clusterBombs.push({
                startX: x,
                startY: y,
                targetX: tx,
                targetY: ty,
                x,
                y,
                elapsed: 0,
                duration: 0.42,
                damage,
                splashRadius: 56,
                shape,
            });
        }
    }

    private updateClusterBombs(dt: number, runState: RunState): void {
        for (let i = this.clusterBombs.length - 1; i >= 0; i--) {
            const b = this.clusterBombs[i];
            b.elapsed += dt;
            const t = Math.min(1, b.elapsed / b.duration);
            const gx = Phaser.Math.Linear(b.startX, b.targetX, t);
            const gy = Phaser.Math.Linear(b.startY, b.targetY, t);
            const arc = Math.sin(t * Math.PI) * 28;
            b.x = gx;
            b.y = gy - arc;
            b.shape.setPosition(b.x, b.y);

            if (t >= 1) {
                this.detonateSplash(
                    b.targetX,
                    b.targetY,
                    b.splashRadius,
                    b.damage,
                    PALETTE.mortarClay,
                    1,
                    0,
                    false,
                    true,
                    runState,
                    1,
                    undefined,
                    'mortar'
                );
                b.shape.destroy();
                this.clusterBombs.splice(i, 1);
            }
        }
    }

    private detonateSplash(
        x: number,
        y: number,
        radius: number,
        damage: number,
        color: number,
        slowFactor: number,
        slowDuration: number,
        hitsAir: boolean,
        isMortarBlast = false,
        runState?: RunState,
        slowedBonusMult = 1,
        damageNumberColor?: string,
        source: DamageSource = 'mortar'
    ): { hits: number; kills: number } {
        if (isMortarBlast) {
            this.playMortarBlastVfx(x, y, radius);
            this.sound.play('mortarHit', panFromX(x));
        } else {
            const ring = this.scene.add.circle(x, y, 10, color, 0.16).setStrokeStyle(2.5, color, 0.7).setDepth(34);
            this.scene.tweens.add({
                targets: ring,
                scale: radius / 10,
                alpha: 0,
                duration: 240,
                ease: 'Cubic.easeOut',
                onComplete: () => ring.destroy(),
            });
            this.spawnShards(x, y, color, 5);
        }

        let hits = 0;
        let kills = 0;
        const heavy = isMortarBlast || slowedBonusMult > 1;
        for (const e of this.enemies) {
            if (!e.alive) continue;
            if (!hitsAir && e.isFlying) continue;
            const d = Phaser.Math.Distance.Between(x, y, e.x, e.y);
            if (d <= radius + e.radius) {
                hits += 1;
                const effDmg = e.isSlowed && slowedBonusMult > 1 ? Math.round(damage * slowedBonusMult) : damage;
                let dealt = effDmg;
                if (runState) {
                    dealt = this.applyDamageToEnemy(e, effDmg, runState, source, false, e.x - x, e.y - y, heavy);
                } else {
                    dealt = e.mitigate(effDmg);
                    e.takeDamage(effDmg, e.x - x, e.y - y, heavy);
                }
                if (!e.alive) kills += 1;
                if (damageNumberColor) {
                    this.showDamageNumber(e.x, e.y - e.radius, dealt, damageNumberColor);
                }
                if (slowFactor < 1 && slowDuration > 0) {
                    e.applySlow(slowFactor, slowDuration);
                }
            }
        }
        return { hits, kills };
    }

    /** Multi-layered Morandi paper-cut artillery explosion (no neon/glow/flashing). */
    private playMortarBlastVfx(x: number, y: number, radius: number): void {
        // 1. Torn-paper crater, folding paper petals and smoke puffs (BlastFx)
        this.blast.mortarBlast(x, y, radius);

        // 2. Warm clay core burst expanding cleanly
        const core = this.scene.add.circle(x, y, 12, PALETTE.mortarClay, 0.52).setDepth(39);
        this.scene.tweens.add({
            targets: core,
            scale: (radius * 0.55) / 12,
            alpha: 0,
            duration: 210,
            ease: 'Cubic.easeOut',
            onComplete: () => core.destroy(),
        });

        // 3. Paper-white inner pop
        const pop = this.scene.add.circle(x, y, 8, PALETTE.paperWhite, 0.85).setDepth(40);
        this.scene.tweens.add({
            targets: pop,
            scale: 2.6,
            alpha: 0,
            duration: 150,
            ease: 'Quad.easeOut',
            onComplete: () => pop.destroy(),
        });

        // 4. Outer AoE shockwave ring matching actual splash radius
        const outerRing = this.scene.add
            .circle(x, y, 14, PALETTE.mortarClay, 0.12)
            .setStrokeStyle(3, PALETTE.mortarClay, 0.85)
            .setDepth(38);
        this.scene.tweens.add({
            targets: outerRing,
            scale: radius / 14,
            alpha: 0,
            duration: 300,
            ease: 'Cubic.easeOut',
            onComplete: () => outerRing.destroy(),
        });

        // 5. Crisp dark slate secondary rim for paper-cut contrast
        const slateRing = this.scene.add
            .circle(x, y, 12)
            .setStrokeStyle(2, PALETTE.slateDark, 0.45)
            .setDepth(38);
        this.scene.tweens.add({
            targets: slateRing,
            scale: (radius * 0.82) / 12,
            alpha: 0,
            duration: 250,
            ease: 'Cubic.easeOut',
            onComplete: () => slateRing.destroy(),
        });

        // 6. Paper-cut debris shards in clay, slate, and mustard sparks
        this.spawnShards(x, y, PALETTE.mortarClay, 6);
        this.spawnShards(x, y, PALETTE.slateDark, 4);
        this.spawnShards(x, y, PALETTE.goldMustard, 3);
    }

    private updateEnemies(
        dt: number,
        hero: Hero,
        citadel: CitadelCore,
        walls: WallSegment[],
        turrets: TurretSlot[],
        barricades: OutpostBarricade[],
        callbacks: CombatCallbacks
    ): void {
        // Pre-group walls & barricades by side once per frame (avoid per-enemy filtering)
        const wallsBySide: Record<Side, WallSegment[]> = { left: [], right: [] };
        const breachedBySide: Record<Side, WallSegment | null> = { left: null, right: null };
        const gateBySide: Record<Side, WallSegment | null> = { left: null, right: null };
        for (const w of walls) {
            wallsBySide[w.side].push(w);
            if (!w.isIntact && !breachedBySide[w.side]) {
                breachedBySide[w.side] = w;
            }
            if (w.isGate) {
                gateBySide[w.side] = w;
            }
        }

        const barricadesBySide: Record<Side, OutpostBarricade[]> = { left: [], right: [] };
        for (const b of barricades) {
            barricadesBySide[b.side].push(b);
        }

        const heroRegion = regionOf(hero.x);

        // War Drummer aura: allies (not the drummer itself) within reach move faster; auras don't stack
        const drummers: Enemy[] = [];
        for (const e of this.enemies) {
            if (e.alive && e.auraRadius > 0) drummers.push(e);
        }
        for (const e of this.enemies) {
            let buff = 1;
            for (const d of drummers) {
                if (d === e || e.isBoss) continue;
                if (Phaser.Math.Distance.Between(d.x, d.y, e.x, e.y) <= d.auraRadius) {
                    buff = Math.max(buff, d.auraSpeedMult);
                }
            }
            e.auraBuffMult = buff;
        }

        // Shield Aura elites: allies (not the carrier, not Bosses) within reach take less damage; auras don't stack
        const shielders: Enemy[] = [];
        for (const e of this.enemies) {
            if (e.alive && e.hasAffix('shieldAura')) shielders.push(e);
        }
        const auraR = AFFIX_TUNING.shieldAuraRadius;
        for (const e of this.enemies) {
            let mult = 1;
            if (!e.isBoss) {
                for (const s of shielders) {
                    if (s === e) continue;
                    if (Phaser.Math.Distance.Between(s.x, s.y, e.x, e.y) <= auraR) {
                        mult = AFFIX_TUNING.shieldAuraDamageMult;
                        break;
                    }
                }
            }
            e.auraDamageMult = mult;
        }

        // Talisman Menders: periodic heal pulse on allies in reach (Bosses get a smaller share)
        for (const m of this.enemies) {
            if (!m.alive || m.healRadius <= 0) continue;
            m.healTimer -= dt;
            if (m.healTimer > 0) continue;
            m.healTimer = m.healInterval;
            let healedAny = false;
            for (const o of this.enemies) {
                if (!o.alive || o.hp >= o.maxHp) continue;
                if (Phaser.Math.Distance.Between(m.x, m.y, o.x, o.y) > m.healRadius) continue;
                const share = o.isBoss ? m.healRatio * 0.25 : o === m ? m.healRatio * 0.5 : m.healRatio;
                if (o.heal(o.maxHp * share) > 0) {
                    healedAny = true;
                    this.spawnHealMote(o.x, o.y - o.radius);
                }
            }
            if (healedAny) this.playHealPulse(m.x, m.y, m.healRadius);
        }

        // Built towers per front, for Sappers
        const towersBySide: Record<Side, TurretSlot[]> = { left: [], right: [] };
        for (const t of turrets) {
            if (t.turretType) towersBySide[t.side].push(t);
        }

        for (const e of this.enemies) {
            if (!e.alive) continue;
            e.updateTimers(dt);

            // 0a. Infiltrators ignore walls, gates and barricades
            if (e.isStealth) {
                if (this.updateInfiltrator(e, dt, hero, turrets, citadel, callbacks)) return;
                continue;
            }

            // 0. Flying enemies (Paper Kite): bypass walls, gate, barricades & hero aggro; fly straight to Citadel with 18px sine sway
            if (e.isFlying && e.huntsTowers) {
                let prey: TurretSlot | null = null;
                let best = Infinity;
                for (const t of turrets) {
                    if (!t.turretType) continue;
                    const d = Phaser.Math.Distance.Between(e.x, e.y, t.x, t.y);
                    if (d < best) {
                        best = d;
                        prey = t;
                    }
                }
                if (prey) {
                    if (best > e.radius + 20) {
                        e.moveToward(prey.x, prey.y - 6, dt);
                    } else if (e.attackCooldown <= 0) {
                        e.attackCooldown = e.beginAttack();
                        this.playStrike(e, prey.x, prey.y);
                        prey.takeDamage(e.damage * e.turretDamageMult);
                        this.spawnShards(prey.x, prey.y, PALETTE.slateMid, 2);
                        this.sound.play('wallHit', panFromX(prey.x));
                    }
                    continue;
                }
                // no towers standing: falls through to the Citadel run below
            }

            if (e.isFlying) {
                const distCore = Phaser.Math.Distance.Between(e.x, e.y, citadel.x, citadel.y);
                if (distCore <= citadel.radius + e.radius + 8) {
                    if (e.attackCooldown <= 0) {
                        e.attackCooldown = e.beginAttack();
                        this.playStrike(e, citadel.x, citadel.y);
                        const destroyed = citadel.takeDamage(e.damage);
                        this.sound.play('wallHit', panFromX(citadel.x));
                        if (destroyed) {
                            callbacks.onCitadelDestroyed();
                            return;
                        }
                    }
                } else {
                    const ux = (citadel.x - e.x) / distCore;
                    const uy = (citadel.y - e.y) / distCore;
                    const perpX = -uy;
                    const perpY = ux;
                    const swayFade = Phaser.Math.Clamp((distCore - 72) / 96, 0, 1);
                    const sway = Math.sin(e.flyAge * 3.1 + e.flyPhase) * 18 * swayFade;
                    e.moveToward(citadel.x + perpX * sway, citadel.y + perpY * sway, dt);
                }
                continue;
            }

            const front = FRONTS[e.side];
            const sideWalls = wallsBySide[e.side];
            const sideBarricades = barricadesBySide[e.side];
            const breachedWall = breachedBySide[e.side];
            const cityGate = gateBySide[e.side] ?? sideWalls[0];
            const outDist = outward(e.x, front);

            // 1. Check wild outpost barricade interception on this enemy's own front
            let blockingBarricade: OutpostBarricade | null = null;
            for (const b of sideBarricades) {
                if (!b.isIntact) continue;
                const distOutOfBar = outwardFrom(e.x, b.x, front);
                if (distOutOfBar >= -6 && distOutOfBar <= 86 && Math.abs(e.y - b.y) <= b.height / 2 + 16) {
                    blockingBarricade = b;
                    break;
                }
            }

            if (blockingBarricade) {
                const stopX = stopXOutsideBarricade(blockingBarricade.x, blockingBarricade.width, front, e.radius);
                if (outwardFrom(e.x, stopX, front) > 4) {
                    e.moveToward(stopX, blockingBarricade.y, dt);
                } else if (e.attackCooldown <= 0) {
                    e.attackCooldown = e.beginAttack();
                    this.playStrike(e, blockingBarricade.x, e.y);
                    blockingBarricade.takeDamage(e.damage * e.wallDamageMult);
                    this.sound.play('wallHit', panFromX(blockingBarricade.x));
                }
                continue;
            }

            // 2. Spear thrower: attacks Hero or built Turrets from outside its front wall
            if (e.type === 'spear' && outDist > outward(outerEdgeX(front), front) + 36) {
                const rangedTarget = this.findSpearTarget(e, hero, turrets);
                if (rangedTarget) {
                    if (e.attackCooldown <= 0) {
                        e.attackCooldown = e.beginAttack();
                        this.playStrike(e, rangedTarget.x, rangedTarget.y);
                        const angle = Phaser.Math.Angle.Between(e.x, e.y, rangedTarget.x, rangedTarget.y);
                        this.projectiles.push(
                            new Projectile(this.scene, {
                                kind: 'enemySpear',
                                x: e.x,
                                y: e.y,
                                vx: Math.cos(angle) * 320,
                                vy: Math.sin(angle) * 320,
                                damage: e.damage,
                                color: PALETTE.enemySpear,
                                radius: 4.5,
                                maxLife: 1.6,
                            })
                        );
                    }
                    continue;
                }
            }

            // 3. Melee aggro on Hero if in same region or this enemy's front is breached
            if (!hero.isDead) {
                const distHero = Phaser.Math.Distance.Between(e.x, e.y, hero.x, hero.y);
                const sameSide = regionOf(e.x) === heroRegion || breachedWall !== null;
                if (sameSide && distHero <= Math.max(e.attackRange + hero.radius, 34)) {
                    this.strikeHero(e, hero);
                    continue;
                }
                if (sameSide && e.type !== 'siege' && !e.isBoss && distHero < 88) {
                    e.moveToward(hero.x, hero.y, dt);
                    continue;
                }
            }

            // 4. Inside safe zone (past own wall inner edge): march straight to centered Citadel Core
            if (outwardFrom(e.x, innerEdgeX(front), front) <= 6) {
                const distCore = Phaser.Math.Distance.Between(e.x, e.y, citadel.x, citadel.y);
                if (distCore <= citadel.radius + e.radius + 8) {
                    if (e.attackCooldown <= 0) {
                        e.attackCooldown = e.beginAttack();
                        this.playStrike(e, citadel.x, citadel.y);
                        const destroyed = citadel.takeDamage(e.damage);
                        this.sound.play('wallHit', panFromX(citadel.x));
                        if (destroyed) {
                            callbacks.onCitadelDestroyed();
                            return;
                        }
                    }
                } else {
                    e.moveToward(citadel.x, citadel.y, dt);
                }
                continue;
            }

            // 5. Outside own wall line: if a breach exists on THIS front, funnel through it!
            if (breachedWall) {
                const breachEntryX = innerEdgeX(front) - front.dir * 8;
                const distToBreachY = Math.abs(e.y - breachedWall.y);
                if (distToBreachY > breachedWall.height * 0.36 && outwardFrom(e.x, outerEdgeX(front), front) < 52) {
                    e.moveToward(outerEdgeX(front) + front.dir * 34, breachedWall.y, dt);
                } else {
                    e.moveToward(breachEntryX, breachedWall.y, dt);
                }
                continue;
            }

            // 6a. Sapper: while the walls hold, go under the nearest built tower on this front and hack at it
            if (e.type === 'sapper' && towersBySide[e.side].length > 0) {
                let tower = towersBySide[e.side][0];
                for (const t of towersBySide[e.side]) {
                    if (Math.abs(t.y - e.y) < Math.abs(tower.y - e.y)) tower = t;
                }
                const towerStopX = stopXOutside(front, e.radius);
                if (outwardFrom(e.x, towerStopX, front) > 5 || Math.abs(e.y - tower.y) > 14) {
                    e.moveToward(towerStopX, tower.y, dt);
                } else if (e.attackCooldown <= 0) {
                    e.attackCooldown = e.beginAttack();
                    this.playStrike(e, tower.x, tower.y);
                    tower.takeDamage(e.damage * e.turretDamageMult);
                    this.spawnShards(tower.x, tower.y, PALETTE.mortarClay, 2);
                    this.sound.play('wallHit', panFromX(tower.x));
                }
                continue;
            }

            // 6. All walls & gate on this front are intact -> attack own City Gate or nearest wall in lane
            const targetWall = this.pickWallTarget(e, sideWalls, cityGate);
            const stopX = stopXOutside(front, e.radius);
            if (outwardFrom(e.x, stopX, front) > 5 || Math.abs(e.y - targetWall.y) > targetWall.height * 0.44) {
                const clampedY = Phaser.Math.Clamp(e.laneY, targetWall.top + 18, targetWall.bottom - 18);
                e.moveToward(stopX, clampedY, dt);
            } else if (e.attackCooldown <= 0) {
                e.attackCooldown = e.beginAttack();
                this.playStrike(e, targetWall.x, e.y);
                targetWall.takeDamage(e.damage * e.wallDamageMult);
                this.sound.play('wallHit', panFromX(targetWall.x));
            }
        }
    }

    /**
     * Visual for an enemy strike: body lunge toward the target, plus (for melee) a short swipe mark
     * where the blow lands. Pure feedback, no gameplay effect.
     */
    private playStrike(e: Enemy, tx: number, ty: number): void {
        if (e.selfDestruct) {
            // Powder Keg: the strike IS the blast (damage is applied by the caller right after), then it's gone
            const ang = Math.atan2(ty - e.y, tx - e.x);
            this.playMortarBlastVfx(e.x + Math.cos(ang) * e.radius, e.y + Math.sin(ang) * e.radius, 62);
            this.sound.play('mortarHit', panFromX(e.x));
            shakeCamera(this.scene, 80, 0.0016);
            e.expend();
            return;
        }
        e.playAttack(tx, ty);
        if (e.type === 'spear') return;
        const ang = Math.atan2(ty - e.y, tx - e.x);
        const reach = e.radius + 8;
        const mark = this.scene.add
            .image(e.x + Math.cos(ang) * reach, e.y + Math.sin(ang) * reach, 'strike-arc')
            .setRotation(ang)
            .setTint(e.isElite || e.isBoss ? PALETTE.enemyCoral : 0xffffff)
            .setDepth(44)
            .setAlpha(0.95)
            .setScale(0.32 * (e.isBoss ? 1.7 : e.isElite ? 1.25 : 1));
        this.scene.tweens.add({
            targets: mark,
            alpha: 0,
            scaleX: mark.scaleX * 1.35,
            scaleY: mark.scaleY * 1.35,
            duration: 200,
            ease: 'Quad.easeOut',
            onComplete: () => mark.destroy(),
        });
    }

    /** Mender pulse: a soft sage ring growing to the heal reach. */
    private playHealPulse(x: number, y: number, radius: number): void {
        const ring = this.scene.add.circle(x, y, 12, PALETTE.heroSage, 0.08).setStrokeStyle(2, PALETTE.heroSage, 0.6).setDepth(34);
        this.scene.tweens.add({
            targets: ring,
            scale: radius / 12,
            alpha: 0,
            duration: 420,
            ease: 'Cubic.easeOut',
            onComplete: () => ring.destroy(),
        });
    }

    /** Small rising "+" over a healed enemy. */
    private spawnHealMote(x: number, y: number): void {
        const mote = this.scene.add.image(x, y, 'heal-plus').setTint(PALETTE.heroSage).setDepth(44).setScale(0.5);
        this.scene.tweens.add({
            targets: mote,
            y: y - 16,
            alpha: 0,
            duration: 520,
            ease: 'Quad.easeOut',
            onComplete: () => mote.destroy(),
        });
    }

    /** One melee strike on the hero when off cooldown (thorns reflect included). */
    private strikeHero(e: Enemy, hero: Hero): void {
        if (e.attackCooldown > 0) return;
        e.attackCooldown = e.beginAttack();
        this.playStrike(e, hero.x, hero.y);
        const taken = hero.takeDamage(e.damage);
        const rs = this.runStateRef;
        if (taken > 0 && rs && rs.heroThornsMult > 0) {
            this.applyDamageToEnemy(e, Math.max(1, Math.round(rs.getHeroDamage() * rs.heroThornsMult)), rs, 'hero');
            this.spawnShards(e.x, e.y, PALETTE.heroSage, 2);
        }
        this.sound.play('hit', panFromX(hero.x));
    }

    /**
     * Infiltrator: slips through the walls and hunts the nearest built tower; fights the hero if caught;
     * with no towers left it goes for the Citadel. Returns true if the Citadel fell.
     */
    private updateInfiltrator(e: Enemy, dt: number, hero: Hero, turrets: TurretSlot[], citadel: CitadelCore, callbacks: CombatCallbacks): boolean {
        if (!hero.isDead) {
            const dh = Phaser.Math.Distance.Between(e.x, e.y, hero.x, hero.y);
            if (dh <= Math.max(e.attackRange + hero.radius, 34)) {
                this.strikeHero(e, hero);
                return false;
            }
            if (dh < 70) {
                e.moveToward(hero.x, hero.y, dt);
                return false;
            }
        }
        let tower: TurretSlot | null = null;
        let best = Infinity;
        for (const t of turrets) {
            if (!t.turretType) continue;
            const d = Phaser.Math.Distance.Between(e.x, e.y, t.x, t.y);
            if (d < best) {
                best = d;
                tower = t;
            }
        }
        if (tower) {
            if (best > e.radius + 22) {
                e.moveToward(tower.x, tower.y, dt);
            } else if (e.attackCooldown <= 0) {
                e.attackCooldown = e.beginAttack();
                this.playStrike(e, tower.x, tower.y);
                tower.takeDamage(e.damage * e.turretDamageMult);
                this.spawnShards(tower.x, tower.y, PALETTE.slateMid, 2);
                this.sound.play('wallHit', panFromX(tower.x));
            }
            return false;
        }
        const distCore = Phaser.Math.Distance.Between(e.x, e.y, citadel.x, citadel.y);
        if (distCore > citadel.radius + e.radius + 8) {
            e.moveToward(citadel.x, citadel.y, dt);
            return false;
        }
        if (e.attackCooldown <= 0) {
            e.attackCooldown = e.beginAttack();
            this.playStrike(e, citadel.x, citadel.y);
            const destroyed = citadel.takeDamage(e.damage);
            this.sound.play('wallHit', panFromX(citadel.x));
            if (destroyed) {
                callbacks.onCitadelDestroyed();
                return true;
            }
        }
        return false;
    }

    private findSpearTarget(e: Enemy, hero: Hero, turrets: TurretSlot[]): { x: number; y: number } | null {
        // The Hero in range always comes first; towers only when the Hero is out of reach
        if (!hero.isDead && Phaser.Math.Distance.Between(e.x, e.y, hero.x, hero.y) <= e.attackRange) {
            return { x: hero.x, y: hero.y };
        }
        let best: { x: number; y: number } | null = null;
        let bestDist = e.attackRange;
        for (const t of turrets) {
            if (!t.turretType) continue;
            const dt = Phaser.Math.Distance.Between(e.x, e.y, t.x, t.y);
            if (dt <= bestDist) {
                bestDist = dt;
                best = { x: t.x, y: t.y };
            }
        }
        return best;
    }

    private pickWallTarget(e: Enemy, walls: WallSegment[], cityGate: WallSegment): WallSegment {
        // Siege rams, Boss & scouts gravitate toward the central City Gate
        if (e.type === 'siege' || e.isBoss || Math.abs(e.laneY - cityGate.y) < 110) {
            return cityGate;
        }
        let best = cityGate;
        let bestDy = Infinity;
        for (const w of walls) {
            const dy = Math.abs(e.y - w.y);
            if (dy < bestDy) {
                bestDy = dy;
                best = w;
            }
        }
        return best;
    }

    private updatePickups(dt: number, hero: Hero, runState: RunState, callbacks: CombatCallbacks): void {
        const radius = runState.getPickupRadius();
        for (const p of this.pickups) {
            if (!p.alive) continue;
            // Wave-end vacuum while the hero is down: credit straight away instead of waiting for respawn
            if (p.forceMagnet && hero.isDead) {
                p.alive = false;
                this.creditPickup(p, runState, callbacks);
                continue;
            }
            const collected = p.update(dt, hero.x, hero.y, !hero.isDead, radius);
            if (collected) {
                this.creditPickup(p, runState, callbacks);
            }
        }
    }

    private creditPickup(p: Pickup, runState: RunState, callbacks: CombatCallbacks): void {
        this.fx.flyToHud(p.kind, p.x, p.y);
        const pan = panFromX(p.x);
        if (p.kind === 'gold') {
            runState.addGold(p.value, true);
            this.sound.play('coin', pan);
        } else {
            const levelsGained = runState.addXp(p.value);
            this.sound.play('xp', pan);
            if (levelsGained > 0) {
                this.sound.play('levelup');
                for (let l = 0; l < levelsGained; l++) callbacks.onLevelUp();
            }
        }
    }

    public hasLivePickups(): boolean {
        return this.pickups.some((p) => p.alive);
    }

    /** Wave cleared: every gold coin & XP gem left on the map flies to the hero (or is credited if the hero is down). */
    public vacuumAllPickups(): void {
        for (const p of this.pickups) {
            if (p.alive) p.forceMagnet = true;
        }
    }

    private cleanupDeadEntities(runState: RunState, callbacks: CombatCallbacks): void {
        const offspring: Enemy[] = [];
        for (let i = this.enemies.length - 1; i >= 0; i--) {
            const e = this.enemies[i];
            if (!e.alive && e.noReward) {
                // Spent Powder Keg: the blast was its whole life, nothing drops
                e.destroy();
                this.enemies.splice(i, 1);
                continue;
            }
            if (!e.alive) {
                runState.kills += 1;
                if (e.selfDestruct) {
                    // Shot-down Powder Keg bursts among its own ranks (credits whoever shot it down)
                    this.detonateSplash(
                        e.x,
                        e.y,
                        72,
                        Math.round(e.damage * 1.6),
                        PALETTE.mortarClay,
                        1,
                        0,
                        false,
                        true,
                        runState,
                        1,
                        DAMAGE_NUMBER_COLORS.shatter,
                        e.lastHitSource ?? 'hero'
                    );
                    this.triggerPositiveHitStop(25);
                    shakeCamera(this.scene, 80, 0.0018);
                }
                const hero = this.heroRef;
                if (runState.hasBattleTrance && hero && !hero.isDead && Phaser.Math.Distance.Between(hero.x, hero.y, e.x, e.y) < 170) {
                    runState.addTranceStack();
                }
                this.fx.tear(e);
                if (e.isBoss) {
                    // Boss drops a shower of gold & XP pickups + triggers Boss death celebration & bonus upgrade
                    const coinPieces = 8;
                    const xpPieces = 5;
                    const coinVal = Math.max(1, Math.round(rollKillGold(e.goldReward, false, true, runState.luckStacks) / coinPieces));
                    const xpVal = Math.max(1, Math.round(e.xpReward / xpPieces));
                    for (let c = 0; c < coinPieces; c++) {
                        this.pickups.push(
                            new Pickup(this.scene, 'gold', e.x + Phaser.Math.Between(-18, 18), e.y + Phaser.Math.Between(-18, 18), coinVal)
                        );
                    }
                    for (let x = 0; x < xpPieces; x++) {
                        this.pickups.push(
                            new Pickup(this.scene, 'xp', e.x + Phaser.Math.Between(-18, 18), e.y + Phaser.Math.Between(-18, 18), xpVal)
                        );
                    }
                    bossConfetti(this.scene, e.x, e.y, e.color);
                    callbacks.onBossKilled(e);
                } else {
                    this.sound.play('kill', panFromX(e.x));
                    this.spawnShards(e.x, e.y, e.color, e.isElite ? 9 : 6);
                    const gold = rollKillGold(e.goldReward, e.isElite, false, runState.luckStacks);
                    if (e.isElite) {
                        // Elite kills pop a crisp coin fountain + micro hit-stop & golden ring
                        this.spawnShards(e.x, e.y, PALETTE.goldMustard, 5);
                        this.spawnHitRing(e.x, e.y, PALETTE.goldMustard, 28);
                        this.triggerPositiveHitStop(28);
                        shakeCamera(this.scene, 85, 0.0019);
                        if (gold > 0) {
                            const coins = gold >= 6 ? 3 : 2;
                            const baseVal = Math.floor(gold / coins);
                            const rem = gold - baseVal * coins;
                            for (let c = 0; c < coins; c++) {
                                const val = baseVal + (c === 0 ? rem : 0);
                                if (val > 0) {
                                    this.pickups.push(
                                        new Pickup(
                                            this.scene,
                                            'gold',
                                            e.x + Phaser.Math.Between(-10, 10),
                                            e.y + Phaser.Math.Between(-10, 10),
                                            val
                                        )
                                    );
                                }
                            }
                        }
                        if (e.xpReward > 0) {
                            const xpHalf = Math.max(1, Math.floor(e.xpReward / 2));
                            this.pickups.push(new Pickup(this.scene, 'xp', e.x + 8, e.y - 6, xpHalf));
                            if (e.xpReward - xpHalf > 0) {
                                this.pickups.push(new Pickup(this.scene, 'xp', e.x - 8, e.y + 4, e.xpReward - xpHalf));
                            }
                        }
                    } else {
                        if (gold > 0) this.pickups.push(new Pickup(this.scene, 'gold', e.x, e.y, gold));
                        if (e.xpReward > 0) this.pickups.push(new Pickup(this.scene, 'xp', e.x + 6, e.y - 4, e.xpReward));
                    }
                }
                this.recordKillStreak(e.x, e.y - e.radius - 12);
                // Glacial Shatter: slowed enemies burst on death, splashing frost damage & chill
                if (e.isSlowed) this.blast.frostShatter(e.x, e.y, runState.hasShatterFrost);
                if (runState.hasShatterFrost && e.isSlowed) {
                    const shatterDmg = Math.min(180, Math.round(22 + e.maxHp * 0.25));
                    const res = this.detonateSplash(
                        e.x,
                        e.y,
                        95,
                        shatterDmg,
                        PALETTE.frostBlue,
                        0.6,
                        1.2,
                        true,
                        false,
                        runState,
                        1,
                        DAMAGE_NUMBER_COLORS.shatter,
                        'frost'
                    );
                    if (res.kills > 0 || res.hits >= 3) {
                        this.sound.play('shatter', panFromX(e.x));
                        this.showImpactCallout(e.x, e.y - e.radius - 10, t('fx.shatter'), DAMAGE_NUMBER_COLORS.shatter);
                        this.triggerPositiveHitStop(25);
                        shakeCamera(this.scene, 70, 0.0015);
                    } else {
                        this.sound.play('frost', panFromX(e.x));
                    }
                }

                // Splitting elites break into smaller summons (no gold, half XP; they don't split again)
                if (e.hasAffix('splitting')) {
                    for (let k = 0; k < AFFIX_TUNING.splitCount; k++) {
                        const off = (k - (AFFIX_TUNING.splitCount - 1) / 2) * 22;
                        offspring.push(new Enemy(this.scene, e.type, e.side, e.x, e.y + off, e.waveNumber, false, true, e.heat));
                    }
                    this.spawnShards(e.x, e.y, ELITE_AFFIX_DEFS.splitting.color, 4);
                }

                e.destroy();
                this.enemies.splice(i, 1);
            }
        }
        for (const child of offspring) {
            child.attackCooldown = 0.5;
            this.enemies.push(child);
        }

        for (let i = this.projectiles.length - 1; i >= 0; i--) {
            const p = this.projectiles[i];
            if (!p.alive) {
                p.destroy();
                this.projectiles.splice(i, 1);
            }
        }

        for (let i = this.pickups.length - 1; i >= 0; i--) {
            const p = this.pickups[i];
            if (!p.alive) {
                p.destroy();
                this.pickups.splice(i, 1);
            }
        }
    }

    private recordKillStreak(x: number, y: number): void {
        this.killStreak += 1;
        this.killStreakTimer = KILL_STREAK_WINDOW;
        const s = this.killStreak;
        const isMilestone = s === 5 || (s >= 10 && s <= 20 && s % 5 === 0) || (s >= 30 && s % 10 === 0);
        if (!isMilestone) return;

        const key = s >= 20 ? 'fx.unstoppable' : s >= 10 ? 'fx.storm' : 'fx.streak';
        const color = s >= 20 ? DAMAGE_NUMBER_COLORS.execute : s >= 10 ? DAMAGE_NUMBER_COLORS.streak : DAMAGE_NUMBER_COLORS.hero;
        this.showImpactCallout(x, y, t(key, { count: s }), color);
        this.spawnShards(x, y + 10, PALETTE.goldMustard, s >= 10 ? 7 : 4);
        this.spawnShards(x, y + 10, PALETTE.heroSage, 4);
        shakeCamera(this.scene, 55, 0.0014);
        this.sound.play(s >= 10 ? 'levelup' : 'coin', panFromX(x));
        const bonusGold = s >= 20 ? 8 : s >= 10 ? 5 : 3;
        this.pickups.push(new Pickup(this.scene, 'gold', x, y + 12, bonusGold));
    }

    public spawnShards(x: number, y: number, color: number, count: number): void {
        // Tint is applied per particle at emit time, so changing it doesn't recolor earlier shards
        const emitter = this.shardEmitters[Math.random() < 0.5 ? 0 : 1];
        emitter.setParticleTint(color);
        emitter.explode(count, x, y);
    }

    /**
     * Second-Wind shockwave on Citadel revive: clears enemy projectiles and pushes all living enemies
     * back outside their front wall line so the player gets a fair breath to regroup.
     */
    public repelAllForRevive(citadelX: number, citadelY: number): void {
        for (const p of this.projectiles) {
            if (p.kind === 'enemySpear') p.alive = false;
        }
        for (const e of this.enemies) {
            if (!e.alive) continue;
            const front = FRONTS[e.side];
            const minOutX = outerEdgeX(front) + front.dir * (e.isBoss ? 72 : 44 + Math.random() * 48);
            const targetX = front.dir < 0 ? Math.min(e.x, minOutX) : Math.max(e.x, minOutX);
            e.reposition(Phaser.Math.Clamp(targetX, 24, 1256), e.y);
            e.attackCooldown = Math.max(e.attackCooldown, e.isBoss ? 1.1 : 0.75);
        }
        this.playHealPulse(citadelX, citadelY, 340);
        this.spawnShards(citadelX, citadelY, PALETTE.heroSage, 14);
        this.spawnShards(citadelX, citadelY, PALETTE.goldMustard, 10);
    }

    private drawTrails(): void {
        const g = this.trailGfx;
        g.clear();
        for (const p of this.projectiles) {
            if (!p.alive) continue;
            const dx = p.x - p.prevX;
            const dy = p.y - p.prevY;
            const tailX = p.x - dx * 2.8;
            const tailY = p.y - dy * 2.8;
            g.lineStyle(p.kind === 'mortarShell' ? 2.5 : 1.8, p.color, 0.28);
            g.lineBetween(tailX, tailY, p.x, p.y);
        }
    }

    public destroyAll(): void {
        for (const e of this.enemies) e.destroy();
        for (const p of this.projectiles) p.destroy();
        for (const pk of this.pickups) pk.destroy();
        this.blast.destroyAll();
        for (const r of this.rulers) r.gfx.destroy();
        this.rulers = [];
        for (const s of this.icicles) s.gfx.destroy();
        this.icicles = [];
        for (const b of this.clusterBombs) b.shape.destroy();
        this.enemies = [];
        this.projectiles = [];
        this.pickups = [];
        this.scorchZones = [];
        this.clusterBombs = [];
        for (const txt of this.damageTexts) {
            this.scene.tweens.killTweensOf(txt);
            txt.destroy();
        }
        this.damageTexts = [];
        this.damageTextCursor = 0;
        for (const txt of this.calloutTexts) {
            this.scene.tweens.killTweensOf(txt);
            txt.destroy();
        }
        this.calloutTexts = [];
        this.calloutCursor = 0;
        this.onHitStop = null;
        for (const g of this.slashGfx) {
            this.scene.tweens.killTweensOf(g);
            g.destroy();
        }
        this.slashGfx = [];
        this.heroRef = null;
        this.runStateRef = null;
        this.killStreak = 0;
        this.killStreakTimer = 0;
        this.trailGfx.clear();
    }
}

function sourceForProjectile(kind: ProjectileKind): DamageSource {
    switch (kind) {
        case 'archerArrow':
            return 'archer';
        case 'frostOrb':
            return 'frost';
        case 'mortarShell':
            return 'mortar';
        case 'sentryShot':
            return 'sentry';
        default:
            return 'hero';
    }
}
