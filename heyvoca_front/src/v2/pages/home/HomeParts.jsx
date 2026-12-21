import { useEffect, useState } from 'react'
import usePress from '../../components/usePress'
import { getArtUrl } from '../../components'
import { u } from './scale'
import AvatarFrame from '../profile/AvatarFrame'
import { frameOf } from '../profile/avatars'
import { Flag } from '../settings/SettingSheets'
import calendar from '../../assets/hv/home/calendar@2x.webp'
import fireball from '../../assets/hv/home/fireball@2x.webp'
import chart from '../../assets/hv/home/chart@2x.webp'
import gift from '../../assets/hv/home/gift@2x.webp'
import alarm from '../../assets/hv/home/alarm@2x.webp'

export const INK = 'var(--c-5B3A30,#5B3A30)'

const Img = ({ src, w, h, style, className = '' }) => (
  <img src={src} alt="" draggable={false} className={`pointer-events-none select-none object-contain ${className}`} style={{ width: u(w), height: h ? u(h) : 'auto', ...style }} />
)

/** 흰 테두리 글자(시안의 버튼·날짜 글씨) */
export const outlined = (color, w) => ({
  color: '#fff',
  WebkitTextStroke: `${u(w)} ${color}`,
  paintOrder: 'stroke fill',
})

/** 네 갈래 반짝이 */
export const Sparkle = ({ size, color = '#fff', style }) => (
  <svg viewBox="0 0 20 20" aria-hidden className="pointer-events-none absolute" style={{ width: u(size), height: u(size), ...style }}>
    <path d="M10 0 C11 7 13 9 20 10 C13 11 11 13 10 20 C9 13 7 11 0 10 C7 9 9 7 10 0 Z" fill={color} />
  </svg>
)

/** 눌리는 판 — 면 + 2px 테두리 + 아래 두께층. 누르면 두께만큼 내려간다. */
export function Slab({ face, edge, base, depth = 5, radius = 18, onPress, className = '', style, children, label }) {
  const { pressed, handlers } = usePress(onPress, { minMs: 90 })
  // 눌림은 윗면만 내려가게 — 바깥 크기는 그대로라 주변 배치가 흔들리지 않는다
  const d = depth
  return (
    <button
      type="button"
      aria-label={label}
      {...handlers}
      className={`relative block select-none touch-manipulation text-left ${className}`}
      style={style}
    >
      {/* 두께층 */}
      <span aria-hidden className="absolute inset-x-0 bottom-0" style={{ top: u(d), borderRadius: u(radius), background: base, border: `${u(2)} solid ${edge}` }} />
      {/* 면 */}
      <span
        className="relative block h-full overflow-hidden"
        style={{
          marginBottom: u(d),
          height: `calc(100% - ${u(d)})`,
          borderRadius: u(radius),
          background: face,
          border: `${u(2)} solid ${edge}`,
          boxShadow: `inset 0 ${u(2)} 0 rgba(255,255,255,.55)`,
          filter: pressed ? 'brightness(.94)' : 'none',
          transform: `translateY(${pressed ? u(depth - 1) : 0})`,
          transition: 'transform 80ms ease-out',
        }}
      >
        {/* 윗쪽 광택 줄 */}
        <span aria-hidden className="absolute rounded-full bg-white/45" style={{ left: u(10), top: u(5), width: u(22), height: u(4) }} />
        {children}
      </span>
    </button>
  )
}

/** 헤더 — 좌 프로필 / 우 사전·상점·설정 (아이콘 그림은 기존 것) */
export function Header({ avatar, frame, costume, lang, onProfile, onDict, onShop, onSettings }) {
  return (
    <div className="flex items-center justify-between">
      <ProfileButton avatar={avatar} frame={frame} costume={costume} lang={lang} onPress={onProfile} />
      <div className="flex items-center" style={{ gap: u(9) }}>
        <RoundButton label="사전" icon="dict" onPress={onDict} />
        <RoundButton label="상점" icon="shop" onPress={onShop} />
        <RoundButton label="설정" icon="settings" onPress={onSettings} />
      </div>
    </div>
  )
}

