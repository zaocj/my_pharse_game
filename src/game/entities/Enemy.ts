import Phaser from 'phaser';
import { BALANCE, FRONTS, MAP, PALETTE, Side } from '../config/constants';
import { ENEMY_CONFIGS, EnemyType } from '../config/gameData';
import { TranslationKey } from '../i18n/I18nManager';
import { scaledEnemyStats } from '../systems/EnemyScaling';
import { DESIGN_RADIUS, drawAffixPip, drawAuraRing, ENEMY_TEXTURE_RES, ensureEnemyTextures } from '../graphics/EnemyArt';
import { AFFIX_TUNING, EliteAffix, ELITE_AFFIX_DEFS } from '../config/eliteAffixes';
import type { DamageSource } from '../state/DamageStats';

/** Target on-screen size (px) for painted red-origami enemy PNGs at base radius (scales proportionally for elites/splits). */
const PAINTED_ENEMY_TARGET_PX: Partial<Record<EnemyType, number>> = {
    infantry: 44,
    scout: 40,
    spear: 46,
    shield: 50,
    siege: 58,
    kite: 46,
    sapper: 44,
    drummer: 46,
    infiltrator: 44,
    bomber: 44,
    mender: 44,
    crane: 48,
    colossus: 104,
    mothership: 112,
    siegeTower: 116,
};

export class Enemy {
    public readonly type: EnemyType;
    public readonly nameKey: TranslationKey;
    public readonly side: Side;
    public readonly isElite: boolean;
    public readonly isFlying: boolean;
    public readonly isBoss: boolean;
    public readonly isSummon: boolean;
    /** Infiltrator: ignores walls, towers can't target it */
    public readonly isStealth: boolean;
    public frontalReduction: number;
    public readonly frontalConeDeg: number;
    public shieldBroken = false;
    public readonly slowFloor: number;
    public readonly radius: number;
    public readonly color: number;
    public readonly wallDamageMult: number;
    public readonly attackRange: number;
    public readonly attackInterval: number;
    public readonly goldReward: number;
    public readonly xpReward: number;
    /** Damage multiplier against towers (Sapper) */
    public readonly turretDamageMult: number;
    /** Speed aura this enemy projects onto nearby allies (War Drummer); 0 radius = none */
    public readonly auraRadius: number;
    public readonly auraSpeedMult: number;
    /** Speed bonus received from a nearby War Drummer this frame (set by CombatSystem) */
    public auraBuffMult = 1;
    /** Powder Keg: blows up on its first strike */
    public readonly selfDestruct: boolean;
    /** Set when the unit removed itself (Powder Keg blast): no kill credit, no drops */
    public noReward = false;
    /** Most recent friendly damage source that hit this enemy (credits Powder Keg chain blasts) */
    public lastHitSource: DamageSource | null = null;
    /** Mender: heal pulse reach / period / share of max HP, and time to the next pulse */
    public readonly healRadius: number;
    public readonly healInterval: number;
    public readonly healRatio: number;
    public healTimer = 0;
    /** Paper Crane: flies to the nearest built tower */
    public readonly huntsTowers: boolean;
    /** Damage-taken multiplier from a nearby Shield Aura elite this frame (set by CombatSystem) */
    public auraDamageMult = 1;
    /** Elite traits (see config/eliteAffixes.ts) */
    public readonly affixes: readonly EliteAffix[];
    /** Frenzy affix has triggered (low HP): faster moves and strikes */
    public frenzied = false;
    /** Spawn context, so Splitting can create matching offspring */
    public readonly waveNumber: number;
    public readonly heat: number;

    public x: number;
    public y: number;
    public hp: number;
    public maxHp: number;
    public damage: number;
    public baseSpeed: number;
    public speedBonusMult = 1;
    public attackCooldown = 0;
    public blockFxCooldown = 0;
    public slowTimer = 0;
    public slowFactor = 1;
    public alive = true;
    public laneY: number;
    /** Smoothed movement velocity in px/s (see updateTimers) */
    public velX = 0;
    public velY = 0;
    private lastSampleX = 0;
    private lastSampleY = 0;

