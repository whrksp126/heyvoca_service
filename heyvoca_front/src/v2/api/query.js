// 가벼운 쿼리 캐시 — useQuery(key, fetcher). 같은 key 는 한 번만 불러 모두가 공유한다.
import { useCallback, useEffect, useReducer } from 'react'

const cache = new Map() // key -> { data, error, ts, promise }
const subs = new Map() // key -> Set<fn>

const keyOf = (key) => (Array.isArray(key) ? JSON.stringify(key) : String(key))
const notify = (k) => subs.get(k)?.forEach((fn) => fn())

function load(k, fetcher) {
  const e = cache.get(k) || {}
  if (e.promise) return e.promise
  const promise = fetcher()
    .then((data) => cache.set(k, { data, error: null, ts: Date.now(), promise: null }))
    .catch((error) => cache.set(k, { data: cache.get(k)?.data, error, ts: Date.now(), promise: null }))
    .finally(() => notify(k))
  cache.set(k, { ...e, promise })
  notify(k)
  return promise
}

/** 캐시를 낡은 것으로 표시하고(구독 중이면 다시 불러옴) 갱신 신호를 보낸다. */
export function invalidateQuery(key) {
  const k = keyOf(key)
  const e = cache.get(k)
  if (e) cache.set(k, { ...e, ts: 0 })
  notify(k)
}

export function useQuery(key, fetcher, { staleTime = 30000, enabled = true } = {}) {
  const k = keyOf(key)
  const [, rerender] = useReducer((x) => x + 1, 0)

  useEffect(() => {
    const set = subs.get(k) || new Set()
    set.add(rerender)
    subs.set(k, set)
    return () => set.delete(rerender)
  }, [k])

  const entry = cache.get(k)
  const stale = !entry || (!entry.promise && Date.now() - (entry.ts || 0) > staleTime)

  useEffect(() => {
    if (enabled && stale) load(k, fetcher)
  })

  const refetch = useCallback(() => load(k, fetcher), [k, fetcher])
  return {
    data: entry?.data,
    error: entry?.error || null,
    loading: !entry || (!!entry.promise && entry.data === undefined),
    refetch,
  }
}

/** 모든 캐시를 낡은 것으로(학습 언어를 바꾸면 단어·통계·상점이 통째로 달라진다) */
export function invalidateAll() {
  for (const [k, e] of cache) { cache.set(k, { ...e, ts: 0 }); notify(k) }
}

/** 캐시를 통째로 비운다(로그아웃·계정 삭제 — 다음 계정에 앞 사람 데이터가 비치지 않게) */
export function clearAll() { cache.clear() }

/** 화면을 열기 전에 미리 불러 둔다(로딩 화면에서). 이미 있거나 불러오는 중이면 그대로. 실패해도 던지지 않는다. */
export function prefetchQuery(key, fetcher) {
  const k = keyOf(key)
  const e = cache.get(k)
  if (e?.promise) return e.promise
  if (e && e.data !== undefined && Date.now() - (e.ts || 0) < 15000) return Promise.resolve()
  return load(k, fetcher)
}
