import usePress from './usePress'

// 파스텔 5색: 면 / 테두리 / 바닥층 (토큰 --hv-{tone}-card[-edge|-base])
const TONE = {
  pink: '[--face:var(--hv-pink-card)] [--edge:var(--hv-pink-card-edge)] [--base:var(--hv-pink-card-base)]',
  lilac: '[--face:var(--hv-lilac-card)] [--edge:var(--hv-lilac-card-edge)] [--base:var(--hv-lilac-card-base)]',
  mint: '[--face:var(--hv-mint-card)] [--edge:var(--hv-mint-card-edge)] [--base:var(--hv-mint-card-base)]',
  sky: '[--face:var(--hv-sky-card)] [--edge:var(--hv-sky-card-edge)] [--base:var(--hv-sky-card-base)]',
  peach: '[--face:var(--hv-peach-card)] [--edge:var(--hv-peach-card-edge)] [--base:var(--hv-peach-card-base)]',
  plain: '[--face:var(--hv-card)] [--edge:var(--hv-line)] [--base:var(--c-F0C9DD,#F0C9DD)]',
}
export const CARD_TONES = ['pink', 'lilac', 'mint', 'sky', 'peach']

/**
 * 파스텔 카드 — 면 + 1.5px 테두리 + 바닥층. onClick 이 있으면 버튼과 같은 누름:
 * 살짝 축소 + 바닥층이 줄며 내려앉음 + 어두워짐. 빠른 탭에도 보이도록 최소 130ms 유지 후 실행.
 * tag: 좌상단에 걸치는 작은 태그.
 */
export default function Card({ tone = 'plain', onClick, tag = null, className = '', children, ...rest }) {
  const { pressed, handlers } = usePress(onClick, { disabled: !onClick, minMs: 130 })
  const interactive = !!onClick
  return (
    <div
      data-pressed={pressed}
      {...(interactive ? {
        role: 'button',
        tabIndex: 0,
        ...handlers,
        onKeyDown: (e) => { if (e.key === 'Enter' && e.target === e.currentTarget) onClick(e) },
      } : {})}
      {...rest}
      className={[
        'relative rounded-2xl border-[1.5px] border-[var(--edge)] bg-[var(--face)]',
        interactive
          ? 'mb-[5px] cursor-pointer touch-manipulation select-none shadow-[0_5px_0_var(--base)] transition-[transform,filter,box-shadow] duration-[60ms] ease-out data-[pressed=true]:translate-y-[4px] data-[pressed=true]:scale-[0.95] data-[pressed=true]:brightness-[0.84] data-[pressed=true]:shadow-[0_1px_0_var(--base)]'
          : 'mb-[3px] shadow-[0_3px_0_var(--base)]',
        TONE[tone] || TONE.plain, className,
      ].join(' ')}
    >
      {tag && (
        <span className="absolute -top-2.5 left-3 rounded-full border-2 border-white bg-hv-pink-edge px-2.5 py-0.5 font-hv text-[12px] leading-none text-white">
          {tag}
        </span>
      )}
      {children}
    </div>
  )
}
