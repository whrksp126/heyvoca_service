// 로딩 화면에서 v2 화면들이 쓸 데이터·화면 코드를 미리 받아 둔다 — 버튼을 누르면 바로 보이게.
import { prefetchQuery } from './query'
import { v2Fetch } from './client'
import { getHome } from './home'
import { getMe } from './me'
import { getShop } from './shop'
import { getProfile } from './profile'
import { getSettings } from './settings'

const LIMIT_MS = 6000

// 로딩 화면에 '지금 실제로 무엇을 받는지' 보여 주기 위한 진행 상태(꾸민 문구 없이 실제 작업 이름)
const ST = { pending: new Map(), img: { done: 0, total: 0 }, font: 'idle', code: 'idle' }
let seq = 0
function track(label, p) {
  const id = ++seq
  ST.pending.set(id, label)
  return Promise.resolve(p).finally(() => ST.pending.delete(id))
}
/** 지금 진행 중인 일 — { labels: [...], img: {done,total}, code, font } */
export function loadStatus() {
  return { labels: [...ST.pending.values()], img: { ...ST.img }, code: ST.code, font: ST.font }
}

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
  ST.img = { done: 0, total: ALL.length }
  return Promise.allSettled(ALL.map(([k, src]) => {
    const im = new Image(); im.decoding = 'async'; im.src = src
    const p = !HOLD.test(k) ? new Promise((r) => { im.onload = im.onerror = r })
      : (KEEP.push(im), im.decode ? im.decode().catch(() => {}) : Promise.resolve())
    return p.finally(() => { ST.img.done += 1 })
  }))
}
// 글꼴 — 글자가 늦게 바뀌어 보이지 않게(Jua)
function preloadFonts() {
  ST.font = 'run'
  try { return (document.fonts?.load ? Promise.allSettled([document.fonts.load('16px Jua'), document.fonts.load('700 16px Pretendard')]) : Promise.resolve()).finally(() => { ST.font = 'done' }) } catch { ST.font = 'done'; return Promise.resolve() }
}

/** 로그인과 상관없는 것(화면 코드·그림·글꼴) — 로그인 확인을 기다리지 않고 웹 로딩이 시작되자마자 받는다 */
let assetsJob = null
export function prefetchV2Assets() {
  if (!assetsJob) {
    ST.code = 'run'
    const code = import('../V2App').finally(() => { ST.code = 'done' })
    assetsJob = Promise.allSettled([code.then(preloadFonts).catch(() => {}), preloadImages()])
  }
  return assetsJob
}

/** 모두 끝나거나 상한(6초)이 지나면 풀린다. 실패는 무시(화면이 열릴 때 다시 불러온다). */
export function prefetchV2(platform = 'android') {
  const jobs = [
    track('홈 화면 정보', prefetchQuery(['v2', 'home'], getHome)),
    track('내 계정 정보', prefetchQuery(['v2', 'me'], getMe)),
    track('상점 목록', prefetchQuery(['v2', 'shop'], getShop)),
    track('보카 통계', prefetchQuery(['v2', 'stats'], () => v2Fetch('/stats'))),
    track('프로필', prefetchQuery(['v2', 'profile'], getProfile)),
    track('설정', prefetchQuery(['v2', 'settings'], getSettings)),
    track('단어 사전', prefetchQuery(['v2', 'dict-home'], () => v2Fetch('/dict/home'))),
    track('내 단어장 목록', prefetchQuery(['v2', 'books'], () => v2Fetch('/books'))),
    track('보석 상품', prefetchQuery(['v2', 'shop-gems', platform], () => v2Fetch('/shop/gems', 'GET', { platform }))),
    // 화면 코드(지연 로딩 조각)도 미리
    prefetchV2Assets(), // 이미 시작했으면 그 작업을 그대로 기다린다
  ]
  return Promise.race([Promise.allSettled(jobs), new Promise((r) => setTimeout(r, LIMIT_MS))])
}
