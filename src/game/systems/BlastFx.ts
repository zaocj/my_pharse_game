import Phaser from 'phaser';
import { PALETTE } from '../config/constants';

/**
 * Mortar blast + fire effects in the paper-craft style (no glow, no full-screen flashing).
 * - mortarBlast: torn-paper crater left on the mat, paper petals folding outward, smoke puffs drifting up
 * - fire fields (Scorched Earth): burnt-paper patch with flickering paper-cut flames and rising embers
 * - burning enemies: a small flame rides on enemies standing in a fire field
 * Everything is pooled or redrawn on shared Graphics, so many mortars late in a run stay cheap.
 */

const CRATER_POOL = 14;
const PETAL_POOL = 48;
const SMOKE_POOL = 28;
const EMBER_POOL = 48;

const FLAME_OUTER = PALETTE.enemyHeavy;
const FLAME_MID = PALETTE.mortarClay;
const FLAME_CORE = PALETTE.goldMustard;
const SMOKE = 0xb8b2a7;

interface Flame {
    dx: number;
    dy: number;
    size: number;
    phase: number;
}

export interface FireField {
    x: number;
    y: number;
    radius: number;
    remaining: number;
    duration: number;
    flames: Flame[];
    emberAccum: number;
    patch: Phaser.GameObjects.Graphics;
}

interface Burning {
    x: number;
    y: number;
    size: number;
    remaining: number;
    phase: number;
}

export class BlastFx {
    private scene: Phaser.Scene;
    private craters: Phaser.GameObjects.Graphics[] = [];
    private craterCursor = 0;
    private petals: Phaser.GameObjects.Graphics[] = [];
    private petalCursor = 0;
    private smokes: Phaser.GameObjects.Arc[] = [];
    private smokeCursor = 0;
    private embers: Phaser.GameObjects.Rectangle[] = [];
    private emberCursor = 0;
    private groundFlameGfx: Phaser.GameObjects.Graphics;
    private bodyFlameGfx: Phaser.GameObjects.Graphics;
    private frostGfx: Phaser.GameObjects.Graphics;
    private fields: FireField[] = [];
    private burning = new Map<object, Burning>();
    private time = 0;

    constructor(scene: Phaser.Scene) {
        this.scene = scene;
        for (let i = 0; i < CRATER_POOL; i++) this.craters.push(scene.add.graphics().setDepth(11).setVisible(false));
        for (let i = 0; i < PETAL_POOL; i++) this.petals.push(scene.add.graphics().setDepth(39).setVisible(false));
        for (let i = 0; i < SMOKE_POOL; i++) this.smokes.push(scene.add.circle(0, 0, 14, SMOKE, 0.5).setDepth(41).setVisible(false));
        for (let i = 0; i < EMBER_POOL; i++) this.embers.push(scene.add.rectangle(0, 0, 4, 4, FLAME_CORE).setDepth(40).setVisible(false));
        this.groundFlameGfx = scene.add.graphics().setDepth(26);
        this.bodyFlameGfx = scene.add.graphics().setDepth(35);
        this.frostGfx = scene.add.graphics().setDepth(35);
    }

    private take<T extends Phaser.GameObjects.GameObject>(pool: T[], cursor: 'craterCursor' | 'petalCursor' | 'smokeCursor' | 'emberCursor'): T {
        const obj = pool[this[cursor]];
        this[cursor] = (this[cursor] + 1) % pool.length;
        this.scene.tweens.killTweensOf(obj);
        return obj;
    }

