import { barEvents, midiToFreq, MusicMood, NoteEvent, secondsPerStep, STEPS_PER_BAR } from './MusicScore';
import { MetaSaveManager } from '../state/MetaSaveManager';
import { SoundSynth } from './SoundSynth';

export type MusicTarget = MusicMood | 'off';

const MUSIC_VOLUME = 0.55;
const DUCKED_FACTOR = 0.35;
const LOOKAHEAD_S = 0.3;
const TICK_MS = 60;
const FADE_OUT_S = 1.4;
const FADE_IN_S: Record<MusicMood, number> = { calm: 2.5, battle: 1.6, boss: 0.5 };
/** Per-mood loudness so the Boss fight sits a little forward */
const LAYER_LEVEL: Record<MusicMood, number> = { calm: 0.9, battle: 1, boss: 1.3 };

/** Shared nodes a voice writes into */
interface Bus {
    out: AudioNode;
    send: AudioNode;
    noise: AudioBuffer;
}

/**
 * Lookahead-scheduled procedural music on the SoundSynth AudioContext.
 * Each mood runs on its own gain node, so a mood change crossfades: the old layer fades
 * while the new one starts from bar 1.
 */
export class MusicEngine {
    private static instance: MusicEngine | null = null;

    private ctx: AudioContext | null = null;
    private master: GainNode | null = null;
    private bus: Bus | null = null;
    private layer: GainNode | null = null;

    private target: MusicTarget = 'off';
    private playing: MusicMood | null = null;
    private bar = 0;
    private step = 0;
    private nextStepTime = 0;
    private timer: number | null = null;
    private ducked = false;
    private hidden = false;
    private muted: boolean;
    private volume = MetaSaveManager.getInstance().getMusicVolume();

    private constructor() {
        const synth = SoundSynth.getInstance();
        this.muted = synth.isMuted();
        synth.onMuteChange((m) => {
            this.muted = m;
            this.refresh();
        });
        if (typeof document !== 'undefined') {
            document.addEventListener('visibilitychange', () => {
                this.hidden = document.visibilityState === 'hidden';
                this.refresh();
            });
            // Browsers keep a fresh AudioContext suspended until the first gesture
            const unlock = () => {
                if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
            };
            document.addEventListener('pointerdown', unlock, { passive: true });
            document.addEventListener('keydown', unlock);
        }
    }

    public static getInstance(): MusicEngine {
        if (!MusicEngine.instance) MusicEngine.instance = new MusicEngine();
        return MusicEngine.instance;
    }

    /** Choose what should be playing. Cheap to call every frame. */
    public setMood(target: MusicTarget): void {
        if (target === this.target) return;
        this.target = target;
        this.refresh();
    }

    /** Lower the music (pause menu) without stopping it */
    public setDucked(ducked: boolean): void {
        if (ducked === this.ducked) return;
        this.ducked = ducked;
        if (this.ctx && this.master) this.rampMaster(this.ctx.currentTime, 0.4);
    }

    /** Player volume 0..1 from the settings panel */
    public setVolume(v: number): void {
        this.volume = Math.max(0, Math.min(1, v));
        if (this.ctx && this.master) this.rampMaster(this.ctx.currentTime, 0.05);
        this.refresh();
    }

    private wanted(): MusicMood | null {
        if (this.muted || this.hidden || this.volume <= 0.001 || this.target === 'off') return null;
        return this.target;
    }

    private refresh(): void {
        const want = this.wanted();
        if (want === this.playing) return;

        if (this.playing && this.ctx && this.layer) {
            // Fade the old layer out; notes already scheduled ring out under the fade
            const old = this.layer;
            const now = this.ctx.currentTime;
            old.gain.cancelScheduledValues(now);
            old.gain.setValueAtTime(old.gain.value, now);
            old.gain.linearRampToValueAtTime(0, now + FADE_OUT_S);
            window.setTimeout(() => old.disconnect(), (FADE_OUT_S + 3) * 1000);
            this.layer = null;
        }
        this.playing = null;

        if (!want) {
            this.stopTimer();
            return;
        }

        const ctx = this.ensureGraph();
        if (!ctx || !this.master || !this.bus) return;
        const now = ctx.currentTime;
        const layer = ctx.createGain();
        layer.gain.setValueAtTime(0, now);
        layer.gain.linearRampToValueAtTime(LAYER_LEVEL[want], now + FADE_IN_S[want]);
        layer.connect(this.master);
        this.layer = layer;
        this.playing = want;
        this.bar = 0;
        this.step = 0;
        this.nextStepTime = now + 0.08;
        this.startTimer();
    }

    private ensureGraph(): AudioContext | null {
        const ctx = SoundSynth.getInstance().getContext();
        if (!ctx) return null;
        if (this.ctx === ctx && this.master && this.bus) return ctx;
        this.ctx = ctx;
        this.master = ctx.createGain();
        this.master.connect(ctx.destination);
        this.rampMaster(ctx.currentTime, 0.01);
        this.bus = { ...createBus(ctx, this.master), out: this.master };
        return ctx;
    }

