import Phaser from 'phaser';
import { TurretType, WeaponForm } from '../config/gameData';
import type { HeroId } from '../config/heroes';
import {
    circle,
    ellipse,
    eyes,
    fillPath,
    groundShadow,
    INK,
    PaperPath,
    poly,
    rrect,
    seededRandom,
    slabCircle,
    slabRect,
    stroke,
    strokePath,
    TONES,
} from './PaperArt';

type G = Phaser.GameObjects.Graphics;
const C = TONES;

// ---------------------------------------------------------------- hero

/** Hero body at design radius 17, facing right: red cape, sage body, deep-green hood, eyes. */
export const HERO_DESIGN_RADIUS = 17;

export function drawHeroBody(g: G, hero: HeroId = 'ranger'): void {
    if (hero === 'vanguard') {
        drawVanguardBody(g);
        return;
    }
    if (hero === 'engineer') {
        drawEngineerBody(g);
        return;
    }
    const r = HERO_DESIGN_RADIUS;
    g.clear();
    groundShadow(g, 2, r + 7, r * 1.15);
    // red cape: dark underside, cloth, one light fold
    const cape = PaperPath.at(-r * 0.75, -r * 0.55)
        .quad(-(r + 16), r * 0.2, -(r + 12), r + 9)
        .quad(-(r + 2), r + 4, -r * 0.55, r + 8)
        .quad(-r * 0.2, r * 0.4, -r * 0.75, -r * 0.55);
    fillPath(g, cape, C.cape[2], 1, 0, 4);
    fillPath(g, cape, C.cape[1]);
    strokePath(g, PaperPath.at(-r * 0.85, -r * 0.2).quad(-(r + 8), r * 0.4, -(r + 7), r + 3), 2.6, C.cape[0], 0.8);
    slabCircle(g, 0, 0, r, C.sage);
    // hood
    fillPath(
        g,
        PaperPath.at(-r, -1)
            .quad(-r * 0.6, -r * 1.5, r * 0.3, -r * 1.1)
            .quad(r, -r * 0.6, r, -2)
            .quad(0, -r * 0.8, -r, -1),
        C.sage[2]
    );
    eyes(g, 3, 1, 1, 8, 3.3);
    // gold cape clasp
    circle(g, -r * 0.86, r * 0.05, 3, C.gold[1]);
    circle(g, -r * 0.86, r * 0.05, 1.3, C.gold[2]);
}

/** Vanguard: sage body, steel helmet with red crest, round wooden shield on the back. */
function drawVanguardBody(g: G): void {
    const r = HERO_DESIGN_RADIUS;
    g.clear();
    groundShadow(g, 2, r + 7, r * 1.2);
    // round shield slung on the back
    circle(g, -r * 0.9, r * 0.3 + 4, 10.5, C.wood[2]);
    circle(g, -r * 0.9, r * 0.3, 10.5, C.wood[1]);
    circle(g, -r * 0.9, r * 0.3, 10.5 - 2.4, C.wood[0], 0.35);
    circle(g, -r * 0.9, r * 0.3, 3.4, C.stone[2]);
    circle(g, -r * 0.9 - 0.6, r * 0.3 - 0.6, 1.8, C.stone[0]);
    slabCircle(g, 0, 0, r, C.sage);
    // red crest sweeping back from the helmet
    const crest = PaperPath.at(-1, -r * 1.02)
        .quad(-6, -r * 1.75, -(r + 6), -r * 1.05)
        .quad(-10, -r * 1.12, -1, -r * 1.02);
    fillPath(g, crest, C.cape[2], 1, 0, 3);
    fillPath(g, crest, C.cape[1]);
    strokePath(g, PaperPath.at(-3, -r * 1.25).quad(-8, -r * 1.5, -r, -r * 1.12), 1.8, C.cape[0], 0.8);
    // steel helmet: dark rim, face plate, light sliver, nose guard
    const helm = PaperPath.at(-r, -2)
        .quad(-r * 0.75, -r * 1.3, r * 0.15, -r * 1.12)
        .quad(r, -r * 0.75, r, -3)
        .quad(0, -r * 0.62, -r, -2);
    fillPath(g, helm, C.slate[1], 1, 0, 2);
    fillPath(g, helm, C.stone[1]);
    strokePath(g, PaperPath.at(-r * 0.6, -r * 0.72).quad(-r * 0.2, -r * 1.05, r * 0.35, -r * 0.92), 2.4, C.stone[0], 0.9);
    stroke(g, 3, -r * 0.62, 3, -1, 2.2, C.slate[0]);
    eyes(g, 3, 2, 1, 9, 3.2);
}

