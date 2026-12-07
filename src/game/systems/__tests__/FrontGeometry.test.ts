import { describe, expect, it } from 'vitest';
import { isFrontalHit } from '../FrontGeometry';

describe('FrontGeometry.isFrontalHit', () => {
    it('returns true for head-on shot against right-side enemy facing left (-1)', () => {
        expect(isFrontalHit(-1, 500, 0, 65)).toBe(true);
    });

    it('returns true for head-on shot against left-side enemy facing right (+1)', () => {
        expect(isFrontalHit(1, -500, 0, 65)).toBe(true);
    });

    it('returns false for rear shot from behind', () => {
        expect(isFrontalHit(-1, -500, 0, 65)).toBe(false);
        expect(isFrontalHit(1, 500, 0, 65)).toBe(false);
    });

    it('returns false for perpendicular flank shots (90 deg)', () => {
        expect(isFrontalHit(-1, 0, 400, 65)).toBe(false);
        expect(isFrontalHit(-1, 0, -400, 65)).toBe(false);
        expect(isFrontalHit(1, 0, 400, 65)).toBe(false);
    });

    it('respects coneDeg boundary accurately (60 deg inside, 70 deg outside for coneDeg=65)', () => {
        const rad60 = (60 * Math.PI) / 180;
        const rad70 = (70 * Math.PI) / 180;
        // Enemy facing left (-1): projectile approaching from left has vx > 0
        expect(isFrontalHit(-1, Math.cos(rad60), Math.sin(rad60), 65)).toBe(true);
        expect(isFrontalHit(-1, Math.cos(rad60), -Math.sin(rad60), 65)).toBe(true);
        expect(isFrontalHit(-1, Math.cos(rad70), Math.sin(rad70), 65)).toBe(false);
        expect(isFrontalHit(-1, Math.cos(rad70), -Math.sin(rad70), 65)).toBe(false);
    });

    it('returns false for zero-velocity projectile', () => {
        expect(isFrontalHit(-1, 0, 0, 65)).toBe(false);
        expect(isFrontalHit(1, 0, 0, 65)).toBe(false);
    });
});
