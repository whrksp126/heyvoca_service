import usePress from '../../components/usePress'
import { INK } from '../home/HomeParts'
import { u, UNIT_STYLE } from '../home/scale'
import { RoundBtn } from './TopBar'

const EDGE = 'var(--c-CDB89C,#CDB89C)'

const IcClose = () => (
  <svg viewBox="0 0 24 24" aria-hidden style={{ width: u(13), height: u(13) }}><path d="M6 6 L18 18 M18 6 L6 18" stroke="var(--c-8A5A3C,#8A5A3C)" strokeWidth="3.2" strokeLinecap="round" /></svg>
)

/**
 * 크림 바텀시트 틀 — 손잡이 · 가운데 제목 · 오른쪽 닫기 · 본문(넘치면 스크롤) · 아래 고정 영역.
 * openSheet(..., { bare: true }) 안에 넣어 쓴다.
 */
export function SheetFrame({ title, close, children, footer, maxHeight = '82dvh' }) {
  return (
    <div className="font-hv" style={{ ...UNIT_STYLE, color: INK }}>
      <div className="mx-auto flex flex-col overflow-hidden" style={{ maxWidth: u(560), maxHeight, background: 'var(--c-FFFBF0,#FFFBF0)', border: `${u(2)} solid ${EDGE}`, borderBottom: 'none', borderRadius: `${u(24)} ${u(24)} 0 0` }}>
        <div className="mx-auto shrink-0 rounded-full" style={{ marginTop: u(8), width: u(44), height: u(5), background: 'var(--c-E2D4BE,#E2D4BE)' }} />
        {title != null && (
          <div className="relative flex shrink-0 items-center justify-center" style={{ height: u(46) }}>
            <h2 style={{ fontSize: u(19) }}>{title}</h2>
            {close && <span className="absolute" style={{ right: u(16) }}><RoundBtn label="닫기" size={30} onPress={close}><IcClose /></RoundBtn></span>}
          </div>
        )}
        <div className="min-h-0 overflow-y-auto" style={{ padding: `${u(4)} ${u(20)} ${footer ? u(8) : `calc(env(safe-area-inset-bottom) + ${u(22)})`}` }}>{children}</div>
        {footer && <div className="shrink-0" style={{ padding: `${u(8)} ${u(20)} calc(env(safe-area-inset-bottom) + ${u(18)})` }}>{footer}</div>}
      </div>
    </div>
  )
}

/** 켜고 끄는 스위치 */
export function Toggle({ on, onChange, label, color = 'var(--c-7CC08A,#7CC08A)', edge = 'var(--c-5FA570,#5FA570)' }) {
  const { pressed, handlers } = usePress(() => onChange(!on), { minMs: 60 })
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} {...handlers}
      className="relative shrink-0 select-none touch-manipulation rounded-full"
      style={{ width: u(46), height: u(26), background: on ? color : 'var(--c-DCD3C6,#DCD3C6)', border: `${u(1.5)} solid ${on ? edge : 'var(--c-C2B6A6,#C2B6A6)'}`, boxShadow: `inset 0 ${u(2)} 0 rgba(0,0,0,.08)`, filter: pressed ? 'brightness(.92)' : 'none' }}>
      <span className="absolute rounded-full bg-white transition-[left] duration-150"
        style={{ top: u(2), left: on ? u(22) : u(2), width: u(19), height: u(19), boxShadow: `0 ${u(1)} ${u(2)} rgba(80,60,40,.25)` }} />
    </button>
  )
}

/** 고르는 칸(라디오처럼) — 고른 칸은 주황 테두리 + 체크 */
export function Choice({ selected, onPress, children, disabled, style }) {
  const { pressed, handlers } = usePress(disabled ? undefined : onPress, { minMs: 60 })
  return (
    <button type="button" aria-pressed={selected} disabled={disabled} {...handlers}
      className="relative flex select-none touch-manipulation items-center text-left transition-transform duration-[80ms]"
      style={{ borderRadius: u(14), background: selected ? 'var(--c-FFF4E2,#FFF4E2)' : 'var(--c-FFFDF8,#FFFDF8)', border: `${u(2)} solid ${selected ? 'var(--c-F29A4A,#F29A4A)' : 'var(--c-E6D8C2,#E6D8C2)'}`, transform: pressed ? 'scale(.97)' : 'none', opacity: disabled ? 0.55 : 1, ...style }}>
      {children}
      {selected && (
        <span aria-hidden className="absolute flex items-center justify-center rounded-full" style={{ right: u(-6), top: u(-6), width: u(20), height: u(20), background: 'var(--c-F29A4A,#F29A4A)', border: `${u(2)} solid var(--c-FFFFFF,#FFFFFF)` }}>
          <svg viewBox="0 0 12 10" style={{ width: u(10), height: u(9) }}><path d="M1.5 5.2 L4.6 8 L10.5 1.6" stroke="var(--c-FFFFFF,#FFFFFF)" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </span>
      )}
    </button>
  )
}
