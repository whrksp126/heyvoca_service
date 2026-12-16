// 실제 악기 샘플(칼림바, CC0 VCSL — src/assets/sounds/feel/README.md) 재생.
// 합성음보다 발랄·상큼한 소리라 v2 효과음의 기본이다. 디코드 전이거나 실패하면 sfx.js 가 합성음으로 대신한다.
import { getCtx } from './audioCtx'

const URLS = import.meta.glob('../../../assets/sounds/feel/kalimba/*.wav', { eager: true, query: '?url', import: 'default' })
const byName = Object.fromEntries(Object.entries(URLS).map(([p, url]) => [p.split('/').pop().replace('.wav', ''), url]))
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
