import Phaser from 'phaser';
import { FRONTS, PALETTE, Side } from '../config/constants';
import { SoundSynth } from '../audio/SoundSynth';
import { CitadelCore, OutpostBarricade, TurretSlot, WallSegment } from '../entities/DefenseStructures';
import { Enemy } from '../entities/Enemy';
import { Hero } from '../entities/Hero';
import { Pickup } from '../entities/Pickup';
import { Projectile } from '../entities/Projectile';
import { RunState } from '../state/RunState';
import {
    innerEdgeX,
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
}

export class CombatSystem {
    private scene: Phaser.Scene;
    private sound = SoundSynth.getInstance();
    private trailGfx: Phaser.GameObjects.Graphics;
    private shardEmitter: Phaser.GameObjects.Particles.ParticleEmitter;

    public enemies: Enemy[] = [];
    public projectiles: Projectile[] = [];
    public pickups: Pickup[] = [];

    constructor(scene: Phaser.Scene) {
        this.scene = scene;
        this.trailGfx = scene.add.graphics().setDepth(36);
        this.shardEmitter = scene.add
            .particles(0, 0, 'shard-square', {
                speed: { min: 45, max: 140 },
                lifespan: { min: 260, max: 460 },
                scale: { start: 0.95, end: 0 },
                alpha: { start: 0.92, end: 0 },
                rotate: { min: 0, max: 360 },
                emitting: false,
            })
            .setDepth(42);
    }

