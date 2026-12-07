// Runs scripts/balance-sim.ts through Vite's TypeScript loader (no extra dependency needed).
// Usage: npm run sim            (waves 1-20)
//        npm run sim -- 30      (waves 1-30)
import { createServer } from 'vite';

const server = await createServer({
    configFile: false,
    logLevel: 'error',
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true, include: [] },
});
try {
    const sim = await server.ssrLoadModule('/scripts/balance-sim.ts');
    sim.main(process.argv.slice(2));
} finally {
    await server.close();
}
