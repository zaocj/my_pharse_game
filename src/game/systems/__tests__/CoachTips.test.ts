import { describe, expect, it } from 'vitest';
import {
    COACH_LAST_WAVE,
    COACH_MOVE_DIST,
    COACH_STEPS,
    CoachSnapshot,
    CoachTips,
    completedSteps,
    currentCoachStep,
    holdsWaveCountdown,
    isCoachComplete,
} from '../CoachTips';

const base: CoachSnapshot = {
    movedDist: 0,
    collected: false,
    turretBuilt: false,
    skillUsed: false,
    forgeVisited: false,
    wallDamaged: false,
    wallRepaired: false,
    waveActive: false,
    wave: 0,
};

const step = (s: CoachSnapshot) => currentCoachStep(completedSteps(s), s);

describe('first-run tutorial steps', () => {
    it('starts with the move tip and holds the first wave for it', () => {
        expect(step(base)).toBe('move');
        expect(holdsWaveCountdown('move')).toBe(true);
    });

    it('after moving, offers the next-wave tip before wave 1 and lets the countdown run', () => {
        const s = { ...base, movedDist: COACH_MOVE_DIST };
        expect(step(s)).toBe('nextWave');
        expect(holdsWaveCountdown('nextWave')).toBe(false);
    });

    it('teaches fighting/collecting, then the skill, during wave 1', () => {
        const inWave = { ...base, movedDist: 200, waveActive: true, wave: 1 };
        expect(step(inWave)).toBe('fight');
        expect(step({ ...inWave, collected: true })).toBe('skill');
    });

    it('teaches building, then the Forge, between waves after wave 1 and holds the countdown', () => {
        const after1 = { ...base, movedDist: 200, collected: true, skillUsed: true, wave: 1 };
        expect(step(after1)).toBe('build');
        expect(holdsWaveCountdown('build')).toBe(true);
        expect(step({ ...after1, turretBuilt: true })).toBe('forge');
        expect(holdsWaveCountdown('forge')).toBe(true);
        expect(step({ ...after1, turretBuilt: true, forgeVisited: true })).toBe('nextWave');
    });

    it('does not teach building before wave 1 (starting gold is 0)', () => {
        const s = { ...base, movedDist: 200 };
        expect(step(s)).not.toBe('build');
    });

    it('fits the repair tip in without crowding out the main lesson', () => {
        // In a wave: after the fight tip, before the skill tip
        const inWave = { ...base, movedDist: 200, waveActive: true, wave: 1, wallDamaged: true };
        expect(step(inWave)).toBe('fight');
        expect(step({ ...inWave, collected: true })).toBe('repair');
        expect(step({ ...inWave, collected: true, wallRepaired: true })).toBe('skill');
        // Between waves: build and Forge (which hold the countdown) come first
        const between = { ...base, movedDist: 200, collected: true, skillUsed: true, wave: 1, wallDamaged: true };
        expect(step(between)).toBe('build');
        expect(step({ ...between, turretBuilt: true, forgeVisited: true })).toBe('repair');
        // Not before the player has learnt to move
        expect(step({ ...inWave, movedDist: 0 })).toBe('move');
    });

    it('skips a step the player already did out of order', () => {
        const s = { ...base, turretBuilt: true };
        const done = completedSteps(s);
        expect(step(s)).toBe('move');
        expect(done.has('build')).toBe(true);
    });

    it('is complete once every required step is done, or by the safety-net wave', () => {
        const all: CoachSnapshot = {
            ...base,
            movedDist: 200,
            collected: true,
            turretBuilt: true,
            skillUsed: true,
            forgeVisited: true,
            waveActive: true,
            wave: 2,
        };
        expect(isCoachComplete(completedSteps(all), all)).toBe(true);
        expect(completedSteps(all).size).toBe(COACH_STEPS.length);
        const late = { ...base, wave: COACH_LAST_WAVE };
        expect(isCoachComplete(completedSteps(late), late)).toBe(true);
        expect(isCoachComplete(completedSteps(base), base)).toBe(false);
    });

    it('reports a natural finish once, but not a skip', () => {
        const coach = new CoachTips(true);
        expect(coach.update(base)).toBe('move');
        expect(coach.update({ ...base, wave: COACH_LAST_WAVE })).toBeNull();
        expect(coach.isActive).toBe(false);
        expect(coach.consumeCompleted()).toBe(true);
        expect(coach.consumeCompleted()).toBe(false);

        const skipped = new CoachTips(true);
        skipped.dismiss();
        expect(skipped.update(base)).toBeNull();
        expect(skipped.consumeCompleted()).toBe(false);

        expect(new CoachTips(false).isActive).toBe(false);
    });
});
