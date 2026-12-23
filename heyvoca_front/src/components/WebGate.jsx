import { useEffect, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { AppleLogo, GooglePlayLogo } from '@phosphor-icons/react'
import '../v2/styles/tokens.css'
import '../v2/styles/themes.css'
import Backdrop from '../v2/pages/home/Backdrop'
import { Slab } from '../v2/pages/home/HomeParts'
import { u, UNIT_STYLE, padBot } from '../v2/pages/home/scale'
import wordmark from '../v2/assets/hv/entry/wordmark@2x.webp'
import hero from '../v2/assets/hv/entry/login_hero@2x.webp'
import { backendUrl, fetchDataAsync } from '../utils/common'
import { getDevicePlatform, openExternalUrl } from '../utils/osFunction'
import { pushStatusBarOverride } from '../utils/statusBarManager'

const INK = 'var(--c-5B3A30,#5B3A30)'
const SUB = 'var(--c-9C8574,#9C8574)'

const STORES = [
  { key: 'ios', label: 'App Store', Icon: AppleLogo },
  { key: 'android', label: 'Google Play', Icon: GooglePlayLogo },
]

/** 서버가 web_gate 를 켜면 { storeUrl } — 꺼져 있거나 조회에 실패하면 null(지금과 똑같이 동작). */
function useWebGate() {
  const [gate, setGate] = useState(null)
  useEffect(() => {
    let alive = true
    const check = async () => {
      try {
        const res = await fetchDataAsync(`${backendUrl}/version/get_version`, 'GET', {})
        if (!alive || res?.code !== 200) return
        setGate(res.data?.web_gate === true ? { storeUrl: res.data.store_url || {} } : null)
      } catch { /* 조회 실패 — 화면을 그대로 둔다 */ }
    }
    check()
    // 오래 열어 둔 탭·웹뷰는 돌아올 때 다시 확인한다
    const onVisible = () => { if (document.visibilityState === 'visible') check() }
    document.addEventListener('visibilitychange', onVisible)
    return () => { alive = false; document.removeEventListener('visibilitychange', onVisible) }
  }, [])
  return gate
}

/** 앱 설치/업데이트 안내 — 닫거나 다른 화면으로 넘어갈 수 없다. */
function GateScreen({ storeUrl }) {
  const still = useReducedMotion()
  const platform = getDevicePlatform()
  const inApp = platform !== 'web'
  // 앱 안에서는 그 기기의 스토어만, 브라우저(또는 기종을 모르는 앱)에서는 둘 다
  const own = STORES.filter((s) => s.key === platform)
  const stores = own.length ? own : STORES

  useEffect(() => pushStatusBarOverride(document.documentElement.dataset.hvTheme === 'night' ? 'light-content' : 'dark-content'), [])
  useEffect(() => { document.getElementById('hv-boot')?.remove() }, [])
  // 앱의 뒤로가기 — 돌아갈 화면이 없으니 앱을 닫는다
  useEffect(() => {
    const prev = window.onBackPressed
    const close = () => window.ReactNativeWebView?.postMessage(JSON.stringify({ type: 'closeApp' }))
    window.onBackPressed = close
    return () => { if (window.onBackPressed === close) window.onBackPressed = prev }
  }, [])

  return (
    <div className="hv-root fixed inset-0 z-[50] mx-auto flex flex-col items-center overflow-hidden font-hv" style={{ ...UNIT_STYLE, background: 'var(--hv-page)', color: INK, maxWidth: 'var(--app-max-w)' }}>
      <Backdrop />
      <div style={{ flex: 1 }} />

      <img src={wordmark} alt="HeyVoca" draggable={false} className="pointer-events-none relative select-none" style={{ width: u(220) }} />
      <motion.img src={hero} alt="" draggable={false} className="pointer-events-none relative select-none" style={{ height: u(230), marginTop: u(18) }}
        initial={still ? false : { opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.4, ease: 'easeOut' }} />

      <div className="relative text-center break-keep" style={{ width: u(330), marginTop: u(20) }}>
        <h1 style={{ fontSize: u(23), lineHeight: 1.4 }}>헤이보카가 새로 단장했어요</h1>
        <p className="hv-body" style={{ marginTop: u(10), fontSize: u(14.5), lineHeight: 1.6, color: SUB }}>
          {inApp
            ? '더 나은 단어 학습을 위해 새로워졌어요. 앱을 업데이트하고 이어서 학습해 주세요.'
            : '더 나은 단어 학습은 이제 헤이보카 앱에서 만날 수 있어요. 앱을 설치하고 학습을 이어 가세요.'}
        </p>
      </div>

      <div style={{ flex: 1 }} />

      <div className="relative flex flex-col" style={{ width: u(320), gap: u(12), marginBottom: padBot(28) }}>
        {stores.map(({ key, label, Icon }) => {
          const text = inApp ? `${label}에서 업데이트` : `${label}에서 받기`
          return (
            <Slab key={key} label={text} face="var(--c-FD9F76,#FD9F76)" edge="var(--c-D17552,#D17552)" base="var(--c-E98660,#E98660)" depth={5} radius={18}
              onPress={() => { if (storeUrl[key]) openExternalUrl(storeUrl[key]) }} style={{ width: '100%', height: u(60) }}>
              <span className="flex h-full items-center justify-center" style={{ gap: u(10), color: '#fff' }}>
                <Icon size="1em" weight="fill" style={{ fontSize: u(22) }} />
                <span style={{ fontSize: u(19) }}>{text}</span>
              </span>
            </Slab>
          )
        })}
      </div>
    </div>
  )
}

export default function WebGate({ children }) {
  const gate = useWebGate()
  return gate ? <GateScreen storeUrl={gate.storeUrl} /> : children
}
