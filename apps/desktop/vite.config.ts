/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Tauri expects a fixed dev port and serves the built `dist/` in production.
const host = process.env.TAURI_DEV_HOST;

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  clearScreen: false,
  server: { port: 1420, strictPort: true, host: host || false },
  envPrefix: ['VITE_', 'TAURI_ENV_'],
  define: {
    // Development fixtures exist only in `vite --mode fixtures`; any other build strips them.
    __LB_FIXTURES__: JSON.stringify(mode === 'fixtures'),
  },
  build: {
    target: 'es2022',
    sourcemap: mode !== 'production',
    chunkSizeWarningLimit: 900,
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
  },
}));
