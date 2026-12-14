import { motion } from 'framer-motion'

const FILL = {
  pink: 'bg-hv-pink-face',
  good: 'bg-hv-good',
  carrot: 'bg-hv-carrot',
}

/** 진행바 — value 0~1. 채움 폭만 부드럽게(0.3s). label 은 막대 위 오른쪽 숫자. */
export default function ProgressBar({ value = 0, tone = 'pink', height = 'h-4', label, className = '' }) {
  const pct = Math.round(Math.min(Math.max(value, 0), 1) * 100)
  return (
    <div className={className}>
      {label && <div className="mb-1 text-right font-hv text-[13px] text-hv-ink-2">{label}</div>}
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        className={`relative w-full overflow-hidden rounded-full border-2 border-hv-line bg-white ${height}`}
      >
        <motion.div
          className={`h-full rounded-full shadow-[inset_0_3px_0_rgba(255,255,255,.45)] ${FILL[tone] || FILL.pink}`}
          initial={false}
          animate={{ width: `${pct}%` }}
          transition={{ duration: 0.3, ease: 'easeOut' }}
        />
      </div>
    </div>
  )
}
