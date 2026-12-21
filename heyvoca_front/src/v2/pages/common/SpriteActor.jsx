import { useEffect, useState } from 'react'
import { u } from '../home/scale'

import fxCheer from '../../assets/hv/learn/fx_cheer.webp'
import fxComfort from '../../assets/hv/learn/fx_comfort.webp'
import fxPerfect from '../../assets/hv/learn/fx_perfect.webp'
import fxGood from '../../assets/hv/learn/fx_good.webp'

/**
 * 마스코트 스프라이트 — 가로 띠 그림(8칸).
 * 0~5: 등장 동작(한 번만) → 6: 원래 그림 그대로(등장의 끝 = 멈춤) → 7: 6 에 눈만 감은 칸(눈 뜬 그림만 깜빡임).
 * 띠는 scripts/hv-sprites 시트 + 원본 그림으로 만든다(칸 6 은 원본을 그대로 붙임).
 * seq 는 [칸, 머무는 ms] 목록.
 */
export const SPRITES = {
  cheer: { src: fxCheer, ratio: 598 / 755, blink: false, seq: [[0, 90], [1, 90], [2, 140], [3, 110], [4, 110], [5, 110]] },
  comfort: { src: fxComfort, ratio: 580 / 700, blink: true, seq: [[0, 260], [1, 300], [3, 180], [4, 160], [5, 150]] },
  perfect: { src: fxPerfect, ratio: 778 / 869, blink: false, seq: [[0, 140], [1, 120], [2, 200], [3, 140], [4, 130], [5, 130]] },
  good: { src: fxGood, ratio: 722 / 865, blink: true, seq: [[0, 140], [1, 120], [2, 200], [3, 140], [4, 130], [5, 130]] },
}
const N = 8, REST = 6, BLINK = 7

/** 미리 받아 두기 — 처음 등장할 때 빈 칸이 보이지 않게 */
const ready = {}
export function preloadSprites(names = Object.keys(SPRITES)) {
  for (const n of names) {
    const s = SPRITES[n]
    if (!s || ready[n]) continue
    const img = new Image(); img.src = s.src
    ready[n] = (img.decode ? img.decode() : Promise.resolve()).catch(() => {})
  }
}

export default function SpriteActor({ name, height, style, className = '', onEntered, delay = 0 }) {
  const s = SPRITES[name]
  const [f, setF] = useState(s.seq[0][0])
  useEffect(() => {
    let alive = true; const timers = []
    const at = (ms, fn) => timers.push(setTimeout(() => alive && fn(), ms))
    preloadSprites([name])
    ready[name].then(() => {
      if (!alive) return
      let t = delay
      for (const [k, ms] of s.seq) { at(t, () => setF(k)); t += ms }
      at(t, () => { setF(REST); onEntered?.() })
      if (!s.blink) return
      // 멈춤 — 2.4~4.4초마다 눈 깜빡임(가끔 두 번)
      const blink = (start) => at(start, () => {
        setF(BLINK)
        at(120, () => setF(REST))
        if (Math.random() < 0.25) { at(260, () => setF(BLINK)); at(380, () => setF(REST)) }
        blink(2400 + Math.random() * 2000)
      })
      blink(t + 1400)
    })
    return () => { alive = false; timers.forEach(clearTimeout) }
  }, [name]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <span aria-hidden className={`pointer-events-none block select-none ${className}`}
      style={{ height: u(height), aspectRatio: String(s.ratio), backgroundImage: `url(${s.src})`, backgroundSize: `${N * 100}% 100%`, backgroundPosition: `${(f / (N - 1)) * 100}% 0`, backgroundRepeat: 'no-repeat', ...style }} />
  )
}
