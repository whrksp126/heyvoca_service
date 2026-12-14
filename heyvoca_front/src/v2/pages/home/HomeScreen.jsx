import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Button, HvArt } from '../../components'
import { useOverlay } from '../../overlay'
import { feel } from '../../lib/feel'
import SettingsSheet from '../SettingsSheet'
import HomeHeader from './HomeHeader'
import { MissionCard, StreakCard, LevelCard } from './Cards'
import Hero from './Hero'
import PeekHey from './PeekHey'
import BottomCtas from './BottomCtas'
import { pickCheer } from './cheer'
import { MOCK_HOME } from './mock'
import { useSeedsLeft } from '../../api/home'

// 진입 시 카드 순차 팝인 — 한 번만(마운트 때)
const pop = (i) => ({
  initial: { scale: 0.85, opacity: 0 },
  animate: { scale: 1, opacity: 1 },
  transition: { duration: 0.22, delay: 0.06 + i * 0.09, ease: 'easeOut' },
})

/**
 * 홈 화면(P3). home = /v2/home 데이터(없으면 목업), me = /v2/me 데이터(닉네임·프로필 사진).
 * 평소엔 거의 정지, 움직임은 진입 팝인과 장식 캐릭터 흔들림뿐이다.
 */
export default function HomeScreen({ home, me, openSettingsOnMount = false }) {
  const ov = useOverlay()
  const h = home || MOCK_HOME
  const today = h.today
  const cheerText = pickCheer(h.cheer, h.cheer_params)

  // 심을 단어도 복습할 단어도 없는 계정(단어 0개)인지 — '새 단어 심기 N개' 같은 거짓 CTA 를 막는다.
  const idle = !!home && !today.cleared && today.review_due === 0 && today.review_done === 0 && today.new_done === 0
  const seeds = useSeedsLeft(idle)
  const checking = idle && !seeds.data && !seeds.error // 확인 전엔 CTA 를 그리지 않는다
  const noWords = idle && seeds.data?.seeds_left === 0

  const navigate = useNavigate()
  const study = (mode) => () => navigate(`/v2/study?mode=${mode}`, { state: { fromHome: true } })
  const reviewLeft = Math.max(today.review_due - today.review_done, 0)
  const newLeft = Math.max(today.new_target - today.new_done, 0)
  const missionMode = reviewLeft === 0 && newLeft > 0 ? 'plant' : 'review'

  const openSettings = () => ov.openSheet(<SettingsSheet />, { title: '설정' })
  const soon = (msg) => () => ov.toast(msg)

  // S06 식 '앗, 들켰다!' — ★보상은 연출뿐이다. 실제 보석·아이템 지급 API 는 호출하지 않는다(서버 규칙 확정 전).
  const onPeek = () => {
    feel.reward()
    ov.openModal(({ close }) => (
      <div className="flex flex-col items-center text-center">
        <HvArt group="hey_b" name="wave" className="h-[150px] w-[150px] !bg-transparent" />
        <p className="mt-2 font-hv text-[18px] leading-snug">여기 숨어 있었는데<br />들켜 버렸네요!</p>
        <div className="mt-4 flex w-full flex-col gap-2.5">
          <Button block onClick={() => { close(); ov.toast('받았어요! (연출만 — 실제 지급 없음)') }}>
            <span className="text-[17px]">받을래요</span>
          </Button>
          <Button block variant="secondary" onClick={close}>다음에 줄게요</Button>
        </div>
      </div>
    ), { title: '앗, 들켰다!' })
  }

  // 개발용: /v2?open=settings 캡처 지원
  useEffect(() => {
    if (openSettingsOnMount) openSettings()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="relative mx-auto flex min-h-full w-full max-w-[600px] flex-col px-5 pb-7 pt-[max(3rem,env(safe-area-inset-top))] font-hv">
      <HomeHeader
        nickname={me?.user?.nickname}
        image={me?.user?.profile_image}
        onProfile={soon('프로필은 곧 열려요')}
        onShop={soon('준비 중이에요')}
        onDict={soon('준비 중이에요')}
        onSettings={openSettings}
      />

      <div className="mt-4 grid grid-cols-[1.12fr_1fr] grid-rows-[auto_auto] gap-3">
        <motion.div {...pop(0)} className="row-span-2"><MissionCard today={noWords ? { ...today, new_target: 0 } : today} empty={noWords} onStart={study(missionMode)} /></motion.div>
        <motion.div {...pop(1)}><StreakCard streak={h.streak} onClick={soon('연속 학습은 곧 열려요')} /></motion.div>
        <motion.div {...pop(2)}><LevelCard level={h.level} onClick={soon('리포트는 P5')} /></motion.div>
      </div>

      <div className="relative flex flex-1 items-center justify-center py-2">
        <Hero cheerText={cheerText} cleared={today.cleared} />
        <PeekHey onTap={onPeek} />
      </div>

      {!checking && <BottomCtas today={today} empty={noWords} onReview={study('review')} onNew={study('plant')} />}
    </div>
  )
}
