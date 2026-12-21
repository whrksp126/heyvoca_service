import { v2Fetch } from './client'
import { useQuery } from './query'

/** GET /v2/stats → { week{days[7]{min,words,sessions},last}, sessions[], weak{items,total,more}, mastered{items,total,more} } */
export const useStats = () => useQuery(['v2', 'stats'], () => v2Fetch('/stats'), { staleTime: 15000 })
/** 더 보기 — kind: sessions | weak | mastered, page 0부터 → { items, more, total? } */
export const statsPage = (kind, page) => v2Fetch(`/stats/${kind}`, 'GET', { page })
