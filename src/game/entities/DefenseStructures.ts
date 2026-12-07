import Phaser from 'phaser';
import { BALANCE, FRONTS, MAP, PALETTE, Side } from '../config/constants';
import { TURRET_CONFIGS, TurretType } from '../config/gameData';
import { t, TranslationKey } from '../i18n/I18nManager';
import { repairCost, wallRepairCost } from '../systems/RepairPricing';

export class CitadelCore {
    public readonly x = MAP.citadelPos.x;
    public readonly y = MAP.citadelPos.y;
    public readonly radius = MAP.citadelRadius;
    public hp: number;
    public maxHp: number;
    public container: Phaser.GameObjects.Container;

    private scene: Phaser.Scene;
    private bodyGfx: Phaser.GameObjects.Graphics;
    private labelText: Phaser.GameObjects.Text;
    private hpFill: Phaser.GameObjects.Rectangle;
    private hpText: Phaser.GameObjects.Text;
    private hitFlash: Phaser.GameObjects.Arc;

    constructor(scene: Phaser.Scene, hpMultiplier: number) {
        this.scene = scene;
        this.maxHp = Math.round(BALANCE.citadelBaseMaxHp * hpMultiplier);
        this.hp = this.maxHp;

        this.container = scene.add.container(this.x, this.y).setDepth(20);
        this.bodyGfx = scene.add.graphics();
        this.drawBase();

        this.hitFlash = scene.add.circle(0, 0, 48, 0xffffff, 0);

        this.labelText = scene.add
            .text(0, -68, t('world.citadelCore'), {
                fontFamily: 'system-ui, -apple-system, sans-serif',
                fontSize: '11px',
                fontStyle: 'bold',
                color: PALETTE.slateMidHex,
                letterSpacing: 1.5,
            })
            .setOrigin(0.5);

        const hpBg = scene.add.rectangle(0, 62, 92, 8, PALETTE.slateDark, 0.22).setOrigin(0.5);
        this.hpFill = scene.add.rectangle(-46, 62, 92, 8, PALETTE.heroSage, 1).setOrigin(0, 0.5);
        this.hpText = scene.add
            .text(0, 76, `${this.hp} / ${this.maxHp}`, {
                fontFamily: 'system-ui, -apple-system, sans-serif',
                fontSize: '11px',
                fontStyle: 'bold',
                color: PALETTE.slateDarkHex,
            })
            .setOrigin(0.5);

        this.container.add([this.bodyGfx, this.hitFlash, this.labelText, hpBg, this.hpFill, this.hpText]);
    }

    public refreshLocale(): void {
        this.labelText.setText(t('world.citadelCore'));
    }

    private drawBase(): void {
        const g = this.bodyGfx;
        g.clear();
        // Paper shadow
        g.fillStyle(PALETTE.shadowColor, PALETTE.shadowAlpha);
        g.fillRoundedRect(-48 + PALETTE.shadowOffsetX, -48 + PALETTE.shadowOffsetY, 96, 96, 22);
        // Outer bastion layer
        g.fillStyle(PALETTE.slateDark, 1);
        g.fillRoundedRect(-48, -48, 96, 96, 22);
        // Inner keep layer shadow
        g.fillStyle(PALETTE.shadowColor, 0.2);
        g.fillRoundedRect(-32 + 2, -32 + 3, 64, 64, 15);
        // Inner keep layer
        g.fillStyle(PALETTE.slateMid, 1);
        g.fillRoundedRect(-32, -32, 64, 64, 15);
        // Roof paper card
        g.fillStyle(PALETTE.paperWhite, 1);
        g.fillRoundedRect(-20, -20, 40, 40, 10);
        // Sage emblem
        g.fillStyle(PALETTE.heroSage, 1);
        g.fillCircle(0, 0, 11);
        g.lineStyle(2.5, PALETTE.slateDark, 0.2);
        g.strokeRoundedRect(-48, -48, 96, 96, 22);
    }

