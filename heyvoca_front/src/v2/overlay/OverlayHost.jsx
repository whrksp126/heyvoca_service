import { createPortal } from 'react-dom'
import { AnimatePresence, motion, useDragControls } from 'framer-motion'
import { X, CaretLeft } from '@phosphor-icons/react'
import IconButton from '../components/IconButton'
import { modalPop } from '../lib/feel/motion'
import { OverlayDepth } from '../lib/back'

const render = (content, close) => (typeof content === 'function' ? content({ close }) : content)

function Modal({ item, onClose, covered = false }) {
  const { title } = item.options
  return (
    <div className={`absolute inset-0 flex items-center justify-center px-[9%] transition-colors duration-200 ${covered ? 'pointer-events-none bg-transparent' : 'pointer-events-auto bg-hv-dim'}`}
      onPointerDown={(e) => { if (e.target === e.currentTarget && item.options.dismissible !== false) onClose() }}>
      <motion.div role="dialog" aria-modal="true" aria-label={title} {...modalPop}
        style={{ visibility: covered ? 'hidden' : undefined }}
        className="relative w-full max-w-[320px] rounded-[20px] border-2 border-hv-line bg-hv-sheet px-5 pb-5 pt-4 shadow-[0_5px_0_#F0C9DD]">
        {title && (
          <div className="relative mb-3 flex min-h-[36px] items-center justify-center">
            <h2 className="px-9 text-center font-hv text-[22px] leading-tight text-hv-ink">{title}</h2>
            <IconButton label="닫기" size="sm" onClick={onClose} className="absolute -right-1 top-0 !h-9 !w-9"><X size={18} weight="bold" /></IconButton>
          </div>
        )}
        <div className="text-[15px] leading-[1.45] text-hv-ink">{render(item.content, onClose)}</div>
      </motion.div>
    </div>
  )
}

// 바텀시트 — 아래에서 올라오고, 손잡이·머리글을 잡아 아래로 끌면 닫힌다(본문 스크롤과 충돌하지 않게 드래그는 손잡이 영역만).
function Sheet({ item, onClose, covered = false }) {
  const controls = useDragControls()
  const { title, bare = false } = item.options
  // bare: 딤 + 아래에서 올라오기만 하고, 판·머리글은 내용이 직접 그린다(새 디자인 시트용)
  if (bare) {
    return (
      <div className={`absolute inset-0 flex items-end justify-center transition-colors duration-200 ${covered ? 'pointer-events-none bg-transparent' : 'pointer-events-auto bg-[rgba(60,40,25,.45)]'}`}
        onPointerDown={(e) => { if (e.target === e.currentTarget && item.options.dismissible !== false) onClose() }}>
        <motion.div role="dialog" aria-modal="true" aria-label={title} className="w-full"
          initial={{ y: '100%' }} animate={{ y: covered ? '105%' : 0 }} transition={{ type: 'spring', damping: 30, stiffness: 380 }}>
          {render(item.content, onClose)}
        </motion.div>
      </div>
    )
  }
  return (
    <div className={`absolute inset-0 flex items-end justify-center transition-colors duration-200 ${covered ? 'pointer-events-none bg-transparent' : 'pointer-events-auto bg-hv-dim'}`}
      onPointerDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <motion.div role="dialog" aria-modal="true" aria-label={title}
        initial={{ y: '100%' }} animate={{ y: covered ? '105%' : 0 }} transition={{ type: 'spring', damping: 30, stiffness: 380 }}
        drag="y" dragControls={controls} dragListener={false}
        dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.7 }}
        onDragEnd={(_, info) => { if (info.offset.y > 110 || info.velocity.y > 600) onClose() }}
        className="relative flex max-h-[88%] w-full max-w-[600px] flex-col rounded-t-[24px] border-2 border-b-0 border-hv-line bg-hv-sheet shadow-[0_-4px_0_#F0C9DD]">
        <div className="touch-none select-none px-5 pb-2 pt-2.5" onPointerDown={(e) => controls.start(e)}>
          <div className="mx-auto h-1.5 w-12 rounded-full bg-hv-line" />
          {title && <h2 className="mt-2.5 text-center font-hv text-[22px] leading-tight text-hv-ink">{title}</h2>}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-8 pt-1 text-[15px] leading-[1.45] text-hv-ink">{render(item.content, onClose)}</div>
      </motion.div>
    </div>
  )
}

