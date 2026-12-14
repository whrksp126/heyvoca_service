// 효과음·BGM 이 공유하는 AudioContext (사용자 제스처 후 resume).
let ctx = null

export function getCtx() {
  if (typeof window === 'undefined') return null
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return null
    ctx = new AC()
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {})
  return ctx
}

/** 한 음 — 오실레이터 + 지수 감쇠 엔벨로프. */
export function tone(dest, { freq, start = 0, dur = 0.12, type = 'sine', gain = 0.2, slideTo = null, attack = 0.005 }) {
  const c = getCtx()
  if (!c) return
  const t0 = c.currentTime + start
  const osc = c.createOscillator()
  const g = c.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, t0)
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur)
  g.gain.setValueAtTime(0.0001, t0)
  g.gain.exponentialRampToValueAtTime(gain, t0 + attack)
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
  osc.connect(g)
  g.connect(dest || c.destination)
  osc.start(t0)
  osc.stop(t0 + dur + 0.05)
}
