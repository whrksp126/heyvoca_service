import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { u, UNIT_STYLE } from '../home/scale'
import { outlined } from '../home/HomeParts'
import fxCombo from '../../assets/hv/learn/fx_shield_combo.webp'
import fxStreak from '../../assets/hv/streak/fx_shield_streak.webp'

/**
 * 방패 연출 — 콤보 방패가 번개를 막아 내는 장면 / 보호권이 불꽃을 물방울에서 지키는 장면.
 * 시트는 scripts/hv-sprites/fx_shield.py 로 구웠다(6열 × 5행, 360px 칸, 24fps, 마지막 칸 = 쉬는 장면).
 */
const SHEETS = { combo: fxCombo, streak: fxStreak }
const COLS = 6
const ROWS = 5
const FRAMES = 30
const FRAME_MS = 1000 / 24

const pre = {}
export function preloadShieldFx() {
  Object.entries(SHEETS).forEach(([k, src]) => {
    if (pre[k]) return
    const img = new Image(); img.src = src
    pre[k] = img.decode ? img.decode().catch(() => {}) : Promise.resolve()
  })
}

function Fx({ kind, text, onDone }) {
  const [f, setF] = useState(0)
  const [out, setOut] = useState(false)
  useEffect(() => {
    let i = 0
    const t = setInterval(() => { i += 1; if (i >= FRAMES - 1) { clearInterval(t); setF(FRAMES - 1) } else setF(i) }, FRAME_MS)
    const a = setTimeout(() => setOut(true), 2100)
    const b = setTimeout(onDone, 2400)
    return () => { clearInterval(t); clearTimeout(a); clearTimeout(b) }
  }, [onDone])
  const size = u(230)
  return (
    <div className="fixed inset-0 z-[300] flex flex-col items-center justify-center font-hv" onPointerDown={() => { setOut(true); setTimeout(onDone, 200) }}
      style={{ ...UNIT_STYLE, background: 'rgba(60,40,25,.42)', opacity: out ? 0 : 1, transition: 'opacity .25s' }}>
      <div aria-hidden style={{
        width: size, height: size,
        backgroundImage: `url(${SHEETS[kind]})`, backgroundSize: `${COLS * 100}% ${ROWS * 100}%`,
        backgroundPosition: `${((f % COLS) / (COLS - 1)) * 100}% ${(Math.floor(f / COLS) / (ROWS - 1)) * 100}%`,
      }} />
      {text && (
        <p className="text-center" style={{ marginTop: u(6), fontSize: u(26), ...outlined('var(--c-C9663F,#C9663F)', 5), opacity: f > 10 ? 1 : 0, transform: f > 10 ? 'none' : `translateY(${u(8)})`, transition: 'opacity .2s, transform .25s' }}>{text}</p>
      )}
    </div>
  )
}

/** 화면 위에 한 번 재생하고 스스로 사라진다. 끝나면 resolve. */
export function playShieldFx(kind, text) {
  return new Promise((resolve) => {
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    let fin = false
    const done = () => { if (fin) return; fin = true; setTimeout(() => { root.unmount(); host.remove() }, 0); resolve() }
    root.render(<Fx kind={kind} text={text} onDone={done} />)
  })
}
