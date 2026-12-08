import { describe, expect, it } from 'vitest';
import { barEvents, BARS_PER_PHRASE, MOODS, MusicMood, STEPS_PER_BAR } from '../MusicScore';

const moods: MusicMood[] = ['calm', 'battle', 'boss'];

describe('MusicScore', () => {
    it('is deterministic and keeps every note inside the bar', () => {
        for (const mood of moods) {
            for (let bar = 0; bar < 48; bar++) {
                const a = barEvents(mood, bar);
                expect(a).toEqual(barEvents(mood, bar));
                expect(a.length).toBeGreaterThan(0);
                for (const ev of a) {
                    expect(ev.step).toBeGreaterThanOrEqual(0);
                    expect(ev.step).toBeLessThan(STEPS_PER_BAR);
                    expect(ev.vel).toBeGreaterThan(0);
                    expect(ev.vel).toBeLessThanOrEqual(1);
                }
            }
        }
    });

    it('repeats the motif half of each phrase and varies the other half', () => {
        for (const mood of moods) {
            const melody = (bar: number) => barEvents(mood, bar).filter((e) => e.inst === 'pluck' || e.inst === 'lead');
            expect(melody(1)).toEqual(melody(1 + BARS_PER_PHRASE));
            const variations = new Set<string>();
            for (let loop = 0; loop < MOODS[mood].variations; loop++) {
                variations.add(JSON.stringify(melody(5 + loop * BARS_PER_PHRASE)));
            }
            expect(variations.size).toBeGreaterThan(1);
        }
    });

    it('lands melody notes on strong beats on chord tones', () => {
        for (const mood of moods) {
            const spec = MOODS[mood];
            for (let bar = 0; bar < 24; bar++) {
                const chord = spec.chords[bar % spec.chords.length];
                const pcs = new Set([...chord.tones, chord.root].map((m) => m % 12));
                for (const ev of barEvents(mood, bar)) {
                    if ((ev.inst === 'pluck' || ev.inst === 'lead') && ev.step % 4 === 0 && ev.step !== 14) {
                        expect(pcs.has(ev.midi % 12)).toBe(true);
                    }
                }
            }
        }
    });

    it('gets busier and faster from calm to boss', () => {
        const density = (m: MusicMood) => barEvents(m, 4).length;
        expect(MOODS.calm.bpm).toBeLessThan(MOODS.battle.bpm);
        expect(MOODS.battle.bpm).toBeLessThan(MOODS.boss.bpm);
        expect(density('calm')).toBeLessThan(density('battle'));
        expect(density('battle')).toBeLessThan(density('boss'));
    });
});
