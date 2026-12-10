import Phaser from 'phaser';
import { PALETTE } from '../config/constants';
import { shakeCamera } from './ScreenShake';

/**
 * One-off paper-craft effects for structures and Bosses (infrequent events, so plain short-lived objects, no pools).
 * - towerTransform: the tower folds flat and unfolds into its new form, with a paper-confetti ring
 * - wallShatter / wallRebuild: bricks burst into paper scraps; on repair scraps fly back in and the wall pops
 * - bossEntrance: a craft-knife slash cuts across the mat, scraps burst, a short camera push-in
 * - bossConfetti: the defeated Boss bursts into paper pieces that drift down slowly
 * No glow or full-screen flashing (AGENTS.md).
 */

const CONFETTI = [PALETTE.heroSage, PALETTE.goldMustard, PALETTE.paperWhite, PALETTE.frostBlue];

function paperPiece(scene: Phaser.Scene, x: number, y: number, w: number, h: number, color: number, depth: number): Phaser.GameObjects.Rectangle {
    return scene.add
        .rectangle(x, y, w, h, color)
        .setStrokeStyle(1, PALETTE.slateDark, 0.25)
        .setDepth(depth)
        .setRotation(Math.random() * Math.PI);
}

/** Fold-flat-and-unfold on upgrade; `tier` 2 = Lv.2, 3 = Lv.3 / branch (bigger), 4 = overclock (small). */
export function towerTransform(scene: Phaser.Scene, container: Phaser.GameObjects.Container, x: number, y: number, tier: number): void {
    scene.tweens.killTweensOf(container);
    container.setScale(1, 1);
    const big = tier === 3;
    // fold flat (paper turning edge-on), then unfold with an overshoot
    scene.tweens.add({
        targets: container,
        scaleX: 0.06,
        scaleY: 1.08,
        duration: big ? 130 : 100,
        ease: 'Quad.easeIn',
        onComplete: () => {
            scene.tweens.add({
                targets: container,
                scaleX: 1,
                scaleY: 1,
                duration: big ? 320 : 240,
                ease: 'Back.easeOut',
            });
        },
    });

    // crease line sweeping across the tower while it folds
    const crease = scene.add.rectangle(x, y - 6, 3, big ? 70 : 54, PALETTE.paperWhite, 0.9).setDepth(24);
    scene.tweens.add({ targets: crease, scaleX: 0.2, alpha: 0, duration: big ? 300 : 220, delay: 80, onComplete: () => crease.destroy() });

    // confetti ring
    const n = big ? 18 : tier === 4 ? 8 : 12;
    const reach = big ? 62 : 46;
    for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + Math.random() * 0.3;
        const p = paperPiece(scene, x, y - 8, Phaser.Math.Between(5, 8), Phaser.Math.Between(3, 5), CONFETTI[i % CONFETTI.length], 43);
        const d = reach * Phaser.Math.FloatBetween(0.7, 1.1);
        scene.tweens.add({
            targets: p,
            x: x + Math.cos(a) * d,
            y: y - 8 + Math.sin(a) * d * 0.75 - 10,
            rotation: p.rotation + Phaser.Math.FloatBetween(-4, 4),
            duration: 380,
            delay: 110,
            ease: 'Cubic.easeOut',
        });
        scene.tweens.add({
            targets: p,
            y: `+=${Phaser.Math.Between(14, 26)}`,
            alpha: 0,
            scaleX: 0.3,
            delay: 460,
            duration: 360,
            ease: 'Quad.easeIn',
            onComplete: () => p.destroy(),
        });
    }

    // a paper ring stamped on the mat
    const ring = scene.add.circle(x, y + 4, 12).setStrokeStyle(big ? 3 : 2, tier === 4 ? PALETTE.goldMustard : PALETTE.heroSage, 0.8).setDepth(12);
    scene.tweens.add({ targets: ring, scale: reach / 12, alpha: 0, delay: 100, duration: 420, ease: 'Cubic.easeOut', onComplete: () => ring.destroy() });

    // Lv.3: little rising paper stars
    if (big) {
        for (let i = 0; i < 4; i++) {
            const s = scene.add.star(x + Phaser.Math.Between(-22, 22), y - 10, 4, 2.5, 7, PALETTE.goldMustard).setDepth(44).setScale(0.2);
            scene.tweens.add({
                targets: s,
                y: s.y - Phaser.Math.Between(34, 52),
                scale: 1,
                angle: Phaser.Math.Between(-90, 90),
                delay: 200 + i * 70,
                duration: 360,
                ease: 'Back.easeOut',
            });
            scene.tweens.add({ targets: s, alpha: 0, delay: 620 + i * 70, duration: 260, onComplete: () => s.destroy() });
        }
    }
}

