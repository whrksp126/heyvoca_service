// 학습 화면 연출 — MOTION_SOUND_HAPTIC.md §4 를 헤이보카 결로 옮긴 것.
// 도장: 2.2배에서 찍히듯 내려앉음(150ms) + 정답이면 별 8개 링 / 오답: 좌우 흔들림 / 콤보 단어 / 종이조각
import { motion } from 'framer-motion'
import { u, BASE_W, BASE_H } from '../home/scale'

/** 화면 단위 u 를 px 숫자로(CSS 애니메이션 값에 넣는다) */
export const unitPx = () => (typeof window === 'undefined' ? 1 : Math.min(window.innerWidth / BASE_W, window.innerHeight / BASE_H))

export const TONES = {
  idle: ['var(--c-FFFDF8,#FFFDF8)', 'var(--c-E3D3BC,#E3D3BC)', 'var(--c-5B3A30,#5B3A30)'],
  pick: ['var(--c-FFF1E2,#FFF1E2)', 'var(--c-F5A867,#F5A867)', 'var(--c-C9663F,#C9663F)'],
  good: ['var(--c-EAF6E5,#EAF6E5)', 'var(--c-8FCB83,#8FCB83)', 'var(--c-3F7F35,#3F7F35)'],
  bad: ['var(--c-FCE9E6,#FCE9E6)', 'var(--c-E89B92,#E89B92)', 'var(--c-C4503F,#C4503F)'],
  miss: ['var(--c-FFF4F1,#FFF4F1)', 'var(--c-EDB6AE,#EDB6AE)', 'var(--c-B4483A,#B4483A)'], // 카드 맞추기 — 틀렸던 기록(다시 고를 수 있음)
  show: ['var(--c-FFF7E0,#FFF7E0)', 'var(--c-E8C97A,#E8C97A)', 'var(--c-94701C,#94701C)'],
  hint: ['var(--c-FFF8D6,#FFF8D6)', 'var(--c-F2CF5B,#F2CF5B)', 'var(--c-94701C,#94701C)'],
}

const Check = ({ color, size }) => (
  <svg viewBox="0 0 16 16" aria-hidden style={{ width: u(size), height: u(size) }}><path d="M3 8.5 L6.5 12 L13 4.5" stroke={color} strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
)
const Cross = ({ color, size }) => (
  <svg viewBox="0 0 16 16" aria-hidden style={{ width: u(size), height: u(size) }}><path d="M4 4 L12 12 M12 4 L4 12" stroke={color} strokeWidth="2.6" strokeLinecap="round" /></svg>
)

/** 별 8개가 둥글게 퍼졌다 사라진다(약 0.5s) */
export function StarBurst({ color = 'var(--c-F7C948,#F7C948)', r = 30, size = 9 }) {
  const k = unitPx()
  return (
    <span aria-hidden className="pointer-events-none absolute left-1/2 top-1/2" style={{ width: 0, height: 0 }}>
      {Array.from({ length: 8 }, (_, i) => {
        const a = (i / 8) * Math.PI * 2 + 0.2
        return (
          <svg key={i} viewBox="0 0 20 20" className="hv-bit" style={{ width: u(size), height: u(size), left: u(-size / 2), top: u(-size / 2), '--x': `${Math.cos(a) * r * k}px`, '--y': `${Math.sin(a) * r * k}px`, animation: 'hv-star .55s ease-out both' }}>
            <path d="M10 0 C11 7 13 9 20 10 C13 11 11 13 10 20 C9 13 7 11 0 10 C7 9 9 7 10 0 Z" fill={i % 2 ? 'var(--c-FFFFFF,#FFFFFF)' : color} stroke={i % 2 ? color : 'none'} strokeWidth="1.5" />
          </svg>
        )
      })}
    </span>
  )
}

