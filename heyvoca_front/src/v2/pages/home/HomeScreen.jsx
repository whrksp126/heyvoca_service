import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { useOverlay } from '../../overlay'
import SettingsPage from '../settings/SettingsPage'
import ShopPage from '../shop/ShopPage'
import ProfilePage from '../profile/ProfilePage'
import DictPage from '../dict/DictPage'
import StatsPage from '../stats/StatsPage'
import { useMe } from '../../api'
import StreakSheet from '../streak/StreakSheet'
import Backdrop from './Backdrop'
import { Header, DailyCard, StreakCard, StatsCard, GiftBadge, BigButton } from './HomeParts'
import { u, UNIT_STYLE } from './scale'
import { MOCK_HOME } from './mock'
import logo from '../../assets/hv/home/logo@2x.webp'
import checklist from '../../assets/hv/home/checklist@2x.webp'
import book from '../../assets/hv/home/book@2x.webp'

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
  const ov = useOverlay()
  const navigate = useNavigate()
  const h = home || MOCK_HOME
  const daily = h.daily || { done: 0, target: 10 }

  const study = (mode) => () => navigate(`/v2/study?mode=${mode}`, { state: { fromHome: true } })
  const openSettings = () => ov.openFullSheet(({ close }) => <SettingsPage close={close} />, { title: '설정', bare: true })
  const soon = (msg) => () => ov.toast(msg)
  const me = useMe().data
  const openDict = (w = '') => ov.openFullSheet(({ close }) => <DictPage close={close} initialWord={w} />, { title: '단어 사전', bare: true })
  const openProfile = () => ov.openFullSheet(({ close }) => <ProfilePage close={close} />, { title: '프로필', bare: true })
  const openShop = () => ov.openFullSheet(({ close }) => <ShopPage close={close} />, { title: '상점', bare: true })
  const openStats = () => ov.openFullSheet(({ close }) => <StatsPage close={close} />, { title: '보카 통계', bare: true })
  const openStreak = () => ov.openFullSheet(({ close }) => <StreakSheet streak={h.streak} close={close} />, { title: '연속 학습', bare: true })

  useEffect(() => {
    if (openSettingsOnMount) openSettings()
    if (openOnMount === 'streak') openStreak()
    if (openOnMount === 'profile') openProfile()
    if (openOnMount === 'shop') openShop()
    if (openOnMount === 'stats') openStats()
    if (openOnMount === 'dict') openDict(new URLSearchParams(window.location.search).get('w') || '')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="relative min-h-full w-full overflow-hidden font-hv" style={{ ...UNIT_STYLE, background: '#FDF8EF', color: '#5B3A30' }}>
      <Backdrop />
      <div
        className="relative mx-auto flex min-h-[100dvh] flex-col items-center"
        style={{
          paddingTop: `calc(env(safe-area-inset-top) + ${u(40)})`,
          paddingBottom: `calc(env(safe-area-inset-bottom) + ${u(34)})`,
        }}
      >
        {/* 헤더: 폭만 화면을 따라 넓어진다 */}
        <div className="w-full" style={{ maxWidth: u(560), padding: `0 ${u(20)}` }}>
          <Header avatar={me?.user?.avatar || 'happy'} frame={me?.user?.frame} onProfile={openProfile} onDict={() => openDict()} onShop={openShop} onSettings={openSettings} />
        </div>

        {/* 카드 3장 — 고정 비율 */}
        <div className="flex" style={{ marginTop: u(44), gap: u(11) }}>
          <motion.div {...pop(0)}><DailyCard daily={daily} onPress={study('review')} /></motion.div>
          <div className="flex flex-col" style={{ gap: u(9) }}>
            <motion.div {...pop(1)}><StreakCard days={h.streak?.days ?? 0} onPress={openStreak} /></motion.div>
            <motion.div {...pop(2)}><StatsCard weak={h.stats?.weak_count ?? 0} onPress={openStats} /></motion.div>
          </div>
        </div>

        {/* 로고 영역 — 남는 세로 공간 */}
        <div className="relative flex w-full flex-1 items-center justify-center" style={{ minHeight: u(270), width: u(356) }}>
          {h.gift?.ends_at && (
            <div className="absolute" style={{ top: u(10), right: u(8) }}>
              <GiftBadge endsAt={h.gift.ends_at} onPress={soon('선물은 곧 열려요')} />
            </div>
          )}
          <motion.img
            src={logo}
            alt="HeyVoca"
            draggable={false}
            className="pointer-events-none select-none"
            style={{ width: u(222), marginTop: u(14) }}
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.3, delay: 0.25, ease: 'easeOut' }}
          />
        </div>

        {/* 하단 버튼 — 위가 메인 */}
        <div className="flex flex-col items-center" style={{ gap: u(14) }}>
          <BigButton label="단어 학습" icon={checklist} iconW={40} tone="orange" fontSize={27} onPress={study('review')} />
          <BigButton label="신규 단어 학습" icon={book} iconW={46} tone="mint" fontSize={23} onPress={study('plant')} />
        </div>
      </div>
    </div>
  )
}
