import { defineConfig } from 'vitest/config';

// Runs in Node: tests must mock anything that imports React Native or Expo.
export default defineConfig({ test: { environment: 'node', include: ['tests/**/*.test.ts'] } });
