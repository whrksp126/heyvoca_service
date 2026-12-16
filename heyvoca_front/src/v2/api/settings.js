import { v2Fetch } from './client'
import { useQuery, invalidateQuery } from './query'

/** GET /v2/settings → { daily_new, show_examples, notify{study,marketing,has_device}, theme, account{provider,linked,email}, learning_lang, lab{recall_first,multi_lang} } */
export const getSettings = () => v2Fetch('/settings')

export const useSettings = () => useQuery(['v2', 'settings'], getSettings, { staleTime: 60000 })

/** POST /v2/settings { 바꿀 필드만 } → 전체 설정 */
export async function saveSettings(patch) {
  const r = await v2Fetch('/settings', 'POST', patch)
  invalidateQuery(['v2', 'settings'])
  return r
}

/** 앱이 새로 받은 FCM 토큰 등록 → notify */
export async function registerDeviceToken(token) {
  const r = await v2Fetch('/settings/device-token', 'POST', { token })
  invalidateQuery(['v2', 'settings'])
  return r
}
