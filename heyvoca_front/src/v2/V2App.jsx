import IdleSaver from './pages/common/IdleSaver'
import { useEffect, useRef } from 'react'
import { Routes, Route, Navigate, useSearchParams, useLocation, useNavigate } from 'react-router-dom'
import './styles/tokens.css'
import './styles/themes.css'
import { setDefaultStatusBarStyle } from '../utils/statusBarManager'
import DevPreview from './pages/DevPreview'
import Home from './pages/Home'
import Study from './pages/learn/LearnScreen'
import { peekSnap } from './pages/learn/learnSnap'
import Splash from './pages/Splash'
import { OverlayProvider, useOverlay } from './overlay'
import { runBackHandler } from './lib/back'
import { bgm, unlockAudio } from './lib/feel'
import { getCtx } from './lib/feel/audioCtx'
import { nativeAudioOn } from './lib/feel/nativeAudio'
import { preloadFeelNative } from './lib/feel/nativePreload'
import { useSettings } from './api/settings'
import { installStableViewport } from './lib/stableViewport'

installStableViewport()
// Android 앱은 웹뷰를 내비 바 위에서 끝낸다 — 새 웹뷰가 알려 주는 아래 safe-area 를 또 더하면 키보드·버튼 아래가 빈다
if (typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent)) document.documentElement.style.setProperty('--hv-sab', '0px')

/** 스플래시 미리보기(/v2/splash?p=0.6) — 실제 스플래시는 첫 화면(pages/Index.jsx)에서 나온다 */
let resumeChecked = false // 페이지가 새로 열릴 때 한 번만

function SplashPreview() {
  const [params] = useSearchParams()
  return <Splash progress={+(params.get("p") ?? 0.43)} message="단어장을 불러오는 중" step={3} total={7} />
}

/**
 * 뒤로가기 다리 — 앱이 부르는 window.onBackPressed 를 v2 단계(lib/back.js)로 처리한다.
 * 홈에서는 '한 번 더 누르면 앱이 종료돼요' 토스트(v2 토스트) → 2초 안에 다시 누르면 종료.
 */
function BackBridge() {
  const ov = useOverlay()
  const loc = useLocation()
  const navigate = useNavigate()
  const st = useRef({ ov, loc, navigate, exitAt: 0 })
  st.current.ov = ov; st.current.loc = loc; st.current.navigate = navigate
  useEffect(() => {
    const prev = window.onBackPressed
    const handler = (opts = {}) => {
      if (window.__hvNotices?.length) { if (opts?.direction !== 'horizontal') window.__hvNotices[window.__hvNotices.length - 1](); return }
      const { ov: o, loc: l, navigate: nav } = st.current
      const horizontal = opts?.direction === 'horizontal'
      const depth = o.depth()
      if (depth > 0) {
        if (runBackHandler(depth)) return
        o.closeTop()
        return
      }
      if (runBackHandler(0)) return
      if (l.pathname === '/v2' || l.pathname === '/v2/') {
        if (horizontal) return // iOS 가장자리 스와이프로는 앱을 끄지 않는다
        const now = Date.now()
        if (now - st.current.exitAt < 2000) {
          st.current.exitAt = 0
          try { window.ReactNativeWebView?.postMessage(JSON.stringify({ type: 'closeApp' })) } catch { /* noop */ }
          return
        }
        st.current.exitAt = now
        o.toast('한 번 더 누르면 앱이 종료돼요', { anchor: 'bottom' })
        return
      }
      nav('/v2', { replace: true })
    }
    window.onBackPressed = handler
    return () => { if (window.onBackPressed === handler) window.onBackPressed = prev }
  }, [])
  return null
}

