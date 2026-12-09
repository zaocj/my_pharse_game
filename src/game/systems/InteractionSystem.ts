import Phaser from 'phaser';
import { WEAPON_STATS } from '../config/heroes';
import { BALANCE, PALETTE } from '../config/constants';
import { TOWER_BRANCHES, TowerBranch, TURRET_CONFIGS, TurretType } from '../config/gameData';
import { SoundSynth } from '../audio/SoundSynth';
import { panFromX } from '../audio/SoundMath';
import { CitadelCore, ForgePad, OutpostBarricade, TurretSlot, WallSegment } from '../entities/DefenseStructures';
import { Hero } from '../entities/Hero';
import { I18nManager, t } from '../i18n/I18nManager';
import { RunState } from '../state/RunState';
import { overhaulCost as calcOverhaulCost } from './RepairPricing';

export interface InteractionAction {
    id: string;
    label: string;
    cost: number;
    costLabel?: string;
    hotkey: string;
    accent: 'sage' | 'frost' | 'coral' | 'gold' | 'slate';
    canAfford: boolean;
    disabledReason?: string;
    skipPrimaryHotkey?: boolean;
    execute: () => void;
}

export interface InteractionContext {
    /** Identity of what the panel shows (which structure and which mode). Costs, HP and affordability are
     *  deliberately NOT part of it: DomOverlay patches those in place so buttons aren't rebuilt under the cursor. */
    key: string;
    title: string;
    subtitle: string;
    actions: InteractionAction[];
}

/** Confirm-gated actions need a second press (key or click) within this window to go through. */
const CONFIRM_WINDOW_MS = 2500;
/** At the Citadel and the Forge, spending at least this much gold asks for a confirming second press,
 *  because the same 1-4 keys mean cheap actions elsewhere on the map. */
const BIG_SPEND_CONFIRM_GOLD = 100;

export class InteractionSystem {
    private sound = SoundSynth.getInstance();
    private ringGfx: Phaser.GameObjects.Graphics;
    private rangeGfx: Phaser.GameObjects.Graphics;
    private pulsePhase = 0;
    public activeContext: InteractionContext | null = null;
    /** The action waiting for its confirming second press, and which structure it belongs to */
    private armed: { focus: string; actionId: string; expiresAt: number } | null = null;

    constructor(scene: Phaser.Scene) {
        this.ringGfx = scene.add.graphics().setDepth(32);
        this.rangeGfx = scene.add.graphics().setDepth(10);
    }

