import type { TranslationKey } from '../i18n/en';

/**
 * Attribution buckets for all enemy damage dealt during a run.
 * Pure data/math module (no Phaser objects) shared by RunState, CombatSystem, DomOverlay and RunLog.
 */
export type DamageSource = 'hero' | 'skill' | 'archer' | 'frost' | 'mortar' | 'sentry';

export const DAMAGE_SOURCE_ORDER: readonly DamageSource[] = [
    'hero',
    'skill',
    'archer',
    'frost',
    'mortar',
    'sentry',
] as const;

export type DamageTotals = Record<DamageSource, number>;

/** Morandi paper-cut swatch per damage source (visually distinct, aligned with the battlefield palette). */
export const DAMAGE_SOURCE_META: Record<DamageSource, { labelKey: TranslationKey; color: string }> = {
    hero: { labelKey: 'dmg.source.hero', color: '#00997A' },
    skill: { labelKey: 'dmg.source.skill', color: '#8E7CC3' },
    archer: { labelKey: 'dmg.source.archer', color: '#63C2A3' },
    frost: { labelKey: 'dmg.source.frost', color: '#74B9FF' },
    mortar: { labelKey: 'dmg.source.mortar', color: '#D9825B' },
    sentry: { labelKey: 'dmg.source.sentry', color: '#E1AD4B' },
};

export interface DamageBreakdownEntry {
    source: DamageSource;
    amount: number;
    /** Exact share in [0, 1] */
    ratio: number;
    /** Rounded integer percentage (0..100); largest-remainder rounded so non-zero entries sum to 100 */
    percent: number;
    isMvp: boolean;
}

export interface DamageBreakdown {
    total: number;
    mvp: DamageBreakdownEntry | null;
    /** Non-zero sources sorted descending by damage dealt (ties follow DAMAGE_SOURCE_ORDER) */
    entries: DamageBreakdownEntry[];
}

export function createEmptyDamageTotals(): DamageTotals {
    return { hero: 0, skill: 0, archer: 0, frost: 0, mortar: 0, sentry: 0 };
}

export function cloneDamageTotals(totals: DamageTotals): DamageTotals {
    return {
        hero: totals.hero,
        skill: totals.skill,
        archer: totals.archer,
        frost: totals.frost,
        mortar: totals.mortar,
        sentry: totals.sentry,
    };
}

/**
 * Summarizes per-source damage totals into sorted breakdown entries, exact ratios,
 * largest-remainder integer percentages summing to 100, and the MVP source.
 */
export function buildDamageBreakdown(totals: DamageTotals): DamageBreakdown {
    const raw: Array<{ source: DamageSource; amount: number; order: number }> = [];
    let total = 0;

    for (let i = 0; i < DAMAGE_SOURCE_ORDER.length; i++) {
        const source = DAMAGE_SOURCE_ORDER[i];
        const amt = Math.max(0, Math.round(totals[source] || 0));
        if (amt > 0) {
            total += amt;
            raw.push({ source, amount: amt, order: i });
        }
    }

    if (total <= 0 || raw.length === 0) {
        return { total: 0, mvp: null, entries: [] };
    }

    raw.sort((a, b) => b.amount - a.amount || a.order - b.order);

    // Largest-remainder rounding so displayed integer percentages always sum to 100
    const withExact = raw.map((item) => {
        const exact = (item.amount / total) * 100;
        const floor = Math.floor(exact);
        return { ...item, ratio: item.amount / total, floor, rem: exact - floor };
    });

    let remainder = 100 - withExact.reduce((sum, item) => sum + item.floor, 0);
    const byRem = withExact
        .map((item, idx) => ({ idx, rem: item.rem, amount: item.amount }))
        .sort((a, b) => b.rem - a.rem || b.amount - a.amount);

    const percents = withExact.map((item) => item.floor);
    for (let i = 0; i < remainder && i < byRem.length; i++) {
        percents[byRem[i].idx] += 1;
    }

    const entries: DamageBreakdownEntry[] = withExact.map((item, idx) => ({
        source: item.source,
        amount: item.amount,
        ratio: item.ratio,
        percent: percents[idx],
        isMvp: idx === 0,
    }));

    return { total, mvp: entries[0], entries };
}

/** Compact human-readable damage formatting (e.g., 840, 12.4k, 1.25M). */
export function formatDamage(amount: number): string {
    const n = Math.max(0, Math.round(amount));
    if (n >= 1_000_000) {
        return `${(Math.round(n / 10_000) / 100).toFixed(2).replace(/\.?0+$/, '')}M`;
    }
    if (n >= 100_000) {
        return `${Math.round(n / 1000)}k`;
    }
    if (n >= 1_000) {
        return `${(Math.round(n / 100) / 10).toFixed(1).replace(/\.0$/, '')}k`;
    }
    return String(n);
}
