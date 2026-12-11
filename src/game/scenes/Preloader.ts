import Phaser, { Scene } from 'phaser';
import { applyCameraScale } from '../systems/RenderScale';
import { GAME_HEIGHT, GAME_WIDTH, PALETTE } from '../config/constants';
import { TextureFactory } from '../graphics/TextureFactory';
import { t } from '../i18n/I18nManager';

/** Reserve the final 8% of the progress bar for procedural texture generation in create(). */
const LOAD_PROGRESS_SHARE = 0.92;

/**
 * Single-frame red origami enemy PNGs present in public/assets/sprites/.
 * Bosses use 2x4 animated spritesheets (boss-colossus / boss-mothership / boss-siegeTower).
 */
const DELIVERED_ENEMY_SPRITES: readonly string[] = [
    'infantry',
    'scout',
    'spear',
    'shield',
    'siege',
    'kite',
    'sapper',
    'drummer',
    'infiltrator',
    'bomber',
    'mender',
    'crane',
];

const DELIVERED_BOSS_SHEETS: readonly string[] = ['colossus', 'mothership', 'siegeTower'];

export class Preloader extends Scene {
    private barFill: Phaser.GameObjects.Rectangle | null = null;
    private percentText: Phaser.GameObjects.Text | null = null;
    private onLoadProgress: ((value: number) => void) | null = null;
    private onLoadComplete: (() => void) | null = null;

    constructor() {
        super('Preloader');
    }

    init(): void {
        this.barFill = null;
        this.percentText = null;
        this.onLoadProgress = null;
        this.onLoadComplete = null;
    }

    preload(): void {
        applyCameraScale(this);
        this.cameras.main.setBackgroundColor(PALETTE.bg);
        this.buildLoadingUi();

        this.onLoadProgress = (value: number) => {
            this.setProgress(value * LOAD_PROGRESS_SHARE);
        };
        this.onLoadComplete = () => {
            this.setProgress(LOAD_PROGRESS_SHARE);
        };
        this.load.on('progress', this.onLoadProgress);
        this.load.on('complete', this.onLoadComplete);

        this.events.once('shutdown', () => {
            if (this.onLoadProgress) this.load.off('progress', this.onLoadProgress);
            if (this.onLoadComplete) this.load.off('complete', this.onLoadComplete);
            this.onLoadProgress = null;
            this.onLoadComplete = null;
        });

        // Paper-craft UI & map art: world structures use these when present
        this.load.image('ui-coin', 'assets/ui/icon-coin.png');
        this.load.image('map-desk', 'assets/map/map-desk.jpg');
        this.load.image('citadel', 'assets/map/citadel.png');
        this.load.image('armory', 'assets/map/armory.png');
        this.load.image('wall-segment', 'assets/map/wall-segment.png');
        this.load.image('wall-gate', 'assets/map/wall-gate.png');
        this.load.image('outpost-barricade', 'assets/map/outpost-barricade.png');
        this.load.spritesheet('turret-slot', 'assets/map/turret-slot.png', { frameWidth: 128, frameHeight: 128 });
        // Split origami towers: base + rotating head (4 frames each of 128x128: Lv1, Lv2, Lv3A, Lv3B)
        for (const type of ['frost', 'archer', 'mortar'] as const) {
            this.load.spritesheet(`tower-${type}-base`, `assets/sprites/tower-${type}-base.png`, {
                frameWidth: 128,
                frameHeight: 128,
            });
            this.load.spritesheet(`tower-${type}-head`, `assets/sprites/tower-${type}-head.png`, {
                frameWidth: 128,
                frameHeight: 128,
            });
        }
        // Hero sprite sheets: 6 columns x 5 rows of 128px cells (idle / run / attack / hit / death), feet at (64, 118)
        for (const id of ['ranger', 'vanguard', 'engineer']) {
            this.load.spritesheet(`hero-${id}`, `assets/sprites/hero-${id}.png`, { frameWidth: 128, frameHeight: 128 });
        }
        // Red origami enemy sprites (single-frame chibi cardstock figures facing right)
        for (const id of DELIVERED_ENEMY_SPRITES) {
            this.load.image(`enemy-${id}`, `assets/sprites/enemy-${id}.png`);
        }
        // Animated Boss spritesheets: 2 rows x 4 cols of 256x256 cells (row 0 = walk/fly, row 1 = attack)
        for (const id of DELIVERED_BOSS_SHEETS) {
            this.load.spritesheet(`boss-${id}`, `assets/sprites/boss-${id}.png`, {
                frameWidth: 256,
                frameHeight: 256,
            });
        }
    }

