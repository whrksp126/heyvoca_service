import { createContext, useContext, useEffect, useRef } from 'react'

/*
 * 뒤로가기(안드로이드 하드웨어 버튼 · iOS 가장자리 스와이프) 단계 관리.
 *
 * 앱은 뒤로가기를 누르면 window.onBackPressed() 를 부른다. v2 에서는 아래 순서로 한 단계만 되돌린다.
 *   1) 맨 위 오버레이 안의 화면이 등록한 단계(예: 사전 검색 결과 → 사전 첫 화면)
 *   2) 맨 위 오버레이(모달·바텀시트·풀시트) 닫기
 *   3) 오버레이 밖 화면이 등록한 단계(예: 학습 중 → '그만할까요?' 시트)
 *   4) 홈이면 '한 번 더 누르면 종료' → 2초 안에 다시 누르면 앱 종료, 그 밖의 화면이면 이전 화면
 */

/** 오버레이 깊이 — 오버레이 밖 화면은 0, 첫 시트 안은 1 … */
export const OverlayDepth = createContext(0)

const handlers = [] // { depth, fn }

/** 이 화면에서 뒤로가기를 가로챈다. fn 이 false 를 돌려주면 다음 단계로 넘긴다. */
export function useBackHandler(fn, active = true) {
  const depth = useContext(OverlayDepth)
  const ref = useRef(fn)
  ref.current = fn
  useEffect(() => {
    if (!active) return undefined
    const entry = { depth, fn: () => ref.current() }
    handlers.push(entry)
    return () => { const i = handlers.indexOf(entry); if (i >= 0) handlers.splice(i, 1) }
  }, [active, depth])
}

/** 지금 오버레이 깊이에서 가장 최근에 등록된 단계를 실행한다. 처리했으면 true */
export function runBackHandler(depth) {
  for (let i = handlers.length - 1; i >= 0; i -= 1) {
    if (handlers[i].depth !== depth) continue
    if (handlers[i].fn() !== false) return true
  }
  return false
}
