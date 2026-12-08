import Phaser from 'phaser';
import { PALETTE } from '../config/constants';

export class TextureFactory {
    public static generateAll(scene: Phaser.Scene): void {
        if (scene.textures.exists('shard-square')) return;

        // Paper-cut geometric shards for subtle kill/impact bursts
        this.makeRoundedSquare(scene, 'shard-square', 10, 10, 3, 0xffffff);
        this.makeTriangle(scene, 'shard-tri', 12, 12, 0xffffff);
        this.makeCircle(scene, 'soft-dot', 10, 0xffffff);
        this.makeStrikeArc(scene, 'strike-arc');
        this.makeHealPlus(scene, 'heal-plus');

        // Pickup textures with crisp paper-cut styling
        this.makeGoldCoin(scene, 'pickup-gold');
        this.makeXpGem(scene, 'pickup-xp');

        // Directional wave warning arrows (paper-cut coral + consistent +3,+5 slate shadow)
        this.makeWaveArrow(scene, 'wave-arrow-left', 1);
        this.makeWaveArrow(scene, 'wave-arrow-right', -1);
    }

    private static makeRoundedSquare(
        scene: Phaser.Scene,
        key: string,
        w: number,
        h: number,
        r: number,
        color: number
    ): void {
        const g = scene.add.graphics();
        g.fillStyle(color, 1);
        g.fillRoundedRect(0, 0, w, h, r);
        g.generateTexture(key, w, h);
        g.destroy();
    }

    /** Enemy hit mark: a white crescent swipe (tinted per use), drawn at 2x and shown at 0.5 scale. */
    private static makeStrikeArc(scene: Phaser.Scene, key: string): void {
        const g = scene.add.graphics();
        const c = 32;
        for (let i = 0; i < 3; i++) {
            g.lineStyle(7 - i * 2, 0xffffff, 1);
            g.beginPath();
            g.arc(c - 10 + i * 4, c, 22 - i * 3, -1.05, 1.05, false);
            g.strokePath();
        }
        g.generateTexture(key, c * 2, c * 2);
        g.destroy();
    }

    /** Mender heal mote: a rounded white plus, drawn at 2x and shown at 0.5 scale. */
    private static makeHealPlus(scene: Phaser.Scene, key: string): void {
        const g = scene.add.graphics();
        g.fillStyle(0xffffff, 1);
        g.fillRoundedRect(8, 0, 8, 24, 3);
        g.fillRoundedRect(0, 8, 24, 8, 3);
        g.generateTexture(key, 24, 24);
        g.destroy();
    }

    private static makeTriangle(scene: Phaser.Scene, key: string, w: number, h: number, color: number): void {
        const g = scene.add.graphics();
        g.fillStyle(color, 1);
        g.fillTriangle(w / 2, 1, w - 1, h - 1, 1, h - 1);
        g.generateTexture(key, w, h);
        g.destroy();
    }

    private static makeCircle(scene: Phaser.Scene, key: string, diameter: number, color: number): void {
        const g = scene.add.graphics();
        g.fillStyle(color, 1);
        g.fillCircle(diameter / 2, diameter / 2, diameter / 2);
        g.generateTexture(key, diameter, diameter);
        g.destroy();
    }

    private static makeGoldCoin(scene: Phaser.Scene, key: string): void {
        const size = 24;
        const g = scene.add.graphics();
        // Paper shadow
        g.fillStyle(PALETTE.shadowColor, PALETTE.shadowAlpha);
        g.fillCircle(12 + 2, 12 + 3, 7.5);
        // Coin outer
        g.fillStyle(PALETTE.goldMustard, 1);
        g.fillCircle(12, 12, 7.5);
        // Coin inner rim
        g.lineStyle(1.6, PALETTE.goldMustardDark, 1);
        g.strokeCircle(12, 12, 5.2);
        // Subtle paper highlight dot
        g.fillStyle(PALETTE.paperWhite, 0.75);
        g.fillCircle(10, 10, 1.8);
        g.generateTexture(key, size, size);
        g.destroy();
    }