// 풀시트 — 기본은 오른쪽에서 밀려 들어오고, from='bottom' 이면 아래에서 올라온다.
function Full({ item, onClose, top = true }) {
  const { title, from = 'right', bare = false } = item.options
  const initial = from === 'bottom' ? { y: '100%' } : { x: '100%' }
  // bare: 머리글·여백 없이 화면 전체를 내용에 맡긴다(자체 머리글을 그리는 화면용)
  if (bare) {
    return (
      <motion.div role="dialog" aria-modal="true" aria-label={title}
        initial={initial} animate={{ x: 0, y: 0 }} transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
        className="pointer-events-auto absolute inset-0 isolate overflow-x-hidden hv-root" style={{ overflowY: top ? 'auto' : 'hidden', overscrollBehavior: 'contain' }}>
        {render(item.content, onClose)}
      </motion.div>
    )
  }
  return (
    <motion.div role="dialog" aria-modal="true" aria-label={title}
      initial={initial} animate={{ x: 0, y: 0 }} transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
      className="pointer-events-auto absolute inset-0 isolate flex flex-col hv-root">
      <div className="relative flex h-14 shrink-0 items-center justify-center px-4 pt-[env(safe-area-inset-top)]">
        <IconButton label="닫기" size="sm" onClick={onClose} className="absolute left-4">
          {from === 'bottom' ? <X size={18} weight="bold" /> : <CaretLeft size={18} weight="bold" />}
        </IconButton>
        <h2 className="font-hv text-[22px] text-hv-ink">{title}</h2>
      </div>
      <div className="min-h-0 flex-1 px-5 pb-8" style={{ overflowY: top ? 'auto' : 'hidden', overscrollBehavior: 'contain' }}>{render(item.content, onClose)}</div>
    </motion.div>
  )
}

const LAYER = { modal: Modal, sheet: Sheet, full: Full }

/** 스택을 그리는 곳 — 아래 항목부터 순서대로 쌓이므로 모달 위 모달은 딤이 한 겹 더 깔린다. */
export default function OverlayHost({ stack, toasts, onClose }) {
  const host = typeof document !== 'undefined' ? document.querySelector('.hv-root') || document.body : null
  if (!host) return null
  return createPortal(
    <>
      {stack.length > 0 && (
        <div className="hv-overlay-layer pointer-events-none fixed inset-0 z-[80]">
          {stack.map((item, i) => {
            const Layer = LAYER[item.kind]
            // 시트·모달 위에 다른 시트·모달이 올라오면 아래 것은 잠시 내려 숨긴다(두 장이 겹쳐 보이지 않게) — 위 것을 닫으면 다시 올라온다
            const next = stack[i + 1]
            const covered = item.kind !== 'full' && !!next && next.kind !== 'full'
            return <OverlayDepth.Provider key={item.id} value={i + 1}><Layer item={item} top={i === stack.length - 1} covered={covered} onClose={() => onClose(item.id)} /></OverlayDepth.Provider>
          })}
        </div>
      )}
      {/* 토스트 — 앱 전체에서 이 한 가지 모양만 쓴다(코코아색 판, 크림 글자).
          자리는 햄도쿠처럼 방금 누른 곳 바로 위(손가락에 가리지 않게), 누른 적이 없으면 화면 아래쪽 같은 자리. */}
      <AnimatePresence>
        {toasts.map((t, i) => (
          <motion.div key={t.id} exit={{ opacity: 0, transition: { duration: 0.18 } }} className="pointer-events-none fixed inset-x-0 z-[95] flex justify-center px-6"
            style={{ top: `calc(${t.top}px - ${(toasts.length - 1 - i) * 52}px)`, transform: 'translateY(-100%)' }}>
            <motion.div
              initial={{ opacity: 0, y: 8, scale: 0.92 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.18 } }}
              transition={{ type: 'spring', damping: 22, stiffness: 420 }}
              className="max-w-[88vw] break-keep rounded-[14px] px-5 py-[11px] text-center font-hv text-[16px] leading-snug text-[var(--c-FFF8EE,#FFF8EE)]"
              style={{ background: 'rgba(78, 52, 40, 0.94)', boxShadow: '0 4px 14px rgba(60, 35, 20, 0.25)' }}>
              {t.message}
            </motion.div>
          </motion.div>
        ))}
      </AnimatePresence>
    </>,
    host,
  )
}
