import Phaser from 'phaser';

export const DELIVERED_BOSS_SHEETS: readonly string[] = ['colossus', 'mothership', 'siegeTower'];

function isQueued(set: Set<Phaser.Loader.File> | undefined, key: string): boolean {
    if (!set) return false;
    for (const file of set) {
        if (file.key === key) return true;
    }
    return false;
}

/**
 * Lazy-loads the 2x4 animated Boss spritesheets after gameplay starts (Bosses first appear on wave 5).
 * Safe to call multiple times: skips textures already cached or currently queued.
 */
export function preloadBossSheets(scene: Phaser.Scene): void {
    let queued = false;
    for (const id of DELIVERED_BOSS_SHEETS) {
        const key = `boss-${id}`;
        if (scene.textures.exists(key)) continue;
        if (isQueued(scene.load.list, key) || isQueued(scene.load.inflight, key) || isQueued(scene.load.queue, key)) {
            continue;
        }
        scene.load.spritesheet(key, `assets/sprites/${key}.webp`, {
            frameWidth: 256,
            frameHeight: 256,
        });
        queued = true;
    }
    if (queued && !scene.load.isLoading()) {
        scene.load.start();
    }
}
