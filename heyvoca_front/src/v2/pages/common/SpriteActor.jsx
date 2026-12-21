import { useEffect, useState } from 'react'
import { u } from '../home/scale'

import fxCheer from '../../assets/hv/learn/fx_cheer.webp'
import fxComfort from '../../assets/hv/learn/fx_comfort.webp'
import fxPerfect from '../../assets/hv/learn/fx_perfect.webp'
import fxGood from '../../assets/hv/learn/fx_good.webp'

/**
 * 마스코트 스프라이트 — 원본 그림 한 장을 뼈대로 움직여 구운 격자 시트(scripts/hv-sprites/rig.py).
 * 모든 칸이 같은 그림·같은 크기라 끊기거나 커졌다 작아지지 않는다.
 * 칸 순서: 0..entry-1 등장 동작(24fps, 한 번만) → rest(원본과 픽셀 동일, 멈춤) → blink(눈 감은 멈춤, 있을 때만).
 *
 * 배치: 부르는 쪽의 height 는 예전 상자(layout) 높이 그대로 — 원본 그림이 예전과 같은 자리·크기에 오도록
 * 더 큰 칸(box)을 상자 밖으로 넘쳐 그린다(점프·귀가 잘리지 않게).
 *   orig: 원본 그림 크기, at: 칸 안에서 원본이 놓인 자리, box: 칸 크기, layout: 예전 상자(원본은 그 가운데)
 */
const FRAME_MS = 1000 / 24
export const SPRITES = {
  cheer: { src: fxCheer, cols: 6, rows: 4, entry: 19, rest: 19, blink: null, orig: [588, 686], at: [46, 120], box: [680, 840], layout: [598, 755] },
  comfort: { src: fxComfort, cols: 6, rows: 5, entry: 25, rest: 25, blink: 26, orig: [503, 696], at: [80, 70], box: [663, 796], layout: [580, 700] },
  perfect: { src: fxPerfect, cols: 6, rows: 5, entry: 24, rest: 24, blink: null, orig: [697, 826], at: [40, 44], box: [777, 892], layout: [778, 869] },
  good: { src: fxGood, cols: 6, rows: 5, entry: 24, rest: 24, blink: 25, orig: [704, 824], at: [40, 44], box: [784, 890], layout: [722, 865] },
}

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
  const [f, setF] = useState(0)
  useEffect(() => {
    let alive = true; const timers = []
    const at = (ms, fn) => timers.push(setTimeout(() => alive && fn(), ms))
    preloadSprites([name])
    ready[name].then(() => {
      if (!alive) return
      // 등장 — requestAnimationFrame 으로 시간에 맞춰 칸을 고른다(느린 기기에서도 길이가 같다)
      let start = null, raf = 0
      const tick = (now) => {
        if (!alive) return
        if (start === null) start = now
        const k = Math.floor((now - start) / FRAME_MS)
        if (k >= s.entry) { setF(s.rest); onEntered?.(); startBlink(); return }
        setF(k)
        raf = requestAnimationFrame(tick)
      }
      at(delay, () => { raf = requestAnimationFrame(tick) })
      timers.push({ cancel: () => cancelAnimationFrame(raf) })
      // 멈춤 — 2.4~4.4초마다 눈 깜빡임(가끔 두 번)
      const startBlink = () => {
        if (s.blink == null) return
        const blink = (wait) => at(wait, () => {
          setF(s.blink)
          at(120, () => setF(s.rest))
          if (Math.random() < 0.25) { at(260, () => setF(s.blink)); at(380, () => setF(s.rest)) }
          blink(2400 + Math.random() * 2000)
        })
        blink(1400)
      }
    })
    return () => { alive = false; timers.forEach((t) => (t && t.cancel ? t.cancel() : clearTimeout(t))) }
  }, [name]) // eslint-disable-line react-hooks/exhaustive-deps

  const [lw, lh] = s.layout
  const k = height / lh // u 단위 / 원본 픽셀
  const offX = (lw - s.orig[0]) / 2 - s.at[0]
  const offY = (lh - s.orig[1]) / 2 - s.at[1]
  const col = f % s.cols, row = Math.floor(f / s.cols)
  return (
    <span aria-hidden className={`pointer-events-none relative block select-none ${className}`}
      style={{ height: u(height), aspectRatio: `${lw} / ${lh}`, ...style }}>
      <span className="absolute block" style={{
        left: u(offX * k), top: u(offY * k), width: u(s.box[0] * k), height: u(s.box[1] * k),
        backgroundImage: `url(${s.src})`, backgroundRepeat: 'no-repeat',
        backgroundSize: `${s.cols * 100}% ${s.rows * 100}%`,
        backgroundPosition: `${(col / (s.cols - 1)) * 100}% ${(row / (s.rows - 1)) * 100}%`,
      }} />
    </span>
  )
}
