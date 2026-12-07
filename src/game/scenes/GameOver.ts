import { Scene } from 'phaser';
import { PALETTE } from '../config/constants';

export class GameOver extends Scene {
    constructor() {
        super('GameOver');
    }

    create(): void {
        this.cameras.main.setBackgroundColor(PALETTE.bg);
        this.scene.start('MainMenu');
    }
}
