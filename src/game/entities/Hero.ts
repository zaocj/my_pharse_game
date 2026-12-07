import Phaser from 'phaser';
import { BALANCE, GAME_HEIGHT, GAME_WIDTH, MAP, PALETTE } from '../config/constants';
import { WeaponForm } from '../config/gameData';
import { t } from '../i18n/I18nManager';
import { RunState } from '../state/RunState';
import { isInSafeZone } from '../systems/FrontGeometry';
import { WallSegment } from './DefenseStructures';

export class Hero {
    public x: number;
    public y: number;
    public readonly radius = BALANCE.heroRadius;
    public hp: number;
    public maxHp: number;
    public aimAngle = 0;
    public fireCooldown = 0;
    public isDead = false;
    public respawnTimer = 0;

    public container: Phaser.GameObjects.Container;
    private scene: Phaser.Scene;
    private loneAuraRing: Phaser.GameObjects.Arc;
    private bodyGfx: Phaser.GameObjects.Graphics;
    private weaponGfx: Phaser.GameObjects.Graphics;
    private hitFlash: Phaser.GameObjects.Arc;
    private hpBg: Phaser.GameObjects.Rectangle;
    private hpFill: Phaser.GameObjects.Rectangle;
    private respawnGfx: Phaser.GameObjects.Graphics;
    private respawnText: Phaser.GameObjects.Text;
    private lastWeaponForm: WeaponForm = 'longbow';

    // Input state
    private moveVec = new Phaser.Math.Vector2();
    private pointerDownPos = new Phaser.Math.Vector2();
    private pointerDragging = false;
    public manualAimActive = false;
    public manualAimPoint = new Phaser.Math.Vector2();

    constructor(scene: Phaser.Scene, x: number, y: number) {
        this.scene = scene;
        this.x = x;
        this.y = y;
        this.maxHp = BALANCE.heroBaseMaxHp;
        this.hp = this.maxHp;

        this.container = scene.add.container(x, y).setDepth(35);
        this.loneAuraRing = scene.add
            .circle(0, 0, this.radius + 7, PALETTE.goldMustard, 0.14)
            .setStrokeStyle(2.2, PALETTE.goldMustardDark, 0.85)
            .setVisible(false);
        this.bodyGfx = scene.add.graphics();
        this.weaponGfx = scene.add.graphics();
        this.hitFlash = scene.add.circle(0, 0, this.radius + 1, 0xffffff, 0);
        this.hpBg = scene.add.rectangle(0, 26, 36, 5, PALETTE.slateDark, 0.25);
        this.hpFill = scene.add.rectangle(-18, 26, 36, 5, PALETTE.heroSage, 1).setOrigin(0, 0.5);
        this.respawnGfx = scene.add.graphics();
        this.respawnText = scene.add
            .text(0, -30, '', {
                fontFamily: 'system-ui, -apple-system, sans-serif',
                fontSize: '11px',
                fontStyle: 'bold',
                color: PALETTE.slateDarkHex,
                backgroundColor: '#FDFCF9',
                padding: { x: 5, y: 2 },
            })
            .setOrigin(0.5)
            .setVisible(false);

        this.container.add([
            this.loneAuraRing,
            this.bodyGfx,
            this.weaponGfx,
            this.hitFlash,
            this.hpBg,
            this.hpFill,
            this.respawnGfx,
            this.respawnText,
        ]);

        this.drawBody();
        this.drawWeapon('longbow');
        this.refreshHpBar();
    }

    private drawBody(): void {
        const g = this.bodyGfx;
        g.clear();
        // Paper-cut shadow
        g.fillStyle(PALETTE.shadowColor, PALETTE.shadowAlpha);
        g.fillCircle(PALETTE.shadowOffsetX, PALETTE.shadowOffsetY, this.radius + 1);
        // Outer white paper rim
        g.fillStyle(PALETTE.paperWhite, 1);
        g.fillCircle(0, 0, this.radius + 2);
        // Sage hero body
        g.fillStyle(PALETTE.heroSage, 1);
        g.fillCircle(0, 0, this.radius - 1);
        // Subtle inner core dot
        g.fillStyle(PALETTE.paperWhite, 0.85);
        g.fillCircle(0, 0, 5);
    }

