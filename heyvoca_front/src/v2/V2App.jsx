import { Routes, Route, Navigate } from 'react-router-dom'
import './styles/tokens.css'
import DevPreview from './pages/DevPreview'

/** v2 앱 루트 — 기존 Provider/Context 와 무관한 별도 트리. 라우트 /v2/* */
export default function V2App() {
  return (
    <div className="hv-root h-full w-full overflow-y-auto overflow-x-hidden font-hv">
      <Routes>
        <Route path="/v2/dev" element={<DevPreview />} />
        <Route path="/v2/*" element={<Navigate to="/v2/dev" replace />} />
      </Routes>
    </div>
  )
}