    /** Extra layers on top of the existing ring burst: crater, folding petals, smoke. */
    public mortarBlast(x: number, y: number, radius: number): void {
        // 1. Torn-paper crater: jagged dark star with a clay rim, lingers then fades
        const crater = this.take(this.craters, 'craterCursor');
        crater.clear().setPosition(x, y).setVisible(true).setAlpha(1).setScale(0.6).setRotation(Math.random() * Math.PI);
        const r = Math.min(34, radius * 0.36);
        const pts = jaggedRing(r, 11, 0.42);
        crater.fillStyle(PALETTE.mortarClay, 0.22);
        crater.fillPoints(asV(pts.map((p) => ({ x: p.x * 1.28, y: p.y * 1.28 }))), true);
        crater.fillStyle(PALETTE.slateDark, 0.24);
        crater.fillPoints(asV(pts), true);
        crater.fillStyle(PALETTE.slateDark, 0.16);
        crater.fillCircle(0, 0, r * 0.38);
        this.scene.tweens.add({ targets: crater, scale: 1, duration: 120, ease: 'Back.easeOut' });
        this.scene.tweens.add({
            targets: crater,
            alpha: 0,
            delay: 900,
            duration: 1300,
            ease: 'Quad.easeIn',
            onComplete: () => crater.setVisible(false),
        });

        // 2. Paper petals fold outward like a popped paper flower
        const count = 7;
        const base = Math.random() * Math.PI * 2;
        const reach = radius * 0.62;
        for (let i = 0; i < count; i++) {
            const g = this.take(this.petals, 'petalCursor');
            const ang = base + (i / count) * Math.PI * 2 + Phaser.Math.FloatBetween(-0.18, 0.18);
            const len = Phaser.Math.FloatBetween(22, 32);
            const color = i % 3 === 0 ? FLAME_CORE : i % 3 === 1 ? FLAME_MID : FLAME_OUTER;
            g.clear().setPosition(x, y).setVisible(true).setAlpha(1).setScale(0.35).setRotation(ang);
            // a folded triangle: lit face + shaded face along the crease
            g.fillStyle(color, 1);
            g.fillTriangle(0, -len * 0.32, len, 0, 0, 0);
            g.fillStyle(shade(color, 0.78), 1);
            g.fillTriangle(0, 0, len, 0, 0, len * 0.32);
            const d = reach * Phaser.Math.FloatBetween(0.75, 1.05);
            this.scene.tweens.add({
                targets: g,
                x: x + Math.cos(ang) * d,
                y: y + Math.sin(ang) * d,
                scale: 1,
                rotation: ang + Phaser.Math.FloatBetween(-0.9, 0.9),
                duration: 240,
                ease: 'Cubic.easeOut',
            });
            this.scene.tweens.add({
                targets: g,
                alpha: 0,
                scale: 0.5,
                delay: 200,
                duration: 220,
                ease: 'Quad.easeIn',
                onComplete: () => g.setVisible(false),
            });
        }

        // 3. Smoke puffs drift up and swell
        for (let i = 0; i < 3; i++) {
            const s = this.take(this.smokes, 'smokeCursor');
            const ox = Phaser.Math.FloatBetween(-radius * 0.3, radius * 0.3);
            s.setPosition(x + ox, y + Phaser.Math.FloatBetween(-6, 6))
                .setVisible(true)
                .setAlpha(0.55)
                .setFillStyle(SMOKE, 0.5)
                .setScale(Phaser.Math.FloatBetween(0.7, 1.1));
            this.scene.tweens.add({
                targets: s,
                y: s.y - Phaser.Math.FloatBetween(26, 42),
                x: s.x + ox * 0.4,
                scale: s.scale * 2.1,
                alpha: 0,
                delay: i * 40,
                duration: Phaser.Math.Between(520, 720),
                ease: 'Sine.easeOut',
                onComplete: () => s.setVisible(false),
            });
        }
    }