    // Flight & visual motion state
    public flyAge = 0;
    public readonly flyPhase: number;
    private walkPhase = 0;
    public enraged = false;

    public container: Phaser.GameObjects.Container;
    private scene: Phaser.Scene;
    private bodyImg: Phaser.GameObjects.Image;
    private chillImg: Phaser.GameObjects.Image;
    private shadowImg: Phaser.GameObjects.Image;
    /** Soft paper ground shadow + elite/enrage ring used when rendering painted origami PNG sprites */
    private paintedBaseGfx: Phaser.GameObjects.Graphics | null = null;
    private usingPaintedSprite = false;
    /** Only War Drummers: faint dashed reach circle, drawn once in world px */
    private auraGfx: Phaser.GameObjects.Graphics | null = null;
    /** Texture key of the current body look (used by the paper-tear death effect) */
    public bodyTextureKey = '';
    private flashOverlay: Phaser.GameObjects.Arc;
    /** Attack lunge: time left (s), total length and unit direction toward the target */
    private lungeTimer = 0;
    private lungeDuration = 0;
    private lungeDirX = 0;
    private lungeDirY = 0;
    private lungeAmp = 0;
    /** Hit squash-and-stretch + directional flinch (timer-driven on bodyImg so HP bar stays crisp) */
    private hitFxTimer = 0;
    private hitFxDuration = 0;
    private hitDirX = 0;
    private hitDirY = 0;
    private hitAmp = 0;
    private hitSquashStrength = 0;
    private baseBodyScaleX = 1;
    private baseBodyScaleY = 1;
    private hpBg: Phaser.GameObjects.Rectangle;
    private hpFill: Phaser.GameObjects.Rectangle;

