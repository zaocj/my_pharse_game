import Phaser from 'phaser';
import { EnemyType } from '../config/gameData';
import {
    circle,
    ellipse,
    eyes,
    fillPath,
    groundShadow,
    hexPoints,
    INK,
    PaperPath,
    poly,
    rrect,
    slabCircle,
    slabPoly,
    slabRect,
    stroke,
    strokePath,
    TONES,
} from './PaperArt';

type G = Phaser.GameObjects.Graphics;

/**
 * v2 enemy silhouettes, drawn facing right (+x) at "design size":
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

function infantry(g: G, sh: G): void {
    const r = 17;
    groundShadow(sh, 2, r + 7, r * 1.15);
    slabRect(g, -r, -r, 2 * r, 2 * r, 7, C.coral);
    rrect(g, -r, -r, 2 * r, 8, 5, C.slate[1]);
    rrect(g, -r + 3, -r + 1.5, 2 * r - 6, 2.2, 1.1, C.slate[0]);
    eyes(g, 3, 1, 1, 9, 3.4);
    const hx = r + 2;
    stroke(g, hx, 4, hx + 22, -10, 6, C.stone[2]);
    stroke(g, hx, 4, hx + 22, -10, 3.4, C.stone[0]);
    stroke(g, hx - 3, -1, hx + 4, 9, 3.6, C.gold[2]);
    circle(g, hx, 4, 3, C.wood[2]);
}

function scout(g: G, sh: G): void {
    const r = 17;
    groundShadow(sh, 0, r + 5, r * 1.1);
    [-8, 0, 8].forEach((dy, i) => stroke(g, -(r + 6 + i * 3), dy, -(r + 16 + i * 3), dy, 2.4, C.coral[0]));
    strokePath(g, PaperPath.at(-r * 0.4, -2).quad(-(r + 10), -12, -(r + 20), -4), 4.5, C.gold[1]);
    slabPoly(
        g,
        [
            [r + 4, 0],
            [-r, -r * 0.9],
            [-r * 0.55, 0],
            [-r, r * 0.9],
        ],
        C.coral,
        4
    );
    eyes(g, 1, -1, 1, 7, 2.9);
}

function siege(g: G, sh: G): void {
    const w = 50;
    const h = 30;
    const x = -w / 2;
    const y = -h / 2 - 4;
    groundShadow(sh, 2, h / 2 + 10, w * 0.62);
    slabRect(g, x, y, w, h, 6, C.wood);
    for (let i = 1; i < 4; i++) stroke(g, x + 4, y + (h * i) / 4, x + w - 4, y + (h * i) / 4, 1.4, C.wood[2], 0.55);
    rrect(g, x + w * 0.34, y - 10, 18, 14, 5, C.coral[1]);
    eyes(g, x + w * 0.34 + 11, y - 4, 1, 6, 2.4);
    const rx = w / 2 - 4;
    rrect(g, rx, -6, 22, 9, 3, C.wood[2]);
    const hx = rx + 22;
    rrect(g, hx - 12, -11, 12, 19, 4, C.slate[1]);
    circle(g, hx - 6, -6, 1.8, C.gold[1]);
    circle(g, hx - 6, 3, 1.8, C.gold[1]);
    for (const wx of [x + w * 0.22, x + w * 0.78]) {
        circle(g, wx, y + h + 3, 8, C.slate[1]);
        circle(g, wx, y + h + 3, 5.2, C.slate[0]);
        stroke(g, wx - 5, y + h + 3, wx + 5, y + h + 3, 1.6, C.slate[1]);
        stroke(g, wx, y + h - 2, wx, y + h + 8, 1.6, C.slate[1]);
        circle(g, wx, y + h + 3, 1.8, C.gold[1]);
    }
}

function spear(g: G, sh: G): void {
    const r = 16;
    groundShadow(sh, 0, r + 7, r * 1.15);
    // quiver on the back, tilted
    const qa = Phaser.Math.DegToRad(-18);
    const qx = -r - 4;
    const q = [
        [-4, -r * 0.9],
        [4, -r * 0.9],
        [4, r * 0.5],
        [-4, r * 0.5],
    ].map(([px, py]) => [qx + px * Math.cos(qa) - py * Math.sin(qa), px * Math.sin(qa) + py * Math.cos(qa)] as const);
    poly(g, q, C.wood[1]);
    slabCircle(g, 0, 0, r, C.coral);
    fillPath(g, PaperPath.at(-r * 0.85, -r * 0.45).quad(0, -r * 1.35, r * 0.85, -r * 0.45), C.heavy[1]);
    eyes(g, 3, 1, 1, 8, 3.2);
    const y0 = 6;
    stroke(g, -(r + 8), y0 + 5, r + 12, y0 - 3, 3.6, C.wood[2]);
    const tx = r + 12;
    const ty = y0 - 3;
    poly(
        g,
        [
            [tx, ty - 5],
            [tx + 13, ty - 1],
            [tx, ty + 4],
        ],
        C.stone[2]
    );
    poly(
        g,
        [
            [tx, ty - 3],
            [tx + 9, ty - 1],
            [tx, ty + 1],
        ],
        C.stone[0]
    );
}

function shield(g: G, sh: G, broken: boolean): void {
    const r = 17;
    groundShadow(sh, 2, r + 7, r * 1.25);
    slabRect(g, -r, -r, 2 * r, 2 * r, 7, C.coral);
    eyes(g, -1, 0, 1, 8, 3.2, true);
    if (!broken) {
        const sx = r + 3;
        const p = PaperPath.at(sx, -r * 1.25)
            .quad(sx + 14, 0, sx, r * 1.25)
            .line(sx - 7, r * 1.1)
            .quad(sx + 5, 0, sx - 7, -r * 1.1);
        fillPath(g, p, C.slate[2], 1, 0, 4);
        fillPath(g, p, C.slate[1]);
        circle(g, sx + 3, 0, 3.6, C.gold[1]);
        circle(g, sx + 3, -r * 0.75, 1.6, C.gold[0]);
        circle(g, sx + 3, r * 0.75, 1.6, C.gold[0]);
    } else {
        const sx = r + 6;
        poly(
            g,
            [
                [sx, -14],
                [sx + 7, -6],
                [sx + 2, -2],
            ],
            C.slate[1]
        );
        poly(
            g,
            [
                [sx + 4, 6],
                [sx + 10, 14],
                [sx, 16],
            ],
            C.slate[1]
        );
    }
}

function kiteBody(g: G, r: number, ox = 0, oy = 0): void {
    const T: [number, number] = [ox, oy - r];
    const R: [number, number] = [ox + r + 4, oy];
    const B: [number, number] = [ox, oy + r];
    const L: [number, number] = [ox - r, oy];
    const O: [number, number] = [ox, oy];
    poly(
        g,
        [T, R, B, L].map(([x, y]) => [x, y + 4] as const),
        C.coral[2]
    );
    poly(g, [T, R, O], C.coral[0]);
    poly(g, [R, B, O], C.coral[1]);
    poly(g, [B, L, O], C.coral[0]);
    poly(g, [L, T, O], C.coral[1]);
    stroke(g, T[0], T[1] + 2, B[0], B[1] - 2, 1.3, C.paper[1], 0.8);
    stroke(g, L[0] + 2, L[1], R[0] - 2, R[1], 1.3, C.paper[1], 0.8);
}

function kite(g: G, sh: G): void {
    const r = 19;
    // airborne: shadow far below the body
    groundShadow(sh, -4, 26 + 10, r * 0.9, r * 0.26, 0.11);
    strokePath(g, PaperPath.at(-r, 0).quad(-r - 10, 8, -r - 18, 2).quad(-r - 26, -4, -r - 34, 6), 1.6, C.slate[0]);
    const bows: Array<[number, number, number]> = [
        [-r - 12, 6, C.gold[1]],
        [-r - 26, 4, C.coral[0]],
    ];
    for (const [bx, by, col] of bows) {
        poly(
            g,
            [
                [bx - 4, by - 3],
                [bx + 4, by + 3],
                [bx - 4, by + 3],
                [bx + 4, by - 3],
            ],
            col
        );
    }
    kiteBody(g, r);
    eyes(g, 5, -2, 1, 7, 2.7);
}

function sapper(g: G, sh: G): void {
    const r = 17;
    groundShadow(sh, 2, r + 7, r * 1.2);
    slabPoly(g, hexPoints(0, 0, r), C.clay);
    fillPath(g, PaperPath.at(-r * 0.9, -r * 0.35).quad(0, -r * 1.35, r * 0.9, -r * 0.35), C.gold[1]);
    circle(g, 4, -r * 0.62, 3.2, C.paper[0]);
    circle(g, 4, -r * 0.62, 1.6, C.gold[2]);
    eyes(g, 2, 3, 1, 8, 3);
    const hx = r - 2;
    stroke(g, hx, r * 0.7, hx + 12, -r * 0.9, 3.4, C.wood[2]);
    strokePath(g, PaperPath.at(hx + 2, -r * 1.05).quad(hx + 12, -r * 1.35, hx + 22, -r * 0.55), 4.2, C.slate[1]);
}

/** Infiltrator: dark hooded paper figure with a violet scarf and a short dagger. */
function infiltrator(g: G, sh: G): void {
    const r = 17;
    groundShadow(sh, 2, r + 6, r * 1.1);
    slabCircle(g, 0, 0, r, C.slate);
    // hood peak, pulled forward
    fillPath(
        g,
        PaperPath.at(-r, 0)
            .quad(-r * 0.7, -r * 1.55, r * 0.55, -r * 1.15)
            .quad(r * 1.05, -r * 0.4, r * 0.9, 0)
            .quad(0, -r * 0.55, -r, 0),
        C.slate[2]
    );
    // violet scarf trailing behind
    fillPath(
        g,
        PaperPath.at(-r * 0.6, r * 0.2)
            .quad(-r * 1.4, r * 0.25, -r * 1.6, r * 0.9)
            .quad(-r * 1.1, r * 0.75, -r * 0.4, r * 0.55)
            .line(-r * 0.6, r * 0.2),
        C.gem[1]
    );
    rrect(g, -r * 0.75, r * 0.18, r * 1.5, 5, 2.5, C.gem[1]);
    eyes(g, 4, -2, 1, 7.5, 2.8);
    const hx = r - 1;
    stroke(g, hx - 3, 6, hx + 3, 1, 3.2, C.wood[2]);
    stroke(g, hx + 2, 2, hx + 15, -6, 3, C.stone[0]);
}

