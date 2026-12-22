// 효과음·BGM·TTS 가 모두 같은 AudioContext 를 쓴다(utils/audio). 앱 복귀 후 무음 복구도 거기서 한다.
import { getAudioCtx, onAudioCtxReset } from '../../../utils/audio'

export { onAudioCtxReset }

export function getCtx() {
  if (typeof window === 'undefined') return null
  const ctx = getAudioCtx()
  if (ctx && ctx.state !== 'running' && ctx.state !== 'closed') ctx.resume().catch(() => {})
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
