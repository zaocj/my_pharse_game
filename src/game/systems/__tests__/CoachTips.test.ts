import { describe, expect, it } from 'vitest';
import { COACH_MOVE_DIST, CoachSnapshot, completedSteps, currentCoachStep } from '../CoachTips';

const base: CoachSnapshot = { movedDist: 0, turretBuilt: false, skillUsed: false, waveActive: false, wave: 0 };

describe('first-run coach tips', () => {
    it('starts with the move tip', () => {
        expect(currentCoachStep(completedSteps(base), base)).toBe('move');
    });

    it('moves on to building once the hero has walked', () => {
        const s = { ...base, movedDist: COACH_MOVE_DIST };
        expect(currentCoachStep(completedSteps(s), s)).toBe('build');
    });

    it('shows the skill tip only during a wave', () => {
        const between = { ...base, movedDist: 200, turretBuilt: true };
        expect(currentCoachStep(completedSteps(between), between)).toBe('nextWave');
        const inWave = { ...between, waveActive: true, wave: 1 };
        expect(currentCoachStep(completedSteps(inWave), inWave)).toBe('skill');
    });

    it('skips a step the player already did out of order', () => {
        const s = { ...base, turretBuilt: true };
        const done = completedSteps(s);
        expect(currentCoachStep(done, s)).toBe('move');
        expect(done.has('build')).toBe(true);
    });

    it('is finished once every step is done', () => {
        const s = { movedDist: 200, turretBuilt: true, skillUsed: true, waveActive: true, wave: 2 };
        expect(completedSteps(s).size).toBe(4);
        expect(currentCoachStep(completedSteps(s), s)).toBeNull();
    });
});
