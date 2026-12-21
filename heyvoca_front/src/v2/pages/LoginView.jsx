import { useEffect } from 'react'
import '../styles/themes.css'
import { motion, useReducedMotion } from 'framer-motion'
import { pushStatusBarOverride } from '../../utils/statusBarManager'
import Backdrop from './home/Backdrop'
import { Slab } from './home/HomeParts'
import { u, UNIT_STYLE } from './home/scale'
import wordmark from '../assets/hv/entry/wordmark@2x.webp'
import hero from '../assets/hv/entry/login_hero@2x.webp'
import googleLogo from '../../assets/images/google_logo.png'
import { openExternalUrl } from '../../utils/osFunction'
import '../styles/tokens.css'

const INK = 'var(--c-5B3A30,#5B3A30)'
const SUB = 'var(--c-9C8574,#9C8574)'

const AppleMark = () => (
  <svg viewBox="0 0 24 24" aria-hidden style={{ width: u(22), height: u(22) }}>
    <path fill="var(--c-FFFFFF,#FFFFFF)" d="M16.4 12.6c0-2.4 2-3.6 2.1-3.7-1.1-1.7-2.9-1.9-3.5-1.9-1.5-.2-2.9.9-3.7.9-.8 0-1.9-.9-3.2-.8-1.6 0-3.1 1-4 2.4-1.7 3-.4 7.4 1.2 9.8.8 1.2 1.8 2.5 3 2.4 1.2 0 1.7-.8 3.1-.8 1.5 0 1.9.8 3.2.8 1.3 0 2.2-1.2 3-2.4.9-1.4 1.3-2.7 1.3-2.8-.1 0-2.5-1-2.5-3.9zM14 5.5c.7-.8 1.1-1.9 1-3-1 0-2.1.7-2.8 1.5-.6.7-1.2 1.8-1 2.9 1.1.1 2.1-.6 2.8-1.4z" />
  </svg>
)

/**
 * 로그인 · 가입 화면(새 디자인) — 구글·애플 버튼 하나로 가입과 로그인을 모두 한다(새 계정이면 서버가 만든다).
 * 로그인 처리 로직은 pages/Login.jsx 그대로, 이 파일은 그림만 그린다.
 */
export default function LoginView({ onGoogle, onApple, showApple, children }) {
  const still = useReducedMotion()
  useEffect(() => pushStatusBarOverride(document.documentElement.dataset.hvTheme === 'night' ? 'light-content' : 'dark-content'), [])
  useEffect(() => { document.getElementById('hv-boot')?.remove() }, [])
  const T = 'https://heyvoca.ghmate.com/terms-of-service'
  const P = 'https://heyvoca.ghmate.com/privacy-policy'
  return (
    <div className="fixed inset-0 z-[50] mx-auto flex flex-col items-center overflow-hidden font-hv" style={{ ...UNIT_STYLE, background: 'var(--hv-page)', color: INK, maxWidth: 'var(--app-max-w)' }}>
      <Backdrop />
      <div style={{ flex: 1 }} />

      <motion.img src={wordmark} alt="HeyVoca" draggable={false} className="pointer-events-none relative select-none" style={{ width: u(250) }}
        initial={still ? false : { opacity: 0, y: -12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease: 'easeOut' }} />
      <motion.img src={hero} alt="" draggable={false} className="pointer-events-none relative select-none" style={{ height: u(250), marginTop: u(22) }}
        initial={still ? false : { opacity: 0, scale: 0.85, y: 20 }} animate={{ opacity: 1, scale: 1, y: [20, -6, 0] }} transition={{ delay: 0.12, duration: 0.6, ease: 'easeOut' }} />
      <motion.p className="relative hv-body text-center" style={{ marginTop: u(16), fontSize: u(16), fontWeight: 600, color: SUB }}
        initial={still ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3 }}>
        매일 조금씩, 단어가 자라는 시간
      </motion.p>

      <div style={{ flex: 1 }} />

      <motion.div className="relative flex flex-col items-center" style={{ width: u(320), gap: u(12), marginBottom: `calc(env(safe-area-inset-bottom) + ${u(28)})` }}
        initial={still ? false : { opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3, type: 'spring', damping: 20, stiffness: 220 }}>
        <Slab label="Google로 계속하기" face="var(--c-FFFDF8,#FFFDF8)" edge="var(--c-D6C2A4,#D6C2A4)" base="var(--c-E6D5BA,#E6D5BA)" depth={5} radius={18} onPress={onGoogle} style={{ width: '100%', height: u(60) }}>
          <span className="flex h-full items-center justify-center" style={{ gap: u(10) }}>
            <img src={googleLogo} alt="" style={{ height: u(22) }} />
            <span style={{ fontSize: u(20), color: INK }}>Google로 계속하기</span>
          </span>
        </Slab>
        {showApple && (
          <Slab label="Apple로 계속하기" face="var(--c-3A2C26,#3A2C26)" edge="var(--c-22180F,#22180F)" base="var(--c-2A1F19,#2A1F19)" depth={5} radius={18} onPress={onApple} style={{ width: '100%', height: u(60) }}>
            <span className="flex h-full items-center justify-center" style={{ gap: u(10) }}>
              <AppleMark />
              <span style={{ fontSize: u(20), color: 'var(--c-FFF8EE,#FFF8EE)' }}>Apple로 계속하기</span>
            </span>
          </Slab>
        )}
        <p className="hv-body text-center break-keep" style={{ marginTop: u(4), fontSize: u(12), lineHeight: 1.55, color: SUB }}>
          처음이면 바로 가입돼요. 계속하면{' '}
          <button type="button" className="underline" onClick={() => openExternalUrl(T)}>이용약관</button>과{' '}
          <button type="button" className="underline" onClick={() => openExternalUrl(P)}>개인정보처리방침</button>에 동의하게 돼요.
        </p>
        {children}
      </motion.div>
    </div>
  )
}

/** 로그인 처리 중 — 같은 배경에 로고만(진행 바 없음) */
export function LoginBusy() {
  useEffect(() => pushStatusBarOverride(document.documentElement.dataset.hvTheme === 'night' ? 'light-content' : 'dark-content'), [])
  useEffect(() => { document.getElementById('hv-boot')?.remove() }, [])
  return (
    <div className="fixed inset-0 z-[100] mx-auto flex flex-col items-center justify-center font-hv" style={{ ...UNIT_STYLE, background: 'var(--hv-page)', maxWidth: 'var(--app-max-w)' }}>
      <Backdrop />
      <img src={wordmark} alt="HeyVoca" draggable={false} className="pointer-events-none relative select-none" style={{ width: u(220) }} />
      <div aria-hidden className="pointer-events-none relative hv-walk" style={{ height: u(170), marginTop: u(20) }} />
      <motion.p className="relative hv-body" style={{ marginTop: u(18), fontSize: u(14), fontWeight: 600, color: SUB }}
        animate={{ opacity: [0.4, 1, 0.4] }} transition={{ duration: 1.4, repeat: Infinity }}>
        로그인하는 중
      </motion.p>
    </div>
  )
}
