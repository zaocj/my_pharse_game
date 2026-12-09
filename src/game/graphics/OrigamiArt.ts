import Phaser from 'phaser';
import type { EnemyType, WeaponForm } from '../config/gameData';
import type { HeroId } from '../config/heroes';
import { circle, ellipse, eyes, fillPath, groundShadow, PaperPath, poly, rrect, stroke, strokePath, TONES, INK } from './PaperArt';

/**
 * v3 "Midnight Desk Origami" characters (heroes, hero weapons, sentry, every enemy).
 * Same contract as EnemyArt / StructureArt: drawn facing right at design size,
 * origin = unit center, only fillPoints / fillCircle / fillRoundedRect / lines.
 *
 * Visual rules
 *  - Every body is a folded sheet: crisp straight edges, 2-4 facets lit from the upper left,
 *    thin white crease lines, a dark "paper thickness" copy shifted down.
 *  - Heroes: sage-green paper + one red accent. Enemies: the kid's red paper army.
 *  - Every unit carries one desk object that explains what it does
 *    (ruler sword, stapler, eraser shield, tape-roll drum, glue stick, firecracker...).
 */

type G = Phaser.GameObjects.Graphics;
type Pt = readonly [number, number];
type Tone = readonly [number, number, number];

const C = {
    ...TONES,
    pencil: [0xffe7a6, 0xf5c451, 0xc9932f] as Tone,
    eraser: [0xf9d9dd, 0xeba7b1, 0xbb7480] as Tone,
    note: [0xfff4b8, 0xffe07a, 0xd6b048] as Tone,
    tape: [0xf3f8f9, 0xd9e7ea, 0xa9c2c8] as Tone,
    red: [0xf08a74, 0xe0604a, 0xa8402f] as Tone,
    deep: [0xd9604f, 0xb8402f, 0x7d2a1f] as Tone,
};
const WHITE = 0xffffff;

// ------------------------------------------------------------------ fold kit

const shift = (pts: ReadonlyArray<Pt>, dx: number, dy: number): Pt[] => pts.map(([x, y]) => [x + dx, y + dy] as const);

/** Paper thickness: the outline in the dark tone, shifted down. */
function thickness(g: G, outline: ReadonlyArray<Pt>, color: number, depth = 4): void {
    poly(g, shift(outline, 0, depth), color);
}

/** A white crease line (mountain fold). */
function crease(g: G, x1: number, y1: number, x2: number, y2: number, a = 0.45, w = 1): void {
    stroke(g, x1, y1, x2, y2, w, WHITE, a);
}

/** Dashed valley fold. */
function valley(g: G, x1: number, y1: number, x2: number, y2: number, color: number, a = 0.5): void {
    const n = Math.max(2, Math.round(Math.hypot(x2 - x1, y2 - y1) / 4));
    for (let i = 0; i < n; i += 2) {
        const t0 = i / n;
        const t1 = Math.min(1, (i + 1) / n);
        g.lineStyle(1, color, a);
        g.lineBetween(x1 + (x2 - x1) * t0, y1 + (y2 - y1) * t0, x1 + (x2 - x1) * t1, y1 + (y2 - y1) * t1);
    }
}

function starPts(cx: number, cy: number, r1: number, r2: number, n = 5, rot = -Math.PI / 2): Pt[] {
    const out: Pt[] = [];
    for (let i = 0; i < n * 2; i++) {
        const a = rot + (Math.PI * i) / n;
        const r = i % 2 === 0 ? r1 : r2;
        out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
    return out;
}

/** Sewing button: rim, face, four holes. */
function button(g: G, x: number, y: number, r: number, tone: Tone, depth = 3): void {
    circle(g, x, y + depth, r, tone[2]);
    circle(g, x, y, r, tone[1]);
    circle(g, x, y, r * 0.74, tone[0], 0.55);
    for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) circle(g, x + dx * r * 0.24, y + dy * r * 0.24, Math.max(1, r * 0.12), tone[2]);
}

/** Hex pencil lying along +x from x0 to x1 (tip at x1 when dir = 1). */
function pencil(g: G, x0: number, x1: number, y: number, w: number, tipRight = true): void {
    const len = x1 - x0;
    const cone = Math.min(w * 1.6, len * 0.25);
    const ferr = w * 0.9;
    const bodyA = tipRight ? x0 + ferr + w * 0.8 : x0 + cone;
    const bodyB = tipRight ? x1 - cone : x1 - ferr - w * 0.8;
    rrect(g, bodyA, y - w / 2 + 1.4, bodyB - bodyA, w, 1, C.pencil[2]);
    rrect(g, bodyA, y - w / 2, bodyB - bodyA, w, 1, C.pencil[1]);
    rrect(g, bodyA, y - w / 2, bodyB - bodyA, w * 0.3, 1, C.pencil[0], 0.9);
    const er = tipRight ? x0 : x1 - w * 0.8;
    const fe = tipRight ? x0 + w * 0.8 : x1 - w * 0.8 - ferr;
    rrect(g, er, y - w / 2, w * 0.8, w, w * 0.3, C.eraser[1]);
    rrect(g, fe, y - w / 2, ferr, w, 0.6, C.stone[2]);
    stroke(g, fe + ferr * 0.5, y - w / 2, fe + ferr * 0.5, y + w / 2, 0.8, C.stone[0], 0.9);
    const tipX = tipRight ? x1 : x0;
    const baseX = tipRight ? x1 - cone : x0 + cone;
    poly(g, [[baseX, y - w / 2], [tipX, y], [baseX, y + w / 2]], C.wood[0]);
    const lead = tipRight ? x1 - cone * 0.35 : x0 + cone * 0.35;
    poly(g, [[lead, y - w * 0.18], [tipX, y], [lead, y + w * 0.18]], INK);
}

