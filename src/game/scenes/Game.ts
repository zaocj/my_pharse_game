import Phaser, { Scene } from 'phaser';
import { applyCameraScale, isFollowCamera } from '../systems/RenderScale';
import { hitStopAllowed, shakeCamera } from '../systems/ScreenShake';
import { seededRandom } from '../graphics/PaperArt';
import { preloadBossSheets } from '../graphics/BossAssets';
import { RunLog, RunSnapshot } from '../state/RunLog';
import { drawBush, drawFlower, drawPebble, drawTuft } from '../graphics/StructureArt';
import { ALL_FRONTS, BALANCE, FRONTS, GAME_HEIGHT, GAME_WIDTH, MAP, PALETTE, SHOW_WORLD_LABELS, Side } from '../config/constants';
import { DISCOVERY_ENEMY_TIPS, LevelUpCard, META_EXTRA_SLOT_ORDER, TurretType, TURRET_CONFIGS } from '../config/gameData';
import { SoundSynth } from '../audio/SoundSynth';
import { MusicEngine } from '../audio/MusicEngine';
import { CitadelCore, ForgePad, OutpostBarricade, TurretSlot, WallSegment } from '../entities/DefenseStructures';
import { Enemy } from '../entities/Enemy';
import { Hero } from '../entities/Hero';
import { I18nManager, t } from '../i18n/I18nManager';
import { MetaSaveManager } from '../state/MetaSaveManager';
import { cloneDamageTotals } from '../state/DamageStats';
import { RunState } from '../state/RunState';
import { BossController } from '../systems/BossController';
import { CombatSystem } from '../systems/CombatSystem';
import { HeroSkillSystem } from '../systems/HeroSkills';
import { clampHeat, heatModifiers } from '../systems/HeatLevels';
import { InteractionSystem } from '../systems/InteractionSystem';
import { WaveHudSnapshot, WaveManager } from '../systems/WaveManager';
import { CoachStep, CoachTips, COACH_STEPS, holdsWaveCountdown } from '../systems/CoachTips';
import { DomOverlay, QuitPreview } from '../ui/DomOverlay';
import { HeroId, isHeroId } from '../config/heroes';
import { happytime, isAdPlaying, isRewardedAdAvailable, setGameplayActive, showMidgameAd, showRewardedAd } from '../platform/CrazyGames';
import { isPortraitBlocked, isTouchUi, onPortraitBlockedChange } from '../platform/Device';

/** Site confetti for a new best wave only once the record means something */
const HAPPYTIME_MIN_WAVE = 5;

/** Ignore level-up picks / rerolls / banishes this long after the modal opens, so hotkeys pressed mid-combat don't pick a card by accident. */
const LEVEL_UP_INPUT_LOCK_MS = 400;

/** Game-feel tuning: freeze-frames on heavy impacts and the Citadel low-HP warning */
const FEEL = {
    /** Boss kill: world speed x0.3 for 0.9s of real time */
    bossSlowMoMs: 900,
    bossSlowMoTimeScale: 0.3,
    wallBreachHitStopMs: 60,
    citadelHitStopMs: 35,
    /** Seconds between Citadel hit-stops, so a crowd hitting the core doesn't stutter the game */
    citadelHitStopCooldown: 1.2,
    lowHpRatio: 0.3,
    heartbeatInterval: 1.1,
} as const;

/** Why a 3-choice card pick is pending: a real level-up, a bought Citadel Blessing, or a Boss kill reward */
type ChoiceSource = 'level' | 'blessing' | 'boss';

interface PendingChoice {
    source: ChoiceSource;
    /** For 'level': the level this pick celebrates (several can queue from one big XP gain) */
    level: number;
}

interface EdgeWarningIndicator {
    container: Phaser.GameObjects.Container;
    countText: Phaser.GameObjects.Text;
    bossBadge: Phaser.GameObjects.Text;
    tween: Phaser.Tweens.Tween;
}

export class Game extends Scene {
    private runState!: RunState;
    private hero!: Hero;
    private citadel!: CitadelCore;
    private forge!: ForgePad;
    private walls: WallSegment[] = [];
    private turrets: TurretSlot[] = [];
    private barricades: OutpostBarricade[] = [];

    private combat!: CombatSystem;
    private skills!: HeroSkillSystem;
    private selfRepairAccum = 0;
    private bossController!: BossController;
    private waves!: WaveManager;
    private interaction!: InteractionSystem;
    private overlay!: DomOverlay;
    private soundSynth = SoundSynth.getInstance();
    private music = MusicEngine.getInstance();

    private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
    /** Drops the touch joystick (pause, modals); null on desktop */
    private touchStickRelease: (() => void) | null = null;
    private touchStickDraw: (() => void) | null = null;
    private unsubscribePortrait: (() => void) | null = null;
    private wasd!: {
        W: Phaser.Input.Keyboard.Key;
        A: Phaser.Input.Keyboard.Key;
        S: Phaser.Input.Keyboard.Key;
        D: Phaser.Input.Keyboard.Key;
    };
    private aimOverlayGfx!: Phaser.GameObjects.Graphics;
    private edgeWarnings: Partial<Record<Side, EdgeWarningIndicator>> = {};
    private zoneLabels: {
        safe?: Phaser.GameObjects.Text;
        westWilds?: Phaser.GameObjects.Text;
        eastWilds?: Phaser.GameObjects.Text;
        spawnLeft?: Phaser.GameObjects.Text;
        spawnRight?: Phaser.GameObjects.Text;
        gateLeft?: Phaser.GameObjects.Text;
        gateRight?: Phaser.GameObjects.Text;
    } = {};
    private unsubscribeLocale: (() => void) | null = null;

    private isManualPaused = false;
    private isBuildModalOpen = false;
    private isLevelUpPaused = false;
    private isGameOver = false;
    private isVictoryPaused = false;
    private victoryReached = false;
    private pendingVictory = false;
    /** Banked gold already paid out at the victory screen, so a later game over doesn't bank it twice */
    private alreadyBanked = 0;
    private wasWaveActive = false;
    /** First-run tutorial; inactive for returning players */
    private coach!: CoachTips;
    private coachMovedDist = 0;
    private coachLastPos = { x: 0, y: 0 };
    private coachSkillUsed = false;
    private coachForgeVisited = false;
    private coachWallRepaired = false;
    private coachWallHp: number[] = [];
    /** The tutorial already topped up gold for the first tower */
    private coachBuildGift = false;
    private coachArrowGfx: Phaser.GameObjects.Graphics | null = null;
    private coachHoldStep: CoachStep | null = null;
    private coachHoldElapsed = 0;
    private coachHoldTimedOut = false;
    /** Wave 4 first west-front attack alert shown */
    private leftAlertShown = false;
    /** True while the Citadel Second-Wind revive prompt is on screen */
    private isRevivePromptOpen = false;
    /** Whether this run has already spent its once-per-run Citadel revive */
    private reviveUsed = false;
    private runLog!: RunLog;
    private pendingChoices: PendingChoice[] = [];
    private lastAnnouncedLevel = 1;
    private levelUpInputUnlockAt = 0;
    private currentLevelUpChoices: LevelUpCard[] = [];
    private hudSyncAccum = 0;

    // Game feel: hit-stop, wall breach & Citadel low-HP feedback
    private hitStopMs = 0;
    private slowMoMs = 0;
    private citadelHitStopCooldown = 0;
    private lastCitadelHp = 0;
    private wallWasIntact: boolean[] = [];
    private lowHpBorder: Phaser.GameObjects.Graphics | null = null;
    private lowHpTween: Phaser.Tweens.Tween | null = null;
    private heartbeatTimer = 0;
    /** Beacon Level (difficulty tier) of this run */
    private heat = 0;
    /** Simulation speed toggle (1x or 2x), always reset to 1x on scene init/shutdown */
    private gameSpeed: 1 | 2 = 1;

    constructor() {
        super('Game');
    }

    init(): void {
        // Phaser 4 rule: always reset mutable state in init(), never only in constructor
        this.walls = [];
        this.turrets = [];
        this.barricades = [];
        this.edgeWarnings = {};
        this.isManualPaused = false;
        this.isBuildModalOpen = false;
        this.isLevelUpPaused = false;
        this.isGameOver = false;
        this.isVictoryPaused = false;
        this.isRevivePromptOpen = false;
        this.reviveUsed = false;
        this.coachArrowGfx = null;
        this.coachHoldStep = null;
        this.coachHoldElapsed = 0;
        this.coachHoldTimedOut = false;
        this.leftAlertShown = false;
        this.victoryReached = false;
        this.pendingVictory = false;
        this.alreadyBanked = 0;
        this.wasWaveActive = false;
        this.pendingChoices = [];
        this.lastAnnouncedLevel = 1;
        this.levelUpInputUnlockAt = 0;
        this.currentLevelUpChoices = [];
        this.hudSyncAccum = 0;
        this.hitStopMs = 0;
        this.slowMoMs = 0;
        this.citadelHitStopCooldown = 0;
        this.lastCitadelHp = 0;
        this.wallWasIntact = [];
        this.lowHpBorder = null;
        this.lowHpTween = null;
        this.heartbeatTimer = 0;
        this.heat = 0;
        this.gameSpeed = 1;
        this.anims.globalTimeScale = 1;
        this.tweens.timeScale = 1;
        this.zoneLabels = {};
        this.unsubscribeLocale = null;
    }

