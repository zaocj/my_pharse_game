import type { Scene } from 'phaser';
import { MetaSaveManager } from '../state/MetaSaveManager';

/** Camera shake that respects the "reduce screen shake" setting */
export function shakeCamera(scene: Scene, durationMs: number, intensity: number): void {
    if (MetaSaveManager.getInstance().isReduceShake()) return;
    scene.cameras.main.shake(durationMs, intensity);
}

/** Whether short hit-stop freezes are allowed */
export function hitStopAllowed(): boolean {
    return !MetaSaveManager.getInstance().isReduceShake();
}