    private drawWeapon(form: WeaponForm): void {
        const g = this.weaponGfx;
        g.clear();
        this.lastWeaponForm = form;

        if (form === 'longbow') {
            g.lineStyle(3, PALETTE.slateDark, 1);
            g.beginPath();
            g.arc(8, 0, 12, -Math.PI * 0.42, Math.PI * 0.42, false);
            g.strokePath();
            g.fillStyle(PALETTE.slateDark, 1);
            g.fillRoundedRect(10, -1.5, 11, 3, 1.5);
        } else if (form === 'triple') {
            g.lineStyle(3.2, PALETTE.goldMustardDark, 1);
            g.beginPath();
            g.arc(8, 0, 14, -Math.PI * 0.48, Math.PI * 0.48, false);
            g.strokePath();
            g.fillStyle(PALETTE.slateDark, 1);
            g.fillRoundedRect(10, -2, 12, 4, 2);
        } else {
            // Heavy Crossbow
            g.fillStyle(PALETTE.slateDark, 1);
            g.fillRoundedRect(6, -3.5, 18, 7, 2.5);
            g.fillRoundedRect(13, -11, 4, 22, 2);
            g.fillStyle(PALETTE.goldMustard, 1);
            g.fillCircle(15, 0, 3);
        }
    }

    public onPointerDown(worldX: number, worldY: number): void {
        this.pointerDownPos.set(worldX, worldY);
        this.pointerDragging = false;
        this.manualAimActive = true;
        this.manualAimPoint.set(worldX, worldY);
    }

    public onPointerMove(worldX: number, worldY: number, isDown: boolean): void {
        if (!isDown) return;
        this.manualAimActive = true;
        this.manualAimPoint.set(worldX, worldY);
        const dist = Phaser.Math.Distance.Between(this.pointerDownPos.x, this.pointerDownPos.y, worldX, worldY);
        if (dist > 22) {
            this.pointerDragging = true;
        }
    }

    public onPointerUp(): void {
        this.manualAimActive = false;
        this.pointerDragging = false;
    }

    public update(
        dt: number,
        runState: RunState,
        cursors: Phaser.Types.Input.Keyboard.CursorKeys,
        wasd: { W: Phaser.Input.Keyboard.Key; A: Phaser.Input.Keyboard.Key; S: Phaser.Input.Keyboard.Key; D: Phaser.Input.Keyboard.Key },
        walls: WallSegment[]
    ): void {
        if (this.lastWeaponForm !== runState.weaponForm) {
            this.drawWeapon(runState.weaponForm);
        }

        const expectedMaxHp = runState.getHeroMaxHp();
        if (expectedMaxHp !== this.maxHp) {
            const diff = expectedMaxHp - this.maxHp;
            this.maxHp = expectedMaxHp;
            this.hp = Math.min(this.maxHp, this.hp + Math.max(0, diff));
            this.refreshHpBar();
        }

        // Subtle Morandi gold ring when Lone Hero is active
        if (runState.loneHeroRatio > 0 && !this.isDead) {
            this.loneAuraRing.setVisible(true);
            this.loneAuraRing.setAlpha(0.35 + runState.loneHeroRatio * 0.55);
            this.loneAuraRing.setScale(0.95 + runState.loneHeroRatio * 0.18);
        } else {
            this.loneAuraRing.setVisible(false);
        }

        if (this.isDead) {
            this.respawnTimer -= dt;
            this.drawRespawnRing();
            if (this.respawnTimer <= 0) {
                this.respawn();
            }
            return;
        }

        // Gentle passive regeneration inside safe zone + Lone Hero battlefield regen
        const regenPerSec = (isInSafeZone(this.x) ? 9 : 0) + runState.getHeroBonusRegen();
        if (regenPerSec > 0 && this.hp < this.maxHp) {
            this.hp = Math.min(this.maxHp, this.hp + regenPerSec * dt);
            this.refreshHpBar();
        }

        this.fireCooldown = Math.max(0, this.fireCooldown - dt);

        // Compute movement vector
        let mx = 0;
        let my = 0;
        if (cursors.left.isDown || wasd.A.isDown) mx -= 1;
        if (cursors.right.isDown || wasd.D.isDown) mx += 1;
        if (cursors.up.isDown || wasd.W.isDown) my -= 1;
        if (cursors.down.isDown || wasd.S.isDown) my += 1;

        const speed = runState.getHeroSpeed();
        if (mx !== 0 || my !== 0) {
            this.moveVec.set(mx, my).normalize();
            this.tryMove(this.moveVec.x * speed * dt, this.moveVec.y * speed * dt, walls);
        } else if (this.manualAimActive && this.pointerDragging) {
            const dx = this.manualAimPoint.x - this.x;
            const dy = this.manualAimPoint.y - this.y;
            const dist = Math.hypot(dx, dy);
            if (dist > 14) {
                const step = Math.min(dist, speed * dt);
                this.tryMove((dx / dist) * step, (dy / dist) * step, walls);
            }
        }

        this.container.setPosition(this.x, this.y);
        this.weaponGfx.setRotation(this.aimAngle);
    }

