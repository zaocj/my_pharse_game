import { EliteAffix, ELITE_AFFIX_DEFS } from '../config/eliteAffixes';
import { badgeIdForTag, badgeSvg } from './artMarks';
import { bindSettingsControls, openSettingsPanel, renderSettingsControlsHtml } from './SettingsPanel';
import { CARD_ART, HUD_ICONS } from './v2Art';
import { HERO_DEFS, HERO_ORDER, HeroId, isHeroId, SKILL_DEFS } from '../config/heroes';
import { downloadRunLogs, isRunLogExportEnabled } from '../state/RunLog';

/** Dev / ?log builds only: a button that downloads the stored run logs as JSON. */
/** Paper-craft UI art (public/assets/ui, from jack's generated sheet). */
const UI_IMG = {
    coin: '<img class="bb-ico-img" src="assets/ui/icon-coin.webp" alt="" aria-hidden="true">',
    xp: '<img class="bb-ico-img" src="assets/ui/icon-xp.webp" alt="" aria-hidden="true">',
    heart: '<img class="bb-ico-img" src="assets/ui/icon-heart.webp" alt="" aria-hidden="true">',
} as const;

function runLogExportButton(): string {
    return isRunLogExportEnabled() ? `<button class="bb-btn bb-btn-ghost" data-action="export-log">${t('runlog.export')}</button>` : '';
}

function bindRunLogExport(slot: HTMLElement): void {
    slot.querySelector('[data-action="export-log"]')?.addEventListener('click', (e) => {
        e.stopPropagation();
        downloadRunLogs();
    });
}

/** One frame of a hero sprite sheet (6x5 cells) as a CSS-cropped div. */
function heroSpriteHtml(heroId: string, size = 84, frame = 0): string {
    const x = ((frame % 6) / 5) * 100;
    const y = (Math.floor(frame / 6) / 4) * 100;
    return `<div class="bb-sprite" style="width:${size}px;height:${size}px;background-image:url('assets/sprites/hero-${heroId}.webp');background-size:600% 500%;background-position:${x}% ${y}%"></div>`;
}

/** Composite frame of a split origami tower (base + head sheets, 4 cells of 128x128). */
function towerSpriteHtml(type: string, frame: number, size = 80): string {
    const pos = `${(frame / 3) * 100}% 0`;
    return `<div class="bb-tower-composite" style="width:${size}px;height:${size}px">
        <div class="bb-sprite bb-tower-layer" style="background-image:url('assets/sprites/tower-${type}-base.webp');background-size:400% 100%;background-position:${pos}"></div>
        <div class="bb-sprite bb-tower-layer bb-tower-head-layer" style="background-image:url('assets/sprites/tower-${type}-head.webp');background-size:400% 100%;background-position:${pos}"></div>
    </div>`;
}

/** Card header art drawn from jack's paper assets (heroes, towers, castle, coins). */
function paperCardArt(badgeId: string, heroId: string): string | null {
    const img = (src: string, h: number) => `<img class="bb-art-img" src="${src}" style="height:${h}px" alt="" aria-hidden="true">`;
    switch (badgeId) {
        case 'hero':
            return heroSpriteHtml(heroId, 92);
        case 'melee':
            return heroSpriteHtml('vanguard', 92);
        case 'engineer':
            return heroSpriteHtml('engineer', 92);
        case 'evolution':
            return heroSpriteHtml(heroId, 92, 12);
        case 'archer':
        case 'frost':
        case 'mortar':
            return towerSpriteHtml(badgeId, 1, 86);
        case 'allTowers':
            return towerSpriteHtml('archer', 0, 50) + towerSpriteHtml('frost', 0, 50) + towerSpriteHtml('mortar', 0, 50);
        case 'economy':
            return img('assets/ui/icon-coin.webp', 40) + img('assets/ui/icon-coin.webp', 54) + img('assets/ui/icon-coin.webp', 40);
        case 'fortress':
            return img('assets/map/citadel.webp', 78);
        default:
            return null;
    }
}

function cardArtHtml(badgeId: string, heroId = 'ranger'): string {
    const art = CARD_ART[badgeId] ?? CARD_ART.allTowers;
    const paper = paperCardArt(badgeId, heroId);
    if (paper) return `<div class="bb-card-art bb-card-art-paper" style="background:${art.tint}">${paper}</div>`;
    return `<div class="bb-card-art" style="background:${art.tint}">${art.svg}</div>`;
}
import {
    CARD_EVOLUTIONS,
    CardEvolutionDef,
    DISCOVERY_ENEMY_TIPS,
    ENEMY_CONFIGS,
    EnemyType,
    LEVEL_UP_CARDS,
    LevelUpCard,
    evolutionsForHero,
    META_UPGRADES,
} from '../config/gameData';
import { BALANCE } from '../config/constants';
import type { TranslationKey } from '../i18n/en';
import { I18nManager, t } from '../i18n/I18nManager';
import type { CoachStep } from '../systems/CoachTips';
import { MetaSaveData, MetaSaveManager } from '../state/MetaSaveManager';
import { SoundSynth } from '../audio/SoundSynth';
import { buildDamageBreakdown, DAMAGE_SOURCE_META, DamageTotals, formatDamage } from '../state/DamageStats';
import { RunState } from '../state/RunState';
import { BossHudSnapshot } from '../systems/BossController';
import type { SkillHudSnapshot } from '../systems/HeroSkills';
import { HEAT_RULE_KEYS, heatModifiers, MAX_HEAT } from '../systems/HeatLevels';
import { InteractionAction, InteractionContext } from '../systems/InteractionSystem';
import { WaveDirectionSummary, WaveHudSnapshot } from '../systems/WaveManager';

export interface MainMenuOptions {
    onPlay: () => void;
    isMuted: boolean;
    onToggleMute: () => boolean;
    onSelectHero?: (heroId: HeroId) => void;
}

export interface HudHandlers {
    onNextWave: () => void;
    onToggleBuild: () => void;
    onToggleSpeed: () => 1 | 2;
    onTogglePause: () => void;
    onSkill: () => void;
}

export interface SettlementStats {
    waveReached: number;
    kills: number;
    goldEarned: number;
    bankedAdded: number;
    isNewBest: boolean;
    /** Set when this settlement is the victory screen (cleared BALANCE.victoryWave) */
    victoryBonus?: number;
    /** Beacon Level this run was played at (0 = standard) */
    heat?: number;
    /** Beacon Level newly unlocked by this victory (0/undefined = none) */
    heatUnlocked?: number;
    /** The player ended the run from the pause menu (settled like a game over, different header) */
    quit?: boolean;
    /** Effective enemy damage dealt this run, grouped by source */
    damageBySource?: DamageTotals;
}

/** What ending the run from the pause menu would settle right now (shown in the confirm step). */
export interface QuitPreview {
    waveReached: number;
    bankedAdded: number;
    bestWave: number;
}

export interface LevelUpModalState {
    /** Top badge text: "Level N reached", "Citadel Blessing" or "Boss Reward" */
    badge: string;
    cards: LevelUpCard[];
    runState: RunState;
    canReroll: boolean;
    rerollCost: number;
    freeRerollsLeft: number;
    banishesLeft: number;
    banishCost: number;
    canBanish: boolean;
    /** Remaining input-lock time (ms): the cards fade in over it and ignore clicks until it ends */
    inputLockMs: number;
    /** First-run tutorial line shown above the cards */
    tutorialHint?: string;
}

export interface LevelUpModalHandlers {
    onPick: (card: LevelUpCard) => void;
    onReroll: () => void;
    onBanish: (index: number) => void;
}

export class DomOverlay {
    private static instance: DomOverlay | null = null;
    private root: HTMLElement;
    private lastContextKey = '';
    private currentContext: InteractionContext | null = null;
    private activeModalRerender: (() => void) | null = null;
    private activeToastEnemy: EnemyType | null = null;
    private activeToastAffixes: EliteAffix[] | null = null;
    private pendingAffixToasts: EliteAffix[][] = [];
    private activeToastEvolution: CardEvolutionDef | null = null;
    private toastTimerId: number | null = null;
    private mainMenuCleanup: (() => void) | null = null;
    /** Beacon level of the current run; shown in the deck/stats modal instead of the top bar */
    private hudHeat = 0;
    private lastHudGold = -1;
    private lastHudLevel = -1;

    private constructor() {
        let el = document.getElementById('ui-overlay');
        if (!el) {
            el = document.createElement('div');
            el.id = 'ui-overlay';
            document.getElementById('app')?.appendChild(el);
        }
        this.root = el;
    }

    public static getInstance(): DomOverlay {
        if (!DomOverlay.instance) {
            DomOverlay.instance = new DomOverlay();
        }
        return DomOverlay.instance;
    }

    public clear(): void {
        this.mainMenuCleanup?.();
        this.mainMenuCleanup = null;
        this.lastHudGold = -1;
        this.lastHudLevel = -1;
        if (this.toastTimerId !== null) {
            window.clearTimeout(this.toastTimerId);
            this.toastTimerId = null;
        }
        this.activeToastEnemy = null;
        this.activeToastAffixes = null;
        this.pendingAffixToasts = [];
        this.activeToastEvolution = null;
        this.root.innerHTML = '';
        this.lastContextKey = '';
        this.currentContext = null;
        this.activeModalRerender = null;
    }

