import { describe, expect, it } from 'vitest';
import { GAME_WIDTH } from '../../config/constants';
import { jitterRatio, MAX_COMBO_STEP, nextComboStep, panFromX, pentatonicRatio } from '../SoundMath';

describe('SoundMath', () => {
    it('climbs monotonically along the major pentatonic scale and caps cleanly', () => {
        expect(pentatonicRatio(0)).toBeCloseTo(1, 5);
        expect(pentatonicRatio(5)).toBeCloseTo(2, 5); // octave up
        for (let step = 1; step <= MAX_COMBO_STEP; step++) {
            expect(pentatonicRatio(step)).toBeGreaterThan(pentatonicRatio(step - 1));
        }
        expect(pentatonicRatio(MAX_COMBO_STEP + 5)).toBe(pentatonicRatio(MAX_COMBO_STEP));
        expect(pentatonicRatio(-3)).toBe(1);
    });

    it('advances combo within window and resets after a pause', () => {
        expect(nextComboStep(-1, 0, 1000, 500)).toBe(0);
        expect(nextComboStep(0, 1000, 1200, 500)).toBe(1);
        expect(nextComboStep(1, 1200, 1700, 500)).toBe(2); // inclusive boundary
        expect(nextComboStep(2, 1700, 2201, 500)).toBe(0); // expired -> reset
        expect(nextComboStep(MAX_COMBO_STEP, 2000, 2100, 500)).toBe(MAX_COMBO_STEP); // capped
    });

    it('keeps jitter symmetric around 1.0', () => {
        expect(jitterRatio(0.05, 0)).toBeCloseTo(0.95, 5);
        expect(jitterRatio(0.05, 0.5)).toBeCloseTo(1.0, 5);
        expect(jitterRatio(0.05, 1)).toBeCloseTo(1.05, 5);
    });

    it('maps world X symmetrically to comfortable stereo pan range', () => {
        expect(panFromX(GAME_WIDTH / 2)).toBeCloseTo(0, 5);
        expect(panFromX(0)).toBeCloseTo(-0.72, 5);
        expect(panFromX(GAME_WIDTH)).toBeCloseTo(0.72, 5);
        expect(panFromX(-200)).toBeCloseTo(-0.72, 5);
        expect(panFromX(GAME_WIDTH + 300)).toBeCloseTo(0.72, 5);
        expect(panFromX(GAME_WIDTH * 0.25)).toBeLessThan(0);
        expect(panFromX(GAME_WIDTH * 0.75)).toBeGreaterThan(0);
        expect(panFromX(Number.NaN)).toBe(0);
    });
});