/** Powder Keg: a wooden barrel on the run, iron hoops, lit fuse with a spark. */
function bomber(g: G, sh: G): void {
    const r = 17;
    groundShadow(sh, 2, r + 6, r * 1.15);
    slabRect(g, -r, -r * 0.85, 2 * r, r * 1.8, 8, C.wood);
    // staves
    for (const x of [-r * 0.45, 0, r * 0.45]) stroke(g, x, -r * 0.7, x, r * 0.75, 1.2, C.wood[2], 0.55);
    // iron hoops
    rrect(g, -r - 1, -r * 0.5, 2 * r + 2, 4.5, 2, C.slate[1]);
    rrect(g, -r - 1, r * 0.4, 2 * r + 2, 4.5, 2, C.slate[1]);
    // skull-ish warning stamp
    circle(g, -2, r * 0.0 - 1, 5.5, C.paper[1]);
    stroke(g, -5, -4, 1, 2, 1.6, C.coral[2]);
    stroke(g, 1, -4, -5, 2, 1.6, C.coral[2]);
    eyes(g, 8, -r * 0.18, 1, 6.5, 2.6, true);
    // fuse + spark
    strokePath(g, PaperPath.at(2, -r * 0.85).quad(4, -r - 8, 12, -r - 9), 2.4, C.slate[0]);
    poly(
        g,
        [
            [12, -r - 18],
            [15, -r - 11],
            [22, -r - 9],
            [15, -r - 6],
            [12, -r + 1],
            [9, -r - 6],
            [2, -r - 9],
            [9, -r - 11],
        ],
        C.gold[1]
    );
    circle(g, 12, -r - 9, 3, C.coral[1]);
}

