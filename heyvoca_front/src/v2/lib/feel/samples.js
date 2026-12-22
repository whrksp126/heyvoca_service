// 효과음 샘플 재생 — Zapsplat 실제 악기(마림바·나무 채·하프·종) 녹음(src/assets/sounds/feel/zap/README.md).
// 디코드 전이거나 실패하면 sfx.js 가 합성음으로 대신한다.
import { getCtx } from './audioCtx'
import { nativeHas, sendAudio } from './nativeAudio'

const URLS = import.meta.glob('../../../assets/sounds/feel/zap/*.mp3', { eager: true, query: '?url', import: 'default' })
// 콤보 음성(Nice!·Great! …) — Edge TTS 어린이 목소리로 만들어 둔 짧은 클립. 이름 앞에 v_
const VOICE = import.meta.glob('../../../assets/sounds/feel/voice/*.mp3', { eager: true, query: '?url', import: 'default' })
export const byName = {
  ...Object.fromEntries(Object.entries(URLS).map(([p, url]) => [p.split('/').pop().replace('.mp3', ''), url])),
  ...Object.fromEntries(Object.entries(VOICE).map(([p, url]) => [`v_${p.split('/').pop().replace('.mp3', '')}`, url])),
}
const buffers = {}
let loading = null

/** 첫 사용자 제스처 뒤 한 번만 전부 받아 디코드한다. */
export function preloadSamples() {
  const c = getCtx()
  if (!c || loading) return loading
  loading = Promise.all(Object.entries(byName).map(async ([name, url]) => {
    try {
      const res = await fetch(url)
      const arr = await res.arrayBuffer()
      buffers[name] = await c.decodeAudioData(arr)
    } catch { /* 이 소리는 합성음으로 대신 */ }
  }))
  return loading
}

/** 샘플이 있으면 재생하고 true, 없으면 false(→ 합성음). rate 로 음높이를 올린다. */
export function playSample(dest, name, { gain = 1, rate = 1, start = 0 } = {}) {
  // 앱이 받아 둔 소리면 앱이 튼다(첫 터치 없이도 난다). dest(효과음 마스터 0.9)는 앱에서 곱해 맞춘다
  if (nativeHas(name)) { sendAudio('audio_sfx', { key: name, gain: Math.min(1, gain * 0.9), rate, delay: start }); return true }
  const c = getCtx()
  const buf = buffers[name]
  if (!c || !buf || !dest) { preloadSamples(); return false }
  const src = c.createBufferSource()
  src.buffer = buf
  src.playbackRate.value = rate
  const g = c.createGain()
  g.gain.value = gain
  src.connect(g)
  g.connect(dest)
  src.start(c.currentTime + start)
  return true
}
