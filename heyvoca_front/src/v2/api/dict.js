import { v2Fetch } from './client'
import { useQuery, invalidateQuery } from './query'

// 사전(새 API, 아직 더미만) — design_refs/hamdoku/docs/front_data_needs.md
export const useDictHome = () => useQuery(['v2', 'dict-home'], () => v2Fetch('/dict/home'), { staleTime: 60000 })
export const suggestWords = (q) => v2Fetch('/dict/suggest', 'GET', { q })
export const useDictWord = (w) => useQuery(['v2', 'dict-word', w], () => v2Fetch('/dict/word', 'GET', { w }), { staleTime: 30000, enabled: !!w })
export async function addToMyBook(w) {
  await v2Fetch('/dict/add', 'POST', { w })
  invalidateQuery(['v2', 'dict-word', w])
}