    /**
     * Frost crystals on every slowed (chilled) enemy: three folded-paper ice shards around the body,
     * gently bobbing. Redrawn each frame from the live enemy list.
     */
    public drawFrost(list: ReadonlyArray<{ x: number; y: number; radius: number; alive: boolean; isSlowed: boolean }>): void {
        const g = this.frostGfx;
        g.clear();
        const t = this.time;
        for (const e of list) {
            if (!e.alive || !e.isSlowed) continue;
            const r = e.radius;
            const bob = Math.sin(t * 3 + e.x * 0.05) * 1.2;
            iceShard(g, e.x - r * 0.75, e.y - r * 0.55 + bob, r * 0.42, -0.5);
            iceShard(g, e.x + r * 0.7, e.y - r * 0.7 - bob, r * 0.5, 0.45);
            iceShard(g, e.x + r * 0.05, e.y + r * 0.6 + bob * 0.5, r * 0.34, 3.0);
        }
    }

    /** Frozen enemy shatters: blue paper ice shards fly out (big = Glacial Shatter card burst). */
    public frostShatter(x: number, y: number, big: boolean): void {
        const count = big ? 10 : 4;
        const base = Math.random() * Math.PI * 2;
        const reach = big ? 70 : 30;
        for (let i = 0; i < count; i++) {
            const g = this.take(this.petals, 'petalCursor');
            const ang = base + (i / count) * Math.PI * 2 + Phaser.Math.FloatBetween(-0.2, 0.2);
            const len = big ? Phaser.Math.FloatBetween(14, 24) : Phaser.Math.FloatBetween(8, 12);
            const color = i % 3 === 0 ? PALETTE.paperWhite : i % 3 === 1 ? PALETTE.frostBlue : 0xbfe0ff;
            g.clear().setPosition(x, y).setVisible(true).setAlpha(1).setScale(0.5).setRotation(ang);
            g.fillStyle(color, 1);
            g.fillTriangle(0, -len * 0.22, len, 0, 0, 0);
            g.fillStyle(PALETTE.frostBlueDark, 1);
            g.fillTriangle(0, 0, len, 0, 0, len * 0.22);
            const d = reach * Phaser.Math.FloatBetween(0.7, 1.1);
            this.scene.tweens.add({
                targets: g,
                x: x + Math.cos(ang) * d,
                y: y + Math.sin(ang) * d,
                scale: 1,
                rotation: ang + Phaser.Math.FloatBetween(-2.5, 2.5),
                duration: big ? 300 : 220,
                ease: 'Cubic.easeOut',
            });
            this.scene.tweens.add({
                targets: g,
                alpha: 0,
                delay: big ? 260 : 160,
                duration: 240,
                ease: 'Quad.easeIn',
                onComplete: () => g.setVisible(false),
            });
        }
        if (big) {
            for (let i = 0; i < 2; i++) {
                const s = this.take(this.smokes, 'smokeCursor');
                s.setPosition(x + Phaser.Math.Between(-10, 10), y).setVisible(true).setAlpha(0.45).setScale(0.8).setFillStyle(0xdcecff, 0.5);
                this.scene.tweens.add({
                    targets: s,
                    y: s.y - 24,
                    scale: 1.9,
                    alpha: 0,
                    duration: 560,
                    ease: 'Sine.easeOut',
                    onComplete: () => s.setVisible(false),
                });
            }
        }
    }

    /** A burning patch for Scorched Earth. Returns the field so the caller can remove it early. */
    public addFireField(x: number, y: number, radius: number, duration: number): FireField {
        const patch = this.scene.add.graphics().setDepth(11).setPosition(x, y).setRotation(Math.random() * Math.PI);
        const pts = jaggedRing(radius, 22, 0.1);
        patch.fillStyle(PALETTE.mortarClay, 0.14);
        patch.fillPoints(asV(pts), true);
        patch.fillStyle(PALETTE.slateDark, 0.2);
        patch.fillPoints(asV(jaggedRing(radius * 0.68, 14, 0.14)), true);
        patch.lineStyle(2, PALETTE.enemyHeavy, 0.35);
        patch.strokePoints(asV(pts), true);

        const flames: Flame[] = [];
        const n = Phaser.Math.Clamp(Math.round(radius / 11), 4, 9);
        for (let i = 0; i < n; i++) {
            const a = Math.random() * Math.PI * 2;
            const d = Math.sqrt(Math.random()) * radius * 0.82;
            flames.push({ dx: Math.cos(a) * d, dy: Math.sin(a) * d * 0.8, size: Phaser.Math.FloatBetween(0.75, 1.25), phase: Math.random() * 10 });
        }
        flames.sort((p, q) => p.dy - q.dy);
        const field: FireField = { x, y, radius, remaining: duration, duration, flames, emberAccum: 0, patch };
        this.fields.push(field);
        return field;
    }

