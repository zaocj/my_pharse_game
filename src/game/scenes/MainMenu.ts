import { loadingStop, setGameplayActive } from '../platform/CrazyGames';
import Phaser, { Scene } from 'phaser';
import { applyCameraScale } from '../systems/RenderScale';
import { ALL_FRONTS, GAME_HEIGHT, GAME_WIDTH, MAP, PALETTE } from '../config/constants';
import { HeroId } from '../config/heroes';
import { SoundSynth } from '../audio/SoundSynth';
import { MusicEngine } from '../audio/MusicEngine';
import { ensureHeroAnims, SPRITE_HEROES, SPRITE_ORIGIN } from '../entities/Hero';
import { drawCitadel, drawForge, drawHeroBody } from '../graphics/StructureArt';
import { MetaSaveManager } from '../state/MetaSaveManager';
import { DomOverlay } from '../ui/DomOverlay';

/** Horizontal shift so the entire paper-cut bastion diorama & hero sit cleanly on the right stage. */
const STAGE_SHIFT_X = 280;
/** Showcase scale for the animated hero standing in front of the Citadel on the title stage. */
const STAGE_HERO_SCALE = 0.64;
const STAGE_HERO_POS = { x: MAP.citadelPos.x + STAGE_SHIFT_X, y: 468 };
const STAGE_TOWER_SCALE = 0.52;

export class MainMenu extends Scene {
    private heroContainer: Phaser.GameObjects.Container | null = null;
    private heroSprite: Phaser.GameObjects.Sprite | null = null;
    private heroFallbackGfx: Phaser.GameObjects.Graphics | null = null;
    private heroPopTween: Phaser.Tweens.Tween | null = null;
    private currentHeroId: HeroId = 'ranger';

    constructor() {
        super('MainMenu');
    }

    init(): void {
        this.heroContainer = null;
        this.heroSprite = null;
        this.heroFallbackGfx = null;
        this.heroPopTween = null;
        this.currentHeroId = MetaSaveManager.getInstance().getSelectedHero();
    }

    create(): void {
        applyCameraScale(this);
        // First menu = loading finished (no-op later); the menu is a break, not gameplay
        loadingStop();
        setGameplayActive(false);
        this.cameras.main.setBackgroundColor(PALETTE.bg);
        this.drawPaperStage();
        this.createHeroShowcase(this.currentHeroId);

        const sound = SoundSynth.getInstance();
        MusicEngine.getInstance().setMood('calm');
        const overlay = DomOverlay.getInstance();
        overlay.showMainMenu({
            onPlay: () => {
                overlay.clear();
                this.scene.start('Game');
            },
            isMuted: sound.isMuted(),
            onToggleMute: () => sound.toggleMute(),
            onSelectHero: (heroId) => this.setPreviewHero(heroId, true),
        });

        this.events.once('shutdown', () => {
            this.heroPopTween?.stop();
            this.heroPopTween = null;
            this.heroSprite?.removeAllListeners();
            this.heroSprite = null;
            this.heroFallbackGfx = null;
            this.heroContainer = null;
        });
    }

