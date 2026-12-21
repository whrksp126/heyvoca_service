import { useEffect, useState } from 'react'

/**
 * 홈 바탕 무늬 — 씨앗·새싹·점. 반복 타일 대신 화면 크기만큼 한 번에 그려서,
 * 하나하나 크기·간격·기울기를 조금씩 다르게 둔다(시드 고정 → 새로고침해도 같은 배치).
 * 줄 구성은 시안과 같게: [씨앗·점] 줄과 [새싹·씨앗] 줄이 번갈아.
 */
const SEED = 'var(--hv-pat-seed)'
const SEED_IN = 'var(--hv-pat-seed-in)'
const SPROUT = 'var(--hv-pat-sprout)'
const DOT = 'var(--hv-pat-dot)'

function rng(seed) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const Seed = ({ x, y, s, r }) => (
  <g transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`}>
    <path d="M0 -9 C6 -6 7 4 0 9 C-7 4 -6 -6 0 -9 Z" style={{ fill: SEED }} />
    <path d="M-1 -5 C2 -3 2 3 -1 6" strokeWidth="1.6" fill="none" style={{ stroke: SEED_IN }} strokeLinecap="round" />
  </g>
)
const Sprout = ({ x, y, s, r }) => (
  <g transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`} style={{ fill: SPROUT }}>
    <path d="M-1.3 9 L-1.3 -1 Q0 -3 1.3 -1 L1.3 9 Z" />
    <path d="M0 -1 C-3 -8 -10 -9 -13 -6 C-10 -1 -4 1 0 -1 Z" />
    <path d="M0 -1 C3 -8 10 -9 13 -6 C10 -1 4 1 0 -1 Z" />
  </g>
)
const Dot = ({ x, y, s }) => <circle cx={x} cy={y} r={3 * s} style={{ fill: DOT }} />

function buildItems(w, h) {
  // 무늬도 화면 단위에 맞춰 커진다(아이패드에서 촘촘해 보이지 않게)
  const k = Math.max(0.85, Math.min(w / 390, h / 780))
  const gx = 104 * k
  const gy = 74 * k
  const rand = rng(20261215)
  const items = []
  const rows = Math.ceil(h / gy) + 2
  const cols = Math.ceil(w / gx) + 2
  for (let row = -1; row < rows; row += 1) {
    const sproutRow = row % 2 !== 0
    for (let col = -1; col < cols; col += 1) {
      const j = () => (rand() - 0.5)
      const x = (col + (sproutRow ? 0.5 : 0) + j() * 0.42) * gx
      const y = (row + j() * 0.36) * gy
      const s = k * (0.78 + rand() * 0.42)
      const key = `${row}-${col}`
      if (sproutRow) {
        // 새싹 줄: 새싹·씨앗이 번갈아, 가끔 비움
        const pick = rand()
        if (pick < 0.18) continue
        if ((col + row) % 2 === 0 || pick > 0.82) items.push(<Sprout key={key} x={x} y={y} s={s * 0.95} r={j() * 16} />)
        else items.push(<Seed key={key} x={x} y={y} s={s} r={-30 + j() * 50} />)
      } else {
        // 씨앗 줄: 씨앗과 작은 점
        if ((col + row) % 2 === 0) items.push(<Seed key={key} x={x} y={y} s={s} r={-28 + j() * 46} />)
        else if (rand() > 0.15) items.push(<Dot key={key} x={x} y={y} s={s * 0.9} />)
      }
    }
  }

  return items
}

export default function Backdrop() {
  const [size, setSize] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }))
  useEffect(() => {
    const on = () => setSize({ w: window.innerWidth, h: window.innerHeight })
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])

  const items = buildItems(size.w, size.h)

  return (
    <svg
      aria-hidden
      className="pointer-events-none fixed inset-0 h-full w-full"
      width={size.w}
      height={size.h}
      viewBox={`0 0 ${size.w} ${size.h}`}
    >
      {items}
    </svg>
  )
}
