import StartGame from './game/main';
import { initPlatform, loadingStart } from './game/platform/CrazyGames';

document.addEventListener('DOMContentLoaded', () => {
    // The CrazyGames SDK (when present) must finish init before saves are read; without it this resolves at once
    void initPlatform().then(() => {
        loadingStart();
        StartGame('game-container');
    });
});
