import { defineConfig } from 'vitest/config';

export default defineConfig(({ command, isPreview }) => ({
  // GitHub Pages phục vụ game ở /run-games/
  base: command === 'build' || isPreview ? '/run-games/' : '/',
  server: { port: 5173, strictPort: true },
  build: { chunkSizeWarningLimit: 1200 },
  test: { include: ['tests/**/*.test.ts'] },
}));