/** Shared hero body: a folded sage sheet (octagon) with a centre crease and lit upper-left facet. */
function heroSheet(g: G): void {
    const body: Pt[] = [[-15, -6], [-9, -15], [9, -15], [16, -5], [15, 10], [8, 17], [-8, 17], [-15, 10]];
    thickness(g, body, C.sage[2], 4);
    poly(g, body, C.sage[1]);
    poly(g, [[-15, -6], [-9, -15], [1, -15], [1, 4], [-15, 10]], C.sage[0], 0.5);
    poly(g, [[1, 4], [15, 10], [8, 17], [1, 17]], C.sage[2], 0.3);
    crease(g, 1, -15, 1, 17, 0.35);
    crease(g, -15, 10, 1, 4, 0.3);
    crease(g, 1, 4, 15, 10, 0.25);
}

/** Shared enemy body: a red square folded on both diagonals (four facets). */
function redSquare(g: G, r: number, tone: Tone = C.red): void {
    const sq: Pt[] = [[-r, -r], [r, -r], [r, r], [-r, r]];
    thickness(g, sq, tone[2], 5);
    poly(g, [[-r, -r], [r, -r], [0, 0]], tone[0]);
    poly(g, [[-r, -r], [0, 0], [-r, r]], tone[1]);
    poly(g, [[r, -r], [r, r], [0, 0]], tone[1]);
    poly(g, [[r, -r], [r, r], [0, 0]], tone[2], 0.18);
    poly(g, [[-r, r], [0, 0], [r, r]], tone[2], 0.32);
    crease(g, -r, -r, r, r, 0.3);
    crease(g, r, -r, -r, r, 0.3);
}

// ------------------------------------------------------------------ heroes

/** 游侠 Ranger: pointed origami hood, pleated red paper cape. */
function ranger(g: G): void {
    groundShadow(g, 2, 24, 20);
    // pleated cape: three folds fanning from the clasp
    const clasp: Pt = [-9, -8];
    const capeOut: Pt[] = [clasp, [-25, 5], [-27, 25], [-20, 21], [-13, 27], [-5, 22]];
    thickness(g, capeOut, C.cape[2], 4);
    poly(g, [clasp, [-25, 5], [-27, 25], [-20, 21]], C.cape[0]);
    poly(g, [clasp, [-20, 21], [-13, 27]], C.cape[1]);
    poly(g, [clasp, [-13, 27], [-5, 22]], C.cape[2], 0.85);
    heroSheet(g);
    // origami hood with the tip folded back
    const hood: Pt[] = [[-16, -3], [-15, -28], [-1, -19], [14, -14], [17, -3], [3, -9]];
    thickness(g, hood, 0x005c49, 3);
    poly(g, [[-16, -3], [-15, -28], [-2, -9]], 0x006b55);
    poly(g, [[-15, -28], [-1, -19], [14, -14], [17, -3], [3, -9], [-2, -9]], C.sage[2]);
    poly(g, [[-15, -28], [-1, -19], [-2, -9]], 0x009a7b, 0.8);
    crease(g, -15, -28, -2, -9, 0.4);
    eyes(g, 4, 2, 1, 8, 3.3);
    circle(g, clasp[0], clasp[1] + 1, 3, C.gold[1]);
    circle(g, clasp[0], clasp[1] + 1, 1.3, C.gold[2]);
}

/** 先锋 Vanguard: origami samurai helmet (kabuto), button shield on the back. */
function vanguard(g: G): void {
    groundShadow(g, 2, 24, 20.5);
    button(g, -16, 6, 11, C.wood, 4);
    heroSheet(g);
    // kabuto: dome + horns + side flaps, silver paper with a red front fold
    const horns: Array<Pt[]> = [
        [[-3, -16], [-20, -33], [-11, -15]],
        [[3, -16], [20, -33], [11, -15]],
    ];
    for (const h of horns) thickness(g, h, C.gold[2], 2);
    poly(g, horns[0], C.gold[1]);
    poly(g, horns[1], C.gold[0]);
    const dome: Pt[] = [[-18, -4], [-12, -20], [0, -24], [12, -20], [18, -4]];
    thickness(g, dome, C.slate[0], 3);
    poly(g, dome, C.stone[1]);
    poly(g, [[-18, -4], [-12, -20], [0, -24], [0, -4]], C.stone[0]);
    crease(g, 0, -24, 0, -4, 0.6);
    // side flaps (fukigaeshi)
    poly(g, [[-18, -6], [-24, 0], [-14, -1]], C.stone[2]);
    poly(g, [[18, -6], [24, 0], [14, -1]], C.stone[2]);
    // brim band and the red front fold (Jack's red accent)
    poly(g, [[-19, -7], [19, -7], [17, -2], [-17, -2]], C.stone[2]);
    poly(g, [[0, -19], [6, -8], [0, -3], [-6, -8]], C.cape[1]);
    poly(g, [[0, -19], [-6, -8], [0, -3]], C.cape[0]);
    eyes(g, 3, 4, 1, 9, 3.2);
}

/** 工程师 Engineer: newspaper boat hat, ring-sticker goggles, binder-clip backpack. */
function engineer(g: G): void {
    groundShadow(g, 2, 24, 20);
    // binder clip on the back (black jaws + silver handles)
    stroke(g, -19, -10, -25, -22, 1.8, C.stone[2]);
    stroke(g, -15, -10, -19, -23, 1.8, C.stone[1]);
    const clip: Pt[] = [[-25, -8], [-13, -8], [-11, 12], [-27, 12]];
    thickness(g, clip, C.slate[2], 3);
    poly(g, clip, C.slate[1]);
    poly(g, [[-25, -8], [-13, -8], [-14, -2], [-26, -2]], C.slate[0]);
    heroSheet(g);
    // boat hat folded from newsprint-yellow paper
    const hat: Pt[] = [[-18, -7], [0, -31], [18, -7]];
    thickness(g, hat, C.pencil[2], 3);
    poly(g, [[-18, -7], [0, -31], [0, -7]], C.pencil[0]);
    poly(g, [[0, -31], [18, -7], [0, -7]], C.pencil[1]);
    poly(g, [[-8, -9], [0, -21], [8, -9]], C.pencil[2], 0.3);
    crease(g, 0, -31, 0, -9, 0.5);
    rrect(g, -20, -10, 40, 6, 1, C.pencil[2]);
    rrect(g, -20, -11, 40, 5.5, 1, C.pencil[1]);
    for (const x of [-16, -6, 4]) stroke(g, x, -8.3, x + 7, -8.3, 0.9, INK, 0.28); // newsprint lines
    // goggles: white reinforcement-ring stickers
    stroke(g, -15, 2, 15, 2, 2, C.slate[1]);
    for (const dx of [-0.5, 9.5]) {
        g.lineStyle(2.2, C.paper[0], 1);
        g.strokeCircle(dx, 2, 5.2);
        g.lineStyle(0.8, C.stone[2], 1);
        g.strokeCircle(dx, 2, 6.3);
    }
    eyes(g, 4.5, 2, 1, 10, 3.2);
}

