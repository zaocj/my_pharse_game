import Phaser from 'phaser';
import { BALANCE, FRONTS, MAP, PALETTE, SHOW_WORLD_LABELS, Side } from '../config/constants';
import { applyTowerBranch, TOWER_BRANCHES, TowerBranch, TURRET_CONFIGS, TurretLevelStat, TurretType } from '../config/gameData';
import { t, TranslationKey } from '../i18n/I18nManager';
import { repairCost, wallRepairCost } from '../systems/RepairPricing';
import { repairPuff, towerTransform, wallRebuild, wallShatter } from '../systems/StructureFx';
import {
    drawBarricade,
    drawCitadel,
    drawEmptySlot,
    drawForge,
    drawGate,
    drawTowerBody,
    drawTowerHead,
    drawWall,
    drawWallRubble,
    TOWER_HEAD_PIVOT,
    TOWER_SCALE,
} from '../graphics/StructureArt';

export class CitadelCore {
    public readonly x = MAP.citadelPos.x;
    public readonly y = MAP.citadelPos.y;
    public readonly radius = MAP.citadelRadius;
    public hp: number;
    public maxHp: number;
    public container: Phaser.GameObjects.Container;

    private scene: Phaser.Scene;
    private bodyGfx: Phaser.GameObjects.Graphics;
    /** jack's paper castle art (texture 'citadel'); null = code-drawn fallback */
    private bodyImg: Phaser.GameObjects.Image | null = null;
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

        const barY = 62;
        const hpBg = scene.add.rectangle(0, barY, 92, 8, PALETTE.slateDark, 0.22).setOrigin(0.5);
        this.hpFill = scene.add.rectangle(-46, barY, 92, 8, PALETTE.heroSage, 1).setOrigin(0, 0.5);
        this.hpText = scene.add
            .text(0, barY + 14, `${this.hp} / ${this.maxHp}`, {
                fontFamily: 'system-ui, -apple-system, sans-serif',
                fontSize: '11px',
                fontStyle: 'bold',
                color: PALETTE.slateDarkHex,
            })
            .setOrigin(0.5);

