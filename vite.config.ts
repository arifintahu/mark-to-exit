import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: { outDir: 'dist/client' },
  // `pnpm dev` serves the UI; run `pnpm start` alongside it for the API.
  server: { proxy: { '/api': 'http://127.0.0.1:8792' } },
  test: { include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'] },
});
