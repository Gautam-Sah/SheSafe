import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    env: {
      NODE_ENV: 'test',
      JWT_SECRET: 'test-secret-that-is-long-enough-for-tests-123456',
      MONGODB_URI: 'mongodb://127.0.0.1:27017/women-safety-test',
      CORS_ORIGINS: '*',
    },
  },
});
