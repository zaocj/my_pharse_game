import { Scene } from 'phaser';
import { applyCameraScale } from '../systems/RenderScale';
import { PALETTE } from '../config/constants';

export class GameOver extends Scene {
    constructor() {
        super('GameOver');
    }

    create(): void {
        applyCameraScale(this);
        this.cameras.main.setBackgroundColor(PALETTE.bg);
        this.scene.start('MainMenu');
    }
}
