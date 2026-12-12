import { MetaSaveManager } from '../state/MetaSaveManager';
import { isPlatformMuted, onPlatformMuteChange } from '../platform/CrazyGames';
import { jitterRatio, MAX_COMBO_STEP, nextComboStep, pentatonicRatio } from './SoundMath';

export type SoundName =
    | 'shoot'
    | 'crossbow'
    | 'frost'
    | 'mortar'
    | 'mortarHit'
    | 'hit'
    | 'kill'
    | 'coin'
    | 'xp'
    | 'build'
    | 'repair'
    | 'levelup'
    | 'wave'
    | 'wallHit'
    | 'gameover'
    | 'block'
    | 'bossHorn'
    | 'slam'
    | 'heartbeat'
    | 'slash'
    | 'shatter'
    | 'execute';

type ComboSound = 'coin' | 'xp' | 'kill';

const COMBO_CONFIG: Record<ComboSound, { windowMs: number; maxStep: number }> = {
    coin: { windowMs: 520, maxStep: MAX_COMBO_STEP },
    xp: { windowMs: 520, maxStep: MAX_COMBO_STEP },
    kill: { windowMs: 650, maxStep: MAX_COMBO_STEP },
};

interface NoiseSpec {
    filterType: BiquadFilterType;
    freq: number;
    endFreq?: number;
    q?: number;
    duration: number;
    volume: number;
    startTime: number;
    pan?: number;
}

export class SoundSynth {
    private static instance: SoundSynth | null = null;
    private ctx: AudioContext | null = null;
    private muted: boolean;
    private lastPlayed: Map<SoundName, number> = new Map();
    private comboState: Map<ComboSound, { step: number; lastMs: number }> = new Map();
    private muteListeners: Array<(muted: boolean) => void> = [];
    private sfxBus: GainNode | null = null;
    private noiseBuffer: AudioBuffer | null = null;
    private sfxVolume: number;

    private constructor() {
        this.muted = MetaSaveManager.getInstance().isMuted();
        this.sfxVolume = MetaSaveManager.getInstance().getSfxVolume();
        // CrazyGames' site mute and ad breaks override the in-game toggle (it can't re-enable audio)
        onPlatformMuteChange(() => this.notifyMute());
    }

    private notifyMute(): void {
        const m = this.isMuted();
        if (m && this.ctx && this.ctx.state === 'running') this.ctx.suspend().catch(() => {});
        if (!m && this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
        for (const fn of this.muteListeners) fn(m);
    }

    /** 0..1, applied live to every effect */
    public setSfxVolume(v: number): void {
        this.sfxVolume = Math.max(0, Math.min(1, v));
        if (this.ctx && this.sfxBus) this.sfxBus.gain.setTargetAtTime(this.sfxVolume, this.ctx.currentTime, 0.02);
    }

    public static getInstance(): SoundSynth {
        if (!SoundSynth.instance) {
            SoundSynth.instance = new SoundSynth();
        }
        return SoundSynth.instance;
    }

    /** Effective mute: the player's toggle, or the platform (CrazyGames mute setting / ad playing) */
    public isMuted(): boolean {
        return this.muted || isPlatformMuted();
    }

    public toggleMute(): boolean {
        this.muted = !this.muted;
        MetaSaveManager.getInstance().setMuted(this.muted);
        this.notifyMute();
        return this.isMuted();
    }

    public onMuteChange(fn: (muted: boolean) => void): void {
        this.muteListeners.push(fn);
    }

    /** Shared AudioContext for the music engine (null while muted or unsupported) */
    public getContext(): AudioContext | null {
        return this.ensureContext();
    }

    /** Reset combo escalations (e.g. on scene restart). */
    public resetCombos(): void {
        this.comboState.clear();
    }

    private ensureContext(): AudioContext | null {
        if (this.isMuted()) return null;
        if (!this.ctx) {
            const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
            if (!AudioCtx) return null;
            this.ctx = new AudioCtx();
            this.sfxBus = this.ctx.createGain();
            this.sfxBus.gain.value = this.sfxVolume;
            this.sfxBus.connect(this.ctx.destination);
        }
        if (this.ctx.state === 'suspended') {
            this.ctx.resume().catch(() => {});
        }
        return this.ctx;
    }

    private ensureNoiseBuffer(ctx: AudioContext): AudioBuffer | null {
        if (this.noiseBuffer) return this.noiseBuffer;
        if (typeof ctx.createBuffer !== 'function') return null;
        const length = Math.max(1, Math.floor(ctx.sampleRate * 0.25));
        const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < length; i++) {
            data[i] = Math.random() * 2 - 1;
        }
        this.noiseBuffer = buffer;
        return buffer;
    }