    public removeFireField(field: FireField): void {
        const i = this.fields.indexOf(field);
        if (i >= 0) this.fields.splice(i, 1);
        field.patch.destroy();
    }

    /** Mark an enemy as burning (refreshes the timer); its flame follows the given position each frame. */
    public setBurning(key: object, x: number, y: number, size: number, seconds = 0.45): void {
        const b = this.burning.get(key);
        if (b) {
            b.x = x;
            b.y = y;
            b.size = size;
            b.remaining = seconds;
            return;
        }
        this.burning.set(key, { x, y, size, remaining: seconds, phase: Math.random() * 10 });
        this.ember(x, y - size * 0.6);
    }

    public hasBurning(): boolean {
        return this.burning.size > 0;
    }

    public trackBurning(key: object, x: number, y: number, alive: boolean): void {
        const b = this.burning.get(key);
        if (!b) return;
        if (!alive) {
            this.burning.delete(key);
            return;
        }
        b.x = x;
        b.y = y;
    }

    public update(dt: number): void {
        this.time += dt;
        const t = this.time;
        const g = this.groundFlameGfx;
        g.clear();
        for (const f of this.fields) {
            f.remaining -= dt;
            const life = Phaser.Math.Clamp(f.remaining / 0.6, 0, 1);
            const grow = Phaser.Math.Clamp((f.duration - f.remaining) / 0.18, 0, 1);
            const k = Math.min(life, grow);
            f.patch.setAlpha(Math.max(0, Math.min(1, f.remaining / 0.6)));
            if (k <= 0) continue;
            for (const fl of f.flames) {
                drawFlame(g, f.x + fl.dx, f.y + fl.dy, 30 * fl.size * k, t, fl.phase);
            }
            f.emberAccum += dt;
            if (f.emberAccum > 0.12) {
                f.emberAccum = 0;
                const fl = f.flames[Math.floor(Math.random() * f.flames.length)];
                this.ember(f.x + fl.dx, f.y + fl.dy - 24 * fl.size);
            }
        }

        const bg = this.bodyFlameGfx;
        bg.clear();
        for (const [key, b] of this.burning) {
            b.remaining -= dt;
            if (b.remaining <= 0) {
                this.burning.delete(key);
                continue;
            }
            const k = Math.min(1, b.remaining / 0.15);
            drawFlame(bg, b.x - b.size * 0.35, b.y - b.size * 0.1, b.size * 0.95 * k, t, b.phase);
            drawFlame(bg, b.x + b.size * 0.3, b.y - b.size * 0.25, b.size * 1.25 * k, t, b.phase + 2.1);
        }
    }

    private ember(x: number, y: number): void {
        const e = this.take(this.embers, 'emberCursor');
        e.setPosition(x + Phaser.Math.FloatBetween(-4, 4), y)
            .setVisible(true)
            .setAlpha(0.95)
            .setScale(Phaser.Math.FloatBetween(0.6, 1.1))
            .setRotation(Math.random() * Math.PI)
            .setFillStyle(Math.random() < 0.6 ? FLAME_CORE : FLAME_MID);
        this.scene.tweens.add({
            targets: e,
            y: y - Phaser.Math.FloatBetween(22, 40),
            x: e.x + Phaser.Math.FloatBetween(-10, 10),
            rotation: e.rotation + Phaser.Math.FloatBetween(-3, 3),
            alpha: 0,
            scale: 0.2,
            duration: Phaser.Math.Between(420, 650),
            ease: 'Sine.easeOut',
            onComplete: () => e.setVisible(false),
        });
    }

