import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import usePress from '../../components/usePress'
import { useOverlay } from '../../overlay'
import { useHome, useShop, invalidateQuery } from '../../api'
import { openWeekGift } from '../../api/home'
import { feel } from '../../lib/feel'
import FarmScene from './FarmScene'
import gem from '../../assets/hv/profile/ic_gem@2x.webp'
import Backdrop from '../home/Backdrop'
import { Slab, outlined, INK } from '../home/HomeParts'
import { u, UNIT_STYLE, padTop, padBot } from '../home/scale'
import { RoundBtn, IcBack, BROWN } from '../common/TopBar'
import flameCheck from '../../assets/hv/streak/flame_check@2x.webp'
import flame from '../../assets/hv/streak/flame@2x.webp'
import shield from '../../assets/hv/streak/shield@2x.webp'
import giftPurple from '../../assets/hv/streak/gift_purple@2x.webp'
import giftPink from '../../assets/hv/streak/gift_pink@2x.webp'
import giftToday from '../../assets/hv/streak/gift_today@2x.webp'
import BuySheet from '../shop/BuySheet'

const ORANGE = 'var(--c-F5832F,#F5832F)'
const DOW = ['일', '월', '화', '수', '목', '금', '토']
// 7일 주기는 사람마다 다른 날 시작한다 — 요일은 날짜에서 읽는다
const dow = (day) => { const [y, m, d] = String(day?.date || '').split('-').map(Number); return d ? DOW[new Date(y, m - 1, d).getDay()] : '' }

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
    <div className="flex items-center rounded-full" style={{ height: u(25), padding: `0 ${u(3)} 0 ${u(6)}`, gap: u(8), background: 'var(--c-FFFDF8,#FFFDF8)', boxShadow: `0 ${u(2)} ${u(6)} rgba(120,90,60,.14)` }}>
      <Img src={shield} w={17} />
      <span style={{ fontSize: u(15), color: INK, minWidth: u(10), textAlign: 'center' }}>{count}</span>
      <button type="button" aria-label="보호권 더 받기" {...handlers}
        className="flex items-center justify-center rounded-full transition-transform duration-[80ms]"
        style={{ width: u(19), height: u(19), background: 'var(--c-5E9BD6,#5E9BD6)', boxShadow: `inset 0 ${u(-1.5)} 0 var(--c-4A82BE,#4A82BE)`, transform: pressed ? 'scale(.85)' : 'none' }}>
        <svg viewBox="0 0 12 12" style={{ width: u(10), height: u(10) }} aria-hidden><path d="M6 1.5 V10.5 M1.5 6 H10.5" stroke="var(--c-FFFFFF,#FFFFFF)" strokeWidth="2.4" strokeLinecap="round" /></svg>
      </button>
    </div>
  )
}

/** 하루 칸 — 학습(불꽃 체크) / 보호(방패) / 오늘(요일 글자 주황 동그라미) / 빈 날·앞날(흐린 불꽃)
 *  선물 날(수·금·일): 앞날·오늘=선물 상자 / 학습했으면 빛나며 통통(누르면 열림) / 열었으면 불꽃 + 받은 것 / 놓쳤으면 흐린 상자 */