    public showMainMenu(options: MainMenuOptions): void {
        this.mainMenuCleanup?.();
        this.mainMenuCleanup = null;
        this.lastHudGold = -1;
        this.lastHudLevel = -1;

        const metaMgr = MetaSaveManager.getInstance();
        const i18n = I18nManager.getInstance();
        this.activeModalRerender = null;
        let isMuted = options.isMuted;
        type MainMenuMode = 'home' | 'prep';
        type HomeDrawerTab = 'talents' | 'settings';
        let mode: MainMenuMode = 'home';
        let renderedMode: MainMenuMode | null = null;
        let activeTab: HomeDrawerTab | null = null;
        let renderedTab: HomeDrawerTab | null = null;
        let lastControlsLocale = '';

        this.root.innerHTML = `
            <div class="bb-mm-shell">
                <div class="bb-mm-left-dock" data-mm="left-dock"></div>

                <main class="bb-mm-stage">
                    <div class="bb-mm-top-stats">
                        <div class="bb-pill">
                            <span class="bb-stat-label" data-mm="best-label"></span>
                            <span class="bb-stat-val" data-mm="best-val"></span>
                        </div>
                        <div class="bb-pill bb-pill-gold">
                            ${UI_IMG.coin}
                            <span class="bb-stat-label" data-mm="gold-label"></span>
                            <span class="bb-stat-val bb-gold-text" data-mm="gold-val"></span>
                        </div>
                    </div>

                    <div class="bb-mm-stage-foot">
                        <div class="bb-mm-controls-bar" data-mm="controls-bar"></div>
                    </div>
                </main>
            </div>
        `;

        const leftDock = this.root.querySelector<HTMLElement>('[data-mm="left-dock"]')!;
        const setText = (selector: string, text: string, scope: ParentNode = this.root) => {
            const el = scope.querySelector<HTMLElement>(selector);
            if (el && el.textContent !== text) el.textContent = text;
        };
        const setVisible = (selector: string, visible: boolean, scope: ParentNode = this.root) => {
            const el = scope.querySelector<HTMLElement>(selector);
            if (!el) return;
            el.style.display = visible ? '' : 'none';
        };

        const bindDrawerBody = (tab: HomeDrawerTab, drawerEl: HTMLElement) => {
            if (tab === 'talents') {
                this.bindMetaUpgradeButtons(metaMgr, render, drawerEl);
            } else {
                bindSettingsControls(drawerEl);
            }
        };

        const bindPrepBody = (bodyEl: HTMLElement) => {
            bodyEl.querySelectorAll<HTMLElement>('[data-hero]').forEach((btn) => {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const id = btn.dataset.hero;
                    if (!isHeroId(id)) return;
                    if (metaMgr.isHeroUnlocked(id)) metaMgr.selectHero(id);
                    else if (!metaMgr.unlockHero(id)) return;
                    options.onSelectHero?.(id);
                    render();
                });
            });
            bodyEl.querySelectorAll<HTMLElement>('[data-pick-hero]').forEach((card) => {
                card.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const id = card.dataset.pickHero;
                    if (!isHeroId(id) || !metaMgr.isHeroUnlocked(id)) return;
                    if (e.detail >= 2) {
                        if (metaMgr.getSelectedHero() !== id) {
                            metaMgr.selectHero(id);
                            options.onSelectHero?.(id);
                        }
                        options.onPlay();
                        return;
                    }
                    if (metaMgr.getSelectedHero() === id) return;
                    metaMgr.selectHero(id);
                    options.onSelectHero?.(id);
                    render();
                });
            });
            bodyEl.querySelectorAll('[data-heat]').forEach((btn) => {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    metaMgr.setHeatSelected(Number((btn as HTMLElement).dataset.heat));
                    render();
                });
            });
        };

        const render = () => {
            const meta = metaMgr.getData();
            const selectedHero = HERO_DEFS[meta.heroSelected];
            const heatSummary =
                meta.heatSelected > 0 ? t('hud.heatPill', { level: meta.heatSelected }) : t('heat.standard');
            const canBuyHero = HERO_ORDER.some(
                (id) => !meta.heroesUnlocked.includes(id) && meta.bankedGold >= HERO_DEFS[id].unlockCost
            );
            const totalTalentLv = META_UPGRADES.reduce((sum, u) => sum + meta.talents[u.id], 0);
            const maxTalentLv = META_UPGRADES.reduce((sum, u) => sum + u.maxLevel, 0);
            const canBuyTalent = META_UPGRADES.some(
                (u) => meta.talents[u.id] < u.maxLevel && meta.bankedGold >= metaMgr.getUpgradeCost(u.id)
            );

            setText('[data-mm="best-label"]', t('menu.bestWave'));
            setText('[data-mm="best-val"]', String(meta.bestWave));
            setText('[data-mm="gold-label"]', t('menu.bankedGold'));
            setText('[data-mm="gold-val"]', `${meta.bankedGold}g`);

            const locale = i18n.getLocale();
            if (locale !== lastControlsLocale) {
                lastControlsLocale = locale;
                const controlsBar = this.root.querySelector<HTMLElement>('[data-mm="controls-bar"]');
                if (controlsBar) {
                    controlsBar.innerHTML = `
                        <span><b>${t('menu.hintMoveKey')}</b> ${t('menu.hintMoveDesc')}</span>
                        <span class="bb-desktop-only"><b>${t('menu.hintShootKey')}</b> ${t('menu.hintShootDesc')}</span>
                        <span><b>${t('menu.hintBuildKey')}</b> ${t('menu.hintBuildDesc')}</span>
                        <span><b>${t('menu.hintSkillKey')}</b> ${t('menu.hintSkillDesc')}</span>
                        <span class="bb-desktop-only"><b>${t('menu.hintPauseKey')}</b> ${t('menu.hintPauseDesc')}</span>
                    `;
                }
            }

            if (mode === 'home') {
                if (renderedMode !== 'home') {
                    leftDock.innerHTML = `
                        <aside class="bb-paper-card bb-mm-rail">
                            <div class="bb-mm-brand">
                                <div class="bb-mm-brand-row">
                                    <img class="bb-logo-badge" src="assets/ui/logo-badge.webp" alt="" width="52" height="52">
                                    <div class="bb-mm-brand-text">
                                        <span class="bb-badge bb-badge-sage" data-mm="badge"></span>
                                        <h1 class="bb-mm-title" data-mm="title"></h1>
                                    </div>
                                </div>
                                <p class="bb-mm-sub" data-mm="subtitle"></p>
                            </div>

                            <div class="bb-mm-play-wrap">
                                <button class="bb-btn bb-btn-primary bb-mm-play-btn" data-action="play">
                                    <span class="bb-mm-play-label">
                                        <span data-mm="play-label"></span>
                                    </span>
                                    <span class="bb-mm-play-meta" data-mm="play-meta"></span>
                                </button>
                            </div>

                            <button class="bb-mm-daily" type="button" data-action="claim-daily">
                                <span data-mm="daily-text"></span>
                            </button>

                            <nav class="bb-mm-nav">
                                <button class="bb-mm-nav-btn" data-action="open-prep">
                                    <span class="bb-mm-nav-title" data-mm="nav-prep-title"></span>
                                    <span class="bb-mm-nav-right">
                                        <span class="bb-mm-nav-meta" data-mm="nav-prep-meta"></span>
                                        <span class="bb-mm-dot" data-mm="play-hero-dot" aria-hidden="true"></span>
                                    </span>
                                </button>
                                <button class="bb-mm-nav-btn" data-nav="talents">
                                    <span class="bb-mm-nav-title" data-mm="nav-talents-title"></span>
                                    <span class="bb-mm-nav-right">
                                        <span class="bb-mm-nav-meta" data-mm="nav-talents-meta"></span>
                                        <span class="bb-mm-dot" data-mm="nav-talents-dot" aria-hidden="true"></span>
                                    </span>
                                </button>
                                <button class="bb-mm-nav-btn" data-nav="settings">
                                    <span class="bb-mm-nav-title" data-mm="nav-settings-title"></span>
                                </button>
                            </nav>

                            <div class="bb-mm-rail-foot">
                                <button class="bb-btn bb-btn-ghost bb-btn-sm" data-action="lang"></button>
                                <button class="bb-btn bb-btn-ghost bb-btn-sm" data-action="mute"></button>
                            </div>
                        </aside>

                        <div class="bb-mm-drawer-slot" data-mm="drawer-slot"></div>
                    `;
                    leftDock.querySelector('[data-action="play"]')?.addEventListener('click', (e) => {
                        e.stopPropagation();
                        // Always 1-click into gameplay for maximum conversion; Hero/Heat setup lives in Loadout.
                        options.onPlay();
                    });
                    leftDock.querySelector('[data-action="open-prep"]')?.addEventListener('click', (e) => {
                        e.stopPropagation();
                        mode = 'prep';
                        activeTab = null;
                        render();
                    });
                    leftDock.querySelector('[data-action="claim-daily"]')?.addEventListener('click', (e) => {
                        e.stopPropagation();
                        const res = metaMgr.claimDailyBonus();
                        if (res.claimed) {
                            SoundSynth.getInstance().play('coin');
                            render();
                        }
                    });
                    leftDock.querySelector('[data-action="mute"]')?.addEventListener('click', (e) => {
                        e.stopPropagation();
                        isMuted = options.onToggleMute();
                        render();
                    });
                    leftDock.querySelector('[data-action="lang"]')?.addEventListener('click', (e) => {
                        e.stopPropagation();
                        i18n.toggleLocale();
                        render();
                    });
                    leftDock.querySelectorAll<HTMLElement>('[data-nav]').forEach((btn) => {
                        btn.addEventListener('click', (e) => {
                            e.stopPropagation();
                            const next = btn.dataset.nav as HomeDrawerTab;
                            activeTab = activeTab === next ? null : next;
                            render();
                        });
                    });
                    renderedMode = 'home';
                    renderedTab = null;
                }

                setText('[data-mm="badge"]', t('menu.badge'), leftDock);
                setText('[data-mm="title"]', t('menu.title'), leftDock);
                setText('[data-mm="subtitle"]', t('menu.subtitle'), leftDock);
                setText('[data-mm="play-label"]', `▶ ${t('menu.play')}`, leftDock);
                setText('[data-mm="play-meta"]', `${t(selectedHero.nameKey)} · ${heatSummary}`, leftDock);

                const daily = metaMgr.getDailyStatus();
                const dailyBtn = leftDock.querySelector<HTMLButtonElement>('[data-action="claim-daily"]');
                if (dailyBtn) {
                    dailyBtn.classList.toggle('is-claimable', daily.claimable);
                    dailyBtn.disabled = !daily.claimable;
                    setText(
                        '[data-mm="daily-text"]',
                        daily.claimable
                            ? t('daily.claim', { gold: daily.reward, day: daily.streak })
                            : t('daily.claimed', { gold: daily.tomorrowReward }),
                        dailyBtn
                    );
                }

                setText('[data-mm="nav-prep-title"]', t('menu.navLoadout'), leftDock);
                setText('[data-mm="nav-prep-meta"]', t(selectedHero.nameKey), leftDock);
                setVisible('[data-mm="play-hero-dot"]', canBuyHero, leftDock);

                setText('[data-mm="nav-talents-title"]', t('menu.navTalents'), leftDock);
                setText('[data-mm="nav-talents-meta"]', `${totalTalentLv}/${maxTalentLv}`, leftDock);
                setVisible('[data-mm="nav-talents-dot"]', canBuyTalent, leftDock);

                setText('[data-mm="nav-settings-title"]', t('settings.open'), leftDock);

                leftDock.querySelectorAll<HTMLElement>('[data-nav]').forEach((btn) => {
                    btn.classList.toggle('is-active', btn.dataset.nav === activeTab);
                });

                setText('[data-action="lang"]', t('lang.toggle'), leftDock);
                setText('[data-action="mute"]', isMuted ? t('common.soundOff') : t('common.soundOn'), leftDock);

                const drawerSlot = leftDock.querySelector<HTMLElement>('[data-mm="drawer-slot"]');
                if (!drawerSlot) return;

                if (!activeTab) {
                    if (drawerSlot.innerHTML !== '') drawerSlot.innerHTML = '';
                    renderedTab = null;
                    return;
                }

                const drawerBadge = activeTab === 'talents' ? t('menu.navTalents') : t('settings.badge');
                const drawerTitle = activeTab === 'talents' ? t('menu.talentsHeader') : t('settings.title');
                const drawerBody =
                    activeTab === 'talents'
                        ? `<div class="bb-meta-grid">${this.renderMetaUpgradeCards(meta, metaMgr)}</div>`
                        : renderSettingsControlsHtml();
                const drawerClass = activeTab === 'talents' ? 'is-talents' : 'is-compact';

                // Only recreate the outer drawer element when opening or switching tabs so in-drawer clicks never replay the slide-in animation.
                if (renderedTab !== activeTab) {
                    drawerSlot.innerHTML = `
                        <section class="bb-paper-card bb-mm-drawer ${drawerClass}" role="region" aria-label="${drawerTitle}">
                            <div class="bb-mm-drawer-head">
                                <div>
                                    <span class="bb-badge bb-badge-sage" data-mm="drawer-badge">${drawerBadge}</span>
                                    <h2 class="bb-mm-drawer-title" data-mm="drawer-title">${drawerTitle}</h2>
                                </div>
                                <button class="bb-btn bb-btn-ghost bb-btn-sm" data-action="close-drawer">${t('menu.closeDrawer')}</button>
                            </div>
                            <div class="bb-mm-drawer-body">${drawerBody}</div>
                        </section>
                    `;
                    drawerSlot.querySelector('[data-action="close-drawer"]')?.addEventListener('click', (e) => {
                        e.stopPropagation();
                        activeTab = null;
                        render();
                    });
                    renderedTab = activeTab;
                } else {
                    const drawerEl = drawerSlot.querySelector<HTMLElement>('.bb-mm-drawer');
                    if (drawerEl) {
                        drawerEl.setAttribute('aria-label', drawerTitle);
                        setText('[data-mm="drawer-badge"]', drawerBadge, drawerEl);
                        setText('[data-mm="drawer-title"]', drawerTitle, drawerEl);
                        setText('[data-action="close-drawer"]', t('menu.closeDrawer'), drawerEl);
                        const bodyEl = drawerEl.querySelector<HTMLElement>('.bb-mm-drawer-body');
                        if (bodyEl) {
                            const prevScroll = bodyEl.scrollTop;
                            bodyEl.innerHTML = drawerBody;
                            bodyEl.scrollTop = prevScroll;
                        }
                    }
                }

                const drawerEl = drawerSlot.querySelector<HTMLElement>('.bb-mm-drawer');
                if (drawerEl) bindDrawerBody(activeTab, drawerEl);
                return;
            }

            // Run Setup (Prep) view: pick hero & Beacon Level after clicking Play
            const prepBodyHtml = `
                ${this.renderHeroPicker(meta)}
                ${meta.heatUnlocked > 0 ? this.renderHeatPicker(meta) : ''}
            `;

            if (renderedMode !== 'prep') {
                leftDock.innerHTML = `
                    <section class="bb-paper-card bb-mm-prep" role="region" aria-label="${t('menu.drawerHeroesTitle')}">
                        <div class="bb-mm-prep-head">
                            <div>
                                <span class="bb-badge bb-badge-sage" data-mm="prep-badge"></span>
                                <h2 class="bb-mm-drawer-title" data-mm="prep-title"></h2>
                                <p class="bb-mm-prep-hint" data-mm="prep-hint"></p>
                            </div>
                            <button class="bb-btn bb-btn-ghost bb-btn-sm" data-action="prep-back"></button>
                        </div>
                        <div class="bb-mm-prep-body">${prepBodyHtml}</div>
                        <div class="bb-mm-prep-foot">
                            <button class="bb-btn bb-btn-primary bb-mm-play-btn" data-action="depart">
                                <span class="bb-mm-play-label" data-mm="depart-label"></span>
                                <span class="bb-mm-play-meta" data-mm="depart-meta"></span>
                            </button>
                        </div>
                    </section>
                `;
                leftDock.querySelector('[data-action="prep-back"]')?.addEventListener('click', (e) => {
                    e.stopPropagation();
                    mode = 'home';
                    render();
                });
                leftDock.querySelector('[data-action="depart"]')?.addEventListener('click', (e) => {
                    e.stopPropagation();
                    options.onPlay();
                });
                renderedMode = 'prep';
                renderedTab = null;
            } else {
                const bodyEl = leftDock.querySelector<HTMLElement>('.bb-mm-prep-body');
                if (bodyEl) {
                    const prevScroll = bodyEl.scrollTop;
                    bodyEl.innerHTML = prepBodyHtml;
                    bodyEl.scrollTop = prevScroll;
                }
            }

            const prepEl = leftDock.querySelector<HTMLElement>('.bb-mm-prep');
            if (prepEl) {
                prepEl.setAttribute('aria-label', t('menu.drawerHeroesTitle'));
                setText('[data-mm="prep-badge"]', t('menu.prepBadge'), prepEl);
                setText('[data-mm="prep-title"]', t('menu.drawerHeroesTitle'), prepEl);
                setText('[data-mm="prep-hint"]', t('menu.prepHint'), prepEl);
                setText('[data-action="prep-back"]', t('menu.back'), prepEl);
                setText('[data-mm="depart-label"]', `▶ ${t('menu.depart')}`, prepEl);
                setText('[data-mm="depart-meta"]', `${t(selectedHero.nameKey)} · ${heatSummary}`, prepEl);
                const bodyEl = prepEl.querySelector<HTMLElement>('.bb-mm-prep-body');
                if (bodyEl) bindPrepBody(bodyEl);
            }
        };

        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key !== 'Enter' || mode !== 'prep') return;
            const tag = (e.target as HTMLElement | null)?.tagName;
            if (tag === 'BUTTON' || tag === 'INPUT') return;
            e.preventDefault();
            options.onPlay();
        };
        window.addEventListener('keydown', onKeyDown);
        this.mainMenuCleanup = () => window.removeEventListener('keydown', onKeyDown);

        render();
    }

    /** Hero cards on the main menu: pick an unlocked hero, or buy one with banked gold. */
    private renderHeroPicker(meta: MetaSaveData): string {
        const cards = HERO_ORDER.map((id) => {
            const def = HERO_DEFS[id];
            const owned = meta.heroesUnlocked.includes(id);
            const selected = owned && meta.heroSelected === id;
            const canBuy = !owned && meta.bankedGold >= def.unlockCost;
            // Runs from before heroes existed were all Ranger runs
            const best = meta.heroBestWave[id] ?? (id === 'ranger' ? meta.bestWave : 0);
            let button: string;
            if (selected) button = `<span class="bb-hero-state">${t('hero.selected')}</span>`;
            else if (owned) button = `<button class="bb-btn bb-btn-ghost bb-btn-sm" data-hero="${id}">${t('hero.select')}</button>`;
            else
                button = `<button class="bb-btn bb-btn-gold bb-btn-sm" data-hero="${id}" ${canBuy ? '' : 'disabled'}>${
                    canBuy ? t('hero.unlock', { cost: def.unlockCost }) : t('hero.locked', { cost: def.unlockCost })
                }</button>`;
            return `
                <div class="bb-hero-card ${selected ? 'is-selected' : ''} ${owned ? 'is-owned' : 'is-locked'}" ${owned ? `data-pick-hero="${id}"` : ''}>
                    <div class="bb-hero-head">
                        <div class="bb-hero-portrait">${heroSpriteHtml(id, 76)}</div>
                        <div>
                            <div class="bb-hero-name">${t(def.nameKey)}</div>
                            <span class="bb-hero-role">${t(def.roleKey)}</span>
                        </div>
                    </div>
                    <div class="bb-hero-info">
                        <div class="bb-hero-desc">${t(def.descKey)}</div>
                        <div class="bb-hero-skill">
                            <img class="bb-hero-skill-ico" src="assets/ui/skill-${def.skill}.webp" alt="" aria-hidden="true">
                            <span>Q · ${t(SKILL_DEFS[def.skill].nameKey)}</span>
                        </div>
                        <div class="bb-hero-foot">
                            <span class="bb-hero-best">${owned ? t('hero.bestWave', { wave: best }) : t('hero.exclusiveCards')}</span>
                            ${button}
                        </div>
                    </div>
                </div>
            `;
        });
        return `<div class="bb-hero-picker">${cards.join('')}</div>`;
    }

    /** Beacon Level selector on the main menu (only once level 1 is unlocked). */
    private renderHeatPicker(meta: MetaSaveData): string {
        if (meta.heatUnlocked <= 0) return '';
        const sel = meta.heatSelected;
        const steps: string[] = [];
        for (let lv = 0; lv <= meta.heatUnlocked; lv++) {
            steps.push(
                `<button type="button" class="bb-heat-step ${lv === sel ? 'is-active' : ''}" data-heat="${lv}">${
                    lv === 0 ? t('heat.standard') : lv
                }</button>`
            );
        }
        const rules =
            sel === 0
                ? `<div class="bb-heat-rule">${t('heat.none')}</div>`
                : HEAT_RULE_KEYS.slice(0, sel)
                      .map((k) => `<div class="bb-heat-rule">+ ${t(k)}</div>`)
                      .join('');
        const mult = heatModifiers(sel).bankMult;
        return `
            <div class="bb-heat-picker">
                <div class="bb-heat-head">
                    <span class="bb-section-title">${t('heat.title')}</span>
                    <div class="bb-heat-steps">${steps.join('')}</div>
                </div>
                <div class="bb-heat-rules">${rules}</div>
                <div class="bb-heat-foot">
                    ${sel > 0 ? `<span class="bb-gold-text">${t('heat.bankBonus', { mult: mult.toFixed(2) })}</span>` : ''}
                    ${meta.heatUnlocked < MAX_HEAT ? `<span>${t('heat.unlockHint')}</span>` : ''}
                </div>
            </div>
        `;
    }

    public mountGameHud(handlers: HudHandlers, heat = 0): void {
        this.lastContextKey = '';
        this.activeModalRerender = null;
        this.hudHeat = heat;
        this.lastHudGold = -1;
        this.lastHudLevel = -1;
        this.root.innerHTML = `
            <div class="bb-hud-top">
                <div class="bb-hud-group bb-hud-left">
                    <div class="bb-pill bb-pill-gold">
                        ${UI_IMG.coin}
                        <span id="hud-gold">0</span>g
                    </div>
                    <div class="bb-pill bb-pill-xp">
                        ${UI_IMG.xp}
                        <span class="bb-lv-label" id="hud-level">${t('common.lvUpper', { lv: 1 })}</span>
                        <div class="bb-bar-track bb-xp-track">
                            <div class="bb-bar-fill bb-xp-fill" id="hud-xp-fill"></div>
                        </div>
                    </div>
                    <div class="bb-pill bb-pill-core" id="hud-core-pill" title="${t('hud.core')}">
                        ${UI_IMG.heart}
                        <span id="hud-core-hp">500</span>
                    </div>
                    <div class="bb-pill bb-pill-overdrive" id="hud-overdrive-pill" style="display:none">
                        <span id="hud-overdrive-text"></span>
                    </div>
                </div>

                <div class="bb-hud-group bb-hud-center">
                    <div class="bb-wave-card">
                        <div class="bb-wave-top">
                            <span class="bb-wave-head">${HUD_ICONS.wave}<span class="bb-wave-title" id="hud-wave-title">${t('hud.waveTitle', { wave: 1 })}</span></span>
                            <span class="bb-wave-sub" id="hud-wave-sub">...</span>
                        </div>
                        <div class="bb-bar-track bb-wave-track">
                            <div class="bb-bar-fill bb-wave-fill" id="hud-wave-fill"></div>
                        </div>
                    </div>
                    <button class="bb-btn bb-btn-gold bb-next-wave-btn" id="hud-next-wave">${t('hud.nextWaveBtn')}</button>
                </div>

                <div class="bb-hud-group bb-hud-right">
                    <button class="bb-btn bb-btn-ghost bb-btn-sm bb-btn-ico bb-hud-icon-btn" id="hud-build" title="${t('hud.buildTooltip')}" aria-label="${t('hud.buildTooltip')}">${HUD_ICONS.deck}<span class="bb-hud-count" id="hud-build-count">0</span></button>
                    <button class="bb-btn bb-btn-ghost bb-btn-sm bb-speed-btn" id="hud-speed" title="${t('hud.speedTooltip')}">1×</button>
                    <button class="bb-btn bb-btn-slate bb-btn-sm bb-btn-ico bb-hud-icon-btn" id="hud-pause" title="${t('hud.pauseTooltip')}" aria-label="${t('hud.pauseTooltip')}">${HUD_ICONS.pause}</button>
                </div>
            </div>

            <div class="bb-boss-slot" id="hud-boss-slot"></div>
            <div class="bb-toast-slot" id="hud-toast-slot"></div>
            <div class="bb-coach-slot" id="hud-coach-slot"></div>
            <div class="bb-context-dock" id="hud-context-dock"></div>
            <button class="bb-skill-btn" id="hud-skill" type="button">
                <span class="bb-skill-ring" id="hud-skill-ring"></span>
                <span class="bb-skill-key">Q</span>
                <img class="bb-skill-icon" id="hud-skill-icon" src="" alt="" aria-hidden="true">
                <span class="bb-skill-name" id="hud-skill-name"></span>
                <span class="bb-skill-cd" id="hud-skill-cd"></span>
            </button>
            <div class="bb-modal-slot" id="hud-modal-slot"></div>
        `;

        const nextBtn = this.root.querySelector('#hud-next-wave');
        nextBtn?.addEventListener('click', (e) => {
            e.stopPropagation();
            handlers.onNextWave();
        });

        const buildBtn = this.root.querySelector('#hud-build');
        buildBtn?.addEventListener('click', (e) => {
            e.stopPropagation();
            handlers.onToggleBuild();
        });

        const speedBtn = this.root.querySelector('#hud-speed');
        speedBtn?.addEventListener('click', (e) => {
            e.stopPropagation();
            this.updateSpeedButton(handlers.onToggleSpeed());
        });

        const pauseBtn = this.root.querySelector('#hud-pause');
        pauseBtn?.addEventListener('click', (e) => {
            e.stopPropagation();
            handlers.onTogglePause();
        });

        const skillBtn = this.root.querySelector('#hud-skill');
        skillBtn?.addEventListener('pointerdown', (e) => {
            // pointerdown, not click, so a tap on touch screens fires at once and never starts a hero drag
            e.stopPropagation();
            handlers.onSkill();
        });
        this.lastSkillKey = '';
    }

    private lastSkillKey = '';

    /** Skill button: name, cooldown sweep and seconds left; only touches the DOM when something changed */
    public updateSkillButton(s: SkillHudSnapshot): void {
        const btn = document.getElementById('hud-skill');
        if (!btn) return;
        const ready = s.readiness >= 1;
        const pct = Math.round(s.readiness * 100);
        const key = `${I18nManager.getInstance().getLocale()}|${s.skill}|${ready ? 'r' : pct}|${Math.ceil(s.secondsLeft)}`;
        if (key === this.lastSkillKey) return;
        this.lastSkillKey = key;
        btn.classList.toggle('is-ready', ready);
        const icon = document.getElementById('hud-skill-icon') as HTMLImageElement | null;
        if (icon) {
            const nextSrc = `assets/ui/skill-${s.skill}.webp`;
            if (icon.getAttribute('src') !== nextSrc) icon.setAttribute('src', nextSrc);
        }
        const name = document.getElementById('hud-skill-name');
        if (name) name.textContent = t(s.nameKey);
        const ring = document.getElementById('hud-skill-ring');
        if (ring) ring.style.setProperty('--p', String(pct));
        const cd = document.getElementById('hud-skill-cd');
        if (cd) cd.textContent = ready ? '' : String(Math.ceil(s.secondsLeft));
    }

    public updateSpeedButton(speed: 1 | 2): void {
        const speedBtn = document.getElementById('hud-speed');
        if (!speedBtn) return;
        speedBtn.textContent = `${speed}×`;
        speedBtn.classList.toggle('is-fast', speed === 2);
    }

    public refreshHudStaticLabels(): void {
        const corePill = document.getElementById('hud-core-pill');
        const buildBtn = document.getElementById('hud-build');
        const speedBtn = document.getElementById('hud-speed');
        const pauseBtn = document.getElementById('hud-pause');
        if (corePill) corePill.setAttribute('title', t('hud.core'));
        if (speedBtn) speedBtn.setAttribute('title', t('hud.speedTooltip'));
        for (const [el, key] of [[buildBtn, 'hud.buildTooltip'], [pauseBtn, 'hud.pauseTooltip']] as const) {
            el?.setAttribute('title', t(key));
            el?.setAttribute('aria-label', t(key));
        }

        this.lastContextKey = '';
        if (this.activeToastEvolution) {
            this.renderEvolutionToast(this.activeToastEvolution);
        } else if (this.activeToastEnemy) {
            this.renderEnemyToast(this.activeToastEnemy);
        } else if (this.activeToastAffixes) {
            this.renderAffixToast(this.activeToastAffixes);
        }
        if (this.activeModalRerender) {
            this.activeModalRerender();
        }
    }

    public updateBossBar(boss: BossHudSnapshot | null): void {
        const slot = document.getElementById('hud-boss-slot');
        if (!slot) return;
        if (!boss || boss.hp <= 0) {
            if (slot.innerHTML !== '') slot.innerHTML = '';
            return;
        }

        const pct = Math.max(0, Math.min(100, (boss.hp / boss.maxHp) * 100));
        const nameText = t(boss.nameKey);
        const enragedBadge = boss.enraged ? `<span class="bb-boss-enraged">${t('hud.bossEnraged')}</span>` : '';
        slot.innerHTML = `
            <div class="bb-boss-card">
                <div class="bb-boss-head">
                    <span class="bb-boss-name">${t('hud.bossBadge')} • ${nameText} ${enragedBadge}</span>
                    <span class="bb-boss-hp">${Math.ceil(boss.hp)} / ${boss.maxHp}</span>
                </div>
                <div class="bb-bar-track bb-boss-track">
                    <div class="bb-bar-fill bb-boss-fill" style="width:${pct.toFixed(1)}%"></div>
                </div>
            </div>
        `;
    }

    /**
     * First-run tutorial tip (top centre). Pass null to hide it. Re-renders only when the step,
     * progress or language changes, so it is safe to call every frame.
     */
    public updateCoachTip(step: CoachStep | null, onSkip: () => void, progress?: { done: number; total: number }): void {
        const slot = this.root.querySelector<HTMLElement>('#hud-coach-slot');
        if (!slot) return;
        const prog = progress ? `${progress.done}/${progress.total}` : '';
        const key = step ? `${step}|${prog}|${I18nManager.getInstance().getLocale()}` : '';
        if (slot.dataset.key === key) return;
        slot.dataset.key = key;
        if (!step) {
            slot.innerHTML = '';
            return;
        }
        slot.innerHTML = `
            <div class="bb-coach-card">
                <span class="bb-coach-title">${t('coach.title')}${prog ? `<span class="bb-coach-prog">${prog}</span>` : ''}</span>
                <span class="bb-coach-text">${t(`coach.${step}` as TranslationKey)}</span>
                <button class="bb-coach-skip" type="button">${t('coach.skip')}</button>
            </div>
        `;
        slot.querySelector('.bb-coach-skip')?.addEventListener('click', (e) => {
            e.stopPropagation();
            onSkip();
        });
    }

    /** Short toast when the tutorial has been completed */
    public showTutorialDoneToast(): void {
        this.activeToastEnemy = null;
        this.activeToastAffixes = null;
        this.activeToastEvolution = null;
        const slot = document.getElementById('hud-toast-slot');
        if (slot) {
            slot.innerHTML = `
                <div class="bb-discovery-toast bb-evolution-toast">
                    <div class="bb-discovery-head">
                        <span class="bb-badge bb-badge-mint">${t('tutorial.doneBadge')}</span>
                    </div>
                    <div class="bb-discovery-tip">${t('tutorial.doneText')}</div>
                </div>
            `;
        }
        if (this.toastTimerId !== null) window.clearTimeout(this.toastTimerId);
        this.toastTimerId = window.setTimeout(() => {
            this.toastTimerId = null;
            const s2 = document.getElementById('hud-toast-slot');
            if (s2) s2.innerHTML = '';
        }, 6000);
    }

    public showEnemyDiscoveryToast(type: EnemyType): void {
        const tipKey = DISCOVERY_ENEMY_TIPS[type];
        if (!tipKey) return;
        this.activeToastEvolution = null;
        this.activeToastEnemy = type;
        this.renderEnemyToast(type);

        if (this.toastTimerId !== null) {
            window.clearTimeout(this.toastTimerId);
        }
        this.toastTimerId = window.setTimeout(() => {
            this.activeToastEnemy = null;
            this.activeToastAffixes = null;
        this.activeToastAffixes = null;
            this.toastTimerId = null;
            const slot = document.getElementById('hud-toast-slot');
            if (slot) slot.innerHTML = '';
        }, 4000);
    }

    /**
     * First sighting of one or more elite affixes: name + what it does, with the same pip colour as in the world.
     * Elites often arrive together, so while one affix tip is up, newer ones wait their turn instead of replacing it.
     */
    public showAffixDiscoveryToast(affixes: EliteAffix[]): void {
        if (affixes.length === 0) return;
        if (this.activeToastAffixes && this.toastTimerId !== null) {
            this.pendingAffixToasts.push([...affixes]);
            return;
        }
        this.activeToastEvolution = null;
        this.activeToastEnemy = null;
        this.activeToastAffixes = [...affixes];
        this.renderAffixToast(this.activeToastAffixes);

        if (this.toastTimerId !== null) {
            window.clearTimeout(this.toastTimerId);
        }
        this.toastTimerId = window.setTimeout(() => {
            this.activeToastAffixes = null;
            this.toastTimerId = null;
            const slot = document.getElementById('hud-toast-slot');
            if (slot) slot.innerHTML = '';
            const next = this.pendingAffixToasts.shift();
            if (next) this.showAffixDiscoveryToast(next);
        }, 4000 + 1500 * (affixes.length - 1));
    }

    private renderAffixToast(affixes: EliteAffix[]): void {
        const slot = document.getElementById('hud-toast-slot');
        if (!slot) return;
        const rows = affixes
            .map((a) => {
                const def = ELITE_AFFIX_DEFS[a];
                const hex = `#${def.color.toString(16).padStart(6, '0')}`;
                return `
                <div class="bb-affix-row">
                    <span class="bb-affix-dot" style="background:${hex}"></span>
                    <span class="bb-discovery-name">${t(def.nameKey)}</span>
                </div>
                <div class="bb-discovery-tip">${t(def.tipKey)}</div>`;
            })
            .join('');
        slot.innerHTML = `
            <div class="bb-discovery-toast">
                <div class="bb-discovery-head"><span class="bb-badge bb-badge-coral">${t('hud.newAffixBadge')}</span></div>
                ${rows}
            </div>`;
    }

    public showEvolutionToast(evo: CardEvolutionDef): void {
        this.activeToastEnemy = null;
        this.activeToastAffixes = null;
        this.activeToastEvolution = evo;
        this.renderEvolutionToast(evo);

        if (this.toastTimerId !== null) {
            window.clearTimeout(this.toastTimerId);
        }
        this.toastTimerId = window.setTimeout(() => {
            this.activeToastEvolution = null;
            this.toastTimerId = null;
            const slot = document.getElementById('hud-toast-slot');
            if (slot) slot.innerHTML = '';
        }, 5000);
    }

    /** Chapter cleared (every Boss wave): short celebratory toast with the gold bonus. */
    public showChapterToast(chapter: number, gold: number): void {
        this.activeToastEnemy = null;
        this.activeToastAffixes = null;
        this.activeToastEvolution = null;
        const slot = document.getElementById('hud-toast-slot');
        if (slot) {
            slot.innerHTML = `
                <div class="bb-discovery-toast bb-evolution-toast">
                    <div class="bb-discovery-head">
                        <span class="bb-badge bb-badge-gold">${t('hud.chapterBadge', { chapter })}</span>
                    </div>
                    <div class="bb-discovery-tip">${t('hud.chapterReward', { gold })}</div>
                </div>
            `;
        }
        if (this.toastTimerId !== null) {
            window.clearTimeout(this.toastTimerId);
        }
        this.toastTimerId = window.setTimeout(() => {
            this.toastTimerId = null;
            const s = document.getElementById('hud-toast-slot');
            if (s) s.innerHTML = '';
        }, 4000);
    }

    /** Urgent directional / tactical alert toast (e.g. Wave 4 first west-side assault). */
    public showWarningToast(badge: string, body: string): void {
        this.activeToastEnemy = null;
        this.activeToastAffixes = null;
        this.activeToastEvolution = null;
        const slot = document.getElementById('hud-toast-slot');
        if (slot) {
            slot.innerHTML = `
                <div class="bb-discovery-toast">
                    <div class="bb-discovery-head">
                        <span class="bb-badge bb-badge-coral">${badge}</span>
                    </div>
                    <div class="bb-discovery-tip">${body}</div>
                </div>
            `;
        }
        if (this.toastTimerId !== null) window.clearTimeout(this.toastTimerId);
        this.toastTimerId = window.setTimeout(() => {
            this.toastTimerId = null;
            const s2 = document.getElementById('hud-toast-slot');
            if (s2) s2.innerHTML = '';
        }, 5500);
    }

    private renderEvolutionToast(evo: CardEvolutionDef): void {
        const slot = document.getElementById('hud-toast-slot');
        if (!slot) return;
        slot.innerHTML = `
            <div class="bb-discovery-toast bb-evolution-toast">
                <div class="bb-discovery-head">
                    <span class="bb-badge bb-badge-gold">${t('hud.evolutionBadge')}</span>
                    <span class="bb-discovery-name">✦ ${t(evo.titleKey)}</span>
                </div>
                <div class="bb-discovery-tip">${t(evo.descKey)}</div>
            </div>
        `;
    }

    private renderEnemyToast(type: EnemyType): void {
        const slot = document.getElementById('hud-toast-slot');
        const tipKey = DISCOVERY_ENEMY_TIPS[type];
        if (!slot || !tipKey) return;
        const name = t(ENEMY_CONFIGS[type].nameKey);
        slot.innerHTML = `
            <div class="bb-discovery-toast">
                <div class="bb-discovery-head">
                    <span class="bb-badge bb-badge-coral">${t('hud.newEnemyBadge')}</span>
                    <span class="bb-discovery-name">${name}</span>
                </div>
                <div class="bb-discovery-tip">${t(tipKey)}</div>
            </div>
        `;
    }

    private pulseHudPill(el: Element | null): void {
        if (!el) return;
        el.classList.remove('bb-pill-pop');
        void (el as HTMLElement).offsetWidth;
        el.classList.add('bb-pill-pop');
    }

    public updateGameHud(runState: RunState, citadelHp: number, citadelMaxHp: number, wave: WaveHudSnapshot): void {
        const goldEl = document.getElementById('hud-gold');
        const lvEl = document.getElementById('hud-level');
        const xpFill = document.getElementById('hud-xp-fill');
        const coreEl = document.getElementById('hud-core-hp');
        const overdrivePill = document.getElementById('hud-overdrive-pill');
        const overdriveText = document.getElementById('hud-overdrive-text');
        const buildBtn = document.getElementById('hud-build');
        const waveTitle = document.getElementById('hud-wave-title');
        const waveSub = document.getElementById('hud-wave-sub');
        const waveFill = document.getElementById('hud-wave-fill');
        const nextBtn = document.getElementById('hud-next-wave') as HTMLButtonElement | null;

        if (goldEl) {
            goldEl.textContent = String(runState.gold);
            if (this.lastHudGold >= 0 && runState.gold > this.lastHudGold) {
                this.pulseHudPill(goldEl.closest('.bb-pill'));
            }
            this.lastHudGold = runState.gold;
        }
        if (lvEl) {
            lvEl.textContent = t('common.lvUpper', { lv: runState.level });
            if (this.lastHudLevel >= 0 && runState.level > this.lastHudLevel) {
                this.pulseHudPill(lvEl.closest('.bb-pill'));
            }
            this.lastHudLevel = runState.level;
        }
        if (xpFill) xpFill.style.width = `${Math.min(100, (runState.xp / runState.xpToNext) * 100)}%`;
        if (coreEl) coreEl.textContent = `${Math.ceil(citadelHp)}/${citadelMaxHp}`;
        if (buildBtn) {
            // the deck button only shows a count; evolutions add a ✦ mark (this runs every frame, so diff first)
            const evoCount = runState.unlockedEvolutions.size;
            const countText = `${runState.getTotalPickedCards()}${evoCount > 0 ? ` ✦${evoCount}` : ''}`;
            const countEl = buildBtn.querySelector('.bb-hud-count');
            if (countEl && countEl.textContent !== countText) countEl.textContent = countText;
        }
        if (overdrivePill && overdriveText) {
            if (runState.overdriveTimer > 0) {
                overdrivePill.style.display = 'inline-flex';
                overdriveText.textContent = t('hud.overdriveBadge', { sec: Math.ceil(runState.overdriveTimer) });
            } else {
                overdrivePill.style.display = 'none';
            }
        }
        const formatDir = (dir: WaveDirectionSummary): string => {
            if (dir === 'left') return t('hud.nextDir.left');
            if (dir === 'right') return t('hud.nextDir.right');
            return t('hud.nextDir.both');
        };

        if (wave.isWaveActive) {
            if (waveTitle) {
                waveTitle.textContent =
                    wave.wave <= BALANCE.victoryWave
                        ? t('hud.waveGoalTitle', { wave: wave.wave, goal: BALANCE.victoryWave })
                        : t('hud.waveTitle', { wave: wave.wave });
            }
            if (waveSub) {
                const baseSub = t('hud.waveActiveSub', {
                    count: wave.remaining,
                    dir: formatDir(wave.activeDirection),
                });
                waveSub.textContent = wave.isBossWave ? `${baseSub} • ${t('hud.bossWaveTag')}` : baseSub;
            }
            if (waveFill) {
                waveFill.style.width = `${Math.min(100, (wave.remaining / wave.total) * 100)}%`;
                waveFill.classList.remove('bb-wave-fill-prep');
            }
            if (nextBtn) {
                nextBtn.style.display = 'none';
            }
        } else {
            const nextNum = runState.wave + 1;
            if (waveTitle) {
                waveTitle.textContent =
                    nextNum <= BALANCE.victoryWave
                        ? t('hud.waveNextGoalTitle', { wave: nextNum, goal: BALANCE.victoryWave })
                        : t('hud.waveNextTitle', { wave: nextNum });
            }
            if (waveSub) {
                const baseSub = t('hud.waveStartsIn', {
                    sec: Math.ceil(wave.intermissionTimer),
                    dir: formatDir(wave.nextDirection),
                });
                waveSub.textContent = wave.nextIsBossWave ? `${baseSub} • ${t('hud.bossWaveTag')}` : baseSub;
            }
            if (waveFill) {
                waveFill.style.width = `${Math.min(100, (wave.intermissionTimer / 14) * 100)}%`;
                waveFill.classList.add('bb-wave-fill-prep');
            }
            if (nextBtn) {
                nextBtn.style.display = 'inline-flex';
                nextBtn.textContent =
                    wave.earlyBonusGold > 0
                        ? t('hud.nextWaveBonusBtn', { bonus: wave.earlyBonusGold })
                        : t('hud.nextWaveBtn');
            }
        }
    }

    public updateContextPanel(context: InteractionContext | null): void {
        const dock = document.getElementById('hud-context-dock');
        if (!dock) return;

        if (!context) {
            this.currentContext = null;
            if (this.lastContextKey !== '') {
                this.lastContextKey = '';
                dock.innerHTML = '';
            }
            return;
        }

        // Click handlers always read the latest context, so in-place patched buttons run fresh actions.
        this.currentContext = context;

        // Rebuild the DOM only when the panel's structure changes (other structure, other mode, actions
        // added/removed). Gold, HP, costs and affordability change every frame in combat; rebuilding for
        // those would swap the button out between mousedown and mouseup and swallow the click.
        const structureKey = `${context.key}|${context.actions.map((a) => a.id).join(',')}`;
        if (structureKey === this.lastContextKey) {
            this.patchContextPanel(dock, context);
            return;
        }
        this.lastContextKey = structureKey;

        dock.innerHTML = `
            <div class="bb-context-card">
                <div class="bb-context-header">
                    <span class="bb-context-title">${context.title}</span>
                    <span class="bb-context-sub">${context.subtitle}</span>
                </div>
                <div class="bb-context-actions">
                    ${context.actions
                        .map((a, idx) => {
                            const enabled = a.canAfford && !a.disabledReason;
                            return `
                        <button class="${this.actionButtonClass(a)}"
                                data-idx="${idx}" ${enabled ? '' : 'disabled'}>
                            <span class="bb-key-cap">${a.hotkey}</span>
                            <span class="bb-action-label">${a.label}</span>
                            <span class="bb-action-cost">${this.actionCostText(a)}</span>
                        </button>
                    `;
                        })
                        .join('')}
                </div>
            </div>
        `;

        dock.querySelectorAll('.bb-action-btn').forEach((btn) => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const idx = Number((btn as HTMLElement).dataset.idx);
                const act = this.currentContext?.actions[idx];
                if (act && act.canAfford && !act.disabledReason) {
                    act.execute();
                }
            });
        });
    }

    private actionButtonClass(a: InteractionAction): string {
        const enabled = a.canAfford && !a.disabledReason;
        return `bb-action-btn bb-accent-${a.accent} ${enabled ? '' : 'is-disabled'}`;
    }

    private actionCostText(a: InteractionAction): string {
        return a.disabledReason ? a.disabledReason : (a.costLabel ?? `${a.cost}g`);
    }

    /** Updates text and enabled state of an already-rendered context panel without replacing any element. */
    private patchContextPanel(dock: HTMLElement, context: InteractionContext): void {
        const setText = (el: Element | null, text: string) => {
            if (el && el.textContent !== text) el.textContent = text;
        };
        setText(dock.querySelector('.bb-context-title'), context.title);
        setText(dock.querySelector('.bb-context-sub'), context.subtitle);

        const buttons = dock.querySelectorAll<HTMLButtonElement>('.bb-action-btn');
        context.actions.forEach((a, idx) => {
            const btn = buttons[idx];
            if (!btn) return;
            const enabled = a.canAfford && !a.disabledReason;
            const cls = this.actionButtonClass(a);
            if (btn.className !== cls) btn.className = cls;
            if (btn.disabled === enabled) btn.disabled = !enabled;
            setText(btn.querySelector('.bb-key-cap'), a.hotkey);
            setText(btn.querySelector('.bb-action-label'), a.label);
            setText(btn.querySelector('.bb-action-cost'), this.actionCostText(a));
        });
    }

    public showLevelUpModal(state: LevelUpModalState, handlers: LevelUpModalHandlers): void {
        const slot = document.getElementById('hud-modal-slot');
        if (!slot) return;

        const lockUntil = performance.now() + state.inputLockMs;
        const render = () => {
            const { badge, cards, runState, canReroll, rerollCost, freeRerollsLeft, banishesLeft, banishCost, canBanish } =
                state;
            const rerollLabel =
                freeRerollsLeft > 0
                    ? t('levelup.rerollFree', { count: freeRerollsLeft })
                    : t('levelup.rerollCost', { cost: rerollCost });
            const banishBtnLabel =
                banishCost > 0 ? t('levelup.banishBtnCost', { cost: banishCost }) : t('levelup.banishBtn');
            const banishCounterLabel =
                banishesLeft > 0
                    ? t('levelup.banishLeft', { count: banishesLeft, nextCost: 20 + runState.paidBanishesUsed * 20 })
                    : t('levelup.banishPaidHint', { cost: banishCost });

            // Only the first render after opening fades in; rerolls/banishes happen after the lock is over
            const lockMs = Math.max(0, lockUntil - performance.now());
            const totalOwned = runState.getTotalPickedCards();
            const ownedHtml =
                totalOwned > 0
                    ? `
                        <div class="bb-levelup-owned">
                            <span class="bb-owned-label">${t('levelup.ownedSummary', { count: totalOwned })}</span>
                            <div class="bb-owned-chips">
                                ${CARD_EVOLUTIONS.filter((evo) => runState.hasEvolution(evo.id))
                                    .map((evo) => `<span class="bb-strip-chip bb-strip-evo">✦ ${t(evo.titleKey)}</span>`)
                                    .join('')}
                                ${Array.from(runState.pickedCards.entries())
                                    .map(([id, n]) => {
                                        const c = LEVEL_UP_CARDS.find((item) => item.id === id);
                                        if (!c) return '';
                                        const suffix = c.maxStacks > 1 ? ` ${n}/${c.maxStacks}` : '';
                                        return `<span class="bb-strip-chip bb-strip-rarity-${c.rarity}">${t(c.titleKey)}${suffix}</span>`;
                                    })
                                    .join('')}
                            </div>
                        </div>
                    `
                    : '';

            slot.innerHTML = `
                <div class="bb-modal-backdrop">
                    <div class="bb-paper-card bb-levelup-card">
                        <div class="bb-badge bb-badge-mint">${badge}</div>
                        <h2 class="bb-modal-title">${t('levelup.title')}</h2>
                        <p class="bb-modal-sub">${t('levelup.subtitle')}</p>
                        ${state.tutorialHint ? `<p class="bb-tutorial-hint">${state.tutorialHint}</p>` : ''}
                        <div class="bb-choice-grid${lockMs > 0 ? ' is-entering' : ''}" style="--bb-enter-ms: ${lockMs}ms">
                            ${cards
                                .map((c, idx) => {
                                    const curStacks = runState.getCardStacks(c.id);
                                    const stackLabel =
                                        c.maxStacks === 1
                                            ? t('levelup.uniqueTag')
                                            : t('levelup.stackCount', { cur: curStacks + 1, max: c.maxStacks });
                                    const pendingEvo = runState.getPendingEvolutionForCard(c.id);
                                    return `
                                <div class="bb-choice-card bb-rarity-${c.rarity}" role="button" tabindex="0" data-choice="${idx}">
                                    ${cardArtHtml(badgeIdForTag(c.tagKeys[0]), runState.heroId)}
                                    <div class="bb-choice-top">
                                        <div class="bb-choice-top-left">
                                            ${badgeSvg(badgeIdForTag(c.tagKeys[0]))}
                                            <span class="bb-rarity-pill bb-rarity-pill-${c.rarity}">${t(`card.rarity.${c.rarity}`)}</span>
                                            <span class="bb-stack-pill">${stackLabel}</span>
                                        </div>
                                        <span class="bb-key-cap">${idx + 1}</span>
                                    </div>
                                    <div class="bb-choice-title">${t(c.titleKey)}</div>
                                    <div class="bb-choice-tags">
                                        ${c.tagKeys.map((tk) => `<span class="bb-tag-chip">${t(tk)}</span>`).join('')}
                                    </div>
                                    ${pendingEvo ? `<div class="bb-evo-hint">${badgeSvg('evolution', 18)}${t('levelup.evolvesHint', { name: t(pendingEvo.titleKey) })}</div>` : ''}
                                    <div class="bb-choice-desc">${t(c.descKey, runState.getCardDescParams())}</div>
                                    <div class="bb-choice-footer">
                                        <button type="button" class="bb-banish-btn" data-banish="${idx}" ${canBanish ? '' : 'disabled'}>
                                            ${banishBtnLabel}
                                        </button>
                                    </div>
                                </div>
                            `;
                                })
                                .join('')}
                        </div>
                        <div class="bb-levelup-footer">
                            <span class="bb-banish-counter">${banishCounterLabel}</span>
                            <button type="button" class="bb-btn bb-btn-gold bb-btn-sm" data-action="reroll" ${canReroll ? '' : 'disabled'}>
                                ${rerollLabel}
                            </button>
                        </div>
                        ${ownedHtml}
                    </div>
                </div>
            `;

            slot.querySelectorAll('.bb-choice-card').forEach((cardEl) => {
                cardEl.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const idx = Number((cardEl as HTMLElement).dataset.choice);
                    if (cards[idx]) handlers.onPick(cards[idx]);
                });
            });

            slot.querySelectorAll('.bb-banish-btn').forEach((btn) => {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const idx = Number((btn as HTMLElement).dataset.banish);
                    if (Number.isInteger(idx)) handlers.onBanish(idx);
                });
            });

            slot.querySelector('[data-action="reroll"]')?.addEventListener('click', (e) => {
                e.stopPropagation();
                handlers.onReroll();
            });
        };

        this.activeModalRerender = render;
        render();
        if (state.inputLockMs > 0) {
            window.setTimeout(() => {
                slot.querySelector('.bb-choice-grid.is-entering')?.classList.remove('is-entering');
            }, state.inputLockMs);
        }
    }

    public showBuildModal(runState: RunState, heroHp: number, onClose: () => void): void {
        const slot = document.getElementById('hud-modal-slot');
        if (!slot) return;

        const render = () => {
            const heroDmg = runState.getHeroDamage();
            const heroRate = (1 / runState.getHeroFireInterval()).toFixed(2);
            const heroMaxHp = runState.getHeroMaxHp();
            const heroSpeed = Math.round(runState.getHeroSpeed());
            const turretDmgPct = Math.round(runState.getEffectiveTurretDamageMult() * 100);
            const turretRatePct = Math.round(runState.getEffectiveTurretFireRateMult() * 100);

            const pickedEntries = Array.from(runState.pickedCards.entries());
            const banishedIds = Array.from(runState.banishedCardIds);
            const statusChips: string[] = [];
            if (this.hudHeat > 0) {
                statusChips.push(`<span class="bb-pill bb-pill-heat">${t('hud.heatPill', { level: this.hudHeat })}</span>`);
            }
            if (runState.hasLoneHero) {
                statusChips.push(`<span class="bb-pill bb-pill-lone">${t('hud.loneHeroBadge', { pct: runState.getLoneHeroDamageBonusPct() })}</span>`);
            }
            if (runState.hasGoldenBastion) {
                statusChips.push(`<span class="bb-pill bb-pill-lone">${t('hud.goldenBastionBadge', { pct: runState.getGoldenBastionBonusPct() })}</span>`);
            }

            slot.innerHTML = `
                <div class="bb-modal-backdrop" data-action="backdrop">
                    <div class="bb-paper-card bb-build-modal">
                        <div class="bb-build-modal-head">
                            <div>
                                <div class="bb-badge bb-badge-sage">${t('build.badge')}</div>
                                <h2 class="bb-modal-title">${t('build.title')}</h2>
                                <p class="bb-modal-sub">${t('build.subtitle')}</p>
                            </div>
                            <button type="button" class="bb-btn bb-btn-primary bb-btn-sm" data-action="close">${t('build.close')}</button>
                        </div>

                        <div class="bb-section-title">${t('build.statsHeader')}</div>
                        ${statusChips.length > 0 ? `<div class="bb-build-status">${statusChips.join('')}</div>` : ''}
                        <div class="bb-build-stats-grid">
                            <div class="bb-stat-pill">
                                <span class="bb-stat-label">${t('build.statHeroDmg')}</span>
                                <span class="bb-stat-val">${heroDmg}</span>
                            </div>
                            <div class="bb-stat-pill">
                                <span class="bb-stat-label">${t('build.statHeroRate')}</span>
                                <span class="bb-stat-val">${heroRate}/s</span>
                            </div>
                            <div class="bb-stat-pill">
                                <span class="bb-stat-label">${t('build.statHeroHp')}</span>
                                <span class="bb-stat-val">${Math.ceil(heroHp)}/${heroMaxHp}</span>
                            </div>
                            <div class="bb-stat-pill">
                                <span class="bb-stat-label">${t('build.statHeroSpeed')}</span>
                                <span class="bb-stat-val">${heroSpeed}</span>
                            </div>
                            <div class="bb-stat-pill">
                                <span class="bb-stat-label">${t('build.statTurretDmg')}</span>
                                <span class="bb-stat-val">${turretDmgPct}%</span>
                            </div>
                            <div class="bb-stat-pill">
                                <span class="bb-stat-label">${t('build.statTurretRate')}</span>
                                <span class="bb-stat-val">${turretRatePct}%</span>
                            </div>
                        </div>

                        ${this.renderDamageBreakdown(runState.damageBySource, true)}

                        <div class="bb-section-title">${t('build.evolutionsHeader')}</div>
                        <div class="bb-evo-grid">
                            ${evolutionsForHero(runState.heroId).map((evo) => {
                                const unlocked = runState.hasEvolution(evo.id);
                                const [idA, idB] = evo.requires;
                                const cardA = LEVEL_UP_CARDS.find((c) => c.id === idA);
                                const cardB = LEVEL_UP_CARDS.find((c) => c.id === idB);
                                const hasA = runState.getCardStacks(idA) > 0;
                                const hasB = runState.getCardStacks(idB) > 0;
                                const labelA = cardA ? `${hasA ? '✓ ' : ''}${t(cardA.titleKey)}` : idA;
                                const labelB = cardB ? `${hasB ? '✓ ' : ''}${t(cardB.titleKey)}` : idB;
                                return `
                                    <div class="bb-evo-card ${unlocked ? 'is-unlocked' : ''}">
                                        <div class="bb-evo-card-head">
                                            <span class="bb-evo-card-title">✦ ${t(evo.titleKey)}</span>
                                            ${unlocked ? `<span class="bb-badge bb-badge-gold">${t('build.evoUnlocked')}</span>` : `<span class="bb-stack-pill">${(hasA ? 1 : 0) + (hasB ? 1 : 0)}/2</span>`}
                                        </div>
                                        <div class="bb-evo-req">${t('build.evoRequires', { a: labelA, b: labelB })}</div>
                                        <div class="bb-evo-desc">${t(evo.descKey)}</div>
                                    </div>
                                `;
                            }).join('')}
                        </div>

                        <div class="bb-section-title">${t('build.cardsHeader', { count: runState.getTotalPickedCards() })}</div>
                        ${
                            pickedEntries.length === 0
                                ? `<div class="bb-build-empty">${t('build.cardsEmpty')}</div>`
                                : `<div class="bb-deck-grid">
                                    ${pickedEntries
                                        .map(([cardId, stacks]) => {
                                            const card = LEVEL_UP_CARDS.find((c) => c.id === cardId);
                                            if (!card) return '';
                                            const maxed = stacks >= card.maxStacks;
                                            const stackText =
                                                card.maxStacks === 1
                                                    ? t('levelup.uniqueTag')
                                                    : maxed
                                                      ? `${stacks}/${card.maxStacks} • ${t('common.maxTag')}`
                                                      : `${stacks}/${card.maxStacks}`;
                                            return `
                                                <div class="bb-deck-item bb-deck-rarity-${card.rarity}">
                                                    <div class="bb-deck-head">
                                                        <span class="bb-deck-name">${t(card.titleKey)}</span>
                                                        <span class="bb-stack-pill">${stackText}</span>
                                                    </div>
                                                    <div class="bb-deck-desc">${t(card.descKey, runState.getCardDescParams())}</div>
                                                </div>
                                            `;
                                        })
                                        .join('')}
                                </div>`
                        }

                        <div class="bb-section-title" style="margin-top:14px">${t('build.banishedHeader', { count: banishedIds.length })}</div>
                        ${
                            banishedIds.length === 0
                                ? `<div class="bb-build-empty">${t('build.banishedEmpty')}</div>`
                                : `<div class="bb-owned-chips">
                                    ${banishedIds
                                        .map((id) => {
                                            const card = LEVEL_UP_CARDS.find((c) => c.id === id);
                                            return `<span class="bb-banished-chip">${card ? t(card.titleKey) : id}</span>`;
                                        })
                                        .join('')}
                                </div>`
                        }
                    </div>
                </div>
            `;

            slot.querySelector('[data-action="close"]')?.addEventListener('click', (e) => {
                e.stopPropagation();
                onClose();
            });
            slot.querySelector('[data-action="backdrop"]')?.addEventListener('click', (e) => {
                if (e.target === e.currentTarget) {
                    e.stopPropagation();
                    onClose();
                }
            });
        };

        this.activeModalRerender = render;
        render();
    }

    /**
     * Pause menu. "End run", "Main menu" (settle & exit) and "Restart" each ask for confirmation first
     * so a run is never ended or reset by accident.
     */
    public showPauseModal(
        onResume: () => void,
        onEndRun: () => void,
        onMainMenu: () => void,
        onRestart: () => void,
        onToggleLocale: () => void,
        getQuitPreview: () => QuitPreview,
        sound?: { isMuted: () => boolean; onToggleMute: () => boolean }
    ): void {
        const slot = document.getElementById('hud-modal-slot');
        if (!slot) return;
        let confirmMode: null | 'end' | 'menu' | 'restart' = null;

        const renderConfirm = () => {
            const p = getQuitPreview();
            const isRestart = confirmMode === 'restart';
            const isMenu = confirmMode === 'menu';
            const badge = isRestart
                ? t('pause.restartConfirmBadge')
                : isMenu
                  ? t('pause.menuConfirmBadge')
                  : t('pause.confirmBadge');
            const title = isRestart
                ? t('pause.restartConfirmTitle')
                : isMenu
                  ? t('pause.menuConfirmTitle')
                  : t('pause.confirmTitle');
            const body = isRestart
                ? t('pause.restartConfirmBody')
                : isMenu
                  ? t('pause.menuConfirmBody', { wave: p.waveReached, gold: p.bankedAdded })
                  : t('pause.confirmBody', { wave: p.waveReached, gold: p.bankedAdded });
            const confirmLabel = isRestart
                ? t('pause.restartConfirmAction')
                : isMenu
                  ? t('pause.menuConfirmAction')
                  : t('pause.confirmEnd');
            const showNewBest = !isRestart && p.waveReached > p.bestWave;

            slot.innerHTML = `
                <div class="bb-modal-backdrop">
                    <div class="bb-paper-card bb-pause-card">
                        <div class="bb-badge bb-badge-coral">${badge}</div>
                        <h2 class="bb-modal-title">${title}</h2>
                        <p class="bb-modal-sub">${body}</p>
                        ${showNewBest ? `<p class="bb-modal-sub bb-gold-text">${t('pause.confirmNewBest', { wave: p.waveReached })}</p>` : ''}
                        <div class="bb-pause-actions">
                            <button class="bb-btn bb-btn-primary" data-action="back">${t('pause.confirmBack')}</button>
                            <button class="bb-btn ${isRestart ? 'bb-btn-slate' : 'bb-btn-gold'}" data-action="confirm">${confirmLabel}</button>
                        </div>
                    </div>
                </div>
            `;
            slot.querySelector('[data-action="back"]')?.addEventListener('click', (e) => {
                e.stopPropagation();
                confirmMode = null;
                render();
            });
            slot.querySelector('[data-action="confirm"]')?.addEventListener('click', (e) => {
                e.stopPropagation();
                if (confirmMode === 'restart') onRestart();
                else if (confirmMode === 'menu') onMainMenu();
                else onEndRun();
            });
        };

        const render = () => {
            if (confirmMode) {
                renderConfirm();
                return;
            }
            slot.innerHTML = `
                <div class="bb-modal-backdrop">
                    <div class="bb-paper-card bb-pause-card">
                        <div class="bb-badge bb-badge-slate">${t('pause.badge')}</div>
                        <h2 class="bb-modal-title">${t('pause.title')}</h2>
                        <p class="bb-modal-sub">${t('pause.subtitle')}</p>
                        <div class="bb-pause-actions">
                            <button class="bb-btn bb-btn-primary" data-action="resume">${t('pause.resume')}</button>
                            <button class="bb-btn bb-btn-ghost" data-action="settings">${t('settings.open')}</button>
                            <button class="bb-btn bb-btn-ghost" data-action="lang">${t('lang.toggle')}</button>
                            ${sound ? `<button class="bb-btn bb-btn-ghost bb-btn-ico" data-action="mute">${HUD_ICONS.sound}<span>${sound.isMuted() ? t('pause.soundOff') : t('pause.soundOn')}</span></button>` : ''}
                            <button class="bb-btn bb-btn-gold" data-action="endrun">${t('pause.endRun')}</button>
                            <button class="bb-btn bb-btn-ghost" data-action="mainmenu">${t('pause.mainMenu')}</button>
                            <button class="bb-btn bb-btn-ghost" data-action="restart">${t('pause.restart')}</button>
                            ${runLogExportButton()}
                        </div>
                    </div>
                </div>
            `;

            slot.querySelector('[data-action="resume"]')?.addEventListener('click', (e) => {
                e.stopPropagation();
                onResume();
            });
            slot.querySelector('[data-action="endrun"]')?.addEventListener('click', (e) => {
                e.stopPropagation();
                confirmMode = 'end';
                render();
            });
            slot.querySelector('[data-action="mainmenu"]')?.addEventListener('click', (e) => {
                e.stopPropagation();
                confirmMode = 'menu';
                render();
            });
            slot.querySelector('[data-action="restart"]')?.addEventListener('click', (e) => {
                e.stopPropagation();
                confirmMode = 'restart';
                render();
            });
            slot.querySelector('[data-action="lang"]')?.addEventListener('click', (e) => {
                e.stopPropagation();
                onToggleLocale();
            });
            slot.querySelector('[data-action="settings"]')?.addEventListener('click', (e) => {
                e.stopPropagation();
                openSettingsPanel(slot);
            });
            slot.querySelector('[data-action="mute"]')?.addEventListener('click', (e) => {
                e.stopPropagation();
                sound?.onToggleMute();
                render();
            });
            bindRunLogExport(slot);
        };

        this.activeModalRerender = render;
        render();
    }

    /** True while the Citadel has an active Second-Wind rewarded ad option (used by Game Over/Revive UI). */
    public showReviveModal(
        onWatchAd: (handlers: { onUnavailable: () => void }) => void,
        onDecline: () => void
    ): void {
        const slot = document.getElementById('hud-modal-slot');
        if (!slot) return;
        let loading = false;
        let unavailable = false;

        const render = () => {
            slot.innerHTML = `
                <div class="bb-modal-backdrop">
                    <div class="bb-paper-card bb-pause-card bb-revive-card" role="dialog" aria-label="${t('revive.title')}">
                        <div class="bb-badge bb-badge-gold">${t('revive.badge')}</div>
                        <h2 class="bb-modal-title">${t('revive.title')}</h2>
                        <p class="bb-modal-sub">${t('revive.desc')}</p>
                        ${unavailable ? `<p class="bb-ad-note">${t('ad.unavailable')}</p>` : ''}
                        <div class="bb-pause-actions">
                            <button class="bb-btn bb-btn-gold bb-btn-lg" type="button" data-action="revive-ad" ${loading ? 'disabled' : ''}>
                                ${loading ? t('ad.loading') : t('revive.watch')}
                            </button>
                            <button class="bb-btn bb-btn-ghost" type="button" data-action="revive-decline" ${loading ? 'disabled' : ''}>
                                ${t('revive.decline')}
                            </button>
                        </div>
                    </div>
                </div>
            `;
            slot.querySelector('[data-action="revive-ad"]')?.addEventListener('click', (e) => {
                e.stopPropagation();
                if (loading) return;
                loading = true;
                unavailable = false;
                render();
                onWatchAd({
                    onUnavailable: () => {
                        loading = false;
                        unavailable = true;
                        render();
                    },
                });
            });
            slot.querySelector('[data-action="revive-decline"]')?.addEventListener('click', (e) => {
                e.stopPropagation();
                if (loading) return;
                onDecline();
            });
        };

        this.activeModalRerender = render;
        render();
    }

    public showGameOverModal(
        stats: SettlementStats,
        onPlayAgain: () => void,
        onMainMenu: () => void,
        onContinueEndless?: () => void,
        onDoubleGold?: (onDone: (extraGold: number) => void, onUnavailable: () => void) => void
    ): void {
        const slot = document.getElementById('hud-modal-slot');
        if (!slot) return;
        const metaMgr = MetaSaveManager.getInstance();
        const isVictory = stats.victoryBonus !== undefined;
        const baseBonus = stats.bankedAdded;
        let doubledExtra = 0;
        let adLoading = false;
        let adUnavailable = false;
        let unlockedHeroMsg: HeroId | null = null;

        const renderHeroGoal = (meta: MetaSaveData): string => {
            if (unlockedHeroMsg) {
                const uDef = HERO_DEFS[unlockedHeroMsg];
                return `
                    <div class="bb-hero-goal is-unlocked">
                        <div class="bb-hero-goal-portrait">${heroSpriteHtml(unlockedHeroMsg, 44)}</div>
                        <div class="bb-hero-goal-body">
                            <span class="bb-badge bb-badge-mint">${t('gameover.nextHero')}</span>
                            <div class="bb-hero-goal-title">${t('gameover.heroUnlocked', { name: t(uDef.nameKey) })}</div>
                        </div>
                    </div>
                `;
            }
            const nextId = HERO_ORDER.find((id) => !meta.heroesUnlocked.includes(id));
            if (!nextId) return '';
            const def = HERO_DEFS[nextId];
            const pct = Math.min(100, Math.round((meta.bankedGold / def.unlockCost) * 100));
            const left = Math.max(0, def.unlockCost - meta.bankedGold);
            const ready = left === 0;
            return `
                <div class="bb-hero-goal">
                    <div class="bb-hero-goal-portrait">${heroSpriteHtml(nextId, 44)}</div>
                    <div class="bb-hero-goal-body">
                        <div class="bb-hero-goal-head">
                            <span class="bb-hero-goal-title">${t('gameover.nextHero')} · ${t(def.nameKey)}</span>
                            <span class="bb-hero-goal-prog">${Math.min(meta.bankedGold, def.unlockCost)}g / ${def.unlockCost}g</span>
                        </div>
                        <div class="bb-bar-track bb-hero-goal-track">
                            <div class="bb-bar-fill bb-hero-goal-fill" style="width:${pct}%"></div>
                        </div>
                    </div>
                    ${
                        ready
                            ? `<button class="bb-btn bb-btn-gold bb-btn-sm" type="button" data-action="unlock-next-hero" data-hero-id="${nextId}">${t('gameover.heroReady', { name: t(def.nameKey) })}</button>`
                            : `<span class="bb-hero-goal-left">${t('gameover.heroLeft', { gold: left })}</span>`
                    }
                </div>
            `;
        };

        const render = () => {
            const meta = metaMgr.getData();
            const daily = metaMgr.getDailyStatus();
            const showDoubleBanner = baseBonus > 0 && (Boolean(onDoubleGold) || doubledExtra > 0);
            const adBannerHtml = !showDoubleBanner
                ? ''
                : doubledExtra > 0
                  ? `<div class="bb-ad-banner is-claimed">
                        <span class="bb-ad-banner-text">${t('gameover.doubledDone', { gold: doubledExtra })}</span>
                    </div>`
                  : `<div class="bb-ad-banner">
                        <div class="bb-ad-banner-copy">
                            <span class="bb-ad-banner-text">${t('gameover.doublePrompt', { gold: baseBonus })}</span>
                            ${adUnavailable ? `<span class="bb-ad-note">${t('ad.unavailable')}</span>` : ''}
                        </div>
                        <button class="bb-btn bb-btn-gold bb-btn-sm" type="button" data-action="double-gold" ${adLoading ? 'disabled' : ''}>
                            ${adLoading ? t('ad.loading') : t('gameover.doubleBtn', { gold: baseBonus })}
                        </button>
                    </div>`;
            slot.innerHTML = `
                <div class="bb-modal-backdrop">
                    <div class="bb-paper-card bb-gameover-card">
                        ${
                            isVictory
                                ? `<div class="bb-badge bb-badge-mint">${t('victory.badge')}</div>
                        <h2 class="bb-modal-title">${t('victory.title', { goal: BALANCE.victoryWave })}</h2>`
                                : `<div class="bb-badge ${stats.quit ? 'bb-badge-slate' : 'bb-badge-coral'}">${stats.isNewBest ? t('gameover.newBest') : stats.quit ? t('gameover.quit') : t('gameover.fallen')}</div>
                        <h2 class="bb-modal-title">${t('gameover.title')}</h2>`
                        }
                        <div class="bb-stats-row">
                            <div class="bb-stat-pill">
                                <span class="bb-stat-label">${t('gameover.waveReached')}</span>
                                <span class="bb-stat-val">${stats.waveReached}</span>
                            </div>
                            <div class="bb-stat-pill">
                                <span class="bb-stat-label">${t('gameover.bestWave')}</span>
                                <span class="bb-stat-val">${meta.bestWave}</span>
                            </div>
                            <div class="bb-stat-pill">
                                <span class="bb-stat-label">${t('gameover.defeated')}</span>
                                <span class="bb-stat-val">${stats.kills}</span>
                            </div>
                            <div class="bb-stat-pill">
                                <span class="bb-stat-label">${t('gameover.bankedGold')}</span>
                                <span class="bb-stat-val bb-gold-text" data-gameover="banked-gold">${meta.bankedGold}g <small>(+${stats.bankedAdded}g)</small></span>
                            </div>
                            ${
                                stats.heat
                                    ? `<div class="bb-stat-pill">
                                <span class="bb-stat-label">${t('gameover.heat')}</span>
                                <span class="bb-stat-val">${stats.heat}</span>
                            </div>`
                                    : ''
                            }
                            ${
                                stats.heatUnlocked
                                    ? `<div class="bb-stat-pill bb-stat-pill-unlock">
                                <span class="bb-stat-label">${t('victory.heatUnlocked')}</span>
                                <span class="bb-stat-val">${stats.heatUnlocked}</span>
                            </div>`
                                    : ''
                            }
                            ${
                                isVictory
                                    ? `<div class="bb-stat-pill">
                                <span class="bb-stat-label">${t('victory.bonus')}</span>
                                <span class="bb-stat-val bb-gold-text">+${stats.victoryBonus}g</span>
                            </div>`
                                    : ''
                            }
                        </div>

                        ${adBannerHtml}
                        <div data-gameover="hero-goal-slot">${renderHeroGoal(meta)}</div>
                        ${stats.damageBySource ? this.renderDamageBreakdown(stats.damageBySource, false) : ''}

                        <div class="bb-section-title">${t('gameover.upgradeTalents')}</div>
                        <div class="bb-meta-grid">
                            ${this.renderMetaUpgradeCards(meta, metaMgr)}
                        </div>

                        <div class="bb-gameover-daily-hint">${t('daily.tomorrowHint', { gold: daily.tomorrowReward })}</div>

                        <div class="bb-gameover-footer">
                            ${runLogExportButton()}
                            <button class="bb-btn bb-btn-ghost" data-action="menu" ${adLoading ? 'disabled' : ''}>${t('gameover.mainMenu')}</button>
                            <button class="bb-btn ${isVictory ? 'bb-btn-ghost' : 'bb-btn-primary bb-btn-lg'}" data-action="again" ${adLoading ? 'disabled' : ''}>${t('gameover.playAgain')}</button>
                            ${
                                isVictory && onContinueEndless
                                    ? `<button class="bb-btn bb-btn-primary bb-btn-lg" data-action="continue" ${adLoading ? 'disabled' : ''}>${t('victory.continue')}</button>`
                                    : ''
                            }
                        </div>
                    </div>
                </div>
            `;

            bindRunLogExport(slot);
            slot.querySelector('[data-action="double-gold"]')?.addEventListener('click', (e) => {
                e.stopPropagation();
                if (!onDoubleGold || adLoading || doubledExtra > 0) return;
                adLoading = true;
                adUnavailable = false;
                render();
                onDoubleGold(
                    (extra) => {
                        adLoading = false;
                        doubledExtra = extra;
                        stats.bankedAdded += extra;
                        render();
                    },
                    () => {
                        adLoading = false;
                        adUnavailable = true;
                        render();
                    }
                );
            });
            slot.querySelector('[data-action="again"]')?.addEventListener('click', (e) => {
                e.stopPropagation();
                if (adLoading) return;
                onPlayAgain();
            });
            slot.querySelector('[data-action="continue"]')?.addEventListener('click', (e) => {
                e.stopPropagation();
                if (adLoading) return;
                onContinueEndless?.();
            });
            slot.querySelector('[data-action="menu"]')?.addEventListener('click', (e) => {
                e.stopPropagation();
                if (adLoading) return;
                onMainMenu();
            });
            const bindHeroGoalUnlock = () => {
                slot.querySelector<HTMLButtonElement>('[data-action="unlock-next-hero"]')?.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const id = (e.currentTarget as HTMLElement).dataset.heroId;
                    if (!isHeroId(id)) return;
                    if (metaMgr.unlockHero(id)) {
                        unlockedHeroMsg = id;
                        SoundSynth.getInstance().play('levelup');
                        refreshMeta();
                    }
                });
            };
            const refreshMeta = () => {
                const updated = metaMgr.getData();
                const goldEl = slot.querySelector<HTMLElement>('[data-gameover="banked-gold"]');
                if (goldEl) goldEl.innerHTML = `${updated.bankedGold}g <small>(+${stats.bankedAdded}g)</small>`;
                const goalSlot = slot.querySelector<HTMLElement>('[data-gameover="hero-goal-slot"]');
                if (goalSlot) {
                    goalSlot.innerHTML = renderHeroGoal(updated);
                    bindHeroGoalUnlock();
                }
                const gridEl = slot.querySelector<HTMLElement>('.bb-meta-grid');
                if (gridEl) {
                    gridEl.innerHTML = this.renderMetaUpgradeCards(updated, metaMgr);
                    this.bindMetaUpgradeButtons(metaMgr, refreshMeta, gridEl);
                }
            };
            bindHeroGoalUnlock();
            this.bindMetaUpgradeButtons(metaMgr, refreshMeta, slot);
        };

        this.activeModalRerender = render;
        render();
    }

    public hideModal(): void {
        this.activeModalRerender = null;
        const slot = document.getElementById('hud-modal-slot');
        if (slot) slot.innerHTML = '';
    }

    /** Morandi paper-cut stacked damage bar + MVP badge, shared by the Build (B) and Settlement modals. */
    private renderDamageBreakdown(totals: DamageTotals, showEmpty: boolean): string {
        const bd = buildDamageBreakdown(totals);
        if (bd.total <= 0) {
            if (!showEmpty) return '';
            return `
                <div class="bb-dmg-panel">
                    <div class="bb-dmg-head">
                        <span class="bb-section-title">${t('dmg.header')}</span>
                    </div>
                    <div class="bb-build-empty">${t('dmg.empty')}</div>
                </div>
            `;
        }

        const mvp = bd.mvp!;
        const mvpMeta = DAMAGE_SOURCE_META[mvp.source];
        const mvpPct = mvp.percent > 0 ? `${mvp.percent}%` : '<1%';

        const segments = bd.entries
            .map((entry) => {
                const meta = DAMAGE_SOURCE_META[entry.source];
                const pct = entry.percent > 0 ? `${entry.percent}%` : '<1%';
                const title = `${t(meta.labelKey)}: ${formatDamage(entry.amount)} (${pct})`;
                return `<div class="bb-dmg-seg" style="flex: ${entry.amount} 0 0%; background: ${meta.color}" title="${title}"></div>`;
            })
            .join('');

        const legend = bd.entries
            .map((entry) => {
                const meta = DAMAGE_SOURCE_META[entry.source];
                const pct = entry.percent > 0 ? `${entry.percent}%` : '<1%';
                return `
                    <span class="bb-dmg-item ${entry.isMvp ? 'is-mvp' : ''}">
                        <span class="bb-dmg-dot" style="background: ${meta.color}"></span>
                        <span class="bb-dmg-name">${t(meta.labelKey)}</span>
                        <span class="bb-dmg-pct">${pct}</span>
                        <span class="bb-dmg-val">${formatDamage(entry.amount)}</span>
                    </span>
                `;
            })
            .join('');

        return `
            <div class="bb-dmg-panel">
                <div class="bb-dmg-head">
                    <div class="bb-dmg-head-left">
                        <span class="bb-section-title">${t('dmg.header')}</span>
                        <span class="bb-dmg-total">${t('dmg.total', { val: formatDamage(bd.total) })}</span>
                    </div>
                    <span class="bb-dmg-mvp">
                        <span class="bb-dmg-dot" style="background: ${mvpMeta.color}"></span>
                        ${t('dmg.mvp', { name: t(mvpMeta.labelKey), pct: mvpPct })}
                    </span>
                </div>
                <div class="bb-dmg-bar" role="img" aria-label="${t('dmg.header')}">
                    ${segments}
                </div>
                <div class="bb-dmg-legend">
                    ${legend}
                </div>
            </div>
        `;
    }

    private renderMetaUpgradeCards(meta: MetaSaveData, metaMgr: MetaSaveManager): string {
        return META_UPGRADES.map((u) => {
            const lv = meta.talents[u.id];
            const maxed = lv >= u.maxLevel;
            const cost = metaMgr.getUpgradeCost(u.id);
            const canBuy = !maxed && meta.bankedGold >= cost;
            return `
                <div class="bb-meta-card">
                    <div class="bb-meta-head">
                        <span class="bb-meta-name">${t(u.nameKey)}</span>
                        <span class="bb-meta-lv">${t('common.lvShort', { lv })}/${u.maxLevel}</span>
                    </div>
                    <div class="bb-meta-desc">${t(u.descKey)}</div>
                    <div class="bb-meta-effect">${t(u.effectKey, { val: lv * u.effectPerLevel })}</div>
                    <button class="bb-btn bb-btn-sm ${canBuy ? 'bb-btn-gold' : 'bb-btn-ghost'}"
                            data-meta-buy="${u.id}" ${canBuy ? '' : 'disabled'}>
                        ${maxed ? t('common.maxed') : t('common.upgradeWithCost', { cost })}
                    </button>
                </div>
            `;
        }).join('');
    }

    private bindMetaUpgradeButtons(metaMgr: MetaSaveManager, rerender: () => void, scope: ParentNode = this.root): void {
        scope.querySelectorAll('[data-meta-buy]').forEach((btn) => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const id = (btn as HTMLElement).dataset.metaBuy as keyof MetaSaveData['talents'];
                if (metaMgr.purchaseUpgrade(id)) {
                    rerender();
                }
            });
        });
    }
}
