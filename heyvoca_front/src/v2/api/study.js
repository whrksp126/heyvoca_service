// /v2/study/* — 계약: design_refs/hamdoku/docs/v2_study_api.md
import { v2Fetch } from './client'
import { invalidateQuery } from './query'

export const startStudy = (mode, { force = false } = {}) =>
  v2Fetch('/study/sessions', 'POST', force ? { mode, force: true } : { mode })
// GET 쿼리는 params 로 넘긴다(fetchDataAsync 가 URL 뒤에 '?' 를 붙인다)
export const getCurrentStudy = (mode) => v2Fetch('/study/sessions/current', 'GET', { mode })
export const getStudy = (sid) => v2Fetch(`/study/sessions/${sid}`)

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** 네트워크 끊김·409 busy 는 같은 요청(같은 attempt)으로 다시 보낸다. 서버가 중복 기록을 막는다. */
async function withRetry(fn, tries = 3) {
  for (let i = 1; ; i += 1) {
    try {
      return await fn()
    } catch (e) {
      const retry = e.code === 'network' || e.code === 'busy' || e.status >= 500
      if (!retry || i >= tries) throw e
      await sleep(400 * i)
    }
  }
}

export const submitAnswer = (sid, body) =>
  withRetry(() => v2Fetch(`/study/sessions/${sid}/answers`, 'POST', body))

export async function completeStudy(sid) {
  const result = await withRetry(() => v2Fetch(`/study/sessions/${sid}/complete`, 'POST'))
  invalidateStudyData()
  return result
}

/** 학습으로 바뀌는 조회(홈·내 정보)를 낡은 것으로 표시 */
export function invalidateStudyData() {
  invalidateQuery(['v2', 'home'])
  invalidateQuery(['v2', 'me'])
}
