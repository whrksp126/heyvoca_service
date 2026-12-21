import { v2Fetch } from './client'
import { invalidateQuery } from './query'

/** GET /v2/items → { combo, hint, free_hint, gems, streak{current,status,at_risk} } — 학습 중 쓰는 아이템 + 전역 콤보 */
export const getItems = () => v2Fetch('/items')
/** POST /v2/items/use { key: 'combo'|'hint' } → { combo, hint, free_hint, gems, used: 'free'|'item' } (없으면 오류) */
export async function spendItem(key) {
  const r = await v2Fetch('/items/use', 'POST', { key })
  if (r?.error) throw new Error(r.error)
  invalidateQuery(['v2', 'shop'])
  return r
}
/** POST /v2/combo/forfeit → items — 콤보 방패를 안 쓰고 끊긴 전역 콤보를 그대로 둔다 */
export const forfeitCombo = () => v2Fetch('/combo/forfeit', 'POST', {})
