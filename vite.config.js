import { defineConfig } from 'vite';

// host/allowedHosts so the dev server works inside Replit's webview/proxy.
export default defineConfig({
  // The game is served by server.py under /jogador/ (BEFOOT lives at /treinador/).
  base: '/jogador/',
  server: {
    host: '0.0.0.0',
    port: 5173,
    allowedHosts: true,
  },
  preview: {
    host: '0.0.0.0',
    port: 5173,
    allowedHosts: true,
  },
  build: {
    // Prebuilt output is committed so Replit's Run only needs Python.
    // (Not named dist/ on purpose.) Rebuild with `npm run build`.
    outDir: 'jogador_build',
    emptyOutDir: true,
    chunkSizeWarningLimit: 900,
  },
});
