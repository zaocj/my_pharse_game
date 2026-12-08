/** Pure aiming / hit-test math (no Phaser), shared by combat and unit-tested. */

/** Never lead further than this many seconds ahead (keeps aim sane for odd velocities). */
const MAX_LEAD_SECONDS = 1.2;

/** Shortest distance from point (px, py) to segment (ax, ay)-(bx, by). */
export function distanceToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let t = len2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    const cx = ax + dx * t;
    const cy = ay + dy * t;
    return Math.hypot(px - cx, py - cy);
}

/**
 * Point to aim at so a projectile of `speed` fired from (sx, sy) meets a target at (tx, ty)
 * moving with velocity (vx, vy). Falls back to the current position when no intercept exists.
 */
export function leadAimPoint(sx: number, sy: number, tx: number, ty: number, vx: number, vy: number, speed: number): { x: number; y: number } {
    const rx = tx - sx;
    const ry = ty - sy;
    const a = vx * vx + vy * vy - speed * speed;
    const b = 2 * (rx * vx + ry * vy);
    const c = rx * rx + ry * ry;
    let t: number;
    if (Math.abs(a) < 1e-6) {
        t = b !== 0 ? -c / b : 0;
    } else {
        const disc = b * b - 4 * a * c;
        if (disc < 0) return { x: tx, y: ty };
        const sq = Math.sqrt(disc);
        const t1 = (-b - sq) / (2 * a);
        const t2 = (-b + sq) / (2 * a);
        t = Math.min(t1, t2) > 0 ? Math.min(t1, t2) : Math.max(t1, t2);
    }
    if (!(t > 0)) return { x: tx, y: ty };
    t = Math.min(t, MAX_LEAD_SECONDS);
    return { x: tx + vx * t, y: ty + vy * t };
}
