import usePress from './usePress'

const SIZE = { sm: 'h-9 w-9', md: 'h-11 w-11', lg: 'h-12 w-12' }

/** 흰 원형 아이콘 버튼 — 면 흰색 + 바닥층 3px. 우상단 badge 슬롯. */
export default function IconButton({ forcePressed = false, children, label, size = 'md', disabled = false, onClick, badge = null, className = '', ...rest }) {
  const { pressed, handlers } = usePress(onClick, { disabled })
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      data-pressed={pressed || forcePressed}
      {...handlers}
      {...rest}
      className={[
        'relative inline-flex select-none touch-manipulation items-center justify-center rounded-full',
        'border-2 border-hv-line bg-white text-hv-icon',
        'shadow-[0_3px_0_#F0C9DD,0_6px_10px_rgba(194,63,152,.1)]',
        'transition-[transform,filter,box-shadow] duration-[80ms] ease-out',
        'data-[pressed=true]:scale-[0.88] data-[pressed=true]:brightness-[0.8]',
        'data-[pressed=true]:shadow-[0_1px_0_#F0C9DD]',
        disabled ? 'opacity-50' : '',
        'mb-[3px]', SIZE[size] || SIZE.md, className,
      ].join(' ')}
    >
      {children}
      {badge}
    </button>
  )
}
