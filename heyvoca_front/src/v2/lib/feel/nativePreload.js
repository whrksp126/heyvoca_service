// 로딩 화면에서 앱에 넘길 소리 목록 — 효과음(zap·음성) + 배경음(루프 구간 포함)
import { byName } from './samples'
import { preloadNativeAudio } from './nativeAudio'
import { BGM_URL, BGM_LOOP } from './bgm'

export function preloadFeelNative() {
  const items = Object.entries(byName).map(([key, url]) => ({ key, url }))
  items.push({ key: 'bgm', url: BGM_URL, loopStart: BGM_LOOP[0], loopEnd: BGM_LOOP[1] })
  return preloadNativeAudio(items)
}
