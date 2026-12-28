import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.spec.ts', 'test/**/*.test.js'],
    coverage: { include: ['src/**/*.ts', 'public/**/*.js'] },
  },
});
