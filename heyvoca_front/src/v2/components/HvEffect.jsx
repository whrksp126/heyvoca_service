import { motion } from 'framer-motion'
import HvArt from './HvArt'
import StampBadge from './StampBadge'

/*
 * 모든 학습 연출이 거치는 한 곳 — 지금은 최소 연출이고, 나중에 name 별로 스프라이트시트를 갈아끼운다.
 * 호출부는 name(+옵션)만 안다. 다시 재생하려면 key 를 바꾼다.
 *
 *  plant | grow | water  정답 0.5초 마이크로 연출(부모 가운데 위)
 *  stamp-correct | stamp-wrong  채점 도장(className 으로 위치)
 *  combo (run)           3연속부터 8단계 색 글자
 *  confetti              8연속 (자리만 — 아직 그리지 않음)
 *  sticker (text)        결과 제목 스티커
 *  levelup               레벨업 글자
 */
const MICRO_ICON = { plant: 'sprout', grow: 'sprout', water: 'drop' }
// 3,4,…,10연속 — 8단계
const COMBO_COLOR = ['var(--c-4FBF8B,#4FBF8B)', 'var(--c-3AAFC4,#3AAFC4)', 'var(--c-4C97E8,#4C97E8)', 'var(--c-7D7CE8,#7D7CE8)', 'var(--c-A96BD8,#A96BD8)', 'var(--c-E055B5,#E055B5)', 'var(--c-F0673F,#F0673F)', 'var(--c-E0465A,#E0465A)']
const OUTLINE = '[-webkit-text-stroke:6px_#fff] [paint-order:stroke_fill]'

export default function HvEffect({ name, run = 3, text = '', className = '' }) {
  if (MICRO_ICON[name]) {
    return (
      <motion.div
        aria-hidden
        className={`pointer-events-none absolute right-3 z-20 ${className}`}
        initial={{ opacity: 0, y: 12, scale: 0.5 }}
        animate={{ opacity: [0, 1, 1, 0], y: [12, -6, -10, -18], scale: [0.5, 1.1, 1, 1] }}
        transition={{ duration: 0.5, times: [0, 0.35, 0.75, 1] }}
      >
        <HvArt group="icons" name={MICRO_ICON[name]} className="h-12 w-12 !bg-transparent" />
      </motion.div>
    )
  }
  if (name === 'stamp-correct' || name === 'stamp-wrong') {
    const good = name === 'stamp-correct'
    return (
      <motion.div aria-hidden className={`pointer-events-none absolute z-10 ${className}`}
        initial={{ scale: 1.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.14 }}>
        <StampBadge label={good ? '정답!' : '오답!'} tone={good ? 'good' : 'red'} size={50} />
      </motion.div>
    )
  }
  if (name === 'combo') {
    const step = Math.min(Math.max(run, 3), 10) - 3
    return (
      <motion.p className={`pointer-events-none select-none font-hv leading-none ${OUTLINE} ${className}`}
        style={{ color: COMBO_COLOR[step], fontSize: 22 + step * 1.5 }}
        initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.15 }}>
        {run}연속!
      </motion.p>
    )
  }
  // 'confetti'(8연속) 자리 — 스프라이트시트가 준비되면 여기서 그린다. 지금은 아무것도 그리지 않는다.
  if (name === 'sticker' || name === 'levelup') {
    return (
      <motion.p className={`select-none text-center font-hv leading-tight text-hv-pink-edge ${OUTLINE} ${name === 'levelup' ? 'text-[26px]' : 'text-[42px]'} ${className}`}
        initial={{ scale: 1.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.18 }}>
        {name === 'levelup' ? '레벨 업!' : text}
      </motion.p>
    )
  }
  return null
}