    public addEnemy(enemy: Enemy): void {
        this.enemies.push(enemy);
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
        this.updateHeroFiring(hero, runState);
        this.updateTurretFiring(dt, turrets, runState);
        this.updateProjectiles(dt, hero, turrets);
        this.updateEnemies(dt, hero, citadel, walls, turrets, barricades, callbacks);
        this.updatePickups(dt, hero, runState, callbacks);
        this.cleanupDeadEntities(runState);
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
                targetAngle = Phaser.Math.Angle.Between(hero.x, hero.y, target.x, target.y);
                hero.setAimAngle(targetAngle);
            }
        }

        if (targetAngle !== null && hero.fireCooldown <= 0) {
            hero.fireCooldown = runState.getHeroFireInterval();
            hero.playShootRecoil();

            const damage = runState.getHeroDamage();
            const pierce = runState.getHeroPierce();

            if (runState.weaponForm === 'triple') {
                const spread = [-0.17, 0, 0.17];
                for (const off of spread) {
                    const a = targetAngle + off;
                    this.spawnHeroProjectile(hero.x, hero.y, a, 560, damage, pierce, 'heroArrow');
                }
                this.sound.play('shoot');
            } else if (runState.weaponForm === 'crossbow') {
                this.spawnHeroProjectile(hero.x, hero.y, targetAngle, 720, damage, pierce, 'heroBolt');
                this.sound.play('crossbow');
            } else {
                this.spawnHeroProjectile(hero.x, hero.y, targetAngle, 580, damage, pierce, 'heroArrow');
                this.sound.play('shoot');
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
        kind: 'heroArrow' | 'heroBolt'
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
                color: kind === 'heroBolt' ? PALETTE.goldMustardDark : PALETTE.heroSage,
                radius: kind === 'heroBolt' ? 6 : 5,
                pierce,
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
            // Prioritize Elites strongly while still favoring close threats
            const score = e.isElite ? d * 0.55 : d;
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
            if (slot.fireCooldown > 0) continue;

            const target = this.findNearestEnemy(slot.x, slot.y, stats.range);
            if (!target) continue;

            const angle = Phaser.Math.Angle.Between(slot.x, slot.y, target.x, target.y);
            slot.setAimAngle(angle);
            slot.recoil();
            slot.fireCooldown = stats.fireInterval / runState.turretFireRateMult;

            const dmg = Math.round(stats.damage * runState.turretDamageMult);
            const mx = slot.x + Math.cos(angle) * 18;
            const my = slot.y + Math.sin(angle) * 18;

            if (slot.turretType === 'archer') {
                this.projectiles.push(
                    new Projectile(this.scene, {
                        kind: 'archerArrow',
                        x: mx,
                        y: my,
                        vx: Math.cos(angle) * 540,
                        vy: Math.sin(angle) * 540,
                        damage: dmg,
                        color: PALETTE.heroSageDark,
                        radius: 4.5,
                        maxLife: 1.4,
                    })
                );
                this.sound.play('shoot');
            } else if (slot.turretType === 'frost') {
                this.projectiles.push(
                    new Projectile(this.scene, {
                        kind: 'frostOrb',
                        x: mx,
                        y: my,
                        vx: Math.cos(angle) * 390,
                        vy: Math.sin(angle) * 390,
                        damage: dmg,
                        color: PALETTE.frostBlue,
                        radius: 6.5,
                        splashRadius: stats.splashRadius ?? 96,
                        slowFactor: stats.slowFactor ?? 0.6,
                        slowDuration: stats.slowDuration ?? 2.4,
                        maxLife: 1.5,
                    })
                );
                this.sound.play('frost');
            } else {
                this.projectiles.push(
                    new Projectile(this.scene, {
                        kind: 'mortarShell',
                        x: mx,
                        y: my,
                        vx: 0,
                        vy: 0,
                        damage: dmg,
                        color: PALETTE.mortarClay,
                        radius: 7.5,
                        splashRadius: stats.splashRadius ?? 90,
                        targetX: target.x,
                        targetY: target.y,
                    })
                );
                this.sound.play('mortar');
            }
        }
    }

    private findNearestEnemy(x: number, y: number, range: number): Enemy | null {
        let best: Enemy | null = null;
        let bestDist = range;
        for (const e of this.enemies) {
            if (!e.alive) continue;
            const d = Phaser.Math.Distance.Between(x, y, e.x, e.y);
            if (d <= bestDist) {
                bestDist = d;
                best = e;
            }
        }
        return best;
    }

    private updateProjectiles(dt: number, hero: Hero, turrets: TurretSlot[]): void {
        for (const p of this.projectiles) {
            if (!p.alive) continue;
            const mortarLanded = p.update(dt);

            if (mortarLanded) {
                this.detonateSplash(p.x, p.y, p.splashRadius, p.damage, PALETTE.mortarClay, 1, 0);
                continue;
            }

            if (p.isHostile) {
                // Enemy spears can hit Hero or built Turrets
                if (!hero.isDead) {
                    const dh = Phaser.Math.Distance.Between(p.x, p.y, hero.x, hero.y);
                    if (dh <= hero.radius + p.radius) {
                        hero.takeDamage(p.damage);
                        this.sound.play('hit');
                        p.alive = false;
                        continue;
                    }
                }
                for (const t of turrets) {
                    if (!t.turretType) continue;
                    const dtT = Phaser.Math.Distance.Between(p.x, p.y, t.x, t.y);
                    if (dtT <= 20 + p.radius) {
                        t.takeDamage(p.damage);
                        this.sound.play('wallHit');
                        p.alive = false;
                        break;
                    }
                }
                continue;
            }

            // Friendly projectile vs Enemies
            for (const e of this.enemies) {
                if (!e.alive || p.hitEnemies.has(e)) continue;
                const dist = Phaser.Math.Distance.Between(p.x, p.y, e.x, e.y);
                if (dist <= e.radius + p.radius + 2) {
                    p.hitEnemies.add(e);
                    if (p.kind === 'frostOrb') {
                        this.detonateSplash(p.x, p.y, p.splashRadius, p.damage, PALETTE.frostBlue, p.slowFactor, p.slowDuration);
                        p.alive = false;
                        break;
                    } else {
                        e.takeDamage(p.damage);
                        this.sound.play('hit');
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

    private detonateSplash(
        x: number,
        y: number,
        radius: number,
        damage: number,
        color: number,
        slowFactor: number,
        slowDuration: number
    ): void {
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

        for (const e of this.enemies) {
            if (!e.alive) continue;
            const d = Phaser.Math.Distance.Between(x, y, e.x, e.y);
            if (d <= radius + e.radius) {
                e.takeDamage(damage);
                if (slowFactor < 1 && slowDuration > 0) {
                    e.applySlow(slowFactor, slowDuration);
                }
            }
        }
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

        for (const e of this.enemies) {
            if (!e.alive) continue;
            e.updateTimers(dt);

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
                    e.attackCooldown = e.attackInterval;
                    blockingBarricade.takeDamage(e.damage * e.wallDamageMult);
                    this.sound.play('wallHit');
                }
                continue;
            }

            // 2. Spear thrower: attacks Hero or built Turrets from outside its front wall
            if (e.type === 'spear' && outDist > outward(outerEdgeX(front), front) + 36) {
                const rangedTarget = this.findSpearTarget(e, hero, turrets);
                if (rangedTarget) {
                    if (e.attackCooldown <= 0) {
                        e.attackCooldown = e.attackInterval;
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
                    if (e.attackCooldown <= 0) {
                        e.attackCooldown = e.attackInterval;
                        hero.takeDamage(e.damage);
                        this.sound.play('hit');
                    }
                    continue;
                }
                if (sameSide && e.type !== 'siege' && distHero < 88) {
                    e.moveToward(hero.x, hero.y, dt);
                    continue;
                }
            }

            // 4. Inside safe zone (past own wall inner edge): march straight to centered Citadel Core
            if (outwardFrom(e.x, innerEdgeX(front), front) <= 6) {
                const distCore = Phaser.Math.Distance.Between(e.x, e.y, citadel.x, citadel.y);
                if (distCore <= citadel.radius + e.radius + 8) {
                    if (e.attackCooldown <= 0) {
                        e.attackCooldown = e.attackInterval;
                        const destroyed = citadel.takeDamage(e.damage);
                        this.sound.play('wallHit');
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

            // 6. All walls & gate on this front are intact -> attack own City Gate or nearest wall in lane
            const targetWall = this.pickWallTarget(e, sideWalls, cityGate);
            const stopX = stopXOutside(front, e.radius);
            if (outwardFrom(e.x, stopX, front) > 5 || Math.abs(e.y - targetWall.y) > targetWall.height * 0.44) {
                const clampedY = Phaser.Math.Clamp(e.laneY, targetWall.top + 18, targetWall.bottom - 18);
                e.moveToward(stopX, clampedY, dt);
            } else if (e.attackCooldown <= 0) {
                e.attackCooldown = e.attackInterval;
                targetWall.takeDamage(e.damage * e.wallDamageMult);
                this.sound.play('wallHit');
            }
        }
    }

    private findSpearTarget(e: Enemy, hero: Hero, turrets: TurretSlot[]): { x: number; y: number } | null {
        let best: { x: number; y: number } | null = null;
        let bestDist = e.attackRange;

        if (!hero.isDead) {
            const dh = Phaser.Math.Distance.Between(e.x, e.y, hero.x, hero.y);
            if (dh <= bestDist) {
                bestDist = dh;
                best = { x: hero.x, y: hero.y };
            }
        }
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
        // Siege rams & scouts gravitate toward the central City Gate; infantry attacks the wall in its lane
        if (e.type === 'siege' || Math.abs(e.laneY - cityGate.y) < 110) {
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
            const collected = p.update(dt, hero.x, hero.y, !hero.isDead, radius);
            if (collected) {
                if (p.kind === 'gold') {
                    runState.addGold(p.value, true);
                    this.sound.play('coin');
                } else {
                    const leveled = runState.addXp(p.value);
                    this.sound.play('xp');
                    if (leveled) {
                        this.sound.play('levelup');
                        callbacks.onLevelUp();
                    }
                }
            }
        }
    }

    private cleanupDeadEntities(runState: RunState): void {
        for (let i = this.enemies.length - 1; i >= 0; i--) {
            const e = this.enemies[i];
            if (!e.alive) {
                runState.kills += 1;
                this.sound.play('kill');
                this.spawnShards(e.x, e.y, e.color, e.isElite ? 6 : 5);
                this.pickups.push(new Pickup(this.scene, 'gold', e.x, e.y, e.goldReward));
                this.pickups.push(new Pickup(this.scene, 'xp', e.x + 6, e.y - 4, e.xpReward));
                e.destroy();
                this.enemies.splice(i, 1);
            }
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

    public spawnShards(x: number, y: number, color: number, count: number): void {
        this.shardEmitter.setTexture(Math.random() > 0.5 ? 'shard-square' : 'shard-tri');
        this.shardEmitter.setParticleTint(color);
        this.shardEmitter.explode(count, x, y);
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
        this.enemies = [];
        this.projectiles = [];
        this.pickups = [];
        this.trailGfx.clear();
    }
}