    public takeDamage(amount: number): boolean {
        if (this.hp <= 0) return false;
        this.hp = Math.max(0, this.hp - amount);
        this.refreshHpBar();
        // Restart (not stack) the hit feedback, so overlapping yoyo tweens can't leave the core squashed
        this.scene.tweens.killTweensOf(this.hitFlash);
        this.scene.tweens.killTweensOf(this.container);
        this.container.setScale(1);
        this.hitFlash.setAlpha(0.55);
        this.scene.tweens.add({
            targets: this.hitFlash,
            alpha: 0,
            duration: 120,
        });
        this.scene.tweens.add({
            targets: this.container,
            scaleX: 1.04,
            scaleY: 0.96,
            duration: 70,
            yoyo: true,
        });
        return this.hp <= 0;
    }

    public heal(amount: number): void {
        this.hp = Math.min(this.maxHp, this.hp + amount);
        this.refreshHpBar();
    }

    public scaleMaxHp(factor: number, healRatio: number): void {
        this.maxHp = Math.round(this.maxHp * factor);
        this.hp = Math.min(this.maxHp, Math.round(this.hp + this.maxHp * healRatio));
        this.refreshHpBar();
    }

    private refreshHpBar(): void {
        const ratio = Math.max(0, this.hp / this.maxHp);
        this.hpFill.setScale(ratio, 1);
        this.hpFill.setFillStyle(ratio > 0.35 ? PALETTE.heroSage : PALETTE.enemyCoral, 1);
        this.hpText.setText(`${Math.ceil(this.hp)} / ${this.maxHp}`);
    }
}

export class ForgePad {
    public readonly x = MAP.forgePos.x;
    public readonly y = MAP.forgePos.y;
    public readonly radius = MAP.forgeRadius;
    public container: Phaser.GameObjects.Container;
    private labelText: Phaser.GameObjects.Text;

    constructor(scene: Phaser.Scene) {
        this.container = scene.add.container(this.x, this.y).setDepth(15);
        const g = scene.add.graphics();
        // Paper shadow
        g.fillStyle(PALETTE.shadowColor, PALETTE.shadowAlpha);
        g.fillRoundedRect(-36 + PALETTE.shadowOffsetX, -28 + PALETTE.shadowOffsetY, 72, 56, 14);
        // Base pad
        g.fillStyle(PALETTE.paperWhite, 1);
        g.fillRoundedRect(-36, -28, 72, 56, 14);
        g.lineStyle(2.5, PALETTE.slateMid, 0.75);
        g.strokeRoundedRect(-36, -28, 72, 56, 14);
        // Anvil icon (minimalist geometric)
        g.fillStyle(PALETTE.slateDark, 1);
        g.fillRoundedRect(-14, -9, 28, 10, 4);
        g.fillRoundedRect(-8, 1, 16, 8, 2);
        // Mustard spark badge
        g.fillStyle(PALETTE.goldMustard, 1);
        g.fillCircle(17, -13, 6);

        this.labelText = scene.add
            .text(0, 38, t('world.forgeArmory'), {
                fontFamily: 'system-ui, -apple-system, sans-serif',
                fontSize: '10px',
                fontStyle: 'bold',
                color: PALETTE.slateMidHex,
                letterSpacing: 1.2,
            })
            .setOrigin(0.5);

        this.container.add([g, this.labelText]);
    }

    public refreshLocale(): void {
        this.labelText.setText(t('world.forgeArmory'));
    }
}

export class WallSegment {
    public readonly id: string;
    public readonly side: Side;
    public readonly x: number;
    public readonly y: number;
    public readonly width: number;
    public readonly height: number;
    public readonly isGate: boolean;
    public hp: number;
    public maxHp: number;
    public container: Phaser.GameObjects.Container;

    private scene: Phaser.Scene;
    private gfx: Phaser.GameObjects.Graphics;
    private hpFill: Phaser.GameObjects.Rectangle;
    private hpBg: Phaser.GameObjects.Rectangle;

