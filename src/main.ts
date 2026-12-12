import StartGame from './game/main';
import { initPlatform, loadingStart } from './game/platform/CrazyGames';
import { initDevice } from './game/platform/Device';
import { installRotatePrompt } from './game/ui/RotatePrompt';

document.addEventListener('DOMContentLoaded', () => {
    // The CrazyGames SDK (when present) must finish init before saves are read; without it this resolves at once
    void initPlatform().then(() => {
        // After the SDK: its systemInfo decides phone/tablet/desktop controls
        initDevice();
        installRotatePrompt();
        loadingStart();
        StartGame('game-container');
    });
});