/** 좌측 상단 프로필 — 프로필 화면과 같은 평평한 액자(고른 아바타·프레임) */
/** 오른쪽 아래 작은 국기 = 지금 학습 언어(영어·일본어) */
function ProfileButton({ avatar, frame, costume, lang, onPress }) {
  const { pressed, handlers } = usePress(onPress, { minMs: 90 })
  return (
    <button type="button" aria-label="프로필" {...handlers}
      className="relative flex select-none touch-manipulation transition-transform duration-[80ms]"
      style={{ borderRadius: u(12), boxShadow: `0 ${u(3)} ${u(8)} rgba(150,110,70,.16)`, transform: pressed ? 'scale(.92)' : 'none' }}>
      <AvatarFrame avatar={avatar} costume={costume} frame={frameOf(frame)} size={56} />
      {lang && (
        <span className="pointer-events-none absolute flex" style={{ right: u(-7), bottom: u(-5), borderRadius: u(4), boxShadow: `0 ${u(1.5)} ${u(3)} rgba(90,60,40,.28)` }}>
          <Flag id={lang} w={22} />
        </span>
      )}
    </button>
  )
}

function RoundButton({ label, icon, onPress }) {
  const { pressed, handlers } = usePress(onPress, { minMs: 90 })
  return (
    <button
      type="button"
      aria-label={label}
      {...handlers}
      className="flex select-none touch-manipulation items-center justify-center rounded-full transition-transform duration-[80ms]"
      style={{
        width: u(38), height: u(38),
        background: 'var(--c-FFFDF8,#FFFDF8)',
        boxShadow: `0 ${u(2)} ${u(6)} rgba(120,90,60,.16), 0 ${u(1)} 0 rgba(120,90,60,.08)`,
        transform: pressed ? 'scale(.88)' : 'none',
        filter: pressed ? 'brightness(.93)' : 'none',
      }}
    >
      <img src={getArtUrl('icons', icon)} alt="" draggable={false} className="pointer-events-none object-contain" style={{ width: u(23), height: u(23) }} />
    </button>
  )
}

