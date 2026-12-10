import { Scene } from 'phaser';
import { applyCameraScale } from '../systems/RenderScale';
import { GAME_HEIGHT, GAME_WIDTH, PALETTE } from '../config/constants';
import { TextureFactory } from '../graphics/TextureFactory';
import { t } from '../i18n/I18nManager';

export class Preloader extends Scene {
    constructor() {
        super('Preloader');
    }

    preload(): void {
        // Paper-craft UI art (ui-paper-assets): world pickups use these when present
        this.load.image('ui-coin', 'assets/ui/icon-coin.png');
        this.load.image('map-desk', 'assets/map/map-desk.jpg');
        this.load.image('citadel', 'assets/map/citadel.png');
        this.load.image('armory', 'assets/map/armory.png');
        // painted towers (4 frames: Lv1, Lv2, Lv3 A, Lv3 B); missing types fall back to code art
        for (const type of ['frost', 'archer', 'mortar'] as const) {
            this.load.spritesheet(`tower-${type}`, `assets/sprites/tower-${type}.png`, { frameWidth: 128, frameHeight: 192 });
        }
        // Hero sprite sheets: 6 columns x 5 rows of 128px cells (idle / run / attack / hit / death), feet at (64, 118)
        for (const id of ['ranger', 'vanguard', 'engineer']) {
            this.load.spritesheet(`hero-${id}`, `assets/sprites/hero-${id}.png`, { frameWidth: 128, frameHeight: 128 });
        }
    }

    create(): void {
        applyCameraScale(this);
        this.cameras.main.setBackgroundColor(PALETTE.bg);
        this.add
            .text(GAME_WIDTH / 2, GAME_HEIGHT / 2, t('app.loading'), {
                fontFamily: 'system-ui, -apple-system, sans-serif',
                fontSize: '18px',
                fontStyle: 'bold',
                color: PALETTE.slateMidHex,
            })
            .setOrigin(0.5);

        TextureFactory.generateAll(this);
        this.scene.start('MainMenu');
    }
}