    create(): void {
        applyCameraScale(this);
        this.cameras.main.setBackgroundColor(PALETTE.bg);
        this.drawBattlefieldMap();
        preloadBossSheets(this);

        const meta = MetaSaveManager.getInstance().getData();
        let heroId: HeroId = meta.heroSelected;
        if (import.meta.env.DEV) {
            const devHero = new URLSearchParams(window.location.search).get('hero');
            if (isHeroId(devHero)) heroId = devHero;
        }
        this.runState = new RunState(meta, heroId);

        this.heat = Math.min(meta.heatUnlocked, clampHeat(meta.heatSelected));

        // Dev-only debug URL params (?wave=10&gold=999&heat=3); stripped from production builds
        let devStartWave = 1;
        if (import.meta.env.DEV) {
            const params = new URLSearchParams(window.location.search);
            const rawWave = Number(params.get('wave'));
            if (Number.isInteger(rawWave) && rawWave >= 1) {
                devStartWave = rawWave;
            }
            const rawGold = Number(params.get('gold'));
            if (params.has('gold') && Number.isFinite(rawGold) && rawGold >= 0) {
                this.runState.gold = Math.floor(rawGold);
            }
            if (params.has('heat')) {
                this.heat = clampHeat(Number(params.get('heat')));
            }
        }

        // Centered Bastion structures
        this.citadel = new CitadelCore(this, this.runState.structureHpMult);
        this.forge = new ForgePad(this);

        // Build left & right walls, gates, turret slots, and wild outposts from FRONTS
        const wallWidth = MAP.wallHalfWidth * 2;
        for (const front of ALL_FRONTS) {
            const prefix = front.side === 'left' ? 'L' : 'R';
            for (const seg of MAP.wallSegmentsTemplate) {
                this.walls.push(
                    new WallSegment(
                        this,
                        `${prefix}-${seg.suffix}`,
                        front.side,
                        front.wallLineX,
                        seg.y,
                        wallWidth,
                        seg.height,
                        seg.isGate,
                        this.runState.structureHpMult
                    )
                );
            }

            // "Forward Plans" talent pre-unlocks extra gate tower slots
            const talentSlots = META_EXTRA_SLOT_ORDER.slice(0, meta.talents.extraSlot);
            for (const slot of front.turretSlots) {
                const unlocked = slot.initialUnlocked || talentSlots.includes(slot.id);
                this.turrets.push(new TurretSlot(this, slot.id, front.side, slot.x, slot.y, unlocked, slot.labelKey));
            }

            for (const bp of front.outposts) {
                this.barricades.push(new OutpostBarricade(this, bp.id, front.side, bp.x, bp.y, bp.labelKey));
            }
        }

        // Hero spawns in central safe zone between Citadel and Forge
        this.hero = new Hero(this, MAP.heroSpawnPos.x, MAP.heroSpawnPos.y, this.runState.heroId);
        // Phones/tablets: zoomed-in camera that tracks the hero (desktop keeps the whole board in view)
        if (isFollowCamera()) applyCameraScale(this, this.hero.container);

        // Systems
        this.combat = new CombatSystem(this);
        this.skills = new HeroSkillSystem(this, this.combat);

        // First-run tutorial: until finished/skipped, on runs that start at wave 1 (?coach forces it)
        const forceCoach = new URLSearchParams(window.location.search).has('coach');
        this.coach = new CoachTips(forceCoach || (!meta.tutorialDone && devStartWave === 1));
        this.coachMovedDist = 0;
        this.coachLastPos = { x: this.hero.x, y: this.hero.y };
        this.coachSkillUsed = false;
        this.coachForgeVisited = false;
        this.coachWallRepaired = false;
        this.coachWallHp = [];
        this.coachBuildGift = false;
        this.selfRepairAccum = 0;
        this.bossController = new BossController(this);
        this.waves = new WaveManager(this, devStartWave, this.heat);
        this.runLog = new RunLog({ heat: this.heat, startWave: devStartWave, talents: { ...meta.talents }, hero: this.runState.heroId });
        this.interaction = new InteractionSystem(this);
        this.aimOverlayGfx = this.add.graphics().setDepth(33);
        this.bossController.onHitStop = (ms) => this.requestHitStop(ms);
        this.combat.onHitStop = (ms) => this.requestHitStop(ms);
        this.soundSynth.resetCombos();
        this.lastCitadelHp = this.citadel.hp;
        this.wallWasIntact = this.walls.map((w) => w.isIntact);
        this.createLowHpBorder();

        // Paper-cut directional warning arrows on left & right screen edges
        this.createEdgeWarnings();

        // Input setup (NO Escape pause binding — CrazyGames compliant!)
        this.setupInputs();

        // Mount crisp HTML/CSS HUD overlay
        this.overlay = DomOverlay.getInstance();
        this.overlay.mountGameHud(
            {
                onNextWave: () => this.handleEarlyNextWave(),
                onToggleBuild: () => this.toggleBuildModal(),
                onToggleSpeed: () => this.toggleGameSpeed(),
                onTogglePause: () => this.toggleManualPause(),
                onSkill: () => this.castSkill(),
            },
            this.heat
        );
        this.syncHud();

        this.coachWallHp = this.walls.map((w) => w.hp);
        this.coachArrowGfx = this.add.graphics().setDepth(40);
        this.updateCoach();

        // Live refresh world text & DOM UI when language toggles mid-run
        this.unsubscribeLocale = I18nManager.getInstance().subscribe(() => {
            this.refreshWorldLocale();
            this.overlay.refreshHudStaticLabels();
            this.syncHud();
        });

        // Phone turned upright: the rotate prompt covers the game, so pause the run (resume is the player's call)
        const pauseForPortrait = (blocked: boolean) => {
            if (blocked && !this.isPausedOrOver()) this.toggleManualPause();
        };
        this.unsubscribePortrait = onPortraitBlockedChange(pauseForPortrait);
        pauseForPortrait(isPortraitBlocked());

        // Clean shutdown to prevent leaked listeners/tweens/objects on <1s restart
        this.events.once('shutdown', () => {
            setGameplayActive(false);
            this.anims.globalTimeScale = 1;
            this.tweens.timeScale = 1;
            this.music.setDucked(false);
            this.unsubscribeLocale?.();
            this.unsubscribeLocale = null;
            this.destroyEdgeWarnings();
            this.lowHpTween?.stop();
            this.lowHpTween = null;
            this.bossController.onHitStop = null;
            this.bossController.destroy();
            this.combat.onHitStop = null;
            this.soundSynth.resetCombos();
            this.tweens.resumeAll();
            this.skills.destroy();
            this.combat.destroyAll();
            this.input.keyboard?.removeAllListeners();
            this.input.removeAllListeners();
            this.unsubscribePortrait?.();
            this.unsubscribePortrait = null;
            this.touchStickRelease = null;
            this.touchStickDraw = null;
            this.overlay.clear();
        });
    }

    update(_time: number, delta: number): void {
        this.updateMusic();
        // CrazyGames gameplayStart/Stop: menus, pause, revive prompt, settlement and active ads are breaks
        setGameplayActive(
            !this.isManualPaused && !this.isGameOver && !this.isVictoryPaused && !this.isRevivePromptOpen && !isAdPlaying()
        );
        this.clampEdgeWarningsToView();
        this.touchStickDraw?.();
        if (this.isPausedOrOver()) {
            // A finger held still while a card pick / modal opens must not keep walking the hero afterwards
            this.touchStickRelease?.();
            return;
        }

        // Hit-stop: freeze the simulation for a few frames after a heavy impact (tweens keep running)
        if (this.hitStopMs > 0) {
            this.hitStopMs -= delta;
            return;
        }

        // Strict delta-based frame-rate independence (60Hz / 144Hz / 240Hz identical speed)
        const baseDt = Math.min(delta, 50) / 1000;
        // Boss-kill slow motion overrides 2x speed so the slow-mo payoff always reads clearly
        let stepDt = baseDt;
        let subSteps = 1;
        if (this.slowMoMs > 0) {
            this.slowMoMs -= delta;
            stepDt = baseDt * FEEL.bossSlowMoTimeScale;
        } else {
            subSteps = this.gameSpeed;
        }

        for (let s = 0; s < subSteps; s++) {
            this.stepSimulation(stepDt);
            if (this.isPausedOrOver()) return;
        }

        const ctx = this.interaction.update(
            stepDt * subSteps,
            this.hero,
            this.runState,
            this.citadel,
            this.forge,
            this.turrets,
            this.walls,
            this.barricades,
            () => this.queueLevelUp('blessing')
        );
        this.overlay.updateContextPanel(ctx);
        this.updateCoach(baseDt);

        this.drawAimIndicator();

        // Show the victory screen once the wave-end vacuum has banked every pickup
        if (this.pendingVictory && !this.combat.hasLivePickups()) {
            this.pendingVictory = false;
            this.triggerVictory();
            return;
        }

        this.hudSyncAccum += baseDt;
        if (this.hudSyncAccum >= 0.08) {
            this.hudSyncAccum = 0;
            this.syncHud();
        }
    }

