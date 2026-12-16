import { v2Fetch } from './client'
import { useQuery, invalidateQuery } from './query'

/** GET /v2/books → { all_count, books[{id,title,cover,count}] } — 내 단어장(상점에서 산 것 포함) (아직 더미만) */
export const useMyBooks = () => useQuery(['v2', 'books'], () => v2Fetch('/books'), { staleTime: 30000 })
/** GET /v2/books/words?id=all|<id> → { id, title, cover, words[{word,meaning,stage}] } */
export const useBookWords = (id) => useQuery(['v2', 'book-words', id], () => v2Fetch('/books/words', 'GET', { id }), { staleTime: 30000, enabled: !!id })

const refreshBooks = (id) => {
  invalidateQuery(['v2', 'books'])
  invalidateQuery(['v2', 'book-words', 'all'])
  if (id) invalidateQuery(['v2', 'book-words', id])
  invalidateQuery(['v2', 'dict-home'])
  invalidateQuery(['v2', 'home'])
}
/** POST /v2/books/rename { id, title } */
export async function renameBook(id, title) {
  const r = await v2Fetch('/books/rename', 'POST', { id, title })
  refreshBooks(id)
  return r
}
/** POST /v2/books/delete { id } — 다른 단어장에 없는 단어는 학습 기록까지 지워진다 */
export async function deleteBook(id) {
  const r = await v2Fetch('/books/delete', 'POST', { id })
  refreshBooks(id)
  return r
}
