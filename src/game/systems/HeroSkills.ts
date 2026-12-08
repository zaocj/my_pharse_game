import Phaser from 'phaser';
import { MAP, PALETTE } from '../config/constants';
import { SkillId } from '../config/heroes';
import type { TranslationKey } from '../i18n/I18nManager';
import { SoundSynth } from '../audio/SoundSynth';
import { Enemy } from '../entities/Enemy';
import { Hero } from '../entities/Hero';
import { Projectile } from '../entities/Projectile';
import { drawSentryBase, drawSentryHead } from '../graphics/StructureArt';
import { RunState } from '../state/RunState';
import { CombatSystem } from './CombatSystem';
import { shakeCamera } from './ScreenShake';

export interface SkillHudSnapshot {
    skill: SkillId;
    nameKey: TranslationKey;
    /** 0 = just used, 1 = ready */
    readiness: number;
    secondsLeft: number;
}

/** Arrow Rain tuning */
const RAIN_RADIUS = 105;
const RAIN_DAMAGE_MULT = 2.6;
const RAIN_DELAY = 0.45;
const RAIN_SEARCH_RANGE = 480;
/** Shield Charge tuning */
const CHARGE_DISTANCE = 190;
const CHARGE_DURATION = 0.2;
const CHARGE_DAMAGE_MULT = 2;
const CHARGE_KNOCKBACK = 40;
/** Sentry tuning */
const SENTRY_SHOT_SPEED = 620;

interface PendingRain {
    x: number;
    y: number;
    radius: number;
    damage: number;
    elapsed: number;
    struck: boolean;
    gfx: Phaser.GameObjects.Graphics;
    streaks: { dx: number; dy: number; delay: number }[];
}

class Sentry {
    public life: number;
    public readonly maxLife: number;
    public fireCd = 0;
    private container: Phaser.GameObjects.Container;
    private head: Phaser.GameObjects.Graphics;
    private ring: Phaser.GameObjects.Graphics;

    constructor(
        scene: Phaser.Scene,
        public readonly x: number,
        public readonly y: number,
        life: number
    ) {
        this.life = life;
        this.maxLife = life;
        const base = scene.add.graphics();
        drawSentryBase(base);
        this.head = scene.add.graphics();
        drawSentryHead(this.head);
        this.ring = scene.add.graphics();
        this.container = scene.add.container(x, y, [base, this.head, this.ring]).setDepth(33);
        this.container.setScale(0.4);
        scene.tweens.add({ targets: this.container, scale: 1, duration: 220, ease: 'Back.easeOut' });
    }

    public aim(angle: number): void {
        this.head.setRotation(angle);
    }

    /** Thin ring under the sentry that empties as its time runs out */
    public drawLife(): void {
        const g = this.ring;
        g.clear();
        const p = Math.max(0, this.life / this.maxLife);
        g.lineStyle(2.5, PALETTE.goldMustardDark, 0.7);
        g.beginPath();
        g.arc(0, 0, 18, -Math.PI / 2, -Math.PI / 2 + Phaser.Math.TAU * p, false);
        g.strokePath();
    }

    public destroy(scene: Phaser.Scene): void {
        const c = this.container;
        scene.tweens.add({ targets: c, scale: 0.3, alpha: 0, duration: 180, onComplete: () => c.destroy() });
    }

    public destroyNow(): void {
        this.container.destroy();
    }
}

/**
 * Each hero's active skill (Q or the HUD button): cooldown, targeting, and the effects that play out
 * over time (Arrow Rain telegraph, Shield Charge dash hits, Engineer sentries).
 */
export class HeroSkillSystem {
    private scene: Phaser.Scene;
    private combat: CombatSystem;
    private sound = SoundSynth.getInstance();
    private cooldown = 0;
    private rains: PendingRain[] = [];
    private sentries: Sentry[] = [];
    private chargeHits = new Set<Enemy>();
    private charging = false;
    private chargeAngle = 0;
    private chargeDamage = 0;

    constructor(scene: Phaser.Scene, combat: CombatSystem) {
        this.scene = scene;
        this.combat = combat;
    }

    public hasSentry(): boolean {
        return this.sentries.length > 0;
    }

    public getHud(runState: RunState): SkillHudSnapshot {
        const total = runState.getSkillCooldown();
        return {
            skill: runState.skill.id,
            nameKey: runState.skill.nameKey,
            readiness: total > 0 ? 1 - Math.min(1, this.cooldown / total) : 1,
            secondsLeft: this.cooldown,
        };
    }

    /** Try to use the skill. Returns false (and spends nothing) when on cooldown or there is no target. */
    public tryCast(hero: Hero, runState: RunState): boolean {
        if (hero.isDead || this.cooldown > 0) return false;
        let ok = false;
        switch (runState.skill.id) {
            case 'arrowRain':
                ok = this.castArrowRain(hero, runState);
                break;
            case 'shieldCharge':
                ok = this.castShieldCharge(hero, runState);
                break;
            case 'deploySentry':
                ok = this.castSentry(hero, runState);
                break;
        }
        if (ok) this.cooldown = runState.getSkillCooldown();
        else this.sound.play('block');
        return ok;
    }

