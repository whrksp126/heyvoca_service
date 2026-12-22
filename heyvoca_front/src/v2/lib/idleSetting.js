import { useEffect, useState } from 'react'

// 절전 화면 설정 — 기기마다 따로(localStorage). { on, min } · 바뀌면 'hv-idle-setting' 이벤트
const KEY = 'hv2_idle'
export const IDLE_MINS = [1, 2, 3, 5, 10]
export function getIdleSetting() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null')
    if (v && typeof v.on === 'boolean' && IDLE_MINS.includes(v.min)) return v
  } catch { /* noop */ }
  return { on: true, min: 2 }
}
export function setIdleSetting(patch) {
  const next = { ...getIdleSetting(), ...patch }
  try { localStorage.setItem(KEY, JSON.stringify(next)) } catch { /* noop */ }
  window.dispatchEvent(new Event('hv-idle-setting'))
  return next
}

/** 설정 화면 표시용 — 바뀌면 다시 그린다 */
export function useIdleSetting() {
  const [v, setV] = useState(getIdleSetting)
  useEffect(() => {
    const on = () => setV(getIdleSetting())
    window.addEventListener('hv-idle-setting', on)
    return () => window.removeEventListener('hv-idle-setting', on)
  }, [])
  return v
}
