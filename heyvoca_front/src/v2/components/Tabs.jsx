import usePress from './usePress'

function Tab({ item, selected, onSelect }) {
  const { pressed, handlers } = usePress(() => onSelect(item.key))
  return (
    <button
      type="button"
      role="tab"
      aria-selected={selected}
      data-pressed={pressed}
      {...handlers}
      className={[
        'relative flex h-12 flex-1 select-none items-center justify-center gap-1.5 rounded-t-2xl border-2 border-b-0 font-hv text-[17px]',
        'transition-[filter] duration-[50ms] data-[pressed=true]:brightness-[0.85]',
        selected
          ? 'z-10 -mb-0.5 border-hv-pink-edge bg-hv-pink-face text-white [text-shadow:0_2px_0_rgba(150,30,110,.3)] shadow-[inset_0_3px_0_var(--hv-pink-hi)]'
          : 'border-hv-line bg-hv-soft-face text-hv-ink-2',
      ].join(' ')}
    >
      {item.icon}
      {item.label}
    </button>
  )
}

/** 큰 폴더 탭 — 전환은 즉시(애니메이션 없음). items: [{ key, label, icon? }] */
export default function Tabs({ items, value, onChange, className = '' }) {
  return (
    <div role="tablist" className={`flex items-end gap-1.5 border-b-2 border-hv-pink-edge px-1 ${className}`}>
      {items.map((it) => (
        <Tab key={it.key} item={it} selected={it.key === value} onSelect={onChange} />
      ))}
    </div>
  )
}
