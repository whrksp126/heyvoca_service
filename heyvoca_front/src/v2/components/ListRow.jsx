import usePress from './usePress'

/** 리스트 행 — 아이콘 칩 + 라벨(+보조) + 오른쪽 컨트롤. onClick 이 있으면 누름(밝기 0.85). */
export default function ListRow({ icon, label, sub, right, onClick, className = '' }) {
  const { pressed, handlers } = usePress(onClick, { disabled: !onClick })
  return (
    <div
      data-pressed={pressed}
      {...(onClick ? { role: 'button', tabIndex: 0, ...handlers } : {})}
      className={[
        'flex min-h-[44px] items-center gap-3 rounded-xl px-3 py-2 transition-[filter] duration-[50ms]',
        onClick ? 'cursor-pointer select-none data-[pressed=true]:brightness-[0.85]' : '', className,
      ].join(' ')}
    >
      {icon && (
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-hv-soft-face text-hv-icon">{icon}</span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[16px] text-hv-ink">{label}</span>
        {sub && <span className="block truncate text-[12px] text-hv-ink-2">{sub}</span>}
      </span>
      {right}
    </div>
  )
}