function heroWeapon(g: G, form: WeaponForm): void {
    if (form === 'longbow' || form === 'triple') {
        // folded paper-strip bow (angular, like a creased strip) + rubber-band string
        const col = form === 'triple' ? C.gold : C.wood;
        const arc: Pt[] = [[17, -16], [23, -10], [26, 0], [23, 10], [17, 16]];
        g.lineStyle(1.3, 0xd98c6c, 1);
        g.lineBetween(17, -16, 17, 16);
        let p = PaperPath.at(arc[0][0], arc[0][1]);
        for (const [x, y] of arc.slice(1)) p = p.line(x, y);
        strokePath(g, p, 4, col[2]);
        strokePath(g, p, 2, col[0], 0.8);
        // toothpick arrow with a paper flag
        stroke(g, 8, 0, 30, 0, 1.8, C.wood[0]);
        poly(g, [[30, -1], [34, 0], [30, 1]], C.wood[2]);
        poly(g, [[8, 0], [13, -4], [14, 0]], C.paper[0]);
        poly(g, [[8, 0], [14, 0], [13, 4]], C.paper[2]);
        if (form === 'triple') {
            stroke(g, 11, -6, 28, -8, 1.4, C.wood[0], 0.85);
            stroke(g, 11, 6, 28, 8, 1.4, C.wood[0], 0.85);
        }
        return;
    }
    if (form === 'crossbow') {
        // clothespin crossbow with a popsicle-stick prod
        rrect(g, 6, -2.5, 22, 6, 1.5, C.wood[2]);
        rrect(g, 6, -3.5, 22, 6, 1.5, C.wood[1]);
        circle(g, 14, 0, 3.2, C.stone[2]);
        circle(g, 14, 0, 1.6, C.stone[0]);
        rrect(g, 24, -13, 4.5, 26, 2.2, C.wood[0]);
        g.lineStyle(1.1, 0xd98c6c, 1);
        g.lineBetween(26, -12, 10, 0);
        g.lineBetween(26, 12, 10, 0);
        return;
    }
    if (form === 'sword') {
        // steel ruler sword with cm ticks
        rrect(g, 9, -2.5, 9, 5, 1.5, C.wood[2]);
        rrect(g, 17, -6, 3.5, 12, 1, C.gold[2]);
        const bl = (dy: number): Pt[] => [[20, -3.2 + dy], [44, -3.2 + dy], [47, 0 + dy], [44, 3.2 + dy], [20, 3.2 + dy]];
        poly(g, bl(1.6), C.stone[2]);
        poly(g, bl(0), C.stone[1]);
        rrect(g, 20, -3.2, 24, 1.6, 0.5, C.stone[0], 0.95);
        for (let i = 0; i < 9; i++) stroke(g, 22 + i * 2.6, -3.2, 22 + i * 2.6, i % 2 === 0 ? 0.6 : -1, 0.6, INK, 0.55);
        circle(g, 22.5, 1.8, 0.9, C.stone[2]);
        return;
    }
    if (form === 'twinblades') {
        // two snap-off craft knives
        for (const [y, x0] of [[-7, 13], [7, 11]] as const) {
            rrect(g, x0, y - 2.6, 11, 5.2, 1.8, C.pencil[2]);
            rrect(g, x0, y - 3, 11, 5, 1.8, C.pencil[1]);
            const bl: Pt[] = [[x0 + 11, y - 2.2], [x0 + 26, y - 2.2], [x0 + 30, y + 2.2], [x0 + 11, y + 2.2]];
            poly(g, shift(bl, 0, 1.2), C.stone[2]);
            poly(g, bl, C.stone[1]);
            for (const k of [16, 20, 24]) stroke(g, x0 + k, y + 2.2, x0 + k + 1.6, y - 2.2, 0.6, INK, 0.45);
        }
        return;
    }
    if (form === 'greataxe') {
        // pencil haft + folded cardstock axe head bound with tape
        pencil(g, 2, 44, 0, 4.4, true);
        const head: Pt[] = [[30, -3], [35, -16], [45, -14], [41, 0], [45, 14], [35, 16], [30, 3]];
        poly(g, shift(head, 0, 2), C.stone[2]);
        poly(g, head, C.stone[1]);
        poly(g, [[30, -3], [35, -16], [45, -14], [41, 0], [30, 0]], C.stone[0]);
        crease(g, 30, 0, 41, 0, 0.7);
        rrect(g, 28, -4.5, 6, 9, 1, C.tape[1], 0.9);
        return;
    }
    if (form === 'nailgun') {
        // stapler
        circle(g, 19, 2, 3.4, C.slate[0]);
        rrect(g, 18, 3.5, 24, 5, 2, C.slate[2]);
        const arm: Pt[] = [[18, 0], [20, -4], [41, -3], [43, 1], [41, 3.5], [18, 3.5]];
        poly(g, shift(arm, 0, 1.4), C.cape[2]);
        poly(g, arm, C.cape[1]);
        poly(g, [[20, -4], [41, -3], [42, -1], [20, -1.4]], C.cape[0], 0.9);
        rrect(g, 42, 0.4, 2.4, 3.6, 0.6, C.stone[0]);
        return;
    }
    if (form === 'scattergun') {
        // two-hole punch
        rrect(g, 8, 2, 24, 5, 1.6, C.slate[2]);
        rrect(g, 10, -7, 20, 8, 2, C.frost[2]);
        rrect(g, 10, -7, 20, 3, 1.4, C.frost[1]);
        for (const x of [14, 25]) {
            rrect(g, x - 2.5, -10, 5, 4, 1, C.stone[2]);
            circle(g, x, 4.5, 1.4, C.paper[0]);
        }
        return;
    }
    if (form === 'rivetcannon') {
        // hot glue gun
        rrect(g, 6, -5.5, 24, 10, 3.5, C.slate[2]);
        rrect(g, 6, -6.5, 24, 10, 3.5, C.slate[1]);
        rrect(g, 0, -3.5, 7, 4, 1.5, C.paper[0], 0.85); // glue stick in the back
        poly(g, [[30, -4], [37, -1], [30, 2]], C.stone[2]);
        rrect(g, 12, 3, 6, 9, 2, C.slate[1]);
        circle(g, 38, -1, 1.6, C.paper[0]);
    }
}