    /** Renders the live craft-desk diorama on the right side: desk map, walls, towers, Citadel, and Armory. */
    private drawPaperStage(): void {
        if (this.textures.exists('map-desk')) {
            // Mirrored filler under the left menu so the road and checker grid continue seamlessly past x = 0
            this.add
                .image(STAGE_SHIFT_X, 0, 'map-desk')
                .setOrigin(1, 0)
                .setDisplaySize(GAME_WIDTH, GAME_HEIGHT)
                .setFlipX(true)
                .setDepth(0);
            this.add
                .image(STAGE_SHIFT_X, 0, 'map-desk')
                .setOrigin(0)
                .setDisplaySize(GAME_WIDTH, GAME_HEIGHT)
                .setDepth(0);
        } else {
            const bg = this.add.graphics().setDepth(0);
            bg.fillStyle(PALETTE.safeZoneBg, 1);
            bg.fillRect(MAP.safeZoneMinX + STAGE_SHIFT_X, 0, MAP.safeZoneMaxX - MAP.safeZoneMinX, GAME_HEIGHT);

            bg.lineStyle(1, PALETTE.gridLine, 1);
            for (let x = 0; x <= GAME_WIDTH; x += 40) bg.lineBetween(x, 0, x, GAME_HEIGHT);
            for (let y = 0; y <= GAME_HEIGHT; y += 40) bg.lineBetween(0, y, GAME_WIDTH, y);

            bg.fillStyle(PALETTE.roadTint, 1);
            bg.fillRect(0, MAP.gateCenterY - 34, GAME_WIDTH, 68);
        }

        // Paper-cut defensive walls & gates (uses origami sprites when loaded)
        const hasWallSprites = this.textures.exists('wall-segment') && this.textures.exists('wall-gate');
        const wallWidth = MAP.wallHalfWidth * 2;
        if (hasWallSprites) {
            for (const front of ALL_FRONTS) {
                const wx = front.wallLineX + STAGE_SHIFT_X;
                for (const seg of MAP.wallSegmentsTemplate) {
                    const key = seg.isGate ? 'wall-gate' : 'wall-segment';
                    this.add
                        .image(wx, seg.y, key)
                        .setOrigin(0.5)
                        .setDisplaySize(wallWidth + (seg.isGate ? 6 : 8), seg.height + 4)
                        .setFlipX(front.side === 'left')
                        .setDepth(seg.isGate ? 6 : 7);
                }
                if (this.textures.exists('turret-slot')) {
                    // Show empty/locked origami turret pads on the outer wall slots
                    for (const idx of [0, 3]) {
                        const slot = front.turretSlots[idx];
                        this.add
                            .sprite(slot.x + STAGE_SHIFT_X, slot.y + 2, 'turret-slot', idx === 0 ? 0 : 1)
                            .setOrigin(0.5)
                            .setScale(0.46)
                            .setDepth(10);
                    }
                }
            }
        } else {
            const g = this.add.graphics().setDepth(5);
            for (const front of ALL_FRONTS) {
                const leftX = front.wallLineX + STAGE_SHIFT_X - MAP.wallHalfWidth;
                g.fillStyle(PALETTE.shadowColor, PALETTE.shadowAlpha);
                g.fillRoundedRect(leftX + PALETTE.shadowOffsetX, 66 + PALETTE.shadowOffsetY, wallWidth, 240, 8);
                g.fillRoundedRect(leftX + PALETTE.shadowOffsetX, 426 + PALETTE.shadowOffsetY, wallWidth, 260, 8);

                g.fillStyle(PALETTE.slateDark, 1);
                g.fillRoundedRect(leftX, 66, wallWidth, 240, 8);
                g.fillRoundedRect(leftX, 426, wallWidth, 260, 8);

                g.fillStyle(PALETTE.slateMid, 1);
                g.fillRoundedRect(leftX, MAP.gateTopY, wallWidth, MAP.gateBottomY - MAP.gateTopY, 8);
                g.fillStyle(PALETTE.heroSage, 0.55);
                g.fillRoundedRect(leftX + 8, MAP.gateTopY + 20, wallWidth - 16, 80, 5);
            }
        }

        // Showcase split origami towers perched on the four gate slots
        const showcaseTowers: Array<{ x: number; y: number; type: 'archer' | 'frost' | 'mortar'; frame: number; angle: number }> = [
            { x: ALL_FRONTS[0].turretSlots[1].x + STAGE_SHIFT_X, y: ALL_FRONTS[0].turretSlots[1].y, type: 'archer', frame: 1, angle: Math.PI },
            { x: ALL_FRONTS[0].turretSlots[2].x + STAGE_SHIFT_X, y: ALL_FRONTS[0].turretSlots[2].y, type: 'frost', frame: 0, angle: 0 },
            { x: ALL_FRONTS[1].turretSlots[1].x + STAGE_SHIFT_X, y: ALL_FRONTS[1].turretSlots[1].y, type: 'mortar', frame: 1, angle: 0 },
            { x: ALL_FRONTS[1].turretSlots[2].x + STAGE_SHIFT_X, y: ALL_FRONTS[1].turretSlots[2].y, type: 'archer', frame: 2, angle: 0 },
        ];
        for (const tDef of showcaseTowers) {
            const baseKey = `tower-${tDef.type}-base`;
            const headKey = `tower-${tDef.type}-head`;
            if (this.textures.exists(baseKey) && this.textures.exists(headKey)) {
                this.add
                    .sprite(tDef.x, tDef.y + 5, baseKey, tDef.frame)
                    .setOrigin(0.5, 0.56)
                    .setScale(0.58)
                    .setDepth(12);
                const head = this.add
                    .sprite(tDef.x, tDef.y - 7, headKey, tDef.frame)
                    .setOrigin(0.5, 0.5)
                    .setScale(0.48)
                    .setRotation(tDef.angle)
                    .setDepth(13);
                if (tDef.type === 'frost') {
                    this.tweens.add({
                        targets: head,
                        rotation: Phaser.Math.TAU,
                        duration: 9500,
                        repeat: -1,
                        ease: 'Linear',
                    });
                }
            } else if (this.textures.exists(`tower-${tDef.type}`)) {
                this.add
                    .sprite(tDef.x, tDef.y + 16, `tower-${tDef.type}`, tDef.frame)
                    .setOrigin(0.5, 178 / 192)
                    .setScale(STAGE_TOWER_SCALE)
                    .setDepth(12);
            }
        }

        // Central Citadel (shifted right)
        const cx = MAP.citadelPos.x + STAGE_SHIFT_X;
        const cy = MAP.citadelPos.y;
        if (this.textures.exists('citadel')) {
            const cShadow = this.add.graphics().setDepth(13);
            cShadow.fillStyle(PALETTE.shadowColor, 0.16);
            cShadow.fillEllipse(cx + 4, cy + 36, 140, 48);
            this.add.image(cx, cy - 4, 'citadel').setOrigin(0.5, 0.52).setScale(0.43).setDepth(14);
        } else {
            const cg = this.add.graphics({ x: cx, y: cy }).setDepth(14);
            drawCitadel(cg, 0.9);
        }

        // Armory / Forge below the hero stand
        const fx = MAP.forgePos.x + STAGE_SHIFT_X;
        const fy = MAP.forgePos.y + 18;
        if (this.textures.exists('armory')) {
            const aShadow = this.add.graphics().setDepth(13);
            aShadow.fillStyle(PALETTE.shadowColor, 0.16);
            aShadow.fillEllipse(fx + 3, fy + 28, 92, 32);
            this.add.image(fx, fy - 4, 'armory').setOrigin(0.5, 0.58).setScale(0.47).setDepth(14);
        } else {
            const fg = this.add.graphics({ x: fx, y: fy }).setDepth(14);
            drawForge(fg);
        }
    }

