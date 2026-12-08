/**
 * Inline SVG marks for the DOM UI (zero external assets).
 * Shapes follow the v1 minimalist design board: a colored disc with a paper-cut
 * offset shadow and a single white stroke glyph.
 */
import type { TranslationKey } from '../i18n/I18nManager';

const STROKE = 'fill="none" stroke="#FDFCF9" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"';

interface BadgeDef {
    color: string;
    glyph: string;
}

const BADGES: Record<string, BadgeDef> = {
    hero: {
        color: '#00B894',
        glyph: `<circle cx="20" cy="20" r="6" ${STROKE}/><path d="M26 13 Q31 20 26 27" ${STROKE}/>`,
    },
    allTowers: {
        color: '#2F3542',
        glyph: `<rect x="13" y="13" width="14" height="14" rx="4" ${STROKE}/><path d="M20 9 V13" ${STROKE}/>`,
    },
    archer: {
        color: '#00997A',
        glyph: `<path d="M14 26 L24 16 M22 14 L27 14 L27 19" ${STROKE}/>`,
    },
    frost: {
        color: '#4B9AE8',
        glyph: `<path d="M20 11 L27 20 L20 29 L13 20 Z" ${STROKE}/>`,
    },
    mortar: {
        color: '#D9825B',
        glyph: `<circle cx="20" cy="20" r="6" ${STROKE}/><path d="M26 20 H30" ${STROKE}/>`,
    },
    economy: {
        color: '#E1AD4B',
        glyph: `<circle cx="20" cy="20" r="7" ${STROKE}/><path d="M20 16 V24" ${STROKE}/>`,
    },
    fortress: {
        color: '#57606F',
        glyph: `<path d="M13 27 V15 H27 V27 M13 20 H27 M20 15 V27" ${STROKE}/>`,
    },
    melee: {
        color: '#007F65',
        glyph: `<path d="M13 27 L25 15 M22 13 L27 13 L27 18 M15 21 L19 25" ${STROKE}/>`,
    },
    engineer: {
        color: '#D69E2E',
        glyph: `<path d="M14 26 L22 18 M22 18 A5 5 0 1 0 25 13 L22 16 L24 18 L27 15 A5 5 0 0 1 22 18" ${STROKE}/>`,
    },
    evolution: {
        color: '#C0563E',
        glyph: `<path d="M20 11 C23 15 26 17 26 22 A6 6 0 0 1 14 22 C14 18 17 16 20 11 Z" ${STROKE}/>`,
    },
};

/** Card category (first tag key) -> badge id. */
const TAG_TO_BADGE: Partial<Record<TranslationKey, keyof typeof BADGES>> = {
    'card.tag.hero': 'hero',
    'card.tag.melee': 'melee',
    'card.tag.engineer': 'engineer',
    'card.tag.allTowers': 'allTowers',
    'card.tag.archerTower': 'archer',
    'card.tag.archerAndHero': 'archer',
    'card.tag.frostTower': 'frost',
    'card.tag.mortarTower': 'mortar',
    'card.tag.economy': 'economy',
    'card.tag.fortress': 'fortress',
    'card.tag.citadel': 'fortress',
};

export function badgeIdForTag(tagKey: TranslationKey): string {
    return TAG_TO_BADGE[tagKey] ?? 'allTowers';
}

export function badgeSvg(id: string, size = 22): string {
    const def = BADGES[id] ?? BADGES.allTowers;
    return `<svg class="bb-cat-badge" width="${size}" height="${size}" viewBox="0 0 40 40" aria-hidden="true" data-badge="${id}"><circle cx="21.5" cy="22.5" r="16" fill="#2F3542" opacity="0.14"/><circle cx="20" cy="20" r="16" fill="${def.color}"/>${def.glyph}</svg>`;
}

/** Bastion mark: two wall bars guarding a keep with the hero (green) and a gold forge. */
export function logoMarkSvg(size = 56): string {
    return `<svg class="bb-logo-mark" width="${size}" height="${size}" viewBox="0 0 132 132" aria-hidden="true"><rect x="6" y="10" width="120" height="120" rx="30" fill="#2F3542" opacity="0.14"/><rect x="2" y="4" width="120" height="120" rx="30" fill="#F5F2EB" stroke="#E8E3D9" stroke-width="2"/><rect x="22" y="26" width="14" height="76" rx="5" fill="#2F3542"/><rect x="88" y="26" width="14" height="76" rx="5" fill="#2F3542"/><rect x="44" y="40" width="36" height="36" rx="10" fill="#57606F"/><rect x="52" y="48" width="20" height="20" rx="6" fill="#FDFCF9"/><circle cx="62" cy="58" r="6" fill="#00B894"/><rect x="54" y="86" width="16" height="10" rx="3" fill="#FDCB6E"/></svg>`;
}