/** Engineer sentry base: a big binder clip standing on its silver handles. */
function sentryBase(g: G): void {
    groundShadow(g, 2, 14, 15, 5);
    stroke(g, -2, 0, -13, 12, 2, C.stone[1]);
    stroke(g, 2, 0, 13, 12, 2, C.stone[1]);
    const clip: Pt[] = [[-9, -6], [9, -6], [11, 8], [-11, 8]];
    thickness(g, clip, C.slate[2], 3);
    poly(g, clip, C.slate[1]);
    poly(g, [[-9, -6], [9, -6], [9.5, -1], [-9.5, -1]], C.slate[0]);
}

/** Engineer sentry head: a pencil barrel along +x (rotates). */
function sentryHead(g: G): void {
    pencil(g, -5, 21, 0, 5.4, true);
    circle(g, 0, 0, 2.4, C.stone[2]);
}

// ------------------------------------------------------------------ enemies

/** 步兵 Infantry: folded square, army headband, matchstick club. */
function infantry(g: G, sh: G): void {
    groundShadow(sh, 2, 24, 19.5);
    redSquare(g, 16);
    rrect(g, -16, -16, 32, 6, 1, C.slate[1]);
    rrect(g, -14, -15, 28, 1.6, 0.8, C.slate[0]);
    poly(g, [[-16, -13], [-24, -16], [-22, -9]], C.slate[1]);
    eyes(g, 3, 3, 1, 9, 3.4);
    stroke(g, 14, 8, 30, -10, 3.4, C.wood[0]);
    ellipse(g, 31.5, -12, 4.6, 5.4, C.deep[2]);
    ellipse(g, 30.5, -13.5, 2, 2.2, C.red[0], 0.8);
}

/** 疾跑斥候 Scout: a paper dart with eyes. */
function scout(g: G, sh: G): void {
    groundShadow(sh, 0, 22, 20);
    for (const [y, l] of [[-8, 10], [2, 14], [10, 8]] as const) stroke(g, -24, y, -24 - l, y, 2, C.red[0], 0.7);
    thickness(g, [[26, 0], [-20, -15], [-18, 10]], C.red[2], 4);
    poly(g, [[26, 0], [-20, -15], [-11, -2]], C.red[0]);
    poly(g, [[26, 0], [-11, -2], [-18, 10]], C.red[1]);
    poly(g, [[26, 0], [-18, 10], [-7, 12]], C.red[2]);
    crease(g, 26, 0, -11, -2, 0.55);
    eyes(g, 3, 3, 1, 7, 2.9);
}

/** 重甲攻城锤 Siege ram: cardboard box cart, pencil ram, button wheels. */
function siege(g: G, sh: G): void {
    groundShadow(sh, 2, 30, 32);
    pencil(g, 12, 54, 2, 7, true);
    const box: Pt[] = [[-24, -12], [22, -12], [22, 16], [-24, 16]];
    thickness(g, box, C.wood[2], 5);
    poly(g, box, C.wood[1]);
    poly(g, [[-24, -12], [22, -12], [22, -4], [-24, -4]], C.wood[0], 0.6);
    rrect(g, -6, -12, 9, 28, 0.5, C.tape[1], 0.75); // packing tape
    // open flaps
    poly(g, [[-24, -12], [-30, -22], [-9, -22], [-4, -12]], C.wood[2]);
    poly(g, [[22, -12], [27, -21], [7, -21], [2, -12]], C.wood[1]);
    // red origami driver between the flaps
    poly(g, [[-9, -12], [-1, -27], [7, -12]], C.red[1]);
    poly(g, [[-9, -12], [-1, -27], [-1, -12]], C.red[0]);
    eyes(g, 0, -15, 1, 6, 2.3);
    for (const wx of [-14, 12]) button(g, wx, 18, 7.5, C.slate, 2);
}

/** 远程投矛手 Spear thrower: origami fox, toothpick javelin. */
function spear(g: G, sh: G): void {
    groundShadow(sh, 0, 23, 18);
    stroke(g, -24, 14, 30, 2, 2.4, C.wood[0]);
    poly(g, [[30, 0.9], [35, 1], [30, 3.2]], C.wood[2]);
    poly(g, [[-24, 14], [-18, 9], [-17, 13]], C.paper[0]);
    const face: Pt[] = [[-16, -6], [16, -6], [0, 17]];
    thickness(g, face, C.red[2], 4);
    poly(g, [[-16, -6], [0, -6], [0, 17]], C.red[0]);
    poly(g, [[0, -6], [16, -6], [0, 17]], C.red[1]);
    for (const s of [-1, 1]) {
        poly(g, [[s * 16, -6], [s * 13, -22], [s * 3, -6]], s < 0 ? C.red[1] : C.red[2]);
        poly(g, [[s * 13, -10], [s * 12, -17], [s * 7, -7]], C.paper[2], 0.7);
    }
    crease(g, 0, -6, 0, 17, 0.4);
    poly(g, [[-2, 13], [2, 13], [0, 17]], INK);
    eyes(g, 3, 1, 1, 9, 3);
}