    public update(
        dt: number,
        hero: Hero,
        runState: RunState,
        citadel: CitadelCore,
        forge: ForgePad,
        turrets: TurretSlot[],
        walls: WallSegment[],
        barricades: OutpostBarricade[],
        onBuyBlessing: () => void
    ): InteractionContext | null {
        this.pulsePhase += dt * 4.5;
        this.ringGfx.clear();
        this.rangeGfx.clear();

        if (hero.isDead) {
            this.armed = null;
            this.activeContext = null;
            return null;
        }

        type Candidate =
            | { kind: 'turret'; dist: number; target: TurretSlot }
            | { kind: 'wall'; dist: number; target: WallSegment }
            | { kind: 'barricade'; dist: number; target: OutpostBarricade }
            | { kind: 'citadel'; dist: number; target: CitadelCore }
            | { kind: 'forge'; dist: number; target: ForgePad };

        const candidates: Candidate[] = [];
        const maxDist = BALANCE.proximityRadius;

        for (const tSlot of turrets) {
            const d = Phaser.Math.Distance.Between(hero.x, hero.y, tSlot.x, tSlot.y) - 6;
            if (d <= maxDist) candidates.push({ kind: 'turret', dist: d, target: tSlot });
        }

        for (const w of walls) {
            if (w.hp >= w.maxHp) continue;
            const clampedY = Phaser.Math.Clamp(hero.y, w.top, w.bottom);
            const d = Phaser.Math.Distance.Between(hero.x, hero.y, w.x, clampedY);
            if (d <= maxDist) candidates.push({ kind: 'wall', dist: d, target: w });
        }

        for (const b of barricades) {
            if (b.built && b.hp >= b.maxHp) continue;
            const d = Phaser.Math.Distance.Between(hero.x, hero.y, b.x, b.y) - 4;
            if (d <= maxDist) candidates.push({ kind: 'barricade', dist: d, target: b });
        }

        const dCitadel = Phaser.Math.Distance.Between(hero.x, hero.y, citadel.x, citadel.y) - 14;
        if (dCitadel <= maxDist) candidates.push({ kind: 'citadel', dist: dCitadel, target: citadel });

        const dForge = Phaser.Math.Distance.Between(hero.x, hero.y, forge.x, forge.y) - 6;
        if (dForge <= maxDist) candidates.push({ kind: 'forge', dist: dForge, target: forge });

        if (candidates.length === 0) {
            this.armed = null;
            this.activeContext = null;
            return null;
        }

        candidates.sort((a, b) => a.dist - b.dist);
        const chosen = candidates[0];
        this.expireArmed(
            chosen.kind === 'turret' ? `turret:${chosen.target.id}` : chosen.kind === 'citadel' || chosen.kind === 'forge' ? chosen.kind : null
        );
        const pulse = 1 + Math.sin(this.pulsePhase) * 0.06;

        if (chosen.kind === 'turret') {
            const slot = chosen.target;
            this.drawFocusRing(slot.x, slot.y, 32 * pulse, PALETTE.heroSage);
            const stats = slot.getCurrentStats();
            if (stats && slot.turretType) {
                this.drawRangeCircle(slot.x, slot.y, stats.range, TURRET_CONFIGS[slot.turretType].accentColor);
            }
            this.activeContext = this.buildTurretContext(slot, runState);
        } else if (chosen.kind === 'wall') {
            const wall = chosen.target;
            const clampedY = Phaser.Math.Clamp(hero.y, wall.top + 20, wall.bottom - 20);
            this.drawFocusRing(wall.x, clampedY, 34 * pulse, PALETTE.goldMustard);
            this.activeContext = this.buildWallContext(wall, runState);
        } else if (chosen.kind === 'barricade') {
            const bar = chosen.target;
            this.drawFocusRing(bar.x, bar.y, 36 * pulse, PALETTE.goldMustard);
            this.activeContext = this.buildBarricadeContext(bar, runState);
        } else if (chosen.kind === 'citadel') {
            this.drawFocusRing(citadel.x, citadel.y, 62 * pulse, PALETTE.heroSage);
            this.activeContext = this.buildCitadelContext(
                citadel,
                runState,
                walls,
                turrets,
                barricades,
                onBuyBlessing
            );
        } else {
            this.drawFocusRing(forge.x, forge.y, 44 * pulse, PALETTE.goldMustard);
            this.activeContext = this.buildForgeContext(runState, citadel, walls, turrets, barricades);
        }

        return this.activeContext;
    }

    public triggerHotkey(key: 'primary' | '1' | '2' | '3' | '4'): boolean {
        const ctx = this.activeContext;
        if (!ctx || ctx.actions.length === 0) return false;

        let action: InteractionAction | undefined;
        if (key === 'primary') {
            action = ctx.actions.find((a) => !a.skipPrimaryHotkey && a.canAfford && !a.disabledReason);
        } else {
            action = ctx.actions.find((a) => a.hotkey === key);
        }

        if (action && action.canAfford && !action.disabledReason) {
            action.execute();
            return true;
        }
        return false;
    }

    /** Drops a pending confirmation when it times out or the hero walks to another structure. */
    private expireArmed(focus: string | null): void {
        if (!this.armed) return;
        if (this.armed.focus !== focus || performance.now() > this.armed.expiresAt) {
            this.armed = null;
        }
    }

    private isArmed(focus: string, actionId: string): boolean {
        const a = this.armed;
        return a !== null && a.focus === focus && a.actionId === actionId && performance.now() <= a.expiresAt;
    }