/** 화면 테마 — 설정값을 <html data-hv-theme> 로. 다음 실행 첫 화면(설정 받기 전)도 같은 색이 되게 기억해 둔다. */
const THEMES = ['cream', 'blossom', 'mint', 'sky', 'night']
try { const t = localStorage.getItem('hv2_theme'); if (THEMES.includes(t)) document.documentElement.dataset.hvTheme = t } catch { /* noop */ }
/** 앱(네이티브) 상태 표시줄·바탕 — 밤 농장은 어두운 바탕이라 흰 글자, 나머지는 진한 글자 */
function applyNativeTheme(v) {
  const dark = v === 'night'
  setDefaultStatusBarStyle(dark ? 'light-content' : 'dark-content')
  const rn = typeof window !== 'undefined' && window.ReactNativeWebView
  if (!rn) return
  try { rn.postMessage(JSON.stringify({ type: 'setNativeTheme', props: { theme: dark ? 'dark' : 'light' } })) } catch { /* noop */ }
}
function ThemeSync() {
  const t = useSettings().data?.theme
  useEffect(() => {
    if (!t) return
    const v = THEMES.includes(t) ? t : 'cream'
    document.documentElement.dataset.hvTheme = v
    try { localStorage.setItem('hv2_theme', v) } catch { /* noop */ }
    applyNativeTheme(v)
  }, [t])
  return null
}

/** v2 앱 루트 — 기존 Provider/Context 와 무관한 별도 트리. 라우트 /v2/* (하단 탭 없음) */
export default function V2App() {
  const location = useLocation()
  const navigate = useNavigate()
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

  // 상태 표시줄 — v2 는 밝은 크림 배경뿐이다. 앱이 휴대폰 다크 모드(또는 예전 다크 테마)를 따라
  // 흰 글자로 그리면 시간·배터리가 안 보이므로, 앱 테마를 밝게 맞추고 글자를 진하게 고정한다.
  useEffect(() => {
    const rn = typeof window !== 'undefined' && window.ReactNativeWebView
    if (!rn) return
    try {
      const dark = document.documentElement.dataset.hvTheme === 'night'
      rn.postMessage(JSON.stringify({ type: 'setNativeTheme', props: { theme: dark ? 'dark' : 'light' } }))
      rn.postMessage(JSON.stringify({ type: 'setStatusBarStyle', style: dark ? 'light-content' : 'dark-content' }))
    } catch { /* noop */ }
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
    // 새 앱 — 소리를 앱이 튼다. 로딩 화면을 거치지 않고 들어왔으면 여기서 넘기고, 웹으로 틀던 배경음은 앱으로 옮긴다
    if (nativeAudioOn()) {
      preloadFeelNative().then(() => { if (bgm.isPlaying() && !bgm.isNative()) { bgm.stop(); bgm.start() } })
    }
    // 앱(웹뷰)은 터치 없이 소리 재생이 허용돼 있다(mediaPlaybackRequiresUserAction=false) → 바로 시작.
    // 그래도 막혀 있으면(오디오가 깨어나지 않으면) 위 첫 터치 대기로 넘어간다.
    if (typeof window !== 'undefined' && window.ReactNativeWebView) {
      unlockAudio()
      bgm.start()
      setTimeout(() => { if (getCtx()?.state === 'running') { window.removeEventListener('pointerdown', start, true); window.removeEventListener('keydown', start, true) } }, 800)
    }
    return () => {
      window.removeEventListener('pointerdown', start, true)
      window.removeEventListener('keydown', start, true)
      bgm.stop?.()
    }
  }, [])

  // 화면이 오래 꺼져 OS 가 앱을 정리했다가 다시 켜진 경우 — 하던 학습이 있으면 홈 대신 그 학습으로 바로 돌아간다
  useEffect(() => {
    if (resumeChecked) return
    resumeChecked = true
    if (location.pathname !== '/v2') return
    const s = peekSnap()
    if (s) navigate(`/v2/study?mode=${s.mode === 'new' ? 'plant' : s.mode}`, { replace: false })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="hv-root hv-app-root h-full w-full overflow-y-auto overflow-x-hidden font-hv">
      <OverlayProvider>
        <BackBridge />
        <ThemeSync />
        <IdleSaver />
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
