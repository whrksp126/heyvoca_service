import { useState } from 'react'
import { motion } from 'framer-motion'
import usePress from '../../components/usePress'
import { useOverlay } from '../../overlay'
import { useHome, useShop } from '../../api'
import Backdrop from '../home/Backdrop'
import { Slab, outlined, INK } from '../home/HomeParts'
import { u, UNIT_STYLE } from '../home/scale'
import { RoundBtn, IcBack, BROWN } from '../common/TopBar'
import scene from '../../assets/hv/streak/scene@2x.webp'
import flameCheck from '../../assets/hv/streak/flame_check@2x.webp'
import flame from '../../assets/hv/streak/flame@2x.webp'
import shield from '../../assets/hv/streak/shield@2x.webp'
import giftPurple from '../../assets/hv/streak/gift_purple@2x.webp'
import giftPink from '../../assets/hv/streak/gift_pink@2x.webp'
import giftToday from '../../assets/hv/streak/gift_today@2x.webp'
import BuySheet from '../shop/BuySheet'

const ORANGE = '#F5832F'
const GIFT = { purple: giftPurple, pink: giftPink, yellow: giftToday }
const DOW = ['일', '월', '화', '수', '목', '금', '토']

const Img = ({ src, w, style, className = '' }) => (
  <img src={src} alt="" draggable={false} className={`pointer-events-none select-none object-contain ${className}`} style={{ width: u(w), ...style }} />
)

const IcShare = () => (
  <svg viewBox="0 0 24 24" style={{ width: u(17), height: u(17) }} aria-hidden fill="none" stroke={BROWN} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 3 L12 14" /><path d="M7.8 7 L12 3 L16.2 7" /><path d="M8 10.5 H6.5 A1.5 1.5 0 0 0 5 12 V19.5 A1.5 1.5 0 0 0 6.5 21 H17.5 A1.5 1.5 0 0 0 19 19.5 V12 A1.5 1.5 0 0 0 17.5 10.5 H16" />
  </svg>
)
const IcEye = ({ off }) => (
  <svg viewBox="0 0 24 24" style={{ width: u(20), height: u(20) }} aria-hidden>
    <path d="M2 12 C5 6.5 8.5 4.8 12 4.8 C15.5 4.8 19 6.5 22 12 C19 17.5 15.5 19.2 12 19.2 C8.5 19.2 5 17.5 2 12 Z" fill="none" stroke={BROWN} strokeWidth="2.4" strokeLinejoin="round" />
    <circle cx="12" cy="12" r="4" fill={BROWN} />
    {off && <path d="M4 20 L20 4" stroke={BROWN} strokeWidth="2.4" strokeLinecap="round" />}
  </svg>
)

/** 보호권 칩 — [방패] N [+] */
function ShieldChip({ count, onPlus }) {
  const { pressed, handlers } = usePress(onPlus, { minMs: 90 })
  return (
    <div className="flex items-center rounded-full" style={{ height: u(25), padding: `0 ${u(3)} 0 ${u(6)}`, gap: u(8), background: '#FFFDF8', boxShadow: `0 ${u(2)} ${u(6)} rgba(120,90,60,.14)` }}>
      <Img src={shield} w={17} />
      <span style={{ fontSize: u(15), color: INK, minWidth: u(10), textAlign: 'center' }}>{count}</span>
      <button type="button" aria-label="보호권 더 받기" {...handlers}
        className="flex items-center justify-center rounded-full transition-transform duration-[80ms]"
        style={{ width: u(19), height: u(19), background: '#5E9BD6', boxShadow: `inset 0 ${u(-1.5)} 0 #4A82BE`, transform: pressed ? 'scale(.85)' : 'none' }}>
        <svg viewBox="0 0 12 12" style={{ width: u(10), height: u(10) }} aria-hidden><path d="M6 1.5 V10.5 M1.5 6 H10.5" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" /></svg>
      </button>
    </div>
  )
}

/** 하루 칸 — 완료(불꽃 체크) / 선물(완료면 작은 불꽃 붙음) / 오늘 선물(빛남) / 빈 날(흐린 불꽃) */
function DayCell({ label, done, gift, today }) {
  let body
  if (gift) {
    body = (
      <span className="relative flex items-end justify-center" style={{ width: u(44), height: u(44) }}>
        {today && !done && (
          <span aria-hidden className="absolute rounded-full" style={{ inset: u(-10), background: 'radial-gradient(circle, rgba(255,232,150,1) 0%, rgba(255,232,150,.6) 45%, rgba(255,236,170,0) 70%)' }} />
        )}
        <Img src={GIFT[gift] || giftToday} w={today && !done ? 48 : 38} className="relative" />
        {done && <Img src={flame} w={16} className="absolute" style={{ right: u(-3), bottom: u(-2) }} />}
      </span>
    )
  } else {
    body = (
      <span className="flex items-end justify-center" style={{ width: u(44), height: u(44) }}>
        <Img src={flameCheck} w={34} style={done ? undefined : { filter: 'grayscale(1)', opacity: 0.32 }} />
      </span>
    )
  }
  return (
    <div className="flex flex-col items-center" style={{ gap: u(6), width: u(47) }}>
      <span style={{ fontSize: u(16), color: today ? ORANGE : '#A2826B' }}>{label}</span>
      {body}
    </div>
  )
}

/**
 * 연속 학습 풀시트 — 홈의 연속 카드를 누르면 오른쪽에서 들어온다.
 * streak = /v2/home 의 streak { days, best, studied_today, week[7], gifts[7], shields }
 *   week·gifts 의 마지막 칸이 오늘. gifts 칸 값: null | 'purple' | 'pink' | 'yellow'
 */
