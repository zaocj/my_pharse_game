import { GAME_WIDTH } from '../config/constants';

/** Major pentatonic semitone steps within an octave (C, D, E, G, A). */
export const PENTATONIC_SEMITONES = [0, 2, 4, 7, 9] as const;

/** Default maximum combo step (8 -> +16 semitones ≈ 2.52x pitch: bright without ear fatigue). */
export const MAX_COMBO_STEP = 8;

/**
 * Pure pentatonic frequency multiplier for a 0-based combo step.
 * Step 0 returns 1; higher steps climb cleanly up the major pentatonic scale.
 */
export function pentatonicRatio(step: number, maxStep = MAX_COMBO_STEP): number {
    const clamped = Math.max(0, Math.min(maxStep, Math.floor(step)));
    const octaves = Math.floor(clamped / PENTATONIC_SEMITONES.length);
    const note = PENTATONIC_SEMITONES[clamped % PENTATONIC_SEMITONES.length];
    return Math.pow(2, (octaves * 12 + note) / 12);
}

/**
 * Advances or resets a combo counter based on elapsed time since the previous trigger.
 */
export function nextComboStep(
    prevStep: number,
    prevTimeMs: number,
    nowMs: number,
    windowMs: number,
    maxStep = MAX_COMBO_STEP
): number {
    if (prevTimeMs > 0 && nowMs >= prevTimeMs && nowMs - prevTimeMs <= windowMs) {
        return Math.min(maxStep, Math.max(0, prevStep) + 1);
    }
    return 0;
}

/**
 * Subtle random pitch multiplier around 1.0 (e.g. amount = 0.05 -> [0.95, 1.05]).
 */
export function jitterRatio(amount: number, rand = Math.random()): number {
    const clampedRand = Math.max(0, Math.min(1, rand));
    return 1 + (clampedRand * 2 - 1) * Math.max(0, amount);
}

/**
 * Maps a world X position (0..GAME_WIDTH) to a comfortable stereo pan (-maxPan..+maxPan).
 * Keeps audio wide enough to hear left vs right fronts clearly without harsh hard-panning.
 */
export function panFromX(x: number, width = GAME_WIDTH, maxPan = 0.72): number {
    if (!Number.isFinite(x) || width <= 0) return 0;
    const norm = (x - width / 2) / (width / 2);
    return Math.max(-maxPan, Math.min(maxPan, norm * maxPan));
}
