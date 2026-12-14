import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { HvArt } from '../../components'

/**
 * 장식 캐릭터 — 화면 가장자리에서 빼꼼. 평소엔 정지, 몇 초 지나면 한 번씩 미세하게 흔들린다(S05 원칙).
 * 탭하면 onTap(= '앗, 들켰다!' 모달). 보상은 연출뿐이다.
 */
export default function PeekHey({ onTap }) {
  const [shake, setShake] = useState(0)
  useEffect(() => {
    const first = setTimeout(() => setShake((n) => n + 1), 4000)
    const loop = setInterval(() => setShake((n) => n + 1), 9000)
    return () => { clearTimeout(first); clearInterval(loop) }
  }, [])
  return (
    <motion.button
      type="button"
      aria-label="숨어 있는 헤이"
      onClick={onTap}
      key={shake}
      animate={shake ? { rotate: [0, -7, 6, -4, 0] } : undefined}
      transition={{ duration: 0.6 }}
      className="absolute -left-1 top-[56%] origin-bottom-left touch-manipulation select-none"
    >
      <HvArt group="hey_b" name="peek" className="h-[60px] w-[60px] !bg-transparent" />
    </motion.button>
  )
}
