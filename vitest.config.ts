import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['server/**/*.test.ts', 'src/**/*.test.ts'],
    environment: 'node',
    env: { APP_ENV: 'test' },
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
})
