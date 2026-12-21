import usePress from './usePress'

// 젤리 입체: 면(--face) / 윗 하이라이트(inset --hi) / 외곽(--edge) / 바닥층(--base 5px).
// 누르면 전체가 scale 0.88 + 어두워지고 바닥층도 함께 줄어든다(따로 눌려 들어가지 않음).
const VARIANT = {
  primary:
    '[--face:var(--hv-pink-face)] [--hi:var(--hv-pink-hi)] [--edge:var(--hv-pink-edge)] [--base:var(--hv-pink-base)] text-white [text-shadow:0_2px_0_rgba(150,30,110,.35)]',
  secondary:
    '[--face:var(--hv-soft-face)] [--hi:var(--hv-soft-hi)] [--edge:var(--hv-soft-edge)] [--base:var(--hv-soft-base)] text-hv-ink-2',
  // 정오 결과·확인용 보조색
  good:
    '[--face:var(--hv-good)] [--hi:var(--c-8FE0BA,#8FE0BA)] [--edge:var(--hv-good-base)] [--base:var(--hv-good-base)] text-white [text-shadow:0_2px_0_rgba(20,90,60,.35)]',
}
const SIZE = {
  sm: 'h-9 min-w-[64px] rounded-full px-4 text-[15px]',
  md: 'h-[52px] min-w-[96px] rounded-[18px] px-6 text-[17px]',
  lg: 'h-[58px] min-w-[120px] rounded-[20px] px-7 text-[20px]',
}

export default function Button({ forcePressed = false,
  variant = 'primary', size = 'md', disabled = false, block = false,
  icon = null, iconRight = null, onClick, className = '', children, type = 'button', ...rest
}) {
  const { pressed, handlers } = usePress(onClick, { disabled })
  const look = disabled
    ? '[--face:var(--c-E8DCE2,#E8DCE2)] [--hi:var(--c-F3EAEE,#F3EAEE)] [--edge:var(--c-D9C9D1,#D9C9D1)] [--base:var(--c-D9C9D1,#D9C9D1)] text-hv-ink-3'
    : VARIANT[variant] || VARIANT.primary
  return (
    <button
      type={type}
      disabled={disabled}
      data-pressed={pressed || forcePressed}
      {...handlers}
      {...rest}
      className={[
        'relative inline-flex select-none touch-manipulation items-center justify-center gap-1.5 whitespace-nowrap font-hv',
        'border-2 border-[var(--edge)] bg-[var(--face)]',
        'shadow-[0_5px_0_var(--base),inset_0_3px_0_var(--hi),0_8px_14px_rgba(194,63,152,.14)]',
        'transition-[transform,filter,box-shadow] duration-[80ms] ease-out',
        'data-[pressed=true]:scale-[0.88] data-[pressed=true]:brightness-[0.8]',
        'data-[pressed=true]:shadow-[0_2px_0_var(--base),inset_0_3px_0_var(--hi),0_3px_6px_rgba(194,63,152,.12)]',
        disabled ? 'cursor-not-allowed shadow-[0_3px_0_var(--base),inset_0_3px_0_var(--hi)]' : 'cursor-pointer',
        'mb-[5px]',
        look, SIZE[size] || SIZE.md, block ? 'flex w-full' : '', className,
      ].join(' ')}
    >
      {icon}
      {children}
      {iconRight}
    </button>
  )
}
