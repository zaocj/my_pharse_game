/**
 * Procedural background-music score. Pure data, no Web Audio: given a mood and an absolute
 * bar index it returns the notes of that bar. MusicEngine turns them into sound.
 *
 * Structure: 4-chord progression, 8-bar phrase (progression twice). The first half of every
 * phrase reuses a fixed melody (the "motif") so the loop is recognisable; the second half
 * cycles through a few seeded variations so it does not feel like a short tape loop.
 */

export type MusicMood = 'calm' | 'battle' | 'boss';

export type Instrument = 'pad' | 'bass' | 'pluck' | 'lead' | 'arp' | 'stab' | 'kick' | 'snare' | 'hat' | 'tom';

export interface NoteEvent {
    inst: Instrument;
    /** 16th-note position inside the bar, 0..15 */
    step: number;
    /** Length in 16th notes */
    len: number;
    /** MIDI note number (ignored by unpitched drums) */
    midi: number;
    /** 0..1 */
    vel: number;
}

interface Chord {
    /** Bass root, MIDI */
    root: number;
    /** Pad voicing, MIDI */
    tones: number[];
}

export interface MoodSpec {
    bpm: number;
    chords: Chord[];
    /** Melody pool, MIDI ascending */
    scale: number[];
    /** How many phrase variations the B half cycles through */
    variations: number;
}

export const STEPS_PER_BAR = 16;
export const BARS_PER_PHRASE = 8;

export const MOODS: Record<MusicMood, MoodSpec> = {
    // C major, slow and airy: Cmaj7 - Am7 - Fmaj7 - G6
    calm: {
        bpm: 76,
        chords: [
            { root: 48, tones: [60, 64, 67, 71] },
            { root: 45, tones: [57, 60, 64, 67] },
            { root: 41, tones: [57, 60, 64, 65] },
            { root: 43, tones: [55, 59, 62, 64] },
        ],
        scale: [72, 74, 76, 79, 81, 84, 86],
        variations: 3,
    },
    // A minor, steady pulse: Am - F - C - G
    battle: {
        bpm: 100,
        chords: [
            { root: 45, tones: [57, 60, 64] },
            { root: 41, tones: [57, 60, 65] },
            { root: 48, tones: [55, 60, 64] },
            { root: 43, tones: [55, 59, 62] },
        ],
        scale: [69, 72, 74, 76, 79, 81, 84],
        variations: 3,
    },
    // D minor with a major V for tension: Dm - Bb - Gm - A
    boss: {
        bpm: 126,
        chords: [
            { root: 38, tones: [57, 62, 65] },
            { root: 34, tones: [58, 62, 65] },
            { root: 43, tones: [55, 58, 62] },
            { root: 45, tones: [57, 61, 64] },
        ],
        scale: [62, 64, 65, 67, 69, 70, 73, 74, 76, 77],
        variations: 2,
    },
};

const MOOD_SALT: Record<MusicMood, number> = { calm: 11, battle: 23, boss: 37 };