    public destroyAll(): void {
        for (const f of this.fields) f.patch.destroy();
        this.fields = [];
        this.burning.clear();
        this.groundFlameGfx.clear();
        this.bodyFlameGfx.clear();
        this.frostGfx.clear();
    }
}

/** Folded paper ice shard: a long diamond with a lit and a shaded half. */
function iceShard(g: Phaser.GameObjects.Graphics, x: number, y: number, len: number, rot: number): void {
    const c = Math.cos(rot);
    const sn = Math.sin(rot);
    const P = (u: number, v: number) => ({ x: x + u * c - v * sn, y: y + u * sn + v * c });
    const tip = P(0, -len);
    const tail = P(0, len * 0.45);
    const l = P(-len * 0.32, 0);
    const r = P(len * 0.32, 0);
    g.fillStyle(0xe6f2ff, 0.95);
    g.fillTriangle(tip.x, tip.y, l.x, l.y, tail.x, tail.y);
    g.fillStyle(PALETTE.frostBlue, 0.95);
    g.fillTriangle(tip.x, tip.y, r.x, r.y, tail.x, tail.y);
    g.lineStyle(1, PALETTE.frostBlueDark, 0.7);
    g.strokeTriangle(tip.x, tip.y, l.x, l.y, r.x, r.y);
}

/** Paper-cut flame: three stacked jagged tongues (outer red-clay, clay, mustard core); height flickers, tip sways. */
function drawFlame(g: Phaser.GameObjects.Graphics, x: number, y: number, h: number, t: number, phase: number): void {
    if (h < 1) return;
    const flick = 1 + 0.16 * Math.sin(t * 9 + phase) + 0.08 * Math.sin(t * 15.3 + phase * 1.7);
    const sway = Math.sin(t * 5.2 + phase) * h * 0.16;
    layer(g, x, y, h * flick, h * 0.62, sway, FLAME_OUTER);
    layer(g, x, y, h * 0.72 * flick, h * 0.44, sway * 0.8, FLAME_MID);
    layer(g, x, y + 1, h * 0.42 * flick, h * 0.24, sway * 0.6, FLAME_CORE);
}

function layer(g: Phaser.GameObjects.Graphics, x: number, y: number, h: number, w: number, sway: number, color: number): void {
    g.fillStyle(color, 1);
    g.fillPoints(asV(
        [
            { x: x - w / 2, y },
            { x: x - w * 0.42, y: y - h * 0.42 },
            { x: x - w * 0.18, y: y - h * 0.3 },
            { x: x + sway, y: y - h },
            { x: x + w * 0.22, y: y - h * 0.5 },
            { x: x + w * 0.34, y: y - h * 0.62 },
            { x: x + w / 2, y },
        ]),
        true
    );
}

function jaggedRing(r: number, n: number, jag: number): Phaser.Types.Math.Vector2Like[] {
    const pts: Phaser.Types.Math.Vector2Like[] = [];
    for (let i = 0; i < n * 2; i++) {
        const a = (i / (n * 2)) * Math.PI * 2;
        const rr = i % 2 === 0 ? r * (1 + Math.random() * jag * 0.5) : r * (1 - jag + Math.random() * jag * 0.4);
        pts.push({ x: Math.cos(a) * rr, y: Math.sin(a) * rr });
    }
    return pts;
}

function shade(color: number, k: number): number {
    const r = Math.round(((color >> 16) & 0xff) * k);
    const gg = Math.round(((color >> 8) & 0xff) * k);
    const b = Math.round((color & 0xff) * k);
    return (r << 16) | (gg << 8) | b;
}

/** Phaser 4 types fill/strokePoints as Vector2[], but only x/y are read. */
function asV(pts: Phaser.Types.Math.Vector2Like[]): Phaser.Math.Vector2[] {
    return pts as Phaser.Math.Vector2[];
}
