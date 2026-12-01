import { defineConfig } from 'vitest/config'

// Firestore 규칙 테스트 — `npm run test:rules`(firebase emulators:exec가 에뮬레이터를 띄운 뒤 실행)
export default defineConfig({
  test: { include: ['rules-tests/**/*.test.js'], testTimeout: 20000, hookTimeout: 30000, fileParallelism: false }
})
