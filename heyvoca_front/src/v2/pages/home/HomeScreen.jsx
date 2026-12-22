import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { useOverlay } from '../../overlay'
import SettingsPage from '../settings/SettingsPage'
import ShopPage from '../shop/ShopPage'
import ProfilePage from '../profile/ProfilePage'
import DictPage from '../dict/DictPage'
import StatsPage from '../stats/StatsPage'
import { useMe, useSettings } from '../../api'
import StreakSheet from '../streak/StreakSheet'
import { playShieldFx, preloadShieldFx } from '../common/ShieldFx'
import { feel } from '../../lib/feel'
import Backdrop from './Backdrop'
import { useNotifPrompt } from './NotifPrompt'
import { Header, DailyCard, StreakCard, StatsCard, GiftBadge, BigButton, Slab } from './HomeParts'
import { u, UNIT_STYLE, padTop, padBot } from './scale'
import { MOCK_HOME } from './mock'
import logo from '../../assets/hv/home/logo@2x.webp'
import checklist from '../../assets/hv/home/checklist@2x.webp'
import book from '../../assets/hv/home/book@2x.webp'
import icSentence from '../../assets/hv/learn/ic_sentence_study@2x.webp'
import { pushWidget } from '../../lib/widget'

/** 실전 예문 학습 — 로고 오른쪽 아래 동그란 버튼(배운 단어의 예문으로 문장 완성) */
function SentenceButton({ onPress, off }) {
  return (
    <motion.div className="absolute flex flex-col items-center" style={{ left: `calc(100% + ${u(6)})`, top: u(78) }}
      initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 0.45, type: 'spring', damping: 12, stiffness: 300 }}>
      <Slab label="실전 예문 학습" face="var(--c-FFFDF8,#FFFDF8)" edge="var(--c-9ED2BB,#9ED2BB)" base="var(--c-BFE3D2,#BFE3D2)" depth={4} radius={33} onPress={onPress} style={{ width: u(66), height: u(66), opacity: off ? 0.6 : 1 }}>
        <span className="flex h-full items-center justify-center"><img src={icSentence} alt="" draggable={false} style={{ width: u(44) }} /></span>
      </Slab>
      <span className="hv-body whitespace-nowrap" style={{ marginTop: u(4), padding: `${u(1)} ${u(8)}`, borderRadius: u(9), background: 'var(--c-E3F4EC,#E3F4EC)', border: `${u(1.4)} solid var(--c-9ED2BB,#9ED2BB)`, fontSize: u(11.5), color: 'var(--c-2F7F6A,#2F7F6A)', fontWeight: 700 }}>실전 예문</span>
    </motion.div>
  )
}

const pop = (i) => ({
  initial: { scale: 0.88, opacity: 0 },
  animate: { scale: 1, opacity: 1 },
  transition: { duration: 0.22, delay: 0.05 + i * 0.07, ease: 'easeOut' },
})

/**
 * 홈 (2026-12-15 시안 기준 새로 작성).
 * 크기는 전부 u(기준 390×780) 배수 → 화면이 커져도 카드·로고·버튼 비율이 그대로다.
 * 헤더만 화면 폭을 따라 넓게(최대 530u) 펼쳐진다. 남는 세로 공간은 로고 영역이 가져간다.
 */
