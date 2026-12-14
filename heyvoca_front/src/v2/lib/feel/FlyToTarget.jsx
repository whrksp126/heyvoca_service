import { useEffect, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'framer-motion'

/**
 * 날아가는 보상 — from 좌표에서 to 좌표로 곡선을 그리며 순차 출발한다 (MOTION §3-4).
 * 보상이 "그것이 쓰일 자리"로 날아가는 연출. 도착할 때마다 onArrive(i) 를 부르니
 * 받는 쪽에서 bounceArrive 와 sfx.reward 를 연결한다.
 *
 * props
 *  - from, to: { x, y } 뷰포트 좌표(px)
 *  - count: 개수, stagger: 출발 간격(초), duration: 비행 시간(초)
 *  - children: 날아가는 모양(아이콘). 크기는 자식이 정한다.
 *  - onArrive(i), onDone()
 */
export default function FlyToTarget({ from, to, count = 3, stagger = 0.09, duration = 0.6, children, onArrive, onDone }) {
  const items = useMemo(() => Array.from({ length: count }, (_, i) => i), [count])

  useEffect(() => {
    const total = (duration + stagger * (count - 1)) * 1000 + 30
    const id = setTimeout(() => onDone && onDone(), total)
    return () => clearTimeout(id)
  }, [count, duration, stagger, onDone])

  const host = typeof document !== 'undefined' ? document.querySelector('.hv-root') || document.body : null
  if (!host || !from || !to) return null

  return createPortal(
    <div className="pointer-events-none fixed inset-0 z-[90]">
      {items.map((i) => {
        const jitter = (i - (count - 1) / 2) * 26
        const midX = (from.x + to.x) / 2 + jitter
        const midY = Math.min(from.y, to.y) - 60 - Math.abs(jitter) * 0.4
        return (
          <motion.div
            key={i}
            className="absolute left-0 top-0 -ml-5 -mt-5"
            initial={{ x: from.x, y: from.y, scale: 0.4, opacity: 0 }}
            animate={{
              x: [from.x, midX, to.x],
              y: [from.y, midY, to.y],
              scale: [0.4, 1.15, 0.7],
              opacity: [0, 1, 1],
            }}
            transition={{ duration, delay: i * stagger, times: [0, 0.45, 1], ease: 'easeInOut' }}
            onAnimationComplete={() => onArrive && onArrive(i)}
          >
            {children}
          </motion.div>
        )
      })}
    </div>,
    host,
  )
}
