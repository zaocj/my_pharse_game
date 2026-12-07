import { Scene } from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH, MAP, PALETTE } from '../config/constants';
import { SoundSynth } from '../audio/SoundSynth';
import { DomOverlay } from '../ui/DomOverlay';

export class MainMenu extends Scene {
    constructor() {
        super('MainMenu');
    }

    create(): void {
        this.cameras.main.setBackgroundColor(PALETTE.bg);
        this.drawPaperBackdrop();

        const sound = SoundSynth.getInstance();
        const overlay = DomOverlay.getInstance();
        overlay.showMainMenu(
            () => {
                overlay.clear();
                this.scene.start('Game');
            },
            sound.isMuted(),
            () => sound.toggleMute()
        );

        this.events.once('shutdown', () => {
            // Overlay is replaced or cleared by next scene
        });
    }

    private drawPaperBackdrop(): void {
        const g = this.add.graphics();
        // Safe zone tint
        g.fillStyle(PALETTE.safeZoneBg, 1);
        g.fillRect(0, 0, MAP.safeZoneMaxX, GAME_HEIGHT);

        // 40px subtle paper grid
        g.lineStyle(1, PALETTE.gridLine, 1);
        for (let x = 0; x <= GAME_WIDTH; x += 40) {
            g.lineBetween(x, 0, x, GAME_HEIGHT);
        }
        for (let y = 0; y <= GAME_HEIGHT; y += 40) {
            g.lineBetween(0, y, GAME_WIDTH, y);
        }

        // Architectural road through gate
        g.fillStyle(PALETTE.roadTint, 1);
        g.fillRoundedRect(MAP.citadelPos.x, MAP.gateCenterY - 34, GAME_WIDTH - MAP.citadelPos.x + 20, 68, 18);

        // Decorative wall & bastion preview
        g.fillStyle(PALETTE.shadowColor, PALETTE.shadowAlpha);
        g.fillRoundedRect(MAP.wallInnerX + 3, 66 + 5, 36, 240, 8);
        g.fillRoundedRect(MAP.wallInnerX + 3, 426 + 5, 36, 260, 8);
        g.fillStyle(PALETTE.slateDark, 1);
        g.fillRoundedRect(MAP.wallInnerX, 66, 36, 240, 8);
        g.fillRoundedRect(MAP.wallInnerX, 426, 36, 260, 8);

        g.fillStyle(PALETTE.slateMid, 1);
        g.fillRoundedRect(MAP.wallInnerX, 306, 36, 120, 8);
        g.fillStyle(PALETTE.heroSage, 0.55);
        g.fillRoundedRect(MAP.wallInnerX + 8, 326, 20, 80, 5);
    }
}
