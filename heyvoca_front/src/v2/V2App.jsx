import { useEffect } from 'react'
import { Routes, Route, Navigate, useSearchParams } from 'react-router-dom'
import './styles/tokens.css'
import DevPreview from './pages/DevPreview'
import Home from './pages/Home'
import Study from './pages/learn/LearnScreen'
import Splash from './pages/Splash'
import { OverlayProvider } from './overlay'
import { bgm, unlockAudio } from './lib/feel'

/** 스플래시 미리보기(/v2/splash?p=0.6) — 실제 스플래시는 첫 화면(pages/Index.jsx)에서 나온다 */
function SplashPreview() {
  const [params] = useSearchParams()
  return <Splash progress={+(params.get('p') ?? 0.5)} message="단어장을 불러오는 중" />
}

/** v2 앱 루트 — 기존 Provider/Context 와 무관한 별도 트리. 라우트 /v2/* (하단 탭 없음) */
export default function V2App() {
  const [params] = useSearchParams()

  // /v2?hv2=1 로 들어오면 개발 플래그를 켠다 → 이후 로그인하면 /v2 로 진입
  useEffect(() => {
    if (params.get('hv2') === '1') localStorage.setItem('hv2', '1')
  }, [params])

  // v2 는 화면 전체를 쓴다 — 기존 앱의 '가운데 최대 600px 열'(#root, --app-max-w)을 v2 에서만 푼다.
  // 넓은 화면 대응은 각 화면이 비율 단위(home/scale.js)로 직접 한다.
  useEffect(() => {
    const el = document.documentElement
    const prev = el.style.getPropertyValue('--app-max-w')
    el.style.setProperty('--app-max-w', 'none')
    return () => { if (prev) el.style.setProperty('--app-max-w', prev); else el.style.removeProperty('--app-max-w') }
  }, [])

  // 배경음 — 브라우저는 사용자 제스처 전에 소리를 못 내므로 첫 터치·키 입력에서 시작한다.
  // 설정의 '배경음' 을 끄면 bgm 이 스스로 멈추고, 다시 켜면 이어서 재생한다.
  useEffect(() => {
    const start = () => {
      unlockAudio()
      bgm.start()
      window.removeEventListener('pointerdown', start, true)
      window.removeEventListener('keydown', start, true)
    }
    window.addEventListener('pointerdown', start, true)
    window.addEventListener('keydown', start, true)
    return () => {
      window.removeEventListener('pointerdown', start, true)
      window.removeEventListener('keydown', start, true)
      bgm.stop?.()
    }
  }, [])

  return (
    <div className="hv-root h-full w-full overflow-y-auto overflow-x-hidden font-hv">
      <OverlayProvider>
        <Routes>
          <Route path="/v2" element={<Home />} />
          <Route path="/v2/study" element={<Study />} />
          <Route path="/v2/dev" element={<DevPreview />} />
          <Route path="/v2/splash" element={<SplashPreview />} />
          <Route path="/v2/*" element={<Navigate to="/v2" replace />} />
        </Routes>
      </OverlayProvider>
    </div>
  )
}
