import { describe, expect, it } from 'vitest';
import { distanceToSegment, leadAimPoint } from '../Aiming';

describe('leadAimPoint', () => {
    it('aims at the current position for a still target', () => {
        expect(leadAimPoint(0, 0, 300, 0, 0, 0, 580)).toEqual({ x: 300, y: 0 });
    });

    it('leads a target crossing the line of fire so the arrow arrives together with it', () => {
        const speed = 580;
        const aim = leadAimPoint(0, 0, 300, 0, 0, 90, speed);
        expect(aim.y).toBeGreaterThan(40);
        // the arrow's travel time to the aim point equals the target's travel time to it
        const arrowTime = Math.hypot(aim.x, aim.y) / speed;
        const targetTime = aim.y / 90;
        expect(arrowTime).toBeCloseTo(targetTime, 5);
    });

    it('falls back to the current position when the target outruns the shot', () => {
        expect(leadAimPoint(0, 0, 100, 0, 900, 0, 580)).toEqual({ x: 100, y: 0 });
    });
});

describe('distanceToSegment', () => {
    it('catches an enemy the projectile jumped over between two frames', () => {
        // a 36px step from x=0 to x=36 passes right over an enemy at x=18
        expect(distanceToSegment(18, 4, 0, 0, 36, 0)).toBeCloseTo(4);
    });

    it('uses the nearest endpoint outside the segment', () => {
        expect(distanceToSegment(50, 0, 0, 0, 36, 0)).toBeCloseTo(14);
    });
});
