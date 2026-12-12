import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH, PALETTE } from './config/constants';
import { Boot } from './scenes/Boot';
import { Game as MainGame } from './scenes/Game';
import { GameOver } from './scenes/GameOver';
import { MainMenu } from './scenes/MainMenu';
import { Preloader } from './scenes/Preloader';
import { isTouchUi } from './platform/Device';
import { gameCanvasSize, patchTextResolution, RENDER_SCALE, trackTouchResize } from './systems/RenderScale';

patchTextResolution();

const SCROLL_KEY_CODES = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']);

const config: Phaser.Types.Core.GameConfig = {
    type: Phaser.AUTO,
    parent: 'game-container',
    backgroundColor: PALETTE.bgHex,
    antialias: true,
    disableContextMenu: true,
    input: {
        keyboard: {
            capture: [
                Phaser.Input.Keyboard.KeyCodes.UP,
                Phaser.Input.Keyboard.KeyCodes.DOWN,
                Phaser.Input.Keyboard.KeyCodes.LEFT,
                Phaser.Input.Keyboard.KeyCodes.RIGHT,
                Phaser.Input.Keyboard.KeyCodes.SPACE,
            ],
        },
    },
    scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH,
        // Real pixels = layout size x RENDER_SCALE; scenes zoom their camera to match (see RenderScale.ts)
        width: GAME_WIDTH * RENDER_SCALE,
        height: GAME_HEIGHT * RENDER_SCALE,
    },
    scene: [Boot, Preloader, MainMenu, MainGame, GameOver],
};

/**
 * Prevent iframe page scrolling on Arrow keys & Space across all scenes and modifier combos.
 * Attached on READY (bubble phase) so it always runs AFTER Phaser's KeyboardManager listener,
 * ensuring Phaser never skips events due to event.defaultPrevented.
 */
function installScrollKeyGuard(game: Phaser.Game): void {
    const onKeyDown = (event: KeyboardEvent) => {
        if (!SCROLL_KEY_CODES.has(event.code) && event.key !== ' ') return;
        const target = event.target;
        if (
            target instanceof HTMLElement &&
            (target.tagName === 'INPUT' ||
                target.tagName === 'TEXTAREA' ||
                target.tagName === 'SELECT' ||
                target.isContentEditable)
        ) {
            return;
        }
        event.preventDefault();
    };

    game.events.once(Phaser.Core.Events.READY, () => {
        window.addEventListener('keydown', onKeyDown, { passive: false });
    });
    game.events.once(Phaser.Core.Events.DESTROY, () => {
        window.removeEventListener('keydown', onKeyDown);
    });
}

const StartGame = (parent: string) => {
    // Phones/tablets: canvas = the landscape screen (no letterbox); the battle camera follows the hero
    const size = gameCanvasSize(isTouchUi());
    const game = new Phaser.Game({
        ...config,
        parent,
        scale: {
            ...config.scale,
            ...size,
            parent,
        },
    });
    installScrollKeyGuard(game);
    trackTouchResize(game);
    return game;
};

export default StartGame;
