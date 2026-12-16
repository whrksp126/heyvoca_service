// v2 소리·진동 설정(음악/효과음/진동) — localStorage 에 저장, 구독 가능.
import { useSyncExternalStore } from 'react'

const KEY = 'hv2.feel.settings'
const DEFAULTS = { music: true, sfx: true, vibe: true, tts: true }
let state = load()
const listeners = new Set()

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}')
    return { ...DEFAULTS, ...raw }
  } catch {
    return { ...DEFAULTS }
  }
}

export function getSettings() {
  return state
}

export function setSetting(name, value) {
  if (!(name in DEFAULTS) || state[name] === value) return
  state = { ...state, [name]: value }
  try { localStorage.setItem(KEY, JSON.stringify(state)) } catch { /* 저장 실패 무시 */ }
  listeners.forEach((l) => l(state))
}

export function subscribeSettings(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function useFeelSettings() {
  return useSyncExternalStore(subscribeSettings, getSettings, getSettings)
}
