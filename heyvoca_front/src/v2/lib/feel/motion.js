// v2 모션 프리셋 (MOTION §1·§2·§3). framer-motion props 로 그대로 펼쳐 쓴다.
import { useEffect, useRef, useState } from 'react'

/** 버튼 누름 — scale 0.88 + 어두워짐, 80ms. 손 떼면 복귀 연출 없이 즉시. */
export const press = {
  whileTap: { scale: 0.88, filter: 'brightness(0.8)' },
  transition: { duration: 0.08 },
}

/** 리스트/카드 행 누름 — 밝기만. */
export const pressRow = {
  whileTap: { filter: 'brightness(0.85)' },
  transition: { duration: 0.05 },
}

/** 시스템/정보 모달 팝 — scale .75→1.04→1, 약 170ms. */
export const modalPop = {
  initial: { scale: 0.75 },
  animate: { scale: [0.75, 1.04, 1] },
  transition: { duration: 0.17, times: [0, 0.7, 1], ease: 'easeOut' },
}

/** 이벤트/선택 모달 — scale .85→1 + 페이드, 150ms. */
export const modalFade = {
  initial: { scale: 0.85, opacity: 0 },
  animate: { scale: 1, opacity: 1 },
  transition: { duration: 0.15, ease: 'easeOut' },
}

/** 도착 대상 탄성 튕김 (0.94↔1.02 감쇠). 키가 바뀔 때마다 재생하려면 key 를 바꿔라. */
export const bounceArrive = {
  animate: { scale: [1, 0.94, 1.02, 0.99, 1] },
  transition: { duration: 0.45, ease: 'easeOut' },
}

/** 카운터 펄스 (정답 시 1.15). */
export const pulse = {
  animate: { scale: [1, 1.15, 1] },
  transition: { duration: 0.3, ease: 'easeOut' },
}

/** 목록 행 순차 등장 간격(초). */
export const ROW_STAGGER = 0.125

/**
 * 카운트업 훅 — target 이 바뀌면 현재 값에서 새 값으로 duration(ms) 동안 올라간다.
 * @returns {number} 현재 표시 값(정수)
 */
export function useCountUp(target, { duration = 350, from = 0 } = {}) {
  const [value, setValue] = useState(from)
  const cur = useRef(from)
  useEffect(() => {
    const start = cur.current
    const diff = target - start
    if (diff === 0) return undefined
    let raf = 0
    let t0 = 0
    const step = (t) => {
      if (!t0) t0 = t
      const p = Math.min((t - t0) / duration, 1)
      const eased = 1 - Math.pow(1 - p, 3)
      cur.current = start + diff * eased
      setValue(Math.round(cur.current))
      if (p < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [target, duration])
  return value
}

export { default as FlyToTarget } from './FlyToTarget'
