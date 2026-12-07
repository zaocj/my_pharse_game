import { BALANCE } from '../config/constants';

/**
 * Pure repair / rebuild pricing (no Phaser objects) so the economy rules are unit-testable.
 *
 * Rule: fixing something late must never be cheaper than fixing it early. A breached wall costs
 * more to rebuild than a full repair of the same wall, so letting a wall fall is never a saving.
 */

/** Gold to restore `maxHp - hp` points of HP; 0 when already full. */
export function repairCost(hp: number, maxHp: number): number {
    const missing = maxHp - Math.max(0, hp);
    if (missing <= 0) return 0;
    return Math.max(BALANCE.minRepairCost, Math.ceil((missing / 100) * BALANCE.repairCostPer100Hp));
}

/** Gold to repair a wall/gate, or to rebuild it if breached (full-repair price plus a rebuild premium). */
export function wallRepairCost(hp: number, maxHp: number): number {
    if (hp >= maxHp) return 0;
    if (hp <= 0) {
        const fullRepair = repairCost(0, maxHp);
        return Math.max(BALANCE.rebuildWallCost, Math.ceil(fullRepair * BALANCE.rebuildWallPremium));
    }
    return repairCost(hp, maxHp);
}

/** Gold to heal `amount` HP on the Citadel, at the same per-HP rate as every other structure. */
export function citadelHealCost(amount: number): number {
    if (amount <= 0) return 0;
    return Math.ceil((amount / 100) * BALANCE.repairCostPer100Hp);
}

/**
 * "Emergency Repair" price: exactly what fixing every part one by one would cost. Its value is
 * convenience (one press, from the Citadel) and the Citadel heal, not a hidden discount that makes
 * single repairs pointless.
 */
export function overhaulCost(structureRepairCosts: number[], citadelHealAmount: number): number {
    let total = citadelHealCost(citadelHealAmount);
    for (const c of structureRepairCosts) total += c;
    return total;
}
