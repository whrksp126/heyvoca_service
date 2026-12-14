import usePress from './usePress'

/**
 * 큰 토글 — 노브는 미끄러지지 않고 즉시 전환, 누르는 동안 트랙만 어두워진다.
 * variant 'switch'(ON/OFF 글자 트랙, 기본) | 'icon'(아이콘, 꺼짐 = 회색 + 빨간 사선)
 */
export default function Toggle({ checked, onChange, variant = 'switch', icon = null, label, disabled = false, className = '' }) {
  const { pressed, handlers } = usePress(() => onChange && onChange(!checked), { disabled })

  if (variant === 'icon') {
    return (
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        data-pressed={pressed}
        {...handlers}
        className={[
          'relative flex h-12 w-12 select-none items-center justify-center rounded-2xl border-2 border-hv-line bg-white shadow-[0_3px_0_#F0C9DD]',
          'mb-[3px] transition-[transform,filter] duration-[80ms] data-[pressed=true]:scale-[0.88] data-[pressed=true]:brightness-[0.8]',
          checked ? 'text-hv-icon' : 'text-hv-ink-3 grayscale', className,
        ].join(' ')}
      >
        {icon}
        {!checked && <span className="absolute h-[3px] w-8 rotate-45 rounded-full bg-hv-bad" />}
      </button>
    )
  }
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      data-pressed={pressed}
      {...handlers}
      className={[
        'relative h-9 w-[76px] select-none rounded-full border-2 transition-[filter] duration-[50ms] data-[pressed=true]:brightness-[0.85]',
        checked ? 'border-hv-pink-edge bg-hv-pink-face' : 'border-hv-line bg-hv-soft-base/60',
        disabled ? 'opacity-50' : '', className,
      ].join(' ')}
    >
      <span className={`absolute top-1/2 -translate-y-1/2 font-hv text-[14px] ${checked ? 'left-3 text-white' : 'right-3 text-hv-ink-2'}`}>
        {checked ? 'ON' : 'OFF'}
      </span>
      <span className={`absolute top-1/2 h-6 w-6 -translate-y-1/2 rounded-full bg-white shadow-[0_2px_0_rgba(0,0,0,.12)] ${checked ? 'right-1.5' : 'left-1.5'}`} />
    </button>
  )
}