    /** Wraps an action so the first press only arms it and a second press within the window runs it. */
    private confirmGate(focus: string, actionId: string, run: () => void): () => void {
        return () => {
            if (!this.isArmed(focus, actionId)) {
                this.armed = { focus, actionId, expiresAt: performance.now() + CONFIRM_WINDOW_MS };
                this.sound.play('block');
                return;
            }
            this.armed = null;
            run();
        };
    }

    /** Adds the confirm step to every affordable action costing BIG_SPEND_CONFIRM_GOLD or more. */
    private gateBigSpends(focus: string, actions: InteractionAction[]): void {
        for (const a of actions) {
            if (a.cost < BIG_SPEND_CONFIRM_GOLD || !a.canAfford || a.disabledReason) continue;
            if (this.isArmed(focus, a.id)) a.label = t('interact.confirmPurchase');
            a.execute = this.confirmGate(focus, a.id, a.execute);
        }
    }

    private drawFocusRing(x: number, y: number, radius: number, color: number): void {
        this.ringGfx.lineStyle(3, color, 0.78);
        this.ringGfx.strokeCircle(x, y, radius);
        this.ringGfx.fillStyle(color, 0.08);
        this.ringGfx.fillCircle(x, y, radius);
    }

    private drawRangeCircle(x: number, y: number, range: number, color: number): void {
        this.rangeGfx.fillStyle(color, 0.05);
        this.rangeGfx.fillCircle(x, y, range);
        this.rangeGfx.lineStyle(1.5, color, 0.25);
        this.rangeGfx.strokeCircle(x, y, range);
    }