    /** Advances all world simulation by one fixed-cap step (called twice per frame at 2x speed to prevent tunneling). */
    private stepSimulation(dt: number): void {
        this.runState.tickTimers(dt);
        this.updateLoneHeroState();
        this.hero.update(dt, this.runState, this.cursors, this.wasd, this.walls);

        this.waves.update(dt, this.combat.getAliveEnemyCount(), (enemy) => {
            this.handleEnemySpawned(enemy);
        });
        this.runState.wave = this.waves.currentWave;
        this.runLog.tick(dt, this.citadel.hp, this.hero.isDead);
        if (!this.wasWaveActive && this.waves.isWaveActive) {
            this.runLog.beginWave(this.makeRunSnapshot());
            this.hero.cheatDeathReady = this.runState.hasUndyingOath;
        }
        if (this.wasWaveActive && !this.waves.isWaveActive) {
            this.handleWaveCleared(this.waves.currentWave);
        }
        this.wasWaveActive = this.waves.isWaveActive;

        this.bossController.update(
            dt,
            this.hero,
            this.walls,
            this.turrets,
            this.combat.enemies,
            (summon) => this.combat.addEnemy(summon),
            (x, y, color, count) => this.combat.spawnShards(x, y, color, count)
        );

        const killsBefore = this.runState.kills;
        this.combat.update(
            dt,
            this.runState,
            this.hero,
            this.citadel,
            this.walls,
            this.turrets,
            this.barricades,
            {
                onLevelUp: () => this.queueLevelUp('level'),
                onCitadelDestroyed: () => this.handleCitadelDestroyed(),
                onBossKilled: (boss) => {
                    this.slowMoMs = FEEL.bossSlowMoMs;
                    this.bossController.handleBossDefeated(
                        boss,
                        (x, y, color, count) => this.combat.spawnShards(x, y, color, count),
                        () => this.queueLevelUp('boss')
                    );
                    this.syncHud();
                },
            }
        );

        if (this.isGameOver) return;
        this.skills.update(dt, this.hero, this.runState);
        // Scrap Economy evolution: kills pay extra while a sentry is deployed
        const newKills = this.runState.kills - killsBefore;
        if (newKills > 0 && this.runState.hasEvolution('scrap_economy') && this.skills.hasSentry()) {
            this.runState.addGold(2 * newKills, false);
        }
        this.updateSelfRepair(dt);
        this.updateImpactFeedback(dt);
    }

    private requestHitStop(ms: number): void {
        if (!hitStopAllowed()) return;
        this.hitStopMs = Math.max(this.hitStopMs, ms);
    }

    /** Calm coral frame around the screen while the Citadel is low (breathing alpha, never flashing). */
    private createLowHpBorder(): void {
        const g = this.add.graphics().setDepth(60).setVisible(false).setAlpha(0.35);
        g.lineStyle(14, PALETTE.enemyCoral, 0.55);
        g.strokeRect(7, 7, GAME_WIDTH - 14, GAME_HEIGHT - 14);
        g.lineStyle(8, PALETTE.enemyCoral, 0.22);
        g.strokeRect(18, 18, GAME_WIDTH - 36, GAME_HEIGHT - 36);
        this.lowHpBorder = g;
        this.lowHpTween = this.tweens.add({
            targets: g,
            alpha: { from: 0.35, to: 0.8 },
            duration: 1100,
            ease: 'Sine.easeInOut',
            yoyo: true,
            repeat: -1,
            paused: true,
        });
    }

    /** Hit-stop on wall breaches & Citadel hits, plus the Citadel low-HP frame and heartbeat. */
    private updateImpactFeedback(dt: number): void {
        // Wall / gate breached this frame
        for (let i = 0; i < this.walls.length; i++) {
            const w = this.walls[i];
            if (this.wallWasIntact[i] && !w.isIntact) {
                this.requestHitStop(FEEL.wallBreachHitStopMs);
                shakeCamera(this, 140, 0.003);
                this.soundSynth.play('slam', w.side === 'left' ? -0.5 : 0.5);
            }
            this.wallWasIntact[i] = w.isIntact;
        }

        // Citadel took damage this frame (throttled so a crowd on the core doesn't stutter the game)
        this.citadelHitStopCooldown = Math.max(0, this.citadelHitStopCooldown - dt);
        if (this.citadel.hp < this.lastCitadelHp && this.citadelHitStopCooldown <= 0) {
            this.citadelHitStopCooldown = FEEL.citadelHitStopCooldown;
            this.requestHitStop(FEEL.citadelHitStopMs);
            shakeCamera(this, 90, 0.0018);
        }
        this.lastCitadelHp = this.citadel.hp;

        // Low-HP warning frame + heartbeat
        const isLow = this.citadel.hp > 0 && this.citadel.hp / this.citadel.maxHp < FEEL.lowHpRatio;
        if (this.lowHpBorder && this.lowHpBorder.visible !== isLow) {
            this.lowHpBorder.setVisible(isLow);
            if (isLow) this.lowHpTween?.resume();
            else this.lowHpTween?.pause();
        }
        if (isLow) {
            this.heartbeatTimer -= dt;
            if (this.heartbeatTimer <= 0) {
                this.heartbeatTimer = FEEL.heartbeatInterval;
                this.soundSynth.play('heartbeat');
            }
        } else {
            this.heartbeatTimer = 0;
        }
    }

    /** Scattered grass tufts, pebbles, flowers and a few bushes in the wilds (stable seed, off the road). */
    private drawGroundDecor(): void {
        const g = this.add.graphics().setDepth(1);
        const rnd = seededRandom(11);
        const roadTop = MAP.gateCenterY - 40;
        const roadBottom = MAP.gateCenterY + 40;
        const inWilds = (x: number, y: number) =>
            (x < MAP.safeZoneMinX - 70 || x > MAP.safeZoneMaxX + 70) && (y < roadTop || y > roadBottom) && y > MAP.playTopY + 20;
        for (let i = 0; i < 60; i++) {
            const x = 20 + rnd() * (GAME_WIDTH - 40);
            const y = MAP.playTopY + 20 + rnd() * (GAME_HEIGHT - MAP.playTopY - 50);
            const kind = rnd();
            const s = 0.8 + rnd() * 0.5;
            if (!inWilds(x, y)) continue;
            if (kind < 0.6) drawTuft(g, x, y, s);
            else if (kind < 0.85) drawPebble(g, x, y, s);
            else drawFlower(g, x, y);
        }
        for (const [x, y] of [
            [36, 130],
            [1244, 640],
            [40, 660],
            [1240, 150],
        ] as const) {
            drawBush(g, x, y, 1);
        }
    }

    private drawBattlefieldMap(): void {
        const g = this.add.graphics().setDepth(0);

        // jack's painted paper board (16:9, cream column = safe zone, road band = gate row); code-drawn floor is the fallback
        if (this.textures.exists('map-desk')) {
            this.add.image(0, 0, 'map-desk').setOrigin(0).setDisplaySize(GAME_WIDTH, GAME_HEIGHT).setDepth(0);
        } else {
            // Central safe zone (X: 460..820) warm paper tint
            g.fillStyle(PALETTE.safeZoneBg, 1);
            g.fillRect(MAP.safeZoneMinX, 0, MAP.safeZoneMaxX - MAP.safeZoneMinX, GAME_HEIGHT);

            // v2 paper floor: soft 64px checker tiles in the wilds (the safe zone keeps its flat tint)
            g.fillStyle(0xeee9de, 1);
            for (let x = 0; x < GAME_WIDTH; x += 64) {
                for (let y = 0; y < GAME_HEIGHT; y += 64) {
                    if ((x / 64 + y / 64) % 2 !== 0) continue;
                    const x0 = Math.max(x, 0);
                    const x1 = Math.min(x + 64, GAME_WIDTH);
                    // clip tiles out of the safe zone band
                    if (x1 <= MAP.safeZoneMinX || x0 >= MAP.safeZoneMaxX) {
                        g.fillRect(x0, y, x1 - x0, 64);
                    } else if (x0 < MAP.safeZoneMinX) {
                        g.fillRect(x0, y, MAP.safeZoneMinX - x0, 64);
                    } else if (x1 > MAP.safeZoneMaxX) {
                        g.fillRect(MAP.safeZoneMaxX, y, x1 - MAP.safeZoneMaxX, 64);
                    }
                }
            }

            // Full-width horizontal road connecting both wilds & gates through Citadel
            g.fillStyle(PALETTE.roadTint, 1);
            g.fillRect(0, MAP.gateCenterY - 34, GAME_WIDTH, 68);

            // Vertical road stub connecting Citadel (640, 366) down to Forge (640, 545)
            g.fillRoundedRect(MAP.citadelPos.x - 14, MAP.citadelPos.y + 30, 28, MAP.forgePos.y - MAP.citadelPos.y - 26, 8);

            this.drawGroundDecor();

            // Left enemy spawn band (X: 0..80)
            g.fillStyle(PALETTE.enemyCoral, 0.06);
            g.fillRect(0, MAP.playTopY, 80, GAME_HEIGHT - MAP.playTopY);
            g.lineStyle(1.5, PALETTE.enemyCoral, 0.25);
            g.lineBetween(80, MAP.playTopY, 80, GAME_HEIGHT);

            // Right enemy spawn band (X: 1200..1280)
            g.fillStyle(PALETTE.enemyCoral, 0.06);
            g.fillRect(1200, MAP.playTopY, 80, GAME_HEIGHT - MAP.playTopY);
            g.lineStyle(1.5, PALETTE.enemyCoral, 0.25);
            g.lineBetween(1200, MAP.playTopY, 1200, GAME_HEIGHT);
        }

        // Clean zone labels
        this.zoneLabels.westWilds = this.add
            .text(250, GAME_HEIGHT - 24, t('world.westWilds'), {
                fontFamily: 'system-ui, -apple-system, sans-serif',
                fontSize: '10px',
                fontStyle: 'bold',
                color: '#8395A7',
                letterSpacing: 1.5,
            })
            .setOrigin(0.5, 0)
            .setDepth(2);

        this.zoneLabels.safe = this.add
            .text(MAP.citadelPos.x, GAME_HEIGHT - 24, t('world.safeBastion'), {
                fontFamily: 'system-ui, -apple-system, sans-serif',
                fontSize: '10px',
                fontStyle: 'bold',
                color: '#8395A7',
                letterSpacing: 1.5,
            })
            .setOrigin(0.5, 0)
            .setDepth(2);

        this.zoneLabels.eastWilds = this.add
            .text(1030, GAME_HEIGHT - 24, t('world.eastWilds'), {
                fontFamily: 'system-ui, -apple-system, sans-serif',
                fontSize: '10px',
                fontStyle: 'bold',
                color: '#8395A7',
                letterSpacing: 1.5,
            })
            .setOrigin(0.5, 0)
            .setDepth(2);

        this.zoneLabels.spawnLeft = this.add
            .text(40, GAME_HEIGHT - 24, t('world.spawn'), {
                fontFamily: 'system-ui, -apple-system, sans-serif',
                fontSize: '10px',
                fontStyle: 'bold',
                color: PALETTE.enemyCoralHex,
                letterSpacing: 1.4,
            })
            .setOrigin(0.5, 0)
            .setDepth(2);

        this.zoneLabels.spawnRight = this.add
            .text(1240, GAME_HEIGHT - 24, t('world.spawn'), {
                fontFamily: 'system-ui, -apple-system, sans-serif',
                fontSize: '10px',
                fontStyle: 'bold',
                color: PALETTE.enemyCoralHex,
                letterSpacing: 1.4,
            })
            .setOrigin(0.5, 0)
            .setDepth(2);

        // Passable gate signs on both left and right gates
        this.zoneLabels.gateLeft = this.add
            .text(FRONTS.left.wallLineX, MAP.gateCenterY, t('world.gate'), {
                fontFamily: 'system-ui, -apple-system, sans-serif',
                fontSize: '9px',
                fontStyle: 'bold',
                color: PALETTE.slateDarkHex,
                letterSpacing: 1,
            })
            .setOrigin(0.5)
            .setDepth(16);

        this.zoneLabels.gateRight = this.add
            .text(FRONTS.right.wallLineX, MAP.gateCenterY, t('world.gate'), {
                fontFamily: 'system-ui, -apple-system, sans-serif',
                fontSize: '9px',
                fontStyle: 'bold',
                color: PALETTE.slateDarkHex,
                letterSpacing: 1,
            })
            .setOrigin(0.5)
            .setDepth(16);

        // Clean look: map text (zones, spawn bands, gate signs) stays off; kept so it can be switched back on
        for (const label of Object.values(this.zoneLabels)) label?.setVisible(SHOW_WORLD_LABELS);
    }

