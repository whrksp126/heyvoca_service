/**
 * 뱃지 — count(빨강 개수) | dot(빨간 점) | label(NEW 등).
 * 부모에 relative 를 주고 우상단에 붙는다(inline=true 면 흐름 안에 둔다).
 */
export default function Badge({ count, dot = false, label, inline = false, className = '' }) {
  const pos = inline ? '' : 'absolute -right-1 -top-1'
  if (dot) return <span className={`${pos} h-3 w-3 rounded-full border-2 border-white bg-hv-bad ${className}`} />
  const text = label ?? (count > 99 ? '99+' : count)
  if (text === undefined || text === null || text === 0) return null
  return (
    <span className={`${pos} inline-flex h-5 min-w-[20px] items-center justify-center rounded-full border-2 border-white px-1 font-hv text-[11px] leading-none text-white ${label ? 'bg-hv-carrot' : 'bg-hv-bad'} ${className}`}>
      {text}
    </span>
  )
}
