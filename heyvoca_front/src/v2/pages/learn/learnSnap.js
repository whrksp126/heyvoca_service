/**
 * 학습 중 상태 보관 — 화면이 오래 꺼져 OS 가 앱(또는 웹뷰)을 정리해도 다시 켜면 하던 문제부터 이어 간다.
 * 슬라이드가 바뀔 때마다 localStorage 에 쓰고, 학습을 끝내거나 그만두면 지운다.
 */
const KEY = 'hv2:learnSnap'
const MAX_AGE = 6 * 60 * 60 * 1000 // 6시간이 지나면 새로 시작

export function saveSnap(data) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...data, at: Date.now() })) } catch { /* 용량 초과 등은 무시 */ }
}

export function clearSnap() {
  try { localStorage.removeItem(KEY) } catch { /* noop */ }
}

/** 유효한 보관본(6시간 이내)만 돌려준다. mode 를 주면 같은 학습일 때만 */
export function peekSnap(mode) {
  try {
    const x = JSON.parse(localStorage.getItem(KEY) || 'null')
    if (!x || x.v !== 1 || Date.now() - (x.at || 0) > MAX_AGE) return null
    if (mode && x.mode !== mode) return null
    return x
  } catch { return null }
}
