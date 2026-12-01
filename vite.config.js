import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  test: {
    // 규칙 테스트(rules-tests/)는 에뮬레이터가 있어야 해서 `npm run test:rules`로 따로 돌린다.
    exclude: ['node_modules/**', 'rules-tests/**']
  }
})