/** 오른쪽 위 모서리 도장 — 찍히듯 등장. 카드 글자를 밀지 않도록 카드 밖으로 걸친다 */
export function Stamp({ kind, label }) {
  const [bg, edge, ink] = TONES[kind] || TONES.pick
  const text = label || (kind === 'good' ? '정답!' : kind === 'bad' || kind === 'miss' ? '오답' : kind === 'show' ? '정답' : '선택')
  const big = kind === 'good' || kind === 'bad'
  return (
    <motion.span className="pointer-events-none absolute z-[2] flex items-center whitespace-nowrap font-hv"
      initial={{ scale: big ? 2.2 : 1.5, opacity: 0, rotate: -7 }} animate={{ scale: 1, opacity: 1, rotate: -7 }}
      transition={{ duration: big ? 0.16 : 0.12, ease: [0.3, 1.4, 0.6, 1] }}
      style={{ top: u(-15), right: u(-7), gap: u(2), padding: `${u(1.5)} ${u(6)} ${u(1.5)} ${u(4)}`, borderRadius: u(6), background: bg, border: `${u(2)} solid ${edge}`, boxShadow: `inset 0 0 0 ${u(1.5)} var(--c-FFFFFF,#FFFFFF), 0 ${u(2)} ${u(4)} rgba(120,90,60,.15)`, fontSize: u(12), color: ink }}>
      {kind === 'bad' || kind === 'miss' ? <Cross color={ink} size={10} /> : <Check color={ink} size={12} />}{text}
      {kind === 'good' && <StarBurst />}
    </motion.span>
  )
}

/** 틀렸을 때 좌우로 흔든다 — n 이 바뀔 때마다 한 번 */
export function Shake({ n, children, className = '', style, ...rest }) {
  return (
    <motion.div key={n} className={className} style={style} {...rest}
      animate={n ? { x: [0, -8, 8, -6, 6, -3, 0] } : undefined} transition={{ duration: 0.36 }}>
      {children}
    </motion.div>
  )
}

// 콤보 단어 — 연속 정답 '개수'에 묶인다(3부터, 단어 학습 한 번 = 10단어라 10까지 단계마다 다르게).
// 색은 단계마다 올라가고, 글자는 흰 외곽선. 10을 넘으면(복습까지 이어지면) 마지막 단계.
export const COMBO = [
  null, null, null,
  { t: 'Nice!', c: 'var(--c-60B448,#60B448)' },
  { t: 'Great!', c: 'var(--c-3FAE9A,#3FAE9A)' },
  { t: 'Awesome!', c: 'var(--c-54A4E4,#54A4E4)' },
  { t: 'Excellent!', c: 'var(--c-6C7EE8,#6C7EE8)' },
  { t: 'Amazing!', c: 'var(--c-9060D8,#9060D8)' },
  { t: 'Fantastic!', c: 'var(--c-D658B4,#D658B4)' },
  { t: 'Incredible!', c: 'var(--c-F0549C,#F0549C)' },
  { t: 'Perfect!', c: 'var(--c-FC8400,#FC8400)' },
  { t: 'Unstoppable!', c: 'var(--c-F06A00,#F06A00)' },
]
export const comboOf = (n) => COMBO[Math.min(n, COMBO.length - 1)]

