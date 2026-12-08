import { Scene } from 'phaser';
import { applyCameraScale } from '../systems/RenderScale';

export class Boot extends Scene {
    constructor() {
        super('Boot');
    }

    create(): void {
        applyCameraScale(this);
        this.scene.start('Preloader');
    }
}