/** Engineer: sage body, gold hard hat, frost goggles, tool pack with a wrench on the back. */
function drawEngineerBody(g: G): void {
    const r = HERO_DESIGN_RADIUS;
    g.clear();
    groundShadow(g, 2, r + 7, r * 1.15);
    // tool pack + wrench on the back
    rrect(g, -r - 6, -6 + 4, 12, 18, 3.5, C.wood[2]);
    rrect(g, -r - 6, -6, 12, 18, 3.5, C.wood[1]);
    rrect(g, -r - 4, -4, 8, 5, 2, C.wood[0], 0.5);
    stroke(g, -r - 2, -r * 0.9, -r + 4, 4, 3.2, C.slate[0]);
    circle(g, -r - 2.5, -r * 0.95, 3.6, C.slate[0]);
    circle(g, -r - 2.5, -r * 0.95, 1.6, C.stone[1]);
    slabCircle(g, 0, 0, r, C.sage);
    // hard hat: brim + dome + ridge
    const dome = PaperPath.at(-r * 0.92, -r * 0.42)
        .quad(-r * 0.8, -r * 1.35, r * 0.1, -r * 1.25)
        .quad(r * 0.95, -r * 1.05, r * 0.92, -r * 0.42)
        .quad(0, -r * 0.55, -r * 0.92, -r * 0.42);
    fillPath(g, dome, C.gold[2], 1, 0, 2.5);
    fillPath(g, dome, C.gold[1]);
    rrect(g, -r * 1.05, -r * 0.5, r * 2.25, 4.2, 2, C.gold[2]);
    stroke(g, -r * 0.2, -r * 1.22, -r * 0.05, -r * 0.52, 2.4, C.gold[0], 0.9);
    // goggles over the eyes
    rrect(g, -6, -1.5, 20, 3, 1.5, C.slate[1]);
    eyes(g, 4, 2, 1, 9, 3.3);
}

export type HeroWeapon = WeaponForm;

/** A straight paper blade along +x from `x0`, with guard and grip. */
function blade(g: G, x0: number, y: number, len: number, w: number): void {
    rrect(g, x0 - 7, y - 2, 8, 4, 1.5, C.wood[2]);
    rrect(g, x0 - 0.5, y - w - 2.5, 3.5, (w + 2.5) * 2, 1.4, C.gold[2]);
    const pts = (dy: number): [number, number][] => [
        [x0 + 3, y - w + dy],
        [x0 + len - 5, y - w + dy],
        [x0 + len, y + dy],
        [x0 + len - 5, y + w + dy],
        [x0 + 3, y + w + dy],
    ];
    poly(g, pts(1.6), C.stone[2]);
    poly(g, pts(0), C.stone[1]);
    stroke(g, x0 + 4, y - w * 0.35, x0 + len - 6, y - w * 0.35, 1.2, C.stone[0], 0.95);
}