/** Talisman Mender: sage-robed figure with a paper hat, holding a talisman strip forward. */
function mender(g: G, sh: G): void {
    const r = 17;
    groundShadow(sh, 2, r + 6, r * 1.1);
    slabCircle(g, 0, 0, r, C.sage);
    // folded paper hat
    poly(
        g,
        [
            [-r * 0.95, -r * 0.45],
            [r * 0.2, -r * 1.55],
            [r * 0.95, -r * 0.45],
        ],
        C.paper[2]
    );
    poly(
        g,
        [
            [-r * 0.95, -r * 0.45],
            [r * 0.2, -r * 1.55],
            [r * 0.05, -r * 0.45],
        ],
        C.paper[0]
    );
    eyes(g, 3, -1, 1, 7, 2.7);
    // talisman strip with red marks, held out front
    rrect(g, r - 3, -r * 0.75, 9, r * 1.5, 1.5, C.paper[2]);
    rrect(g, r - 4, -r * 0.8, 9, r * 1.5, 1.5, C.paper[0]);
    stroke(g, r + 0.5, -r * 0.55, r + 0.5, r * 0.45, 1.6, C.coral[1]);
    stroke(g, r - 2, -r * 0.2, r + 3, -r * 0.2, 1.6, C.coral[1]);
    stroke(g, r - 2, r * 0.15, r + 3, r * 0.15, 1.6, C.coral[1]);
    // green cross on the robe
    rrect(g, -r * 0.55, r * 0.25, 9, 3, 1, C.paper[0]);
    rrect(g, -r * 0.55 + 3, r * 0.25 - 3, 3, 9, 1, C.paper[0]);
}

