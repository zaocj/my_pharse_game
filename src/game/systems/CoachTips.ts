/**
 * First-run tutorial. Builds on the original control coach (move → build → skill → next wave) and
 * walks a brand-new player through one full loop of the game:
 *
 *   intro card (paused) → move → fight & collect (wave 1) → hero skill → [level-up card hint]
 *   → build a tower → visit the Forge → call the next wave → done card
 *
 * plus a contextual "repair the wall" tip whenever a wall is damaged while the tutorial runs.
 * Each tip clears itself once the player does the thing it describes. While an essential tip
 * is up before/between waves (move / build) the wave countdown is held, so nobody gets rushed;
 * Forge remains non-blocking so players never get stalled between waves.
 *
 * Step logic here is pure (unit-tested). Persistence lives in MetaSaveManager (`tutorialDone`).
 */

export type CoachStep = 'move' | 'fight' | 'skill' | 'build' | 'repair' | 'forge' | 'nextWave';

/** Steps the tutorial needs before it counts as finished, in the order they are taught */
export const COACH_STEPS: readonly CoachStep[] = ['move', 'fight', 'skill', 'build', 'forge', 'nextWave'];

/** Distance (world px) the hero must walk before the move tip counts as done */
export const COACH_MOVE_DIST = 90;

/** Safety net: the tutorial ends once this wave starts even if some steps were never shown */
export const COACH_LAST_WAVE = 3;

export interface CoachSnapshot {
    /** Distance walked by the hero since the run began */
    movedDist: number;
    /** The hero has picked up gold or XP at least once */
    collected: boolean;
    /** At least one tower is built */
    turretBuilt: boolean;
    /** The hero skill was cast at least once */
    skillUsed: boolean;
    /** The hero has stood at the Forge */
    forgeVisited: boolean;
    /** A wall or the gate is currently below full HP (or destroyed) */
    wallDamaged: boolean;
    /** The player repaired or rebuilt a wall */
    wallRepaired: boolean;
    waveActive: boolean;
    /** Current wave number (0 before the first wave) */
    wave: number;
}

/** Steps the snapshot shows the player has already done */
export function completedSteps(s: CoachSnapshot): Set<CoachStep> {
    const done = new Set<CoachStep>();
    if (s.movedDist >= COACH_MOVE_DIST) done.add('move');
    if (s.collected) done.add('fight');
    if (s.skillUsed) done.add('skill');
    if (s.turretBuilt) done.add('build');
    if (s.forgeVisited) done.add('forge');
    if (s.wave >= 2) done.add('nextWave');
    if (s.wallRepaired) done.add('repair');
    return done;
}

/** Whether a step's tip makes sense right now */
function isShowable(step: CoachStep, s: CoachSnapshot): boolean {
    switch (step) {
        case 'move':
            return true;
        case 'fight':
        case 'skill':
            return s.waveActive;
        case 'build':
        case 'forge':
            // Teach building / Forge after wave 1 once the wave-1 bounty has landed
            return !s.waveActive && s.wave >= 1;
        case 'nextWave':
            return !s.waveActive;
        case 'repair':
            return s.wallDamaged;
    }
}

/**
 * Order tips are offered in. The optional repair tip slots in where it fits the phase: in a wave
 * right after the fight tip; between waves after build/forge so those (and their countdown hold)
 * are not crowded out by a scratched wall.
 */
const SHOW_ORDER: readonly CoachStep[] = ['move', 'fight', 'repair', 'skill', 'build', 'forge', 'nextWave'];
const BETWEEN_WAVES_ORDER: readonly CoachStep[] = ['move', 'build', 'forge', 'repair', 'nextWave'];

/** The tip to show now, or null when none fits (all done, or the rest wait for another phase) */
export function currentCoachStep(done: ReadonlySet<CoachStep>, s: CoachSnapshot): CoachStep | null {
    for (const step of s.waveActive ? SHOW_ORDER : BETWEEN_WAVES_ORDER) {
        if (done.has(step)) continue;
        // Repair waits until the player knows how to move
        if (step === 'repair' && !done.has('move')) continue;
        if (isShowable(step, s)) return step;
    }
    return null;
}

/** Whether the tutorial has nothing left to teach */
export function isCoachComplete(done: ReadonlySet<CoachStep>, s: CoachSnapshot): boolean {
    if (s.wave >= COACH_LAST_WAVE) return true;
    return COACH_STEPS.every((step) => done.has(step));
}

/** Tips that hold the between-wave countdown until the player has done them */
export function holdsWaveCountdown(step: CoachStep | null): boolean {
    return step === 'move' || step === 'build';
}

export class CoachTips {
    private done = new Set<CoachStep>();
    private finished: boolean;
    private completedNaturally = false;

    /** `enabled` = this run should teach (first run, or forced with ?coach) */
    constructor(enabled: boolean) {
        this.finished = !enabled;
    }

    public get isActive(): boolean {
        return !this.finished;
    }

    /** Required steps done so far (for the "n/6" progress label) */
    public get doneCount(): number {
        return COACH_STEPS.filter((step) => this.done.has(step)).length;
    }

    /** True once, right after the last step was done (not when skipped) */
    public consumeCompleted(): boolean {
        const v = this.completedNaturally;
        this.completedNaturally = false;
        return v;
    }

    /** Advances the tutorial and returns the tip to show (null = hide) */
    public update(s: CoachSnapshot): CoachStep | null {
        if (this.finished) return null;
        for (const step of completedSteps(s)) this.done.add(step);
        if (isCoachComplete(this.done, s)) {
            this.finished = true;
            this.completedNaturally = true;
            return null;
        }
        return currentCoachStep(this.done, s);
    }

    /** Ends the tutorial for this run (finished or skipped); the caller persists it */
    public dismiss(): void {
        this.finished = true;
    }
}
