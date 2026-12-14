// v2(햄도쿠 스타일) 개발 서버 — 워크트리 전용 3200 포트
import { defineConfig, mergeConfig } from 'vite'
import base from './vite.config.js'

export default mergeConfig(
  base,
  defineConfig({
    server: { port: 3200, strictPort: true, hmr: { clientPort: 3200 } },
  }),
)