export default function StreakSheet({ streak: initial, close }) {
  const ov = useOverlay()
  const shieldItem = useShop().data?.items?.find((it) => it.key === 'shield')
  // 보호권 + → 상점과 같은 구매 확인 시트
  const buyShield = () => ov.openSheet(({ close: c }) => (
    <BuySheet item={{ kind: 'item', id: 'shield', name: shieldItem?.name || '연속 학습 보호권', price: shieldItem?.price ?? 100, img: shield }} close={c} />
  ), { title: '보호권 구매', bare: true })
  // 열린 뒤 홈 데이터가 들어오거나 갱신되면 그 값을 쓴다
  const streak = useHome().data?.streak || initial
  const [peek, setPeek] = useState(false) // 눈 버튼: 글자를 숨기고 농장만 보기
  const week = streak?.week || [0, 0, 0, 0, 0, 0, 0]
  const gifts = streak?.gifts || []
  const todayIdx = new Date().getDay()
  const labels = week.map((_, i) => DOW[(todayIdx - (week.length - 1 - i) + 70) % 7])

  const share = async () => {
    const text = `헤이보카에서 ${streak?.days ?? 0}일 연속 학습 중!`
    try {
      if (navigator.share) await navigator.share({ text })
      else { await navigator.clipboard?.writeText(text); ov.toast('복사했어요') }
    } catch { /* 취소 */ }
  }

  const fade = { animate: { opacity: peek ? 0 : 1 }, transition: { duration: 0.2 }, style: { pointerEvents: peek ? 'none' : 'auto' } }

  return (
    <div className="relative min-h-full w-full overflow-hidden font-hv" style={{ ...UNIT_STYLE, background: '#FDF8EF', color: INK }}>
      <Backdrop />
      <div className="relative mx-auto flex min-h-[100dvh] flex-col items-center"
        style={{ paddingTop: `calc(env(safe-area-inset-top) + ${u(70)})`, paddingBottom: `calc(env(safe-area-inset-bottom) + ${u(40)})` }}>

        {/* 머리글 */}
        <div className="relative w-full" style={{ maxWidth: u(560), padding: `0 ${u(23)}` }}>
          <div className="relative flex items-center justify-between">
            <RoundBtn label="뒤로" onPress={close}><IcBack /></RoundBtn>
            <h1 className="absolute left-1/2 -translate-x-1/2" style={{ fontSize: u(21), color: INK }}>일일 승리</h1>
            <RoundBtn label="공유" onPress={share}><IcShare /></RoundBtn>
          </div>
          <div className="flex justify-end" style={{ marginTop: u(14) }}>
            <ShieldChip count={streak?.shields ?? 0} onPlus={buyShield} />
          </div>
        </div>

        <div className="flex-1" style={{ minHeight: u(30) }} />

        {/* 농장 장면 + 표지판 글씨 */}
        <motion.div className="relative" style={{ width: u(390) }}
          initial={{ scale: 0.94, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.3, delay: 0.1 }}>
          <Img src={scene} w={390} />
          <span className="absolute text-center" style={{ left: '4.8%', width: '27%', top: '70.5%', fontSize: u(11.5), lineHeight: 1.25, color: '#6A4430' }}>
            여기는<br />보카 농장
          </span>
        </motion.div>

        {/* 연속 일수 */}
        <div className="relative w-full" style={{ marginTop: u(-14), maxWidth: u(390) }}>
          <motion.div className="flex flex-col items-center" {...fade}>
            <div className="flex items-end" style={{ gap: u(3) }}>
              <span style={{ fontSize: u(52), lineHeight: 0.9, color: ORANGE }}>{streak?.days ?? 0}</span>
              <span style={{ fontSize: u(22), lineHeight: 1.1, color: INK }}>일 연속</span>
            </div>
            <span style={{ marginTop: u(8), fontSize: u(17), color: INK }}>
              {streak?.studied_today ? '오늘도 농장을 가꿨어요!' : '농장을 가꾸고 있어요!'}
            </span>
          </motion.div>
          <div className="absolute" style={{ right: u(23), top: u(4) }}>
            <RoundBtn label={peek ? '다시 보기' : '농장만 보기'} size={33} onPress={() => setPeek((v) => !v)}><IcEye off={peek} /></RoundBtn>
          </div>
        </div>

        <motion.div className="flex flex-col items-center" {...fade}>
          {/* 최고 기록 */}
          <div className="flex items-center justify-center rounded-full"
            style={{ marginTop: u(12), width: u(166), height: u(31), background: '#FFFDF8', boxShadow: `0 ${u(2)} ${u(7)} rgba(120,90,60,.13)`, fontSize: u(16), color: INK }}>
            최고 기록 {streak?.best ?? 0}일
          </div>

          {/* 이번 주 */}
          <div className="flex" style={{ marginTop: u(22) }}>
            {week.map((d, i) => (
              <DayCell key={i} label={labels[i]} done={!!d} gift={gifts[i]} today={i === week.length - 1} />
            ))}
          </div>

          {/* 계속하기 */}
          <div style={{ marginTop: u(30) }}>
            <Slab label="계속하기" face="#FB8F6E" edge="#D46B4E" base="#E67A5B" depth={6} radius={22} onPress={close} style={{ width: u(224), height: u(56) }}>
              <span className="flex h-full items-center justify-center" style={{ fontSize: u(23), ...outlined('#C85F43', 5) }}>계속하기</span>
            </Slab>
          </div>
        </motion.div>

        <div style={{ flex: 0.55, minHeight: u(20) }} />
      </div>
    </div>
  )
}