/** Small deterministic PRNG (mulberry32) */
function rng(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const MELODY_RHYTHMS: Record<MusicMood, number[][]> = {
    calm: [
        [0, 8],
        [0, 6, 12],
        [2, 8, 14],
        [0, 10],
        [4, 8, 12],
        [0, 3, 8],
    ],
    battle: [
        [0, 4, 6, 10],
        [0, 3, 6, 8, 12],
        [2, 4, 8, 14],
        [0, 6, 8, 12],
    ],
    boss: [
        [0, 3, 6, 8, 10],
        [0, 2, 4, 8, 12, 14],
        [0, 3, 6, 12],
        [0, 4, 6, 8, 11, 14],
    ],
};

function chordFor(spec: MoodSpec, bar: number): Chord {
    return spec.chords[((bar % spec.chords.length) + spec.chords.length) % spec.chords.length];
}

function isChordTone(midi: number, chord: Chord): boolean {
    const pc = ((midi % 12) + 12) % 12;
    return chord.tones.some((t) => ((t % 12) + 12) % 12 === pc) || ((chord.root % 12) + 12) % 12 === pc;
}

/** Melody notes for one bar: a random walk on the scale that lands on chord tones on strong steps. */
function melody(mood: MusicMood, bar: number, inst: Instrument, velBase: number): NoteEvent[] {
    const spec = MOODS[mood];
    const barInPhrase = bar % BARS_PER_PHRASE;
    const loop = Math.floor(bar / BARS_PER_PHRASE);
    const variation = barInPhrase < BARS_PER_PHRASE / 2 ? 0 : 1 + (loop % spec.variations);
    const rand = rng(MOOD_SALT[mood] * 1000 + barInPhrase * 31 + variation * 7919);
    const chord = chordFor(spec, bar);
    const rhythms = MELODY_RHYTHMS[mood];
    const rhythm = rhythms[Math.floor(rand() * rhythms.length)];

    const out: NoteEvent[] = [];
    let idx = Math.floor(spec.scale.length / 2 - 1 + rand() * 2);
    for (let i = 0; i < rhythm.length; i++) {
        const step = rhythm[i];
        const next = i + 1 < rhythm.length ? rhythm[i + 1] : STEPS_PER_BAR;
        idx += Math.round((rand() - 0.5) * 3);
        idx = Math.max(0, Math.min(spec.scale.length - 1, idx));
        if (step % 4 === 0) {
            // Strong beat: nudge to the nearest chord tone so it never clashes with the pad
            for (let d = 0; d < spec.scale.length; d++) {
                const up = idx + d;
                const down = idx - d;
                if (up < spec.scale.length && isChordTone(spec.scale[up], chord)) {
                    idx = up;
                    break;
                }
                if (down >= 0 && isChordTone(spec.scale[down], chord)) {
                    idx = down;
                    break;
                }
            }
        }
        out.push({
            inst,
            step,
            len: Math.max(1, next - step),
            midi: spec.scale[idx],
            vel: velBase * (step % 8 === 0 ? 1 : 0.8),
        });
    }
    return out;
}

/** Every note of one bar for the given mood. `bar` is an absolute, ever-increasing index. */
export function barEvents(mood: MusicMood, bar: number): NoteEvent[] {
    const spec = MOODS[mood];
    const chord = chordFor(spec, bar);
    const barInPhrase = bar % BARS_PER_PHRASE;
    const ev: NoteEvent[] = [];

    if (mood === 'calm') {
        for (const t of chord.tones) ev.push({ inst: 'pad', step: 0, len: 16, midi: t, vel: 0.55 });
        ev.push({ inst: 'bass', step: 0, len: 14, midi: chord.root - 12, vel: 0.55 });
        ev.push(...melody(mood, bar, 'pluck', 0.7));
        // A quiet high answer every second bar
        if (barInPhrase % 2 === 1) {
            ev.push({ inst: 'pluck', step: 14, len: 2, midi: chord.tones[chord.tones.length - 1] + 12, vel: 0.3 });
        }
        return ev;
    }

    if (mood === 'battle') {
        for (const t of chord.tones) ev.push({ inst: 'pad', step: 0, len: 16, midi: t, vel: 0.35 });
        const bassPattern = [0, 0, 12, 0, 0, 7, 12, 7];
        for (let i = 0; i < 8; i++) {
            ev.push({ inst: 'bass', step: i * 2, len: 2, midi: chord.root - 12 + bassPattern[i], vel: i === 0 ? 0.7 : 0.5 });
        }
        ev.push({ inst: 'kick', step: 0, len: 1, midi: 0, vel: 0.75 });
        ev.push({ inst: 'kick', step: 8, len: 1, midi: 0, vel: 0.6 });
        if (barInPhrase % 2 === 1) ev.push({ inst: 'kick', step: 10, len: 1, midi: 0, vel: 0.45 });
        for (const s of [2, 6, 10, 14]) ev.push({ inst: 'hat', step: s, len: 1, midi: 0, vel: 0.35 });
        if (barInPhrase === 7) ev.push({ inst: 'snare', step: 12, len: 1, midi: 0, vel: 0.35 });
        // Gentle 8th arpeggio over the chord
        const arpTones = [...chord.tones, chord.tones[1] + 12];
        for (let i = 0; i < 8; i++) {
            ev.push({ inst: 'arp', step: i * 2, len: 2, midi: arpTones[i % arpTones.length] + 12, vel: 0.35 });
        }
        // Melody only in the B half so the A half breathes
        if (barInPhrase >= 4) ev.push(...melody(mood, bar, 'lead', 0.6));
        return ev;
    }

    // boss
    const bassSteps = [0, 2, 4, 6, 8, 10, 12, 14];
    const bassOffsets = [0, 0, 12, 0, 0, 12, 10, 7];
    for (let i = 0; i < bassSteps.length; i++) {
        ev.push({ inst: 'bass', step: bassSteps[i], len: 2, midi: chord.root - 12 + bassOffsets[i], vel: i === 0 ? 0.8 : 0.6 });
    }
    for (const s of [0, 4, 8, 12]) ev.push({ inst: 'kick', step: s, len: 1, midi: 0, vel: s === 0 ? 0.85 : 0.7 });
    for (const s of [4, 12]) ev.push({ inst: 'snare', step: s, len: 1, midi: 0, vel: 0.6 });
    for (let s = 1; s < 16; s += 2) ev.push({ inst: 'hat', step: s, len: 1, midi: 0, vel: 0.3 });
    for (const t of chord.tones) {
        ev.push({ inst: 'stab', step: 0, len: 3, midi: t, vel: 0.55 });
        if (barInPhrase % 2 === 0) ev.push({ inst: 'stab', step: 6, len: 2, midi: t, vel: 0.4 });
    }
    const arpOrder = [0, 1, 2, 1];
    for (let s = 0; s < 16; s++) {
        ev.push({ inst: 'arp', step: s, len: 1, midi: chord.tones[arpOrder[s % 4]] + 12, vel: s % 4 === 0 ? 0.32 : 0.22 });
    }
    if (barInPhrase === 7) {
        // Tom fill into the next phrase
        [12, 13, 14, 15].forEach((s, i) => ev.push({ inst: 'tom', step: s, len: 1, midi: 52 - i * 3, vel: 0.6 }));
    }
    ev.push(...melody(mood, bar, 'lead', 0.65));
    return ev;
}

export function secondsPerStep(mood: MusicMood): number {
    return 60 / MOODS[mood].bpm / 4;
}

export function midiToFreq(midi: number): number {
    return 440 * Math.pow(2, (midi - 69) / 12);
}