    constructor(
        scene: Phaser.Scene,
        id: string,
        side: Side,
        x: number,
        y: number,
        width: number,
        height: number,
        isGate: boolean,
        hpMultiplier: number
    ) {
        this.scene = scene;
        this.id = id;
        this.side = side;
        this.x = x;
        this.y = y;
        this.width = width;
        this.height = height;
        this.isGate = isGate;

        const baseHp = isGate ? BALANCE.gateBaseHp : BALANCE.wallSegmentBaseHp;
        this.maxHp = Math.round(baseHp * hpMultiplier);
        this.hp = this.maxHp;

        this.container = scene.add.container(x, y).setDepth(isGate ? 12 : 13);
        this.gfx = scene.add.graphics();
        this.hpBg = scene.add.rectangle(0, 0, 8, height - 26, PALETTE.slateDark, 0.25).setOrigin(0.5);
        this.hpFill = scene.add.rectangle(0, (height - 26) / 2, 6, height - 26, PALETTE.heroSage, 1).setOrigin(0.5, 1);

        this.container.add([this.gfx, this.hpBg, this.hpFill]);
        this.redraw();
    }

    public get label(): string {
        return t(this.isGate ? 'structure.cityGate' : 'structure.cityWall');
    }

    public get isIntact(): boolean {
        return this.hp > 0;
    }

    public get top(): number {
        return this.y - this.height / 2;
    }

    public get bottom(): number {
        return this.y + this.height / 2;
    }

    public takeDamage(amount: number): void {
        if (this.hp <= 0) return;
        this.hp = Math.max(0, this.hp - amount);
        this.redraw();
        // Restart (not stack) the recoil from the wall's rest position, so it can't drift off its line
        this.scene.tweens.killTweensOf(this.container);
        this.container.x = this.x;
        const recoilX = this.x - FRONTS[this.side].dir * 2.5;
        this.scene.tweens.add({
            targets: this.container,
            x: recoilX,
            duration: 45,
            yoyo: true,
        });
    }

    public repairFull(): void {
        this.hp = this.maxHp;
        this.redraw();
    }

    public getRepairCost(): number {
        return wallRepairCost(this.hp, this.maxHp);
    }

    public scaleMaxHp(factor: number, healRatio: number): void {
        this.maxHp = Math.round(this.maxHp * factor);
        if (this.hp > 0) {
            this.hp = Math.min(this.maxHp, Math.round(this.hp + this.maxHp * healRatio));
        }
        this.redraw();
    }

    public redraw(): void {
        const g = this.gfx;
        g.clear();
        const hw = this.width / 2;
        const hh = this.height / 2;

        if (!this.isIntact) {
            // Breached rubble outline
            g.fillStyle(PALETTE.slateMid, 0.14);
            g.fillRoundedRect(-hw + 3, -hh + 4, this.width - 6, this.height - 8, 6);
            g.lineStyle(2, PALETTE.enemyCoral, 0.55);
            g.strokeRoundedRect(-hw + 3, -hh + 4, this.width - 6, this.height - 8, 6);
            this.hpBg.setVisible(false);
            this.hpFill.setVisible(false);
            return;
        }

        // Paper-cut offset shadow
        g.fillStyle(PALETTE.shadowColor, PALETTE.shadowAlpha);
        g.fillRoundedRect(-hw + PALETTE.shadowOffsetX, -hh + PALETTE.shadowOffsetY, this.width, this.height, 8);

        if (this.isGate) {
            // City Gate: arched slate frame + warm wood/sage passable chevrons for hero
            g.fillStyle(PALETTE.slateMid, 1);
            g.fillRoundedRect(-hw, -hh, this.width, this.height, 8);
            g.fillStyle(PALETTE.paperWhite, 0.9);
            g.fillRoundedRect(-hw + 5, -hh + 10, this.width - 10, this.height - 20, 5);
            // Gate bars showing hero passability
            g.fillStyle(PALETTE.heroSage, 0.55);
            for (let offset = -32; offset <= 32; offset += 16) {
                g.fillRoundedRect(-8, offset - 3, 16, 6, 3);
            }
            g.lineStyle(2, PALETTE.slateDark, 0.85);
            g.strokeRoundedRect(-hw, -hh, this.width, this.height, 8);
        } else {
            // Solid bastion masonry wall
            g.fillStyle(PALETTE.slateDark, 1);
            g.fillRoundedRect(-hw, -hh, this.width, this.height, 7);
            g.fillStyle(PALETTE.slateMid, 0.85);
            g.fillRoundedRect(-hw + 5, -hh + 6, this.width - 10, this.height - 12, 4);
        }

        const ratio = this.hp / this.maxHp;
        const showBar = ratio < 0.99;
        this.hpBg.setVisible(showBar);
        this.hpFill.setVisible(showBar);
        if (showBar) {
            this.hpFill.setScale(1, Math.max(0.02, ratio));
            this.hpFill.setFillStyle(ratio > 0.4 ? PALETTE.heroSage : PALETTE.enemyCoral, 1);
        }
    }
}