/** Rotating weapon, pointing +x from the hero center (world px, hero radius ~16). */
export function drawHeroWeapon(g: G, form: HeroWeapon): void {
    g.clear();
    if (form === 'sword') {
        blade(g, 16, 0, 26, 2.8);
        return;
    }
    if (form === 'twinblades') {
        blade(g, 15, -7, 17, 2.3);
        blade(g, 13, 7, 17, 2.3);
        return;
    }
    if (form === 'nailgun') {
        rrect(g, 9, -3.2 + 1.6, 18, 7, 2.2, C.slate[2]);
        rrect(g, 9, -3.2, 18, 7, 2.2, C.slate[1]);
        rrect(g, 11, -2.2, 12, 2, 1, C.gold[1]);
        rrect(g, 26, -1.6, 6, 3.2, 1.2, C.stone[2]);
        rrect(g, 12, 3, 4.5, 7, 1.5, C.wood[2]);
        return;
    }
    if (form === 'scattergun') {
        rrect(g, 8, -4.5 + 1.8, 20, 9, 2.6, C.slate[2]);
        rrect(g, 8, -4.5, 20, 9, 2.6, C.slate[1]);
        rrect(g, 27, -5.5, 6, 11, 2, C.stone[2]);
        rrect(g, 27, -5.5, 6, 3, 1.4, C.stone[0], 0.8);
        rrect(g, 11, -3.4, 10, 2, 1, C.gold[1]);
        rrect(g, 11, 4, 5, 7, 1.5, C.wood[2]);
        return;
    }
    if (form === 'rivetcannon') {
        rrect(g, 6, -5.5 + 2, 26, 11, 3.5, C.slate[2]);
        rrect(g, 6, -5.5, 26, 11, 3.5, C.slate[1]);
        circle(g, 32, 0, 5.5, C.gold[2]);
        circle(g, 32, 0, 3, C.slate[2]);
        for (const bx of [12, 19, 26]) circle(g, bx, -2.5, 1.3, C.gold[1]);
        rrect(g, 10, 5, 5, 7, 1.5, C.wood[2]);
        return;
    }
    if (form === 'greataxe') {
        stroke(g, 4, 1.5, 42, 1.5, 3.6, C.wood[2]);
        stroke(g, 4, 0, 42, 0, 3.4, C.wood[1]);
        const head = (dy: number): [number, number][] => [
            [31, -3 + dy],
            [37, -15 + dy],
            [45, -13 + dy],
            [42, 0 + dy],
            [45, 13 + dy],
            [37, 15 + dy],
            [31, 3 + dy],
        ];
        poly(g, head(2), C.stone[2]);
        poly(g, head(0), C.stone[1]);
        stroke(g, 38, -12, 43.5, -11, 1.4, C.stone[0], 0.95);
        rrect(g, 28, -3.5, 4, 7, 1.4, C.gold[2]);
        return;
    }
    if (form === 'crossbow') {
        rrect(g, 6, -3.5, 18, 7, 2.5, C.wood[2]);
        rrect(g, 13, -12, 4.5, 24, 2, C.slate[1]);
        stroke(g, 15, -11, 9, 0, 1.2, C.paper[2]);
        stroke(g, 15, 11, 9, 0, 1.2, C.paper[2]);
        circle(g, 15, 0, 3, C.gold[1]);
        return;
    }
    const bowTone = form === 'triple' ? C.gold[2] : C.wood[2];
    const span = form === 'triple' ? 17 : 15;
    stroke(g, 17, -span, 17, span, 1.1, C.paper[2]);
    strokePath(g, PaperPath.at(17, -span).quad(29, 0, 17, span), form === 'triple' ? 3.8 : 3.4, bowTone);
    // arrow
    stroke(g, 10, 0, 26, 0, 2, C.wood[2]);
    poly(
        g,
        [
            [26, -3.2],
            [31, 0],
            [26, 3.2],
        ],
        C.stone[2]
    );
    if (form === 'triple') {
        stroke(g, 12, -5, 24, -7, 1.6, C.wood[2], 0.8);
        stroke(g, 12, 5, 24, 7, 1.6, C.wood[2], 0.8);
    }
}

// ---------------------------------------------------------------- towers

/** Tower art is drawn at design size; the slot scales it by TOWER_SCALE. Origin = slot center. */
export const TOWER_SCALE = 0.72;

