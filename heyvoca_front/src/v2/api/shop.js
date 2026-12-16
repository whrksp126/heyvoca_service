import { v2Fetch } from './client'
import { useQuery, invalidateQuery } from './query'

/**
 * GET /v2/shop → { gems, categories[{key,label}], empty_book{price}, books[{id,title,category,total,new_words,owned_words,level,price,badge?}],
 *   items[{key,name,desc,price,tone,badge?,owned}] } (아직 더미만)
 */
export const getShop = () => v2Fetch('/shop')
export const useShop = () => useQuery(['v2', 'shop'], getShop, { staleTime: 30000 })
/** GET /v2/shop/book?id → { ...단어장, bought, words[{word,meaning,owned}], more } */
export const useShopBook = (id) => useQuery(['v2', 'shop-book', id], () => v2Fetch('/shop/book', 'GET', { id }), { staleTime: 30000, enabled: !!id })

/** POST /v2/shop/buy { kind: 'book'|'item'|'empty_book', id } → { gems } (보석 부족이면 ApiError 'not_enough_gems') */
export async function buyShop(body) {
  const r = await v2Fetch('/shop/buy', 'POST', body)
  if (r?.error) throw new Error(r.error)
  invalidateQuery(['v2', 'shop'])
  invalidateQuery(['v2', 'me'])
  invalidateQuery(['v2', 'home'])
  invalidateQuery(['v2', 'books'])
  invalidateQuery(['v2', 'book-words', 'all'])
  if (body?.kind === 'book') invalidateQuery(['v2', 'shop-book', body.id])
  return r
}