    constructor(
        scene: Phaser.Scene,
        type: EnemyType,
        side: Side,
        x: number,
        y: number,
        waveNumber: number,
        isElite: boolean,
        isSummon = false,
        heat = 0,
        affixes: readonly EliteAffix[] = []
    ) {
        this.scene = scene;
        this.affixes = isElite ? [...affixes] : [];
        this.waveNumber = waveNumber;
        this.heat = heat;
        this.type = type;
        this.side = side;
        this.isElite = isElite;
        this.isSummon = isSummon;
        this.x = x;
        this.y = y;
        this.laneY = y;
        this.lastSampleX = x;
        this.lastSampleY = y;
        this.flyPhase = Math.random() * Phaser.Math.TAU;
        this.walkPhase = Math.random() * Phaser.Math.TAU;

        const cfg = ENEMY_CONFIGS[type];
        this.nameKey = cfg.nameKey;
        this.isFlying = Boolean(cfg.isFlying);
        this.isBoss = Boolean(cfg.isBoss);
        this.isStealth = Boolean(cfg.stealth);
        this.frontalReduction = cfg.frontalReduction ?? 0;
        this.frontalConeDeg = cfg.frontalConeDeg ?? 0;
        this.slowFloor = cfg.slowFloor ?? 0.35;

        const stats = scaledEnemyStats(type, waveNumber, isElite, isSummon, heat);
        this.turretDamageMult = cfg.turretDamageMult ?? 1;
        this.auraRadius = cfg.auraRadius ?? 0;
        this.auraSpeedMult = cfg.auraSpeedMult ?? 1;
        this.selfDestruct = Boolean(cfg.selfDestruct);
        this.healRadius = cfg.healRadius ?? 0;
        this.healInterval = cfg.healInterval ?? 0;
        this.healRatio = cfg.healRatio ?? 0;
        this.healTimer = this.healInterval * 0.6;
        this.huntsTowers = Boolean(cfg.huntsTowers);
        this.radius = stats.radius;
        this.color = cfg.color;
        this.wallDamageMult = cfg.wallDamageMult;
        this.attackRange = cfg.attackRange;
        this.attackInterval = cfg.attackInterval;
        this.maxHp = stats.maxHp;
        this.hp = this.maxHp;
        this.damage = stats.damage;
        this.baseSpeed = stats.speed * (this.hasAffix('swift') ? AFFIX_TUNING.swiftSpeedMult : 1);
        this.goldReward = stats.goldReward;
        this.xpReward = stats.xpReward;

        const depth = this.isFlying ? 37 : this.isBoss ? 33 : isElite ? 31 : 28;
        this.container = scene.add.container(x, y).setDepth(depth);
        const paintedKey = `enemy-${type}`;
        this.usingPaintedSprite = Boolean(PAINTED_ENEMY_TARGET_PX[type] && scene.textures.exists(paintedKey));
        const tex = ensureEnemyTextures(scene, type, { elite: isElite, enraged: false, shieldBroken: false });
        this.bodyImg = scene.add.image(0, 0, this.usingPaintedSprite ? paintedKey : tex.body);
        this.shadowImg = scene.add.image(0, 0, tex.shadow).setVisible(!this.usingPaintedSprite);
        this.chillImg = scene.add.image(0, 0, tex.chill).setVisible(false);
        if (this.usingPaintedSprite) {
            this.paintedBaseGfx = scene.add.graphics();
        }
        if (this.auraRadius > 0) {
            this.auraGfx = scene.add.graphics();
            drawAuraRing(this.auraGfx, this.auraRadius);
        } else if (this.healRadius > 0) {
            this.auraGfx = scene.add.graphics();
            drawAuraRing(this.auraGfx, this.healRadius, PALETTE.heroSage);
        } else if (this.hasAffix('shieldAura')) {
            this.auraGfx = scene.add.graphics();
            drawAuraRing(this.auraGfx, AFFIX_TUNING.shieldAuraRadius, ELITE_AFFIX_DEFS.shieldAura.color);
        }
        this.flashOverlay = scene.add.circle(0, 0, this.radius + 1, 0xffffff, 0);

        const barW = Math.max(24, this.radius * 2.1);
        const visualTopOffset = this.usingPaintedSprite
            ? Math.round((PAINTED_ENEMY_TARGET_PX[type]! * (this.radius / cfg.radius)) * 0.5) + 7
            : this.radius + 9;
        this.hpBg = scene.add.rectangle(0, -visualTopOffset, barW, 4, PALETTE.slateDark, 0.25).setVisible(false);
        this.hpFill = scene.add
            .rectangle(-barW / 2, -visualTopOffset, barW, 4, PALETTE.enemyCoral, 1)
            .setOrigin(0, 0.5)
            .setVisible(false);

        // Affix pips: a small row of paper tokens above the HP bar, one per trait
        let affixGfx: Phaser.GameObjects.Graphics | null = null;
        if (this.affixes.length > 0) {
            affixGfx = scene.add.graphics();
            const gap = 14;
            const y = -visualTopOffset - 10;
            this.affixes.forEach((a, i) => {
                drawAffixPip(affixGfx!, a, (i - (this.affixes.length - 1) / 2) * gap, y, ELITE_AFFIX_DEFS[a].color);
            });
        }

        this.container.add([
            ...(this.auraGfx ? [this.auraGfx] : []),
            ...(this.paintedBaseGfx ? [this.paintedBaseGfx] : []),
            this.shadowImg,
            this.bodyImg,
            this.chillImg,
            this.flashOverlay,
            this.hpBg,
            this.hpFill,
            ...(affixGfx ? [affixGfx] : []),
        ]);
        // Infiltrators read as "half hidden": a steady see-through body, no flicker
        if (this.isStealth) this.bodyImg.setAlpha(0.72);
        this.drawShape();
    }

    /** Horizontal facing direction (-1 = left, +1 = right), pointing inward toward Citadel. */
    public hasAffix(a: EliteAffix): boolean {
        return this.affixes.includes(a);
    }