function plinth(g: G, y: number, w = 56, h = 20): void {
    groundShadow(g, 3, y + h + 4, w * 0.62, 7);
    slabRect(g, -w / 2, y, w, h, 6, C.stone, 5);
    for (const bx of [-w * 0.25, w * 0.25]) stroke(g, bx, y + 4, bx, y + h - 3, 1.3, C.stone[2], 0.7);
    stroke(g, -w / 2 + 4, y + h * 0.55, w / 2 - 4, y + h * 0.55, 1.3, C.stone[2], 0.7);
}

function pips(g: G, y: number, n: number): void {
    for (let i = 0; i < 3; i++) {
        const x = (i - 1) * 11;
        circle(g, x, y, 5.4, C.slate[1]);
        circle(g, x, y, 4, i < n ? C.gold[1] : C.stone[1]);
    }
}

function crystal(g: G, x: number, y: number, h: number, w: number): void {
    poly(
        g,
        [
            [x, y - h],
            [x + w, y - h * 0.35],
            [x, y + 2],
            [x - w, y - h * 0.35],
        ],
        C.frost[1]
    );
    poly(
        g,
        [
            [x, y - h],
            [x + w, y - h * 0.35],
            [x, y - h * 0.2],
        ],
        C.frost[0]
    );
    poly(
        g,
        [
            [x, y + 2],
            [x - w, y - h * 0.35],
            [x, y - h * 0.2],
        ],
        C.frost[2],
        0.7
    );
}

/**
 * Static tower body (plinth + type-specific body + level details + level pips).
 * Design coords: body around y -30..+12, plinth at +12..+32, pips at +44.
 */
export function drawTowerBody(g: G, type: TurretType, level: number): void {
    g.clear();
    plinth(g, 12);
    if (type === 'archer') {
        slabRect(g, -20, -24, 40, 38, 10, C.sage, 5);
        for (const k of [-1, 0, 1]) rrect(g, k * 13 - 5, -32, 10, 10, 3, k === 0 ? C.sage[1] : C.sage[2]);
        rrect(g, -4, -10, 8, 14, 4, C.slate[1]);
        if (level >= 2) {
            stroke(g, -14, -32, -14, -54, 2.2, C.wood[2]);
            poly(
                g,
                [
                    [-14, -54],
                    [4, -49],
                    [-14, -43],
                ],
                C.sage[1]
            );
        }
        if (level >= 3) {
            poly(
                g,
                [
                    [-22, -32],
                    [0, -56],
                    [22, -32],
                ],
                C.gold[1]
            );
            poly(
                g,
                [
                    [-16, -32],
                    [0, -50],
                    [0, -32],
                ],
                C.gold[0],
                0.8
            );
            circle(g, 0, -58, 3.2, C.gold[2]);
        }
    } else if (type === 'frost') {
        slabRect(g, -18, -2, 36, 16, 6, C.slate, 4);
        crystal(g, 0, 0, 44, 13);
        if (level >= 2) {
            crystal(g, -15, 2, 24, 7);
            crystal(g, 15, 2, 26, 7);
        }
        if (level >= 3) {
            for (const a of [-2.6, -1.57, -0.5]) {
                const x = Math.cos(a) * 32;
                const y = -24 + Math.sin(a) * 18;
                const pts: Array<[number, number]> = [
                    [x, y - 7],
                    [x + 4, y],
                    [x, y + 7],
                    [x - 4, y],
                ];
                poly(g, pts, C.frost[0]);
                g.lineStyle(1.2, C.frost[2], 1);
                g.strokePoints(
                    pts.map(([px, py]) => new Phaser.Math.Vector2(px, py)),
                    true,
                    true
                );
            }
        }
    } else {
        slabCircle(g, 0, -4, 20, C.clay, 5);
        if (level >= 2) {
            strokePath(g, PaperPath.at(-19, 0).quad(0, 8, 19, 0), 3.2, C.slate[1]);
            circle(g, -10, 2.5, 1.8, C.gold[1]);
            circle(g, 10, 2.5, 1.8, C.gold[1]);
        }
    }
    pips(g, 44, level);
}