function DayCell({ label, day, idx, onOpen }) {
  const { state, today, gift } = day
  const done = state === 'studied' || state === 'protected'
  const ready = gift?.state === 'ready'
  const canOpen = ready && !!onOpen
  const { pressed, handlers } = usePress(canOpen ? () => onOpen(idx) : undefined, { minMs: 80 })
  let body
  if (gift && gift.state !== 'opened') {
    const src = gift.big ? giftToday : idx === 2 ? giftPurple : giftPink
    body = (
      <span className="relative flex items-end justify-center" style={{ width: u(44), height: u(44) }}>
        {ready && <span aria-hidden className="absolute rounded-full" style={{ inset: u(-10), background: 'radial-gradient(circle, rgba(255,232,150,1) 0%, rgba(255,232,150,.6) 45%, rgba(255,236,170,0) 70%)' }} />}
        <motion.img src={src} alt="" draggable={false} className="pointer-events-none relative select-none object-contain"
          style={{ width: u(gift.big ? 44 : 38), ...(gift.state === 'missed' ? { filter: 'grayscale(1)', opacity: 0.4 } : {}) }}
          animate={ready ? { y: [0, -5, 0], rotate: [0, -6, 6, 0] } : {}} transition={{ duration: 1.1, repeat: Infinity, repeatDelay: 0.4 }} />
        {done && !ready && <Img src={flame} w={16} className="absolute" style={{ right: u(-3), bottom: u(-2) }} />}
      </span>
    )
  } else {
    body = (
      <span className="relative flex items-end justify-center" style={{ width: u(44), height: u(44) }}>
        {state === 'protected'
          ? <Img src={shield} w={30} />
          : <Img src={flameCheck} w={34} style={done ? undefined : { filter: 'grayscale(1)', opacity: 0.32 }} />}
        {gift?.state === 'opened' && (
          <span className="absolute flex items-center rounded-full" style={{ bottom: u(-8), height: u(17), padding: `0 ${u(5)} 0 ${u(2)}`, gap: u(1), background: 'var(--c-FFFDF8,#FFFDF8)', border: `${u(1.2)} solid var(--c-E6D5BC,#E6D5BC)`, fontSize: u(11), color: INK }}>
            <Img src={gift.reward?.kind === 'shield' ? shield : gem} w={12} />{gift.reward?.amount}
          </span>
        )}
      </span>
    )
  }
  return (
    <button type="button" aria-label={ready ? `${label}요일 선물 열기` : `${label}요일`} {...handlers} disabled={!canOpen}
      className="flex flex-col items-center transition-transform duration-[80ms]" style={{ gap: u(6), width: u(47), transform: pressed ? 'scale(.9)' : 'none', cursor: canOpen ? 'pointer' : 'default' }}>
      {/* 오늘은 요일 글자에만 표시(주황 동그라미 + 흰 글자) — 불꽃·선물 자리는 그대로 */}
      <span className="flex items-center justify-center rounded-full" style={{ fontSize: u(15), width: u(26), height: u(26), color: today ? '#fff' : 'var(--c-A2826B,#A2826B)', background: today ? ORANGE : 'transparent' }}>{label}</span>
      {body}
    </button>
  )
}

/** 선물 열기 — 상자가 흔들리다 터지고 받은 것이 튀어나온다 */
function GiftOpen({ idx, reward, onClose }) {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    feel.modalOpen()
    const t = setTimeout(() => { setOpen(true); feel.giftOpen() }, 950)
    return () => clearTimeout(t)
  }, [])
  const src = idx === 6 ? giftToday : idx === 2 ? giftPurple : giftPink
  const isShield = reward?.kind === 'shield'
  return (
    <motion.div className="fixed inset-0 z-[60] flex flex-col items-center justify-center" style={{ ...UNIT_STYLE, background: 'rgba(48,32,24,.8)' }}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={open ? onClose : undefined}>
      <div className="relative flex items-center justify-center" style={{ width: u(220), height: u(220) }}>
        {open && (
          <motion.span aria-hidden className="absolute rounded-full" style={{ inset: 0, background: 'radial-gradient(circle, rgba(255,236,160,.95) 0%, rgba(255,236,160,.35) 45%, rgba(255,236,160,0) 70%)' }}
            initial={{ scale: 0.3 }} animate={{ scale: 1.15, rotate: 30 }} transition={{ duration: 0.5 }} />
        )}
        <AnimatePresence mode="wait">
          {!open ? (
            <motion.img key="box" src={src} alt="" draggable={false} className="pointer-events-none relative select-none" style={{ width: u(120) }}
              initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: [1, 1, 1.08, 1], opacity: 1, rotate: [0, -10, 10, -12, 12, -6, 0] }}
              exit={{ scale: 1.6, opacity: 0, transition: { duration: 0.18 } }} transition={{ duration: 0.9 }} />
          ) : (
            <motion.div key="got" className="relative flex flex-col items-center" initial={{ scale: 0.2, y: 30 }} animate={{ scale: 1, y: 0 }} transition={{ type: 'spring', damping: 10, stiffness: 260 }}>
              <Img src={isShield ? shield : gem} w={isShield ? 92 : 86} />
              {!isShield && reward?.amount > 1 && <span className="absolute font-hv" style={{ right: u(-18), bottom: u(-4), fontSize: u(30), ...outlined('var(--c-C9663F,#C9663F)', 5) }}>×{reward.amount}</span>}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      <AnimatePresence>
        {open && (
          <motion.div className="flex flex-col items-center" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25 }}>
            <p className="font-hv" style={{ fontSize: u(25), ...outlined('var(--c-C9663F,#C9663F)', 5) }}>{isShield ? `보호권 ${reward.amount}개!` : `보석 ${reward.amount}개!`}</p>
            <p className="hv-body" style={{ marginTop: u(6), fontSize: u(14), color: 'var(--c-FFF4E2,#FFF4E2)' }}>{idx === 6 ? '7일을 모두 채웠어요!' : '오늘도 학습한 선물이에요'}</p>
            <div style={{ marginTop: u(22) }}>
              <Slab label="받기" face="var(--c-FB8F6E,#FB8F6E)" edge="var(--c-D46B4E,#D46B4E)" base="var(--c-E67A5B,#E67A5B)" depth={6} radius={20} onPress={onClose} style={{ width: u(180), height: u(52) }}>
                <span className="flex h-full items-center justify-center" style={{ fontSize: u(21), ...outlined('var(--c-C85F43,#C85F43)', 5) }}>받기</span>
              </Slab>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  )
}

