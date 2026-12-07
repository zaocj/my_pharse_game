import Phaser from 'phaser';
import { BALANCE, PALETTE } from '../config/constants';
import { TURRET_CONFIGS, TurretType } from '../config/gameData';
import { SoundSynth } from '../audio/SoundSynth';
import { CitadelCore, ForgePad, OutpostBarricade, TurretSlot, WallSegment } from '../entities/DefenseStructures';
import { Hero } from '../entities/Hero';
import { I18nManager, t } from '../i18n/I18nManager';
import { RunState } from '../state/RunState';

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
    key: string;
    title: string;
    subtitle: string;
    actions: InteractionAction[];
}

export class InteractionSystem {
    private sound = SoundSynth.getInstance();
    private ringGfx: Phaser.GameObjects.Graphics;
    private rangeGfx: Phaser.GameObjects.Graphics;
    private pulsePhase = 0;
    public activeContext: InteractionContext | null = null;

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
            this.activeContext = null;
            return null;
        }

        candidates.sort((a, b) => a.dist - b.dist);
        const chosen = candidates[0];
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
            this.activeContext = this.buildForgeContext(runState, turrets);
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
            const cost = runState.getNextSlotUnlockCost();
            return {
                key: `${loc}-turret-locked-${slot.id}-${cost}-${runState.gold >= cost}`,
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
                                this.sound.play('build');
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
                key: `${loc}-turret-empty-${slot.id}-${runState.gold}`,
                title: slot.label,
                subtitle: t('interact.chooseTower'),
                actions: types.map((type, idx) => {
                    const cfg = TURRET_CONFIGS[type];
                    return {
                        id: `build-${type}`,
                        label: t(cfg.nameKey),
                        cost: cfg.buildCost,
                        hotkey: String(idx + 1),
                        accent: accents[type],
                        canAfford: runState.gold >= cfg.buildCost,
                        execute: () => {
                            if (runState.spendGold(cfg.buildCost)) {
                                slot.build(type, runState.structureHpMult);
                                this.sound.play('build');
                            }
                        },
                    };
                }),
            };
        }

        const cfg = TURRET_CONFIGS[slot.turretType];
        const stats = slot.getCurrentStats()!;
        const actions: InteractionAction[] = [];

        if (slot.level < 3) {
            actions.push({
                id: 'upgrade-turret',
                label: t('interact.upgradeTower', { lv: slot.level + 1 }),
                cost: stats.upgradeCost,
                hotkey: 'E',
                accent: 'sage',
                canAfford: runState.gold >= stats.upgradeCost,
                execute: () => {
                    if (runState.spendGold(stats.upgradeCost)) {
                        slot.upgrade(runState.structureHpMult);
                        this.sound.play('build');
                    }
                },
            });
        } else {
            const ocCost = slot.getOverclockCost();
            actions.push({
                id: 'overclock-turret',
                label: t('interact.overclockTower', { oc: slot.overclockLevel + 1 }),
                cost: ocCost,
                hotkey: 'E',
                accent: 'gold',
                canAfford: runState.gold >= ocCost,
                execute: () => {
                    if (runState.spendGold(ocCost)) {
                        slot.overclock(runState.structureHpMult);
                        this.sound.play('build');
                    }
                },
            });
        }

        const repairCost = slot.getRepairCost();
        if (repairCost > 0) {
            actions.push({
                id: 'repair-turret',
                label: t('interact.repairTower'),
                cost: repairCost,
                hotkey: '2',
                accent: 'gold',
                canAfford: runState.gold >= repairCost,
                execute: () => {
                    if (runState.spendGold(repairCost)) {
                        slot.repairFull();
                        this.sound.play('repair');
                    }
                },
            });
        }

        const refund = slot.getDismantleRefund();
        actions.push({
            id: 'dismantle-turret',
            label: t('interact.dismantleTower'),
            cost: 0,
            costLabel: `+${refund}g`,
            hotkey: '3',
            accent: 'coral',
            canAfford: true,
            skipPrimaryHotkey: true,
            execute: () => {
                const gained = slot.dismantle();
                if (gained > 0) {
                    runState.addGold(gained, false);
                }
                this.sound.play('coin');
            },
        });

        return {
            key: `${loc}-turret-built-${slot.id}-lv${slot.level}-oc${slot.overclockLevel}-hp${Math.ceil(slot.hp)}-${runState.gold}`,
            title:
                slot.overclockLevel > 0
                    ? t('interact.turretOverclockTitle', { name: t(cfg.nameKey), oc: slot.overclockLevel })
                    : t('interact.turretTitle', { name: t(cfg.nameKey), lv: slot.level }),
            subtitle: t('interact.turretSub', { hp: Math.ceil(slot.hp), maxHp: slot.maxHp, desc: t(cfg.descKey) }),
            actions,
        };
    }

    private buildWallContext(wall: WallSegment, runState: RunState): InteractionContext {
        const loc = I18nManager.getInstance().getLocale();
        const cost = wall.getRepairCost();
        const isBreached = !wall.isIntact;
        const name = wall.label;
        return {
            key: `${loc}-wall-${wall.id}-hp${Math.ceil(wall.hp)}-${runState.gold}`,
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
                            this.sound.play('repair');
                        }
                    },
                },
            ],
        };
    }

    private buildBarricadeContext(bar: OutpostBarricade, runState: RunState): InteractionContext {
        const loc = I18nManager.getInstance().getLocale();
        if (!bar.isIntact) {
            const cost = BALANCE.barricadeBuildCost;
            return {
                key: `${loc}-bar-build-${bar.id}-${runState.gold}`,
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
                                this.sound.play('build');
                            }
                        },
                    },
                ],
            };
        }

        const cost = bar.getRepairCost();
        return {
            key: `${loc}-bar-rep-${bar.id}-hp${Math.ceil(bar.hp)}-${runState.gold}`,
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
                            this.sound.play('repair');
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
        const temperCost = runState.getCitadelHeroTemperCost();
        actions.push({
            id: 'citadel-temper-hero',
            label: t('interact.temperHero', { tier: runState.citadelHeroTemperLevel + 1 }),
            cost: temperCost,
            hotkey: '2',
            accent: 'sage',
            canAfford: runState.gold >= temperCost,
            execute: () => {
                if (runState.spendGold(temperCost)) {
                    runState.citadelHeroTemperLevel += 1;
                    runState.heroDamageMult += 0.18;
                    runState.heroMaxHpBonus += 15;
                    this.sound.play('build');
                }
            },
        });

        // 3. Bastion Overhaul (Heal Citadel +25% & repair/rebuild all damaged walls, turrets & built barricades)
        const citadelMissing = Math.max(0, citadel.maxHp - citadel.hp);
        const citadelHealAmt = Math.min(citadelMissing, Math.round(citadel.maxHp * 0.25));
        let repairPoints = citadelHealAmt;
        let damagedCount = citadelHealAmt > 0 ? 1 : 0;
        for (const w of walls) {
            if (w.hp < w.maxHp) {
                repairPoints += w.maxHp - w.hp;
                damagedCount += 1;
            }
        }
        for (const tSlot of turrets) {
            if (tSlot.turretType && tSlot.hp < tSlot.maxHp) {
                repairPoints += tSlot.maxHp - tSlot.hp;
                damagedCount += 1;
            }
        }
        for (const b of barricades) {
            if (b.built && b.hp < b.maxHp) {
                repairPoints += b.maxHp - b.hp;
                damagedCount += 1;
            }
        }
        const needsRepair = damagedCount > 0;
        const overhaulCost = needsRepair ? Math.max(35, Math.ceil(repairPoints / 100) * 10) : 0;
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

        return {
            key: `${loc}-citadel-hp${Math.ceil(citadel.hp)}-b${runState.citadelBlessingsBought}-ht${runState.citadelHeroTemperLevel}-rep${overhaulCost}-od${overdriveSec}-${runState.gold}`,
            title: t('interact.citadelTitle'),
            subtitle: t('interact.citadelSub', { hp: Math.ceil(citadel.hp), maxHp: citadel.maxHp }),
            actions,
        };
    }

    private buildForgeContext(runState: RunState, turrets: TurretSlot[]): InteractionContext {
        const loc = I18nManager.getInstance().getLocale();
        const actions: InteractionAction[] = [];

        const tripleCost = 105;
        const tripleOwned = runState.isWeaponUnlocked('triple');
        const tripleEquipped = runState.weaponForm === 'triple';
        actions.push({
            id: 'forge-triple',
            label: tripleEquipped ? t('interact.tripleShotEquipped') : t('interact.tripleShot'),
            cost: tripleEquipped || tripleOwned ? 0 : tripleCost,
            costLabel: !tripleEquipped && tripleOwned ? t('common.equipTag') : undefined,
            hotkey: '1',
            accent: 'sage',
            canAfford: !tripleEquipped && (tripleOwned || runState.gold >= tripleCost),
            disabledReason: tripleEquipped ? t('common.activeTag') : undefined,
            execute: () => {
                if (runState.unlockAndEquipWeapon('triple', tripleCost)) {
                    this.sound.play('build');
                }
            },
        });

        const xbowCost = 130;
        const xbowOwned = runState.isWeaponUnlocked('crossbow');
        const xbowEquipped = runState.weaponForm === 'crossbow';
        actions.push({
            id: 'forge-crossbow',
            label: xbowEquipped ? t('interact.heavyCrossbowEquipped') : t('interact.heavyCrossbow'),
            cost: xbowEquipped || xbowOwned ? 0 : xbowCost,
            costLabel: !xbowEquipped && xbowOwned ? t('common.equipTag') : undefined,
            hotkey: '2',
            accent: 'coral',
            canAfford: !xbowEquipped && (xbowOwned || runState.gold >= xbowCost),
            disabledReason: xbowEquipped ? t('common.activeTag') : undefined,
            execute: () => {
                if (runState.unlockAndEquipWeapon('crossbow', xbowCost)) {
                    this.sound.play('build');
                }
            },
        });

        const towerDmgCost = runState.getForgeTurretUpgradeCost();
        actions.push({
            id: 'forge-tower-dmg',
            label: t('interact.towerDmg', { tier: runState.forgeTurretDamageLevel + 1 }),
            cost: towerDmgCost,
            hotkey: '3',
            accent: 'frost',
            canAfford: runState.gold >= towerDmgCost,
            execute: () => {
                if (runState.spendGold(towerDmgCost)) {
                    runState.forgeTurretDamageLevel += 1;
                    runState.turretDamageMult += 0.25;
                    this.sound.play('build');
                }
            },
        });

        const nextLockedSlot = turrets.find((slot) => !slot.unlocked);
        if (nextLockedSlot) {
            const slotCost = runState.getNextSlotUnlockCost();
            actions.push({
                id: 'forge-expand-slot',
                label: t('interact.expandTurretSlot'),
                cost: slotCost,
                hotkey: '4',
                accent: 'gold',
                canAfford: runState.gold >= slotCost,
                execute: () => {
                    if (runState.spendGold(slotCost)) {
                        runState.unlockedExtraSlotsCount += 1;
                        nextLockedSlot.unlock();
                        this.sound.play('build');
                    }
                },
            });
        }

        return {
            key: `${loc}-forge-${runState.weaponForm}-uw${runState.unlockedWeapons.size}-td${runState.forgeTurretDamageLevel}-sl${runState.unlockedExtraSlotsCount}-${runState.gold}`,
            title: t('interact.forgeTitle'),
            subtitle: t('interact.forgeSub'),
            actions,
        };
    }
}
