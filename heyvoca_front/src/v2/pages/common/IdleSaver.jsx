import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { bgm } from '../../lib/feel'
import { u, UNIT_STYLE } from '../home/scale'
import heyHello from '../../assets/hv/dict/hey_hello@2x.webp'
import { getIdleSetting } from '../../lib/idleSetting'

/**
 * 절전 화면 — 일정 시간 아무 입력이 없으면 화면을 어둡게 덮고 배경음을 멈춘다(게임의 화면 보호 모드).
 * 아무 곳이나 누르거나 키를 누르면 바로 원래 화면으로 돌아오고 배경음도 다시 켠다.
 * 앱이 뒤로 가 있는 동안(document.hidden)은 시간을 세지 않는다.
 */
const EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll']

export default function IdleSaver() {
  const [idle, setIdle] = useState(false)
  const timer = useRef(null)
  const wasPlaying = useRef(false)

  useEffect(() => {
    const arm = () => {
      clearTimeout(timer.current)
      if (document.hidden) return
      const cfg = getIdleSetting() // 설정 > 일반 > 절전 화면(끄기·시간)
      if (!cfg.on) return
      const IDLE_MS = cfg.min * 60 * 1000
      timer.current = setTimeout(() => {
        wasPlaying.current = !!bgm.isPlaying?.()
        if (wasPlaying.current) bgm.stop()
        setIdle(true)
      }, IDLE_MS)
    }
    const onAct = () => { if (!idleRef.current) arm() }
    const onVis = () => arm()
    EVENTS.forEach((e) => window.addEventListener(e, onAct, { passive: true, capture: true }))
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('hv-idle-setting', onVis)
    arm()
    return () => {
      clearTimeout(timer.current)
      EVENTS.forEach((e) => window.removeEventListener(e, onAct, { capture: true }))
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('hv-idle-setting', onVis)
    }
  }, [])

  const idleRef = useRef(false)
  idleRef.current = idle

  const wake = (e) => {
    if (e?.cancelable) e.preventDefault()
    e?.stopPropagation?.()
    if (!idleRef.current) return
    idleRef.current = false
    // 깨운 손짓 뒤에 따라오는 click·touchend 가 아래 버튼을 누르지 않도록 잠깐 더 막는다
    const opt = { capture: true, passive: false }
    const eat = (ev) => { if (ev.cancelable) ev.preventDefault(); ev.stopPropagation() }
    const kinds = ['click', 'pointerup', 'touchend', 'mouseup', 'touchmove']
    kinds.forEach((t) => window.addEventListener(t, eat, opt))
    setTimeout(() => kinds.forEach((t) => window.removeEventListener(t, eat, opt)), 350)
    setIdle(false)
    if (wasPlaying.current) bgm.start()
    // 깨운 손짓이 아래 화면을 누르지 않도록 다음 틱에 다시 시간을 센다
    setTimeout(() => window.dispatchEvent(new Event('pointermove')), 0)
  }

  useEffect(() => {
    if (!idle) return
    // 설정·풀시트처럼 다른 레이어가 위에 떠 있어도 깨어나도록 창 전체에서 먼저(capture) 받는다.
    // 절전 중에는 아래 화면으로 손짓(스크롤·클릭)이 새지 않게 막는다.
    const onKey = (e) => wake(e)
    const onDown = (e) => wake(e)
    const block = (e) => { if (e.cancelable) e.preventDefault(); e.stopPropagation() }
    const opt = { capture: true, passive: false }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('pointerdown', onDown, opt)
    window.addEventListener('touchstart', onDown, opt)
    window.addEventListener('mousedown', onDown, opt)
    ;['touchmove', 'wheel', 'click', 'pointerup', 'touchend', 'mouseup'].forEach((t) => window.addEventListener(t, block, opt))
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('pointerdown', onDown, opt)
      window.removeEventListener('touchstart', onDown, opt)
      window.removeEventListener('mousedown', onDown, opt)
      ;['touchmove', 'wheel', 'click', 'pointerup', 'touchend', 'mouseup'].forEach((t) => window.removeEventListener(t, block, opt))
    }
  }, [idle]) // eslint-disable-line react-hooks/exhaustive-deps

  return createPortal(
    <AnimatePresence>
      {idle && (
        <motion.div key="idle" role="button" aria-label="화면을 눌러 계속하기" onPointerDown={wake}
          className="fixed inset-0 flex flex-col items-center justify-center font-hv select-none"
          style={{ ...UNIT_STYLE, zIndex: 2147483000, pointerEvents: 'auto', touchAction: 'none', background: 'rgba(22, 24, 38, .9)' }}
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.2 } }} transition={{ duration: 0.8 }}>
          <motion.img src={heyHello} alt="" draggable={false} className="pointer-events-none object-contain"
            style={{ height: u(150), width: 'auto', opacity: 0.55, filter: 'saturate(.6)' }}
            animate={{ y: [0, -10, 0] }} transition={{ repeat: Infinity, duration: 4, ease: 'easeInOut' }} />
          <Clock />
          <motion.p className="hv-body" style={{ marginTop: u(10), fontSize: u(14.5), color: 'rgba(240,226,214,.6)' }}
            animate={{ opacity: [0.35, 0.8, 0.35] }} transition={{ repeat: Infinity, duration: 2.6 }}>
            화면을 눌러 계속해요
          </motion.p>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

function Clock() {
  const fmt = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }
  const [t, setT] = useState(fmt)
  useEffect(() => { const id = setInterval(() => setT(fmt()), 10000); return () => clearInterval(id) }, [])
  return <p className="tabular-nums" style={{ marginTop: u(18), fontSize: u(44), lineHeight: 1, color: 'rgba(250,236,222,.78)' }}>{t}</p>
}