        this.labelText.setVisible(SHOW_WORLD_LABELS);
        this.container.add([this.bodyGfx, ...(this.bodyImg ? [this.bodyImg] : []), this.hitFlash, this.labelText, hpBg, this.hpFill, this.hpText]);
    }

    public refreshLocale(): void {
        this.labelText.setText(t('world.citadelCore'));
    }

    private drawBase(): void {
        if (this.scene.textures.exists('citadel')) {
            // Soft Morandi paper ground shadow + 2x origami keep (364x320 -> ~146x128px)
            this.bodyGfx.fillStyle(PALETTE.shadowColor, 0.16);
            this.bodyGfx.fillEllipse(4, 34, 132, 46);
            this.bodyImg = this.scene.add.image(0, -4, 'citadel').setOrigin(0.5, 0.52).setScale(0.4);
            return;
        }
        drawCitadel(this.bodyGfx, 0.9);
    }

    public takeDamage(amount: number): boolean {
        if (this.hp <= 0) return false;
        this.hp = Math.max(0, this.hp - amount);
        this.refreshHpBar();
        // Restart (not stack) the hit feedback, so overlapping yoyo tweens can't leave the core squashed
        this.scene.tweens.killTweensOf(this.hitFlash);
        this.scene.tweens.killTweensOf(this.container);
        this.container.setScale(1);
        if (this.bodyImg) {
            // paper castle blushes coral for a beat instead of the white disc
            const img = this.bodyImg;
            img.setTint(0xff9a8c);
            this.scene.time.delayedCall(120, () => img.clearTint());
        } else {
            this.hitFlash.setAlpha(0.55);
            this.scene.tweens.add({
                targets: this.hitFlash,
                alpha: 0,
                duration: 120,
            });
        }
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

    /** Restores the Citadel to at least `ratio` of max HP on a Second-Wind revive. */
    public restoreForRevive(ratio: number): void {
        const target = Math.max(1, Math.round(this.maxHp * ratio));
        this.hp = Math.min(this.maxHp, Math.max(this.hp, target));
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
        // Origami forge & armory workshop (209x240 -> ~98x112px); code-drawn forge is the fallback
        const shadowGfx = scene.add.graphics();
        let g: Phaser.GameObjects.GameObject;
        if (scene.textures.exists('armory')) {
            shadowGfx.fillStyle(PALETTE.shadowColor, 0.16);
            shadowGfx.fillEllipse(3, 28, 92, 32);
            g = scene.add.image(0, -4, 'armory').setOrigin(0.5, 0.58).setScale(0.47);
        } else {
            g = drawForge(scene.add.graphics());
        }

        this.labelText = scene.add
            .text(0, 44, t('world.forgeArmory'), {
                fontFamily: 'system-ui, -apple-system, sans-serif',
                fontSize: '10px',
                fontStyle: 'bold',
                color: PALETTE.slateMidHex,
                letterSpacing: 1.2,
            })
            .setOrigin(0.5);

        this.labelText.setVisible(SHOW_WORLD_LABELS);
        this.container.add([shadowGfx, g, this.labelText]);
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
    private bodyImg: Phaser.GameObjects.Image | null = null;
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
        if (this.hp <= 0) {
            this.scene.tweens.killTweensOf(this.container);
            this.container.setPosition(this.x, this.y).setScale(1);
            wallShatter(this.scene, this.x, this.y, this.width, this.height, FRONTS[this.side].dir);
            return;
        }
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
        const wasBreached = this.hp <= 0;
        this.hp = this.maxHp;
        this.redraw();
        if (wasBreached) {
            this.container.setPosition(this.x, this.y);
            wallRebuild(this.scene, this.container, this.x, this.y, this.height);
        } else {
            repairPuff(this.scene, this.x, this.y);
        }
    }

    /** Restores breached or heavily damaged walls up to `ratio` of max HP on revive. */
    public restorePartial(ratio: number): void {
        const target = Math.max(1, Math.round(this.maxHp * ratio));
        if (this.hp >= target) return;
        const wasBreached = this.hp <= 0;
        this.hp = target;
        this.redraw();
        if (wasBreached) {
            this.container.setPosition(this.x, this.y);
            wallRebuild(this.scene, this.container, this.x, this.y, this.height);
        } else {
            repairPuff(this.scene, this.x, this.y);
        }
    }

    /** Slow self-repair (Engineer card); a breached wall stays breached */
    public regen(amount: number): void {
        if (this.hp <= 0 || this.hp >= this.maxHp) return;
        this.hp = Math.min(this.maxHp, this.hp + amount);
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
        this.bodyImg?.setVisible(false);
        if (!this.isIntact) {
            drawWallRubble(g, this.width, this.height);
            this.hpBg.setVisible(false);
            this.hpFill.setVisible(false);
            return;
        }

        const texKey = this.isGate ? 'wall-gate' : 'wall-segment';
        if (this.scene.textures.exists(texKey)) {
            if (!this.bodyImg) {
                this.bodyImg = this.scene.add.image(0, 0, texKey).setOrigin(0.5);
                this.container.addAt(this.bodyImg, 1);
            }
            this.bodyImg
                .setTexture(texKey)
                .setDisplaySize(this.width + (this.isGate ? 6 : 8), this.height + 4)
                .setFlipX(this.side === 'left')
                .setVisible(true);
        } else if (this.isGate) {
            drawGate(g, this.width, this.height);
        } else {
            drawWall(g, this.width, this.height, FRONTS[this.side].dir);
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

/**
 * Split origami tower art: `tower-<type>-base` + `tower-<type>-head` (2x, 128x128 cells),
 * frames 0 = Lv.1, 1 = Lv.2, 2 = Lv.3 branch A, 3 = Lv.3 branch B.
 * Archer & Mortar heads rotate 360° toward targets with directional recoil; Frost heads gently spin & pulse.
 */
const SPLIT_BASE_SCALE = 0.58;
const SPLIT_HEAD_SCALE = 0.48;
const SPLIT_BASE_Y = 5;
const SPLIT_HEAD_Y = -7;
const SPLIT_RECOIL_PX = 5.5;

/** Legacy single-sprite tower art fallback (128x192 cells). */
const TOWER_ART_SCALE = 0.52;
const TOWER_ART_FOOT_Y = 16;

function towerArtFrame(level: number, branch: TowerBranch | null): number {
    if (level >= 3) return branch === 'b' ? 3 : 2;
    return Math.max(0, level - 1);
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
    /** Lv.3 specialisation (null below Lv.3) */
    public branch: TowerBranch | null = null;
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
    /** Lv.3 path token (sage diamond = path A, coral chevrons = path B), opposite corner from the overclock badge */
    private branchGfx: Phaser.GameObjects.Graphics;
    private headScale = 1;
    /** Split origami tower sprites (base pedestal + rotating weapon/crystal head) */
    private slotImg: Phaser.GameObjects.Sprite | null = null;
    private baseImg: Phaser.GameObjects.Sprite | null = null;
    private headImg: Phaser.GameObjects.Sprite | null = null;
    private headRecoilTween: Phaser.Tweens.Tween | null = null;
    private baseRecoilTween: Phaser.Tweens.Tween | null = null;
    private frostSpinTween: Phaser.Tweens.Tween | null = null;
    /** Legacy single-sprite painted tower fallback */
    private towerImg: Phaser.GameObjects.Sprite | null = null;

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

        // lower slots draw over the slot above them, so tall painted towers overlap correctly
        this.container = scene.add.container(x, y).setDepth(22 + y / 1000);
        this.baseGfx = scene.add.graphics();
        this.headGfx = scene.add.graphics();
        this.hpBg = scene.add.rectangle(0, 40, 36, 5, PALETTE.slateDark, 0.25).setVisible(false);
        this.hpFill = scene.add.rectangle(-18, 40, 36, 5, PALETTE.heroSage, 1).setOrigin(0, 0.5).setVisible(false);
        this.levelBadge = scene.add
            .text(20, -30, '', {
                fontFamily: 'system-ui, -apple-system, sans-serif',
                fontSize: '11px',
                fontStyle: 'bold',
                color: '#2F3542',
                backgroundColor: '#FDCB6E',
                padding: { x: 5, y: 1 },
            })
            .setOrigin(0.5)
            .setVisible(false);

        this.branchGfx = scene.add.graphics();
        this.container.add([this.baseGfx, this.headGfx, this.hpBg, this.hpFill, this.levelBadge, this.branchGfx]);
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
        this.branch = null;
        this.maxHp = Math.round(160 * structureHpMult);
        this.hp = this.maxHp;
        this.fireCooldown = 0.15;
        this.shotCounter = 0;
        this.redraw();
        this.popTween();
    }

    /** Lv.2 -> Lv.3 needs a branch; Lv.1 -> Lv.2 ignores it. */
    public upgrade(structureHpMult: number, branch: TowerBranch | null = null): boolean {
        if (!this.turretType || this.level >= 3) return false;
        if (this.level === 2) {
            if (!branch) return false;
            this.branch = branch;
        }
        this.level += 1;
        const base = this.level === 2 ? 220 : 300;
        this.maxHp = Math.round(base * structureHpMult);
        this.hp = this.maxHp;
        this.redraw();
        towerTransform(this.scene, this.container, this.x, this.y, this.level);
        return true;
    }

    /** Overclock price for going from `level` to `level + 1` (grows x1.6, rounded to 5g). */
    public static overclockCostAt(level: number): number {
        return Math.round((BALANCE.overclockBaseCost * Math.pow(BALANCE.overclockCostGrowth, level)) / 5) * 5;
    }

    public getOverclockCost(): number {
        return TurretSlot.overclockCostAt(this.overclockLevel);
    }

    public isOverclockMaxed(): boolean {
        return this.overclockLevel >= BALANCE.overclockMaxLevel;
    }

    public overclock(structureHpMult: number): boolean {
        if (!this.turretType || this.level < 3 || this.isOverclockMaxed()) return false;
        this.overclockLevel += 1;
        this.maxHp += Math.round(35 * structureHpMult);
        this.hp = this.maxHp;
        this.redraw();
        towerTransform(this.scene, this.container, this.x, this.y, 4);
        return true;
    }

    public getEffectiveDamageMult(): number {
        return 1 + this.overclockLevel * BALANCE.overclockDamagePerLevel;
    }

    public getEffectiveFireRateMult(): number {
        return 1 + this.overclockLevel * BALANCE.overclockRatePerLevel;
    }

    public getCurrentStats(): TurretLevelStat | null {
        if (!this.turretType || this.level <= 0) return null;
        const base = TURRET_CONFIGS[this.turretType].levels[this.level - 1];
        if (this.level === 3 && this.branch) return applyTowerBranch(base, TOWER_BRANCHES[this.turretType][this.branch]);
        return base;
    }

    public takeDamage(amount: number): void {
        if (!this.turretType) return;
        this.hp = Math.max(0, this.hp - amount);
        if (this.hp <= 0) {
            wallShatter(this.scene, this.x, this.y - 10, 40, 56, 0);
            this.turretType = null;
            this.level = 0;
            this.overclockLevel = 0;
            this.branch = null;
            this.maxHp = 0;
            this.shotCounter = 0;
        }
        this.redraw();
    }

    public repairFull(): void {
        if (!this.turretType) return;
        this.hp = this.maxHp;
        this.redraw();
        repairPuff(this.scene, this.x, this.y - 10);
    }

    /** Slow self-repair (Engineer card) */
    public regen(amount: number): void {
        if (!this.turretType || this.hp >= this.maxHp) return;
        this.hp = Math.min(this.maxHp, this.hp + amount);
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
            invested += TurretSlot.overclockCostAt(i);
        }
        return Math.round(invested * 0.6);
    }

    public dismantle(): number {
        const refund = this.getDismantleRefund();
        if (!this.turretType) return 0;
        this.turretType = null;
        this.level = 0;
        this.overclockLevel = 0;
        this.branch = null;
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
        if (this.headImg?.visible && this.turretType !== 'frost') {
            this.headImg.setRotation(angle);
        }
    }

    public recoil(): void {
        if (this.headImg?.visible) {
            this.headRecoilTween?.stop();
            this.headRecoilTween = null;

            if (this.turretType === 'frost') {
                this.headImg.setScale(SPLIT_HEAD_SCALE);
                this.headRecoilTween = this.scene.tweens.add({
                    targets: this.headImg,
                    scaleX: SPLIT_HEAD_SCALE * 1.18,
                    scaleY: SPLIT_HEAD_SCALE * 1.18,
                    duration: 110,
                    yoyo: true,
                    ease: 'Quad.easeOut',
                });
                return;
            }

            const kick = this.turretType === 'mortar' ? SPLIT_RECOIL_PX * 1.25 : SPLIT_RECOIL_PX;
            this.headImg.setPosition(0, SPLIT_HEAD_Y).setScale(SPLIT_HEAD_SCALE);
            this.headRecoilTween = this.scene.tweens.add({
                targets: this.headImg,
                x: -Math.cos(this.aimAngle) * kick,
                y: SPLIT_HEAD_Y - Math.sin(this.aimAngle) * kick,
                scaleX: SPLIT_HEAD_SCALE * 0.9,
                scaleY: SPLIT_HEAD_SCALE * 1.08,
                duration: this.turretType === 'mortar' ? 85 : 65,
                yoyo: true,
                ease: 'Quad.easeOut',
            });

            if (this.turretType === 'mortar' && this.baseImg?.visible) {
                this.baseRecoilTween?.stop();
                this.baseImg.setScale(SPLIT_BASE_SCALE);
                this.baseRecoilTween = this.scene.tweens.add({
                    targets: this.baseImg,
                    scaleX: SPLIT_BASE_SCALE * 1.05,
                    scaleY: SPLIT_BASE_SCALE * 0.94,
                    duration: 75,
                    yoyo: true,
                    ease: 'Quad.easeOut',
                });
            }
            return;
        }

        const img = this.towerImg;
        if (img?.visible) {
            // whole painted tower squashes on its foot when it fires
            this.scene.tweens.killTweensOf(img);
            img.setScale(TOWER_ART_SCALE);
            this.scene.tweens.add({
                targets: img,
                scaleX: TOWER_ART_SCALE * 1.06,
                scaleY: TOWER_ART_SCALE * 0.93,
                duration: 60,
                yoyo: true,
            });
            return;
        }
        this.scene.tweens.killTweensOf(this.headGfx);
        this.headGfx.setScale(this.headScale);
        this.scene.tweens.add({
            targets: this.headGfx,
            scaleX: this.headScale * 0.88,
            scaleY: this.headScale * 1.12,
            duration: 60,
            yoyo: true,
        });
    }

    private drawBranchToken(): void {
        const b = this.branchGfx;
        const x = -20;
        const y = -30;
        b.fillStyle(PALETTE.slateDark, 0.22);
        b.fillCircle(x, y + 1, 7.4);
        b.fillStyle(0xfdfcf9, 1);
        b.fillCircle(x, y, 7);
        b.lineStyle(1, PALETTE.slateDark, 0.5);
        b.strokeCircle(x, y, 7);
        if (this.branch === 'a') {
            b.fillStyle(PALETTE.heroSage, 1);
            b.fillTriangle(x, y - 4.5, x + 3.2, y, x - 3.2, y);
            b.fillTriangle(x, y + 4.5, x + 3.2, y, x - 3.2, y);
        } else {
            b.lineStyle(2, PALETTE.enemyCoral, 1);
            for (const dy of [-2, 2.2]) {
                b.beginPath();
                b.moveTo(x - 3.4, y + dy + 1.8);
                b.lineTo(x, y + dy - 1.6);
                b.lineTo(x + 3.4, y + dy + 1.8);
                b.strokePath();
            }
        }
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

        g.setScale(TOWER_SCALE);
        this.branchGfx.clear();
        this.frostSpinTween?.stop();
        this.frostSpinTween = null;
        this.headRecoilTween?.stop();
        this.headRecoilTween = null;
        this.baseRecoilTween?.stop();
        this.baseRecoilTween = null;
        this.slotImg?.setVisible(false);
        this.baseImg?.setVisible(false);
        this.headImg?.setVisible(false);
        this.towerImg?.setVisible(false);
        this.levelBadge.setPosition(20, -30);
        this.hpBg.setY(40);
        this.hpFill.setY(40);
        if (!this.unlocked || !this.turretType) {
            if (this.scene.textures.exists('turret-slot')) {
                if (!this.slotImg) {
                    this.slotImg = this.scene.add.sprite(0, 2, 'turret-slot', 0).setOrigin(0.5);
                    this.container.addAt(this.slotImg, 1);
                }
                this.slotImg.setFrame(this.unlocked ? 0 : 1).setScale(0.46).setVisible(true);
            } else {
                drawEmptySlot(g, !this.unlocked);
            }
            this.levelBadge.setVisible(false);
            this.hpBg.setVisible(false);
            this.hpFill.setVisible(false);
            return;
        }

        const baseKey = `tower-${this.turretType}-base`;
        const headKey = `tower-${this.turretType}-head`;
        const legacySheet = `tower-${this.turretType}`;
        const frame = towerArtFrame(this.level, this.branch);

        if (this.scene.textures.exists(baseKey) && this.scene.textures.exists(headKey)) {
            if (!this.baseImg) {
                this.baseImg = this.scene.add.sprite(0, SPLIT_BASE_Y, baseKey, 0).setOrigin(0.5, 0.56);
                this.container.addAt(this.baseImg, 2);
            }
            if (!this.headImg) {
                this.headImg = this.scene.add.sprite(0, SPLIT_HEAD_Y, headKey, 0).setOrigin(0.5, 0.5);
                this.container.addAt(this.headImg, 3);
            }
            this.baseImg.setTexture(baseKey, frame).setPosition(0, SPLIT_BASE_Y).setScale(SPLIT_BASE_SCALE).setVisible(true);
            this.headImg
                .setTexture(headKey, frame)
                .setPosition(0, SPLIT_HEAD_Y)
                .setScale(SPLIT_HEAD_SCALE)
                .setVisible(true);

            if (this.turretType === 'frost') {
                this.frostSpinTween = this.scene.tweens.add({
                    targets: this.headImg,
                    rotation: this.headImg.rotation + Phaser.Math.TAU,
                    duration: 9500,
                    repeat: -1,
                    ease: 'Linear',
                });
            } else {
                this.headImg.setRotation(this.aimAngle);
            }

            this.levelBadge.setPosition(this.side === 'left' ? -24 : 24, 10);
            this.hpBg.setY(34);
            this.hpFill.setY(34);
        } else if (this.scene.textures.exists(legacySheet)) {
            if (!this.towerImg) {
                this.towerImg = this.scene.add.sprite(0, TOWER_ART_FOOT_Y, legacySheet, 0).setOrigin(0.5, 178 / 192);
                this.container.addAt(this.towerImg, 2);
            }
            this.scene.tweens.killTweensOf(this.towerImg);
            this.towerImg
                .setTexture(legacySheet, frame)
                .setScale(TOWER_ART_SCALE)
                .setFlipX(this.side === 'left')
                .setVisible(true);
            // the painting already shows level and branch; keep the overclock capsule beside the base
            this.levelBadge.setPosition(this.side === 'left' ? -24 : 24, 8);
            this.hpBg.setY(30);
            this.hpFill.setY(30);
        } else {
            drawTowerBody(g, this.turretType, this.level);
            const pivot = TOWER_HEAD_PIVOT[this.turretType];
            h.setPosition(pivot.x * TOWER_SCALE, pivot.y * TOWER_SCALE);
            this.headScale = TOWER_SCALE;
            h.setScale(TOWER_SCALE);
            drawTowerHead(h, this.turretType, this.level);

            if (this.branch) this.drawBranchToken();
        }

        // Level is shown by the tower's shape and the three pips; overclock gets a gold "+N" capsule
        if (this.overclockLevel > 0) {
            this.levelBadge.setText(`+${this.overclockLevel}`).setVisible(true);
        } else {
            this.levelBadge.setVisible(false);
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
    private bodyImg: Phaser.GameObjects.Image | null = null;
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
            wallShatter(this.scene, this.x, this.y, this.width, this.height, FRONTS[this.side].dir);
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
        repairPuff(this.scene, this.x, this.y);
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
        this.bodyImg?.setVisible(false);
        if (!this.isIntact) {
            // empty build spot: faint plank outline with a plus
            const hw = this.width / 2;
            const hh = this.height / 2;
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

        if (this.scene.textures.exists('outpost-barricade')) {
            if (!this.bodyImg) {
                this.bodyImg = this.scene.add.image(0, 0, 'outpost-barricade').setOrigin(0.5);
                this.container.addAt(this.bodyImg, 1);
            }
            this.bodyImg
                .setDisplaySize(this.width + 12, this.height + 6)
                .setFlipX(this.side === 'left')
                .setVisible(true);
        } else {
            drawBarricade(g, this.width, this.height);
        }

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
