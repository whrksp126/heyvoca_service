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
 * 걷는 토끼 · 진행 바 · 지금 단계만 보여 준다(로고는 2026-12-22 뺐다).
 *   message: 지금 하는 단계(실제 작업 이름)
 *   detail: 그 아래 작은 줄 — 지금 받는 그림 수·받은 파일 이름 등 실제 진행
 */
export default function Splash({ message = '', detail = '' }) {
  const still = useReducedMotion()
  // 배경이 늘 밝은 크림이라 상태 표시줄 글자는 진하게 — 휴대폰이 다크 모드여도 시간·배터리가 보이게
  useEffect(() => pushStatusBarOverride(document.documentElement.dataset.hvTheme === 'night' ? 'light-content' : 'dark-content'), [])
  // 번들 전 첫 화면(index.html #hv-boot)을 이 화면이 덮은 뒤 걷는다
  useEffect(() => { document.getElementById('hv-boot')?.remove() }, [])
  return (
    <div className="fixed inset-0 z-[9999] flex flex-col items-center overflow-hidden font-hv" style={{ ...UNIT_STYLE, background: 'var(--hv-page)', color: INK }}>
      <Backdrop />
      <div style={{ flex: 1 }} />

      {/* index.html 의 첫 화면(#hv-boot)과 같은 자리·크기 — 번들이 뜨기 전부터 같은 그림이 이어진다 */}
      <div aria-hidden className={`pointer-events-none relative hv-walk ${still ? 'hv-still' : ''}`} style={{ height: u(180) }} />

      <div style={{ flex: 1 }} />

      {/* 진행 바 — 채워지는 바가 아니라 '진행 중'을 보여 주는 움직이는 바 + 지금 하는 일(짧게 자주 바뀐다) */}
      <div className="relative flex flex-col items-stretch" style={{ width: u(280), marginBottom: `calc(env(safe-area-inset-bottom) + ${u(64)})` }}>
        <div className="flex items-end" style={{ marginBottom: u(8), height: u(18) }}>
          <span key={message.replace(/[\d/()]|남은|개/g, '')} className="hv-body break-keep hv-splash-msg" style={{ fontSize: u(14), fontWeight: 600, color: INK }}>{message}</span>
        </div>
        <div className="relative overflow-hidden" style={{ height: u(12), borderRadius: u(6), background: 'var(--c-EFE3D1,#EFE3D1)', boxShadow: `inset 0 ${u(1.5)} 0 rgba(120,85,55,.10)` }}>
          <div className={`absolute inset-y-0 ${still ? '' : 'hv-ind'}`} style={{ width: '38%', left: still ? '31%' : undefined, borderRadius: u(6), background: 'var(--c-FD9F76,#FD9F76)' }} />
        </div>
        <div className="hv-body truncate" style={{ height: u(42), paddingTop: u(8), fontSize: u(11.5), color: SUB }}>{detail}</div>
      </div>
      <style>{`.hv-ind{animation:hv-ind 1.3s ease-in-out infinite}@keyframes hv-ind{0%{left:-40%}100%{left:102%}}.hv-splash-msg{animation:hv-msg .28s ease-out}@keyframes hv-msg{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}`}</style>
    </div>
  )
}
