import Phaser from 'phaser';
import { EnemyType } from '../config/gameData';
import { drawOrigamiEnemy } from './OrigamiArt';
import { circle, INK, poly, TONES } from './PaperArt';

type G = Phaser.GameObjects.Graphics;

/**
 * Enemy silhouettes (drawn in OrigamiArt.ts), facing right (+x) at "design size":
 * regular units at radius 17, Bosses at the radius given by DESIGN_RADIUS.
 * The caller scales the Graphics by (radius / DESIGN_RADIUS) and mirrors it for left-facing units.
 * Ground shadows go to a separate Graphics so flying units can bob above a still shadow.
 */
export const DESIGN_RADIUS: Record<EnemyType, number> = {
    infantry: 17,
    scout: 17,
    siege: 22,
    spear: 16,
    shield: 17,
    kite: 19,
    sapper: 17,
    drummer: 18,
    infiltrator: 17,
    bomber: 17,
    mender: 17,
    crane: 18,
    colossus: 40,
    mothership: 44,
    siegeTower: 46,
};

export interface EnemyArtOptions {
    elite: boolean;
    enraged: boolean;
    shieldBroken: boolean;
    /** Aura radius in world px (drawn as-is, divided by the caller's scale) */
    auraRadius: number;
    scale: number;
}

const C = TONES;

/** Draws an enemy into body + shadow graphics at design size, facing right (v3 origami art). */
export function drawEnemyArt(g: G, sh: G, type: EnemyType, o: EnemyArtOptions): void {
    drawOrigamiEnemy(g, sh, type, {
        elite: o.elite,
        enraged: o.enraged,
        shieldBroken: o.shieldBroken,
        auraRadius: o.auraRadius / o.scale,
        eliteRadius: DESIGN_RADIUS[type] + 10,
    });
}

/** Frost crystals around the feet, shown while slowed (design-size, same scale as the body). */
export function drawChillArt(g: G, r: number): void {
    for (const a of [-2.4, -0.9, 0.6, 2.0]) {
        const x = Math.cos(a) * r;
        const y = Math.sin(a) * r * 0.9 + 6;
        poly(
            g,
            [
                [x, y - 9],
                [x + 4, y],
                [x, y + 5],
                [x - 4, y],
            ],
            C.frost[1]
        );
        poly(
            g,
            [
                [x, y - 9],
                [x + 4, y],
                [x, y],
            ],
            C.frost[0]
        );
    }
}

/** Textures are baked at this multiple of design size so they stay crisp when scaled up (elites, Bosses). */
export const ENEMY_TEXTURE_RES = 2;

/** Half the side of the square texture box, in design units (covers weapons, trails, elite crown, halos). */
function halfExtent(type: EnemyType): number {
    const r = DESIGN_RADIUS[type];
    return Math.ceil(Math.max(2.9 * r, r + 28));
}

export interface EnemyTextureSet {
    body: string;
    shadow: string;
    chill: string;
}

export interface EnemyVariant {
    elite: boolean;
    enraged: boolean;
    shieldBroken: boolean;
}

function bake(scene: Phaser.Scene, key: string, type: EnemyType, draw: (g: G) => void): void {
    if (scene.textures.exists(key)) return;
    const h = halfExtent(type);
    const size = Math.ceil(h * 2 * ENEMY_TEXTURE_RES);
    const g = scene.make.graphics({ x: 0, y: 0 }, false);
    g.translateCanvas(h * ENEMY_TEXTURE_RES, h * ENEMY_TEXTURE_RES);
    g.scaleCanvas(ENEMY_TEXTURE_RES, ENEMY_TEXTURE_RES);
    draw(g);
    g.generateTexture(key, size, size);
    g.destroy();
}

/**
 * Bakes (once per type + look) and returns the texture keys for an enemy.
 * Every enemy of the same type and state shares one texture, so a full screen of enemies
 * costs one image draw each instead of re-running dozens of vector commands per frame.
 */
export function ensureEnemyTextures(scene: Phaser.Scene, type: EnemyType, v: EnemyVariant): EnemyTextureSet {
    const tag = `${v.elite ? 1 : 0}${v.enraged ? 1 : 0}${v.shieldBroken ? 1 : 0}`;
    const body = `bb-enemy-${type}-${tag}`;
    const shadow = `bb-enemy-${type}-shadow`;
    const chill = `bb-enemy-${type}-chill`;
    const opts: EnemyArtOptions = { elite: v.elite, enraged: v.enraged, shieldBroken: v.shieldBroken, auraRadius: 0, scale: 1 };
    if (!scene.textures.exists(body) || !scene.textures.exists(shadow)) {
        // body and shadow come from one drawing pass; bake both from the same commands
        const sink = scene.make.graphics({ x: 0, y: 0 }, false);
        bake(scene, body, type, (g) => drawEnemyArt(g, sink, type, opts));
        sink.destroy();
        bake(scene, shadow, type, (sh) => {
            const sinkBody = scene.make.graphics({ x: 0, y: 0 }, false);
            drawEnemyArt(sinkBody, sh, type, opts);
            sinkBody.destroy();
        });
    }
    bake(scene, chill, type, (g) => drawChillArt(g, DESIGN_RADIUS[type] + 6));
    return { body, shadow, chill };
}

/** War Drummer reach: very faint disc + dashed edge, in world px (kept faint so several drummers don't paint the field). */
export function drawAuraRing(g: G, radius: number, color: number = C.coral[1]): void {
    circle(g, 0, 0, radius, color, 0.035);
    const dashes = Math.max(12, Math.round(radius / 5));
    g.lineStyle(1.4, color, 0.32);
    for (let i = 0; i < dashes; i++) {
        const a0 = (i / dashes) * Math.PI * 2;
        g.beginPath();
        g.arc(0, 0, radius, a0, a0 + (Math.PI * 2) / dashes / 2.2, false);
        g.strokePath();
    }
}

/**
 * One elite-affix token (world px, unscaled): a paper disc with a small coloured glyph,
 * so each trait reads by shape as well as colour.
 */
export function drawAffixPip(g: G, affix: string, x: number, y: number, color: number): void {
    circle(g, x, y + 0.9, 6.4, INK, 0.22);
    circle(g, x, y, 6.2, C.paper[1]);
    g.lineStyle(1, INK, 0.55);
    g.strokeCircle(x, y, 6.2);
    switch (affix) {
        case 'swift': // forward chevron
            poly(g, [[x - 3.6, y - 3.6], [x + 0.6, y - 3.6], [x + 4.08, y], [x + 0.6, y + 3.6], [x - 3.6, y + 3.6], [x - 0.24, y]], color);
            break;
        case 'frenzy': // four-point spark
            poly(g, [[x, y - 4.56], [x + 1.32, y - 1.32], [x + 4.56, y], [x + 1.32, y + 1.32], [x, y + 4.56], [x - 1.32, y + 1.32], [x - 4.56, y], [x - 1.32, y - 1.32]], color);
            break;
        case 'vampiric': // blood drop
            circle(g, x, y + 1.32, 3, color);
            poly(g, [[x, y - 4.68], [x + 2.88, y + 0.72], [x - 2.88, y + 0.72]], color);
            break;
        case 'splitting': // two halves
            circle(g, x - 2.04, y, 2.4, color);
            circle(g, x + 2.28, y, 2.4, color);
            break;
        case 'shieldAura': // little shield
            poly(g, [[x - 3.6, y - 3.84], [x + 3.6, y - 3.84], [x + 3.6, y], [x, y + 4.32], [x - 3.6, y]], color);
            break;
    }
}

export { INK };
