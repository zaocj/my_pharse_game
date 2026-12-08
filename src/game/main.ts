import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH, PALETTE } from './config/constants';
import { Boot } from './scenes/Boot';
import { Game as MainGame } from './scenes/Game';
import { GameOver } from './scenes/GameOver';
import { MainMenu } from './scenes/MainMenu';
import { Preloader } from './scenes/Preloader';
import { patchTextResolution, RENDER_SCALE } from './systems/RenderScale';

patchTextResolution();

const config: Phaser.Types.Core.GameConfig = {
    type: Phaser.AUTO,
    parent: 'game-container',
    backgroundColor: PALETTE.bgHex,
    antialias: true,
    disableContextMenu: true,
    scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH,
        // Real pixels = layout size x RENDER_SCALE; scenes zoom their camera to match (see RenderScale.ts)
        width: GAME_WIDTH * RENDER_SCALE,
        height: GAME_HEIGHT * RENDER_SCALE,
    },
    scene: [Boot, Preloader, MainMenu, MainGame, GameOver],
};

const StartGame = (parent: string) => {
    return new Phaser.Game({
        ...config,
        parent,
        scale: {
            ...config.scale,
            parent,
        },
    });
};

export default StartGame;