    private static makeXpGem(scene: Phaser.Scene, key: string): void {
        const size = 24;
        const g = scene.add.graphics();
        // Shadow
        g.fillStyle(PALETTE.shadowColor, PALETTE.shadowAlpha);
        g.fillPoints(
            [
                new Phaser.Math.Vector2(14, 7),
                new Phaser.Math.Vector2(20, 15),
                new Phaser.Math.Vector2(14, 23),
                new Phaser.Math.Vector2(8, 15),
            ],
            true
        );
        // Diamond body
        g.fillStyle(PALETTE.xpMint, 1);
        g.fillPoints(
            [
                new Phaser.Math.Vector2(12, 4),
                new Phaser.Math.Vector2(18, 12),
                new Phaser.Math.Vector2(12, 20),
                new Phaser.Math.Vector2(6, 12),
            ],
            true
        );
        g.lineStyle(1.5, PALETTE.xpMintDark, 1);
        g.strokePoints(
            [
                new Phaser.Math.Vector2(12, 4),
                new Phaser.Math.Vector2(18, 12),
                new Phaser.Math.Vector2(12, 20),
                new Phaser.Math.Vector2(6, 12),
            ],
            true,
            true
        );
        g.generateTexture(key, size, size);
        g.destroy();
    }

    /**
     * Generates a paper-cut directional chevron arrow pointing inward (`pointDir`: +1 = right, -1 = left)
     * while preserving the global (+3, +5) Morandi paper shadow offset.
     */
    private static makeWaveArrow(scene: Phaser.Scene, key: string, pointDir: 1 | -1): void {
        const w = 44;
        const h = 48;
        const cx = 20;
        const cy = 22;
        const g = scene.add.graphics();

        const makePts = (ox: number, oy: number): Phaser.Math.Vector2[] => {
            if (pointDir === 1) {
                // Points right (placed on left screen edge)
                return [
                    new Phaser.Math.Vector2(cx + 15 + ox, cy + oy),
                    new Phaser.Math.Vector2(cx - 4 + ox, cy - 15 + oy),
                    new Phaser.Math.Vector2(cx - 4 + ox, cy - 6 + oy),
                    new Phaser.Math.Vector2(cx - 15 + ox, cy - 6 + oy),
                    new Phaser.Math.Vector2(cx - 15 + ox, cy + 6 + oy),
                    new Phaser.Math.Vector2(cx - 4 + ox, cy + 6 + oy),
                    new Phaser.Math.Vector2(cx - 4 + ox, cy + 15 + oy),
                ];
            }
            // Points left (placed on right screen edge)
            return [
                new Phaser.Math.Vector2(cx - 15 + ox, cy + oy),
                new Phaser.Math.Vector2(cx + 4 + ox, cy - 15 + oy),
                new Phaser.Math.Vector2(cx + 4 + ox, cy - 6 + oy),
                new Phaser.Math.Vector2(cx + 15 + ox, cy - 6 + oy),
                new Phaser.Math.Vector2(cx + 15 + ox, cy + 6 + oy),
                new Phaser.Math.Vector2(cx + 4 + ox, cy + 6 + oy),
                new Phaser.Math.Vector2(cx + 4 + ox, cy + 15 + oy),
            ];
        };

        // Offset drop shadow (+3, +5, alpha 0.14)
        g.fillStyle(PALETTE.shadowColor, PALETTE.shadowAlpha);
        g.fillPoints(makePts(PALETTE.shadowOffsetX, PALETTE.shadowOffsetY), true);

        // Coral arrow body
        const bodyPts = makePts(0, 0);
        g.fillStyle(PALETTE.enemyCoral, 1);
        g.fillPoints(bodyPts, true);
        g.lineStyle(2, PALETTE.paperWhite, 0.9);
        g.strokePoints(bodyPts, true, true);

        g.generateTexture(key, w, h);
        g.destroy();
    }
}