/** Paper Crane: white origami bird flying right, coral crest; an ink under-layer keeps it readable on paper ground. */
function crane(g: G, sh: G): void {
    const r = 18;
    groundShadow(sh, -2, 26 + 10, r * 0.95, r * 0.24, 0.11);
    type Pts = Array<[number, number]>;
    const farWing: Pts = [
        [-4, -2],
        [-r * 0.6, -r * 1.45],
        [r * 0.35, -3],
    ];
    const body: Pts = [
        [-r * 1.25, -r * 0.55],
        [-r * 0.2, r * 0.45],
        [r * 0.55, r * 0.05],
        [-r * 0.1, -r * 0.2],
    ];
    const belly: Pts = [
        [-r * 0.1, -r * 0.2],
        [-r * 0.2, r * 0.45],
        [r * 0.55, r * 0.05],
    ];
    const neck: Pts = [
        [r * 0.3, 0],
        [r * 1.05, -r * 0.95],
        [r * 0.55, 0.05 * r],
    ];
    const beak: Pts = [
        [r * 1.05, -r * 0.95],
        [r * 1.5, -r * 0.7],
        [r * 0.95, -r * 0.7],
    ];
    const nearWing: Pts = [
        [-r * 0.35, -r * 0.05],
        [r * 0.25, -r * 1.55],
        [r * 0.4, -r * 0.05],
    ];
    // ink under-layer (paper-cut depth), slightly down-right of every piece
    for (const pts of [farWing, body, neck, beak, nearWing]) {
        poly(
            g,
            pts.map(([x, y]) => [x + 1.2, y + 2.6] as const),
            C.slate[1],
            0.85
        );
    }
    poly(g, farWing, C.coral[0]);
    poly(g, body, C.stone[1]);
    poly(g, belly, C.paper[0]);
    poly(g, neck, C.paper[1]);
    poly(g, beak, C.gold[1]);
    poly(g, nearWing, C.paper[0]);
    stroke(g, -r * 0.35, -r * 0.05, r * 0.25, -r * 1.55, 1.2, C.stone[2], 0.9);
    circle(g, r * 0.98, -r * 1.02, 3, C.coral[1]);
    circle(g, r * 0.93, -r * 0.82, 1.9, INK);
}