/** 盾卫 Shield guard: heavy square behind a pink eraser shield. */
function shield(g: G, sh: G, broken: boolean): void {
    groundShadow(sh, 2, 24, 21);
    redSquare(g, 16, C.deep);
    eyes(g, 1, 1, 1, 8, 3.2, true);
    if (!broken) {
        const er: Pt[] = [[16, -22], [28, -22], [28, 22], [16, 22]];
        thickness(g, er, C.eraser[2], 4);
        poly(g, er, C.eraser[1]);
        poly(g, [[16, -22], [28, -22], [28, -14], [16, -14]], C.eraser[0]);
        rrect(g, 15, -6, 14, 18, 0.5, C.frost[1]);
        rrect(g, 15, -6, 14, 4, 0.5, C.frost[0]);
        stroke(g, 18, 6, 26, 6, 1, WHITE, 0.8);
        stroke(g, 18, 9, 24, 9, 1, WHITE, 0.6);
    } else {
        poly(g, [[18, -16], [27, -14], [25, -4], [17, -6]], C.eraser[1]);
        poly(g, [[20, 4], [29, 8], [26, 17], [18, 14]], C.eraser[1]);
        for (const [x, y] of [[31, 0], [33, 12], [22, -2]] as const) circle(g, x, y, 1.4, C.eraser[2]);
    }
}

/** 纸鸢 Kite: faceted diamond kite on bamboo sticks, bow-tie tail. */
function kite(g: G, sh: G): void {
    sh.fillStyle(INK, 0.1);
    sh.fillEllipse(-4, 36, 34, 10);
    g.lineStyle(1.3, C.slate[0], 1);
    const p = PaperPath.at(-19, 0).quad(-27, 8, -34, 3).quad(-40, -2, -47, 5);
    g.strokePoints(p.points(), false, false);
    for (const [bx, by, col] of [[-32, 4, C.gold[1]], [-44, 2, C.red[0]]] as const) {
        poly(g, [[bx - 4, by - 3.5], [bx, by], [bx - 4, by + 3.5]], col);
        poly(g, [[bx + 4, by - 3.5], [bx, by], [bx + 4, by + 3.5]], col);
    }
    const T: Pt = [0, -20], R: Pt = [23, 0], B: Pt = [0, 20], L: Pt = [-19, 0];
    thickness(g, [T, R, B, L], C.red[2], 4);
    poly(g, [T, R, [0, 0]], C.red[0]);
    poly(g, [R, B, [0, 0]], C.red[1]);
    poly(g, [B, L, [0, 0]], C.red[2], 0.9);
    poly(g, [L, T, [0, 0]], C.red[1]);
    stroke(g, 0, -19, 0, 19, 1.4, C.wood[0], 0.95);
    stroke(g, -18, 0, 22, 0, 1.4, C.wood[0], 0.95);
    eyes(g, 7, -6, 1, 7, 2.7);
}

/** 工兵 Sapper: thumbtack helmet, staple remover jaws. */
function sapper(g: G, sh: G): void {
    groundShadow(sh, 2, 24, 20);
    const hex: Pt[] = [];
    for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i;
        hex.push([Math.cos(a) * 18, Math.sin(a) * 16.5]);
    }
    thickness(g, hex, C.clay[2], 5);
    poly(g, hex, C.clay[1]);
    poly(g, [hex[3], hex[4], hex[5], [0, 0]], C.clay[0], 0.8);
    crease(g, hex[3][0], hex[3][1], hex[0][0], hex[0][1], 0.3);
    // thumbtack helmet (pickelhaube)
    ellipse(g, 0, -13, 15, 5, C.gold[2]);
    fillPath(g, PaperPath.at(-12, -13).quad(-11, -24, 0, -24).quad(11, -24, 12, -13).line(-12, -13), C.gold[1]);
    ellipse(g, -4, -20, 5, 2.2, C.gold[0], 0.85);
    stroke(g, 0, -24, 0, -34, 2, C.stone[2]);
    poly(g, [[-1, -34], [0, -38], [1, -34]], C.stone[2]);
    eyes(g, 3, 1, 1, 8, 3);
    // staple remover held forward
    const up: Pt[] = [[14, -3], [28, -11], [36, -5], [30, -1]];
    const dn: Pt[] = [[14, 5], [28, 13], [36, 7], [30, 3]];
    poly(g, shift(up, 0, 1.5), C.slate[2]);
    poly(g, up, C.slate[1]);
    poly(g, shift(dn, 0, 1.5), C.slate[2]);
    poly(g, dn, C.slate[0]);
    poly(g, [[33, -6], [37, -4], [34, -2]], C.stone[0]);
    poly(g, [[33, 8], [37, 6], [34, 4]], C.stone[0]);
    circle(g, 15, 1, 2.6, C.stone[2]);
}

/** 战鼓手 Drummer: tape-roll drum, pencil drumsticks. */
function drummer(g: G, sh: G, auraR: number): void {
    if (auraR > 0) {
        g.fillStyle(C.red[1], 0.05);
        g.fillCircle(0, 0, auraR);
        const n = Math.round(auraR / 6);
        for (let i = 0; i < n; i += 2) {
            g.lineStyle(1.5, C.red[1], 0.4);
            g.beginPath();
            g.arc(0, 0, auraR, (i / n) * Math.PI * 2, ((i + 1) / n) * Math.PI * 2, false);
            g.strokePath();
        }
    }
    groundShadow(sh, 2, 25, 21);
    const oct: Pt[] = [];
    for (let i = 0; i < 8; i++) {
        const a = (Math.PI / 4) * i + Math.PI / 8;
        oct.push([Math.cos(a) * 18, Math.sin(a) * 18]);
    }
    thickness(g, oct, C.deep[2], 5);
    poly(g, oct, C.deep[1]);
    poly(g, [oct[4], oct[5], oct[6], [0, 0]], C.deep[0], 0.8);
    eyes(g, 0, -8, 1, 8, 3);
    // tape roll drum
    ellipse(g, 0, 11, 14, 8.5, C.tape[2]);
    ellipse(g, 0, 8, 14, 8.5, C.tape[1], 0.95);
    ellipse(g, -3, 5.5, 7, 3, WHITE, 0.6);
    ellipse(g, 0, 8, 7, 4.2, C.wood[1]);
    ellipse(g, 0, 8.6, 5, 2.8, C.wood[2]);
    // pencil sticks
    for (const s of [-1, 1]) {
        stroke(g, s * 4, 5, s * 18, -13, 2.6, C.pencil[1]);
        circle(g, s * 18, -13, 2.3, C.eraser[1]);
    }
}

