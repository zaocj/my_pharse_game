import { FrontDef, FRONTS, MAP } from '../config/constants';

export type BattlefieldRegion = 'leftWild' | 'safe' | 'rightWild';

/**
 * Signed distance outward from a front's wall centerline.
 * Positive = outside the wall (toward the wilds), negative = inside toward the Citadel.
 */
export function outward(x: number, front: FrontDef): number {
    return (x - front.wallLineX) * front.dir;
}

/** X coordinate of the wall face facing the wilds. */
export function outerEdgeX(front: FrontDef): number {
    return front.wallLineX + front.dir * MAP.wallHalfWidth;
}

/** X coordinate of the wall face facing the central safe zone. */
export function innerEdgeX(front: FrontDef): number {
    return front.wallLineX - front.dir * MAP.wallHalfWidth;
}

/** Standing X position just outside the wall for melee attackers of given radius. */
export function stopXOutside(front: FrontDef, radius: number, gap = 4): number {
    return outerEdgeX(front) + front.dir * (radius + gap);
}

/** Standing X position just outside an outpost barricade for melee attackers. */
export function stopXOutsideBarricade(
    barricadeX: number,
    barricadeWidth: number,
    front: FrontDef,
    radius: number,
    gap = 4
): number {
    return barricadeX + front.dir * (barricadeWidth / 2 + radius + gap);
}

/** Signed distance outward from an arbitrary X point along a front's outward normal. */
export function outwardFrom(x: number, refX: number, front: FrontDef): number {
    return (x - refX) * front.dir;
}

/** Returns which major horizontal zone an X coordinate lies in. */
export function regionOf(x: number): BattlefieldRegion {
    if (outward(x, FRONTS.left) > 0) return 'leftWild';
    if (outward(x, FRONTS.right) > 0) return 'rightWild';
    return 'safe';
}

/** Returns true if X is inside the central Citadel safe healing zone. */
export function isInSafeZone(x: number): boolean {
    return x > MAP.safeZoneMinX && x < MAP.safeZoneMaxX;
}

/**
 * Pure frontal-shield check.
 * `faceDir` is the enemy's horizontal facing unit direction (-1 = left, +1 = right).
 * `(vx, vy)` is the projectile's velocity vector.
 * Returns true if the projectile approaches within `coneDeg` half-angle of the enemy's front face.
 */
export function isFrontalHit(faceDir: -1 | 1, vx: number, vy: number, coneDeg: number): boolean {
    const speed = Math.hypot(vx, vy);
    if (speed <= 1e-6) return false;
    // Incoming direction (from enemy toward shooter) is (-vx, -vy) / speed
    const dot = (-vx * faceDir) / speed;
    const threshold = Math.cos((coneDeg * Math.PI) / 180);
    return dot >= threshold;
}
