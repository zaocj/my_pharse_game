import { isTouchUi } from '../platform/Device';
import { MetaSaveManager } from '../state/MetaSaveManager';
import { en, TranslationKey } from './en';
import { zh } from './zh';

export type Locale = 'en' | 'zh';
export type { TranslationKey };

type LocaleListener = (locale: Locale) => void;

const DICTIONARIES: Record<Locale, Record<TranslationKey, string>> = {
    en,
    zh,
};

export class I18nManager {
    private static instance: I18nManager | null = null;
    private locale: Locale;
    private listeners: Set<LocaleListener> = new Set();

    private constructor() {
        this.locale = MetaSaveManager.getInstance().getLocale();
        this.syncDocumentTitle();
    }

    public static getInstance(): I18nManager {
        if (!I18nManager.instance) {
            I18nManager.instance = new I18nManager();
        }
        return I18nManager.instance;
    }

    public getLocale(): Locale {
        return this.locale;
    }

    public setLocale(locale: Locale): void {
        if (this.locale === locale) return;
        this.locale = locale;
        MetaSaveManager.getInstance().setLocale(locale);
        this.syncDocumentTitle();
        for (const cb of this.listeners) {
            cb(locale);
        }
    }

    public toggleLocale(): Locale {
        const next: Locale = this.locale === 'en' ? 'zh' : 'en';
        this.setLocale(next);
        return next;
    }

    public subscribe(listener: LocaleListener): () => void {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    }

    public t(key: TranslationKey, params?: Record<string, string | number>): string {
        const dict = DICTIONARIES[this.locale] ?? en;
        // Phones/tablets use the `<key>.touch` wording when one exists ("tap" instead of "press E")
        const touchKey = `${key}.touch` as TranslationKey;
        const useTouch = isTouchUi() && touchKey in en;
        let text = (useTouch ? (dict[touchKey] ?? en[touchKey]) : undefined) ?? dict[key] ?? en[key] ?? key;
        if (params) {
            for (const [k, v] of Object.entries(params)) {
                text = text.split(`{${k}}`).join(String(v));
            }
        }
        return text;
    }

    private syncDocumentTitle(): void {
        if (typeof document !== 'undefined') {
            document.title = this.t('app.title');
            document.documentElement.lang = this.locale === 'zh' ? 'zh-CN' : 'en';
        }
    }
}

export const t = (key: TranslationKey, params?: Record<string, string | number>): string =>
    I18nManager.getInstance().t(key, params);