    private advanceCombo(name: ComboSound, nowMs: number): number {
        const cfg = COMBO_CONFIG[name];
        const prev = this.comboState.get(name);
        const step = nextComboStep(prev?.step ?? -1, prev?.lastMs ?? 0, nowMs, cfg.windowMs, cfg.maxStep);
        this.comboState.set(name, { step, lastMs: nowMs });
        return pentatonicRatio(step, cfg.maxStep);
    }

    public play(name: SoundName, pan = 0): void {
        const nowMs = performance.now();
        const prev = this.lastPlayed.get(name) ?? 0;
        const minGap = name === 'hit' ? 42 : name === 'coin' || name === 'xp' ? 36 : name === 'kill' ? 28 : 30;
        if (nowMs - prev < minGap) return;
        this.lastPlayed.set(name, nowMs);

        if (this.sfxVolume <= 0.001) return;
        const ctx = this.ensureContext();
        if (!ctx) return;

        const t = ctx.currentTime;
        switch (name) {
            case 'shoot': {
                const j = jitterRatio(0.055);
                this.tone(ctx, 'triangle', 520 * j, 290 * j, 0.06, 0.06, t, pan);
                break;
            }
            case 'crossbow': {
                const j = jitterRatio(0.045);
                this.tone(ctx, 'sawtooth', 320 * j, 140 * j, 0.09, 0.08, t, pan);
                this.noiseBurst(ctx, { filterType: 'bandpass', freq: 1900 * j, q: 1.8, duration: 0.025, volume: 0.032, startTime: t, pan });
                break;
            }
            case 'frost': {
                const j = jitterRatio(0.05);
                this.tone(ctx, 'sine', 880 * j, 1160 * j, 0.09, 0.05, t, pan);
                break;
            }
            case 'mortar': {
                const j = jitterRatio(0.04);
                this.tone(ctx, 'sine', 150 * j, 58 * j, 0.16, 0.11, t, pan);
                break;
            }
            case 'mortarHit':
                // Punchy paper-cut artillery blast thump + crisp cardboard crackle
                this.tone(ctx, 'sine', 128, 38, 0.22, 0.13, t, pan);
                this.tone(ctx, 'triangle', 260, 76, 0.13, 0.085, t, pan);
                this.noiseBurst(ctx, {
                    filterType: 'bandpass',
                    freq: 920,
                    endFreq: 280,
                    q: 0.9,
                    duration: 0.13,
                    volume: 0.075,
                    startTime: t,
                    pan,
                });
                break;
            case 'hit': {
                const j = jitterRatio(0.06);
                this.tone(ctx, 'triangle', 260 * j, 140 * j, 0.045, 0.045, t, pan);
                this.noiseBurst(ctx, { filterType: 'bandpass', freq: 2400 * j, q: 1.8, duration: 0.018, volume: 0.024, startTime: t, pan });
                break;
            }
            case 'kill': {
                // Pentatonic pop + crisp paper-tear transient
                const mult = this.advanceCombo('kill', nowMs);
                this.tone(ctx, 'triangle', 330 * mult, 495 * mult, 0.072, 0.06, t, pan);
                this.noiseBurst(ctx, {
                    filterType: 'bandpass',
                    freq: 1750,
                    endFreq: 2650,
                    q: 1.5,
                    duration: 0.042,
                    volume: 0.044,
                    startTime: t,
                    pan,
                });
                break;
            }
            case 'coin': {
                // Bright pentatonic marimba/bell climb on pickup chains & wave-end vacuum
                const mult = this.advanceCombo('coin', nowMs);
                this.tone(ctx, 'sine', 880 * mult, 1175 * mult, 0.075, 0.052, t, pan);
                this.tone(ctx, 'triangle', 1760 * mult, 1760 * mult, 0.035, 0.018, t, pan);
                break;
            }
            case 'xp': {
                // Silky pentatonic crystal-paper chime
                const mult = this.advanceCombo('xp', nowMs);
                this.tone(ctx, 'sine', 640 * mult, 860 * mult, 0.06, 0.042, t, pan);
                break;
            }
            case 'build':
                this.tone(ctx, 'triangle', 240, 360, 0.08, 0.09, t, pan);
                this.tone(ctx, 'triangle', 360, 480, 0.08, 0.08, t + 0.06, pan);
                this.noiseBurst(ctx, { filterType: 'bandpass', freq: 1350, q: 1.6, duration: 0.028, volume: 0.03, startTime: t, pan });
                break;
            case 'repair':
                this.tone(ctx, 'triangle', 310, 420, 0.06, 0.07, t, pan);
                this.tone(ctx, 'triangle', 420, 520, 0.07, 0.06, t + 0.05, pan);
                break;
            case 'levelup':
                this.tone(ctx, 'triangle', 523, 523, 0.12, 0.08, t, pan);
                this.tone(ctx, 'triangle', 659, 659, 0.12, 0.08, t + 0.08, pan);
                this.tone(ctx, 'triangle', 784, 987, 0.18, 0.09, t + 0.16, pan);
                break;
            case 'wave':
                this.tone(ctx, 'triangle', 392, 494, 0.12, 0.07, t, pan);
                this.tone(ctx, 'triangle', 494, 587, 0.15, 0.07, t + 0.09, pan);
                break;
            case 'wallHit': {
                const j = jitterRatio(0.05);
                this.tone(ctx, 'sine', 130 * j, 82 * j, 0.07, 0.06, t, pan);
                this.noiseBurst(ctx, { filterType: 'lowpass', freq: 650, duration: 0.035, volume: 0.03, startTime: t, pan });
                break;
            }
            case 'gameover':
                this.tone(ctx, 'triangle', 330, 220, 0.2, 0.09, t, pan);
                this.tone(ctx, 'triangle', 220, 145, 0.35, 0.1, t + 0.18, pan);
                break;
            case 'block': {
                // Crisp short wood/cardboard knock
                const j = jitterRatio(0.05);
                this.tone(ctx, 'triangle', 410 * j, 195 * j, 0.045, 0.075, t, pan);
                this.noiseBurst(ctx, { filterType: 'bandpass', freq: 1650 * j, q: 2.3, duration: 0.024, volume: 0.052, startTime: t, pan });
                break;
            }
            case 'bossHorn':
                // Deep paper drum + brass war horn
                this.tone(ctx, 'sine', 120, 62, 0.28, 0.12, t, pan);
                this.tone(ctx, 'triangle', 175, 130, 0.32, 0.09, t + 0.08, pan);
                this.tone(ctx, 'sine', 110, 56, 0.34, 0.11, t + 0.22, pan);
                break;
            case 'slash': {
                // Paper blade swish: airy swept noise + falling blade tone
                const j = jitterRatio(0.06);
                this.tone(ctx, 'sawtooth', 640 * j, 190 * j, 0.075, 0.03, t, pan);
                this.tone(ctx, 'triangle', 1250 * j, 520 * j, 0.06, 0.028, t, pan);
                this.noiseBurst(ctx, {
                    filterType: 'bandpass',
                    freq: 2300 * j,
                    endFreq: 900 * j,
                    q: 1.2,
                    duration: 0.068,
                    volume: 0.046,
                    startTime: t,
                    pan,
                });
                break;
            }
            case 'shatter':
                // Crisp glacial / shield break: bright paper crack + twin crystalline chimes
                this.noiseBurst(ctx, {
                    filterType: 'highpass',
                    freq: 2900,
                    endFreq: 1400,
                    duration: 0.06,
                    volume: 0.062,
                    startTime: t,
                    pan,
                });
                this.tone(ctx, 'triangle', 1180, 1760, 0.09, 0.065, t, pan);
                this.tone(ctx, 'sine', 1560, 2090, 0.12, 0.05, t + 0.025, pan);
                break;
            case 'execute':
                // Weighty Vanguard execution cleave: deep snap + sharp paper rip
                this.tone(ctx, 'sine', 175, 58, 0.14, 0.11, t, pan);
                this.tone(ctx, 'sawtooth', 520, 180, 0.09, 0.055, t, pan);
                this.noiseBurst(ctx, {
                    filterType: 'bandpass',
                    freq: 2100,
                    endFreq: 850,
                    q: 1.3,
                    duration: 0.07,
                    volume: 0.06,
                    startTime: t,
                    pan,
                });
                break;
            case 'heartbeat':
                // Low double thump (lub-dub) for the Citadel low-HP warning
                this.tone(ctx, 'sine', 78, 48, 0.14, 0.1, t, pan);
                this.tone(ctx, 'sine', 70, 44, 0.12, 0.07, t + 0.17, pan);
                break;
            case 'slam':
                // Heavy paper-cut impact thud + crisp shock crackle
                this.tone(ctx, 'sine', 135, 42, 0.24, 0.13, t, pan);
                this.tone(ctx, 'triangle', 220, 74, 0.14, 0.08, t, pan);
                this.noiseBurst(ctx, {
                    filterType: 'bandpass',
                    freq: 760,
                    endFreq: 240,
                    q: 0.85,
                    duration: 0.11,
                    volume: 0.065,
                    startTime: t,
                    pan,
                });
                break;
        }
    }

