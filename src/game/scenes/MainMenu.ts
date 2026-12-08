import { Scene } from 'phaser';
import { applyCameraScale } from '../systems/RenderScale';
import { ALL_FRONTS, GAME_HEIGHT, GAME_WIDTH, MAP, PALETTE } from '../config/constants';
import { SoundSynth } from '../audio/SoundSynth';
import { MusicEngine } from '../audio/MusicEngine';
import { DomOverlay } from '../ui/DomOverlay';

export class MainMenu extends Scene {
    constructor() {
        super('MainMenu');
    }

    create(): void {
        applyCameraScale(this);
        this.cameras.main.setBackgroundColor(PALETTE.bg);
        this.drawPaperBackdrop();

        const sound = SoundSynth.getInstance();
        MusicEngine.getInstance().setMood('calm');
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

        // Central safe zone tint (X: 460..820)
        g.fillStyle(PALETTE.safeZoneBg, 1);
        g.fillRect(MAP.safeZoneMinX, 0, MAP.safeZoneMaxX - MAP.safeZoneMinX, GAME_HEIGHT);

        // 40px subtle paper grid
        g.lineStyle(1, PALETTE.gridLine, 1);
        for (let x = 0; x <= GAME_WIDTH; x += 40) {
            g.lineBetween(x, 0, x, GAME_HEIGHT);
        }
        for (let y = 0; y <= GAME_HEIGHT; y += 40) {
            g.lineBetween(0, y, GAME_WIDTH, y);
        }

        // Full-width horizontal road through both City Gates
        g.fillStyle(PALETTE.roadTint, 1);
        g.fillRect(0, MAP.gateCenterY - 34, GAME_WIDTH, 68);

        // Both defensive walls & gates preview
        for (const front of ALL_FRONTS) {
            const leftX = front.wallLineX - MAP.wallHalfWidth;
            const w = MAP.wallHalfWidth * 2;
            g.fillStyle(PALETTE.shadowColor, PALETTE.shadowAlpha);
            g.fillRoundedRect(leftX + PALETTE.shadowOffsetX, 66 + PALETTE.shadowOffsetY, w, 240, 8);
            g.fillRoundedRect(leftX + PALETTE.shadowOffsetX, 426 + PALETTE.shadowOffsetY, w, 260, 8);

            g.fillStyle(PALETTE.slateDark, 1);
            g.fillRoundedRect(leftX, 66, w, 240, 8);
            g.fillRoundedRect(leftX, 426, w, 260, 8);

            g.fillStyle(PALETTE.slateMid, 1);
            g.fillRoundedRect(leftX, MAP.gateTopY, w, MAP.gateBottomY - MAP.gateTopY, 8);
            g.fillStyle(PALETTE.heroSage, 0.55);
            g.fillRoundedRect(leftX + 8, MAP.gateTopY + 20, w - 16, 80, 5);
        }

        // Centered Citadel silhouette preview
        const cx = MAP.citadelPos.x;
        const cy = MAP.citadelPos.y;
        g.fillStyle(PALETTE.shadowColor, PALETTE.shadowAlpha);
        g.fillRoundedRect(cx - 48 + PALETTE.shadowOffsetX, cy - 48 + PALETTE.shadowOffsetY, 96, 96, 22);
        g.fillStyle(PALETTE.slateDark, 1);
        g.fillRoundedRect(cx - 48, cy - 48, 96, 96, 22);
        g.fillStyle(PALETTE.slateMid, 1);
        g.fillRoundedRect(cx - 32, cy - 32, 64, 64, 15);
        g.fillStyle(PALETTE.heroSage, 1);
        g.fillCircle(cx, cy, 12);
    }
}
