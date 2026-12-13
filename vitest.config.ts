import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['test/*.test.ts'],
    // 离线 node:test 与消费方编译用例有独立运行入口，不由 Vitest 收集。
    exclude: ['test/offline/**', 'test/types/**'],
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
})
