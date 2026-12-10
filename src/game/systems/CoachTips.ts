/**
 * First-run coach: a short chain of control tips shown in the HUD during a player's first run.
 * Each tip clears itself once the player does the thing it describes; after the last one the
 * coach is marked done in localStorage and never shows again.
 */

export type CoachStep = 'move' | 'build' | 'skill' | 'nextWave';

export const COACH_STEPS: readonly CoachStep[] = ['move', 'build', 'skill', 'nextWave'];

/** Distance (world px) the hero must walk before the move tip counts as done */
export const COACH_MOVE_DIST = 90;

export interface CoachSnapshot {
    /** Distance walked by the hero since the run began */
    movedDist: number;
    /** At least one tower is built */
    turretBuilt: boolean;
    /** The hero skill was cast at least once */
    skillUsed: boolean;
    waveActive: boolean;
    /** Current wave number (0 before the first wave) */
    wave: number;
}

/** Steps the snapshot shows the player has already done */
export function completedSteps(s: CoachSnapshot): Set<CoachStep> {
    const done = new Set<CoachStep>();
    if (s.movedDist >= COACH_MOVE_DIST) done.add('move');
    if (s.turretBuilt) done.add('build');
    if (s.skillUsed) done.add('skill');
    if (s.wave >= 2) done.add('nextWave');
    return done;
}

/** Whether a step's tip makes sense right now (skill only mid-wave, next-wave only between waves) */
function isShowable(step: CoachStep, s: CoachSnapshot): boolean {
    if (step === 'skill') return s.waveActive;
    if (step === 'nextWave') return !s.waveActive;
    return true;
}

/** The tip to show now, or null when none fits (all done, or the rest wait for another phase) */
export function currentCoachStep(done: ReadonlySet<CoachStep>, s: CoachSnapshot): CoachStep | null {
    for (const step of COACH_STEPS) {
        if (done.has(step)) continue;
        if (isShowable(step, s)) return step;
    }
    return null;
}

const STORAGE_KEY = 'bastion_and_beyond_coach_v1';

export class CoachTips {
    private done = new Set<CoachStep>();
    private finished: boolean;

    constructor(enabled: boolean) {
        this.finished = !enabled || CoachTips.isDismissed();
    }

    /** A coach that runs even after it was dismissed before (?coach in the URL, for testing) */
    public static forced(): CoachTips {
        const coach = new CoachTips(true);
        coach.finished = false;
        return coach;
    }

    public static isDismissed(): boolean {
        try {
            return window.localStorage.getItem(STORAGE_KEY) === 'done';
        } catch {
            return false;
        }
    }

    public get isActive(): boolean {
        return !this.finished;
    }

    /** Advances the coach and returns the tip to show (null = hide) */
    public update(s: CoachSnapshot): CoachStep | null {
        if (this.finished) return null;
        for (const step of completedSteps(s)) this.done.add(step);
        if (this.done.size >= COACH_STEPS.length) {
            this.dismiss();
            return null;
        }
        return currentCoachStep(this.done, s);
    }

    /** Ends the coach for good (all steps done, or the player closed it) */
    public dismiss(): void {
        this.finished = true;
        try {
            window.localStorage.setItem(STORAGE_KEY, 'done');
        } catch {
            // Ignore quota/private-mode storage errors
        }
    }
}
