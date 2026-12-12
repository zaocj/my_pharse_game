# AGENTS.md — *Midnight Desk Wars (午夜书桌大作战)* Architecture & Conventions

This document defines the modular architecture, responsibilities, and engineering conventions for **Midnight Desk Wars (午夜书桌大作战)** (Vite + TypeScript + Phaser 4.2.1). Keep responsibilities strictly separated across modules—do not mix rendering, simulation state, audio synthesis, and DOM overlays into a single class.

---

## 1. Phaser 4.2.1 Rules
- **Renderer**: `Phaser.AUTO` (WebGL primary). Never use removed v3 APIs (`Pipeline`, `preFX`/`postFX`, `BitmapMask`, `Geom.Point`, `setTintFill`, `Math.PI2`).
- **Math & Geometry**: Always use `Phaser.Math.Vector2` (never `Geom.Point`) and `Phaser.Math.TAU` (`2 * Math.PI`).
- **Tinting**: Use `sprite.setTint(color).setTintMode(Phaser.TintModes.FILL)` if solid tint fill is needed.
- **Particles**: `this.add.particles()` returns a `ParticleEmitter` directly (no `ParticleEmitterManager`).
- **Shape Sizing**: Never mutate `.width`/`.height` on `Phaser.GameObjects.Rectangle` for HP bars (does not rebuild geometry)—use `setScale(ratio, 1)` or `setSize(w, h)`.
- **Scene Lifecycle**: Reset all mutable scene state in `init()` (never only in `constructor()`). Unsubscribe all DOM, keyboard, and event listeners in `this.events.once('shutdown', ...)` so restarts finish in < 1 second with zero memory leaks.
- **Framerate Independence**: All movement, cooldowns, timers, and projectile steps must derive from `dt = Math.min(delta, 50) / 1000` inside `update(time, delta)`.