    private tryMove(dx: number, dy: number, walls: WallSegment[]): void {
        const minX = 28;
        const maxX = GAME_WIDTH - 28;
        const minY = MAP.playTopY + 18;
        const maxY = GAME_HEIGHT - 28;

        const nextX = Phaser.Math.Clamp(this.x + dx, minX, maxX);
        const nextY = Phaser.Math.Clamp(this.y + dy, minY, maxY);

        // City Gate has ZERO collision for the hero; intact solid walls gently block hero
        if (!this.collidesWithSolidWall(nextX, this.y, walls)) {
            this.x = nextX;
        }
        if (!this.collidesWithSolidWall(this.x, nextY, walls)) {
            this.y = nextY;
        }
    }

    private collidesWithSolidWall(tx: number, ty: number, walls: WallSegment[]): boolean {
        const r = this.radius - 2;
        for (const w of walls) {
            if (w.isGate || !w.isIntact) continue;
            const left = w.x - w.width / 2 - r;
            const right = w.x + w.width / 2 + r;
            const top = w.top - r + 4;
            const bottom = w.bottom + r - 4;
            if (tx > left && tx < right && ty > top && ty < bottom) {
                return true;
            }
        }
        return false;
    }

    public setAimAngle(angle: number): void {
        this.aimAngle = angle;
        this.weaponGfx.setRotation(angle);
    }

    public playShootRecoil(): void {
        // High fire rates would otherwise stack yoyo tweens and leave the bow stretched
        this.scene.tweens.killTweensOf(this.weaponGfx);
        this.weaponGfx.setScale(1);
        this.scene.tweens.add({
            targets: this.weaponGfx,
            scaleX: 0.86,
            scaleY: 1.12,
            duration: 55,
            yoyo: true,
        });
    }

    public takeDamage(amount: number): void {
        if (this.isDead) return;
        this.hp = Math.max(0, this.hp - amount);
        this.refreshHpBar();
        // Restart (not stack) the squash feedback so rapid hits can't leave the hero stretched
        this.scene.tweens.killTweensOf(this.hitFlash);
        this.scene.tweens.killTweensOf(this.container);
        this.container.setScale(1);
        this.hitFlash.setAlpha(0.75);
        this.scene.tweens.add({ targets: this.hitFlash, alpha: 0, duration: 90 });
        this.scene.tweens.add({
            targets: this.container,
            scaleX: 1.14,
            scaleY: 0.88,
            duration: 70,
            yoyo: true,
        });

        if (this.hp <= 0) {
            this.enterRespawn();
        }
    }

    public healFull(): void {
        this.hp = this.maxHp;
        this.refreshHpBar();
    }

    private enterRespawn(): void {
        this.isDead = true;
        this.respawnTimer = BALANCE.heroRespawnSeconds;
        this.x = MAP.heroSpawnPos.x;
        this.y = MAP.heroSpawnPos.y;
        this.container.setPosition(this.x, this.y);
        this.bodyGfx.setAlpha(0.3);
        this.weaponGfx.setVisible(false);
        this.hpBg.setVisible(false);
        this.hpFill.setVisible(false);
        this.respawnText.setVisible(true);
        this.drawRespawnRing();
    }

    private respawn(): void {
        this.isDead = false;
        this.respawnTimer = 0;
        this.hp = this.maxHp;
        this.bodyGfx.setAlpha(1);
        this.weaponGfx.setVisible(true);
        this.hpBg.setVisible(true);
        this.hpFill.setVisible(true);
        this.respawnGfx.clear();
        this.respawnText.setVisible(false);
        this.refreshHpBar();

        this.container.setScale(0.7);
        this.scene.tweens.add({
            targets: this.container,
            scaleX: 1,
            scaleY: 1,
            duration: 200,
            ease: 'Back.easeOut',
        });
    }

    private drawRespawnRing(): void {
        const progress = 1 - Math.max(0, this.respawnTimer) / BALANCE.heroRespawnSeconds;
        this.respawnGfx.clear();
        this.respawnGfx.lineStyle(4, PALETTE.slateDark, 0.16);
        this.respawnGfx.strokeCircle(0, 0, 24);
        this.respawnGfx.lineStyle(4, PALETTE.heroSage, 1);
        this.respawnGfx.beginPath();
        this.respawnGfx.arc(0, 0, 24, -Math.PI / 2, -Math.PI / 2 + Phaser.Math.TAU * progress, false);
        this.respawnGfx.strokePath();
        this.respawnText.setText(t('world.respawn', { sec: Math.max(0, this.respawnTimer).toFixed(1) }));
    }

    private refreshHpBar(): void {
        const ratio = Math.max(0, this.hp / this.maxHp);
        this.hpFill.setScale(ratio, 1);
        this.hpFill.setFillStyle(ratio > 0.35 ? PALETTE.heroSage : PALETTE.enemyCoral, 1);
    }
}