    private buildTurretContext(slot: TurretSlot, runState: RunState): InteractionContext {
        const loc = I18nManager.getInstance().getLocale();

        if (!slot.unlocked) {
            const cost = runState.priceBuild(runState.getNextSlotUnlockCost());
            return {
                key: `${loc}-turret-locked-${slot.id}`,
                title: slot.label,
                subtitle: t('interact.lockedSub'),
                actions: [
                    {
                        id: 'unlock-slot',
                        label: t('interact.expandSlot'),
                        cost,
                        hotkey: 'E',
                        accent: 'gold',
                        canAfford: runState.gold >= cost,
                        execute: () => {
                            if (runState.spendGold(cost)) {
                                runState.unlockedExtraSlotsCount += 1;
                                slot.unlock();
                                this.sound.play('build', panFromX(slot.x));
                            }
                        },
                    },
                ],
            };
        }

        if (!slot.turretType) {
            const types: TurretType[] = ['archer', 'frost', 'mortar'];
            const accents: Record<TurretType, 'sage' | 'frost' | 'coral'> = {
                archer: 'sage',
                frost: 'frost',
                mortar: 'coral',
            };
            return {
                key: `${loc}-turret-empty-${slot.id}`,
                title: slot.label,
                subtitle: t('interact.chooseTower'),
                actions: types.map((type, idx) => {
                    const cfg = TURRET_CONFIGS[type];
                    const buildCost = runState.priceBuild(cfg.buildCost);
                    return {
                        id: `build-${type}`,
                        label: t(cfg.nameKey),
                        cost: buildCost,
                        hotkey: String(idx + 1),
                        // Building is 1/2/3 only: E right after unlocking a slot must not drop an Archer tower in it
                        skipPrimaryHotkey: true,
                        accent: accents[type],
                        canAfford: runState.gold >= buildCost,
                        execute: () => {
                            if (runState.spendGold(buildCost)) {
                                slot.build(type, runState.structureHpMult);
                                this.sound.play('build', panFromX(slot.x));
                            }
                        },
                    };
                }),
            };
        }

        const cfg = TURRET_CONFIGS[slot.turretType];
        const stats = slot.getCurrentStats()!;
        const actions: InteractionAction[] = [];

        const branchDefs = TOWER_BRANCHES[slot.turretType];
        if (slot.level === 2) {
            // Lv.3 is a fork: 1 = path A, 3 = path B (2 stays Repair, 4 Dismantle)
            const upCost = runState.priceBuild(stats.upgradeCost);
            (['a', 'b'] as TowerBranch[]).forEach((branch) => {
                const def = branchDefs[branch];
                actions.push({
                    id: `upgrade-turret-${branch}`,
                    label: t('interact.branchUpgrade', { name: t(def.nameKey) }),
                    cost: upCost,
                    hotkey: branch === 'a' ? '1' : '3',
                    skipPrimaryHotkey: true,
                    accent: branch === 'a' ? 'sage' : 'coral',
                    canAfford: runState.gold >= upCost,
                    execute: () => {
                        if (slot.level !== 2 || !runState.spendGold(upCost)) return;
                        slot.upgrade(runState.structureHpMult, branch);
                        this.sound.play('build', panFromX(slot.x));
                    },
                });
            });
        } else if (slot.level < 3) {
            const upCost = runState.priceBuild(stats.upgradeCost);
            actions.push({
                id: 'upgrade-turret',
                label: t('interact.upgradeTower', { lv: slot.level + 1 }),
                cost: upCost,
                hotkey: '1',
                skipPrimaryHotkey: true,
                accent: 'sage',
                canAfford: runState.gold >= upCost,
                execute: () => {
                    if (runState.spendGold(upCost)) {
                        slot.upgrade(runState.structureHpMult);
                        this.sound.play('build', panFromX(slot.x));
                    }
                },
            });
        } else {
            const ocCost = runState.priceBuild(slot.getOverclockCost());
            const ocMaxed = slot.isOverclockMaxed();
            actions.push({
                id: 'overclock-turret',
                label: t('interact.overclockTower', { oc: Math.min(slot.overclockLevel + 1, BALANCE.overclockMaxLevel) }),
                cost: ocCost,
                hotkey: '1',
                skipPrimaryHotkey: true,
                accent: 'gold',
                canAfford: !ocMaxed && runState.gold >= ocCost,
                disabledReason: ocMaxed ? t('common.maxTag') : undefined,
                execute: () => {
                    if (slot.isOverclockMaxed()) return;
                    if (runState.spendGold(ocCost)) {
                        slot.overclock(runState.structureHpMult);
                        this.sound.play('build', panFromX(slot.x));
                    }
                },
            });
        }

        const repairCost = runState.priceRepair(slot.getRepairCost());
        if (repairCost > 0) {
            actions.push({
                id: 'repair-turret',
                label: t('interact.repairTower'),
                cost: repairCost,
                hotkey: '2',
                skipPrimaryHotkey: true,
                accent: 'gold',
                canAfford: runState.gold >= repairCost,
                execute: () => {
                    if (runState.spendGold(repairCost)) {
                        slot.repairFull();
                        this.sound.play('repair', panFromX(slot.x));
                    }
                },
            });
        }

        // Dismantle uses its own key (4, never shared with build 1-3) and needs a confirming second press.
        const refund = slot.getDismantleRefund();
        const dismantleFocus = `turret:${slot.id}`;
        actions.push({
            id: 'dismantle-turret',
            label: this.isArmed(dismantleFocus, 'dismantle-turret')
                ? t('interact.dismantleConfirm')
                : t('interact.dismantleTower'),
            cost: 0,
            costLabel: `+${refund}g`,
            hotkey: '4',
            accent: 'coral',
            canAfford: true,
            skipPrimaryHotkey: true,
            execute: this.confirmGate(dismantleFocus, 'dismantle-turret', () => {
                const gained = slot.dismantle();
                if (gained > 0) {
                    runState.refundGold(gained);
                }
                this.sound.play('coin', panFromX(slot.x));
            }),
        });

        const chosen = slot.branch ? branchDefs[slot.branch] : null;
        const towerName = chosen ? t(chosen.nameKey) : t(cfg.nameKey);
        const subtitle =
            slot.level === 2
                ? t('interact.branchSub', {
                      a: t(branchDefs.a.nameKey),
                      da: t(branchDefs.a.descKey),
                      b: t(branchDefs.b.nameKey),
                      db: t(branchDefs.b.descKey),
                  })
                : t('interact.turretSub', { hp: Math.ceil(slot.hp), maxHp: slot.maxHp, desc: chosen ? t(chosen.descKey) : t(cfg.descKey) });
        return {
            key: `${loc}-turret-built-${slot.id}-${slot.level}${slot.branch ?? ''}`,
            title:
                slot.overclockLevel > 0
                    ? t('interact.turretOverclockTitle', { name: towerName, oc: slot.overclockLevel })
                    : t('interact.turretTitle', { name: towerName, lv: slot.level }),
            subtitle,
            actions,
        };
    }