export class TurretSlot {
    public readonly id: string;
    public readonly side: Side;
    public readonly x: number;
    public readonly y: number;
    public readonly labelKey: TranslationKey;

    public unlocked: boolean;
    public turretType: TurretType | null = null;
    public level = 0; // 1..3 when built
    public overclockLevel = 0; // 0, 1, 2, ... after Lv.3
    public hp = 0;
    public maxHp = 0;
    public fireCooldown = 0;
    public shotCounter = 0;
    public aimAngle = 0;

    public container: Phaser.GameObjects.Container;
    private scene: Phaser.Scene;
    private baseGfx: Phaser.GameObjects.Graphics;
    private headGfx: Phaser.GameObjects.Graphics;
    private hpBg: Phaser.GameObjects.Rectangle;
    private hpFill: Phaser.GameObjects.Rectangle;
    private levelBadge: Phaser.GameObjects.Text;

    constructor(
        scene: Phaser.Scene,
        id: string,
        side: Side,
        x: number,
        y: number,
        unlocked: boolean,
        labelKey: TranslationKey
    ) {
        this.scene = scene;
        this.id = id;
        this.side = side;
        this.x = x;
        this.y = y;
        this.unlocked = unlocked;
        this.labelKey = labelKey;
        this.aimAngle = side === 'left' ? Math.PI : 0;

        this.container = scene.add.container(x, y).setDepth(22);
        this.baseGfx = scene.add.graphics();
        this.headGfx = scene.add.graphics();
        this.hpBg = scene.add.rectangle(0, 26, 36, 5, PALETTE.slateDark, 0.25).setVisible(false);
        this.hpFill = scene.add.rectangle(-18, 26, 36, 5, PALETTE.heroSage, 1).setOrigin(0, 0.5).setVisible(false);
        this.levelBadge = scene.add
            .text(14, -18, '', {
                fontFamily: 'system-ui, -apple-system, sans-serif',
                fontSize: '10px',
                fontStyle: 'bold',
                color: PALETTE.paperWhite === 0xfdfcf9 ? '#FDFCF9' : '#FFFFFF',
                backgroundColor: PALETTE.slateDarkHex,
                padding: { x: 4, y: 1 },
            })
            .setOrigin(0.5)
            .setVisible(false);

        this.container.add([this.baseGfx, this.headGfx, this.hpBg, this.hpFill, this.levelBadge]);
        this.headGfx.setRotation(this.aimAngle);
        this.redraw();
    }

    public get label(): string {
        return t(this.labelKey);
    }

    public unlock(): void {
        this.unlocked = true;
        this.redraw();
        this.popTween();
    }

    public build(type: TurretType, structureHpMult: number): void {
        this.turretType = type;
        this.level = 1;
        this.overclockLevel = 0;
        this.maxHp = Math.round(160 * structureHpMult);
        this.hp = this.maxHp;
        this.fireCooldown = 0.15;
        this.shotCounter = 0;
        this.redraw();
        this.popTween();
    }

    public upgrade(structureHpMult: number): boolean {
        if (!this.turretType || this.level >= 3) return false;
        this.level += 1;
        const base = this.level === 2 ? 220 : 300;
        this.maxHp = Math.round(base * structureHpMult);
        this.hp = this.maxHp;
        this.redraw();
        this.popTween();
        return true;
    }

    public getOverclockCost(): number {
        return 130 + this.overclockLevel * 65;
    }

    public overclock(structureHpMult: number): boolean {
        if (!this.turretType || this.level < 3) return false;
        this.overclockLevel += 1;
        this.maxHp += Math.round(35 * structureHpMult);
        this.hp = this.maxHp;
        this.redraw();
        this.popTween();
        return true;
    }

    public getEffectiveDamageMult(): number {
        return 1 + this.overclockLevel * 0.22;
    }

    public getEffectiveFireRateMult(): number {
        return 1 + this.overclockLevel * 0.08;
    }

