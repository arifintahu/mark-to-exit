import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: { outDir: 'dist/client' },
  test: { include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'] },
});