    private buildWallContext(wall: WallSegment, runState: RunState): InteractionContext {
        const loc = I18nManager.getInstance().getLocale();
        const cost = runState.priceRepair(wall.getRepairCost());
        const isBreached = !wall.isIntact;
        const name = wall.label;
        return {
            key: `${loc}-wall-${wall.id}`,
            title: isBreached ? t('interact.wallBreached', { name }) : name,
            subtitle: t('interact.integrity', { hp: Math.ceil(wall.hp), maxHp: wall.maxHp }),
            actions: [
                {
                    id: 'repair-wall',
                    label: isBreached ? t('interact.rebuildWall', { name }) : t('interact.repairWall', { name }),
                    cost,
                    hotkey: 'E',
                    accent: isBreached ? 'coral' : 'gold',
                    canAfford: runState.gold >= cost,
                    execute: () => {
                        if (runState.spendGold(cost)) {
                            wall.repairFull();
                            this.sound.play('repair', panFromX(wall.x));
                        }
                    },
                },
            ],
        };
    }

    private buildBarricadeContext(bar: OutpostBarricade, runState: RunState): InteractionContext {
        const loc = I18nManager.getInstance().getLocale();
        if (!bar.isIntact) {
            const cost = runState.priceBuild(BALANCE.barricadeBuildCost);
            return {
                key: `${loc}-bar-build-${bar.id}`,
                title: bar.label,
                subtitle: t('interact.barricadeSub'),
                actions: [
                    {
                        id: 'build-barricade',
                        label: t('interact.buildBarricade'),
                        cost,
                        hotkey: 'E',
                        accent: 'gold',
                        canAfford: runState.gold >= cost,
                        execute: () => {
                            if (runState.spendGold(cost)) {
                                bar.build(runState.structureHpMult);
                                this.sound.play('build', panFromX(bar.x));
                            }
                        },
                    },
                ],
            };
        }

        const cost = runState.priceRepair(bar.getRepairCost());
        return {
            key: `${loc}-bar-rep-${bar.id}`,
            title: bar.label,
            subtitle: t('interact.integrity', { hp: Math.ceil(bar.hp), maxHp: bar.maxHp }),
            actions: [
                {
                    id: 'repair-barricade',
                    label: t('interact.repairBarricade'),
                    cost,
                    hotkey: 'E',
                    accent: 'gold',
                    canAfford: runState.gold >= cost,
                    execute: () => {
                        if (runState.spendGold(cost)) {
                            bar.repairFull();
                            this.sound.play('repair', panFromX(bar.x));
                        }
                    },
                },
            ],
        };
    }

