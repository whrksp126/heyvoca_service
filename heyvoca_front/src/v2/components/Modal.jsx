import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'framer-motion'
import { X } from '@phosphor-icons/react'
import IconButton from './IconButton'
import { modalPop, modalFade } from '../lib/feel/motion'
import { sfx } from '../lib/feel/sfx'

/**
 * 모달 — 제목 가운데 + 우상단 원형 X. 딤은 즉시 깔리고, 팝은 scale .75→1.04→1 (MOTION §2).
 * 퇴장은 즉시(애니메이션 없음). 모달 위 모달은 딤이 한 겹 더 깔린다(중첩 렌더하면 됨).
 * motion: 'pop'(기본) | 'fade'(이벤트/선택 모달)
 */
export default function Modal({ open, onClose, title, children, footer, motion: kind = 'pop', closeOnDim = true, className = '' }) {
  useEffect(() => {
    if (!open) return undefined
    sfx.modalOpen()
    const onKey = (e) => e.key === 'Escape' && onClose && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null
  const host = document.querySelector('.hv-root') || document.body
  const preset = kind === 'fade' ? modalFade : modalPop

  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-hv-dim px-[9%]"
      onPointerDown={(e) => { if (closeOnDim && e.target === e.currentTarget && onClose) onClose() }}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        {...preset}
        className={`relative w-full max-w-[320px] rounded-[20px] border-2 border-hv-line bg-hv-sheet px-5 pb-5 pt-4 shadow-[0_5px_0_#F0C9DD] ${className}`}
      >
        <div className="relative flex min-h-[36px] items-center justify-center">
          <h2 className="px-9 text-center font-hv text-[22px] leading-tight text-hv-ink">{title}</h2>
          {onClose && (
            <IconButton label="닫기" size="sm" onClick={onClose} className="absolute -right-1 top-0 !h-9 !w-9">
              <X size={18} weight="bold" />
            </IconButton>
          )}
        </div>
        <div className="mt-3 text-[15px] leading-[1.45] text-hv-ink">{children}</div>
        {footer && <div className="mt-4 flex flex-col gap-2.5">{footer}</div>}
      </motion.div>
    </div>,
    host,
  )
}