    /**
     * Called when this enemy starts a strike: returns the cooldown until the next one (Frenzy shortens it)
     * and applies on-strike traits (Vampiric heals).
     */
    public beginAttack(): number {
        if (this.hasAffix('vampiric') && this.hp < this.maxHp) {
            this.heal(this.maxHp * AFFIX_TUNING.vampiricHealRatio);
        }
        return this.attackInterval * (this.frenzied ? AFFIX_TUNING.frenzyAttackIntervalMult : 1);
    }

    /**
     * Strike animation: the body lunges toward (tx, ty) and springs back, tilting into the blow.
     * Ranged throwers (spear) rock back then forward instead. Driven by updateTimers, so repeated
     * attacks simply restart it (no stacked tweens).
     */
    public playAttack(tx: number, ty: number): void {
        const dx = tx - this.x;
        const dy = ty - this.y;
        const d = Math.hypot(dx, dy) || 1;
        this.lungeDirX = dx / d;
        this.lungeDirY = dy / d;
        const ranged = this.type === 'spear';
        this.lungeAmp = (ranged ? -0.6 : 1) * Phaser.Math.Clamp(this.radius * (this.isBoss ? 0.28 : 0.5), 4, 14);
        this.lungeDuration = Math.min(this.isBoss ? 0.42 : 0.3, this.attackInterval * 0.8);
        this.lungeTimer = this.lungeDuration;
    }

    /** 0..1..0 lunge curve: fast strike out (first 30%), slower ease back. */
    private lungeOffset(): number {
        if (this.lungeTimer <= 0 || this.lungeDuration <= 0) return 0;
        const p = 1 - this.lungeTimer / this.lungeDuration;
        if (p < 0.3) {
            const q = p / 0.3;
            return 1 - (1 - q) * (1 - q);
        }
        const q = (p - 0.3) / 0.7;
        return 1 - q * q * (3 - 2 * q);
    }

    /** Powder Keg blast: the unit is spent, leaves no drops and gives no kill credit. */
    public expend(): void {
        this.noReward = true;
        this.hp = 0;
        this.alive = false;
    }

    public heal(amount: number): number {
        if (!this.alive || amount <= 0) return 0;
        const before = this.hp;
        this.hp = Math.min(this.maxHp, this.hp + amount);
        if (!this.isBoss && this.hpFill.visible) this.hpFill.setScale(this.hp / this.maxHp, 1);
        return this.hp - before;
    }

    public getFaceDir(): -1 | 1 {
        return (-FRONTS[this.side].dir) as -1 | 1;
    }

    public setEnraged(enraged: boolean): void {
        if (this.enraged === enraged) return;
        this.enraged = enraged;
        this.speedBonusMult = enraged ? BALANCE.bossEnrageSpeedMult : 1;
        this.drawShape();
    }

    private drawShape(): void {
        const face = this.getFaceDir();
        const paintedKey = `enemy-${this.type}`;
        const targetPx = PAINTED_ENEMY_TARGET_PX[this.type];

        if (this.usingPaintedSprite && targetPx && this.scene.textures.exists(paintedKey)) {
            this.bodyTextureKey = paintedKey;
            this.bodyImg.setTexture(paintedKey);
            const frame = this.scene.textures.getFrame(paintedKey);
            const texDim = Math.max(frame.width, frame.height) || 128;
            const displayPx = targetPx * (this.radius / ENEMY_CONFIGS[this.type].radius);
            const k = displayPx / texDim;
            this.baseBodyScaleX = face * k;
            this.baseBodyScaleY = k;
            this.bodyImg.setScale(this.baseBodyScaleX, this.baseBodyScaleY);
            this.drawPaintedBase(displayPx);
            this.refreshBodyTint();
            return;
        }

        const tex = ensureEnemyTextures(this.scene, this.type, {
            elite: this.isElite,
            enraged: this.enraged,
            shieldBroken: this.shieldBroken,
        });
        this.bodyTextureKey = tex.body;
        this.bodyImg.setTexture(tex.body);
        // Textures are baked facing right at design size x ENEMY_TEXTURE_RES: scale to the real radius, mirror for left-facing units
        const k = this.radius / DESIGN_RADIUS[this.type] / ENEMY_TEXTURE_RES;
        this.baseBodyScaleX = face * k;
        this.baseBodyScaleY = k;
        this.bodyImg.setScale(this.baseBodyScaleX, this.baseBodyScaleY);
        this.shadowImg.setScale(this.baseBodyScaleX, this.baseBodyScaleY);
        this.chillImg.setScale(k);
    }