    private buildCitadelContext(
        citadel: CitadelCore,
        runState: RunState,
        walls: WallSegment[],
        turrets: TurretSlot[],
        barricades: OutpostBarricade[],
        onBuyBlessing: () => void
    ): InteractionContext {
        const loc = I18nManager.getInstance().getLocale();
        const actions: InteractionAction[] = [];

        // 1. Buy a 3-choice Blessing card draw
        const blessingCost = runState.getCitadelBlessingCost();
        actions.push({
            id: 'citadel-blessing',
            label: t('interact.buyBlessing'),
            cost: blessingCost,
            hotkey: '1',
            accent: 'gold',
            canAfford: runState.gold >= blessingCost,
            execute: () => {
                if (runState.spendGold(blessingCost)) {
                    runState.citadelBlessingsBought += 1;
                    this.sound.play('levelup');
                    onBuyBlessing();
                }
            },
        });

        // 2. Infinite Hero Tempering (+18% Hero DMG & +15 Max HP)
        const temperMaxed = runState.isHeroTemperMaxed();
        const temperCost = temperMaxed ? 0 : runState.getCitadelHeroTemperCost();
        actions.push({
            id: 'citadel-temper-hero',
            label: t('interact.temperHero', { tier: Math.min(runState.citadelHeroTemperLevel + 1, BALANCE.globalUpgradeMaxTier) }),
            cost: temperCost,
            hotkey: '2',
            accent: 'sage',
            canAfford: !temperMaxed && runState.gold >= temperCost,
            disabledReason: temperMaxed ? t('common.maxTag') : undefined,
            execute: () => {
                if (runState.isHeroTemperMaxed()) return;
                if (runState.spendGold(temperCost)) {
                    runState.citadelHeroTemperLevel += 1;
                    runState.heroDamageBonus += 0.18;
                    runState.heroMaxHpBonus += 15;
                    this.sound.play('build');
                }
            },
        });

        // 3. Bastion Overhaul (Heal Citadel +25% & repair/rebuild all damaged walls, turrets & built barricades)
        const citadelMissing = Math.max(0, citadel.maxHp - citadel.hp);
        const citadelHealAmt = Math.min(citadelMissing, Math.round(citadel.maxHp * 0.25));
        const partCosts: number[] = [];
        for (const w of walls) {
            if (w.hp < w.maxHp) partCosts.push(w.getRepairCost());
        }
        for (const tSlot of turrets) {
            if (tSlot.turretType && tSlot.hp < tSlot.maxHp) partCosts.push(tSlot.getRepairCost());
        }
        for (const b of barricades) {
            if (b.built && b.hp < b.maxHp) partCosts.push(b.getRepairCost());
        }
        const needsRepair = citadelHealAmt > 0 || partCosts.length > 0;
        // Same price as repairing everything one by one (no bulk discount that makes single repairs pointless)
        const overhaulCost = needsRepair ? runState.priceRepair(calcOverhaulCost(partCosts, citadelHealAmt)) : 0;
        actions.push({
            id: 'citadel-overhaul',
            label: t('interact.emergencyRepair'),
            cost: overhaulCost,
            hotkey: '3',
            accent: 'frost',
            canAfford: needsRepair && runState.gold >= overhaulCost,
            disabledReason: needsRepair ? undefined : t('interact.allIntactTag'),
            execute: () => {
                if (!needsRepair || !runState.spendGold(overhaulCost)) return;
                if (citadelHealAmt > 0) citadel.heal(citadelHealAmt);
                for (const w of walls) {
                    if (w.hp < w.maxHp) w.repairFull();
                }
                for (const tSlot of turrets) {
                    if (tSlot.turretType && tSlot.hp < tSlot.maxHp) tSlot.repairFull();
                }
                for (const b of barricades) {
                    if (b.built && b.hp < b.maxHp) b.repairFull();
                }
                this.sound.play('repair');
            },
        });

        // 4. War Drum Overdrive (+40% Hero & Tower attack speed for 18s)
        const overdriveCost = runState.getOverdriveCost();
        const overdriveActive = runState.overdriveTimer > 0;
        const overdriveSec = Math.ceil(runState.overdriveTimer);
        actions.push({
            id: 'citadel-overdrive',
            label: t('interact.warDrumOverdrive'),
            cost: overdriveActive ? 0 : overdriveCost,
            hotkey: '4',
            accent: 'coral',
            canAfford: !overdriveActive && runState.gold >= overdriveCost,
            disabledReason: overdriveActive ? t('interact.overdriveActiveTag', { sec: overdriveSec }) : undefined,
            execute: () => {
                if (runState.overdriveTimer > 0) return;
                if (runState.spendGold(overdriveCost)) {
                    runState.overdriveTimer = 18;
                    this.sound.play('levelup');
                }
            },
        });

        this.gateBigSpends('citadel', actions);

        return {
            key: `${loc}-citadel`,
            title: t('interact.citadelTitle'),
            subtitle: t('interact.citadelSub', { hp: Math.ceil(citadel.hp), maxHp: citadel.maxHp }),
            actions,
        };
    }