export default function HomeScreen({ home, openSettingsOnMount = false, openOnMount = null }) {
  useNotifPrompt(!!(openOnMount || openSettingsOnMount))
  const ov = useOverlay()
  const navigate = useNavigate()
  const h = home || MOCK_HOME
  // 홈 화면 위젯(앱) — 연속 기록이 바뀔 때마다 보낸다
  useEffect(() => { if (home) pushWidget(home) }, [home?.streak?.days, home?.streak?.studied_today]) // eslint-disable-line react-hooks/exhaustive-deps
  // 보호권이 빈 날을 대신 채웠으면(서버가 자동 사용) — 홈에 처음 들어올 때 방패가 불꽃을 지키는 장면을 한 번 보여 준다
  useEffect(() => {
    const days = home?.streak?.farm?.days
    if (!Array.isArray(days)) return
    const KEY = 'hv2:shieldSeen'
    let seen = []
    try { seen = JSON.parse(localStorage.getItem(KEY) || '[]') } catch { /* noop */ }
    const recent = Date.now() - 3 * 86400000
    const fresh = days.filter((d) => d.state === 'protected' && !seen.includes(d.date) && new Date(`${d.date}T23:59:59`).getTime() >= recent)
    if (!fresh.length) return
    try { localStorage.setItem(KEY, JSON.stringify([...seen, ...fresh.map((d) => d.date)].slice(-30))) } catch { /* noop */ }
    preloadShieldFx()
    const t = setTimeout(() => { feel.shield(); playShieldFx('streak', '보호권이 불꽃을 지켰어요!') }, 700)
    return () => clearTimeout(t)
  }, [home?.streak?.farm?.days]) // eslint-disable-line react-hooks/exhaustive-deps
  // 한 번도 배운 단어가 없으면 단어 학습(복습)은 잠근다 — 신규 단어 학습부터
  const reviewReady = h.review_ready !== false
  // 설정 '실전 예문 학습'을 끄면 홈의 동그란 버튼을 숨긴다
  const settingsData = useSettings().data
  const sentenceOn = settingsData?.study?.sentence === true

  const study = (mode) => () => navigate(`/v2/study?mode=${mode}`, { state: { fromHome: true } })
  const openSettings = () => ov.openFullSheet(({ close }) => <SettingsPage close={close} />, { title: '설정', bare: true })
  const me = useMe().data
  const openDict = (w = '') => ov.openFullSheet(({ close }) => <DictPage close={close} initialWord={w} />, { title: '단어 사전', bare: true })
  const openProfile = () => ov.openFullSheet(({ close }) => <ProfilePage close={close} />, { title: '프로필', bare: true })
  const openShop = () => ov.openFullSheet(({ close }) => <ShopPage close={close} />, { title: '상점', bare: true })
  const openStats = () => ov.openFullSheet(({ close }) => <StatsPage close={close} />, { title: '보카 통계', bare: true })
  const openStreak = () => ov.openFullSheet(({ close }) => <StreakSheet streak={h.streak} close={close} />, { title: '연속 학습', bare: true })

  useEffect(() => {
    // ?open=… 은 '한 번만 열기' — 열기 전에 주소에서 지운다(시트가 쌓는 기록도 깨끗한 주소로 쌓이게).
    // 남겨 두면 나중에 뒤로가기로 홈에 돌아올 때마다 그 시트가 다시 열렸다(학습 그만두기 → 상점이 열려 있음).
    const w = new URLSearchParams(window.location.search).get('w') || ''
    if (openOnMount || openSettingsOnMount) {
      try { window.history.replaceState(window.history.state, '', window.location.pathname) } catch { /* noop */ }
    }
    if (openSettingsOnMount) openSettings()
    if (openOnMount === 'streak') openStreak()
    if (openOnMount === 'profile') openProfile()
    if (openOnMount === 'shop') openShop()
    if (openOnMount === 'stats') openStats()
    if (openOnMount === 'dict') openDict(w)
    else if (!openOnMount && !openSettingsOnMount) {
      try { if (localStorage.getItem('hv2:resumeOcr')) openDict() } catch { /* noop */ }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="relative w-full overflow-hidden font-hv" style={{ height: 'var(--hv-vh, 100dvh)', ...UNIT_STYLE, background: 'var(--hv-page)', color: 'var(--c-5B3A30,#5B3A30)' }}>
      <Backdrop />
      <div
        className="relative mx-auto flex h-full flex-col items-center"
        style={{
          paddingTop: `${padTop(40)}`,
          paddingBottom: `${padBot(34)}`,
        }}
      >
        {/* 헤더: 폭만 화면을 따라 넓어진다 */}
        <div className="w-full" style={{ maxWidth: u(560), padding: `0 ${u(20)}` }}>
          <Header lang={settingsData?.learning_lang || 'en'} avatar={me?.user?.avatar || 'happy'} frame={me?.user?.frame} costume={me?.user?.costume} onProfile={openProfile} onDict={() => openDict()} onShop={openShop} onSettings={openSettings} />
        </div>

        {/* 카드 3장 — 고정 비율 */}
        <div className="flex" style={{ marginTop: u(44), gap: u(11) }}>
          <motion.div {...pop(0)}><DailyCard today={h.today} onPress={reviewReady ? study('review') : study('plant')} /></motion.div>
          <div className="flex flex-col" style={{ gap: u(9) }}>
            <motion.div {...pop(1)}><StreakCard days={h.streak?.days ?? 0} lit={!!h.streak?.studied_today} onPress={openStreak} /></motion.div>
            <motion.div {...pop(2)}><StatsCard weak={h.stats?.weak_count ?? 0} onPress={openStats} /></motion.div>
          </div>
        </div>

        {/* 로고 영역 — 남는 세로 공간 */}
        {/* 화면이 짧으면 로고만 줄어든다 — 홈은 스크롤 없이 한 화면 */}
        <div className="relative flex min-h-0 w-full flex-1 items-center justify-center" style={{ width: u(356) }}>
          {h.gift?.ends_at && (
            <div className="absolute" style={{ top: u(10), right: u(8) }}>
              <GiftBadge endsAt={h.gift.ends_at} onPress={openStreak} />
            </div>
          )}
          <div className="relative flex h-full max-h-full items-center justify-center" style={{ width: u(222), maxHeight: u(300), paddingTop: u(14), paddingBottom: u(10) }}>
            <motion.img
              src={logo}
              alt="HeyVoca"
              draggable={false}
              className="pointer-events-none block max-h-full select-none object-contain"
              style={{ width: u(222) }}
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.3, delay: 0.25, ease: 'easeOut' }}
            />
            {sentenceOn && <SentenceButton off={!reviewReady}
              onPress={reviewReady ? study('sentence') : () => ov.toast('신규 단어 학습으로 단어를 먼저 배워 주세요!')} />}
          </div>
        </div>

        {/* 하단 버튼 — 위가 메인 */}
        <div className="flex flex-col items-center" style={{ gap: u(14) }}>
          <BigButton label="단어 학습" icon={checklist} iconW={40} tone="orange" fontSize={27} off={!reviewReady}
            onPress={reviewReady ? study('review') : () => ov.toast('신규 단어 학습으로 단어를 먼저 배워 주세요!')} />
          <BigButton label="신규 단어 학습" icon={book} iconW={46} tone="mint" fontSize={23} onPress={study('plant')} />
        </div>
      </div>
    </div>
  )
}