/** 자정까지 남은 시간 HH:MM:SS */
function useUntilMidnight() {
  const calc = () => {
    const now = new Date()
    const end = new Date(now); end.setHours(24, 0, 0, 0)
    const s = Math.max(0, Math.floor((end - now) / 1000))
    const p = (n) => String(n).padStart(2, '0')
    return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`
  }
  const [t, setT] = useState(calc)
  useEffect(() => { const id = setInterval(() => setT(calc()), 1000); return () => clearInterval(id) }, [])
  return t
}

/** 데일리 챌린지 한 줄 — 라벨 · n/m (다 하면 초록 체크) */
function DailyRow({ label, done, total }) {
  // 목표가 0(오늘 복습 예정 없음)이어도 하나라도 했으면 완료로 본다
  const full = done >= total && (total > 0 || done > 0)
  return (
    <span className="flex items-center self-stretch" style={{ height: u(24), padding: `0 ${u(9)}`, borderRadius: u(12), background: 'rgba(var(--hv-glass-rgb),.55)', gap: u(4) }}>
      <span className="hv-body flex-1" style={{ fontSize: u(13), color: 'var(--c-A45F64,#A45F64)', fontWeight: 700 }}>{label}</span>
      {full && (
        <svg viewBox="0 0 16 16" aria-hidden style={{ width: u(13), height: u(13) }}><path d="M3 8.5 L6.5 12 L13 4.5" stroke="var(--c-4E9A45,#4E9A45)" strokeWidth="2.8" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
      )}
      <span className="tabular-nums" style={{ fontSize: u(15.5), lineHeight: 1, color: full ? 'var(--c-4E9A45,#4E9A45)' : INK }}>
        {total > 0 || done > 0 ? <>{done}<span style={{ fontSize: u(12.5), color: 'var(--c-B98287,#B98287)' }}>/{total}</span></> : <span className="hv-body" style={{ fontSize: u(12.5), color: 'var(--c-B98287,#B98287)' }}>없음</span>}
      </span>
    </span>
  )
}

/** 데일리 챌린지 카드 — 학습하기 버튼 없음. 제목 두 줄 · 날짜 강조 · 그 아래 남은 시간 · 오늘 단어 학습 n/m · 새 단어 n/m */
export function DailyCard({ today, onPress }) {
  const now = new Date()
  const left = useUntilMidnight()
  const t = today || {}
  return (
    <Slab label="데일리 챌린지" className="hv-card-lock hv-cd-daily" face="var(--c-F8CCCF,#F8CCCF)" edge="var(--c-E2959C,#E2959C)" base="var(--c-EDA9AF,#EDA9AF)" radius={18} onPress={onPress} style={{ width: u(182), height: u(172) }}>
      <span className="flex h-full flex-col items-center" style={{ padding: `${u(11)} ${u(10)} ${u(11)}` }}>
        <span className="flex items-center justify-center self-stretch" style={{ gap: u(5) }}>
          <Img src={calendar} w={27} />
          <span className="whitespace-nowrap" style={{ fontSize: u(17.5), lineHeight: 1, color: INK, letterSpacing: '-0.02em' }}>데일리 챌린지</span>
        </span>
        <span style={{ marginTop: u(9), fontSize: u(26), lineHeight: 1, ...outlined('var(--c-CF6F7A,#CF6F7A)', 5.5), letterSpacing: '-0.01em' }}>
          {now.getMonth() + 1}월 {now.getDate()}일
        </span>
        {/* 자정까지 남은 시간 — 날짜 바로 아래 */}
        <span className="flex items-center" style={{ marginTop: u(4), gap: u(3) }}>
          <Img src={alarm} w={14} />
          <span className="tabular-nums" style={{ fontSize: u(12), lineHeight: 1, color: 'var(--c-A45F64,#A45F64)' }}>{left}</span>
        </span>
        <span className="mt-auto flex flex-col self-stretch" style={{ gap: u(5) }}>
          <DailyRow label="단어 학습" done={t.review_done ?? 0} total={t.review_due ?? 0} />
          <DailyRow label="새 단어 학습" done={t.new_done ?? 0} total={t.new_target ?? 0} />
        </span>
      </span>
    </Slab>
  )
}

/** 오늘 아직 학습 전이면 불꽃이 꺼진 모습(회색·살짝 투명, 반짝이 없음) — 학습하면 다시 타오른다 */
export function StreakCard({ days, lit = true, onPress }) {
  return (
    <Slab label="연속 학습" className="hv-card-lock hv-cd-streak" face="var(--c-FDE29B,#FDE29B)" edge="var(--c-E8B665,#E8B665)" base="var(--c-F2C46F,#F2C46F)" radius={16} onPress={onPress} style={{ width: u(163), height: u(76) }}>
      <span className="relative flex h-full items-center" style={{ paddingLeft: u(14), gap: u(10) }}>
        <span className="relative" style={{ width: u(42), height: u(46) }}>
          <span className="block" style={{ filter: lit ? 'none' : 'grayscale(1) brightness(1.08)', opacity: lit ? 1 : 0.5, transition: 'filter .4s, opacity .4s' }}><Img src={fireball} w={42} h={46} /></span>
          {lit && <Sparkle size={9} style={{ left: u(-6), top: u(-1) }} />}
          {lit && <Sparkle size={8} style={{ right: u(-6), bottom: u(0) }} />}
        </span>
        <span className="flex flex-col" style={{ gap: u(3) }}>
          <span style={{ fontSize: u(22), lineHeight: 1, color: INK }}>{days}일 연속</span>
          {!lit && <span className="hv-body" style={{ fontSize: u(11.5), lineHeight: 1, color: 'var(--c-B08A3E,#B08A3E)', fontWeight: 700 }}>오늘 불을 붙여요</span>}
        </span>
      </span>
    </Slab>
  )
}

const MiniBars = () => (
  <svg viewBox="0 0 12 12" aria-hidden style={{ width: u(11), height: u(11) }}>
    <rect x="0.5" y="7" width="2.6" height="4.5" rx="0.8" fill="var(--c-FFFFFF,#FFFFFF)" />
    <rect x="4.7" y="4" width="2.6" height="7.5" rx="0.8" fill="var(--c-FFFFFF,#FFFFFF)" />
    <rect x="8.9" y="0.5" width="2.6" height="11" rx="0.8" fill="var(--c-FFFFFF,#FFFFFF)" />
  </svg>
)

export function StatsCard({ weak, onPress }) {
  return (
    <Slab label="보카 통계" className="hv-card-lock hv-cd-stats" face="var(--c-D8CDF7,#D8CDF7)" edge="var(--c-A796D1,#A796D1)" base="var(--c-B9A8E6,#B9A8E6)" radius={16} onPress={onPress} style={{ width: u(163), height: u(88) }}>
      <span className="flex h-full flex-col items-center" style={{ padding: `${u(9)} ${u(8)} ${u(9)}` }}>
        <span className="flex items-center" style={{ gap: u(4) }}>
          <Img src={chart} w={56} />
          <svg viewBox="0 0 12 10" aria-hidden style={{ width: u(12), height: u(10), marginTop: u(-10) }}>
            <path d="M1.5 5.2 L4.6 8 L10.5 1.6" stroke="var(--c-5FBF86,#5FBF86)" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className="text-center" style={{ fontSize: u(18), lineHeight: 1.08, color: INK, marginLeft: u(6) }}>보카<br />통계</span>
        </span>
        <span className="mt-auto flex items-center justify-center rounded-full" style={{ height: u(21), padding: `0 ${u(10)}`, gap: u(5), background: 'var(--c-A58FD3,#A58FD3)' }}>
          <MiniBars />
          <span style={{ fontSize: u(12.5), color: '#fff' }}>취약 단어 {weak}개</span>
        </span>
      </span>
    </Slab>
  )
}

/** 선물상자 + 남은 기간 */
export function GiftBadge({ endsAt, onPress }) {
  const { pressed, handlers } = usePress(onPress, { minMs: 90 })
  const ms = Math.max(0, new Date(endsAt) - Date.now())
  const d = Math.floor(ms / 86400e3)
  const h = Math.floor((ms % 86400e3) / 3600e3)
  return (
    <button type="button" aria-label="선물" {...handlers} className="flex select-none touch-manipulation flex-col items-center transition-transform duration-[80ms]" style={{ transform: pressed ? 'scale(.9)' : 'none' }}>
      <Img src={gift} w={42} />
      <span className="whitespace-nowrap rounded-full" style={{ marginTop: u(4), padding: `${u(1)} ${u(6)}`, fontSize: u(10), lineHeight: 1.3, color: 'var(--c-B5585E,#B5585E)', background: 'var(--c-FFF7F4,#FFF7F4)', border: `${u(1.5)} solid var(--c-D9858B,#D9858B)` }}>
        {d}일 {h}시간
      </span>
    </button>
  )
}

/** 하단 큰 버튼 */
export function BigButton({ label, icon, iconW = 40, tone, onPress, sparkle = false, fontSize = 26, off = false }) {
  // off: 아직 쓸 수 없는 버튼 — 회색 판 + 흐린 아이콘(눌리면 이유만 알려 준다)
  const T = off
    ? { face: 'var(--c-E6DDD1,#E6DDD1)', edge: 'var(--c-CDBFAD,#CDBFAD)', base: 'var(--c-D8CBBA,#D8CBBA)', stroke: 'var(--c-B3A497,#B3A497)' }
    : {
      orange: { face: 'var(--c-FD9F76,#FD9F76)', edge: 'var(--c-D17552,#D17552)', base: 'var(--c-E98660,#E98660)', stroke: 'var(--c-C9663F,#C9663F)' },
      mint: { face: 'var(--c-A4E7DC,#A4E7DC)', edge: 'var(--c-86C5BA,#86C5BA)', base: 'var(--c-8FD3C7,#8FD3C7)', stroke: 'var(--c-6AAEA3,#6AAEA3)' },
    }[tone]
  return (
    <Slab label={label} face={T.face} edge={T.edge} base={T.base} depth={6} radius={20} onPress={onPress} style={{ width: u(283), height: u(66) }}>
      <span className="relative flex h-full items-center" style={{ paddingLeft: u(14) }}>
        <Img src={icon} w={iconW} style={off ? { filter: 'grayscale(1)', opacity: 0.45 } : undefined} />
        <span className="flex-1 text-center" style={{ fontSize: u(fontSize), lineHeight: 1, paddingRight: u(iconW * 0.55), ...(off ? { color: 'var(--c-FBF7F1,#FBF7F1)', WebkitTextStroke: `${u(5)} ${T.stroke}`, paintOrder: 'stroke fill' } : outlined(T.stroke, 5)) }}>{label}</span>
        {sparkle && <Sparkle size={22} color="rgba(255,255,255,.75)" style={{ right: u(12), top: '50%', marginTop: u(-11) }} />}
      </span>
    </Slab>
  )
}