    public getCurrentStats() {
        if (!this.turretType || this.level <= 0) return null;
        return TURRET_CONFIGS[this.turretType].levels[this.level - 1];
    }

    public takeDamage(amount: number): void {
        if (!this.turretType) return;
        this.hp = Math.max(0, this.hp - amount);
        if (this.hp <= 0) {
            this.turretType = null;
            this.level = 0;
            this.overclockLevel = 0;
            this.maxHp = 0;
            this.shotCounter = 0;
        }
        this.redraw();
    }

    public repairFull(): void {
        if (!this.turretType) return;
        this.hp = this.maxHp;
        this.redraw();
    }

    public getRepairCost(): number {
        if (!this.turretType) return 0;
        return repairCost(this.hp, this.maxHp);
    }

    /** Returns 60% of total gold invested in building and upgrading this turret. */
    public getDismantleRefund(): number {
        if (!this.turretType || this.level <= 0) return 0;
        const cfg = TURRET_CONFIGS[this.turretType];
        let invested = cfg.buildCost;
        if (this.level >= 2) invested += cfg.levels[0].upgradeCost;
        if (this.level >= 3) invested += cfg.levels[1].upgradeCost;
        for (let i = 0; i < this.overclockLevel; i++) {
            invested += 130 + i * 65;
        }
        return Math.round(invested * 0.6);
    }

    public dismantle(): number {
        const refund = this.getDismantleRefund();
        if (!this.turretType) return 0;
        this.turretType = null;
        this.level = 0;
        this.overclockLevel = 0;
        this.hp = 0;
        this.maxHp = 0;
        this.fireCooldown = 0;
        this.shotCounter = 0;
        this.redraw();
        this.popTween();
        return refund;
    }

    public scaleMaxHp(factor: number, healRatio: number): void {
        if (!this.turretType) return;
        this.maxHp = Math.round(this.maxHp * factor);
        this.hp = Math.min(this.maxHp, Math.round(this.hp + this.maxHp * healRatio));
        this.redraw();
    }

    public setAimAngle(angle: number): void {
        this.aimAngle = angle;
        this.headGfx.setRotation(angle);
    }

    public recoil(): void {
        this.scene.tweens.killTweensOf(this.headGfx);
        this.headGfx.setScale(1);
        this.scene.tweens.add({
            targets: this.headGfx,
            scaleX: 0.88,
            scaleY: 1.12,
            duration: 60,
            yoyo: true,
        });
    }

    private popTween(): void {
        this.container.setScale(0.84);
        this.scene.tweens.add({
            targets: this.container,
            scaleX: 1,
            scaleY: 1,
            duration: 180,
            ease: 'Back.easeOut',
        });
    }

