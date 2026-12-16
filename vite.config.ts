import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // Relative URLs let the same build work at any GitHub Pages path.
  base: './',
  plugins: [react()],
  test: {
    include: ['tests/unit/**/*.test.ts', 'tests/property/**/*.test.ts'],
    testTimeout: 60_000,
  },
});