/**
 * Rotating weapon head, pointing +x (design coords, origin at the head pivot).
 * Pivot positions per type are given by TOWER_HEAD_PIVOT.
 */
export const TOWER_HEAD_PIVOT: Record<TurretType, { x: number; y: number }> = {
    archer: { x: 0, y: -14 },
    frost: { x: 0, y: -22 },
    mortar: { x: 0, y: -6 },
};

export function drawTowerHead(g: G, type: TurretType, level: number): void {
    g.clear();
    if (type === 'archer') {
        stroke(g, 18, -16, 18, 16, 1.1, C.paper[2]);
        strokePath(g, PaperPath.at(18, -16).quad(31, 0, 18, 16), 3.4, C.wood[2]);
        stroke(g, 8, 0, 26, 0, 2.2, C.wood[2]);
        poly(
            g,
            [
                [26, -3.4],
                [32, 0],
                [26, 3.4],
            ],
            C.stone[2]
        );
    } else if (type === 'frost') {
        // a small orbiting shard that points at the target
        const x = 26 + level * 1.5;
        const pts: Array<[number, number]> = [
            [x + 8, 0],
            [x, -5],
            [x - 6, 0],
            [x, 5],
        ];
        poly(g, pts, C.frost[0]);
        poly(
            g,
            [
                [x + 8, 0],
                [x, 5],
                [x - 6, 0],
            ],
            C.frost[2],
            0.8
        );
    } else {
        // mortar barrel(s) out of the clay dome
        const barrels = level >= 3 ? [-6, 6] : [0];
        for (const by of barrels) {
            rrect(g, 4, by - 7, 30, 14, 6, C.slate[2]);
            rrect(g, 24, by - 6, 10, 12, 4, C.slate[0]);
        }
    }
}

export function drawEmptySlot(g: G, locked: boolean): void {
    g.clear();
    if (locked) {
        rrect(g, -24, -8, 48, 22, 7, C.stone[1], 0.55);
        rrect(g, -6, -2, 12, 10, 2.5, C.stone[2], 0.9);
        g.lineStyle(2.4, C.stone[2], 0.9);
        g.strokeCircle(0, -4, 4.5);
        return;
    }
    plinth(g, -10, 52, 22);
    circle(g, 0, -2, 10, C.paper[1]);
    rrect(g, -6, -3.5, 12, 3, 1.5, C.sage[1]);
    rrect(g, -1.5, -8, 3, 12, 1.5, C.sage[1]);
}

// ---------------------------------------------------------------- walls, gate, barricade

/** outward = -1 when enemies come from the left. Origin is the segment center. */
export function drawWall(g: G, w: number, h: number, outward: number): void {
    g.clear();
    const x = -w / 2;
    const y = -h / 2;
    rrect(g, x + 4, y + 7, w, h, 8, INK, 0.14);
    rrect(g, x, y + 5, w, h, 8, C.slate[2]);
    rrect(g, x, y, w, h, 8, C.slate[1]);
    rrect(g, x + 3, y + 3, w - 6, 5, 2.5, C.slate[0], 0.6);
    let row = 0;
    for (let yy = y + 14; yy < y + h - 8; yy += 22, row++) {
        stroke(g, x + 4, yy, x + w - 4, yy, 1.4, C.slate[0], 0.55);
        const vx = row % 2 === 0 ? 0 : (outward * w) / 4;
        if (yy + 22 < y + h - 6) stroke(g, vx, yy, vx, yy + 22, 1.4, C.slate[0], 0.35);
    }
    // battlement teeth on the side that faces the enemy
    const tx = outward < 0 ? x - 5 : x + w - 1;
    for (let yy = y + 6; yy < y + h - 14; yy += 44) rrect(g, tx, yy, 6, 14, 2, C.slate[1]);
}