    public redraw(): void {
        const g = this.baseGfx;
        const h = this.headGfx;
        g.clear();
        h.clear();

        if (!this.unlocked) {
            // Locked expansion slot
            g.fillStyle(PALETTE.paperWhite, 0.65);
            g.fillRoundedRect(-20, -20, 40, 40, 10);
            g.lineStyle(2, PALETTE.slateLight, 0.7);
            g.strokeRoundedRect(-20, -20, 40, 40, 10);
            // Tiny lock symbol
            g.fillStyle(PALETTE.slateLight, 0.85);
            g.fillRoundedRect(-6, -2, 12, 9, 2);
            g.lineStyle(2, PALETTE.slateLight, 0.85);
            g.strokeCircle(0, -4, 4);
            this.levelBadge.setVisible(false);
            this.hpBg.setVisible(false);
            this.hpFill.setVisible(false);
            return;
        }

        if (!this.turretType) {
            // Unlocked empty plinth
            g.fillStyle(PALETTE.shadowColor, PALETTE.shadowAlpha);
            g.fillRoundedRect(-21 + PALETTE.shadowOffsetX, -21 + PALETTE.shadowOffsetY, 42, 42, 11);
            g.fillStyle(PALETTE.paperWhite, 1);
            g.fillRoundedRect(-21, -21, 42, 42, 11);
            g.lineStyle(2.5, PALETTE.slateMid, 0.8);
            g.strokeRoundedRect(-21, -21, 42, 42, 11);
            // Plus sign
            g.fillStyle(PALETTE.heroSage, 0.9);
            g.fillRoundedRect(-7, -2, 14, 4, 2);
            g.fillRoundedRect(-2, -7, 4, 14, 2);
            this.levelBadge.setVisible(false);
            this.hpBg.setVisible(false);
            this.hpFill.setVisible(false);
            return;
        }

        const cfg = TURRET_CONFIGS[this.turretType];
        // Paper-cut plinth shadow
        g.fillStyle(PALETTE.shadowColor, PALETTE.shadowAlpha);
        g.fillRoundedRect(-22 + PALETTE.shadowOffsetX, -22 + PALETTE.shadowOffsetY, 44, 44, 11);
        // Base plinth
        g.fillStyle(PALETTE.slateDark, 1);
        g.fillRoundedRect(-22, -22, 44, 44, 11);

        // Tiered paper-cut layers for Lv.1 -> Lv.3
        if (this.level >= 2) {
            g.fillStyle(PALETTE.slateMid, 1);
            g.fillRoundedRect(-17, -17, 34, 34, 8);
        }
        if (this.level >= 3) {
            g.lineStyle(2.5, PALETTE.goldMustard, 0.95);
            g.strokeRoundedRect(-22, -22, 44, 44, 11);
        }

        // Turret head (rotates toward target)
        h.fillStyle(PALETTE.shadowColor, 0.22);
        h.fillCircle(2, 3, 12 + this.level);
        h.fillStyle(cfg.accentColor, 1);
        h.fillCircle(0, 0, 12 + this.level);
        h.fillStyle(PALETTE.paperWhite, 0.9);
        h.fillCircle(0, 0, 5 + this.level * 0.6);

        if (this.turretType === 'archer') {
            h.fillStyle(PALETTE.slateDark, 1);
            h.fillRoundedRect(4, -3, 14 + this.level * 2, 6, 3);
        } else if (this.turretType === 'frost') {
            // Crystalline diamond emitter
            h.fillStyle(PALETTE.frostBlue, 1);
            h.fillPoints(
                [
                    new Phaser.Math.Vector2(16 + this.level, 0),
                    new Phaser.Math.Vector2(5, -7),
                    new Phaser.Math.Vector2(5, 7),
                ],
                true
            );
        } else {
            // Mortar barrel
            h.fillStyle(PALETTE.slateDark, 1);
            h.fillRoundedRect(2, -6, 15 + this.level * 1.5, 12, 4);
            h.fillStyle(PALETTE.mortarClay, 1);
            h.fillCircle(12, 0, 4);
        }

        if (this.overclockLevel > 0) {
            this.levelBadge
                .setText(`3+${this.overclockLevel}`)
                .setBackgroundColor('#D69E2E')
                .setColor('#2F3542')
                .setVisible(true);
        } else {
            this.levelBadge
                .setText(`Lv.${this.level}`)
                .setBackgroundColor(PALETTE.slateDarkHex)
                .setColor('#FDFCF9')
                .setVisible(true);
        }

        const ratio = this.maxHp > 0 ? this.hp / this.maxHp : 1;
        const showHp = ratio < 0.99;
        this.hpBg.setVisible(showHp);
        this.hpFill.setVisible(showHp);
        if (showHp) {
            this.hpFill.setScale(Math.max(0, ratio), 1);
            this.hpFill.setFillStyle(ratio > 0.35 ? PALETTE.heroSage : PALETTE.enemyCoral, 1);
        }
    }
}

export class OutpostBarricade {
    public readonly id: string;
    public readonly side: Side;
    public readonly x: number;
    public readonly y: number;
    public readonly labelKey: TranslationKey;
    public readonly width = 26;
    public readonly height = 96;

    public built = false;
    public hp = 0;
    public maxHp = 0;

    public container: Phaser.GameObjects.Container;
    private scene: Phaser.Scene;
    private gfx: Phaser.GameObjects.Graphics;
    private hpBg: Phaser.GameObjects.Rectangle;
    private hpFill: Phaser.GameObjects.Rectangle;

