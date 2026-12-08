import Phaser from 'phaser';
import { PALETTE } from '../config/constants';

/**
 * v2 "layered papercut" drawing kit.
 * Every object is three sheets of paper: a dark thickness layer shifted down,
 * the main face, and a light highlight sliver on top (light comes from the upper left).
 * Objects stand on a flat ellipse ground shadow. Pure geometry, zero external assets.
 */

export type Tone = readonly [light: number, base: number, dark: number];

export const TONES = {
    coral: [0xf4a48d, 0xe17055, 0xb24e37],
    heavy: [0xde826b, 0xc0563e, 0x86351f],
    clay: [0xedb08f, 0xd9825b, 0xa35733],
    sage: [0x5ed8b6, 0x00b894, 0x007f65],
    frost: [0xb7dbff, 0x74b9ff, 0x3f86d2],
    gold: [0xffe3a3, 0xfdcb6e, 0xc99331],
    slate: [0x6b7484, 0x2f3542, 0x1a1f28],
    stone: [0xf1ece2, 0xd8d0c0, 0xaba290],
    wood: [0xc9a27a, 0xa47a52, 0x71512f],
    paper: [0xffffff, 0xfdfcf9, 0xe8e3d9],
    cape: [0xe35d66, 0xc8323c, 0x8c1e27],
    gem: [0xc7bce8, 0x8e7cc3, 0x6450a8],
} as const satisfies Record<string, Tone>;

export const INK = PALETTE.slateDark;
const WHITE = 0xffffff;

const V = (x: number, y: number) => new Phaser.Math.Vector2(x, y);

/** Tiny path builder: straight and quadratic segments flattened to points. */
export class PaperPath {
    private pts: Phaser.Math.Vector2[] = [];
    private cx = 0;
    private cy = 0;

    static at(x: number, y: number): PaperPath {
        const p = new PaperPath();
        p.pts.push(V(x, y));
        p.cx = x;
        p.cy = y;
        return p;
    }

    line(x: number, y: number): this {
        this.pts.push(V(x, y));
        this.cx = x;
        this.cy = y;
        return this;
    }

    quad(qx: number, qy: number, x: number, y: number, steps = 10): this {
        for (let i = 1; i <= steps; i++) {
            const t = i / steps;
            const u = 1 - t;
            this.pts.push(V(u * u * this.cx + 2 * u * t * qx + t * t * x, u * u * this.cy + 2 * u * t * qy + t * t * y));
        }
        this.cx = x;
        this.cy = y;
        return this;
    }

    points(dx = 0, dy = 0): Phaser.Math.Vector2[] {
        if (dx === 0 && dy === 0) return this.pts;
        return this.pts.map((p) => V(p.x + dx, p.y + dy));
    }
}

function safeRadius(w: number, h: number, r: number): number {
    return Math.max(0.5, Math.min(r, w / 2 - 0.01, h / 2 - 0.01));
}

export function rrect(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, r: number, color: number, alpha = 1): void {
    g.fillStyle(color, alpha);
    g.fillRoundedRect(x, y, w, h, safeRadius(w, h, r));
}

export function circle(g: Phaser.GameObjects.Graphics, x: number, y: number, r: number, color: number, alpha = 1): void {
    g.fillStyle(color, alpha);
    g.fillCircle(x, y, r);
}

export function ellipse(g: Phaser.GameObjects.Graphics, x: number, y: number, rx: number, ry: number, color: number, alpha = 1): void {
    g.fillStyle(color, alpha);
    g.fillEllipse(x, y, rx * 2, ry * 2, 24);
}

export function poly(g: Phaser.GameObjects.Graphics, pts: ReadonlyArray<readonly [number, number]>, color: number, alpha = 1): void {
    g.fillStyle(color, alpha);
    g.fillPoints(
        pts.map(([x, y]) => V(x, y)),
        true
    );
}

