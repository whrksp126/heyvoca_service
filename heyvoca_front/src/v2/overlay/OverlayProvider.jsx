import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { OverlayContext } from './OverlayContext'
import OverlayHost from './OverlayHost'
import { sfx } from '../lib/feel/sfx'

let seq = 0

/**
 * 오버레이 스택 — 모달/시트/풀시트는 열릴 때 history 항목을 하나 쌓아 두 번째 뒤로가기가 아니라
 * 첫 뒤로가기로 맨 위 항목만 닫는다. 토스트는 history 와 무관하다.
 */
export default function OverlayProvider({ children }) {
  const [stack, setStack] = useState([])
  const [toasts, setToasts] = useState([])
  const stackRef = useRef([])
  stackRef.current = stack
  const skipPop = useRef(0)

  const removeTop = useCallback(() => {
    setStack((s) => s.slice(0, -1))
  }, [])

  // 뒤로가기 → 맨 위 항목 닫기
  useEffect(() => {
    const onPop = () => {
      if (skipPop.current > 0) { skipPop.current -= 1; return }
      if (stackRef.current.length) removeTop()
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [removeTop])

  const open = useCallback((kind, content, options = {}) => {
    seq += 1
    const id = `ov${seq}`
    window.history.pushState({ hvOverlay: id }, '')
    setStack((s) => [...s, { id, kind, content, options }])
    if (kind !== 'modal') sfx.modalOpen()
    return id
  }, [])

  const close = useCallback((id) => {
    const cur = stackRef.current
    const idx = cur.findIndex((o) => o.id === id)
    if (idx === -1) return
    if (idx === cur.length - 1) {
      window.history.back() // popstate 가 removeTop 을 부른다
    } else {
      // 중간 항목: 스택에서만 뺀다(history 항목은 남지만 맨 위가 아니라 드문 경우)
      setStack((s) => s.filter((o) => o.id !== id))
    }
  }, [])

  const closeTop = useCallback(() => {
    const top = stackRef.current[stackRef.current.length - 1]
    if (top) close(top.id)
  }, [close])

  const closeAll = useCallback(() => {
    const n = stackRef.current.length
    if (!n) return
    skipPop.current += 1
    setStack([])
    window.history.go(-n)
  }, [])

  const toast = useCallback((message, { duration = 2000 } = {}) => {
    seq += 1
    const id = `t${seq}`
    setToasts((t) => [...t.slice(-2), { id, message }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), duration)
  }, [])

  const api = useMemo(() => ({
    openModal: (c, o) => open('modal', c, o),
    openSheet: (c, o) => open('sheet', c, o),
    openFullSheet: (c, o) => open('full', c, o),
    toast, close, closeTop, closeAll,
  }), [open, toast, close, closeTop, closeAll])

  return (
    <OverlayContext.Provider value={api}>
      {children}
      <OverlayHost stack={stack} toasts={toasts} onClose={close} />
    </OverlayContext.Provider>
  )
}