    /** Soft paper-cut ground shadow + elite/enrage ring under painted origami sprites. */
    private drawPaintedBase(displayPx: number): void {
        const g = this.paintedBaseGfx;
        if (!g) return;
        g.clear();
        const footY = this.isFlying ? displayPx * 0.56 : displayPx * 0.42;
        const shadowW = this.isFlying ? displayPx * 0.62 : displayPx * 0.72;
        const shadowH = this.isFlying ? displayPx * 0.2 : displayPx * 0.24;
        g.fillStyle(PALETTE.shadowColor, this.isFlying ? 0.12 : 0.18);
        g.fillEllipse(2, footY, shadowW, shadowH);
        if (this.isElite) {
            g.lineStyle(2.2, PALETTE.goldMustard, 0.9);
            g.strokeEllipse(0, footY - 1, shadowW + 10, shadowH + 6);
        }
        if (this.enraged) {
            g.lineStyle(2.5, PALETTE.enemyCoral, 0.85);
            g.strokeEllipse(0, footY - 1, shadowW + 16, shadowH + 10);
        }
    }

    private refreshBodyTint(): void {
        if (!this.usingPaintedSprite) return;
        if (this.slowTimer > 0) {
            this.bodyImg.setTint(0x9bd3ff);
        } else if (this.frenzied || this.enraged) {
            this.bodyImg.setTint(0xffaa96);
        } else if (this.shieldBroken) {
            this.bodyImg.setTint(0xd8cbc6);
        } else {
            this.bodyImg.clearTint();
        }
    }

    /** Current on-screen base scale of the body image (sign = facing), unaffected by transient hit squash. */
    public getBodyScale(): { x: number; y: number } {
        return { x: this.baseBodyScaleX, y: this.baseBodyScaleY };
    }

    public get isSlowed(): boolean {
        return this.slowTimer > 0;
    }

    public shatterShield(): boolean {
        if (this.shieldBroken || this.frontalReduction <= 0) return false;
        this.shieldBroken = true;
        this.frontalReduction = 0;
        this.drawShape();
        return true;
    }

    public applySlow(factor: number, duration: number): void {
        // slowFloor 1 = can't be slowed (Paper Kite glides straight over the walls)
        if (this.slowFloor >= 1) return;
        const effectiveFactor = Math.max(this.slowFloor, factor);
        this.slowFactor = Math.min(this.slowFactor, effectiveFactor);
        this.slowTimer = Math.max(this.slowTimer, duration);
        if (this.usingPaintedSprite) this.refreshBodyTint();
        else this.chillImg.setVisible(true);
    }