function drummer(g: G, sh: G, auraR: number): void {
    const r = 18;
    if (auraR > 0) {
        // very faint reach disc + dashed edge (several drummers must not paint the field pink)
        circle(sh, 0, 0, auraR, C.coral[1], 0.035);
        const dashes = Math.max(12, Math.round(auraR / 5));
        sh.lineStyle(1.4, C.coral[1], 0.32);
        for (let i = 0; i < dashes; i++) {
            const a0 = (i / dashes) * Math.PI * 2;
            const a1 = a0 + (Math.PI * 2) / dashes / 2.2;
            sh.beginPath();
            sh.arc(0, 0, auraR, a0, a1, false);
            sh.strokePath();
        }
    }
    groundShadow(sh, 2, r + 7, r * 1.2);
    slabCircle(g, 0, 0, r, C.heavy);
    eyes(g, 0, -r * 0.42, 1, 8, 3);
    ellipse(g, 0, r * 0.38 + 3, r * 0.72, r * 0.42, C.gold[2]);
    ellipse(g, 0, r * 0.38, r * 0.72, r * 0.42, C.gold[1]);
    g.lineStyle(2, C.coral[2], 1);
    g.strokeEllipse(0, r * 0.38, r * 1.44, r * 0.84, 24);
    stroke(g, -r * 0.2, r * 0.3, -r * 0.95, -r * 0.6, 2.6, C.wood[2]);
    circle(g, -r * 0.95, -r * 0.6, 2.6, C.paper[1]);
    stroke(g, r * 0.2, r * 0.3, r * 0.95, -r * 0.6, 2.6, C.wood[2]);
    circle(g, r * 0.95, -r * 0.6, 2.6, C.paper[1]);
}

function enragedHalo(g: G, r: number): void {
    const pts: Array<[number, number]> = [];
    for (let i = 0; i < 16; i++) {
        const a = (Math.PI * 2 * i) / 16;
        const rr = r * (i % 2 === 0 ? 1.5 : 1.25);
        pts.push([Math.cos(a) * rr, Math.sin(a) * rr]);
    }
    poly(g, pts, C.coral[1], 0.38);
}

function colossus(g: G, sh: G, enraged: boolean): void {
    const r = 40;
    groundShadow(sh, 3, r + 12, r * 1.15);
    if (enraged) enragedHalo(g, r);
    slabRect(g, -r, -r, 2 * r, 2 * r, 14, C.heavy, 7);
    slabRect(g, -r - 8, -r * 0.62, 20, 26, 7, C.slate, 4);
    slabRect(g, r - 12, -r * 0.62, 20, 26, 7, C.slate, 4);
    slabRect(g, -r * 0.55, r * 0.08, r * 1.1, r * 0.66, 8, C.coral, 3);
    for (const k of [-1, 0, 1]) rrect(g, k * 12 - 2, r * 0.2, 4, r * 0.45, 2, C.heavy[2], 0.5);
    poly(
        g,
        [
            [-16, -r + 2],
            [-16, -r - 12],
            [-8, -r - 4],
            [0, -r - 16],
            [8, -r - 4],
            [16, -r - 12],
            [16, -r + 2],
        ],
        C.gold[1]
    );
    circle(g, 0, -r - 4, 3, C.coral[1]);
    eyes(g, 4, -r * 0.38, 1, 16, 5.4, true);
}

function mothership(g: G, sh: G, enraged: boolean): void {
    const r = 44;
    groundShadow(sh, -6, r + 34, r * 1.05, r * 0.22, 0.1);
    if (enraged) enragedHalo(g, r * 0.95);
    for (const dy of [-r * 0.55, r * 0.55]) {
        poly(
            g,
            [
                [-r * 0.9, dy * 0.2],
                [-r * 0.15, dy * 1.45],
                [r * 0.6, dy * 0.2],
            ],
            C.coral[0],
            0.9
        );
    }
    const T: [number, number] = [0, -r * 0.72];
    const R: [number, number] = [r + 10, 0];
    const B: [number, number] = [0, r * 0.72];
    const L: [number, number] = [-r, 0];
    const O: [number, number] = [0, 0];
    poly(
        g,
        [T, R, B, L].map(([x, y]) => [x, y + 6] as const),
        C.coral[2]
    );
    poly(g, [T, R, O], C.coral[0]);
    poly(g, [R, B, O], C.coral[1]);
    poly(g, [B, L, O], C.coral[0]);
    poly(g, [L, T, O], C.coral[1]);
    slabCircle(g, 4, 0, 15, C.gold, 3);
    eyes(g, 6, 0, 1, 10, 4, true);
    // two small escort kites trailing behind
    for (const [ox, oy] of [
        [-r - 18, -r * 0.6],
        [-r - 10, r * 0.75],
    ] as const) {
        kiteBody(g, 9.5, ox, oy);
    }
}

