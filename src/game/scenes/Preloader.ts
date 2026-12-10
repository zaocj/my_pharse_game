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
        this.load.image('ui-xp', 'assets/ui/icon-xp.png');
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
