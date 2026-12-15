import Phaser from 'phaser';
import { drawHeroBody, drawHeroWeapon, HERO_DESIGN_RADIUS } from '../graphics/StructureArt';
import { BALANCE, GAME_HEIGHT, GAME_WIDTH, MAP, PALETTE } from '../config/constants';
import { WeaponForm } from '../config/gameData';
import { HERO_DEFS, HeroId } from '../config/heroes';
import { t } from '../i18n/I18nManager';
import { RunState } from '../state/RunState';
import { isInSafeZone } from '../systems/FrontGeometry';
import { WallSegment } from './DefenseStructures';

/**
 * Heroes drawn from a sprite sheet (texture key), see the art spec: 128px cells, 6 columns,
 * rows idle 4 / run 6 / attack 5 / hit 3 / death 5 (jack's sheets, sliced by /mnt/project-files/ui-paper).
 */
export const SPRITE_HEROES: Partial<Record<HeroId, string>> = {
    ranger: 'hero-ranger',
    vanguard: 'hero-vanguard',
    engineer: 'hero-engineer',
};
/** Attack frames actually played (the shot / hit lands at once, so the wind-up is trimmed): first..last of row 3 (12-16) */
const SPRITE_ATTACK: Record<string, [number, number]> = {
    'hero-ranger': [14, 16], // full draw, release, recover
    'hero-vanguard': [13, 16], // raise, swing, strike, recover
    'hero-engineer': [13, 16], // wind back, throw, empty hand, recover
};
const SPRITE_CELL = 128;
export const SPRITE_ORIGIN = { x: 64 / SPRITE_CELL, y: 118 / SPRITE_CELL };
/** ~106px tall character in the sheet -> ~46 game px on screen */
const SPRITE_SCALE = 0.44;
/** Feet sit a bit below the hero's collision centre */
const SPRITE_FOOT_Y = 17;

