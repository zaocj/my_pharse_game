import { I18nManager, t } from '../i18n/I18nManager';
import { isTouchUi } from '../platform/Device';

/**
 * Full-screen "turn your device sideways" card for phones/tablets held upright. Shown purely by CSS
 * (body.is-portrait-blocked); the Game scene pauses itself through onPortraitBlockedChange.
 */
export function installRotatePrompt(): void {
    if (typeof document === 'undefined' || !isTouchUi() || document.getElementById('bb-rotate')) return;
    const el = document.createElement('div');
    el.id = 'bb-rotate';
    el.setAttribute('role', 'alert');
    const render = () => {
        el.innerHTML = `
            <div class="bb-rotate-card">
                <div class="bb-rotate-phone" aria-hidden="true"><span></span></div>
                <div class="bb-rotate-title">${t('rotate.title')}</div>
                <div class="bb-rotate-text">${t('rotate.text')}</div>
            </div>
        `;
    };
    render();
    I18nManager.getInstance().subscribe(render);
    document.body.appendChild(el);
}
