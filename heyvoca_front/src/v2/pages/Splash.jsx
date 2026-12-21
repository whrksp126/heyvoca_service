import { motion, useReducedMotion } from 'framer-motion'
import Backdrop from './home/Backdrop'
import { u, UNIT_STYLE } from './home/scale'
import logo from '../assets/hv/home/logo@2x.webp'
import bunnyWater from '../assets/hv/streak/bunny_water@2x.webp'
import c1 from '../assets/hv/streak/crop1@2x.webp'
import c2 from '../assets/hv/streak/crop2@2x.webp'
import c3 from '../assets/hv/streak/crop3@2x.webp'
import c4 from '../assets/hv/streak/crop4@2x.webp'
import c5 from '../assets/hv/streak/crop5@2x.webp'
import '../styles/tokens.css'

// 불러오는 만큼 새싹이 자란다(씨앗 → 무성한 잎) — 같은 배율로 잘린 그림이라 K 만 곱한다
const STAGES = [[c1, 215, 92], [c2, 208, 119], [c3, 206, 146], [c4, 208, 177], [c5, 217, 225]]
const K = 0.36
const INK = '#5B3A30'

/**
 * 첫 진입 스플래시(새 디자인) — 크림 무늬 배경 · 헤이보카 로고 · 물 주는 토끼와 자라는 새싹 · 통통한 진행 바.
 * progress 0~1, message: 지금 하는 일. 로그인·데이터 준비 흐름은 부르는 쪽(pages/Index.jsx)이 맡는다.
 */
export default function Splash({ progress = 0, message = '' }) {
  const still = useReducedMotion()
  const p = Math.max(0.04, Math.min(1, progress))
  const st = STAGES[Math.min(STAGES.length - 1, Math.floor(p * STAGES.length - 0.001))]
  return (
    <div className="fixed inset-0 z-[9999] flex flex-col items-center overflow-hidden font-hv" style={{ ...UNIT_STYLE, background: '#FDF8EF', color: INK }}>
      <Backdrop />
      <div style={{ flex: 1.1 }} />

      {/* 로고 */}
      <motion.img src={logo} alt="HeyVoca" draggable={false} className="pointer-events-none relative select-none" style={{ width: u(236) }}
        initial={{ scale: 0.85, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', damping: 12, stiffness: 220 }} />

      {/* 물 주는 토끼 + 자라는 새싹 */}
      <div className="relative" style={{ width: u(220), height: u(120), marginTop: u(34) }}>
        <span aria-hidden className="absolute rounded-full" style={{ left: u(18), right: u(18), bottom: u(2), height: u(14), background: 'rgba(160,120,80,.14)' }} />
        <motion.img key={st[0]} src={st[0]} alt="" draggable={false} className="pointer-events-none absolute select-none"
          style={{ left: u(70 - (st[1] * K) / 2), bottom: u(6), width: u(st[1] * K), transformOrigin: '50% 100%' }}
          initial={still ? false : { scale: 0.6 }} animate={{ scale: 1 }} transition={{ type: 'spring', damping: 9, stiffness: 280 }} />
        <motion.img src={bunnyWater} alt="" draggable={false} className="pointer-events-none absolute select-none"
          style={{ left: u(112), bottom: u(4), width: u(96), transformOrigin: '20% 85%' }}
          animate={still ? undefined : { rotate: [0, -7, 0] }} transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }} />
      </div>

      {/* 진행 바 — 통통한 알약 + 빗금이 흐른다 */}
      <div className="relative" style={{ marginTop: u(26), width: u(230), height: u(22), padding: u(3.5), borderRadius: u(12), background: '#FFFDF8', border: `${u(2.2)} solid #E3CDAF`, boxShadow: `0 ${u(3)} 0 #EADBC4` }}>
        <div className="relative h-full overflow-hidden" style={{ borderRadius: u(8), background: '#F3E7D6' }}>
          <div className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: `${p * 100}%`, borderRadius: u(8), background: '#FD9F76', boxShadow: `inset 0 ${u(-3)} 0 #E98660`, transition: 'width .45s ease-out' }}>
            <motion.div aria-hidden className="absolute inset-y-0" style={{ left: u(-40), right: 0, background: 'repeating-linear-gradient(-45deg, rgba(255,255,255,.28) 0 7px, rgba(255,255,255,0) 7px 14px)' }}
              animate={still ? undefined : { x: [0, 19.8] }} transition={{ duration: 0.6, repeat: Infinity, ease: 'linear' }} />
            <span aria-hidden className="absolute rounded-full" style={{ left: u(5), right: u(5), top: u(2.5), height: u(3), background: 'rgba(255,255,255,.55)' }} />
          </div>
        </div>
      </div>
      <p key={message} className="hv-body relative" style={{ marginTop: u(12), height: u(18), fontSize: u(13.5), color: '#9C8574' }}>{message}</p>

      <div style={{ flex: 1.4 }} />
    </div>
  )
}
