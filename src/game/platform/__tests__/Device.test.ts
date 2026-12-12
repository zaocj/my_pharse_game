import { describe, expect, it } from 'vitest';
import { computeUiScale, resolveDeviceType, DeviceHints } from '../Device';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const ANDROID_PHONE = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36';
const ANDROID_TAB = 'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15';
const WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';

const hints = (p: Partial<DeviceHints>): DeviceHints => ({
    search: '',
    sdkType: null,
    userAgent: WIN,
    maxTouchPoints: 0,
    coarsePointer: false,
    ...p,
});

describe('resolveDeviceType', () => {
    it('trusts the CrazyGames SDK over the browser', () => {
        expect(resolveDeviceType(hints({ sdkType: 'desktop', userAgent: IPHONE }))).toBe('desktop');
        expect(resolveDeviceType(hints({ sdkType: 'mobile' }))).toBe('mobile');
    });
    it('lets ?device= override everything', () => {
        expect(resolveDeviceType(hints({ search: '?device=mobile', sdkType: 'desktop' }))).toBe('mobile');
        expect(resolveDeviceType(hints({ search: '?device=desktop', userAgent: IPHONE }))).toBe('desktop');
    });
    it('falls back to the user agent', () => {
        expect(resolveDeviceType(hints({ userAgent: IPHONE }))).toBe('mobile');
        expect(resolveDeviceType(hints({ userAgent: ANDROID_PHONE }))).toBe('mobile');
        expect(resolveDeviceType(hints({ userAgent: ANDROID_TAB }))).toBe('tablet');
        expect(resolveDeviceType(hints({ userAgent: MAC, maxTouchPoints: 5 }))).toBe('tablet'); // iPadOS
        expect(resolveDeviceType(hints({ userAgent: MAC }))).toBe('desktop');
    });
    it('keeps touch-screen laptops on desktop controls', () => {
        expect(resolveDeviceType(hints({ userAgent: WIN, maxTouchPoints: 10, coarsePointer: false }))).toBe('desktop');
    });
});

describe('computeUiScale', () => {
    it('leaves desktop-sized viewports alone', () => {
        expect(computeUiScale(1280, 720)).toBe(1);
        expect(computeUiScale(1920, 1080)).toBe(1);
    });
    it('scales phones in landscape so the overlay gets at least 960x500 px', () => {
        const z = computeUiScale(844, 390);
        expect(z).toBeLessThan(1);
        expect(844 / z).toBeGreaterThanOrEqual(959);
        expect(390 / z).toBeGreaterThanOrEqual(499);
    });
});
