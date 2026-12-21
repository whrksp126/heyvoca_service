// 로딩 화면에서 v2 화면들이 쓸 데이터·화면 코드를 미리 받아 둔다 — 버튼을 누르면 바로 보이게.
import { prefetchQuery } from './query'
import { v2Fetch } from './client'
import { getHome } from './home'
import { getMe } from './me'
import { getShop } from './shop'
import { getProfile } from './profile'
import { getSettings } from './settings'

const LIMIT_MS = 6000

// 화면마다 쓰는 그림 — 미리 받아 디코드해 두면 처음 열 때 그림이 늦게 뜨지 않는다
const IMGS = Object.values(import.meta.glob('../assets/hv/{shop,streak,profile,settings,dict,icons,icons_p2,learn,deco}/*.webp', { eager: true, query: '?url', import: 'default' }))
function preloadImages() {
  return Promise.allSettled(IMGS.map((src) => { const im = new Image(); im.src = src; return im.decode ? im.decode().catch(() => {}) : Promise.resolve() }))
}

/** 모두 끝나거나 상한(6초)이 지나면 풀린다. 실패는 무시(화면이 열릴 때 다시 불러온다). */
export function prefetchV2(platform = 'android') {
  const jobs = [
    prefetchQuery(['v2', 'home'], getHome),
    prefetchQuery(['v2', 'me'], getMe),
    prefetchQuery(['v2', 'shop'], getShop),
    prefetchQuery(['v2', 'stats'], () => v2Fetch('/stats')),
    prefetchQuery(['v2', 'profile'], getProfile),
    prefetchQuery(['v2', 'settings'], getSettings),
    prefetchQuery(['v2', 'dict-home'], () => v2Fetch('/dict/home')),
    prefetchQuery(['v2', 'books'], () => v2Fetch('/books')),
    prefetchQuery(['v2', 'shop-gems', platform], () => v2Fetch('/shop/gems', 'GET', { platform })),
    // 화면 코드(지연 로딩 조각)도 미리
    import('../V2App').catch(() => {}),
    preloadImages(),
  ]
  return Promise.race([Promise.allSettled(jobs), new Promise((r) => setTimeout(r, LIMIT_MS))])
}