    private createEdgeWarnings(): void {
        const makeIndicator = (side: Side): EdgeWarningIndicator => {
            const x = side === 'left' ? 30 : GAME_WIDTH - 30;
            const y = MAP.gateCenterY;
            const container = this.add.container(x, y).setDepth(45).setVisible(false);

            const arrow = this.add.image(0, 0, side === 'left' ? 'wave-arrow-left' : 'wave-arrow-right');
            const badgeOffsetX = side === 'left' ? 30 : -30;

            const badgeShadow = this.add.circle(
                badgeOffsetX + PALETTE.shadowOffsetX,
                PALETTE.shadowOffsetY,
                14,
                PALETTE.shadowColor,
                PALETTE.shadowAlpha
            );
            const badgeBg = this.add
                .circle(badgeOffsetX, 0, 14, PALETTE.paperWhite, 1)
                .setStrokeStyle(2, PALETTE.enemyCoral, 0.95);
            const countText = this.add
                .text(badgeOffsetX, 0, '0', {
                    fontFamily: 'system-ui, -apple-system, sans-serif',
                    fontSize: '12px',
                    fontStyle: 'bold',
                    color: PALETTE.enemyCoralHex,
                })
                .setOrigin(0.5);

            const bossBadge = this.add
                .text(badgeOffsetX * 0.5, -26, t('hud.bossBadge'), {
                    fontFamily: 'system-ui, -apple-system, sans-serif',
                    fontSize: '10px',
                    fontStyle: 'bold',
                    color: '#FDFCF9',
                    backgroundColor: '#C0563E',
                    padding: { x: 5, y: 2 },
                })
                .setOrigin(0.5)
                .setVisible(false);

            container.add([arrow, badgeShadow, badgeBg, countText, bossBadge]);

            // Calm breathing scale (0.92 <-> 1.0), no flashing or glow
            const tween = this.tweens.add({
                targets: container,
                scaleX: { from: 0.92, to: 1.0 },
                scaleY: { from: 0.92, to: 1.0 },
                duration: 950,
                ease: 'Sine.easeInOut',
                yoyo: true,
                repeat: -1,
            });

            return { container, countText, bossBadge, tween };
        };

        this.edgeWarnings.left = makeIndicator('left');
        this.edgeWarnings.right = makeIndicator('right');
    }

    private updateEdgeWarnings(snapshot: WaveHudSnapshot): void {
        const leftInd = this.edgeWarnings.left;
        const rightInd = this.edgeWarnings.right;

        if (leftInd) {
            const showLeft = snapshot.warningVisible && snapshot.warningLeftCount > 0;
            leftInd.container.setVisible(showLeft);
            if (showLeft) {
                leftInd.countText.setText(String(snapshot.warningLeftCount));
                leftInd.bossBadge.setVisible(snapshot.warningBossSide === 'left');
            }
        }
        if (rightInd) {
            const showRight = snapshot.warningVisible && snapshot.warningRightCount > 0;
            rightInd.container.setVisible(showRight);
            if (showRight) {
                rightInd.countText.setText(String(snapshot.warningRightCount));
                rightInd.bossBadge.setVisible(snapshot.warningBossSide === 'right');
            }
        }
    }

    private handleEnemySpawned(enemy: Enemy): void {
        this.combat.addEnemy(enemy);
        if (enemy.isBoss) {
            this.bossController.attachBoss(enemy, this.waves.currentWave, this.heat);
        }
        let toastShown = false;
        if (DISCOVERY_ENEMY_TIPS[enemy.type]) {
            const isFirstTime = MetaSaveManager.getInstance().markEnemySeen(enemy.type);
            if (isFirstTime) {
                this.overlay.showEnemyDiscoveryToast(enemy.type);
                toastShown = true;
            }
        }
        // First sighting of an elite trait; if a new-enemy tip is already up, wait for the next carrier
        if (!toastShown && enemy.affixes.length > 0) {
            const meta = MetaSaveManager.getInstance();
            const fresh = enemy.affixes.filter((a) => meta.markAffixSeen(a));
            if (fresh.length > 0) this.overlay.showAffixDiscoveryToast(fresh);
        }
    }

    private destroyEdgeWarnings(): void {
        for (const side of ['left', 'right'] as Side[]) {
            const ind = this.edgeWarnings[side];
            if (ind) {
                ind.tween.stop();
                ind.tween.remove();
                ind.container.destroy();
            }
        }
        this.edgeWarnings = {};
    }

    private refreshWorldLocale(): void {
        this.citadel.refreshLocale();
        this.forge.refreshLocale();
        this.zoneLabels.westWilds?.setText(t('world.westWilds'));
        this.zoneLabels.safe?.setText(t('world.safeBastion'));
        this.zoneLabels.eastWilds?.setText(t('world.eastWilds'));
        this.zoneLabels.spawnLeft?.setText(t('world.spawn'));
        this.zoneLabels.spawnRight?.setText(t('world.spawn'));
        this.zoneLabels.gateLeft?.setText(t('world.gate'));
        this.zoneLabels.gateRight?.setText(t('world.gate'));
        this.edgeWarnings.left?.bossBadge.setText(t('hud.bossBadge'));
        this.edgeWarnings.right?.bossBadge.setText(t('hud.bossBadge'));
    }

