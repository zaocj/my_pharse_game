import { MusicEngine } from '../audio/MusicEngine';
import { SoundSynth } from '../audio/SoundSynth';
import { t } from '../i18n/I18nManager';
import { MetaSaveManager } from '../state/MetaSaveManager';

/** Inline settings controls markup (reused by both the full-screen Main Menu drawer and Pause settings modal). */
export function renderSettingsControlsHtml(): string {
    const meta = MetaSaveManager.getInstance();
    const pct = (v: number) => Math.round(v * 100);
    return `
        <div class="bb-settings-body">
            <label class="bb-setting-row">
                <span class="bb-setting-name">${t('settings.music')}</span>
                <input type="range" min="0" max="100" step="5" value="${pct(meta.getMusicVolume())}" data-setting="music" />
                <span class="bb-setting-val" data-val="music">${pct(meta.getMusicVolume())}%</span>
            </label>
            <label class="bb-setting-row">
                <span class="bb-setting-name">${t('settings.sfx')}</span>
                <input type="range" min="0" max="100" step="5" value="${pct(meta.getSfxVolume())}" data-setting="sfx" />
                <span class="bb-setting-val" data-val="sfx">${pct(meta.getSfxVolume())}%</span>
            </label>
            <label class="bb-setting-row bb-setting-toggle">
                <span class="bb-setting-text">
                    <span class="bb-setting-name">${t('settings.reduceShake')}</span>
                    <span class="bb-setting-hint">${t('settings.reduceShakeHint')}</span>
                </span>
                <input type="checkbox" class="bb-switch" data-setting="shake" ${meta.isReduceShake() ? 'checked' : ''} />
            </label>
            <div class="bb-setting-row bb-setting-toggle">
                <span class="bb-setting-text">
                    <span class="bb-setting-name">${t('settings.tutorial')}</span>
                    <span class="bb-setting-hint">${t('settings.tutorialHint')}</span>
                </span>
                <button class="bb-btn bb-btn-ghost bb-setting-btn" type="button" data-setting="tutorial" ${meta.isTutorialDone() ? '' : 'disabled'}>
                    ${meta.isTutorialDone() ? t('settings.tutorialReplay') : t('settings.tutorialQueued')}
                </button>
            </div>
            ${SoundSynth.getInstance().isMuted() ? `<p class="bb-setting-note">${t('settings.mutedNote')}</p>` : ''}
        </div>
    `;
}

/** Binds sliders and toggles rendered by `renderSettingsControlsHtml` inside `root`. */
export function bindSettingsControls(root: HTMLElement): void {
    const meta = MetaSaveManager.getInstance();
    const bindSlider = (key: 'music' | 'sfx') => {
        const input = root.querySelector<HTMLInputElement>(`[data-setting="${key}"]`);
        const label = root.querySelector<HTMLElement>(`[data-val="${key}"]`);
        if (!input) return;
        const apply = (persist: boolean) => {
            const v = Number(input.value) / 100;
            if (label) label.textContent = `${Math.round(v * 100)}%`;
            if (key === 'music') {
                meta.setMusicVolume(v, persist);
                MusicEngine.getInstance().setVolume(v);
            } else {
                meta.setSfxVolume(v, persist);
                SoundSynth.getInstance().setSfxVolume(v);
            }
        };
        input.addEventListener('input', () => apply(false));
        input.addEventListener('change', () => {
            apply(true);
            if (key === 'sfx') SoundSynth.getInstance().play('coin');
        });
        // Keep arrow keys etc. away from the game's keyboard handlers
        input.addEventListener('keydown', (e) => e.stopPropagation());
    };
    bindSlider('music');
    bindSlider('sfx');

    root.querySelector<HTMLInputElement>('[data-setting="shake"]')?.addEventListener('change', (e) => {
        meta.setReduceShake((e.target as HTMLInputElement).checked);
    });

    const tutorialBtn = root.querySelector<HTMLButtonElement>('[data-setting="tutorial"]');
    tutorialBtn?.addEventListener('click', (e) => {
        e.stopPropagation();
        meta.setTutorialDone(false);
        tutorialBtn.disabled = true;
        tutorialBtn.textContent = t('settings.tutorialQueued');
    });
}

/**
 * Settings sheet: music / effects volume and "reduce screen shake".
 * Opens on top of whatever `host` holds (main menu root or the pause modal slot).
 */
export function openSettingsPanel(host: HTMLElement, onClose?: () => void): void {
    host.querySelector('.bb-settings-layer')?.remove();

    const layer = document.createElement('div');
    layer.className = 'bb-modal-backdrop bb-settings-layer';
    layer.innerHTML = `
        <div class="bb-paper-card bb-settings-card" role="dialog" aria-label="${t('settings.title')}">
            <div class="bb-badge bb-badge-slate">${t('settings.badge')}</div>
            <h2 class="bb-modal-title">${t('settings.title')}</h2>
            ${renderSettingsControlsHtml()}
            <button class="bb-btn bb-btn-primary" data-action="settings-close">${t('settings.done')}</button>
        </div>
    `;
    host.appendChild(layer);
    bindSettingsControls(layer);

    const close = () => {
        layer.remove();
        onClose?.();
    };
    layer.querySelector('[data-action="settings-close"]')?.addEventListener('click', (e) => {
        e.stopPropagation();
        close();
    });
    layer.addEventListener('click', (e) => {
        e.stopPropagation();
        if (e.target === layer) close();
    });
}