export function drawWallRubble(g: G, w: number, h: number): void {
    g.clear();
    const rnd = seededRandom(Math.round(w * 31 + h * 7));
    rrect(g, -w / 2 + 3, -h / 2 + 4, w - 6, h - 8, 6, C.slate[0], 0.12);
    for (let i = 0; i < Math.max(4, Math.round(h / 22)); i++) {
        const px = (rnd() - 0.5) * w * 0.8;
        const py = -h / 2 + 10 + rnd() * (h - 20);
        const s = 0.6 + rnd() * 0.6;
        ellipse(g, px, py + 2 * s, 8 * s, 5 * s, C.slate[2]);
        ellipse(g, px, py, 8 * s, 5 * s, C.slate[0]);
    }
    g.lineStyle(2, C.coral[1], 0.45);
    g.strokeRoundedRect(-w / 2 + 3, -h / 2 + 4, w - 6, h - 8, 6);
}

export function drawGate(g: G, w: number, h: number): void {
    g.clear();
    const x = -w / 2;
    const y = -h / 2;
    rrect(g, x + 4, y + 7, w, h, 8, INK, 0.14);
    rrect(g, x - 3, y - 3, w + 6, h + 6, 9, C.slate[2]);
    rrect(g, x, y, w, h, 7, C.wood[1]);
    rrect(g, x + 3, y + 3, w - 6, 6, 3, C.wood[0], 0.6);
    for (let k = 1; k < 4; k++) stroke(g, x + 3, y + (h * k) / 4, x + w - 3, y + (h * k) / 4, 3, C.slate[1]);
    stroke(g, 0, y + 4, 0, y + h - 4, 1.6, C.wood[2]);
    circle(g, -5, 0, 2.4, C.gold[1]);
    circle(g, 5, 0, 2.4, C.gold[1]);
}

export function drawBarricade(g: G, w: number, h: number): void {
    g.clear();
    const x = -w / 2;
    const y = -h / 2;
    groundShadow(g, 3, h / 2 + 4, w * 0.9, 6);
    const n = 3;
    const pw = w / n;
    for (let i = 0; i < n; i++) {
        const px = x + i * pw;
        const top = y + (i === 1 ? 0 : 6);
        const pts: Array<[number, number]> = [
            [px + 1, top + 8],
            [px + pw / 2, top],
            [px + pw - 1, top + 8],
            [px + pw - 1, y + h],
            [px + 1, y + h],
        ];
        poly(
            g,
            pts.map(([a, b]) => [a, b + 4] as const),
            C.wood[2]
        );
        poly(g, pts, C.wood[1]);
        rrect(g, px + 2.5, top + 9, pw * 0.3, h - 16, 2, C.wood[0], 0.55);
    }
    for (const by of [y + h * 0.28, y + h * 0.72]) {
        rrect(g, x - 2, by - 4, w + 4, 8, 3, C.slate[1]);
        circle(g, x + 3, by, 1.8, C.gold[1]);
        circle(g, x + w - 3, by, 1.8, C.gold[1]);
    }
}

// ---------------------------------------------------------------- citadel and forge

export function drawCitadel(g: G, s = 0.9): void {
    g.clear();
    const w = 108 * s;
    groundShadow(g, 4, w / 2 + 12, w * 0.62, 12);
    slabRect(g, -w / 2, -w / 2, w, w, 22 * s, C.slate, 8);
    for (const dx of [-1, 1]) {
        for (const dy of [-1, 1]) {
            slabCircle(g, dx * w * 0.42, dy * w * 0.42, 14 * s, C.slate, 4);
            circle(g, dx * w * 0.42, dy * w * 0.42 - 1, 6 * s, C.slate[2]);
        }
    }
    slabRect(g, -w * 0.3, -w * 0.3, w * 0.6, w * 0.6, 14 * s, C.paper, 4);
    slabCircle(g, 0, 0, 14 * s, C.sage, 3);
    // banner on the top-right tower
    const fx = w * 0.42;
    const fy = -w * 0.42;
    stroke(g, fx, fy, fx, fy - 26 * s, 2.4, C.wood[2]);
    poly(
        g,
        [
            [fx, fy - 26 * s],
            [fx + 20 * s, fy - 20 * s],
            [fx, fy - 13 * s],
        ],
        C.sage[1]
    );
}