export function stroke(g: Phaser.GameObjects.Graphics, x1: number, y1: number, x2: number, y2: number, width: number, color: number, alpha = 1): void {
    g.lineStyle(width, color, alpha);
    g.lineBetween(x1, y1, x2, y2);
    // round caps
    g.fillStyle(color, alpha);
    g.fillCircle(x1, y1, width / 2);
    g.fillCircle(x2, y2, width / 2);
}

export function strokePath(g: Phaser.GameObjects.Graphics, p: PaperPath, width: number, color: number, alpha = 1): void {
    const pts = p.points();
    g.lineStyle(width, color, alpha);
    g.strokePoints(pts, false, false);
    g.fillStyle(color, alpha);
    g.fillCircle(pts[0].x, pts[0].y, width / 2);
    g.fillCircle(pts[pts.length - 1].x, pts[pts.length - 1].y, width / 2);
}

export function fillPath(g: Phaser.GameObjects.Graphics, p: PaperPath, color: number, alpha = 1, dx = 0, dy = 0): void {
    g.fillStyle(color, alpha);
    g.fillPoints(p.points(dx, dy), true);
}

/** Flat ground shadow under an object. */
export function groundShadow(g: Phaser.GameObjects.Graphics, x: number, y: number, rx: number, ry = rx * 0.32, alpha = 0.16): void {
    ellipse(g, x, y, rx, ry, INK, alpha);
}

export function slabRect(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, r: number, tone: Tone, depth = 5): void {
    const [l, b, d] = tone;
    rrect(g, x, y + depth, w, h, r, d);
    rrect(g, x, y, w, h, r, b);
    rrect(g, x + 3, y + 3, w - 6, h * 0.34, Math.max(r - 3, 2), l, 0.75);
}

export function slabCircle(g: Phaser.GameObjects.Graphics, x: number, y: number, r: number, tone: Tone, depth = 5): void {
    const [l, b, d] = tone;
    circle(g, x, y + depth, r, d);
    circle(g, x, y, r, b);
    ellipse(g, x - r * 0.25, y - r * 0.42, r * 0.58, r * 0.32, l, 0.75);
}

export function slabPoly(g: Phaser.GameObjects.Graphics, pts: ReadonlyArray<readonly [number, number]>, tone: Tone, depth = 5): void {
    const [l, b, d] = tone;
    let cx = 0;
    let cy = 0;
    for (const [x, y] of pts) {
        cx += x;
        cy += y;
    }
    cx /= pts.length;
    cy /= pts.length;
    poly(
        g,
        pts.map(([x, y]) => [x, y + depth] as const),
        d
    );
    poly(g, pts, b);
    poly(
        g,
        pts.map(([x, y]) => [cx + (x - cx) * 0.62 - 1.5, cy + (y - cy) * 0.62 - 3] as const),
        l,
        0.55
    );
}

/** A pair of eyes looking toward `face` (+1 right, -1 left). */
export function eyes(g: Phaser.GameObjects.Graphics, x: number, y: number, face: number, gap = 7, r = 3.4, angry = false): void {
    for (const dx of [-gap / 2, gap / 2]) {
        circle(g, x + dx, y, r, WHITE);
        circle(g, x + dx + face * r * 0.35, y + 0.4, r * 0.52, INK);
    }
    if (angry) {
        stroke(g, x - gap / 2 - r, y - r - 2.2, x - gap / 2 + r, y - r + 0.2, Math.max(1.2, r * 0.5), INK);
        stroke(g, x + gap / 2 + r, y - r - 2.2, x + gap / 2 - r, y - r + 0.2, Math.max(1.2, r * 0.5), INK);
    }
}

export function hexPoints(x: number, y: number, r: number): Array<[number, number]> {
    const out: Array<[number, number]> = [];
    for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i;
        out.push([x + Math.cos(a) * r * 1.06, y + Math.sin(a) * r * 0.96]);
    }
    return out;
}

/** Small seeded RNG so decorative scatter is stable between runs. */
export function seededRandom(seed: number): () => number {
    let s = seed % 2147483647;
    if (s <= 0) s += 2147483646;
    return () => {
        s = (s * 16807) % 2147483647;
        return (s - 1) / 2147483646;
    };
}