    create(): void {
        TextureFactory.generateAll(this);
        this.setProgress(1);
        this.time.delayedCall(60, () => {
            this.scene.start('MainMenu');
        });
    }

    private buildLoadingUi(): void {
        const cx = GAME_WIDTH / 2;
        const cy = GAME_HEIGHT / 2;

        const g = this.add.graphics();
        // 40px cutting-mat grid matching MainMenu
        g.lineStyle(1, PALETTE.gridLine, 1);
        for (let x = 0; x <= GAME_WIDTH; x += 40) g.lineBetween(x, 0, x, GAME_HEIGHT);
        for (let y = 0; y <= GAME_HEIGHT; y += 40) g.lineBetween(0, y, GAME_WIDTH, y);

        // Morandi paper-cut card with offset shadow
        const cardW = 460;
        const cardH = 186;
        const cardX = cx - cardW / 2;
        const cardY = cy - cardH / 2;
        g.fillStyle(PALETTE.shadowColor, PALETTE.shadowAlpha);
        g.fillRoundedRect(cardX + PALETTE.shadowOffsetX, cardY + PALETTE.shadowOffsetY, cardW, cardH, 18);
        g.fillStyle(PALETTE.paperWhite, 1);
        g.fillRoundedRect(cardX, cardY, cardW, cardH, 18);
        g.lineStyle(1.5, PALETTE.gridLine, 1);
        g.strokeRoundedRect(cardX, cardY, cardW, cardH, 18);

        // Progress bar recessed track
        const barW = 352;
        const barH = 16;
        const barX = cx - barW / 2;
        const barY = cy + 14;
        g.fillStyle(PALETTE.gridLine, 1);
        g.fillRoundedRect(barX, barY - barH / 2, barW, barH, 8);
        g.lineStyle(1.5, PALETTE.slateDark, 0.16);
        g.strokeRoundedRect(barX, barY - barH / 2, barW, barH, 8);

        // Progress bar fill: scale X via setScale(ratio, 1) (Phaser 4 rule: never mutate .width)
        const pad = 3;
        this.barFill = this.add
            .rectangle(barX + pad, barY, barW - pad * 2, barH - pad * 2, PALETTE.heroSage)
            .setOrigin(0, 0.5)
            .setScale(0, 1);

        const fontFamily = 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        this.add
            .text(cx, cy - 46, t('app.title'), {
                fontFamily,
                fontSize: '21px',
                fontStyle: 'bold',
                color: PALETTE.slateDarkHex,
            })
            .setOrigin(0.5);

        this.add
            .text(cx, cy - 16, t('app.loading'), {
                fontFamily,
                fontSize: '14px',
                fontStyle: 'bold',
                color: PALETTE.slateMidHex,
            })
            .setOrigin(0.5);

        this.percentText = this.add
            .text(cx, cy + 44, '0%', {
                fontFamily,
                fontSize: '13px',
                fontStyle: 'bold',
                color: PALETTE.slateMidHex,
            })
            .setOrigin(0.5);
    }

    private setProgress(raw: number): void {
        const ratio = Math.max(0, Math.min(1, raw));
        this.barFill?.setScale(ratio, 1);
        this.percentText?.setText(`${Math.round(ratio * 100)}%`);
    }
}