/** 潜行刺客 Infiltrator: translucent tracing-paper ninja, origami shuriken. */
function infiltrator(g: G, sh: G): void {
    groundShadow(sh, 2, 24, 18, undefined, 0.09);
    const scarf: Pt[] = [[-10, -4], [-30, -10], [-26, -2], [-34, 2], [-10, 3]];
    poly(g, scarf, C.paper[2], 0.55);
    const body: Pt[] = [[0, -19], [16, -8], [16, 12], [0, 18], [-16, 12], [-16, -8]];
    poly(g, shift(body, 0, 4), C.stone[2], 0.5);
    poly(g, body, C.paper[0], 0.62);
    poly(g, [[0, -19], [-16, -8], [-16, 12], [0, 0]], C.paper[2], 0.5);
    g.lineStyle(1.2, C.slate[0], 0.55);
    g.strokePoints(body.map(([x, y]) => new Phaser.Math.Vector2(x, y)), true, true);
    valley(g, 0, -19, 0, 18, C.slate[0], 0.4);
    rrect(g, -16, -5, 32, 8, 2, C.slate[1]);
    eyes(g, 4, -1, 1, 9, 2.8, true);
    // origami shuriken (two-colour pinwheel)
    const sx = 24, sy = 6;
    for (let i = 0; i < 4; i++) {
        const a = (Math.PI / 2) * i + 0.3;
        const tip: Pt = [sx + Math.cos(a) * 10, sy + Math.sin(a) * 10];
        const side: Pt = [sx + Math.cos(a + 0.9) * 4.5, sy + Math.sin(a + 0.9) * 4.5];
        const back: Pt = [sx + Math.cos(a - 0.8) * 3.5, sy + Math.sin(a - 0.8) * 3.5];
        poly(g, [[sx, sy], back, tip, side], i % 2 === 0 ? C.slate[1] : C.red[1]);
    }
    circle(g, sx, sy, 1.6, C.paper[0]);
}

/** 火药桶兵 Bomber: a walking paper firecracker. */
function bomber(g: G, sh: G): void {
    groundShadow(sh, 2, 25, 18);
    poly(g, [[-9, 16], [-14, 23], [-3, 22]], C.deep[2]);
    poly(g, [[7, 16], [12, 23], [2, 22]], C.deep[2]);
    rrect(g, -13, -16, 26, 37, 4, C.deep[2]);
    rrect(g, -13, -19, 26, 37, 4, C.cape[1]);
    rrect(g, -13, -19, 9, 37, 3, C.cape[0], 0.6);
    for (const y of [-19, 11]) {
        rrect(g, -13.5, y, 27, 7, 2, C.gold[2]);
        rrect(g, -13.5, y, 27, 4, 2, C.gold[1]);
    }
    for (const y of [-6, 0, 6]) stroke(g, -9, y + 4, 9, y - 4, 0.9, C.gold[0], 0.5);
    eyes(g, 2, -3, 1, 8, 3, true);
    // fuse + spark
    strokePath(g, PaperPath.at(0, -19).quad(2, -26, 8, -27).quad(12, -28, 13, -33), 1.8, INK);
    poly(g, starPts(14, -35, 6.5, 2.6, 6), C.gold[1]);
    circle(g, 14, -35, 2, WHITE);
}

/** 符纸医者 Mender: a sticky-note talisman with a band-aid, glue-stick staff. */
function mender(g: G, sh: G): void {
    groundShadow(sh, 2, 24, 19);
    // glue stick staff
    rrect(g, 19, -10, 7, 26, 2, C.stone[2]);
    rrect(g, 19, -12, 7, 26, 2, C.paper[0]);
    rrect(g, 19, -20, 7, 9, 2, C.gem[1]);
    rrect(g, 19, -20, 3, 9, 1.5, C.gem[0], 0.7);
    const note: Pt[] = [[-16, -16], [16, -16], [16, 6], [6, 16], [-16, 16]];
    thickness(g, note, C.note[2], 4);
    poly(g, note, C.note[1]);
    poly(g, [[-16, -16], [16, -16], [16, -10], [-16, -10]], C.note[2], 0.35); // sticky strip
    poly(g, [[16, 6], [6, 16], [8, 8]], C.note[0]); // peeled corner
    poly(g, [[16, 6], [8, 8], [6, 16]], C.note[2], 0.4);
    // red-ink talisman stroke
    stroke(g, -10, -7, -10, 11, 1.8, C.cape[1], 0.85);
    for (const y of [-4, 1, 6]) stroke(g, -13, y, -7, y, 1.3, C.cape[1], 0.85);
    // band-aid across the face
    const ba: Pt[] = [[-5, 13], [13, -3], [16, 0], [-2, 16]];
    poly(g, ba, 0xe9c29a);
    poly(g, [[2, 7], [7, 2], [10, 5], [5, 10]], 0xf6dfc4);
    eyes(g, 2, -3, 1, 8, 3);
}