function siegeTower(g: G, sh: G, enraged: boolean): void {
    const w = 60;
    const h = 92;
    const x = -w / 2;
    const y = -h / 2;
    groundShadow(sh, 3, y + h + 12, w * 0.75);
    if (enraged) enragedHalo(g, 46);
    slabRect(g, x, y + 10, w, h - 10, 6, C.wood, 6);
    for (let i = 1; i < 6; i++) {
        const yy = y + 10 + ((h - 10) * i) / 6;
        stroke(g, x + 5, yy, x + w - 5, yy, 1.4, C.wood[2], 0.5);
    }
    stroke(g, x + 8, y + 16, x + w - 8, y + h - 8, 2.2, C.wood[2], 0.5);
    stroke(g, x + w - 8, y + 16, x + 8, y + h - 8, 2.2, C.wood[2], 0.5);
    poly(
        g,
        [
            [x - 6, y + 14],
            [0, y - 12],
            [x + w + 6, y + 14],
        ],
        C.slate[1]
    );
    poly(
        g,
        [
            [x + 4, y + 10],
            [0, y - 6],
            [0, y + 10],
        ],
        C.slate[0],
        0.7
    );
    stroke(g, 0, y - 12, 0, y - 36, 2.6, C.wood[2]);
    poly(
        g,
        [
            [0, y - 36],
            [22, y - 30],
            [0, y - 24],
        ],
        C.coral[1]
    );
    rrect(g, -14, y + 24, 28, 20, 5, C.slate[2]);
    eyes(g, 2, y + 34, 1, 10, 4, true);
    const ax = w / 2 - 6;
    stroke(g, ax, y + h * 0.55, ax + 28, y + h * 0.18, 5, C.wood[2]);
    circle(g, ax + 28, y + h * 0.18, 8, C.slate[1]);
    circle(g, ax + 26, y + h * 0.16, 3, C.slate[0]);
    for (const wx of [x + w * 0.2, x + w * 0.8]) {
        circle(g, wx, y + h + 2, 10, C.slate[1]);
        circle(g, wx, y + h + 2, 6.5, C.slate[0]);
        circle(g, wx, y + h + 2, 2.4, C.gold[1]);
    }
}

function eliteRing(g: G, r: number): void {
    g.lineStyle(3, C.gold[1], 1);
    g.strokeCircle(0, 0, r);
    g.lineStyle(1.4, C.gold[0], 0.9);
    const n = 18;
    for (let i = 0; i < n; i++) {
        const a0 = (i / n) * Math.PI * 2;
        g.beginPath();
        g.arc(0, 0, r + 4, a0, a0 + (Math.PI * 2) / n / 2, false);
        g.strokePath();
    }
    poly(
        g,
        [
            [-8, -r - 2],
            [-8, -r - 12],
            [-3, -r - 7],
            [0, -r - 14],
            [3, -r - 7],
            [8, -r - 12],
            [8, -r - 2],
        ],
        C.gold[1]
    );
}

/** Draws an enemy into body + shadow graphics at design size, facing right. */
export function drawEnemyArt(g: G, sh: G, type: EnemyType, o: EnemyArtOptions): void {
    switch (type) {
        case 'infantry':
            infantry(g, sh);
            break;
        case 'scout':
            scout(g, sh);
            break;
        case 'siege':
            siege(g, sh);
            break;
        case 'spear':
            spear(g, sh);
            break;
        case 'shield':
            shield(g, sh, o.shieldBroken);
            break;
        case 'kite':
            kite(g, sh);
            break;
        case 'sapper':
            sapper(g, sh);
            break;
        case 'drummer':
            drummer(g, sh, o.auraRadius / o.scale);
            break;
        case 'infiltrator':
            infiltrator(g, sh);
            break;
        case 'bomber':
            bomber(g, sh);
            break;
        case 'mender':
            mender(g, sh);
            break;
        case 'crane':
            crane(g, sh);
            break;
        case 'colossus':
            colossus(g, sh, o.enraged);
            break;
        case 'mothership':
            mothership(g, sh, o.enraged);
            break;
        case 'siegeTower':
            siegeTower(g, sh, o.enraged);
            break;
    }
    if (o.elite && !['colossus', 'mothership', 'siegeTower'].includes(type)) {
        eliteRing(g, DESIGN_RADIUS[type] + 10);
    }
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