export function drawForge(g: G): void {
    g.clear();
    groundShadow(g, 3, 30, 46, 10);
    // smoke puffs
    circle(g, 24, -54, 6, C.stone[1], 0.75);
    circle(g, 29, -66, 8, C.stone[1], 0.75);
    circle(g, 36, -80, 10, C.stone[1], 0.6);
    rrect(g, 16, -42, 16, 28, 4, C.slate[1]);
    rrect(g, 14, -46, 20, 7, 3, C.slate[2]);
    slabRect(g, -40, -18, 80, 44, 12, C.stone, 5);
    // anvil
    fillPath(
        g,
        PaperPath.at(-26, -2)
            .line(4, -2)
            .quad(0, 4, -6, 5)
            .line(-6, 13)
            .line(0, 13)
            .line(0, 18)
            .line(-26, 18)
            .line(-26, 13)
            .line(-20, 13)
            .line(-20, 5)
            .quad(-26, 4, -26, -2),
        C.slate[1]
    );
    ellipse(g, 22, 12, 10, 5, C.gold[1]);
    ellipse(g, 20, 10, 4, 2, C.gold[0]);
}

// ---------------------------------------------------------------- ground decoration

export function drawTuft(g: G, x: number, y: number, s: number): void {
    fillPath(
        g,
        PaperPath.at(x - 7 * s, y)
            .quad(x - 6 * s, y - 9 * s, x - 2 * s, y - 12 * s)
            .quad(x - 2 * s, y - 5 * s, x, y)
            .quad(x + 2 * s, y - 9 * s, x + 7 * s, y - 10 * s)
            .quad(x + 4 * s, y - 4 * s, x + 6 * s, y),
        C.sage[1],
        0.4
    );
}

export function drawPebble(g: G, x: number, y: number, s: number): void {
    ellipse(g, x, y + 2 * s, 8 * s, 5 * s, C.stone[2]);
    ellipse(g, x, y, 8 * s, 5 * s, C.stone[1]);
}

export function drawBush(g: G, x: number, y: number, s: number): void {
    groundShadow(g, x + 2, y + 10 * s, 18 * s, 5 * s, 0.12);
    circle(g, x - 9 * s, y, 10 * s, C.sage[2]);
    circle(g, x + 9 * s, y, 10 * s, C.sage[2]);
    circle(g, x, y - 6 * s, 12 * s, C.sage[1]);
    circle(g, x - 4 * s, y - 10 * s, 5 * s, C.sage[0], 0.7);
}

export function drawFlower(g: G, x: number, y: number): void {
    stroke(g, x, y, x, y + 7, 1.4, C.sage[2]);
    circle(g, x, y, 3, C.gold[1]);
    circle(g, x, y, 1.3, C.coral[1]);
}

export { eyes };


// ---------------------------------------------------------------- engineer sentry

/** Sentry tripod base (origin at its center, design radius ~14) */
export function drawSentryBase(g: G): void {
    g.clear();
    groundShadow(g, 2, 13, 15, 5);
    for (const [x2, y2] of [
        [-13, 12],
        [13, 12],
        [0, 14],
    ] as const) {
        stroke(g, 0, 2, x2, y2, 3.4, C.wood[2]);
    }
    slabCircle(g, 0, 0, 9, C.slate, 3);
}

/** Sentry head, barrel along +x (rotates) */
export function drawSentryHead(g: G): void {
    g.clear();
    rrect(g, 2, -2.6, 15, 5.2, 2, C.slate[2]);
    rrect(g, 14, -3.2, 4, 6.4, 1.4, C.gold[2]);
    slabCircle(g, 0, 0, 6.5, C.gold, 2);
    circle(g, 0, -0.5, 2.2, C.slate[1]);
}
