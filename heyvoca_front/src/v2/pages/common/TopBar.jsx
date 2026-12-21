import usePress from '../../components/usePress'
import { u } from '../home/scale'

/** 둥근 크림 버튼(뒤로·공유·보기) — 홈 우측 상단 버튼과 같은 결 */
export function RoundBtn({ label, onPress, size = 32, children }) {
  const { pressed, handlers } = usePress(onPress, { minMs: 90 })
  return (
    <button type="button" aria-label={label} {...handlers}
      className="flex select-none touch-manipulation items-center justify-center rounded-full transition-transform duration-[80ms]"
      style={{
        width: u(size), height: u(size), background: 'var(--c-FFFDF8,#FFFDF8)',
        boxShadow: `0 ${u(2)} ${u(6)} rgba(120,90,60,.16), 0 ${u(1)} 0 rgba(120,90,60,.08)`,
        transform: pressed ? 'scale(.88)' : 'none', filter: pressed ? 'brightness(.93)' : 'none',
      }}>
      {children}
    </button>
  )
}

export const BROWN = 'var(--c-8A5A3C,#8A5A3C)'
export const IcBack = () => (
  <svg viewBox="0 0 24 24" style={{ width: u(16), height: u(16) }} aria-hidden><path d="M15 4.5 L7.5 12 L15 19.5" stroke={BROWN} strokeWidth="3.4" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
)
