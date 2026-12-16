import { v2Fetch } from './client'
import { useQuery, invalidateQuery } from './query'

/**
 * GET /v2/profile → /v2/me 필드 + { started_at, motto, stats{streak_days,best_streak,harvested_words,defense_rate,best_combo},
 *   achievements{done,total,items[{key,name,lv,desc,badge}]}, inventory{shields,empty_books,gems} } (아직 더미만)
 */
export const getProfile = () => v2Fetch('/profile')
export const useProfile = () => useQuery(['v2', 'profile'], getProfile, { staleTime: 30000 })

/** POST /v2/me/avatar { avatar?, frame? } → /v2/me (아직 더미만) */
export async function saveAvatar(body) {
  const me = await v2Fetch('/me/avatar', 'POST', body)
  invalidateQuery(['v2', 'me'])
  invalidateQuery(['v2', 'profile'])
  return me
}

/** 상태 메시지(한마디) 저장 — 30자 */
export async function saveMotto(motto) {
  const r = await v2Fetch('/me/motto', 'POST', { motto })
  invalidateQuery(['v2', 'profile'])
  return r
}

/** 닉네임 바꾸기 — 1~12자 */
export async function saveNickname(nickname) {
  const r = await v2Fetch('/me/nickname', 'POST', { nickname })
  invalidateQuery(['v2', 'me'])
  invalidateQuery(['v2', 'profile'])
  invalidateQuery(['v2', 'home'])
  return r
}