    /** Animated hero standing on the road in front of the Citadel; clicking pokes an attack flourish. */
    private createHeroShowcase(heroId: HeroId): void {
        const c = this.add.container(STAGE_HERO_POS.x, STAGE_HERO_POS.y).setDepth(22);

        // Soft paper pedestal ring + ground shadow
        const ring = this.add.graphics();
        ring.fillStyle(PALETTE.shadowColor, 0.16);
        ring.fillEllipse(2, 3, 52, 18);
        ring.lineStyle(2, PALETTE.heroSage, 0.45);
        ring.strokeEllipse(0, 2, 62, 22);

        const fallbackGfx = this.add.graphics();
        c.add([ring, fallbackGfx]);

        this.heroContainer = c;
        this.heroFallbackGfx = fallbackGfx;
        this.setPreviewHero(heroId, false);
    }

    private setPreviewHero(heroId: HeroId, flourish: boolean): void {
        if (!this.heroContainer || !this.heroFallbackGfx) return;
        this.currentHeroId = heroId;

        const sheet = SPRITE_HEROES[heroId];
        if (sheet && this.textures.exists(sheet)) {
            ensureHeroAnims(this, sheet);
            this.heroFallbackGfx.setVisible(false);

            if (!this.heroSprite) {
                const sprite = this.add
                    .sprite(0, 2, sheet, 0)
                    .setOrigin(SPRITE_ORIGIN.x, SPRITE_ORIGIN.y)
                    .setScale(STAGE_HERO_SCALE)
                    .setInteractive({ useHandCursor: true });
                sprite.on('pointerdown', () => this.playHeroFlourish());
                this.heroContainer.add(sprite);
                this.heroSprite = sprite;
            } else {
                this.heroSprite.setTexture(sheet, 0);
            }

            if (flourish) {
                this.playHeroFlourish();
            } else {
                this.heroSprite.play(`${sheet}-idle`);
            }
        } else {
            this.heroSprite?.setVisible(false);
            this.heroFallbackGfx.clear().setVisible(true);
            drawHeroBody(this.heroFallbackGfx, heroId);
            this.heroFallbackGfx.setPosition(0, -18).setScale(1.35);
        }
    }

    private playHeroFlourish(): void {
        const sprite = this.heroSprite;
        const sheet = SPRITE_HEROES[this.currentHeroId];
        if (!sprite || !sheet) return;

        SoundSynth.getInstance().play(
            this.currentHeroId === 'vanguard' ? 'slash' : this.currentHeroId === 'engineer' ? 'build' : 'shoot'
        );

        sprite.off(Phaser.Animations.Events.ANIMATION_COMPLETE);
        sprite.play(`${sheet}-attack`, true);
        sprite.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => {
            if (sprite.scene) sprite.play(`${sheet}-idle`, true);
        });

        this.heroPopTween?.stop();
        sprite.setScale(STAGE_HERO_SCALE * 1.12, STAGE_HERO_SCALE * 0.9);
        this.heroPopTween = this.tweens.add({
            targets: sprite,
            scaleX: STAGE_HERO_SCALE,
            scaleY: STAGE_HERO_SCALE,
            duration: 210,
            ease: 'Back.easeOut',
        });
    }
}
