import { describe, expect, it } from 'vitest';
import { BALANCE } from '../../config/constants';
import { citadelHealCost, overhaulCost, repairCost, wallRepairCost } from '../RepairPricing';

describe('RepairPricing', () => {
    it('charges nothing for full HP', () => {
        expect(repairCost(260, 260)).toBe(0);
        expect(wallRepairCost(260, 260)).toBe(0);
    });

    it('applies the minimum repair cost to small repairs', () => {
        expect(repairCost(255, 260)).toBe(BALANCE.minRepairCost);
    });

    it('never makes rebuilding a breached wall cheaper than repairing it from 1 HP', () => {
        for (const maxHp of [260, 340, 390, 507, 1000]) {
            expect(wallRepairCost(0, maxHp)).toBeGreaterThan(wallRepairCost(1, maxHp));
        }
    });

    it('rebuild cost scales with wall max HP and respects the floor', () => {
        expect(wallRepairCost(0, 1000)).toBeGreaterThan(wallRepairCost(0, 260));
        expect(wallRepairCost(0, 50)).toBe(BALANCE.rebuildWallCost);
    });

    it('prices emergency repair as the sum of individual repairs plus the citadel heal', () => {
        const parts = [wallRepairCost(100, 260), wallRepairCost(0, 260), repairCost(80, 160)];
        const sum = parts.reduce((a, b) => a + b, 0);
        expect(overhaulCost(parts, 125)).toBe(sum + citadelHealCost(125));
        expect(overhaulCost([], 0)).toBe(0);
    });
});