    private rampMaster(now: number, seconds: number): void {
        if (!this.master) return;
        const v = MUSIC_VOLUME * this.volume * (this.ducked ? DUCKED_FACTOR : 1);
        this.master.gain.cancelScheduledValues(now);
        this.master.gain.setValueAtTime(this.master.gain.value, now);
        this.master.gain.linearRampToValueAtTime(v, now + seconds);
    }

    private startTimer(): void {
        if (this.timer !== null) return;
        this.timer = window.setInterval(() => this.pump(), TICK_MS);
        this.pump();
    }

    private stopTimer(): void {
        if (this.timer === null) return;
        window.clearInterval(this.timer);
        this.timer = null;
    }

    private pump(): void {
        const ctx = this.ctx;
        const mood = this.playing;
        if (!ctx || !mood || !this.layer || !this.bus) return;
        if (ctx.state !== 'running') {
            // Context still locked: keep the clock pinned so nothing bursts out on unlock
            this.nextStepTime = ctx.currentTime + 0.08;
            return;
        }
        // If the timer stalled (tab throttling), skip ahead instead of firing a burst
        if (this.nextStepTime < ctx.currentTime - 0.1) this.nextStepTime = ctx.currentTime + 0.05;

        const sps = secondsPerStep(mood);
        const layerBus: Bus = { out: this.layer, send: this.bus.send, noise: this.bus.noise };
        while (this.nextStepTime < ctx.currentTime + LOOKAHEAD_S) {
            if (this.step === 0) {
                for (const ev of barEvents(mood, this.bar)) {
                    playEvent(ctx, layerBus, mood, ev, this.nextStepTime + ev.step * sps, sps);
                }
            }
            this.nextStepTime += sps;
            this.step += 1;
            if (this.step >= STEPS_PER_BAR) {
                this.step = 0;
                this.bar += 1;
            }
        }
    }

    /**
     * Render `bars` bars of a mood into any context (used for offline previews).
     * Returns the duration in seconds.
     */
    public static renderInto(ctx: BaseAudioContext, dest: AudioNode, mood: MusicMood, bars: number, startBar = 0): number {
        const master = ctx.createGain();
        master.gain.value = MUSIC_VOLUME * LAYER_LEVEL[mood];
        master.connect(dest);
        const bus = { ...createBus(ctx, master), out: master };
        const sps = secondsPerStep(mood);
        for (let b = 0; b < bars; b++) {
            const barStart = 0.05 + b * STEPS_PER_BAR * sps;
            for (const ev of barEvents(mood, startBar + b)) playEvent(ctx, bus, mood, ev, barStart + ev.step * sps, sps);
        }
        return 0.05 + bars * STEPS_PER_BAR * sps;
    }
}

/** Echo send (soft feedback delay) plus a shared noise buffer for the drums */
function createBus(ctx: BaseAudioContext, out: AudioNode): Omit<Bus, 'out'> {
    const send = ctx.createGain();
    send.gain.value = 1;
    const delay = ctx.createDelay(1);
    delay.delayTime.value = 0.36;
    const fb = ctx.createGain();
    fb.gain.value = 0.32;
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 2400;
    const wet = ctx.createGain();
    wet.gain.value = 0.35;
    send.connect(delay);
    delay.connect(tone);
    tone.connect(fb);
    fb.connect(delay);
    tone.connect(wet);
    wet.connect(out);

    const noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.5), ctx.sampleRate);
    const data = noise.getChannelData(0);
    let seed = 12345;
    for (let i = 0; i < data.length; i++) {
        seed = (seed * 1103515245 + 12345) >>> 0;
        data[i] = (seed / 4294967296) * 2 - 1;
    }
    return { send, noise };
}

function envGain(ctx: BaseAudioContext, t: number, peak: number, attack: number, hold: number, release: number): GainNode {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    if (hold > 0) g.gain.setValueAtTime(peak, t + attack + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + hold + release);
    return g;
}

function osc(ctx: BaseAudioContext, type: OscillatorType, freq: number, t: number, stop: number, detune = 0): OscillatorNode {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (detune) o.detune.setValueAtTime(detune, t);
    o.start(t);
    o.stop(stop);
    return o;
}

function lowpass(ctx: BaseAudioContext, freq: number, q = 0.7): BiquadFilterNode {
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = freq;
    f.Q.value = q;
    return f;
}

function noiseHit(ctx: BaseAudioContext, bus: Bus, t: number, type: BiquadFilterType, freq: number, peak: number, decay: number): void {
    const src = ctx.createBufferSource();
    src.buffer = bus.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = 0.8;
    const g = envGain(ctx, t, peak, 0.002, 0, decay);
    src.connect(f);
    f.connect(g);
    g.connect(bus.out);
    src.start(t);
    src.stop(t + decay + 0.05);
}

