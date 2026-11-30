import { defineConfig } from 'vite';

// host/allowedHosts so the dev server works inside Replit's webview/proxy.
export default defineConfig({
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
    chunkSizeWarningLimit: 900,
  },
});