/** 纸鹤 Crane: classic origami crane in red paper. */
function crane(g: G, sh: G): void {
    sh.fillStyle(INK, 0.1);
    sh.fillEllipse(-2, 36, 34, 10);
    poly(g, [[0, -1], [12, -26], [8, 3]], C.red[2]); // far wing
    poly(g, shift([[-12, 5], [0, -2], [13, 5], [0, 11]], 0, 3), C.red[2]);
    poly(g, [[-11, 2], [-29, -16], [-2, 9]], C.red[1]); // tail
    poly(g, [[-11, 2], [-29, -16], [-6, 4]], C.red[0]);
    poly(g, [[-12, 5], [0, -2], [13, 5], [0, 11]], C.red[1]); // body
    poly(g, [[-12, 5], [0, -2], [0, 11]], C.red[0]);
    poly(g, [[8, 4], [24, -17], [12, 6]], C.red[1]); // neck
    poly(g, [[21, -16], [25, -19], [30, -10]], C.red[2]); // head fold
    poly(g, [[-4, 3], [-16, -27], [6, 3]], C.red[1]); // near wing
    poly(g, [[-4, 3], [-16, -27], [-6, -2]], C.red[0]);
    crease(g, -16, -27, 1, 3, 0.45);
    circle(g, 23.5, -15.5, 2.3, WHITE);
    circle(g, 24.2, -15.3, 1.2, INK);
}

// ------------------------------------------------------------------ bosses

function halo(g: G, r: number): void {
    const pts: Pt[] = [];
    for (let i = 0; i < 16; i++) {
        const a = (Math.PI * 2 * i) / 16;
        const rr = r * (i % 2 === 0 ? 1.5 : 1.25);
        pts.push([Math.cos(a) * rr, Math.sin(a) * rr]);
    }
    poly(g, pts, C.red[1], 0.35);
}

/** 纸甲巨像 Colossus: cereal-box torso, red folded head, paper crown, crumpled-paper fists. */
function colossus(g: G, sh: G, enraged: boolean): void {
    groundShadow(sh, 3, 52, 46);
    if (enraged) halo(g, 42);
    const torso: Pt[] = [[-32, -24], [32, -24], [36, 38], [-36, 38]];
    thickness(g, torso, C.wood[2], 7);
    poly(g, torso, C.wood[1]);
    poly(g, [[-32, -24], [0, -24], [0, 38], [-36, 38]], C.wood[0], 0.55);
    for (const y of [-12, 0, 12, 24]) stroke(g, -30, y, 30, y, 1, C.wood[2], 0.35); // corrugation
    rrect(g, -6, -24, 12, 62, 0.5, C.tape[1], 0.7);
    // crumpled paper fists
    for (const s of [-1, 1]) {
        const cx = s * 44, cy = 12;
        const ball: Pt[] = [];
        for (let i = 0; i < 9; i++) {
            const a = (Math.PI * 2 * i) / 9;
            const rr = 14 + ((i * 7) % 3) * 1.6;
            ball.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
        }
        thickness(g, ball, C.stone[2], 4);
        poly(g, ball, C.stone[1]);
        poly(g, [ball[4], ball[5], ball[6], [cx, cy]], C.stone[0]);
        poly(g, [ball[0], ball[1], [cx + 3, cy + 2]], C.stone[2], 0.6);
        crease(g, cx - 8, cy - 4, cx + 6, cy + 6, 0.7);
        crease(g, cx + 2, cy - 10, cx - 3, cy + 9, 0.6);
    }
    // red folded head
    const hy = -40;
    const H = 23;
    const hs: Pt[] = [[-H, hy - H], [H, hy - H], [H, hy + H], [-H, hy + H]];
    thickness(g, hs, C.deep[2], 5);
    poly(g, [[-H, hy - H], [H, hy - H], [0, hy]], C.deep[0]);
    poly(g, [[-H, hy - H], [0, hy], [-H, hy + H]], C.deep[1]);
    poly(g, [[H, hy - H], [H, hy + H], [0, hy]], C.deep[1]);
    poly(g, [[-H, hy + H], [0, hy], [H, hy + H]], C.deep[2], 0.5);
    crease(g, -H, hy - H, H, hy + H, 0.25);
    crease(g, H, hy - H, -H, hy + H, 0.25);
    eyes(g, 4, hy + 2, 1, 16, 5.6, true);
    // birthday paper crown
    const cy0 = hy - H + 2;
    const crown: Pt[] = [[-18, cy0], [-18, cy0 - 16], [-9, cy0 - 6], [0, cy0 - 20], [9, cy0 - 6], [18, cy0 - 16], [18, cy0]];
    thickness(g, crown, C.gold[2], 3);
    poly(g, crown, C.gold[1]);
    poly(g, [[-18, cy0], [-18, cy0 - 16], [-9, cy0 - 6], [0, cy0 - 20], [0, cy0]], C.gold[0], 0.7);
    for (const [x, y, col] of [[-9, cy0 - 3, C.red[1]], [9, cy0 - 3, C.frost[1]], [0, cy0 - 9, C.sage[1]]] as const) circle(g, x, y, 2.4, col);
}

