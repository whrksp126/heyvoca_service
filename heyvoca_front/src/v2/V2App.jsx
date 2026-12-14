import { useEffect } from 'react'
import { Routes, Route, Navigate, useSearchParams } from 'react-router-dom'
import './styles/tokens.css'
import DevPreview from './pages/DevPreview'
import Home from './pages/Home'
import Study from './pages/study/StudyScreen'
import { OverlayProvider } from './overlay'

/** v2 앱 루트 — 기존 Provider/Context 와 무관한 별도 트리. 라우트 /v2/* (하단 탭 없음) */
export default function V2App() {
  const [params] = useSearchParams()

  // /v2?hv2=1 로 들어오면 개발 플래그를 켠다 → 이후 로그인하면 /v2 로 진입
  useEffect(() => {
    if (params.get('hv2') === '1') localStorage.setItem('hv2', '1')
  }, [params])

  return (
    <div className="hv-root h-full w-full overflow-y-auto overflow-x-hidden font-hv">
      <OverlayProvider>
        <Routes>
          <Route path="/v2" element={<Home />} />
          <Route path="/v2/study" element={<Study />} />
          <Route path="/v2/dev" element={<DevPreview />} />
          <Route path="/v2/*" element={<Navigate to="/v2" replace />} />
        </Routes>
      </OverlayProvider>
    </div>
  )
}