## 2. Theme, Visual & Platform Standards
- **Theme & Backstory (Midnight Desk Origami / 午夜书桌折纸大作战)**:
  - **Everything is origami / folded craft cardstock** — the hero, turrets, walls, Citadel, pickups, and every enemy.
  - **Core premise**: A kid built a miniature Morandi cardstock castle at the center of a craft cutting mat (the map's grid/tiles) and lined both sides with a red origami army folded for fun (paper darts, paper kites, paper cranes, siege rams, giant paper monsters). At midnight, the desk comes alive — the sage-green origami heroes must build paper turrets, refold weapons at the Forge, and defend the central paper bastion until dawn.
  - **Creative guideline for new content**: Keep all new enemies, heroes, towers, cards, SFX, VFX, and copy grounded in tactile paper-craft / tabletop stationery imagery (folded cardstock, translucent tracing paper, paper tears, cardboard thuds, craft tools) — playful, crisp, and handmade rather than dark fantasy or sci-fi.
- **Palette (Morandi Paper-Cut — *Mini Motorways* style)**:
  - Canvas background: `#F5F2EB`, grid lines: `#E8E3D9` (1px, 40px spacing).
  - Architecture / Walls / Gate: `#2F3542` with `#57606F` accents.
  - Enemies / Alerts / HP bars: `#E17055` (heavy armor `#C0563E`).
  - Hero & Archer Turrets: `#00B894`; Frost Tower: `#74B9FF`; Mortar accents: `#57606F` / `#D9825B`.
  - Gold: `#FDCB6E`; XP Gems: `#55EFC4`.
  - Paper-cut depth: Offset shadow `(x: +3, y: +5, alpha: 0.14)` in `#2F3542`. No neon glow, no strong Bloom, no full-screen flashing.
- **Zero External Assets**: All textures are procedurally generated via `TextureFactory` and all SFX via `SoundSynth` (Web Audio API).
- **CrazyGames Compliance**:
  - **NEVER bind `Escape` to pause.** Bind `P` and the top-right `PAUSE` UI button.
  - Relative asset paths only (`./`), default English UI (`en`) with optional live `zh` switcher via `I18nManager`, `1280 x 720` with `Phaser.Scale.FIT` + `Phaser.Scale.CENTER_BOTH`.
- **Internationalization (`src/game/i18n/`)**:
  - Zero-dependency `I18nManager` (`en` default + `zh` Simplified Chinese). Every new user-facing string must be added to both `en.ts` and `zh.ts` (`Record<TranslationKey, string>` enforces key parity at compile time) and rendered through `t(key, params?)`.
  - Any scene subscribing to `I18nManager.getInstance().subscribe(...)` must invoke the returned unsubscribe callback in `this.events.once('shutdown', ...)`.

## 3. Directory & Class Responsibilities

| Path | Class / Module | Responsibility |
| --- | --- | --- |
| `src/game/main.ts` | `StartGame` | Phaser 4 `GameConfig` (`1280x720`, `FIT`, `CENTER_BOTH`) and scene registry. |
| `src/game/config/constants.ts` | `PALETTE`, `MAP`, `FRONTS`, `ALL_FRONTS`, `BALANCE`, `Side`, `FrontDef` | Static visual palette, centered two-sided layout coordinates, per-front (`left`/`right`) definitions, and tuning constants. |
| `src/game/config/gameData.ts` | `TURRET_CONFIGS`, `ENEMY_CONFIGS`, `LEVEL_UP_CARDS`, `FORGE_ITEMS`, `META_UPGRADES` | Data-driven definitions for towers, enemies, Roguelite upgrades, Forge unlocks, and permanent meta talents. |
| `src/game/config/heroes.ts` | `HERO_DEFS`, `HERO_ORDER`, `WEAPON_STATS`, `HeroId` | Playable heroes as data (unlock cost, ranged/melee style, base HP/damage/armor/lifesteal, weapon list) and per-weapon stats. Hero-exclusive cards/evolutions are tagged with `heroes` in `gameData.ts`; `RunState` filters by `heroId`. |
| `src/game/config/eliteAffixes.ts` | `ELITE_AFFIX_DEFS`, `AFFIX_TUNING`, `rollEliteAffixes` | Elite traits (swift, frenzy, vampiric, splitting, shield aura): unlock waves, how many roll per wave, effect numbers. Rolled in `WaveRules.buildWaveQueue`, applied in `Enemy` (speed, frenzy, `beginAttack`, `mitigate`) and `CombatSystem` (shield aura, split on death). |
| `src/game/platform/CrazyGames.ts` | `initPlatform`, `platformStorage`, `setGameplayActive`, `showMidgameAd`, `happytime` | CrazyGames HTML5 SDK v3 bridge. Loaded only on CrazyGames domains or with `?useLocalSdk=true`; every call is a safe no-op elsewhere. Saves go through the SDK Data module (local save migrated once), first run is always English (SDK locale is not applied, by choice), site `muteAudio` + ad breaks force-mute `SoundSynth`, `Game.update` reports gameplayStart/Stop (pause, settlement, tutorial intro = breaks), midgame ads only between runs (settlement / pause-menu restart or menu). |
| `src/game/platform/Device.ts`, `ui/RotatePrompt.ts` | `initDevice`, `isTouchUi`, `onPortraitBlockedChange` | Phone/tablet support. Device class = SDK `systemInfo.device.type` (never touch detection), else UA; `?device=mobile` forces it. Touch UI: floating joystick (drag anywhere), key caps hidden, `t()` prefers `<key>.touch` strings (add one for any text that names a key). Overlay is laid out at >=960x500 CSS px and scaled by `--ui-z` (use `calc(Nvw / var(--ui-z, 1))`, not plain vw/vh, inside it). Portrait on phone/tablet = rotate prompt + auto-pause. Phones/tablets also get a full-screen canvas (no letterbox) and a zoomed battle camera that follows the hero (`RenderScale.isFollowCamera`, `applyCameraScale(scene, target)`): never assume the camera shows the whole 1280x720 board; screen-edge UI must clamp to `cameras.main.worldView`. |
| `src/game/state/MetaSaveManager.ts` | `MetaSaveManager` | Reads/writes the save via `platformStorage` (SDK Data module or `localStorage`) (`bestWave`, `bankedGold`, permanent talent levels, mute flag, `locale`, `seenEnemies`). |
| `src/game/state/RunState.ts` | `RunState` | Per-run mutable statistics (gold, XP, level, wave, active weapon form, multipliers, counter-card bonuses, kill count). Pure data/logic—no Phaser display objects. |
| `src/game/i18n/I18nManager.ts` | `I18nManager`, `t` | Zero-dependency locale state (`en`/`zh`), parameter interpolation `{key}`, persistence via `MetaSaveManager`, and live change subscriptions. |
| `src/game/i18n/en.ts`, `zh.ts` | `en`, `zh`, `TranslationKey` | Strongly typed English (master) and Simplified Chinese translation dictionaries. |
| `src/game/audio/SoundSynth.ts` | `SoundSynth` | Web Audio API procedural paper/wood sound synthesizer with mute control. |
| `src/game/graphics/TextureFactory.ts` | `TextureFactory` | Generates reusable procedural rounded-geometry textures once during `Preloader`. |
| `src/game/entities/Hero.ts` | `Hero` | Player avatar rendering, delta-based WASD/Arrow + pointer drag movement, dual auto/manual aiming, HP & 5s respawn logic. |
| `src/game/entities/DefenseStructures.ts` | `CitadelCore`, `ForgePad`, `WallSegment`, `TurretSlot`, `OutpostBarricade` | All stationary defensive & economic structures, paper-cut tiered visuals, HP bars, and repair/build/upgrade state transitions. |
| `src/game/entities/Enemy.ts` | `Enemy` | Data-driven enemy unit visuals (Footman, Scout, Siege Ram, Spear Thrower, Shieldbearer, flying Paper Kite, Paper Colossus Boss), HP/slowFloor state, and facing-aware shapes. |
| `src/game/entities/Projectile.ts` | `Projectile` | Player, turret, and enemy projectiles with subtle trail lines, piercing, frost AoE, and mortar splash. |
| `src/game/entities/Pickup.ts` | `Pickup` | Gold coin and XP gem drops with paper shadows and magnetic attraction toward the Hero. |
| `src/game/systems/FrontGeometry.ts` | `outward`, `outerEdgeX`, `innerEdgeX`, `stopXOutside`, `regionOf`, `isInSafeZone`, `isFrontalHit` | Pure front-relative geometry & frontal-shield cone helpers (no Phaser display objects); unit-tested with Vitest. |
| `src/game/systems/CoachTips.ts` | `CoachTips`, `COACH_STEPS`, `currentCoachStep`, `holdsWaveCountdown` | First-run tutorial (pure step logic): intro card → move → fight/collect → skill → build → Forge → next wave, plus a contextual wall-repair tip. Shown while `MetaSaveData.tutorialDone` is false on wave-1 runs (`?coach` forces it); Settings → Tutorial → Replay resets it. Move/build/Forge tips hold the wave countdown (`WaveManager.holdCountdown`). |
| `src/game/systems/BossController.ts` | `BossController`, `BossHudSnapshot` | Boss state machine & skill timers (War Drum summon outside walls, <50% HP enrage speed + non-flashing coral slam telegraph & execution, kill burst & bonus level-up). |
| `src/game/systems/WaveManager.ts` | `WaveManager`, `WavePlan` | Two-sided directional wave planning (W1–3 right, W4 left, W5n Boss pincer with Boss side schedule, W6+ Shieldbearers, W7+ Kite flocks, W8+ Shield elites), warning state, and early `NEXT WAVE` bonus. |
| `src/game/systems/CombatSystem.ts` | `CombatSystem` | Coordinates hero/turret firing, projectile updates, hit detection, paper-shard death bursts, and pickup collection. |
| `src/game/systems/InteractionSystem.ts` | `InteractionSystem` | Proximity detection around Hero, world-space focus ring, and building contextual action options for UI & hotkeys. |
| `src/game/ui/DomOverlay.ts` | `DomOverlay` | Manages crisp HTML/CSS overlays (Main Menu, Top HUD, Proximity Action Card, 3-Choice Level-Up Modal, Pause Modal, Game Over Settlement). |
| `src/game/scenes/Boot.ts` | `Boot` | Minimal boot handoff to `Preloader`. |
| `src/game/scenes/Preloader.ts` | `Preloader` | Generates procedural textures via `TextureFactory`, then starts `MainMenu`. |
| `src/game/scenes/MainMenu.ts` | `MainMenu` | Renders calm Morandi paper battlefield preview and hosts the Title + Permanent Upgrades DOM overlay. |
| `src/game/scenes/Game.ts` | `Game` | Orchestrates entities, systems, input, pause state, and clean `init()` / `shutdown` lifecycle. |
| `src/game/scenes/GameOver.ts` | `GameOver` | Retained scene stub for template compatibility (settlement & instant replay are handled seamlessly). |
