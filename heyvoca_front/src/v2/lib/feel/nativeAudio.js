// 앱 네이티브 소리 — 효과음·배경음·발음을 앱(HeyAudio)이 대신 튼다.
// 웹뷰 소리는 앱이 뒤로 갔다 오면 첫 터치 전까지 막히지만, 앱 재생기는 그런 제약이 없다.
// 앱이 window.__hvNativeAudio(=계약 버전)를 심어 둔 경우에만 쓰고, 아니면(예전 앱·브라우저) 웹 재생 그대로.
//
// 웹 → 앱 (type, props)
//   audio_preload { reqId, items: [{ key, url, loopStart?, loopEnd? }] } → audio_preload_done { reqId, ok: [key], failed: [key] }
//   audio_sfx     { key, gain, rate, delay }
//   audio_bgm     { action: 'start'|'stop', key, gain }
//   audio_tts     { id, key, data(base64 mp3), rate, gain } → audio_tts_event { id, kind: 'start'|'end'|'error', duration? }
//   audio_tts_stop {}
// 앱은 배경으로 가면 배경음을 멈추고, 돌아오면(터치 없이) 다시 튼다.

const W = typeof window !== 'undefined' ? window : null

export const nativeAudioOn = () => !!(W && W.ReactNativeWebView && Number(W.__hvNativeAudio) >= 1)

let seq = 0
const waits = new Map()
const listeners = new Set()

function onMsg(e) {
  let d = e?.data
  if (typeof d === 'string') { try { d = JSON.parse(d) } catch { return } }
  if (!d || typeof d.type !== 'string' || !d.type.startsWith('audio_')) return
  const p = d.props || d
  if (p.reqId && waits.has(p.reqId)) { const f = waits.get(p.reqId); waits.delete(p.reqId); f(p) }
  listeners.forEach((f) => { try { f(d.type, p) } catch { /* noop */ } })
}
if (W) {
  W.addEventListener('message', onMsg)
  document.addEventListener('message', onMsg)
}

export function sendAudio(type, props = {}) {
  try { W.ReactNativeWebView.postMessage(JSON.stringify({ type, props })) } catch { /* noop */ }
}

export function requestAudio(type, props, timeout = 10000) {
  seq += 1
  const reqId = `a${Date.now().toString(36)}${seq}`
  return new Promise((resolve) => {
    const t = setTimeout(() => { waits.delete(reqId); resolve(null) }, timeout)
    waits.set(reqId, (p) => { clearTimeout(t); resolve(p) })
    sendAudio(type, { ...props, reqId })
  })
}

export const onAudioEvent = (f) => { listeners.add(f); return () => listeners.delete(f) }

/** 앱이 미리 받아 둔 소리 이름들 — 없는 소리는 웹으로 튼다 */
const ready = new Set()
export const nativeHas = (key) => nativeAudioOn() && ready.has(key)

let preloading = null
/** 로딩 화면에서 한 번 — 효과음·배경음 파일 주소를 앱에 넘겨 받아 두게 한다. 실패해도 웹 재생으로 넘어간다 */
export function preloadNativeAudio(items) {
  if (!nativeAudioOn()) return Promise.resolve(false)
  if (preloading) return preloading
  const abs = (u) => { try { return new URL(u, W.location.href).href } catch { return u } }
  const list = items.map((it) => ({ ...it, url: abs(it.url) }))
  preloading = requestAudio('audio_preload', { items: list }, 20000).then((p) => {
    ;(p?.ok || []).forEach((k) => ready.add(k))
    return !!p
  })
  return preloading
}
