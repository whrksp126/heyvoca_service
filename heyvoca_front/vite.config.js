// vite.config.js
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

// VITE_ENV: local | development | production
// NODE_ENV는 Vite가 dev 실행 시 'development'로 덮어쓰므로 VITE_ENV 사용
const NODE_ENV = process.env.VITE_ENV || 'local'

// 도메인 매핑 (HMR용)
const domainMap = {
  local: 'localhost',
  development: 'dev-heyvoca-front.ghmate.com',
  production: 'heyvoca-front.ghmate.com',
}

// 허용 호스트 (프록시/쿠키/WS 보안 관련)
const allowedHosts = ['localhost']
if (NODE_ENV === 'development') allowedHosts.push(domainMap.development)
if (NODE_ENV === 'production') allowedHosts.push(domainMap.production)

// HMR: 로컬은 nginx 외부 포트(3100)로 WS, 그 외는 wss+도메인:443
// dev 서버(dev-heyvoca-front)는 git pull 뒤 컨테이너를 새로 띄워 반영한다 — 실시간 HMR 이 필요 없다.
// 게다가 앱을 백그라운드에 두면 웹뷰의 HMR 웹소켓이 끊기고, 돌아오면 Vite 가 '서버 재시작'으로 보고
// location.reload() 해서 학습 중이던 화면이 처음부터 다시 시작됐다(2026-12-22 QA). 그래서 local 만 켠다.
const hmr = NODE_ENV === 'local' ? { clientPort: 3100 } : false

// 빌드마다 `dist/version.json` 을 남긴다 — 배포 후 **이미 열려 있는 탭**이 자기가 낡았음을 알 수 있는
//  유일한 근거다. 값은 번들 파일명에 박힌 콘텐츠 해시라서 **내용이 바뀔 때만** 바뀐다(같은 코드를 다시
//  배포하면 그대로 = 불필요한 새로고침이 없다).
//
//  왜 이게 필요한가: 배포하면 이전 해시 자산이 서버에서 사라진다. 열려 있던 탭이 그 뒤에 폰트·wasm·
//  이미지를 요청하면 404 가 나고, 사용자에겐 원인 모를 깨짐으로 보인다. 예전에는 백엔드 `web_version`
//  을 **손으로** 올려야 새로고침이 걸렸고, 잊으면 그대로 방치됐다.
function buildFingerprintPlugin() {
  return {
    name: 'heyvoca-build-fingerprint',
    apply: 'build',
    generateBundle(_options, bundle) {
      const entry = Object.keys(bundle)
        .filter((name) => name.endsWith('.js'))
        .sort()
        .join('|');
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify({ build: entry || 'unknown' }, null, 2),
      });
    },
  };
}

export default defineConfig({
  plugins: [
    buildFingerprintPlugin(),
    // React Compiler - 점진적 적용 (annotation 모드)
    // "use memo" 디렉티브가 있는 컴포넌트만 컴파일
    react({
      babel: {
        plugins: [
          [
            'babel-plugin-react-compiler',
            {
              // React 18을 사용하므로 target 명시
              target: '18',
              // annotation 모드: "use memo" 디렉티브가 있는 컴포넌트만 컴파일
              // 점진적 적용에 최적화된 모드
              compilationMode: 'annotation',
              // 에러 시 빌드 실패 방지 (점진적 적용 시 필수)
              panicThreshold: 'none',
            },
          ],
        ],
      },
    }),
  ],
  resolve: {
    alias: { '@': path.resolve(__dirname, './src') },
  },
  // 농장 씬(동적 import)의 three 를 처음부터 함께 사전 번들 → 첫 진입 때 재최적화로 React 두 벌 로딩되는 문제 방지
  optimizeDeps: { include: ['three'] },
  base: '/',
  server: {
    host: '0.0.0.0',
    port: 3000,
    strictPort: true,
    cors: true,
    hmr,
    allowedHosts,
    watch: {
      usePolling: true,
      interval: 300,
    },
  },
  // dev 서버(dev-heyvoca-front)는 묶은 빌드를 vite preview 로 내보낸다(docker-compose.dev.yml) — 개발 서버처럼
  // 파일 수백 개를 따로 받지 않아, 앱이 화면을 정리했다가 다시 불러와도 prod 처럼 1~2초에 뜬다(2026-12-22 QA).
  preview: {
    host: '0.0.0.0',
    port: 3000,
    strictPort: true,
    allowedHosts,
  },
  build: {
    outDir: 'dist',
  },
  css: {
    postcss: './postcss.config.cjs',
  },
})