    public updateTimers(dt: number): void {
        // Smoothed velocity (px/s) from last frame's movement, used by the hero's lead targeting.
        // Smoothing damps one-frame spikes such as crossbow knockback.
        if (dt > 0) {
            const k = 0.35;
            this.velX += ((this.x - this.lastSampleX) / dt - this.velX) * k;
            this.velY += ((this.y - this.lastSampleY) / dt - this.velY) * k;
        }
        this.lastSampleX = this.x;
        this.lastSampleY = this.y;
        this.flyAge += dt;
        if (this.attackCooldown > 0) {
            this.attackCooldown = Math.max(0, this.attackCooldown - dt);
        }
        if (this.blockFxCooldown > 0) {
            this.blockFxCooldown = Math.max(0, this.blockFxCooldown - dt);
        }
        if (this.slowTimer > 0) {
            this.slowTimer -= dt;
            if (this.slowTimer <= 0) {
                this.slowTimer = 0;
                this.slowFactor = 1;
                this.chillImg.setVisible(false);
                if (this.usingPaintedSprite) this.refreshBodyTint();
            }
        }
        let off = 0;
        if (this.lungeTimer > 0) {
            this.lungeTimer = Math.max(0, this.lungeTimer - dt);
            off = this.lungeOffset() * this.lungeAmp;
        }
        let recoilX = 0;
        let recoilY = 0;
        let recoilTilt = 0;
        let sxMult = 1;
        let syMult = 1;
        if (this.hitFxTimer > 0 && this.hitFxDuration > 0) {
            this.hitFxTimer = Math.max(0, this.hitFxTimer - dt);
            const p = 1 - this.hitFxTimer / this.hitFxDuration;
            if (p < 0.38) {
                // Fast impact squash & pushback
                const q = Math.sin((p / 0.38) * (Math.PI / 2));
                sxMult = 1 + this.hitSquashStrength * q;
                syMult = 1 - this.hitSquashStrength * 0.78 * q;
                recoilX = this.hitDirX * this.hitAmp * q;
                recoilY = this.hitDirY * this.hitAmp * q;
                recoilTilt = this.hitDirX * 0.14 * q;
            } else {
                // Springy rebound (slight vertical stretch overshoot before settling cleanly at 1.0)
                const q = (p - 0.38) / 0.62;
                const wave = Math.cos(q * Math.PI * 1.15) * (1 - q);
                sxMult = 1 + this.hitSquashStrength * wave;
                syMult = 1 - this.hitSquashStrength * 0.78 * wave;
                const flinchDecay = (1 - q) * (1 - q);
                recoilX = this.hitDirX * this.hitAmp * flinchDecay;
                recoilY = this.hitDirY * this.hitAmp * flinchDecay;
                recoilTilt = this.hitDirX * 0.14 * flinchDecay;
            }
            if (this.hitFxTimer <= 0) {
                sxMult = 1;
                syMult = 1;
                recoilX = 0;
                recoilY = 0;
                recoilTilt = 0;
            }
        }
        let bob = 0;
        let walkTilt = 0;
        let walkScaleY = 1;
        let walkScaleX = 1;
        if (this.isFlying) {
            bob = Math.sin(this.flyAge * 5.2 + this.flyPhase) * 3.2;
            if (this.usingPaintedSprite) {
                walkTilt = Math.cos(this.flyAge * 2.6 + this.flyPhase) * 0.05;
            }
        } else if (this.usingPaintedSprite) {
            const moveSpeed = Math.hypot(this.velX, this.velY);
            if (moveSpeed > 8) {
                const wheeled = this.type === 'siege' || this.type === 'siegeTower';
                const freq = wheeled ? (this.isBoss ? 9 : 13) : this.isBoss ? 5.6 : Math.min(13, 6.4 + moveSpeed * 0.045);
                this.walkPhase += dt * freq;
                const hop = Math.abs(Math.sin(this.walkPhase));
                bob = -hop * (wheeled ? 1.3 : this.isBoss ? 2.8 : 3.4);
                walkTilt = Math.sin(this.walkPhase) * (wheeled ? 0.025 : this.isBoss ? 0.045 : 0.075);
                if (!wheeled) {
                    walkScaleY = 1 + hop * 0.045;
                    walkScaleX = 1 - hop * 0.03;
                }
            }
        }
        const bodyX = this.lungeDirX * off + recoilX;
        const bodyY = bob + this.lungeDirY * off + recoilY;
        this.bodyImg.setPosition(bodyX, bodyY);
        this.bodyImg.setScale(this.baseBodyScaleX * sxMult * walkScaleX, this.baseBodyScaleY * syMult * walkScaleY);
        this.chillImg.setPosition(bodyX, bodyY);
        this.chillImg.setScale(Math.abs(this.baseBodyScaleX) * sxMult, this.baseBodyScaleY * syMult);
        // Lean into the strike or flinch slightly away from impact
        const lungeTilt = this.lungeAmp === 0 ? 0 : (off / Math.abs(this.lungeAmp)) * 0.22 * this.lungeDirX;
        this.bodyImg.rotation = walkTilt + lungeTilt + recoilTilt;
    }

