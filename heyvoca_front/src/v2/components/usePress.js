import { useRef, useState } from 'react'
import { feel, unlockAudio } from '../lib/feel'

/**
 * 누름 훅 — 누르는 동안 pressed=true, 누른 순간 '톡'+가벼운 진동, **손을 뗄 때** onPress 실행.
 * 손가락이 밖으로 나가거나 취소되면 실행하지 않는다. 키보드(Enter/Space)는 click 으로 실행.
 */
export default function usePress(onPress, { disabled = false, silent = false } = {}) {
  const [pressed, setPressed] = useState(false)
  const active = useRef(false)

  const release = () => {
    active.current = false
    setPressed(false)
  }

  return {
    pressed,
    handlers: disabled
      ? { onClick: (e) => e.preventDefault() }
      : {
          onPointerDown: (e) => {
            if (e.button !== undefined && e.button !== 0) return
            active.current = true
            setPressed(true)
            unlockAudio()
            if (!silent) feel.tap()
          },
          onPointerUp: (e) => {
            if (!active.current) return
            release()
            if (onPress) onPress(e)
          },
          onPointerLeave: release,
          onPointerCancel: release,
          // 마우스/터치는 pointerup 에서 이미 실행했다. detail===0 인 click 은 키보드.
          onClick: (e) => {
            if (e.detail === 0 && onPress) {
              if (!silent) feel.tap()
              onPress(e)
            }
          },
          onContextMenu: (e) => e.preventDefault(),
        },
  }
}