    constructor(scene: Phaser.Scene, id: string, side: Side, x: number, y: number, labelKey: TranslationKey) {
        this.scene = scene;
        this.id = id;
        this.side = side;
        this.x = x;
        this.y = y;
        this.labelKey = labelKey;

        this.container = scene.add.container(x, y).setDepth(14);
        this.gfx = scene.add.graphics();
        this.hpBg = scene.add.rectangle(0, 58, 44, 6, PALETTE.slateDark, 0.25).setVisible(false);
        this.hpFill = scene.add.rectangle(-22, 58, 44, 6, PALETTE.heroSage, 1).setOrigin(0, 0.5).setVisible(false);
        this.container.add([this.gfx, this.hpBg, this.hpFill]);
        this.redraw();
    }

    public get label(): string {
        return t(this.labelKey);
    }

    public get isIntact(): boolean {
        return this.built && this.hp > 0;
    }

    public build(hpMultiplier: number): void {
        this.built = true;
        this.maxHp = Math.round(BALANCE.barricadeBaseHp * hpMultiplier);
        this.hp = this.maxHp;
        this.redraw();
        this.container.setScale(0.86);
        this.scene.tweens.add({ targets: this.container, scaleX: 1, scaleY: 1, duration: 160, ease: 'Back.easeOut' });
    }

    public takeDamage(amount: number): void {
        if (!this.isIntact) return;
        this.hp = Math.max(0, this.hp - amount);
        if (this.hp <= 0) {
            this.built = false;
        }
        this.redraw();
        this.scene.tweens.killTweensOf(this.container);
        this.container.setScale(1);
        this.container.x = this.x;
        const recoilX = this.x - FRONTS[this.side].dir * 2;
        this.scene.tweens.add({ targets: this.container, x: recoilX, duration: 45, yoyo: true });
    }

    public repairFull(): void {
        if (!this.built) return;
        this.hp = this.maxHp;
        this.redraw();
    }

    public getRepairCost(): number {
        if (!this.built) return 0;
        return repairCost(this.hp, this.maxHp);
    }

    public scaleMaxHp(factor: number, healRatio: number): void {
        if (!this.built) return;
        this.maxHp = Math.round(this.maxHp * factor);
        this.hp = Math.min(this.maxHp, Math.round(this.hp + this.maxHp * healRatio));
        this.redraw();
    }

    public redraw(): void {
        const g = this.gfx;
        g.clear();
        const hw = this.width / 2;
        const hh = this.height / 2;

        if (!this.isIntact) {
            g.fillStyle(PALETTE.paperWhite, 0.5);
            g.fillRoundedRect(-hw, -hh, this.width, this.height, 8);
            g.lineStyle(2, PALETTE.slateLight, 0.65);
            g.strokeRoundedRect(-hw, -hh, this.width, this.height, 8);
            g.fillStyle(PALETTE.slateLight, 0.75);
            g.fillRoundedRect(-5, -1.5, 10, 3, 1.5);
            g.fillRoundedRect(-1.5, -5, 3, 10, 1.5);
            this.hpBg.setVisible(false);
            this.hpFill.setVisible(false);
            return;
        }

        // Shadow
        g.fillStyle(PALETTE.shadowColor, PALETTE.shadowAlpha);
        g.fillRoundedRect(-hw + PALETTE.shadowOffsetX, -hh + PALETTE.shadowOffsetY, this.width, this.height, 8);
        // Body
        g.fillStyle(PALETTE.slateDark, 1);
        g.fillRoundedRect(-hw, -hh, this.width, this.height, 8);
        // Bracing strips
        g.fillStyle(PALETTE.goldMustard, 0.9);
        g.fillRoundedRect(-hw + 4, -hh + 14, this.width - 8, 12, 3);
        g.fillRoundedRect(-hw + 4, hh - 26, this.width - 8, 12, 3);
        g.fillStyle(PALETTE.slateMid, 1);
        g.fillRoundedRect(-hw + 5, -10, this.width - 10, 20, 4);

        const ratio = this.hp / this.maxHp;
        const showHp = ratio < 0.99;
        this.hpBg.setVisible(showHp);
        this.hpFill.setVisible(showHp);
        if (showHp) {
            this.hpFill.setScale(Math.max(0, ratio), 1);
            this.hpFill.setFillStyle(ratio > 0.35 ? PALETTE.heroSage : PALETTE.enemyCoral, 1);
        }
    }
}