    public update(dt: number, hero: Hero, runState: RunState): void {
        this.cooldown = Math.max(0, this.cooldown - dt);
        this.updateRains(dt, runState);
        this.updateCharge(hero, runState);
        this.updateSentries(dt, runState);
    }

    // ---------------------------------------------------------------- Arrow Rain

    private castArrowRain(hero: Hero, runState: RunState): boolean {
        const radius = RAIN_RADIUS * (1 + 0.25 * runState.arrowRainStacks);
        let tx: number;
        let ty: number;
        if (hero.manualAimActive) {
            // Aimed: land where the pointer is, but never farther than the search range
            const d = Phaser.Math.Distance.Between(hero.x, hero.y, hero.manualAimPoint.x, hero.manualAimPoint.y);
            const k = d > RAIN_SEARCH_RANGE ? RAIN_SEARCH_RANGE / d : 1;
            tx = hero.x + (hero.manualAimPoint.x - hero.x) * k;
            ty = hero.y + (hero.manualAimPoint.y - hero.y) * k;
        } else {
            const spot = this.densestSpot(hero.x, hero.y, RAIN_SEARCH_RANGE, radius);
            if (!spot) return false;
            tx = spot.x;
            ty = spot.y;
        }
        const damage = Math.round(runState.getHeroDamage() * RAIN_DAMAGE_MULT * (1 + 0.4 * runState.arrowRainStacks));
        const streaks = Array.from({ length: 16 }, () => {
            const a = Math.random() * Phaser.Math.TAU;
            const rr = Math.sqrt(Math.random()) * radius * 0.9;
            return { dx: Math.cos(a) * rr, dy: Math.sin(a) * rr, delay: Math.random() * 0.18 };
        });
        const gfx = this.scene.add.graphics().setDepth(31);
        this.rains.push({ x: tx, y: ty, radius, damage, elapsed: 0, struck: false, gfx, streaks });
        this.sound.play('shoot');
        hero.playShootRecoil();
        return true;
    }

    /** Point (an enemy position) with the most enemies within `radius`, among enemies within `range` */
    private densestSpot(x: number, y: number, range: number, radius: number): { x: number; y: number } | null {
        let best: Enemy | null = null;
        let bestCount = 0;
        const alive = this.combat.enemies.filter((e) => e.alive);
        for (const e of alive) {
            if (Phaser.Math.Distance.Between(x, y, e.x, e.y) > range) continue;
            let n = 0;
            for (const o of alive) if (Phaser.Math.Distance.Between(e.x, e.y, o.x, o.y) <= radius) n += e.isBoss ? 2 : 1;
            if (n > bestCount) {
                bestCount = n;
                best = e;
            }
        }
        return best ? { x: best.x, y: best.y } : null;
    }

    private updateRains(dt: number, runState: RunState): void {
        for (const r of this.rains) {
            r.elapsed += dt;
            const g = r.gfx;
            g.clear();
            const tele = Math.min(1, r.elapsed / RAIN_DELAY);
            // Telegraph: soft disc and a sage edge that closes in (no flashing)
            g.fillStyle(PALETTE.heroSage, 0.07 + 0.06 * tele);
            g.fillCircle(r.x, r.y, r.radius);
            g.lineStyle(2, PALETTE.heroSageDark, 0.55);
            g.strokeCircle(r.x, r.y, r.radius * (1.25 - 0.25 * tele));
            // Falling arrows
            for (const s of r.streaks) {
                const t = (r.elapsed - RAIN_DELAY * 0.55 - s.delay) / 0.22;
                if (t < 0 || t > 1.4) continue;
                const fall = Math.min(1, t);
                const sx = r.x + s.dx;
                const sy = r.y + s.dy - 70 * (1 - fall);
                g.lineStyle(2, PALETTE.heroSageDark, Math.max(0, 1 - Math.max(0, t - 1) * 2.5));
                g.lineBetween(sx, sy - 12, sx, sy);
            }
            if (!r.struck && r.elapsed >= RAIN_DELAY + 0.12) {
                r.struck = true;
                for (const e of this.combat.enemies) {
                    if (!e.alive) continue;
                    if (Phaser.Math.Distance.Between(r.x, r.y, e.x, e.y) - e.radius * 0.5 > r.radius) continue;
                    const dmg = e.isFlying ? Math.round(r.damage * runState.airDamageMult) : r.damage;
                    this.combat.dealSkillDamage(e, dmg, runState);
                    this.combat.spawnShards(e.x, e.y, e.color, 2);
                }
                this.sound.play('mortarHit');
            }
        }
        // Clear finished rains
        for (let i = this.rains.length - 1; i >= 0; i--) {
            const r = this.rains[i];
            if (r.elapsed > RAIN_DELAY + 0.6) {
                r.gfx.destroy();
                this.rains.splice(i, 1);
            }
        }
    }