/** 이번 주 7칸 — 연속 학습 화면과 학습 결과(물 주기)에서 같은 모양으로 쓴다. onOpen 이 없으면 보기만 한다. */
export function WeekRow({ days, onOpen, popToday = false }) {
  return (
    <div className="flex">
      {days.map((d, i) => (
        <motion.div key={i} initial={popToday && d.today ? { scale: 0.3, opacity: 0 } : false} animate={{ scale: 1, opacity: 1 }}
          transition={{ delay: 1.45, type: 'spring', damping: 9, stiffness: 300 }}>
          <DayCell idx={i} label={dow(d)} day={d} onOpen={onOpen} />
        </motion.div>
      ))}
    </div>
  )
}

/** 이번 주 안내 한 줄 — 상태에 따라 */
function weekLine(farm, studiedToday) {
  const stage = farm?.stage ?? 0
  if (stage >= 7) return '7일을 채워 당근을 수확했어요!'
  if (!studiedToday) return stage ? '오늘 학습하면 당근이 한 뼘 더 자라요' : '오늘 학습하고 씨앗을 심어요'
  return `${stage}일째 · 당근이 자라고 있어요`
}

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
  const farm = streak?.farm
  const days = farm?.days || Array.from({ length: 7 }, () => ({ state: 'future', today: false, gift: null }))
  const [opening, setOpening] = useState(null) // { idx, reward }
  const openGift = async (idx) => {
    try {
      const r = await openWeekGift(idx)
      setOpening({ idx, reward: r.reward })
    } catch (e) {
      ov.toast(e?.message || '선물을 열지 못했어요')
    }
  }
  const closeGift = () => {
    setOpening(null)
    invalidateQuery(['v2', 'home']); invalidateQuery(['v2', 'me']); invalidateQuery(['v2', 'shop'])
  }

  const share = async () => {
    const text = `헤이보카에서 ${streak?.days ?? 0}일 연속 학습 중!`
    try {
      if (navigator.share) await navigator.share({ text })
      else { await navigator.clipboard?.writeText(text); ov.toast('복사했어요') }
    } catch { /* 취소 */ }
  }

  const fade = { animate: { opacity: peek ? 0 : 1 }, transition: { duration: 0.2 }, style: { pointerEvents: peek ? 'none' : 'auto' } }

  return (
    <div className="relative min-h-full w-full overflow-hidden font-hv" style={{ ...UNIT_STYLE, background: 'var(--hv-page)', color: INK }}>
      <Backdrop />
      <div className="relative mx-auto flex min-h-[100dvh] flex-col items-center"
        style={{ paddingTop: `${padTop(70)}`, paddingBottom: `${padBot(40)}` }}>

        {/* 머리글 */}
        <div className="relative w-full" style={{ maxWidth: u(560), padding: `0 ${u(23)}` }}>
          <div className="relative flex items-center justify-between">
            <RoundBtn label="뒤로" onPress={close}><IcBack /></RoundBtn>
            <h1 className="absolute left-1/2 -translate-x-1/2" style={{ fontSize: u(21), color: INK }}>연속 학습</h1>
            <RoundBtn label="공유" onPress={share}><IcShare /></RoundBtn>
          </div>
          <div className="flex justify-end" style={{ marginTop: u(14) }}>
            <ShieldChip count={streak?.shields ?? 0} onPlus={buyShield} />
          </div>
        </div>

        <div className="flex-1" style={{ minHeight: u(30) }} />

        {/* 이번 주 농장 — 학습한 날마다 당근이 한 단계 자란다(빠진 날은 자라지 않을 뿐 시들지 않음) */}
        <motion.div className="relative" style={{ width: u(390) }}
          initial={{ scale: 0.94, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.3, delay: 0.1 }}>
          <FarmScene farm={farm} />
        </motion.div>

        {/* 연속 일수 */}
        <div className="relative w-full" style={{ marginTop: u(4), maxWidth: u(390) }}>
          <motion.div className="flex flex-col items-center" {...fade}>
            <div className="flex items-end" style={{ gap: u(3) }}>
              <span style={{ fontSize: u(52), lineHeight: 0.9, color: ORANGE }}>{streak?.days ?? 0}</span>
              <span style={{ fontSize: u(22), lineHeight: 1.1, color: INK }}>일 연속</span>
            </div>
            <span style={{ marginTop: u(8), fontSize: u(17), color: INK }}>
              {weekLine(farm, streak?.studied_today)}
            </span>
          </motion.div>
          <div className="absolute" style={{ right: u(23), top: u(4) }}>
            <RoundBtn label={peek ? '다시 보기' : '농장만 보기'} size={33} onPress={() => setPeek((v) => !v)}><IcEye off={peek} /></RoundBtn>
          </div>
        </div>

        <motion.div className="flex flex-col items-center" {...fade}>
          {/* 최고 기록 */}
          <div className="flex items-center justify-center rounded-full"
            style={{ marginTop: u(12), width: u(166), height: u(31), background: 'var(--c-FFFDF8,#FFFDF8)', boxShadow: `0 ${u(2)} ${u(7)} rgba(120,90,60,.13)`, fontSize: u(16), color: INK }}>
            최고 기록 {streak?.best ?? 0}일
          </div>

          {/* 이번 주 */}
          <div style={{ marginTop: u(22) }}><WeekRow days={days} onOpen={openGift} /></div>
          <p className="hv-body text-center" style={{ marginTop: u(14), fontSize: u(12.5), color: 'var(--c-A2826B,#A2826B)' }}>
            3 · 5 · 7일째를 채우면 선물 상자를 열 수 있어요
          </p>

          {/* 계속하기 */}
          <div style={{ marginTop: u(22) }}>
            <Slab label="계속하기" face="var(--c-FB8F6E,#FB8F6E)" edge="var(--c-D46B4E,#D46B4E)" base="var(--c-E67A5B,#E67A5B)" depth={6} radius={22} onPress={close} style={{ width: u(224), height: u(56) }}>
              <span className="flex h-full items-center justify-center" style={{ fontSize: u(23), ...outlined('var(--c-C85F43,#C85F43)', 5) }}>계속하기</span>
            </Slab>
          </div>
        </motion.div>

        <div style={{ flex: 0.55, minHeight: u(20) }} />
      </div>
      <AnimatePresence>{opening && <GiftOpen idx={opening.idx} reward={opening.reward} onClose={closeGift} />}</AnimatePresence>
    </div>
  )
}