    private buildForgeContext(
        runState: RunState,
        citadel: CitadelCore,
        walls: WallSegment[],
        turrets: TurretSlot[],
        barricades: OutpostBarricade[]
    ): InteractionContext {
        const loc = I18nManager.getInstance().getLocale();
        const actions: InteractionAction[] = [];

        // Weapons for this hero (the first one is the starting weapon)
        const accents: InteractionAction['accent'][] = ['sage', 'coral'];
        runState.heroDef.weapons.slice(1).forEach((form, i) => {
            const stats = WEAPON_STATS[form];
            const owned = runState.isWeaponUnlocked(form);
            const equipped = runState.weaponForm === form;
            const name = t(stats.nameKey);
            actions.push({
                id: `forge-weapon-${form}`,
                label: equipped ? t('interact.weaponEquipped', { name }) : name,
                cost: equipped || owned ? 0 : stats.forgeCost,
                costLabel: !equipped && owned ? t('common.equipTag') : undefined,
                hotkey: String(i + 1),
                accent: accents[i % accents.length],
                canAfford: !equipped && (owned || runState.gold >= stats.forgeCost),
                disabledReason: equipped ? t('common.activeTag') : undefined,
                execute: () => {
                    if (runState.unlockAndEquipWeapon(form, stats.forgeCost)) {
                        this.sound.play('build');
                    }
                },
            });
        });
        const towerDmgMaxed = runState.isForgeTowerDmgMaxed();
        const towerDmgCost = towerDmgMaxed ? 0 : runState.getForgeTurretUpgradeCost();
        actions.push({
            id: 'forge-tower-dmg',
            label: t('interact.towerDmg', { tier: Math.min(runState.forgeTurretDamageLevel + 1, BALANCE.globalUpgradeMaxTier) }),
            cost: towerDmgCost,
            hotkey: '3',
            accent: 'frost',
            canAfford: !towerDmgMaxed && runState.gold >= towerDmgCost,
            disabledReason: towerDmgMaxed ? t('common.maxTag') : undefined,
            execute: () => {
                if (runState.isForgeTowerDmgMaxed()) return;
                if (runState.spendGold(towerDmgCost)) {
                    runState.forgeTurretDamageLevel += 1;
                    runState.turretDamageBonus += BALANCE.forgeTowerDmgPerTier;
                    this.sound.play('build');
                }
            },
        });

        // Fortify: the always-available gold sink once everything else is bought (no cap, price grows)
        const fortifyCost = runState.getFortifyCost();
        actions.push({
            id: 'forge-fortify',
            label: t('interact.fortify', { tier: runState.fortifyLevel + 1 }),
            cost: fortifyCost,
            hotkey: '4',
            accent: 'gold',
            canAfford: runState.gold >= fortifyCost,
            execute: () => {
                if (!runState.spendGold(fortifyCost)) return;
                runState.fortifyLevel += 1;
                const k = BALANCE.fortifyHpMult;
                // The added HP comes in full (heal fraction = the share of max HP that was added)
                const heal = 1 - 1 / k;
                runState.structureHpMult *= k;
                citadel.scaleMaxHp(k, heal);
                walls.forEach((w) => w.scaleMaxHp(k, heal));
                turrets.forEach((tSlot) => tSlot.scaleMaxHp(k, heal));
                barricades.forEach((b) => b.scaleMaxHp(k, heal));
                this.sound.play('build');
            },
        });

        // Turret slots are expanded at the slot itself (walk up to a locked slot), so the player picks where.

        this.gateBigSpends('forge', actions);

        return {
            key: `${loc}-forge`,
            title: t('interact.forgeTitle'),
            subtitle: t('interact.forgeSub'),
            actions,
        };
    }
}