function playEvent(ctx: BaseAudioContext, bus: Bus, mood: MusicMood, ev: NoteEvent, t: number, sps: number): void {
    const freq = midiToFreq(ev.midi);
    const dur = ev.len * sps;
    switch (ev.inst) {
        case 'pad': {
            const attack = mood === 'calm' ? 0.9 : 0.4;
            const release = mood === 'calm' ? 1.6 : 0.8;
            const hold = Math.max(0, dur - attack);
            const g = envGain(ctx, t, 0.05 * ev.vel, attack, hold, release);
            const f = lowpass(ctx, mood === 'calm' ? 1300 : 1700);
            const end = t + attack + hold + release + 0.05;
            osc(ctx, 'triangle', freq, t, end, -6).connect(f);
            osc(ctx, 'sine', freq, t, end, 7).connect(f);
            f.connect(g);
            g.connect(bus.out);
            break;
        }
        case 'bass': {
            const type: OscillatorType = mood === 'calm' ? 'sine' : mood === 'battle' ? 'triangle' : 'sawtooth';
            const peak = (mood === 'boss' ? 0.11 : 0.2) * ev.vel;
            const g = envGain(ctx, t, peak, 0.01, Math.max(0, dur * 0.55), Math.max(0.08, dur * 0.5));
            const f = lowpass(ctx, mood === 'boss' ? 520 : 900);
            osc(ctx, type, freq, t, t + dur * 1.2 + 0.1).connect(f);
            f.connect(g);
            g.connect(bus.out);
            break;
        }
        case 'pluck': {
            const g = envGain(ctx, t, 0.085 * ev.vel, 0.006, 0, 0.9);
            const f = lowpass(ctx, 3200);
            osc(ctx, 'triangle', freq, t, t + 1).connect(f);
            osc(ctx, 'sine', freq * 2, t, t + 0.4).connect(f);
            f.connect(g);
            g.connect(bus.out);
            g.connect(bus.send);
            break;
        }
        case 'lead': {
            const release = mood === 'boss' ? 0.18 : 0.35;
            const hold = Math.max(0, dur * 0.7 - 0.02);
            const g = envGain(ctx, t, 0.06 * ev.vel, 0.02, hold, release);
            const f = lowpass(ctx, mood === 'boss' ? 2200 : 2600);
            const end = t + 0.02 + hold + release + 0.05;
            const o = osc(ctx, mood === 'boss' ? 'square' : 'triangle', freq, t, end);
            // Light vibrato
            const lfo = osc(ctx, 'sine', 5.2, t, end);
            const depth = ctx.createGain();
            depth.gain.value = freq * 0.006;
            lfo.connect(depth);
            depth.connect(o.frequency);
            o.connect(f);
            f.connect(g);
            g.connect(bus.out);
            g.connect(bus.send);
            break;
        }
        case 'arp': {
            const g = envGain(ctx, t, 0.04 * ev.vel, 0.004, 0, mood === 'boss' ? 0.12 : 0.22);
            osc(ctx, 'triangle', freq, t, t + 0.3).connect(g);
            g.connect(bus.out);
            if (mood !== 'boss') g.connect(bus.send);
            break;
        }
        case 'stab': {
            const g = envGain(ctx, t, 0.045 * ev.vel, 0.006, 0, Math.max(0.15, dur));
            const f = ctx.createBiquadFilter();
            f.type = 'lowpass';
            f.Q.value = 2;
            f.frequency.setValueAtTime(2200, t);
            f.frequency.exponentialRampToValueAtTime(420, t + Math.max(0.15, dur));
            osc(ctx, 'sawtooth', freq, t, t + dur + 0.25, -8).connect(f);
            osc(ctx, 'sawtooth', freq, t, t + dur + 0.25, 8).connect(f);
            f.connect(g);
            g.connect(bus.out);
            break;
        }
        case 'kick': {
            const o = ctx.createOscillator();
            o.type = 'sine';
            o.frequency.setValueAtTime(140, t);
            o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
            const g = envGain(ctx, t, 0.42 * ev.vel, 0.003, 0, 0.26);
            o.connect(g);
            g.connect(bus.out);
            o.start(t);
            o.stop(t + 0.32);
            break;
        }
        case 'snare': {
            noiseHit(ctx, bus, t, 'bandpass', 1900, 0.22 * ev.vel, 0.16);
            const g = envGain(ctx, t, 0.12 * ev.vel, 0.002, 0, 0.09);
            osc(ctx, 'triangle', 190, t, t + 0.12).connect(g);
            g.connect(bus.out);
            break;
        }
        case 'hat':
            noiseHit(ctx, bus, t, 'highpass', 7200, 0.09 * ev.vel, 0.04);
            break;
        case 'tom': {
            const o = ctx.createOscillator();
            o.type = 'sine';
            o.frequency.setValueAtTime(freq * 1.4, t);
            o.frequency.exponentialRampToValueAtTime(freq, t + 0.08);
            const g = envGain(ctx, t, 0.3 * ev.vel, 0.003, 0, 0.22);
            o.connect(g);
            g.connect(bus.out);
            o.start(t);
            o.stop(t + 0.28);
            break;
        }
    }
}
