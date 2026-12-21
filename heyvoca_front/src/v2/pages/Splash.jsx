import { useEffect } from 'react'
import '../styles/themes.css'
import { useReducedMotion } from 'framer-motion'
import { pushStatusBarOverride } from '../../utils/statusBarManager'
import Backdrop from './home/Backdrop'
import { u, UNIT_STYLE } from './home/scale'
import '../styles/tokens.css'

const INK = 'var(--c-5B3A30,#5B3A30)'
const SUB = 'var(--c-9C8574,#9C8574)'

/**
 * 웹 데이터 로딩 스플래시 — 앱 시작 스플래시(회사 로고 그리기)가 끝난 뒤 이어서 나온다.
 * 그림 연출 없이 로고 · 진행 바 · 지금 단계만 보여 준다.
 *   progress 0~1, message: 지금 하는 일, step/total: 몇 번째 단계인지(없으면 숨김)
 */
export default function Splash({ progress = 0, message = '', step, total }) {
  const still = useReducedMotion()
  // 배경이 늘 밝은 크림이라 상태 표시줄 글자는 진하게 — 휴대폰이 다크 모드여도 시간·배터리가 보이게
  useEffect(() => pushStatusBarOverride(document.documentElement.dataset.hvTheme === 'night' ? 'light-content' : 'dark-content'), [])
  // 번들 전 첫 화면(index.html #hv-boot)을 이 화면이 덮은 뒤 걷는다
  useEffect(() => { document.getElementById('hv-boot')?.remove() }, [])
  const p = Math.max(0.03, Math.min(1, progress))
  const pct = Math.round(p * 100)
  return (
    <div className="fixed inset-0 z-[9999] flex flex-col items-center overflow-hidden font-hv" style={{ ...UNIT_STYLE, background: 'var(--hv-page)', color: INK }}>
      <Backdrop />
      <div style={{ flex: 1 }} />

      {/* index.html 의 첫 화면(#hv-boot)과 같은 자리·크기 — 번들이 뜨기 전부터 같은 그림이 이어진다 */}
      <img src="/hv/wordmark.webp" alt="HeyVoca" draggable={false} className="pointer-events-none relative select-none" style={{ width: u(230) }} />
      <div aria-hidden className={`pointer-events-none relative hv-walk ${still ? 'hv-still' : ''}`} style={{ height: u(180), marginTop: u(26) }} />

      <div style={{ flex: 1 }} />

      {/* 진행 바 + 단계 — 화면 아래쪽 */}
      <div className="relative flex flex-col items-stretch" style={{ width: u(280), marginBottom: `calc(env(safe-area-inset-bottom) + ${u(64)})` }}>
        <div className="flex items-end justify-between" style={{ marginBottom: u(8) }}>
          <span key={message} className="hv-body break-keep" style={{ fontSize: u(14), fontWeight: 600, color: INK }}>{message}</span>
          <span className="hv-body tabular-nums" style={{ fontSize: u(13), fontWeight: 600, color: SUB }}>{pct}%</span>
        </div>
        <div className="relative overflow-hidden" style={{ height: u(12), borderRadius: u(6), background: 'var(--c-EFE3D1,#EFE3D1)', boxShadow: `inset 0 ${u(1.5)} 0 rgba(120,85,55,.10)` }}>
          <div className="absolute inset-y-0 left-0" style={{ width: `${pct}%`, borderRadius: u(6), background: 'var(--c-FD9F76,#FD9F76)', transition: 'width .4s ease-out' }} />
        </div>
        {(
          <div className="flex items-center justify-center" style={{ marginTop: u(14), gap: u(6), height: u(6) }}>
            {Array.from({ length: total || 0 }, (_, i) => (
              <span key={i} className="rounded-full" style={{ width: u(i + 1 === step ? 16 : 6), height: u(6), background: i + 1 < step ? 'var(--c-FD9F76,#FD9F76)' : i + 1 === step ? 'var(--c-F5B795,#F5B795)' : 'var(--c-E6D8C4,#E6D8C4)', transition: 'all .3s' }} />
            ))}
          </div>
        )}
        <span className="hv-body text-center" style={{ marginTop: u(6), fontSize: u(12), lineHeight: u(16), height: u(16), color: SUB }}>{total > 0 ? `${Math.min(step, total)} / ${total} 단계` : ''}</span>
      </div>
    </div>
  )
}