    private connectToBus(ctx: AudioContext, node: AudioNode, pan: number, startTime: number): void {
        const dest = this.sfxBus ?? ctx.destination;
        if (pan !== 0 && typeof ctx.createStereoPanner === 'function') {
            const panner = ctx.createStereoPanner();
            panner.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), startTime);
            node.connect(panner);
            panner.connect(dest);
        } else {
            node.connect(dest);
        }
    }

    private noiseBurst(ctx: AudioContext, spec: NoiseSpec): void {
        const buffer = this.ensureNoiseBuffer(ctx);
        if (!buffer || typeof ctx.createBiquadFilter !== 'function') return;

        const src = ctx.createBufferSource();
        src.buffer = buffer;

        const filter = ctx.createBiquadFilter();
        filter.type = spec.filterType;
        filter.frequency.setValueAtTime(Math.max(80, spec.freq), spec.startTime);
        if (spec.endFreq !== undefined) {
            filter.frequency.exponentialRampToValueAtTime(Math.max(80, spec.endFreq), spec.startTime + spec.duration);
        }
        if (spec.q !== undefined) {
            filter.Q.setValueAtTime(spec.q, spec.startTime);
        }

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.0001, spec.startTime);
        gain.gain.linearRampToValueAtTime(spec.volume, spec.startTime + 0.004);
        gain.gain.exponentialRampToValueAtTime(0.0001, spec.startTime + spec.duration);

        src.connect(filter);
        filter.connect(gain);
        this.connectToBus(ctx, gain, spec.pan ?? 0, spec.startTime);

        src.start(spec.startTime);
        src.stop(spec.startTime + spec.duration + 0.01);
    }

    private tone(
        ctx: AudioContext,
        type: OscillatorType,
        startFreq: number,
        endFreq: number,
        duration: number,
        volume: number,
        startTime: number,
        pan = 0
    ): void {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(startFreq, startTime);
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), startTime + duration);

        gain.gain.setValueAtTime(0.0001, startTime);
        gain.gain.linearRampToValueAtTime(volume, startTime + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

        osc.connect(gain);
        this.connectToBus(ctx, gain, pan, startTime);
        osc.start(startTime);
        osc.stop(startTime + duration + 0.01);
    }
}
