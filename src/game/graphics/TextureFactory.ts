import Phaser from 'phaser';
import { PALETTE } from '../config/constants';

export class TextureFactory {
    public static generateAll(scene: Phaser.Scene): void {
        if (scene.textures.exists('shard-square')) return;

        // Paper-cut geometric shards for subtle kill/impact bursts
        this.makeRoundedSquare(scene, 'shard-square', 10, 10, 3, 0xffffff);
        this.makeTriangle(scene, 'shard-tri', 12, 12, 0xffffff);
        this.makeCircle(scene, 'soft-dot', 10, 0xffffff);

        // Pickup textures with crisp paper-cut styling
        this.makeGoldCoin(scene, 'pickup-gold');
        this.makeXpGem(scene, 'pickup-xp');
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
}
