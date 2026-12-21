const TONE = {
  plain: 'bg-white border-hv-line text-hv-ink',
  pink: 'bg-hv-soft-face border-hv-soft-edge text-hv-ink-2',
  dark: 'bg-hv-pink-edge/25 border-transparent text-hv-ink',
  good: 'bg-[var(--c-DDF6EA,#DDF6EA)] border-[var(--c-A9E0C7,#A9E0C7)] text-[var(--c-2F7D5B,#2F7D5B)]',
}

/** 알약 — 타이머·카운터·재화·칩. icon 은 앞쪽. */
export default function Pill({ icon, tone = 'plain', className = '', children }) {
  return (
    <span className={`inline-flex h-8 items-center gap-1.5 rounded-full border-2 px-3 font-hv text-[15px] leading-none ${TONE[tone] || TONE.plain} ${className}`}>
      {icon}
      {children}
    </span>
  )
}