/** 纸鸢母舰 Mothership: a giant six-sided rokkaku kite with a painted face, towing kites. */
function mothership(g: G, sh: G, enraged: boolean): void {
    sh.fillStyle(INK, 0.1);
    sh.fillEllipse(-6, 80, 90, 20);
    if (enraged) halo(g, 46);
    // tail of bows
    g.lineStyle(1.6, C.slate[0], 1);
    g.strokePoints(PaperPath.at(-36, 30).quad(-52, 50, -70, 40).quad(-86, 30, -96, 46).points(), false, false);
    for (const [bx, by] of [[-58, 46], [-80, 34]] as const) {
        poly(g, [[bx - 6, by - 5], [bx, by], [bx - 6, by + 5]], C.gold[1]);
        poly(g, [[bx + 6, by - 5], [bx, by], [bx + 6, by + 5]], C.gold[1]);
    }
    const hx: Pt[] = [[0, -46], [38, -32], [38, 30], [0, 46], [-38, 30], [-38, -32]];
    thickness(g, hx, C.deep[2], 6);
    poly(g, [hx[0], hx[1], [0, 0]], C.red[0]);
    poly(g, [hx[1], hx[2], [0, 0]], C.red[1]);
    poly(g, [hx[2], hx[3], [0, 0]], C.deep[1]);
    poly(g, [hx[3], hx[4], [0, 0]], C.deep[1]);
    poly(g, [hx[4], hx[5], [0, 0]], C.red[1]);
    poly(g, [hx[5], hx[0], [0, 0]], C.red[0]);
    // bamboo spars
    stroke(g, 0, -44, 0, 44, 2.4, C.wood[0]);
    stroke(g, -37, -30, 37, -30, 2.4, C.wood[0]);
    stroke(g, -37, 28, 37, 28, 2.4, C.wood[0]);
    // painted face (kid's crayon)
    circle(g, 0, -2, 20, C.note[1]);
    circle(g, -3, -6, 14, C.note[0], 0.6);
    eyes(g, 3, -4, 1, 14, 5, true);
    stroke(g, -6, 9, 10, 9, 2.4, INK);
    // tethered small kites
    for (const [ox, oy] of [[-62, -34], [-58, 6]] as const) {
        g.lineStyle(1, C.slate[0], 0.6);
        g.lineBetween(-38, -10, ox, oy);
        const k = 9;
        poly(g, [[ox, oy - k], [ox + k + 2, oy], [ox, oy]], C.red[0]);
        poly(g, [[ox + k + 2, oy], [ox, oy + k], [ox, oy]], C.red[1]);
        poly(g, [[ox, oy + k], [ox - k, oy], [ox, oy]], C.red[2]);
        poly(g, [[ox - k, oy], [ox, oy - k], [ox, oy]], C.red[1]);
    }
}

/** 攻城塔 Siege tower: stacked matchboxes, rubber-band slingshot, sticky-note flag. */
function siegeTower(g: G, sh: G, enraged: boolean): void {
    groundShadow(sh, 3, 58, 46);
    if (enraged) halo(g, 46);
    const boxes = [
        { y: 22, h: 28, w: 64 },
        { y: -8, h: 28, w: 58 },
        { y: -36, h: 26, w: 52 },
    ];
    for (const b of boxes) {
        const x = -b.w / 2;
        rrect(g, x, b.y + 5, b.w, b.h, 2, C.wood[2]);
        rrect(g, x, b.y, b.w, b.h, 2, C.wood[1]);
        rrect(g, x, b.y, b.w, b.h * 0.3, 2, C.wood[0], 0.6);
        rrect(g, x, b.y, 5, b.h, 1, C.deep[2]); // striking strip
        rrect(g, x + b.w - 5, b.y, 5, b.h, 1, C.deep[2]);
    }
    // middle drawer slid open: match heads + eyes in the dark
    rrect(g, 6, -4, 30, 20, 2, C.slate[2]);
    rrect(g, 30, -4, 6, 20, 1, C.wood[0]);
    for (const y of [-1, 4, 9]) {
        stroke(g, 10, y + 2, 28, y + 2, 2, C.wood[0]);
        circle(g, 29, y + 2, 2.2, C.deep[1]);
    }
    eyes(g, -10, 6, 1, 12, 4.2, true);
    // slingshot on the roof with an eraser loaded
    stroke(g, -4, -36, -4, -48, 3.2, C.wood[0]);
    stroke(g, -4, -48, -12, -60, 3.2, C.wood[0]);
    stroke(g, -4, -48, 6, -60, 3.2, C.wood[0]);
    g.lineStyle(1.4, 0xd98c6c, 1);
    g.lineBetween(-12, -60, -18, -52);
    g.lineBetween(6, -60, -18, -52);
    rrect(g, -24, -56, 9, 7, 1.5, C.eraser[1]);
    // sticky-note flag on a toothpick
    stroke(g, 20, -36, 20, -66, 1.6, C.wood[0]);
    poly(g, [[20, -66], [36, -64], [34, -54], [20, -54]], C.note[1]);
    poly(g, [[20, -66], [36, -64], [36, -62], [20, -63]], C.note[2], 0.5);
    for (const wx of [-22, 22]) button(g, wx, 54, 10, C.slate, 3);
}

/** Elite: a gold star sticker (the kid's "good job" reward) + ring. */
function eliteMark(g: G, r: number): void {
    g.lineStyle(2.6, C.gold[1], 1);
    g.strokeCircle(0, 0, r);
    const st = starPts(0, -r - 4, 10, 4.4, 5, -Math.PI / 2 + 0.2);
    poly(g, shift(st, 0, 2), C.gold[2]);
    poly(g, st, C.gold[1]);
    poly(g, starPts(-1.5, -r - 5.5, 4, 1.8, 5, -Math.PI / 2 + 0.2), C.gold[0]);
}

// ------------------------------------------------------------------ entry points

export function drawOrigamiHero(g: G, hero: HeroId): void {
    g.clear();
    if (hero === 'vanguard') vanguard(g);
    else if (hero === 'engineer') engineer(g);
    else ranger(g);
}

export function drawOrigamiWeapon(g: G, form: WeaponForm): void {
    g.clear();
    heroWeapon(g, form);
}

export function drawOrigamiSentryBase(g: G): void {
    g.clear();
    sentryBase(g);
}

export function drawOrigamiSentryHead(g: G): void {
    g.clear();
    sentryHead(g);
}

export interface OrigamiEnemyOptions {
    elite: boolean;
    enraged: boolean;
    shieldBroken: boolean;
    /** Drummer aura radius in design units (0 = none; the game draws the live aura separately) */
    auraRadius: number;
    /** Radius of the elite ring in design units */
    eliteRadius: number;
}

/** Draws an enemy into body + shadow graphics at design size, facing right. */
export function drawOrigamiEnemy(g: G, sh: G, type: EnemyType, o: OrigamiEnemyOptions): void {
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
            drummer(g, sh, o.auraRadius);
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
    if (o.elite && type !== 'colossus' && type !== 'mothership' && type !== 'siegeTower') eliteMark(g, o.eliteRadius);
}