    private setupInputs(): void {
        const kb = this.input.keyboard!;
        this.cursors = kb.createCursorKeys();
        this.wasd = {
            W: kb.addKey(Phaser.Input.Keyboard.KeyCodes.W),
            A: kb.addKey(Phaser.Input.Keyboard.KeyCodes.A),
            S: kb.addKey(Phaser.Input.Keyboard.KeyCodes.S),
            D: kb.addKey(Phaser.Input.Keyboard.KeyCodes.D),
        };

        // Every action hotkey ignores OS key auto-repeat: holding a key must never fire an action twice
        // (e.g. build a Mortar with 3, then keep holding and accidentally trigger the next action).
        const onKey = (keyName: string, handler: () => void) => {
            kb.on(`keydown-${keyName}`, (event: KeyboardEvent) => {
                if (event.repeat) return;
                handler();
            });
        };

        // Pause strictly bound to P (NEVER Escape)
        onKey('P', () => {
            if (!this.isGameOver && !this.isLevelUpPaused) {
                this.toggleManualPause();
            }
        });

        // Battle speed toggle (1x / 2x) bound to F
        onKey('F', () => {
            if (!this.isPausedOrOver()) {
                this.overlay.updateSpeedButton(this.toggleGameSpeed());
            }
        });

        // Hero skill bound to Q (and the HUD skill button)
        onKey('Q', () => this.castSkill());

        // Build / Deck overview bound to B
        onKey('B', () => {
            if (!this.isGameOver && !this.isLevelUpPaused && !this.isManualPaused) {
                this.toggleBuildModal();
            }
        });

        // Proximity interaction hotkeys: E / Space / 1-4 (also 1-3 pick Level-Up card when paused for level-up)
        onKey('E', () => {
            if (!this.isPausedOrOver()) {
                if (this.interaction.triggerHotkey('primary')) this.syncHud();
            }
        });
        onKey('SPACE', () => {
            if (!this.isPausedOrOver()) {
                if (this.interaction.triggerHotkey('primary')) this.syncHud();
            }
        });

        // R key: reroll during level-up modal, or trigger early Next Wave during intermission
        onKey('R', () => {
            if (this.isLevelUpPaused) {
                this.handleLevelUpReroll();
                return;
            }
            if (this.isPausedOrOver()) return;
            if (!this.waves.isWaveActive) {
                this.handleEarlyNextWave();
            }
        });

        const handleNumberKey = (num: '1' | '2' | '3' | '4') => {
            if (this.isLevelUpPaused) {
                const idx = Number(num) - 1;
                if (this.currentLevelUpChoices[idx]) {
                    this.applyLevelUpChoice(this.currentLevelUpChoices[idx]);
                }
                return;
            }
            if (!this.isPausedOrOver()) {
                if (this.interaction.triggerHotkey(num)) this.syncHud();
            }
        };

        onKey('ONE', () => handleNumberKey('1'));
        onKey('TWO', () => handleNumberKey('2'));
        onKey('THREE', () => handleNumberKey('3'));
        onKey('FOUR', () => handleNumberKey('4'));

        // Phones/tablets: drag anywhere = floating joystick (the hero never hides under the finger), auto-aim only
        if (isTouchUi()) {
            this.setupTouchStick();
            return;
        }

        // Pointer drag-move & manual aim
        this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
            if (this.isPausedOrOver() || !pointer.leftButtonDown()) return;
            this.hero.onPointerDown(pointer.worldX, pointer.worldY);
        });
        this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
            if (this.isPausedOrOver()) return;
            this.hero.onPointerMove(pointer.worldX, pointer.worldY, pointer.isDown);
        });
        this.input.on('pointerup', () => {
            this.hero.onPointerUp();
        });
    }

    /**
     * Touch joystick: origin where the finger lands, knob follows it; the hero walks in that direction.
     * Tracked in canvas pixels (the camera may scroll under the finger) and drawn in world space each frame.
     */
    private setupTouchStick(): void {
        const cam = this.cameras.main;
        // Canvas pixels per CSS px, so the stick feels the same size on every phone
        const pxPerCss = () => this.scale.gameSize.height / Math.max(1, Math.min(window.innerWidth, window.innerHeight));
        const BASE_CSS = 52;
        const KNOB_CSS = 20;
        const DEAD_CSS = 8;
        const gfx = this.add.graphics().setDepth(5000).setVisible(false);
        let origin: { x: number; y: number } | null = null;
        let knob = { x: 0, y: 0 };
        let activeId = -1;
        const draw = () => {
            if (!origin) return;
            const k = pxPerCss() / cam.zoom; // CSS px -> world units
            const o = cam.getWorldPoint(origin.x, origin.y);
            const n = cam.getWorldPoint(knob.x, knob.y);
            gfx.clear();
            gfx.fillStyle(0x2f3542, 0.12).fillCircle(o.x, o.y, BASE_CSS * k);
            gfx.lineStyle(2 * k, 0xfdfcf9, 0.6).strokeCircle(o.x, o.y, BASE_CSS * k);
            gfx.fillStyle(0xfdfcf9, 0.72).fillCircle(n.x, n.y, KNOB_CSS * k);
            gfx.lineStyle(2 * k, 0x2f3542, 0.25).strokeCircle(n.x, n.y, KNOB_CSS * k);
        };
        const release = () => {
            if (!origin && activeId === -1) return;
            origin = null;
            activeId = -1;
            gfx.setVisible(false).clear();
            this.hero.setTouchStick(0, 0);
        };
        this.touchStickRelease = release;
        this.touchStickDraw = draw;
        this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
            if (this.isPausedOrOver() || origin) return;
            origin = { x: pointer.x, y: pointer.y };
            knob = { x: pointer.x, y: pointer.y };
            activeId = pointer.id;
            gfx.setVisible(true);
            draw();
        });
        this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
            if (!origin || pointer.id !== activeId) return;
            if (this.isPausedOrOver() || !pointer.isDown) {
                release();
                return;
            }
            const base = BASE_CSS * pxPerCss();
            const dx = pointer.x - origin.x;
            const dy = pointer.y - origin.y;
            const len = Math.hypot(dx, dy);
            const k = len > base ? base / len : 1;
            knob = { x: origin.x + dx * k, y: origin.y + dy * k };
            draw();
            if (len < DEAD_CSS * pxPerCss()) this.hero.setTouchStick(0, 0);
            else this.hero.setTouchStick(dx / len, dy / len);
        });
        const onUp = (pointer: Phaser.Input.Pointer) => {
            if (pointer.id === activeId) release();
        };
        this.input.on('pointerup', onUp);
        this.input.on('pointerupoutside', onUp);
    }

    /** Follow camera: keep the spawn-side warning arrows on screen even when that map edge is scrolled away. */
    private clampEdgeWarningsToView(): void {
        if (!isFollowCamera()) return;
        const v = this.cameras.main.worldView;
        if (v.width <= 0) return;
        const y = Phaser.Math.Clamp(MAP.gateCenterY, v.y + 60, v.bottom - 60);
        this.edgeWarnings.left?.container.setPosition(Math.max(30, v.x + 30), y);
        this.edgeWarnings.right?.container.setPosition(Math.min(GAME_WIDTH - 30, v.right - 30), y);
    }

    /** Background music follows the fight: calm between waves, pulse in a wave, drums for a Boss */
    private updateMusic(): void {
        if (this.isGameOver) {
            this.music.setMood('off');
            return;
        }
        if (this.isVictoryPaused) {
            this.music.setMood('calm');
            return;
        }
        this.music.setDucked(this.isManualPaused || this.isRevivePromptOpen);
        if (this.bossController.getHudSnapshot()) this.music.setMood('boss');
        else if (this.waves.isWaveActive) this.music.setMood('battle');
        else this.music.setMood('calm');
    }

    private isPausedOrOver(): boolean {
        return (
            this.isManualPaused ||
            this.isBuildModalOpen ||
            this.isLevelUpPaused ||
            this.isGameOver ||
            this.isVictoryPaused ||
            this.isRevivePromptOpen ||
            isAdPlaying()
        );
    }

    private handleWaveCleared(wave: number): void {
        this.runLog.endWave(this.makeRunSnapshot());
        // Every coin & gem left on the map flies to the hero
        this.combat.vacuumAllPickups();
        this.combat.spawnShards(this.citadel.x, this.citadel.y - 16, PALETTE.heroSage, 8);
        this.combat.spawnShards(this.citadel.x, this.citadel.y - 16, PALETTE.goldMustard, 6);
        this.combat.showBannerCallout(this.citadel.x, this.citadel.y - 68, t('fx.waveClear', { wave }), '#008F72');

        // Guaranteed wave-1 bounty so players can build/upgrade early before wave 2
        if (wave === 1 && BALANCE.wave1ClearBonus > 0) {
            this.runState.addGold(BALANCE.wave1ClearBonus, false);
            this.soundSynth.play('coin');
        }

        // Alert before Wave 4 when attacks switch to the left front for the first time
        if (wave === 3 && !this.leftAlertShown && this.waves.getSnapshot(0).nextDirection === 'left') {
            this.leftAlertShown = true;
            this.overlay.showWarningToast(t('alert.westBadge'), t('alert.westBody'));
            this.soundSynth.play('wave', -0.6);
        }

        // Every Boss wave closes a chapter
        if (wave > 0 && wave % BALANCE.chapterWaves === 0) {
            const chapter = wave / BALANCE.chapterWaves;
            const gold = BALANCE.chapterGoldBase + BALANCE.chapterGoldPerChapter * chapter;
            this.runState.addGold(gold, false);
            this.soundSynth.play('coin');
            this.overlay.showChapterToast(chapter, gold);
        }

        if (wave === BALANCE.victoryWave && !this.victoryReached) {
            this.victoryReached = true;
            this.pendingVictory = true;
        }
        this.syncHud();
    }

    private triggerVictory(): void {
        this.runLog.recordVictory();
        this.isVictoryPaused = true;
        this.tweens.pauseAll();
        this.hero.onPointerUp();
        this.soundSynth.play('levelup');

        const meta = MetaSaveManager.getInstance();
        const bankMult = heatModifiers(this.heat).bankMult;
        const victoryBonus = Math.round(BALANCE.victoryBankBonus * bankMult);
        const heatUnlocked = meta.recordVictory(victoryBonus, this.heat);
        const result = meta.recordRunResult(BALANCE.victoryWave, this.runState.totalGoldEarned, 0, bankMult);
        meta.recordHeroWave(this.runState.heroId, BALANCE.victoryWave);
        this.alreadyBanked = result.bankedAdded;
        happytime();

        const totalVictoryBanked = result.bankedAdded + victoryBonus;
        this.overlay.updateContextPanel(null);
        this.overlay.showGameOverModal(
            {
                waveReached: BALANCE.victoryWave,
                kills: this.runState.kills,
                goldEarned: this.runState.totalGoldEarned,
                bankedAdded: totalVictoryBanked,
                isNewBest: result.isNewBest,
                victoryBonus,
                heat: this.heat,
                heatUnlocked,
                damageBySource: cloneDamageTotals(this.runState.damageBySource),
            },
            () => showMidgameAd(() => this.scene.restart()),
            () => showMidgameAd(() => this.scene.start('MainMenu')),
            () => {
                // Endless mode: keep playing this run; a later game over banks only what's new
                this.isVictoryPaused = false;
                this.overlay.hideModal();
                this.tweens.resumeAll();
                this.syncHud();
                if (this.pendingChoices.length > 0) this.openLevelUpModal();
            },
            this.makeDoubleGoldHandler(totalVictoryBanked)
        );
    }

    private drawAimIndicator(): void {
        const g = this.aimOverlayGfx;
        g.clear();
        if (this.hero.isDead || !this.hero.manualAimActive) return;

        g.lineStyle(1.5, PALETTE.heroSage, 0.32);
        g.lineBetween(this.hero.x, this.hero.y, this.hero.manualAimPoint.x, this.hero.manualAimPoint.y);
        g.lineStyle(2, PALETTE.heroSage, 0.72);
        g.strokeCircle(this.hero.manualAimPoint.x, this.hero.manualAimPoint.y, 9);
        g.fillStyle(PALETTE.heroSage, 0.85);
        g.fillCircle(this.hero.manualAimPoint.x, this.hero.manualAimPoint.y, 2.5);
    }

    private handleEarlyNextWave(): void {
        if (this.isPausedOrOver()) return;
        const bonus = this.waves.triggerNextWaveEarly();
        if (bonus > 0) {
            this.runState.addGold(bonus, false);
            this.soundSynth.play('coin');
        }
        this.runState.wave = this.waves.currentWave;
        this.syncHud();
    }

    private toggleGameSpeed(): 1 | 2 {
        if (this.isGameOver) return this.gameSpeed;
        this.gameSpeed = this.gameSpeed === 1 ? 2 : 1;
        this.anims.globalTimeScale = this.gameSpeed;
        this.tweens.timeScale = this.gameSpeed;
        return this.gameSpeed;
    }

    private toggleBuildModal(): void {
        if (this.isGameOver || this.isLevelUpPaused || this.isManualPaused || this.isVictoryPaused || this.isRevivePromptOpen)
            return;
        this.isBuildModalOpen = !this.isBuildModalOpen;
        if (this.isBuildModalOpen) {
            this.updateLoneHeroState();
            this.tweens.pauseAll();
            this.hero.onPointerUp();
            this.touchStickRelease?.();
            this.overlay.showBuildModal(this.runState, this.hero.hp, () => this.toggleBuildModal());
        } else {
            this.tweens.resumeAll();
            this.overlay.hideModal();
        }
    }

    private toggleManualPause(): void {
        if (this.isGameOver || this.isLevelUpPaused || this.isVictoryPaused || this.isRevivePromptOpen) return;
        if (this.isBuildModalOpen) {
            this.isBuildModalOpen = false;
        }
        this.isManualPaused = !this.isManualPaused;
        if (this.isManualPaused) {
            this.tweens.pauseAll();
            this.hero.onPointerUp();
            this.overlay.showPauseModal(
                () => this.toggleManualPause(),
                () => this.endRunFromPause(),
                () => this.returnToMainMenuFromPause(),
                () => this.restartFromPause(),
                () => I18nManager.getInstance().toggleLocale(),
                () => this.getQuitPreview(),
                { isMuted: () => this.soundSynth.isMuted(), onToggleMute: () => this.soundSynth.toggleMute() }
            );
        } else {
            this.tweens.resumeAll();
            this.overlay.hideModal();
        }
    }

    /** A run where nothing has happened yet pays nothing, so instant restarts can't farm the minimum payout. */
    private hasRunProgress(): boolean {
        return this.runState.totalGoldEarned > 0 || this.runState.kills > 0;
    }

    /** What ending the run right now would settle (shown in the pause menu's confirm step). */
    private getQuitPreview(): QuitPreview {
        const waveReached = Math.max(1, this.waves.currentWave);
        const bankedAdded = this.hasRunProgress()
            ? Math.max(
                  0,
                  MetaSaveManager.runBankReward(waveReached, this.runState.totalGoldEarned, heatModifiers(this.heat).bankMult) -
                      this.alreadyBanked
              )
            : 0;
        return { waveReached, bankedAdded, bestWave: MetaSaveManager.getInstance().getData().bestWave };
    }

    /** Settles banked gold, best wave, hero best wave, and run log when ending a run from the pause menu. */
    private settleRunFromPause(): { waveReached: number; bankedAdded: number; isNewBest: boolean } {
        this.runLog.finish(this.victoryReached ? 'victory' : 'quit', this.makeRunSnapshot());
        const waveReached = Math.max(1, this.waves.currentWave);
        const meta = MetaSaveManager.getInstance();
        let result = { isNewBest: false, bankedAdded: 0 };
        if (this.hasRunProgress()) {
            meta.recordHeroWave(this.runState.heroId, waveReached);
            result = meta.recordRunResult(
                waveReached,
                this.runState.totalGoldEarned,
                this.alreadyBanked,
                heatModifiers(this.heat).bankMult
            );
        }
        return { waveReached, bankedAdded: result.bankedAdded, isNewBest: result.isNewBest };
    }

    /**
     * "End run" from the pause menu (after its confirm step): settles the run like a game over (banked gold,
     * best wave, hero best wave), then shows the settlement screen so the player sees what was kept.
     * Leaving endless mode after a victory only banks what is new since the victory payout.
     */
    private endRunFromPause(): void {
        if (this.isGameOver) return;
        this.isGameOver = true;
        this.isManualPaused = false;
        this.isBuildModalOpen = false;
        const { waveReached, bankedAdded, isNewBest } = this.settleRunFromPause();

        this.overlay.updateContextPanel(null);
        this.overlay.showGameOverModal(
            {
                waveReached,
                kills: this.runState.kills,
                goldEarned: this.runState.totalGoldEarned,
                bankedAdded,
                isNewBest,
                heat: this.heat,
                quit: true,
                damageBySource: cloneDamageTotals(this.runState.damageBySource),
            },
            () => showMidgameAd(() => this.scene.restart()),
            () => showMidgameAd(() => this.scene.start('MainMenu')),
            undefined,
            this.makeDoubleGoldHandler(bankedAdded)
        );
    }

    /** "Main menu" from the pause menu (after confirm): settles this run immediately and returns to hero select. */
    private returnToMainMenuFromPause(): void {
        if (this.isGameOver) return;
        this.isGameOver = true;
        this.isManualPaused = false;
        this.isBuildModalOpen = false;
        this.settleRunFromPause();
        showMidgameAd(() => this.scene.start('MainMenu'));
    }

    /** "Restart" from the pause menu (after confirm): keeps the selected hero and resets everything else to wave 1. */
    private restartFromPause(): void {
        if (this.isGameOver) return;
        this.isBuildModalOpen = false;
        // Stay paused (frozen) while a possible ad plays; the restart resets the flags
        showMidgameAd(() => this.scene.restart());
    }

    private queueLevelUp(source: ChoiceSource): void {
        if (source === 'level') this.lastAnnouncedLevel += 1;
        this.pendingChoices.push({ source, level: this.lastAnnouncedLevel });
        if (!this.isLevelUpPaused && !this.isGameOver && !this.isVictoryPaused && !this.isRevivePromptOpen) {
            this.openLevelUpModal();
        }
    }

    private getBuiltTurretTypes(): Set<TurretType> {
        const built = new Set<TurretType>();
        for (const tSlot of this.turrets) {
            if (tSlot.turretType) built.add(tSlot.turretType);
        }
        return built;
    }

    private updateLoneHeroState(): void {
        if (!this.runState.hasLoneHero) return;
        let intactWalls = 0;
        for (const w of this.walls) {
            if (w.isIntact) intactWalls += 1;
        }
        let builtTurrets = 0;
        for (const tSlot of this.turrets) {
            if (tSlot.turretType) builtTurrets += 1;
        }
        this.runState.updateLoneHeroRatio(intactWalls, this.walls.length, builtTurrets, this.turrets.length);
    }

    private openLevelUpModal(): void {
        this.isLevelUpPaused = true;
        this.levelUpInputUnlockAt = performance.now() + LEVEL_UP_INPUT_LOCK_MS;
        this.tweens.pauseAll();
        this.hero.onPointerUp();

        this.currentLevelUpChoices = this.runState.drawLevelUpChoices(3, new Set(), this.getBuiltTurretTypes());
        this.renderLevelUpModal();
    }

    private renderLevelUpModal(): void {
        const builtTypes = this.getBuiltTurretTypes();
        const shownIds = new Set(this.currentLevelUpChoices.map((c) => c.id));
        const hasReplacementInPool = this.runState.drawLevelUpChoices(1, shownIds, builtTypes).length > 0;
        const canBanish =
            this.runState.canBanish() && (hasReplacementInPool || this.currentLevelUpChoices.length > 1);
        const canReroll = this.runState.canReroll() && (hasReplacementInPool || this.currentLevelUpChoices.length > 0);

        this.syncHud();
        this.overlay.showLevelUpModal(
            {
                badge: this.getChoiceBadge(),
                cards: this.currentLevelUpChoices,
                runState: this.runState,
                canReroll,
                rerollCost: this.runState.getRerollCost(),
                freeRerollsLeft: this.runState.freeRerollsLeft,
                banishesLeft: this.runState.banishesLeft,
                banishCost: this.runState.getBanishCost(),
                canBanish,
                inputLockMs: Math.max(0, this.levelUpInputUnlockAt - performance.now()),
                tutorialHint: this.coach.isActive ? t('coach.cards') : undefined,
            },
            {
                onPick: (card) => this.applyLevelUpChoice(card),
                onReroll: () => this.handleLevelUpReroll(),
                onBanish: (idx) => this.handleLevelUpBanish(idx),
            }
        );
    }

    /** Badge for the pick currently shown (the head of the queue). Multi-level gains show each level in order. */
    private getChoiceBadge(): string {
        const head = this.pendingChoices[0];
        if (head?.source === 'blessing') return t('levelup.blessingBadge');
        if (head?.source === 'boss') return t('levelup.bossBadge');
        return t('levelup.badge', { level: head?.level ?? this.runState.level });
    }

    private isLevelUpInputLocked(): boolean {
        return performance.now() < this.levelUpInputUnlockAt;
    }

    private handleLevelUpReroll(): void {
        if (!this.isLevelUpPaused || this.isLevelUpInputLocked()) return;
        if (!this.runState.consumeReroll()) return;

        const builtTypes = this.getBuiltTurretTypes();
        const prevIds = new Set(this.currentLevelUpChoices.map((c) => c.id));
        let fresh = this.runState.drawLevelUpChoices(3, prevIds, builtTypes);
        if (fresh.length < 3) {
            const usedIds = new Set(fresh.map((c) => c.id));
            const topUp = this.runState.drawLevelUpChoices(3 - fresh.length, usedIds, builtTypes);
            fresh = [...fresh, ...topUp];
        }
        if (fresh.length > 0) {
            this.currentLevelUpChoices = fresh;
        }
        this.soundSynth.play('repair');
        this.renderLevelUpModal();
    }

    private handleLevelUpBanish(idx: number): void {
        if (!this.isLevelUpPaused || this.isLevelUpInputLocked()) return;
        const target = this.currentLevelUpChoices[idx];
        if (!target) return;

        const builtTypes = this.getBuiltTurretTypes();
        const shownIds = new Set(this.currentLevelUpChoices.map((c) => c.id));
        const replacement = this.runState.drawLevelUpChoices(1, shownIds, builtTypes);
        if (replacement.length === 0 && this.currentLevelUpChoices.length <= 1) return;

        if (!this.runState.banishCard(target.id)) return;

        if (replacement.length > 0) {
            this.currentLevelUpChoices[idx] = replacement[0];
        } else {
            this.currentLevelUpChoices.splice(idx, 1);
        }
        this.soundSynth.play('block');
        this.renderLevelUpModal();
    }

    private applyLevelUpChoice(card: LevelUpCard): void {
        if (!this.isLevelUpPaused || this.isLevelUpInputLocked()) return;
        this.runLog.recordCard(
            this.waves.currentWave,
            card.id,
            card.rarity,
            this.pendingChoices[0]?.source ?? 'level',
            this.currentLevelUpChoices.map((c) => c.id)
        );
        if (card.weaponForm) this.runState.weaponForm = card.weaponForm;
        switch (card.id) {
            case 'rapid_fire':
                this.runState.heroFireRateMult *= 1.25;
                break;
            case 'piercing_arrows':
                this.runState.heroPierce += 1;
                break;
            case 'masonry_mastery':
                this.runState.structureHpMult *= 1.3;
                this.citadel.scaleMaxHp(1.3, 0.2);
                this.walls.forEach((w) => w.scaleMaxHp(1.3, 0.2));
                this.turrets.forEach((tSlot) => tSlot.scaleMaxHp(1.3, 0.2));
                this.barricades.forEach((b) => b.scaleMaxHp(1.3, 0.2));
                break;
            case 'sharpshooter':
                this.runState.heroDamageCardMult *= 1.22;
                this.runState.heroBonusRange += 40;
                break;
            case 'tower_craft':
                this.runState.turretFireRateMult *= 1.18;
                this.runState.turretDamageCardMult *= 1.15;
                break;
            case 'swift_stride':
                this.runState.heroSpeedMult *= 1.2;
                this.runState.heroMaxHpBonus += 30;
                this.hero.healFull();
                break;
            case 'lucky_charm':
                this.runState.luckStacks += 1;
                break;
            case 'war_chest':
                this.runState.addGold(this.runState.getWarChestGold(), false);
                this.citadel.heal(Math.round(this.citadel.maxHp * 0.15));
                break;
            case 'skyward_volley':
                this.runState.airDamageMult += 0.5;
                break;
            case 'shrapnel_shells':
                this.runState.mortarSplashMult *= 1.12;
                this.runState.mortarDamageMult *= 1.12;
                break;
            case 'armor_piercer':
                this.runState.heroShieldIgnore = Math.min(1, this.runState.heroShieldIgnore + 0.5);
                break;
            case 'royal_arsenal':
                this.runState.turretDamageCardMult *= 1.3;
                this.runState.heroDamageCardMult *= 1.2;
                break;
            case 'brittle_frost':
                this.runState.brittleFrostBonus += 0.2;
                break;
            case 'shatter_frost':
                this.runState.hasShatterFrost = true;
                break;
            case 'scorched_earth':
                this.runState.hasScorchedEarth = true;
                break;
            case 'cluster_shells':
                this.runState.hasClusterShells = true;
                break;
            case 'twin_bowstring':
                this.runState.hasTwinBowstring = true;
                break;
            case 'ricochet_arrows':
                this.runState.archerRicochetCount += 1;
                break;
            case 'lone_hero':
                this.runState.hasLoneHero = true;
                this.updateLoneHeroState();
                break;
            case 'golden_bastion':
                this.runState.hasGoldenBastion = true;
                break;
            // ---- Vanguard ----
            case 'blood_thirst':
                this.runState.heroLifestealBonus += 0.04;
                break;
            case 'iron_hide':
                this.runState.heroMaxHpBonus += 40;
                this.hero.healFull();
                break;
            case 'heavy_swing':
                this.runState.heroDamageCardMult *= 1.25;
                this.runState.meleeReachBonus += 8;
                break;
            case 'whirlwind':
                this.runState.meleeArcBonusDeg += 70;
                break;
            case 'thorn_mail':
                this.runState.heroDamageReductionBonus += 0.06;
                this.runState.heroThornsMult += 0.5;
                break;
            case 'cleave_wave':
                this.runState.hasCleaveWave = true;
                break;
            case 'battle_trance':
                this.runState.hasBattleTrance = true;
                break;
            case 'undying_oath':
                this.runState.hasUndyingOath = true;
                // usable at once if picked mid-wave
                this.hero.cheatDeathReady = true;
                break;
            case 'blood_rage':
                this.runState.hasBloodRage = true;
                break;
            case 'juggernaut':
                this.runState.juggernautStacks += 1;
                break;
            // ---- Skills ----
            case 'tactical_focus':
                this.runState.skillCooldownMult *= 0.85;
                break;
            case 'storm_of_arrows':
                this.runState.arrowRainStacks += 1;
                break;
            // ---- Engineer ----
            case 'field_repairs':
                this.runState.repairCostCardMult *= 0.85;
                break;
            case 'spare_parts':
                this.runState.sentryDurationBonus += 4;
                break;
            case 'calibrated_tools':
                this.runState.heroDamageCardMult *= 1.2;
                this.runState.heroBonusRange += 25;
                break;
            case 'bulk_order':
                this.runState.buildCostCardMult *= 0.9;
                break;
            case 'overclocked_sentry':
                this.runState.sentryPowerMult *= 1.25;
                this.runState.sentryRateMult *= 1.2;
                break;
            case 'twin_sentries':
                this.runState.sentryCount = 2;
                break;
            case 'self_repair':
                this.runState.hasSelfRepair = true;
                break;
        }

        const unlockedEvos = this.runState.recordCardPick(card.id);
        if (unlockedEvos.length > 0) {
            this.soundSynth.play('levelup');
            this.overlay.showEvolutionToast(unlockedEvos[0]);
        } else {
            this.soundSynth.play('build');
        }
        this.pendingChoices.shift();

        if (this.pendingChoices.length > 0) {
            this.openLevelUpModal();
            return;
        }

        this.isLevelUpPaused = false;
        this.currentLevelUpChoices = [];
        this.overlay.hideModal();
        this.tweens.resumeAll();
        this.syncHud();
    }

    private handleCitadelDestroyed(): void {
        if (this.isGameOver || this.isRevivePromptOpen) return;
        if (!this.reviveUsed && isRewardedAdAvailable()) {
            this.openRevivePrompt();
            return;
        }
        this.triggerGameOver();
    }

    private openRevivePrompt(): void {
        this.isRevivePromptOpen = true;
        this.isManualPaused = false;
        this.isBuildModalOpen = false;
        this.isLevelUpPaused = false;
        this.tweens.pauseAll();
        this.hero.onPointerUp();
        this.touchStickRelease?.();
        this.overlay.updateContextPanel(null);
        this.overlay.showReviveModal(
            ({ onUnavailable }) => {
                showRewardedAd({
                    onReward: () => this.applyRevive(),
                    onError: onUnavailable,
                });
            },
            () => {
                this.isRevivePromptOpen = false;
                this.triggerGameOver();
            }
        );
    }

    private applyRevive(): void {
        if (this.isGameOver) return;
        this.reviveUsed = true;
        this.isRevivePromptOpen = false;
        this.overlay.hideModal();
        this.tweens.resumeAll();
        this.citadel.restoreForRevive(0.6);
        for (const w of this.walls) w.restorePartial(0.4);
        this.wallWasIntact = this.walls.map((w) => w.isIntact);
        this.hero.reviveNow();
        this.combat.repelAllForRevive(this.citadel.x, this.citadel.y);
        this.bossController.resetTelegraphs();
        this.lastCitadelHp = this.citadel.hp;
        this.soundSynth.play('levelup');
        shakeCamera(this, 160, 0.004);
        this.syncHud();
        if (this.pendingChoices.length > 0 && !this.isLevelUpPaused) {
            this.openLevelUpModal();
        }
    }

    private makeDoubleGoldHandler(
        baseBonus: number
    ): ((onDone: (extraGold: number) => void, onUnavailable: () => void) => void) | undefined {
        if (baseBonus <= 0 || !isRewardedAdAvailable()) return undefined;
        let claimed = false;
        return (onDone, onUnavailable) => {
            if (claimed) return;
            showRewardedAd({
                onReward: () => {
                    if (claimed) return;
                    claimed = true;
                    MetaSaveManager.getInstance().addBankedGold(baseBonus);
                    this.soundSynth.play('coin');
                    onDone(baseBonus);
                },
                onError: onUnavailable,
            });
        };
    }

    private triggerGameOver(): void {
        if (this.isGameOver) return;
        this.isRevivePromptOpen = false;
        this.isGameOver = true;
        this.runLog.finish('defeat', this.makeRunSnapshot());
        this.isManualPaused = false;
        this.isBuildModalOpen = false;
        this.isLevelUpPaused = false;
        this.tweens.pauseAll();
        this.hero.onPointerUp();
        this.soundSynth.play('gameover');

        const waveReached = Math.max(1, this.waves.currentWave);
        MetaSaveManager.getInstance().recordHeroWave(this.runState.heroId, waveReached);
        const result = MetaSaveManager.getInstance().recordRunResult(
            waveReached,
            this.runState.totalGoldEarned,
            this.alreadyBanked,
            heatModifiers(this.heat).bankMult
        );
        if (result.isNewBest && waveReached >= HAPPYTIME_MIN_WAVE) happytime();

        this.overlay.updateContextPanel(null);
        this.overlay.showGameOverModal(
            {
                waveReached,
                kills: this.runState.kills,
                goldEarned: this.runState.totalGoldEarned,
                bankedAdded: result.bankedAdded,
                isNewBest: result.isNewBest,
                heat: this.heat,
                damageBySource: cloneDamageTotals(this.runState.damageBySource),
            },
            () => showMidgameAd(() => this.scene.restart()),
            () => showMidgameAd(() => this.scene.start('MainMenu')),
            undefined,
            this.makeDoubleGoldHandler(result.bankedAdded)
        );
    }

    /** Balance-log snapshot of the run right now. */
    private makeRunSnapshot(): RunSnapshot {
        let wallHp = 0;
        let wallMax = 0;
        let intact = 0;
        for (const w of this.walls) {
            wallHp += Math.max(0, w.hp);
            wallMax += w.maxHp;
            if (w.isIntact) intact += 1;
        }
        const turrets: string[] = [];
        for (const tSlot of this.turrets) {
            if (!tSlot.turretType) continue;
            turrets.push(`${tSlot.turretType}${tSlot.level}${tSlot.branch ?? ''}${tSlot.overclockLevel > 0 ? `+${tSlot.overclockLevel}` : ''}`);
        }
        return {
            wave: this.waves.currentWave,
            gold: this.runState.gold,
            goldEarned: this.runState.totalGoldEarned,
            kills: this.runState.kills,
            level: this.runState.level,
            citadelHp: Math.round(this.citadel.hp),
            citadelMaxHp: this.citadel.maxHp,
            wallsIntact: intact,
            wallsTotal: this.walls.length,
            wallHpRatio: wallMax > 0 ? wallHp / wallMax : 0,
            turrets,
            cardsTotal: this.runState.getTotalPickedCards(),
            damageBySource: cloneDamageTotals(this.runState.damageBySource),
        };
    }

    private castSkill(): void {
        if (this.isPausedOrOver()) return;
        if (this.skills.tryCast(this.hero, this.runState)) {
            this.coachSkillUsed = true;
            this.syncHud();
        }
    }

    /** Stops the tutorial for good (skipped or finished) and saves that */
    private endTutorial(): void {
        this.coach.dismiss();
        MetaSaveManager.getInstance().setTutorialDone(true);
        this.waves.holdCountdown = false;
        this.coachArrowGfx?.clear();
        this.overlay.updateCoachTip(null, () => {});
    }

    /** Feeds the tutorial, shows its current tip and points at the thing it talks about */
    private updateCoach(dt = 0): void {
        if (!this.coach.isActive) return;
        this.coachMovedDist += Math.hypot(this.hero.x - this.coachLastPos.x, this.hero.y - this.coachLastPos.y);
        this.coachLastPos = { x: this.hero.x, y: this.hero.y };
        if (Math.hypot(this.hero.x - this.forge.x, this.hero.y - this.forge.y) <= this.forge.radius + 46) {
            this.coachForgeVisited = true;
        }
        let wallDamaged = false;
        this.walls.forEach((w, i) => {
            if (w.hp < w.maxHp - 0.5) wallDamaged = true;
            // HP going up between frames = the player repaired or rebuilt it
            if (w.hp > (this.coachWallHp[i] ?? w.hp) + 0.5) this.coachWallRepaired = true;
            this.coachWallHp[i] = w.hp;
        });
        const rs = this.runState;
        const step = this.coach.update({
            movedDist: this.coachMovedDist,
            collected: rs.totalGoldEarned > 0 || rs.xp > 0 || rs.level > 1,
            turretBuilt: this.turrets.some((tSlot) => tSlot.turretType !== null),
            skillUsed: this.coachSkillUsed,
            forgeVisited: this.coachForgeVisited,
            wallDamaged,
            wallRepaired: this.coachWallRepaired,
            waveActive: this.waves.isWaveActive,
            wave: this.waves.currentWave,
        });
        if (this.coach.consumeCompleted()) {
            this.endTutorial();
            this.overlay.showTutorialDoneToast();
            this.soundSynth.play('levelup');
            return;
        }
        // The build lesson holds the countdown, so make sure the first tower is affordable
        if (step === 'build' && !this.coachBuildGift) {
            this.coachBuildGift = true;
            const cheapest = Math.min(...Object.values(TURRET_CONFIGS).map((c) => c.buildCost));
            if (rs.gold < cheapest) {
                rs.addGold(cheapest - rs.gold, false);
                this.soundSynth.play('coin');
                this.syncHud();
            }
        }
        if (step !== this.coachHoldStep) {
            this.coachHoldStep = step;
            this.coachHoldElapsed = 0;
            this.coachHoldTimedOut = false;
        } else if (holdsWaveCountdown(step)) {
            this.coachHoldElapsed += dt;
            // Safety cap: never stall intermission on 'build' forever if the player doesn't build right away
            if (step === 'build' && this.coachHoldElapsed >= 25) {
                this.coachHoldTimedOut = true;
            }
        }
        this.waves.holdCountdown = holdsWaveCountdown(step) && !this.coachHoldTimedOut;
        this.overlay.updateCoachTip(step, () => this.endTutorial(), {
            done: this.coach.doneCount,
            total: COACH_STEPS.length,
        });
        this.drawCoachArrow(step);
    }

    /** Where the current tip wants the player to go (null = nowhere in particular) */
    private coachTarget(step: CoachStep | null): { x: number; y: number } | null {
        if (step === 'forge') return { x: this.forge.x, y: this.forge.y - 30 };
        if (step === 'build') {
            let best: TurretSlot | null = null;
            let bestScore = Infinity;
            for (const slot of this.turrets) {
                if (slot.turretType !== null) continue;
                // Unlocked pads first: a locked one costs extra before it can hold a tower
                const score = Math.hypot(slot.x - this.hero.x, slot.y - this.hero.y) + (slot.unlocked ? 0 : 10000);
                if (score < bestScore) {
                    bestScore = score;
                    best = slot;
                }
            }
            return best ? { x: best.x, y: best.y - 18 } : null;
        }
        if (step === 'repair') {
            let worst: WallSegment | null = null;
            for (const w of this.walls) {
                if (w.hp >= w.maxHp - 0.5) continue;
                if (!worst || w.hp / w.maxHp < worst.hp / worst.maxHp) worst = w;
            }
            if (!worst) return null;
            // Keep the arrow below the HUD and the tip card
            const top = Math.max(worst.top + 30, 200);
            return { x: worst.x, y: Phaser.Math.Clamp(this.hero.y, top, Math.max(top, worst.bottom - 20)) };
        }
        return null;
    }

    /** Bobbing paper arrow above the tutorial's target (hidden once the hero is standing there) */
    private drawCoachArrow(step: CoachStep | null): void {
        const g = this.coachArrowGfx;
        if (!g) return;
        g.clear();
        const target = this.coachTarget(step);
        if (!target || Math.hypot(target.x - this.hero.x, target.y - this.hero.y) < 46) return;
        const bob = Math.sin(this.time.now / 220) * 5;
        const tipY = target.y - 30 + bob;
        const tri = (dx: number, dy: number) => {
            g.fillTriangle(target.x - 13 + dx, tipY - 20 + dy, target.x + 13 + dx, tipY - 20 + dy, target.x + dx, tipY + dy);
            g.fillRect(target.x - 5 + dx, tipY - 36 + dy, 10, 17);
        };
        g.fillStyle(PALETTE.shadowColor, 0.14);
        tri(3, 5);
        g.fillStyle(PALETTE.enemyCoral, 1);
        tri(0, 0);
    }

    /** Self-Repair Rigs (Engineer): intact walls & towers mend 1% max HP per second during waves */
    private updateSelfRepair(dt: number): void {
        if (!this.runState.hasSelfRepair || !this.waves.isWaveActive) return;
        this.selfRepairAccum += dt;
        if (this.selfRepairAccum < 0.5) return;
        const step = this.selfRepairAccum;
        this.selfRepairAccum = 0;
        for (const w of this.walls) w.regen(w.maxHp * 0.01 * step);
        for (const tSlot of this.turrets) tSlot.regen(tSlot.maxHp * 0.01 * step);
    }

    private syncHud(): void {
        this.overlay.updateSkillButton(this.skills.getHud(this.runState));
        const snapshot = this.waves.getSnapshot(this.combat.getAliveEnemyCount());
        this.overlay.updateGameHud(this.runState, this.citadel.hp, this.citadel.maxHp, snapshot);
        this.overlay.updateBossBar(this.bossController.getHudSnapshot());
        this.updateEdgeWarnings(snapshot);
    }
}
