import { defineConfig } from 'vitest/config';

/**
 * Vitest configuration.
 *
 * Phase 0 scaffolding: pure-node unit tests only. Phase 1 will add a separate
 * project for D1 integration tests (miniflare + better-sqlite3). Keep this
 * config narrow until that lands.
 */
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'workers/**/src/**/*.test.ts'],
    exclude: ['e2e/**', 'node_modules/**', 'dist/**'],
    environment: 'node',
    globals: false,
    reporters: ['default'],
    coverage: {
      include: ['src/core/**', 'src/lib/**', 'src/features/**'],
      exclude: ['**/*.test.ts', 'src/pages/**', 'src/components/**'],
    },
  },
  resolve: {
    alias: {
      '@': new URL('./src', import.meta.url).pathname,
      '@core': new URL('./src/core', import.meta.url).pathname,
      '@features': new URL('./src/features', import.meta.url).pathname,
      '@ui': new URL('./src/ui', import.meta.url).pathname,
    },
  },
});