/** Wall (or barricade) breached: bricks burst into paper scraps flung away from the front, with dust. `dir` points outward (+1 right). */
export function wallShatter(scene: Phaser.Scene, x: number, y: number, w: number, h: number, dir: number): void {
    const n = Math.min(18, Math.round(h / 8));
    for (let i = 0; i < n; i++) {
        const px = x + Phaser.Math.FloatBetween(-w / 2, w / 2);
        const py = y + Phaser.Math.FloatBetween(-h / 2, h / 2);
        const color = i % 3 === 0 ? PALETTE.slateMid : i % 3 === 1 ? PALETTE.slateDark : 0xb7a98f;
        const p = paperPiece(scene, px, py, Phaser.Math.Between(7, 13), Phaser.Math.Between(5, 9), color, 40);
        const vx = -dir * Phaser.Math.FloatBetween(20, 70) + Phaser.Math.FloatBetween(-25, 25);
        scene.tweens.add({
            targets: p,
            x: px + vx,
            y: py + Phaser.Math.FloatBetween(-18, 22),
            rotation: p.rotation + Phaser.Math.FloatBetween(-5, 5),
            duration: 420,
            ease: 'Cubic.easeOut',
        });
        scene.tweens.add({ targets: p, alpha: 0, delay: 650, duration: 450, onComplete: () => p.destroy() });
    }
    for (let i = 0; i < 4; i++) {
        const puff = scene.add.circle(x + Phaser.Math.FloatBetween(-10, 10), y + Phaser.Math.FloatBetween(-h / 3, h / 3), 12, 0xb8b2a7, 0.5).setDepth(41);
        scene.tweens.add({
            targets: puff,
            x: puff.x - dir * Phaser.Math.Between(10, 30),
            y: puff.y - Phaser.Math.Between(14, 30),
            scale: 2.2,
            alpha: 0,
            duration: 700,
            ease: 'Sine.easeOut',
            onComplete: () => puff.destroy(),
        });
    }
    shakeCamera(scene, 110, 0.0025);
}

/** Breached wall repaired: scraps fly in from around and the wall pops back up. */
export function wallRebuild(scene: Phaser.Scene, container: Phaser.GameObjects.Container, x: number, y: number, h: number): void {
    const n = Math.min(14, Math.round(h / 9));
    for (let i = 0; i < n; i++) {
        const tx = x + Phaser.Math.FloatBetween(-8, 8);
        const ty = y + Phaser.Math.FloatBetween(-h / 2, h / 2);
        const a = Math.random() * Math.PI * 2;
        const d = Phaser.Math.Between(40, 70);
        const p = paperPiece(scene, tx + Math.cos(a) * d, ty + Math.sin(a) * d, 9, 6, i % 2 ? PALETTE.slateMid : PALETTE.heroSage, 40);
        p.setAlpha(0);
        scene.tweens.add({
            targets: p,
            x: tx,
            y: ty,
            alpha: 1,
            rotation: 0,
            delay: i * 12,
            duration: 240,
            ease: 'Cubic.easeIn',
            onComplete: () => scene.tweens.add({ targets: p, alpha: 0, scale: 0.4, duration: 120, onComplete: () => p.destroy() }),
        });
    }
    scene.tweens.killTweensOf(container);
    container.setScale(1, 0.2);
    scene.tweens.add({ targets: container, scaleY: 1, delay: 220, duration: 260, ease: 'Back.easeOut' });
}

/** Light repair of a still-standing structure: a few sage scraps puff out. */
export function repairPuff(scene: Phaser.Scene, x: number, y: number): void {
    for (let i = 0; i < 6; i++) {
        const p = paperPiece(scene, x, y, 6, 4, i % 2 ? PALETTE.heroSage : PALETTE.paperWhite, 40);
        scene.tweens.add({
            targets: p,
            x: x + Phaser.Math.Between(-26, 26),
            y: y - Phaser.Math.Between(10, 34),
            alpha: 0,
            rotation: p.rotation + 3,
            duration: 420,
            ease: 'Cubic.easeOut',
            onComplete: () => p.destroy(),
        });
    }
}

