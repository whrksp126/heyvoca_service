// 로딩 화면에서 v2 화면들이 쓸 데이터·화면 코드를 미리 받아 둔다 — 버튼을 누르면 바로 보이게.
import { prefetchQuery } from './query'
import { v2Fetch } from './client'
import { getHome } from './home'
import { getMe } from './me'
import { getShop } from './shop'
import { getProfile } from './profile'
import { getSettings } from './settings'

const LIMIT_MS = 6000

// 화면마다 쓰는 그림 — 미리 받아 디코드해 두면 처음 열 때 그림이 늦게 뜨지 않는다.
// 후보 시안 폴더(*_candidates·hey_b_3d)는 앱에서 쓰지 않으니 뺀다.
const ALL = Object.entries(import.meta.glob('../assets/{hv/**/*.webp,pattern/*.svg}', { eager: true, query: '?url', import: 'default' }))
  .filter(([k]) => !/_candidates\/|hey_b_3d\//.test(k))
// 첫 화면(홈)·자주 여는 화면 그림은 디코드한 채로 잡아 둔다 — 참조가 없으면 디코드 결과가 버려진다.
// 나머지(특히 학습 효과 스프라이트처럼 큰 그림)는 받아서 캐시에만 둔다. 전부 잡아 두면 디코드 메모리가
// 270MB 를 넘어, 백그라운드에서 웹뷰가 정리돼 앱이 새로 시작되는 원인이 된다.
const HOLD = /\/(home|entry|deco|deco_p2|icons|icons_p2)\/|pattern\//
const KEEP = []
function preloadImages() {
  return Promise.allSettled(ALL.map(([k, src]) => {
    const im = new Image(); im.decoding = 'async'; im.src = src
    if (!HOLD.test(k)) return new Promise((r) => { im.onload = im.onerror = r })
    KEEP.push(im)
    return im.decode ? im.decode().catch(() => {}) : Promise.resolve()
  }))
}
// 글꼴 — 글자가 늦게 바뀌어 보이지 않게(Jua)
function preloadFonts() {
  try { return document.fonts?.load ? Promise.allSettled([document.fonts.load('16px Jua'), document.fonts.load('700 16px Pretendard')]) : Promise.resolve() } catch { return Promise.resolve() }
}

/** 로그인과 상관없는 것(화면 코드·그림·글꼴) — 로그인 확인을 기다리지 않고 웹 로딩이 시작되자마자 받는다 */
let assetsJob = null
export function prefetchV2Assets() {
  if (!assetsJob) assetsJob = Promise.allSettled([import('../V2App').then(preloadFonts).catch(() => {}), preloadImages()])
  return assetsJob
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
    prefetchV2Assets(), // 이미 시작했으면 그 작업을 그대로 기다린다
  ]
  return Promise.race([Promise.allSettled(jobs), new Promise((r) => setTimeout(r, LIMIT_MS))])
}