export function ensureHeroAnims(scene: Phaser.Scene, key: string): void {
    if (scene.anims.exists(`${key}-idle`)) return;
    const frames = (start: number, end: number) => scene.anims.generateFrameNumbers(key, { start, end });
    scene.anims.create({ key: `${key}-idle`, frames: frames(0, 3), frameRate: 6, repeat: -1 });
    scene.anims.create({ key: `${key}-run`, frames: frames(6, 11), frameRate: 12, repeat: -1 });
    const [a0, a1] = SPRITE_ATTACK[key] ?? [12, 16];
    scene.anims.create({ key: `${key}-attack`, frames: frames(a0, a1), frameRate: 12, repeat: 0 });
    scene.anims.create({ key: `${key}-hit`, frames: frames(18, 20), frameRate: 16, repeat: 0 });
    scene.anims.create({ key: `${key}-death`, frames: frames(24, 28), frameRate: 9, repeat: 0 });
}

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
    public readonly heroId: HeroId;
    /** Armor: incoming damage is multiplied by this (kept in sync with RunState each frame) */
    public damageTakenMult = 1;
    /** Undying Oath: survive one killing blow (re-armed each wave) */
    public cheatDeathReady = false;
    public invulnTimer = 0;
    /** Red hurt tint countdown (s): solid red for the first beat, then fades back to normal */
    private hurtTint = 0;
    /** Called with the damage actually taken (after armor), for thorns-style reactions */
    public onHurt: ((amount: number) => void) | null = null;
    /** Last Stand: damage can't take the hero below 1 HP while set (managed by HeroSkillSystem) */
    public deathless = false;
    /** Extra rotation on top of aimAngle while a melee swing plays */
    private swingOffset = 0;
    private swingTween: Phaser.Tweens.Tween | null = null;

    public container: Phaser.GameObjects.Container;
    private scene: Phaser.Scene;
    private loneAuraRing: Phaser.GameObjects.Arc;
    private bodyGfx: Phaser.GameObjects.Graphics;
    /** Sprite-sheet body (ranger art from jack's sheet); replaces bodyGfx + weaponGfx when loaded */
    private bodySprite: Phaser.GameObjects.Sprite | null = null;
    private spriteKey = '';
    private moving = false;
    private weaponGfx: Phaser.GameObjects.Graphics;
    private hitFlash: Phaser.GameObjects.Arc;
    private hpBg: Phaser.GameObjects.Rectangle;
    private hpFill: Phaser.GameObjects.Rectangle;
    private respawnGfx: Phaser.GameObjects.Graphics;
    private respawnText: Phaser.GameObjects.Text;
    private lastWeaponForm: WeaponForm;
    private faceDir = 1;
    /** Horizontal walking direction this frame (-1/1), 0 when not walking sideways: walking wins over aim for facing */
    private moveFace = 0;
    /** Last horizontal walking direction; the hero keeps it when standing still with nothing to shoot */
    private lastMoveFace = 1;
    /** >0 while a fresh aim (target or manual aim) should turn the hero; decays when nothing is targeted */
    private aimFaceTimer = 0;

    // Input state
    private moveVec = new Phaser.Math.Vector2();
    private pointerDownPos = new Phaser.Math.Vector2();
    private touchStick = new Phaser.Math.Vector2();
    private pointerDragging = false;
    public manualAimActive = false;
    public manualAimPoint = new Phaser.Math.Vector2();

    constructor(scene: Phaser.Scene, x: number, y: number, heroId: HeroId = 'ranger') {
        this.scene = scene;
        this.x = x;
        this.y = y;
        this.heroId = heroId;
        this.lastWeaponForm = HERO_DEFS[heroId].weapons[0];
        this.maxHp = HERO_DEFS[heroId].baseMaxHp;
        this.hp = this.maxHp;

        this.container = scene.add.container(x, y).setDepth(35);
        this.loneAuraRing = scene.add
            .circle(0, 0, this.radius + 7, PALETTE.goldMustard, 0.14)
            .setStrokeStyle(2.2, PALETTE.goldMustardDark, 0.85)
            .setVisible(false);
        this.bodyGfx = scene.add.graphics();
        this.weaponGfx = scene.add.graphics();
        this.hitFlash = scene.add.circle(0, 0, this.radius + 1, PALETTE.enemyCoral, 0);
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

        const sheet = SPRITE_HEROES[heroId];
        if (sheet && scene.textures.exists(sheet)) {
            this.spriteKey = sheet;
            ensureHeroAnims(scene, sheet);
            this.bodySprite = scene.add
                .sprite(0, SPRITE_FOOT_Y, sheet, 0)
                .setOrigin(SPRITE_ORIGIN.x, SPRITE_ORIGIN.y)
                .setScale(SPRITE_SCALE);
            this.bodySprite.play(`${sheet}-idle`);
            this.bodyGfx.setVisible(false);
            this.weaponGfx.setVisible(false);
        }

        this.container.add([
            this.loneAuraRing,
            this.bodyGfx,
            this.weaponGfx,
            ...(this.bodySprite ? [this.bodySprite] : []),
            this.hitFlash,
            this.hpBg,
            this.hpFill,
            this.respawnGfx,
            this.respawnText,
        ]);

        this.drawBody();
        this.drawWeapon(this.lastWeaponForm);
        this.refreshHpBar();
    }

    private drawBody(): void {
        drawHeroBody(this.bodyGfx, this.heroId);
        this.applyFacing(true);
    }

    /** Mirror the body (eyes + cape) to face the aim direction; only touches scale when the side flips. */
    private applyFacing(force = false): void {
        let face: number;
        if (this.moveFace !== 0) face = this.moveFace;
        else if (this.aimFaceTimer > 0) face = Math.cos(this.aimAngle) >= 0 ? 1 : -1;
        else face = this.lastMoveFace;
        if (!force && face === this.faceDir) return;
        this.faceDir = face;
        const k = this.radius / HERO_DESIGN_RADIUS;
        this.bodyGfx.setScale(face * k, k);
        this.bodySprite?.setFlipX(face < 0);
    }

    /** Idle / run loop for the sprite body; an attack in progress finishes first. */
    private updateSpriteAnim(): void {
        const s = this.bodySprite;
        if (!s) return;
        const cur = s.anims.currentAnim?.key;
        const busy = s.anims.isPlaying && (cur === `${this.spriteKey}-attack` || cur === `${this.spriteKey}-hit`);
        if (busy) return;
        s.play(`${this.spriteKey}-${this.moving ? 'run' : 'idle'}`, true);
    }

    private drawWeapon(form: WeaponForm): void {
        this.lastWeaponForm = form;
        drawHeroWeapon(this.weaponGfx, form);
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

    /** Touch joystick direction (unit vector, or 0,0 when released); keyboard input wins when both are used */
    public setTouchStick(x: number, y: number): void {
        this.touchStick.set(x, y);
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
        this.damageTakenMult = runState.getHeroDamageTakenMult();
        if (this.invulnTimer > 0) {
            this.invulnTimer = Math.max(0, this.invulnTimer - dt);
            // stay solid while the red hurt tint shows, then pulse translucent (slow, ~1.4 Hz: no strobing)
            this.bodyGfx.setAlpha(this.invulnTimer > 0 && this.hurtTint <= 0 ? 0.6 + 0.25 * Math.cos(this.invulnTimer * 9) : 1);
            this.bodySprite?.setAlpha(this.bodyGfx.alpha);
        }
        if (this.hurtTint > 0) {
            this.hurtTint = Math.max(0, this.hurtTint - dt);
            this.applyHurtTint();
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
        // A wall rebuilt on top of the hero would trap them: step out to the nearest free side
        this.unstickFromWalls(walls);

        // Compute movement vector
        let mx = 0;
        let my = 0;
        if (cursors.left.isDown || wasd.A.isDown) mx -= 1;
        if (cursors.right.isDown || wasd.D.isDown) mx += 1;
        if (cursors.up.isDown || wasd.W.isDown) my -= 1;
        if (cursors.down.isDown || wasd.S.isDown) my += 1;
        if (mx === 0 && my === 0 && (this.touchStick.x !== 0 || this.touchStick.y !== 0)) {
            mx = this.touchStick.x;
            my = this.touchStick.y;
        }

        const speed = runState.getHeroSpeed();
        // Joystick input is analog: face by its sign, and ignore near-vertical pushes so the body doesn't flicker
        this.moveFace = Math.abs(mx) > 0.2 ? Math.sign(mx) : 0;
        this.aimFaceTimer = Math.max(0, this.aimFaceTimer - dt);
        const prevX = this.x;
        const prevY = this.y;
        if (mx !== 0 || my !== 0) {
            this.moveVec.set(mx, my).normalize();
            this.tryMove(this.moveVec.x * speed * dt, this.moveVec.y * speed * dt, walls);
        } else if (this.manualAimActive && this.pointerDragging) {
            const dx = this.manualAimPoint.x - this.x;
            const dy = this.manualAimPoint.y - this.y;
            const dist = Math.hypot(dx, dy);
            if (dist > 14) {
                if (Math.abs(dx) > 6) this.moveFace = dx > 0 ? 1 : -1;
                const step = Math.min(dist, speed * dt);
                this.tryMove((dx / dist) * step, (dy / dist) * step, walls);
            }
        }

        if (this.moveFace !== 0) this.lastMoveFace = this.moveFace;
        this.container.setPosition(this.x, this.y);
        this.weaponGfx.setRotation(this.aimAngle + this.swingOffset);
        this.applyFacing();
        this.moving = Math.abs(this.x - prevX) + Math.abs(this.y - prevY) > 0.01;
        this.updateSpriteAnim();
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

    private unstickFromWalls(walls: WallSegment[]): void {
        if (!this.collidesWithSolidWall(this.x, this.y, walls)) return;
        const r = this.radius - 2;
        for (const w of walls) {
            if (w.isGate || !w.isIntact) continue;
            const left = w.x - w.width / 2 - r;
            const right = w.x + w.width / 2 + r;
            const top = w.top - r + 4;
            const bottom = w.bottom + r - 4;
            if (this.x > left && this.x < right && this.y > top && this.y < bottom) {
                // Candidate exits, nearest first; take the first one that isn't inside another wall
                const exits: Array<[number, number]> = [
                    [left - 1, this.y],
                    [right + 1, this.y],
                    [this.x, top - 1],
                    [this.x, bottom + 1],
                ];
                // Prefer the inner (Citadel) side: a step outward costs as much as 24 px of extra distance
                const cost = ([ex, ey]: [number, number]) =>
                    Math.hypot(ex - this.x, ey - this.y) + (Math.abs(ex - GAME_WIDTH / 2) > Math.abs(this.x - GAME_WIDTH / 2) ? 24 : 0);
                exits.sort((a, b) => cost(a) - cost(b));
                for (const [ex, ey] of exits) {
                    if (ey < MAP.playTopY + 18 || ey > GAME_HEIGHT - 28) continue;
                    if (!this.collidesWithSolidWall(ex, ey, walls)) {
                        this.x = ex;
                        this.y = ey;
                        this.container.setPosition(this.x, this.y);
                        return;
                    }
                }
            }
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
        // combat re-aims every frame while something is in range; once it stops, the hero turns back to its walk direction
        this.aimFaceTimer = 0.35;
        this.weaponGfx.setRotation(angle + this.swingOffset);
        this.applyFacing();
    }

    /** Melee swing: the weapon sweeps across `arc` radians, alternating direction each swing */
    private swingSide = 1;
    public playSwing(arc: number, durationMs: number): void {
        if (this.bodySprite) {
            const ms = Phaser.Math.Clamp(durationMs * 1.6, 140, 320);
            this.bodySprite.play({ key: `${this.spriteKey}-attack`, frameRate: 4000 / ms });
        }
        this.swingTween?.stop();
        const half = Math.min(arc, Math.PI * 1.6) / 2;
        this.swingSide = -this.swingSide;
        const from = -half * this.swingSide;
        this.swingOffset = from;
        const state = { v: from };
        this.swingTween = this.scene.tweens.add({
            targets: state,
            v: -from,
            duration: durationMs,
            ease: 'Cubic.easeOut',
            onUpdate: () => {
                this.swingOffset = state.v;
                this.weaponGfx.setRotation(this.aimAngle + this.swingOffset);
            },
            onComplete: () => {
                // settle back to pointing at the target
                this.scene.tweens.add({
                    targets: state,
                    v: 0,
                    duration: 120,
                    onUpdate: () => {
                        this.swingOffset = state.v;
                        this.weaponGfx.setRotation(this.aimAngle + this.swingOffset);
                    },
                });
            },
        });
    }

    public heal(amount: number): void {
        if (this.isDead || amount <= 0 || this.hp >= this.maxHp) return;
        this.hp = Math.min(this.maxHp, this.hp + amount);
        this.refreshHpBar();
    }

    public playShootRecoil(intervalSec = 0.5): void {
        if (this.bodySprite) {
            // full draw -> release -> recover, squeezed into the shot interval so rapid fire keeps up
            const ms = Phaser.Math.Clamp(intervalSec * 850, 120, 320);
            const n = this.bodySprite.anims.animationManager.get(`${this.spriteKey}-attack`)?.frames.length ?? 3;
            this.bodySprite.play({ key: `${this.spriteKey}-attack`, frameRate: (n * 1000) / ms });
            // Crisp directional kickback nudge (non-stacking) so every arrow/nail feels tactile
            this.scene.tweens.killTweensOf(this.bodySprite);
            const kickX = -Math.cos(this.aimAngle) * 3;
            const kickY = -Math.sin(this.aimAngle) * 2;
            this.bodySprite.setPosition(kickX, SPRITE_FOOT_Y + kickY);
            this.scene.tweens.add({
                targets: this.bodySprite,
                x: 0,
                y: SPRITE_FOOT_Y,
                duration: 75,
                ease: 'Cubic.easeOut',
            });
            return;
        }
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

    private static readonly HURT_TINT_TIME = 0.3;
    private static readonly HURT_FILL_TIME = 0.1;

    /** Sprite heroes: solid red silhouette for one beat, then a red multiply tint easing back to white. */
    private applyHurtTint(): void {
        const s = this.bodySprite;
        if (!s) return;
        const fade = Hero.HURT_TINT_TIME - Hero.HURT_FILL_TIME;
        if (this.hurtTint <= 0) {
            s.clearTint();
            s.setTintMode(Phaser.TintModes.MULTIPLY);
        } else if (this.hurtTint > fade) {
            s.setTintMode(Phaser.TintModes.FILL);
            s.setTint(0xe5483f);
        } else {
            const k = this.hurtTint / fade;
            const gb = Math.round(255 - 150 * k);
            s.setTintMode(Phaser.TintModes.MULTIPLY);
            s.setTint((0xff << 16) | (gb << 8) | gb);
        }
    }

    /** Hit feedback + short i-frames (one per hit, so the red flash can't strobe). */
    private startHurt(): void {
        this.hurtTint = Hero.HURT_TINT_TIME;
        this.applyHurtTint();
        this.invulnTimer = Math.max(this.invulnTimer, BALANCE.heroHitInvuln);
    }

    /** Returns the damage actually taken after armor (0 while invulnerable or dead). */
    public takeDamage(rawAmount: number): number {
        if (this.isDead || this.invulnTimer > 0) return 0;
        const amount = Math.max(1, Math.round(rawAmount * this.damageTakenMult));
        if (this.hp - amount <= 0 && this.deathless) {
            // Last Stand: hits still land, but the hero holds at 1 HP (Undying Oath stays unspent)
            this.hp = 1;
            this.refreshHpBar();
            this.startHurt();
            this.onHurt?.(amount);
            return amount;
        }
        if (this.hp - amount <= 0 && this.cheatDeathReady) {
            // Undying Oath: survive at 40% and shrug off hits for a moment
            this.cheatDeathReady = false;
            this.hp = Math.max(1, Math.round(this.maxHp * 0.4));
            this.invulnTimer = 1.5;
            this.refreshHpBar();
            this.onHurt?.(amount);
            return amount;
        }
        this.hp = Math.max(0, this.hp - amount);
        this.refreshHpBar();
        // Restart (not stack) the squash feedback so rapid hits can't leave the hero stretched
        this.scene.tweens.killTweensOf(this.hitFlash);
        this.scene.tweens.killTweensOf(this.container);
        this.container.setScale(1);
        // code-drawn heroes get a coral disc flash; sprite heroes are tinted red instead
        if (!this.bodySprite) {
            this.hitFlash.setAlpha(0.6);
            this.scene.tweens.add({ targets: this.hitFlash, alpha: 0, duration: 120 });
        }
        this.scene.tweens.add({
            targets: this.container,
            scaleX: 1.14,
            scaleY: 0.88,
            duration: 70,
            yoyo: true,
        });

        if (this.hp > 0) this.startHurt();
        this.onHurt?.(amount);
        if (this.hp <= 0) {
            this.playDeathCorpse();
            this.enterRespawn();
        } else if (this.bodySprite && this.bodySprite.anims.currentAnim?.key !== `${this.spriteKey}-attack`) {
            this.bodySprite.play(`${this.spriteKey}-hit`);
        }
        return amount;
    }

    public healFull(): void {
        this.hp = this.maxHp;
        this.refreshHpBar();
    }

    /** Immediately revives/heals the hero with brief invulnerability (used on Citadel Second-Wind revive). */
    public reviveNow(): void {
        if (this.isDead) {
            this.respawn();
        } else {
            this.healFull();
        }
        this.invulnTimer = Math.max(this.invulnTimer, 2.0);
    }

    /** Sprite heroes leave a falling paper body where they died (the hero itself jumps to the spawn point). */
    private playDeathCorpse(): void {
        const s = this.bodySprite;
        if (!s) return;
        const corpse = this.scene.add
            .sprite(this.x, this.y + SPRITE_FOOT_Y, this.spriteKey, 24)
            .setOrigin(SPRITE_ORIGIN.x, SPRITE_ORIGIN.y)
            .setScale(SPRITE_SCALE)
            .setFlipX(s.flipX)
            .setDepth(this.container.depth - 1);
        corpse.play(`${this.spriteKey}-death`);
        this.scene.tweens.add({ targets: corpse, alpha: 0, delay: 1400, duration: 700, onComplete: () => corpse.destroy() });
    }

    private enterRespawn(): void {
        this.isDead = true;
        this.respawnTimer = BALANCE.heroRespawnSeconds;
        this.x = MAP.heroSpawnPos.x;
        this.y = MAP.heroSpawnPos.y;
        this.container.setPosition(this.x, this.y);
        this.bodyGfx.setAlpha(0.3);
        this.weaponGfx.setVisible(false);
        this.bodySprite?.setAlpha(0.3).play(`${this.spriteKey}-idle`);
        this.hpBg.setVisible(false);
        this.hpFill.setVisible(false);
        this.respawnText.setVisible(true);
        this.drawRespawnRing();
    }

    private respawn(): void {
        this.isDead = false;
        this.invulnTimer = 0;
        this.hurtTint = 0;
        this.applyHurtTint();
        this.respawnTimer = 0;
        this.hp = this.maxHp;
        this.bodyGfx.setAlpha(1);
        this.weaponGfx.setVisible(!this.bodySprite);
        this.bodySprite?.setAlpha(1);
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