/** Boss enters: a craft-knife slash cuts across the mat near it, scraps burst, the camera pushes in slightly. */
export function bossEntrance(scene: Phaser.Scene, x: number, y: number, dir: number): void {
    const len = 260;
    const cy = Phaser.Math.Clamp(y, 120, 620);
    const g = scene.add.graphics().setDepth(11);
    const slash = { p: 0 };
    const x0 = x - dir * 30;
    const draw = (): void => {
        g.clear();
        const ex = x0 + dir * len * slash.p;
        const ey = cy - 60 + 120 * slash.p;
        // cut groove: dark shadow line + paper-white lip
        g.lineStyle(7, PALETTE.slateDark, 0.22);
        g.lineBetween(x0, cy - 60, ex, ey);
        g.lineStyle(2.5, PALETTE.slateDark, 0.7);
        g.lineBetween(x0, cy - 60, ex, ey);
        g.lineStyle(1.5, PALETTE.paperWhite, 0.9);
        g.lineBetween(x0, cy - 62, ex, ey - 2);
    };
    scene.tweens.add({ targets: slash, p: 1, duration: 260, ease: 'Cubic.easeOut', onUpdate: draw });
    scene.tweens.add({ targets: g, alpha: 0, delay: 1500, duration: 900, onComplete: () => g.destroy() });

    for (let i = 0; i < 14; i++) {
        const t = i / 13;
        const px = x0 + dir * len * t;
        const py = cy - 60 + 120 * t;
        const p = paperPiece(scene, px, py, Phaser.Math.Between(5, 9), Phaser.Math.Between(3, 6), i % 2 ? PALETTE.enemyCoral : PALETTE.paperWhite, 40);
        p.setAlpha(0);
        scene.tweens.add({
            targets: p,
            alpha: 1,
            x: px + Phaser.Math.Between(-24, 24),
            y: py - Phaser.Math.Between(10, 30),
            rotation: p.rotation + Phaser.Math.FloatBetween(-4, 4),
            delay: t * 240,
            duration: 300,
            ease: 'Cubic.easeOut',
            onComplete: () => scene.tweens.add({ targets: p, alpha: 0, y: p.y + 16, duration: 500, onComplete: () => p.destroy() }),
        });
    }

    const cam = scene.cameras.main;
    const z0 = cam.zoom;
    scene.tweens.add({ targets: cam, zoom: z0 * 1.035, duration: 220, yoyo: true, hold: 260, ease: 'Sine.easeInOut', onComplete: () => cam.setZoom(z0) });
    shakeCamera(scene, 160, 0.003);
}

/** Boss defeated: the paper puppet bursts into many pieces that float down slowly. */
export function bossConfetti(scene: Phaser.Scene, x: number, y: number, color: number): void {
    const colors = [color, color, PALETTE.enemyHeavy, PALETTE.paperWhite, PALETTE.goldMustard];
    for (let i = 0; i < 34; i++) {
        const p = paperPiece(scene, x, y, Phaser.Math.Between(6, 12), Phaser.Math.Between(4, 8), colors[i % colors.length], 42);
        const a = -Math.PI / 2 + Phaser.Math.FloatBetween(-1.3, 1.3);
        const d = Phaser.Math.Between(50, 120);
        const peakX = x + Math.cos(a) * d;
        const peakY = y + Math.sin(a) * d;
        scene.tweens.add({ targets: p, x: peakX, y: peakY, duration: 360, ease: 'Cubic.easeOut' });
        // slow, swaying fall
        scene.tweens.add({
            targets: p,
            y: peakY + Phaser.Math.Between(70, 130),
            x: peakX + Phaser.Math.Between(-30, 30),
            rotation: p.rotation + Phaser.Math.FloatBetween(-6, 6),
            scaleX: { from: 1, to: -1 },
            delay: 360,
            duration: Phaser.Math.Between(1200, 1700),
            ease: 'Sine.easeInOut',
        });
        scene.tweens.add({ targets: p, alpha: 0, delay: 1300, duration: 500, onComplete: () => p.destroy() });
    }
}
