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
  // close() 로 닫는 중인 항목 — history.back() 의 popstate 가 늦게 와도(그사이 새 시트를 열어도) 이 항목만 뺀다
  const closing = useRef([])
  const waiting = useRef([])

  // 열린 시트·모달 수 — 학습 화면 단축키가 시트 위에서 동작하지 않게 읽는다
  useEffect(() => { document.documentElement.dataset.hvOverlay = String(stack.length) }, [stack.length])

  const removeTop = useCallback(() => {
    setStack((s) => s.slice(0, -1))
  }, [])

  // 뒤로가기 → 맨 위 항목 닫기
  useEffect(() => {
    const onPop = () => {
      if (skipPop.current > 0) { skipPop.current -= 1; return }
      const id = closing.current.shift()
      if (id) {
        setStack((s) => s.filter((o) => o.id !== id))
        // 닫는 중에 열기를 부탁받은 항목 — 뒤로가기가 끝난 뒤에 history 에 쌓는다(순서가 꼬이지 않게)
        if (!closing.current.length) waiting.current.splice(0).forEach((f) => f())
        return
      }
      const top = stackRef.current[stackRef.current.length - 1]
      // 닫으면 안 되는 시트(콤보 지키기 등) — 뒤로가기를 되돌리고 그대로 둔다
      if (top && top.options?.dismissible === false) { window.history.pushState({ hvOverlay: top.id }, ''); return }
      if (top) removeTop()
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [removeTop])

  const open = useCallback((kind, content, options = {}) => {
    seq += 1
    const id = `ov${seq}`
    const push = () => {
      window.history.pushState({ hvOverlay: id }, '')
      setStack((s) => [...s, { id, kind, content, options }])
    }
    // 다른 항목을 닫는 중(history.back 대기)이면 끝난 뒤에 연다 — 시트 → 다른 시트로 바꿔 열 때
    if (closing.current.length) waiting.current.push(push)
    else push()
    if (kind !== 'modal') sfx.modalOpen()
    return id
  }, [])

  const close = useCallback((id) => {
    const cur = stackRef.current
    const idx = cur.findIndex((o) => o.id === id)
    if (idx === -1) return
    if (closing.current.includes(id)) return
    if (idx === cur.length - 1) {
      closing.current.push(id)
      window.history.back() // popstate 가 이 항목을 뺀다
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

  // 마지막으로 누른 곳 — 토스트를 그 위에 띄운다
  const lastTap = useRef({ y: 0, at: 0 })
  useEffect(() => {
    const onDown = (e) => { lastTap.current = { y: e.clientY, at: Date.now() } }
    window.addEventListener('pointerdown', onDown, true)
    return () => window.removeEventListener('pointerdown', onDown, true)
  }, [])

  const toast = useCallback((message, { duration = 2000, anchor = 'tap' } = {}) => {
    seq += 1
    const id = `t${seq}`
    const vh = window.innerHeight || 700
    const recent = anchor === 'tap' && Date.now() - lastTap.current.at < 4000
    // 누른 곳보다 28px 위(토스트 아래 끝 기준). 화면 위아래 끝에 붙지 않게 18%~82% 사이로.
    const top = recent ? Math.min(vh * 0.82, Math.max(vh * 0.18 + 48, lastTap.current.y - 28)) : vh * 0.72
    setToasts((t) => [...t.slice(-2), { id, message, top }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), duration)
  }, [])

  // 기존 앱 코드(utils/osFunction showToast)가 v2 위에서 불려도 같은 토스트로 보이게
  useEffect(() => {
    window.__hvToast = (m, o) => toast(m, o)
    return () => { if (window.__hvToast) delete window.__hvToast }
  }, [toast])

  const api = useMemo(() => ({
    openModal: (c, o) => open('modal', c, o),
    openSheet: (c, o) => open('sheet', c, o),
    openFullSheet: (c, o) => open('full', c, o),
    toast, close, closeTop, closeAll,
    depth: () => stackRef.current.length,
  }), [open, toast, close, closeTop, closeAll])

  return (
    <OverlayContext.Provider value={api}>
      {children}
      <OverlayHost stack={stack} toasts={toasts} onClose={close} />
    </OverlayContext.Provider>
  )
}