/** 번개 — 콤보 표시용 작은 아이콘(코드로 그린 노란 번개) */
export function Bolt({ size = 18, color = 'var(--c-FFD23F,#FFD23F)' }) {
  return (
    <svg viewBox="0 0 20 26" aria-hidden style={{ width: u(size), height: u(size * 1.3) }}>
      <path d="M12.5 1 L2.5 14.5 H9 L7 25 L17.5 10.5 H11 Z" fill={color} stroke="var(--c-8A5A1C,#8A5A1C)" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M11 4.5 L5.5 12.5" stroke="var(--c-FFFFFF,#FFFFFF)" strokeWidth="1.6" strokeLinecap="round" opacity=".8" />
    </svg>
  )
}

/**
 * 콤보 — 위 진행 표시 바로 아래에서 번개와 함께 튀어나왔다가 사라진다.
 * 부모(진행 표시 칸)가 relative 여야 한다.
 */
export function ComboWord({ n }) {
  const c = comboOf(n)
  if (!c) return null
  // 단계(0~7)가 오를수록 글자가 커지고 번개가 늘고, 튀는 힘·흔들림·빛이 세진다.
  const k = Math.min(Math.max(n, 3), 10) - 3
  const fs = 25 + k * 1.0
  const bolts = k >= 6 ? 3 : k >= 3 ? 2 : 1
  const pop = 1.12 + k * 0.05
  const shake = k >= 4 ? [0, -3 - k * 0.6, 3 + k * 0.6, -2, 2, 0] : 0
  const Bolts = ({ flip }) => (
    <span className="flex items-center">
      {Array.from({ length: flip ? bolts - 1 : 1 }, (_, i) => (
        <motion.span key={i} className="relative" initial={{ scale: 0, rotate: flip ? 30 : -30 }} animate={{ scale: [0, 1.4 + k * 0.05, 1], rotate: flip ? [30, -10, 6] : [-30, 10, -6] }}
          transition={{ duration: 0.28, delay: i * 0.06 }}
          style={{ marginLeft: i ? u(-4) : 0 }}>
          <span aria-hidden className="absolute rounded-full" style={{ inset: u(-6 - k), background: 'radial-gradient(circle, rgba(255,220,90,.75) 0%, rgba(255,220,90,0) 65%)' }} />
          <span className="relative block"><Bolt size={19 + k * 0.6} /></span>
        </motion.span>
      ))}
    </span>
  )
  return (
    <motion.div key={n} className="pointer-events-none absolute left-1/2 z-[5] flex items-center whitespace-nowrap" style={{ top: u(35), x: '-50%' }}
      initial={{ opacity: 1 }} animate={{ opacity: [1, 1, 0] }} transition={{ duration: 1.6 + k * 0.08, times: [0, 0.8, 1] }}>
      <Bolts />
      <motion.span className="font-hv" style={{ marginLeft: u(3), fontSize: u(fs), lineHeight: 1, color: c.c, WebkitTextStroke: `${u(6)} var(--c-FFFFFF,#FFFFFF)`, paintOrder: 'stroke fill', textShadow: `0 ${u(3)} 0 rgba(120,90,60,.18)` }}
        initial={{ scale: 0.4, y: -6 }} animate={{ scale: [0.4, pop, 1], y: 0, x: shake }} transition={{ duration: 0.22 + k * 0.02, times: [0, 0.4, 1], x: { duration: 0.42, delay: 0.18 } }}>
        {c.t}
      </motion.span>
      <motion.span className="font-hv" initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.12 }}
        style={{ marginLeft: u(5), fontSize: u(15 + k * 0.4), color: c.c, WebkitTextStroke: `${u(4)} var(--c-FFFFFF,#FFFFFF)`, paintOrder: 'stroke fill' }}>{n} 콤보</motion.span>
      {bolts > 1 && <span style={{ marginLeft: u(3), transform: 'scaleX(-1)' }}><Bolts flip /></span>}
    </motion.div>
  )
}

// 파스텔 종이조각 — 위에서 흩날려 떨어진다(결과 화면·8연속 이상)
const PASTEL = ['var(--c-FFB5A7,#FFB5A7)', 'var(--c-FCD5CE,#FCD5CE)', 'var(--c-FFE29A,#FFE29A)', 'var(--c-B5E2D0,#B5E2D0)', 'var(--c-A8D8F0,#A8D8F0)', 'var(--c-CDB4DB,#CDB4DB)', 'var(--c-FFC8DD,#FFC8DD)', 'var(--c-BDE0A8,#BDE0A8)']
export function Confetti({ count = 46, seed = 1 }) {
  let s = seed
  const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280 }
  const k = unitPx()
  const H = typeof window === 'undefined' ? 800 : window.innerHeight
  const bits = Array.from({ length: count }, (_, i) => ({
    i, x: rnd() * 100, d: 1.6 + rnd() * 1.4, delay: rnd() * 0.5, w: 6 + rnd() * 6, h: 9 + rnd() * 8, rot: rnd() * 360, sway: (rnd() - 0.5) * 80, c: PASTEL[i % PASTEL.length], round: rnd() > 0.7,
  }))
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-[3] overflow-hidden">
      {bits.map((b) => (
        <span key={b.i} className="hv-bit" style={{ left: `${b.x}%`, top: u(-20), width: u(b.w), height: u(b.round ? b.w : b.h), borderRadius: b.round ? '50%' : u(2), background: b.c,
          '--r0': `${b.rot}deg`, '--r1': `${b.rot + 540}deg`, '--dx': `${b.sway * k}px`, '--dy': `${H * 1.05}px`,
          animation: `hv-fall ${b.d}s cubic-bezier(.25,.4,.6,1) ${b.delay}s both` }} />
      ))}
    </div>
  )
}
