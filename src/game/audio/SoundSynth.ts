import { MetaSaveManager } from '../state/MetaSaveManager';

type SoundName =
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
    | 'slash';

export class SoundSynth {
    private static instance: SoundSynth | null = null;
    private ctx: AudioContext | null = null;
    private muted: boolean;
    private lastPlayed: Map<SoundName, number> = new Map();
    private muteListeners: Array<(muted: boolean) => void> = [];
    private sfxBus: GainNode | null = null;
    private sfxVolume: number;

    private constructor() {
        this.muted = MetaSaveManager.getInstance().isMuted();
        this.sfxVolume = MetaSaveManager.getInstance().getSfxVolume();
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

    public isMuted(): boolean {
        return this.muted;
    }

    public toggleMute(): boolean {
        this.muted = !this.muted;
        MetaSaveManager.getInstance().setMuted(this.muted);
        for (const fn of this.muteListeners) fn(this.muted);
        return this.muted;
    }

    public onMuteChange(fn: (muted: boolean) => void): void {
        this.muteListeners.push(fn);
    }

    /** Shared AudioContext for the music engine (null while muted or unsupported) */
    public getContext(): AudioContext | null {
        return this.ensureContext();
    }

    private ensureContext(): AudioContext | null {
        if (this.muted) return null;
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

    public play(name: SoundName, pan = 0): void {
        const nowMs = performance.now();
        const prev = this.lastPlayed.get(name) ?? 0;
        const minGap = name === 'hit' || name === 'coin' || name === 'xp' ? 45 : 30;
        if (nowMs - prev < minGap) return;
        this.lastPlayed.set(name, nowMs);

        if (this.sfxVolume <= 0.001) return;
        const ctx = this.ensureContext();
        if (!ctx) return;

        const t = ctx.currentTime;
        switch (name) {
            case 'shoot':
                this.tone(ctx, 'triangle', 520, 290, 0.06, 0.06, t, pan);
                break;
            case 'crossbow':
                this.tone(ctx, 'sawtooth', 320, 140, 0.09, 0.08, t, pan);
                break;
            case 'frost':
                this.tone(ctx, 'sine', 880, 1160, 0.09, 0.05, t, pan);
                break;
            case 'mortar':
                this.tone(ctx, 'sine', 150, 58, 0.16, 0.11, t, pan);
                break;
            case 'mortarHit':
                // Punchy paper-cut artillery blast thump + crisp crackle
                this.tone(ctx, 'sine', 128, 38, 0.22, 0.13, t, pan);
                this.tone(ctx, 'triangle', 260, 76, 0.13, 0.085, t, pan);
                break;
            case 'hit':
                this.tone(ctx, 'triangle', 260, 140, 0.045, 0.045, t, pan);
                break;
            case 'kill':
                this.tone(ctx, 'triangle', 340, 520, 0.07, 0.06, t, pan);
                break;
            case 'coin':
                this.tone(ctx, 'sine', 960, 1320, 0.07, 0.05, t, pan);
                break;
            case 'xp':
                this.tone(ctx, 'sine', 680, 910, 0.055, 0.04, t, pan);
                break;
            case 'build':
                this.tone(ctx, 'triangle', 240, 360, 0.08, 0.09, t, pan);
                this.tone(ctx, 'triangle', 360, 480, 0.08, 0.08, t + 0.06, pan);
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
            case 'wallHit':
                this.tone(ctx, 'sine', 130, 82, 0.07, 0.06, t, pan);
                break;
            case 'gameover':
                this.tone(ctx, 'triangle', 330, 220, 0.2, 0.09, t, pan);
                this.tone(ctx, 'triangle', 220, 145, 0.35, 0.1, t + 0.18, pan);
                break;
            case 'block':
                // Crisp short wood/cardboard knock
                this.tone(ctx, 'triangle', 410, 195, 0.045, 0.075, t, pan);
                break;
            case 'bossHorn':
                // Deep paper drum + brass war horn
                this.tone(ctx, 'sine', 120, 62, 0.28, 0.12, t, pan);
                this.tone(ctx, 'triangle', 175, 130, 0.32, 0.09, t + 0.08, pan);
                this.tone(ctx, 'sine', 110, 56, 0.34, 0.11, t + 0.22, pan);
                break;
            case 'slash':
                // Paper blade swish: quick falling saw + airy triangle
                this.tone(ctx, 'sawtooth', 640, 190, 0.075, 0.03, t, pan);
                this.tone(ctx, 'triangle', 1250, 520, 0.06, 0.028, t, pan);
                break;
            case 'heartbeat':
                // Low double thump (lub-dub) for the Citadel low-HP warning
                this.tone(ctx, 'sine', 78, 48, 0.14, 0.1, t, pan);
                this.tone(ctx, 'sine', 70, 44, 0.12, 0.07, t + 0.17, pan);
                break;
            case 'slam':
                // Heavy paper-cut impact thud
                this.tone(ctx, 'sine', 135, 42, 0.24, 0.13, t, pan);
                this.tone(ctx, 'triangle', 220, 74, 0.14, 0.08, t, pan);
                break;
        }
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
        if (pan !== 0 && typeof ctx.createStereoPanner === 'function') {
            const panner = ctx.createStereoPanner();
            panner.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), startTime);
            gain.connect(panner);
            panner.connect(this.sfxBus ?? ctx.destination);
        } else {
            gain.connect(this.sfxBus ?? ctx.destination);
        }
        osc.start(startTime);
        osc.stop(startTime + duration + 0.01);
    }
}
