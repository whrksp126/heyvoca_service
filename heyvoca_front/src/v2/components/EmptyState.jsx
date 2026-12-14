/** 빈 상태 — 옅은 테두리 카드 + 아이콘 + 굵은 문구 + 보조 문구 + (선택) 액션. */
export default function EmptyState({ icon, title, desc, action, className = '' }) {
  return (
    <div className={`flex flex-col items-center rounded-2xl border-2 border-hv-line bg-hv-card px-6 py-8 text-center ${className}`}>
      {icon && <div className="mb-3 flex h-16 w-16 items-center justify-center rounded-full bg-hv-soft-face text-hv-icon">{icon}</div>}
      <p className="font-hv text-[18px] text-hv-ink">{title}</p>
      {desc && <p className="mt-1 text-[13px] leading-[1.45] text-hv-ink-2">{desc}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}