    // ---------------------------------------------------------------- Shield Charge

    private castShieldCharge(hero: Hero, runState: RunState): boolean {
        const angle = hero.manualAimActive
            ? Phaser.Math.Angle.Between(hero.x, hero.y, hero.manualAimPoint.x, hero.manualAimPoint.y)
            : hero.aimAngle;
        const distance = CHARGE_DISTANCE + 40 * runState.juggernautStacks;
        hero.startDash(angle, distance, CHARGE_DURATION);
        this.charging = true;
        this.chargeAngle = angle;
        this.chargeHits.clear();
        this.chargeDamage = Math.round(runState.getHeroDamage() * CHARGE_DAMAGE_MULT);
        this.sound.play('slam');
        shakeCamera(this.scene, 90, 0.002);
        return true;
    }

    private updateCharge(hero: Hero, runState: RunState): void {
        if (!this.charging) return;
        if (!hero.isDashing || hero.isDead) {
            this.charging = false;
            return;
        }
        const ux = Math.cos(this.chargeAngle);
        const uy = Math.sin(this.chargeAngle);
        let dealt = 0;
        let hits = 0;
        for (const e of this.combat.enemies) {
            if (!e.alive || this.chargeHits.has(e)) continue;
            if (Phaser.Math.Distance.Between(hero.x, hero.y, e.x, e.y) > hero.radius + e.radius + 12) continue;
            this.chargeHits.add(e);
            hits += 1;
            dealt += this.combat.dealSkillDamage(e, this.chargeDamage, runState);
            if (!e.isBoss) e.knockback(ux * CHARGE_KNOCKBACK, uy * CHARGE_KNOCKBACK);
            this.combat.spawnShards(e.x, e.y, e.color, 3);
        }
        if (hits > 0) {
            this.sound.play('hit');
            let heal = dealt * runState.getHeroLifesteal();
            heal += hits * hero.maxHp * 0.06 * runState.juggernautStacks;
            hero.heal(heal);
        }
        // a few paper chips trail the dash
        this.combat.spawnShards(hero.x - ux * 14, hero.y - uy * 14, PALETTE.heroSage, 1);
    }

    // ---------------------------------------------------------------- Sentries

    private castSentry(hero: Hero, runState: RunState): boolean {
        for (const s of this.sentries) s.destroy(this.scene);
        this.sentries = [];
        const n = runState.sentryCount;
        // Set down just in front of the hero (toward the aim), twins side by side
        const ax = Math.cos(hero.aimAngle);
        const ay = Math.sin(hero.aimAngle);
        for (let i = 0; i < n; i++) {
            const side = n === 1 ? 0 : (i === 0 ? -1 : 1) * 24;
            const x = Phaser.Math.Clamp(hero.x + ax * 34 - ay * side, 30, 1250);
            const y = Phaser.Math.Clamp(hero.y + ay * 34 + ax * side, MAP.playTopY + 20, 700);
            this.sentries.push(new Sentry(this.scene, x, y, runState.getSentryDuration()));
        }
        this.sound.play('build');
        return true;
    }

    private updateSentries(dt: number, runState: RunState): void {
        const range = runState.getSentryRange();
        for (const s of this.sentries) {
            s.life -= dt;
            s.fireCd = Math.max(0, s.fireCd - dt);
            s.drawLife();
            if (s.life <= 0) continue;
            let target: Enemy | null = null;
            let bestD = range;
            for (const e of this.combat.enemies) {
                if (!e.alive) continue;
                const d = Phaser.Math.Distance.Between(s.x, s.y, e.x, e.y);
                if (d < bestD) {
                    bestD = d;
                    target = e;
                }
            }
            if (!target) continue;
            const a = Phaser.Math.Angle.Between(s.x, s.y, target.x, target.y);
            s.aim(a);
            if (s.fireCd > 0) continue;
            s.fireCd = runState.getSentryInterval();
            this.combat.addProjectile(
                new Projectile(this.scene, {
                    kind: 'sentryShot',
                    x: s.x + Math.cos(a) * 16,
                    y: s.y + Math.sin(a) * 16,
                    vx: Math.cos(a) * SENTRY_SHOT_SPEED,
                    vy: Math.sin(a) * SENTRY_SHOT_SPEED,
                    damage: runState.getSentryDamage(),
                    color: PALETTE.goldMustardDark,
                    radius: 4,
                    maxLife: 1.1,
                })
            );
            this.sound.play('shoot', Phaser.Math.Clamp((s.x - 640) / 640, -1, 1) * 0.5);
        }
        for (let i = this.sentries.length - 1; i >= 0; i--) {
            if (this.sentries[i].life <= 0) {
                this.sentries[i].destroy(this.scene);
                this.sentries.splice(i, 1);
            }
        }
    }

    public destroy(): void {
        for (const r of this.rains) r.gfx.destroy();
        this.rains = [];
        for (const s of this.sentries) s.destroyNow();
        this.sentries = [];
        this.charging = false;
    }
}