    public getCurrentSpeed(): number {
        const frenzy = this.frenzied ? AFFIX_TUNING.frenzySpeedMult : 1;
        return this.baseSpeed * this.speedBonusMult * this.auraBuffMult * this.slowFactor * frenzy;
    }

    /** Final damage after Shield Aura protection (what takeDamage will actually remove). */
    public mitigate(amount: number): number {
        return this.auraDamageMult < 1 ? Math.max(1, Math.round(amount * this.auraDamageMult)) : amount;
    }

    public takeDamage(amount: number, hitDirX = 0, hitDirY = 0, heavy = false): boolean {
        if (!this.alive) return false;
        this.hp -= this.mitigate(amount);
        if (!this.frenzied && this.hasAffix('frenzy') && this.hp > 0 && this.hp <= this.maxHp * AFFIX_TUNING.frenzyHpRatio) {
            this.frenzied = true;
            if (this.usingPaintedSprite) this.refreshBodyTint();
            else this.bodyImg.setTint(0xffb09c);
        }

        // Crisp paper-hit flash + timer-driven squash-and-stretch & directional flinch on bodyImg
        // (keeps HP bar & shadow rock-steady and never stacks overlapping tweens under rapid fire).
        this.scene.tweens.killTweensOf(this.flashOverlay);
        this.flashOverlay.setAlpha(heavy ? 0.85 : 0.68);
        this.scene.tweens.add({ targets: this.flashOverlay, alpha: 0, duration: heavy ? 85 : 65 });

        const mag = Math.hypot(hitDirX, hitDirY);
        if (mag > 0.001) {
            this.hitDirX = hitDirX / mag;
            this.hitDirY = hitDirY / mag;
        } else {
            // Default subtle recoil away from the Citadel (back toward own front)
            this.hitDirX = -this.getFaceDir();
            this.hitDirY = 0;
        }
        this.hitFxDuration = heavy ? 0.145 : 0.115;
        this.hitFxTimer = this.hitFxDuration;
        this.hitSquashStrength = this.isBoss ? (heavy ? 0.11 : 0.07) : heavy ? 0.3 : 0.22;
        this.hitAmp = this.isBoss ? (heavy ? 2.5 : 1.5) : heavy ? 5.5 : 3.2;

        // Boss displays HP via top DOM Boss bar; non-bosses show floating micro HP bar
        if (!this.isBoss) {
            const ratio = Math.max(0, this.hp / this.maxHp);
            this.hpBg.setVisible(true);
            this.hpFill.setVisible(true);
            this.hpFill.setScale(ratio, 1);
        }

        if (this.hp <= 0) {
            this.hp = 0;
            this.alive = false;
            return true;
        }
        return false;
    }

    /** Small shove along (dx, dy) from a heavy hit. Bosses don't budge; elites move half as far. */
    public knockback(dx: number, dy: number): void {
        if (this.isBoss || !this.alive) return;
        const k = this.isElite ? 0.5 : 1;
        this.x = Phaser.Math.Clamp(this.x + dx * k, 10, 1270);
        this.y = Phaser.Math.Clamp(this.y + dy * k, MAP.playTopY + 16, MAP.playBottomY - 12);
        this.container.setPosition(this.x, this.y);
    }

    public moveToward(tx: number, ty: number, dt: number): void {
        const dx = tx - this.x;
        const dy = ty - this.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 1) return;
        const step = Math.min(dist, this.getCurrentSpeed() * dt);
        this.x += (dx / dist) * step;
        this.y = Phaser.Math.Clamp(this.y + (dy / dist) * step, MAP.playTopY + 16, MAP.playBottomY - 12);
        this.container.setPosition(this.x, this.y);
    }

    public destroy(): void {
        this.scene.tweens.killTweensOf(this.flashOverlay);
        this.scene.tweens.killTweensOf(this.container);
        this.container.destroy();
    }
}
