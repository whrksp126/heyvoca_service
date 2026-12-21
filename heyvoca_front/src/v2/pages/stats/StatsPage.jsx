import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import usePress from '../../components/usePress'
import { useOverlay } from '../../overlay'
import Backdrop from '../home/Backdrop'
import { INK, Slab, outlined } from '../home/HomeParts'
import { u, UNIT_STYLE } from '../home/scale'
import { RoundBtn, IcBack } from '../common/TopBar'
import { SheetFrame } from '../common/Sheet'
import { useStats, statsPage } from '../../api/stats'
import { speakWord } from '../../lib/tts'
import icWeek from '../../assets/hv/profile/st_week@2x.webp'
import icWords from '../../assets/hv/profile/st_words@2x.webp'
import icAlarm from '../../assets/hv/home/alarm@2x.webp'
import icChart from '../../assets/hv/home/chart@2x.webp'
import icReview from '../../assets/hv/home/checklist@2x.webp'
import icNew from '../../assets/hv/home/book@2x.webp'
import icSpeaker from '../../assets/hv/dict/ic_speaker@2x.webp'
import heyRetry from '../../assets/hv/learn/guide_retry@2x.webp'
import { feel } from '../../lib/feel'

const CARD = 'var(--c-FFFBF0,#FFFBF0)'
const EDGE = 'var(--c-CDB89C,#CDB89C)'
const BASE = 'var(--c-EEDDC2,#EEDDC2)'
const HEAD = 'var(--c-FCEDCE,#FCEDCE)'
const LINE = 'var(--c-EFE5D6,#EFE5D6)'
const SUB = 'var(--c-8C7466,#8C7466)'
const ORANGE = 'var(--c-F08A4B,#F08A4B)'
const WD = ['월', '화', '수', '목', '금', '토', '일']

const Img = ({ src, w, style, className = '' }) => (
  <img src={src} alt="" draggable={false} className={`pointer-events-none select-none object-contain ${className}`} style={{ width: u(w), ...style }} />
)

/* ---------------- 날짜·숫자 ---------------- */

const dayOf = (ago) => { const d = new Date(); d.setDate(d.getDate() - ago); return d }
const md = (d) => `${d.getMonth() + 1}.${d.getDate()}`
const wd = (d) => WD[(d.getDay() + 6) % 7]
const dayLabel = (ago) => (ago === 0 ? '오늘' : ago === 1 ? '어제' : `${md(dayOf(ago))} (${wd(dayOf(ago))})`)
const mins = (m) => (m >= 60 ? `${Math.floor(m / 60)}시간 ${m % 60 ? `${m % 60}분` : ''}`.trim() : `${m}분`)
const mmss = (s) => (s >= 60 ? `${Math.floor(s / 60)}분 ${s % 60}초` : `${s}초`)
const weekStart = () => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d }
const todayIdx = () => (new Date().getDay() + 6) % 7

const speak = (w) => speakWord(typeof w === 'object' ? w : { word: w })

/** 통계 데이터 — 시트·풀시트도 같은 쿼리 캐시를 읽는다(오버레이는 다른 트리라 props 대신) */
const ZERO = { min: 0, words: 0, sessions: 0 }
const EMPTY = { week: { days: Array(7).fill(ZERO), last: ZERO }, sessions: [], weak: { items: [], total: 0 }, mastered: { items: [], total: 0 }, studied: { items: [], total: 0 } }
const useD = () => ({ ...EMPTY, ...(useStats().data || {}) })

/* ---------------- 공용 조각 ---------------- */

/** 크림 판 — 설정·프로필과 같은 두께층 */
function Panel({ children, style }) {
  return (
    <div className="relative" style={{ paddingBottom: u(4), ...style }}>
      <div aria-hidden className="absolute inset-x-0 bottom-0" style={{ top: u(4), borderRadius: u(18), background: BASE, border: `${u(2)} solid ${EDGE}` }} />
      <div className="relative overflow-hidden" style={{ borderRadius: u(18), background: CARD, border: `${u(2)} solid ${EDGE}` }}>{children}</div>
    </div>
  )
}

function SectionHead({ title, icon, right }) {
  return (
    <div className="flex items-center justify-between" style={{ height: u(40), padding: `0 ${u(14)}`, background: HEAD, borderBottom: `${u(1.5)} solid var(--c-E6DCC9,#E6DCC9)` }}>
      <span className="flex items-center" style={{ gap: u(6), fontSize: u(17), color: INK }}>{icon && <Img src={icon} w={24} />}{title}</span>
      {right}
    </div>
  )
}

const Chevron = ({ color = 'var(--c-B29C88,#B29C88)' }) => (
  <svg viewBox="0 0 8 14" aria-hidden style={{ width: u(7), height: u(12) }}><path d="M1.5 1.5 L6.5 7 L1.5 12.5" stroke={color} strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
)

/** 누르면 살짝 어두워지는 줄 */
function PressRow({ onPress, children, style, label }) {
  const { pressed, handlers } = usePress(onPress, { minMs: 70 })
  return (
    <button type="button" aria-label={label} {...handlers} className="relative flex w-full select-none touch-manipulation items-center text-left"
      style={{ background: pressed ? 'rgba(180,150,110,.12)' : 'transparent', ...style }}>
      {children}
    </button>
  )
}

/** 판 아래쪽 '더 보기' 글자 버튼 */
function MoreLink({ label, onPress }) {
  const { pressed, handlers } = usePress(onPress, { minMs: 70 })
  return (
    <button type="button" aria-label={label} {...handlers} className="flex w-full select-none items-center justify-center"
      style={{ height: u(42), gap: u(6), borderTop: `${u(1.5)} solid ${LINE}`, background: pressed ? 'rgba(180,150,110,.12)' : 'transparent', fontSize: u(15), color: 'var(--c-7A6253,#7A6253)' }}>
      {label}<Chevron color="var(--c-7A6253,#7A6253)" />
    </button>
  )
}

const BADGE = {
  weak: { label: '취약', bg: 'var(--c-FFE3DE,#FFE3DE)', edge: 'var(--c-F0A99C,#F0A99C)', ink: 'var(--c-C24A3A,#C24A3A)' },
  master: { label: '완벽 암기', bg: 'var(--c-FFF1C7,#FFF1C7)', edge: 'var(--c-EEC562,#EEC562)', ink: 'var(--c-A96B0C,#A96B0C)' },
  hint: { label: '힌트 도움', bg: 'var(--c-E1F3F4,#E1F3F4)', edge: 'var(--c-9FD3D6,#9FD3D6)', ink: 'var(--c-2F7F84,#2F7F84)' },
  learned: { label: '새로 배움', bg: 'var(--c-E3F4E6,#E3F4E6)', edge: 'var(--c-A6D5AE,#A6D5AE)', ink: 'var(--c-3F7F48,#3F7F48)' },
  known: { label: '이미 알아요', bg: 'var(--c-FFF1C7,#FFF1C7)', edge: 'var(--c-EEC562,#EEC562)', ink: 'var(--c-A96B0C,#A96B0C)' },
}
function Badge({ kind }) {
  const b = BADGE[kind]
  return (
    <span className="hv-body shrink-0 whitespace-nowrap" style={{ fontSize: u(12), padding: `${u(3)} ${u(8)}`, borderRadius: u(9), background: b.bg, border: `${u(1.6)} solid ${b.edge}`, color: b.ink, fontWeight: 700 }}>{b.label}</span>
  )
}

/** 큰 주 버튼(주황) */
function MainBtn({ label, onPress, w = '100%', h = 52, tone = 'orange' }) {
  const T = tone === 'mint'
    ? { face: 'var(--c-9ED9C2,#9ED9C2)', edge: 'var(--c-5FA88E,#5FA88E)', base: 'var(--c-7EC2A9,#7EC2A9)', stroke: 'var(--c-4C9479,#4C9479)' }
    : { face: 'var(--c-FD9F76,#FD9F76)', edge: 'var(--c-D17552,#D17552)', base: 'var(--c-E98660,#E98660)', stroke: 'var(--c-C9663F,#C9663F)' }
  return (
    <Slab label={label} face={T.face} edge={T.edge} base={T.base} depth={5} radius={16} onPress={onPress} style={{ width: w, height: u(h) }}>
      <span className="flex h-full items-center justify-center" style={{ fontSize: u(19), ...outlined(T.stroke, 4.2) }}>{label}</span>
    </Slab>
  )
}

/** 풀시트 목록 화면 틀 — 배경 · 뒤로 · 제목 · (아래 고정) */
function ListPage({ title, close, children, footer }) {
  return (
    <div className="relative flex h-[100dvh] w-full flex-col overflow-hidden font-hv" style={{ ...UNIT_STYLE, background: 'var(--hv-page)', color: INK }}>
      <Backdrop />
      <div className="relative mx-auto w-full shrink-0" style={{ maxWidth: u(560), padding: `calc(env(safe-area-inset-top) + ${u(56)}) ${u(23)} ${u(14)}` }}>
        <div className="relative flex items-center">
          <RoundBtn label="뒤로" onPress={close}><IcBack /></RoundBtn>
          <h1 className="absolute left-1/2 -translate-x-1/2" style={{ fontSize: u(22) }}>{title}</h1>
        </div>
      </div>
      <div className="relative min-h-0 flex-1 overflow-y-auto" style={{ scrollbarWidth: 'none' }}>
        <div className="mx-auto" style={{ width: u(343), paddingBottom: u(20) }}>{children}</div>
      </div>
      {footer && <div className="relative mx-auto shrink-0" style={{ width: u(343), padding: `${u(8)} 0 calc(env(safe-area-inset-bottom) + ${u(20)})` }}>{footer}</div>}
    </div>
  )
}

/* ---------------- 1. 이번 주 학습 ---------------- */

// 오늘 이후 요일은 비운다(샘플 데이터가 7일 다 있어도)
const weekDays = (W) => W.days.map((d, i) => (i > todayIdx() ? { min: 0, words: 0, sessions: 0, future: true } : d))
const weekSum = (W) => weekDays(W).reduce((a, d) => ({ min: a.min + d.min, words: a.words + d.words, sessions: a.sessions + d.sessions }), { min: 0, words: 0, sessions: 0 })

function Delta({ now, last, unit }) {
  const d = now - last
  // 주 중간엔 지난주보다 적은 게 당연하다 — 늘었을 때만 화살표로 칭찬하고, 아니면 지난주 값을 담담히
  if (d <= 0) return <span className="hv-body" style={{ fontSize: u(11.5), color: SUB }}>지난주 {last}{unit}</span>
  const up = d > 0
  return (
    <span className="hv-body flex items-center" style={{ gap: u(2), fontSize: u(11.5), color: up ? 'var(--c-3F8F4E,#3F8F4E)' : 'var(--c-B7563F,#B7563F)', fontWeight: 700 }}>
      <svg viewBox="0 0 10 10" aria-hidden style={{ width: u(8), height: u(8), transform: up ? 'none' : 'rotate(180deg)' }}><path d="M5 1 L9 8 H1 Z" fill="currentColor" /></svg>
      지난주보다 {Math.abs(d)}
    </span>
  )
}

function WeekTile({ icon, label, value, unit, now, last }) {
  return (
    <div className="flex flex-1 flex-col items-center" style={{ padding: `${u(10)} 0 ${u(9)}`, borderRadius: u(14), background: 'var(--c-FFFDF8,#FFFDF8)', border: `${u(1.6)} solid var(--c-E8DCC8,#E8DCC8)` }}>
      <span className="flex items-center" style={{ gap: u(4), fontSize: u(13), color: SUB }}><Img src={icon} w={20} />{label}</span>
      <span style={{ marginTop: u(4), fontSize: u(23), lineHeight: 1.1, color: INK }}>{value}<span style={{ fontSize: u(14), marginLeft: u(1) }}>{unit}</span></span>
      <span style={{ marginTop: u(3) }}><Delta now={now} last={last} unit={unit} /></span>
    </div>
  )
}

/** 요일 막대 — 학습 시간(분). 오늘은 진한 주황, 쉰 날은 점만 */
function WeekBars({ days }) {
  const max = Math.max(...days.map((d) => d.min), 1)
  const t = todayIdx()
  return (
    <div className="flex items-end justify-between" style={{ height: u(96), padding: `0 ${u(6)}` }} role="img" aria-label={`요일별 학습 시간: ${days.map((d, i) => `${WD[i]} ${d.min}분`).join(', ')}`}>
      {days.map((d, i) => {
        const h = d.min ? Math.max(10, (d.min / max) * 58) : 0
        const today = i === t
        const future = i > t
        return (
          <div key={i} className="flex flex-col items-center" style={{ width: u(34) }}>
            <span className="hv-body" style={{ fontSize: u(11), color: d.min ? 'var(--c-7A6253,#7A6253)' : 'transparent', marginBottom: u(3) }}>{d.min}분</span>
            {d.min
              ? <motion.span className="block w-full" initial={{ height: 0 }} animate={{ height: u(h) }} transition={{ delay: 0.1 + i * 0.05, type: 'spring', damping: 16, stiffness: 220 }}
                  style={{ borderRadius: `${u(8)} ${u(8)} ${u(4)} ${u(4)}`, background: today ? ORANGE : 'var(--c-FDC9A6,#FDC9A6)', border: `${u(1.6)} solid ${today ? 'var(--c-D06A2F,#D06A2F)' : 'var(--c-EBA57B,#EBA57B)'}` }} />
              : <span className="block rounded-full" style={{ width: u(7), height: u(7), marginBottom: u(2), background: future ? 'var(--c-EFE6D8,#EFE6D8)' : 'var(--c-E3D3BC,#E3D3BC)' }} />}
            <span className="flex items-center justify-center rounded-full" style={{ marginTop: u(5), width: u(24), height: u(20), fontSize: u(12.5), background: today ? 'var(--c-7A5240,#7A5240)' : 'transparent', color: today ? 'var(--hv-on-dark)' : SUB }}>{WD[i]}</span>
          </div>
        )
      })}
    </div>
  )
}

function WeekPanel({ onOpen }) {
  const W = useD().week
  const s = weekSum(W)
  const st = weekStart()
  const en = new Date(st); en.setDate(st.getDate() + 6)
  return (
    <Panel style={{ width: u(343) }}>
      <PressRow onPress={onOpen} label="이번 주 학습 자세히" style={{ display: 'block' }}>
        <SectionHead title="이번 주 학습" icon={icWeek}
          right={<span className="hv-body flex items-center" style={{ gap: u(6), fontSize: u(13), color: SUB }}>{md(st)} ~ {md(en)}<Chevron /></span>} />
        <div className="flex" style={{ gap: u(8), padding: `${u(12)} ${u(12)} ${u(4)}` }}>
          <WeekTile icon={icReview} label="학습 횟수" value={s.sessions} unit="회" now={s.sessions} last={W.last.sessions} />
          <WeekTile icon={icWords} label="학습 단어" value={s.words} unit="개" now={s.words} last={W.last.words} />
          <WeekTile icon={icAlarm} label="학습 시간" value={s.min} unit="분" now={s.min} last={W.last.min} />
        </div>
        <div style={{ padding: `${u(6)} ${u(8)} ${u(10)}` }}><WeekBars days={weekDays(W)} /></div>
      </PressRow>
    </Panel>
  )
}

function WeekSheet({ close }) {
  const W = useD().week
  const s = weekSum(W)
  const st = weekStart()
  const t = todayIdx()
  const rows = [['학습 횟수', s.sessions, W.last.sessions, '회'], ['학습 단어', s.words, W.last.words, '개'], ['학습 시간', s.min, W.last.min, '분']]
  return (
    <SheetFrame title="이번 주 학습" close={close}>
      <div className="flex" style={{ gap: u(8) }}>
        {rows.map(([label, now, last, unit]) => (
          <div key={label} className="flex flex-1 flex-col items-center" style={{ padding: `${u(10)} 0`, borderRadius: u(14), background: 'var(--c-FFFDF8,#FFFDF8)', border: `${u(1.6)} solid var(--c-E8DCC8,#E8DCC8)` }}>
            <span className="hv-body" style={{ fontSize: u(12.5), color: SUB }}>{label}</span>
            <span style={{ fontSize: u(22), color: INK }}>{now}<span style={{ fontSize: u(13) }}>{unit}</span></span>
            <span className="hv-body" style={{ fontSize: u(11.5), color: SUB }}>지난주 {last}{unit}</span>
          </div>
        ))}
      </div>
      <p style={{ marginTop: u(16), marginBottom: u(4), fontSize: u(15) }}>요일별 기록</p>
      {weekDays(W).map((d, i) => {
        const date = new Date(st); date.setDate(st.getDate() + i)
        const future = i > t
        return (
          <div key={i} className="flex items-center" style={{ minHeight: u(44), gap: u(10), borderTop: i ? `${u(1.2)} solid ${LINE}` : 'none' }}>
            <span className="flex items-center justify-center rounded-full" style={{ width: u(28), height: u(28), fontSize: u(13), background: i === t ? 'var(--c-7A5240,#7A5240)' : 'var(--c-F3E6D2,#F3E6D2)', color: i === t ? 'var(--hv-on-dark)' : 'var(--c-7A6253,#7A6253)' }}>{WD[i]}</span>
            <span className="hv-body" style={{ width: u(44), fontSize: u(13), color: SUB }}>{md(date)}</span>
            {d.sessions
              ? <span className="hv-body flex-1" style={{ fontSize: u(14), color: INK }}>{d.sessions}회 · 단어 {d.words}개 · {mins(d.min)}</span>
              : <span className="hv-body flex-1" style={{ fontSize: u(14), color: 'var(--c-B9A898,#B9A898)' }}>{future ? '아직이에요' : '쉬었어요'}</span>}
          </div>
        )
      })}
    </SheetFrame>
  )
}

/* ---------------- 2. 단어 돌아보기(취약 · 잘 외운 단어) ---------------- */

const TAB_ON = { weak: 'var(--c-7A5240,#7A5240)', mastered: 'var(--c-5E9E4E,#5E9E4E)', studied: 'var(--c-C77A3A,#C77A3A)' }
function Tabs({ tab, setTab }) {
  const { weak: WEAK, mastered: MASTER, studied: STUD } = useD()
  const T = [['weak', '취약 단어', WEAK.total], ['mastered', '잘 외운 단어', MASTER.total], ['studied', '학습한 단어', STUD.total]]
  return (
    <div className="flex" style={{ gap: u(6), padding: `${u(10)} ${u(12)} ${u(4)}` }}>
      {T.map(([k, label, n]) => {
        const on = tab === k
        return (
          <button key={k} type="button" aria-label={label} onClick={() => { feel.tab(); setTab(k) }} className="flex min-w-0 flex-1 flex-col items-center justify-center"
            style={{ height: u(46), gap: u(2), borderRadius: u(12), background: on ? TAB_ON[k] : 'var(--c-F6EEE2,#F6EEE2)', border: `${u(1.5)} solid ${on ? TAB_ON[k] : 'var(--c-E6D8C2,#E6D8C2)'}`, color: on ? 'var(--hv-on-dark)' : 'var(--c-7A6253,#7A6253)' }}>
            <span className="whitespace-nowrap" style={{ fontSize: u(14), lineHeight: 1 }}>{label}</span>
            <span className="hv-body tabular-nums" style={{ fontSize: u(11.5), lineHeight: 1, opacity: on ? 0.9 : 0.75 }}>{n}개</span>
          </button>
        )
      })}
    </div>
  )
}

/** 틀린 횟수 동그라미 — 많을수록 진한 빨강 */
function MissDot({ n }) {
  const T = n >= 4 ? ['var(--c-FFD9D2,#FFD9D2)', 'var(--c-E58C7C,#E58C7C)', 'var(--c-B8432F,#B8432F)'] : n >= 2 ? ['var(--c-FFE7DF,#FFE7DF)', 'var(--c-F0B3A4,#F0B3A4)', 'var(--c-C25A45,#C25A45)'] : ['var(--c-FFF0EA,#FFF0EA)', 'var(--c-F3CDBF,#F3CDBF)', 'var(--c-C87763,#C87763)']
  return (
    <span className="flex shrink-0 flex-col items-center justify-center rounded-full" style={{ width: u(38), height: u(38), background: T[0], border: `${u(1.8)} solid ${T[1]}` }}>
      <span style={{ fontSize: u(15), lineHeight: 1, color: T[2] }}>{n}</span>
      <span className="hv-body" style={{ fontSize: u(8.5), lineHeight: 1.1, color: T[2] }}>번 틀림</span>
    </span>
  )
}

function WeakRow({ it, onPress, last }) {
  return (
    <PressRow onPress={onPress} label={it.word} style={{ minHeight: u(60), gap: u(12), padding: `${u(8)} ${u(14)}`, borderBottom: last ? 'none' : `${u(1.2)} solid ${LINE}` }}>
      <MissDot n={it.wrong} />
      <span className="min-w-0 flex-1">
        <span className="block truncate" style={{ fontSize: u(17), lineHeight: 1.2, color: INK }}>{it.word}</span>
        <span className="hv-body block truncate" style={{ marginTop: u(2), fontSize: u(13), color: SUB }}>{it.meaning}</span>
      </span>
      <span className="hv-body shrink-0" style={{ fontSize: u(12), color: 'var(--c-A8927F,#A8927F)' }}>{dayLabel(it.lastAgo)}</span>
      <Chevron />
    </PressRow>
  )
}

/** 연속 정답 동그라미 — 초록 */
function RunDot({ n }) {
  return (
    <span className="flex shrink-0 flex-col items-center justify-center rounded-full" style={{ width: u(38), height: u(38), background: 'var(--c-E6F4DF,#E6F4DF)', border: `${u(1.8)} solid var(--c-9FCF8E,#9FCF8E)` }}>
      <span style={{ fontSize: u(15), lineHeight: 1, color: 'var(--c-3F7F35,#3F7F35)' }}>{n}</span>
      <span className="hv-body" style={{ fontSize: u(8.5), lineHeight: 1.1, color: 'var(--c-3F7F35,#3F7F35)' }}>연속 정답</span>
    </span>
  )
}

function MasterRow({ it, onPress, last }) {
  return (
    <PressRow onPress={onPress} label={it.word} style={{ minHeight: u(60), gap: u(12), padding: `${u(8)} ${u(14)}`, borderBottom: last ? 'none' : `${u(1.2)} solid ${LINE}` }}>
      <RunDot n={it.run} />
      <span className="min-w-0 flex-1">
        <span className="block truncate" style={{ fontSize: u(17), lineHeight: 1.2, color: INK }}>{it.word}</span>
        <span className="hv-body block truncate" style={{ marginTop: u(2), fontSize: u(13), color: SUB }}>{it.meaning}</span>
      </span>
      <Badge kind="master" />
      <Chevron />
    </PressRow>
  )
}

/** 정답률 동그라미 — 학습한 단어 */
function RateDot({ seen, right }) {
  const r = seen ? Math.round((right / seen) * 100) : 0
  const T = r >= 80 ? ['var(--c-E6F4DF,#E6F4DF)', 'var(--c-9FCF8E,#9FCF8E)', 'var(--c-3F7F35,#3F7F35)'] : r >= 50 ? ['var(--c-FFF3DC,#FFF3DC)', 'var(--c-F0CF8A,#F0CF8A)', 'var(--c-A0701E,#A0701E)'] : ['var(--c-FFF0EA,#FFF0EA)', 'var(--c-F3CDBF,#F3CDBF)', 'var(--c-C25A45,#C25A45)']
  return (
    <span className="flex shrink-0 flex-col items-center justify-center rounded-full" style={{ width: u(38), height: u(38), background: T[0], border: `${u(1.8)} solid ${T[1]}` }}>
      <span style={{ fontSize: u(13.5), lineHeight: 1, color: T[2] }}>{r}%</span>
      <span className="hv-body" style={{ fontSize: u(8.5), lineHeight: 1.1, color: T[2] }}>정답률</span>
    </span>
  )
}

function StudiedRow({ it, onPress, last }) {
  return (
    <PressRow onPress={onPress} label={it.word} style={{ minHeight: u(60), gap: u(12), padding: `${u(8)} ${u(14)}`, borderBottom: last ? 'none' : `${u(1.2)} solid ${LINE}` }}>
      <RateDot seen={it.seen} right={it.right} />
      <span className="min-w-0 flex-1">
        <span className="block truncate" style={{ fontSize: u(17), lineHeight: 1.2, color: INK }}>{it.word}</span>
        <span className="hv-body block truncate" style={{ marginTop: u(2), fontSize: u(13), color: SUB }}>{it.meaning}</span>
      </span>
      <span className="hv-body shrink-0" style={{ fontSize: u(12), color: 'var(--c-A8927F,#A8927F)' }}>{dayLabel(it.lastAgo)}</span>
      <Chevron />
    </PressRow>
  )
}

function StudiedSheet({ it, close, onStudy }) {
  const rate = it.seen ? Math.round((it.right / it.seen) * 100) : 0
  return (
    <SheetFrame title="학습한 단어" close={close} footer={<MainBtn label="이 단어 복습하기" onPress={() => onStudy({ ids: [it.id] })} />}>
      <div className="flex items-center" style={{ gap: u(10), padding: `${u(4)} 0 ${u(12)}` }}>
        <div className="min-w-0 flex-1">
          <p style={{ fontSize: u(32), lineHeight: 1.1 }}>{it.word}</p>
          <p className="flex items-center" style={{ marginTop: u(8), gap: u(8) }}>
            {it.pos && <span className="hv-body" style={{ padding: `${u(2)} ${u(8)}`, borderRadius: u(7), background: 'var(--c-F3E6D2,#F3E6D2)', border: `${u(1.2)} solid var(--c-E6D5BC,#E6D5BC)`, fontSize: u(12.5), color: 'var(--c-7A6253,#7A6253)' }}>{it.pos}</span>}
            <span style={{ fontSize: u(18) }}>{it.meaning}</span>
          </p>
        </div>
        <RoundBtn label="발음 듣기" size={46} onPress={() => speak(it)}><Img src={icSpeaker} w={26} /></RoundBtn>
      </div>
      <div className="flex" style={{ gap: u(8) }}>
        {[['만난 횟수', `${it.seen}번`], ['맞힌 횟수', `${it.right}번`], ['정답률', `${rate}%`]].map(([l, v]) => (
          <div key={l} className="flex flex-1 flex-col items-center" style={{ padding: `${u(9)} 0`, borderRadius: u(14), background: 'var(--c-FFFDF8,#FFFDF8)', border: `${u(1.6)} solid var(--c-E8DCC8,#E8DCC8)` }}>
            <span className="hv-body" style={{ fontSize: u(12.5), color: SUB }}>{l}</span>
            <span style={{ fontSize: u(21), color: INK }}>{v}</span>
          </div>
        ))}
      </div>
      <p className="hv-body text-center" style={{ marginTop: u(14), fontSize: u(14), color: SUB }}>마지막으로 본 날 · {dayLabel(it.lastAgo)}</p>
    </SheetFrame>
  )
}

/** 목록이 비었을 때 한 줄 */
function EmptyRow({ text }) {
  return <p className="hv-body text-center break-keep" style={{ padding: `${u(18)} ${u(16)}`, fontSize: u(13.5), lineHeight: 1.5, color: 'var(--c-A8927F,#A8927F)' }}>{text}</p>
}
const EMPTY_TEXT = { weak: '아직 자주 틀린 단어가 없어요.\n학습하다 틀린 단어가 여기 모여요.', mastered: '아직 잘 외운 단어가 없어요.\n세 번 연속으로 맞힌 단어가 여기 모여요.', studied: '아직 학습한 단어가 없어요.\n단어 학습을 시작해 봐요!' }
const TAB_DESC = { weak: '자주 틀린 단어부터 보여 줘요.', mastered: '최근 세 번 이상 연속으로 맞힌 단어예요. 잘하고 있어요!', studied: '지금까지 공부한 단어 전부예요. 최근에 본 순서예요.' }

function ReviewPanel({ onWeak, onMaster, onStudied, onAll, onStudy }) {
  const D = useD()
  const [tab, setTab] = useState('weak')
  const weak = tab === 'weak'
  const list = D[tab].items
  return (
    <div className="relative" style={{ width: u(343) }}>
      {/* 물 주는 토끼 — 판 오른쪽 위에 걸터앉기 */}
      <Img src={heyRetry} w={70} className="absolute z-[2]" style={{ right: u(8), top: u(-60) }} />
      <Panel>
        <SectionHead title="단어 돌아보기" icon={icChart} />
        <Tabs tab={tab} setTab={setTab} />
        <p className="hv-body" style={{ padding: `${u(4)} ${u(16)} ${u(2)}`, fontSize: u(12.5), color: SUB }}>{TAB_DESC[tab]}</p>
        <div>
          {!list.length && <div className="whitespace-pre-line"><EmptyRow text={EMPTY_TEXT[tab]} /></div>}
          <WordRows tab={tab} items={list.slice(0, 4)} onWeak={onWeak} onMaster={onMaster} onStudied={onStudied} />
        </div>
        {weak && !!list.length && (
          <div style={{ padding: `${u(6)} ${u(12)} ${u(12)}` }}>
            <MainBtn label="취약 단어 복습하기" onPress={() => onStudy('weak')} />
          </div>
        )}
        {D[tab].total > 4 && <MoreLink label={`전체 ${D[tab].total}개 보기`} onPress={() => onAll(tab)} />}
      </Panel>
    </div>
  )
}

function WordRows({ tab, items, onWeak, onMaster, onStudied }) {
  return items.map((it, i, a) => {
    const k = it.id ?? it.word
    const last = i === a.length - 1
    if (tab === 'weak') return <WeakRow key={k} it={it} last={last} onPress={() => onWeak(it)} />
    if (tab === 'mastered') return <MasterRow key={k} it={it} last={last} onPress={() => onMaster(it)} />
    return <StudiedRow key={k} it={it} last={last} onPress={() => onStudied(it)} />
  })
}

function WeakSheet({ it, close, onStudy }) {
  const rate = Math.round(((it.seen - it.wrong) / it.seen) * 100)
  return (
    <SheetFrame title="취약 단어" close={close} footer={<MainBtn label="이 단어 복습하기" onPress={() => onStudy({ ids: [it.id] })} />}>
      <div className="flex items-center" style={{ gap: u(10), padding: `${u(4)} 0 ${u(12)}` }}>
        <div className="min-w-0 flex-1">
          <p style={{ fontSize: u(32), lineHeight: 1.1 }}>{it.word}</p>
          <p className="flex items-center" style={{ marginTop: u(8), gap: u(8) }}>
            <span className="hv-body" style={{ padding: `${u(2)} ${u(8)}`, borderRadius: u(7), background: 'var(--c-F3E6D2,#F3E6D2)', border: `${u(1.2)} solid var(--c-E6D5BC,#E6D5BC)`, fontSize: u(12.5), color: 'var(--c-7A6253,#7A6253)' }}>{it.pos}</span>
            <span style={{ fontSize: u(18) }}>{it.meaning}</span>
          </p>
        </div>
        <RoundBtn label="발음 듣기" size={46} onPress={() => speak(it)}><Img src={icSpeaker} w={26} /></RoundBtn>
      </div>
      <div className="flex" style={{ gap: u(8) }}>
        {[['만난 횟수', `${it.seen}번`], ['틀린 횟수', `${it.wrong}번`], ['정답률', `${rate}%`]].map(([l, v], i) => (
          <div key={l} className="flex flex-1 flex-col items-center" style={{ padding: `${u(9)} 0`, borderRadius: u(14), background: i === 1 ? 'var(--c-FFF0EB,#FFF0EB)' : 'var(--c-FFFDF8,#FFFDF8)', border: `${u(1.6)} solid ${i === 1 ? 'var(--c-F3C2B4,#F3C2B4)' : 'var(--c-E8DCC8,#E8DCC8)'}` }}>
            <span className="hv-body" style={{ fontSize: u(12.5), color: SUB }}>{l}</span>
            <span style={{ fontSize: u(21), color: i === 1 ? 'var(--c-B8432F,#B8432F)' : INK }}>{v}</span>
          </div>
        ))}
      </div>
      <p style={{ marginTop: u(16), fontSize: u(15) }}>틀린 날</p>
      <div className="flex flex-wrap" style={{ marginTop: u(8), gap: u(6) }}>
        {it.history.map((ago) => (
          <span key={ago} className="hv-body" style={{ padding: `${u(4)} ${u(10)}`, borderRadius: u(10), background: 'var(--c-FFF0EB,#FFF0EB)', border: `${u(1.4)} solid var(--c-F3C2B4,#F3C2B4)`, fontSize: u(13), color: 'var(--c-A4503C,#A4503C)' }}>{dayLabel(ago)}</span>
        ))}
      </div>
    </SheetFrame>
  )
}

function MasterSheet({ it, close }) {
  const rate = Math.round((it.right / it.seen) * 100)
  return (
    <SheetFrame title="잘 외운 단어" close={close}>
      <div className="flex items-center" style={{ gap: u(10), padding: `${u(4)} 0 ${u(12)}` }}>
        <div className="min-w-0 flex-1">
          <p style={{ fontSize: u(32), lineHeight: 1.1 }}>{it.word}</p>
          <p className="flex items-center" style={{ marginTop: u(8), gap: u(8) }}>
            {it.pos && <span className="hv-body" style={{ padding: `${u(2)} ${u(8)}`, borderRadius: u(7), background: 'var(--c-F3E6D2,#F3E6D2)', border: `${u(1.2)} solid var(--c-E6D5BC,#E6D5BC)`, fontSize: u(12.5), color: 'var(--c-7A6253,#7A6253)' }}>{it.pos}</span>}
            <span style={{ fontSize: u(18) }}>{it.meaning}</span>
          </p>
        </div>
        <RoundBtn label="발음 듣기" size={46} onPress={() => speak(it)}><Img src={icSpeaker} w={26} /></RoundBtn>
      </div>
      <div className="flex" style={{ gap: u(8) }}>
        {[['만난 횟수', `${it.seen}번`], ['연속 정답', `${it.run}번`], ['정답률', `${rate}%`]].map(([l, v], i) => (
          <div key={l} className="flex flex-1 flex-col items-center" style={{ padding: `${u(9)} 0`, borderRadius: u(14), background: i === 1 ? 'var(--c-EEF7E9,#EEF7E9)' : 'var(--c-FFFDF8,#FFFDF8)', border: `${u(1.6)} solid ${i === 1 ? 'var(--c-B9DAAE,#B9DAAE)' : 'var(--c-E8DCC8,#E8DCC8)'}` }}>
            <span className="hv-body" style={{ fontSize: u(12.5), color: SUB }}>{l}</span>
            <span style={{ fontSize: u(21), color: i === 1 ? 'var(--c-3F7F35,#3F7F35)' : INK }}>{v}</span>
          </div>
        ))}
      </div>
      <p className="hv-body break-keep text-center" style={{ marginTop: u(14), fontSize: u(14), lineHeight: 1.55, color: SUB }}>
        {dayLabel(it.lastAgo)}에도 맞혔어요. 이 단어는 오래 기억에 남을 거예요!
      </p>
    </SheetFrame>
  )
}

function ReviewListPage({ tab: tab0, close, onWeak, onMaster, onStudied, onStudy }) {
  const [tab, setTab] = useState(tab0)
  const weak = tab === 'weak'
  const D = useD()
  // 첫 쪽은 통계 응답에 들어 있고, '더 보기'는 다음 쪽을 불러 이어 붙인다
  const [pages, setPages] = useState({ weak: null, mastered: null, studied: null })
  const cur = pages[tab] || { items: D[tab].items, page: 0, more: D[tab].more ?? D[tab].total > D[tab].items.length }
  const items = cur.items
  const total = D[tab].total
  const [busy, setBusy] = useState(false)
  const loadMore = async () => {
    if (busy) return
    setBusy(true)
    try {
      const r = await statsPage(tab, cur.page + 1)
      setPages((p) => ({ ...p, [tab]: { items: [...items, ...(r?.items || [])], page: cur.page + 1, more: !!r?.more } }))
    } catch { /* 그대로 둔다 */ }
    setBusy(false)
  }
  return (
    <ListPage title="단어 돌아보기" close={close} footer={weak ? <MainBtn label="취약 단어 복습하기" onPress={() => onStudy('weak')} /> : null}>
      <Panel>
        <Tabs tab={tab} setTab={setTab} />
        <div style={{ marginTop: u(6) }}>
          {!items.length && <div className="whitespace-pre-line"><EmptyRow text={EMPTY_TEXT[tab]} /></div>}
          <WordRows tab={tab} items={items} onWeak={onWeak} onMaster={onMaster} onStudied={onStudied} />
        </div>
        {cur.more && (
          <MoreLink label={busy ? '불러오는 중…' : `더 보기 (${items.length} / ${total})`} onPress={loadMore} />
        )}
      </Panel>
    </ListPage>
  )
}

/* ---------------- 3. 최근 기록 타임라인 ---------------- */

function summaryOf(s) {
  if (s.type === 'new') return `새 단어 ${s.learned}개${s.known ? ` · 이미 알던 ${s.known}개` : ''} · ${mmss(s.sec)}`
  return `${s.questions}문제 · 정답률 ${Math.round((s.correct / s.questions) * 100)}% · ${mmss(s.sec)}`
}

function TimelineRow({ s, onPress, first, last }) {
  const isNew = s.type === 'new'
  const perfect = !isNew && s.correct === s.questions
  return (
    <PressRow onPress={onPress} label={`${isNew ? '신규 단어 학습' : '단어 학습'} ${s.time}`} style={{ minHeight: u(64), gap: u(12), padding: `0 ${u(14)} 0 ${u(12)}` }}>
      {/* 세로 줄 + 마디 */}
      <span className="relative flex shrink-0 items-center justify-center self-stretch" style={{ width: u(36) }}>
        <span aria-hidden className="absolute" style={{ left: '50%', marginLeft: u(-1), width: u(2), top: first ? '50%' : 0, bottom: last ? '50%' : 0, background: 'var(--c-E3D3BC,#E3D3BC)' }} />
        <span className="relative flex items-center justify-center rounded-full" style={{ width: u(36), height: u(36), background: isNew ? 'var(--c-E3F4EC,#E3F4EC)' : 'var(--c-FFEDE0,#FFEDE0)', border: `${u(2)} solid ${isNew ? 'var(--c-9ED2BB,#9ED2BB)' : 'var(--c-F4B98F,#F4B98F)'}` }}>
          <Img src={isNew ? icNew : icReview} w={isNew ? 25 : 22} />
        </span>
      </span>
      <span className="min-w-0 flex-1" style={{ padding: `${u(9)} 0` }}>
        <span className="flex items-center" style={{ gap: u(6) }}>
          <span style={{ fontSize: u(16), color: INK }}>{isNew ? '신규 단어 학습' : '단어 학습'}</span>
          {perfect && <span className="hv-body" style={{ fontSize: u(11), padding: `${u(1)} ${u(6)}`, borderRadius: u(7), background: 'var(--c-FFF1C7,#FFF1C7)', border: `${u(1.3)} solid var(--c-EEC562,#EEC562)`, color: 'var(--c-A96B0C,#A96B0C)', fontWeight: 700 }}>만점</span>}
        </span>
        <span className="hv-body block truncate" style={{ marginTop: u(2), fontSize: u(13), color: SUB }}>{summaryOf(s)}</span>
      </span>
      <span className="hv-body shrink-0" style={{ fontSize: u(12.5), color: 'var(--c-A8927F,#A8927F)' }}>{s.time}</span>
      <Chevron />
    </PressRow>
  )
}

function Timeline({ sessions, onOpen }) {
  const groups = []
  sessions.forEach((s) => {
    const g = groups[groups.length - 1]
    if (g && g.ago === s.ago) g.items.push(s)
    else groups.push({ ago: s.ago, items: [s] })
  })
  return groups.map((g) => (
    <div key={g.ago}>
      <div className="flex items-center" style={{ padding: `${u(10)} ${u(14)} ${u(2)}`, gap: u(8) }}>
        <span style={{ fontSize: u(14), color: 'var(--c-7A6253,#7A6253)' }}>{dayLabel(g.ago)}</span>
        <span className="flex-1" style={{ height: u(1.5), background: LINE }} />
      </div>
      {g.items.map((s, i) => <TimelineRow key={s.id} s={s} first={i === 0} last={i === g.items.length - 1} onPress={() => onOpen(s)} />)}
    </div>
  ))
}

function TimelinePanel({ onOpen, onAll }) {
  const { sessions: SESSIONS } = useD()
  return (
    <Panel style={{ width: u(343) }}>
      <SectionHead title="최근 기록" icon={icReview} />
      <div style={{ paddingBottom: u(6) }}>
        {SESSIONS.length ? <Timeline sessions={SESSIONS.slice(0, 5)} onOpen={onOpen} /> : <div className="whitespace-pre-line"><EmptyRow text={'아직 학습 기록이 없어요.\n단어 학습을 마치면 여기 쌓여요.'} /></div>}
      </div>
      {SESSIONS.length > 5 && <MoreLink label="기록 더 보기" onPress={onAll} />}
    </Panel>
  )
}

function SessionSheet({ s, close }) {
  const isNew = s.type === 'new'
  const tiles = isNew
    ? [['새로 배운 단어', `${s.learned}개`], ['이미 알던 단어', `${s.known}개`], ['걸린 시간', mmss(s.sec)]]
    : [['맞힌 문제', `${s.correct} / ${s.questions}`], ['정답률', `${Math.round((s.correct / s.questions) * 100)}%`], ['걸린 시간', mmss(s.sec)]]
  return (
    <SheetFrame title={isNew ? '신규 단어 학습' : '단어 학습'} close={close}>
      <p className="hv-body text-center" style={{ marginTop: u(-6), marginBottom: u(10), fontSize: u(13), color: SUB }}>{dayLabel(s.ago)} {s.time}</p>
      <div className="flex" style={{ gap: u(8) }}>
        {tiles.map(([l, v]) => (
          <div key={l} className="flex flex-1 flex-col items-center" style={{ padding: `${u(9)} 0`, borderRadius: u(14), background: 'var(--c-FFFDF8,#FFFDF8)', border: `${u(1.6)} solid var(--c-E8DCC8,#E8DCC8)` }}>
            <span className="hv-body" style={{ fontSize: u(12), color: SUB }}>{l}</span>
            <span style={{ fontSize: u(19), color: INK }}>{v}</span>
          </div>
        ))}
      </div>
      <p style={{ marginTop: u(16), marginBottom: u(2), fontSize: u(15) }}>{isNew ? '배운 단어' : '만난 단어'}</p>
      {s.words.map((x, i) => (
        <div key={x.word + i} className="flex items-center" style={{ minHeight: u(54), gap: u(12), borderTop: i ? `${u(1.2)} solid ${LINE}` : 'none' }}>
          {!isNew && (
            <span className="flex shrink-0 items-center justify-center rounded-full" style={{ width: u(28), height: u(28), background: x.ok ? 'var(--c-E5F3DF,#E5F3DF)' : 'var(--c-FFE5E0,#FFE5E0)', border: `${u(2)} solid ${x.ok ? 'var(--c-9CCB8C,#9CCB8C)' : 'var(--c-EFA596,#EFA596)'}` }}>
              <svg viewBox="0 0 16 16" aria-hidden style={{ width: u(13), height: u(13) }}>
                {x.ok ? <path d="M3 8.5 L6.5 12 L13 4.5" stroke="var(--c-3F7F35,#3F7F35)" strokeWidth="2.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                  : <path d="M4 4 L12 12 M12 4 L4 12" stroke="var(--c-B4483A,#B4483A)" strokeWidth="2.8" strokeLinecap="round" />}
              </svg>
            </span>
          )}
          <span className="min-w-0 flex-1">
            <span className="block truncate" style={{ fontSize: u(16.5), lineHeight: 1.2 }}>{x.word}</span>
            <span className="hv-body block truncate" style={{ marginTop: u(2), fontSize: u(12.5), color: SUB }}>{x.meaning}</span>
          </span>
          {x.badge && <Badge kind={x.badge} />}
        </div>
      ))}
    </SheetFrame>
  )
}

/** 학습 기록 전체 — 20개씩 이어 불러온다 */
function AllSessionsPage({ close, onOpen }) {
  const first = useD().sessions
  const [st, setSt] = useState(null)
  const cur = st || { items: first, page: 0, more: first.length >= 20 }
  const [busy, setBusy] = useState(false)
  const loadMore = async () => {
    if (busy) return
    setBusy(true)
    try {
      const r = await statsPage('sessions', cur.page + 1)
      setSt({ items: [...cur.items, ...(r?.items || [])], page: cur.page + 1, more: !!r?.more })
    } catch { /* 그대로 */ }
    setBusy(false)
  }
  return (
    <ListPage title="학습 기록" close={close}>
      <Panel>
        <div style={{ paddingBottom: u(8) }}><Timeline sessions={cur.items} onOpen={onOpen} /></div>
        {cur.more && <MoreLink label={busy ? '불러오는 중…' : '기록 더 보기'} onPress={loadMore} />}
      </Panel>
    </ListPage>
  )
}

/* ---------------- 페이지 ---------------- */

/**
 * 보카 통계 — 홈 '보카 통계' 카드에서 여는 풀시트.
 * ① 이번 주 학습(횟수·단어·시간 + 요일 막대) ② 단어 돌아보기(취약/잘 외운 단어 앞 4개 + 취약 바로 복습) ③ 최근 기록 타임라인.
 * 모든 항목은 눌러서 자세히(바텀시트) · '전체 보기'는 풀시트.
 */
export default function StatsPage({ close }) {
  const ov = useOverlay()
  const navigate = useNavigate()
  // 학습 화면으로 — 열린 시트를 모두 닫은 뒤(뒤로가기 기록 정리) 이동
  // focus: 'weak' = 취약 단어 전체, { ids } = 그 단어만
  const study = (focus) => {
    const st = focus?.ids ? { ids: focus.ids } : focus === 'weak' ? { focus: 'weak' } : {}
    ov.closeAll()
    setTimeout(() => navigate('/v2/study?mode=review', { state: { fromHome: true, ...st } }), 260)
  }
  const sheet = (render, title) => ov.openSheet(({ close: c }) => render(c), { title, bare: true })
  const openWeek = () => sheet((c) => <WeekSheet close={c} />, '이번 주 학습')
  const openWeak = (it) => sheet((c) => <WeakSheet it={it} close={c} onStudy={study} />, '취약 단어')
  const openMaster = (it) => sheet((c) => <MasterSheet it={it} close={c} />, '잘 외운 단어')
  const openStudied = (it) => sheet((c) => <StudiedSheet it={it} close={c} onStudy={study} />, '학습한 단어')
  const openSession = (s) => sheet((c) => <SessionSheet s={s} close={c} />, '학습 기록')
  const openReviewAll = (tab) => ov.openFullSheet(({ close: c }) => <ReviewListPage tab={tab} close={c} onWeak={openWeak} onMaster={openMaster} onStudied={openStudied} onStudy={study} />, { title: '단어 돌아보기', bare: true })
  const openTimelineAll = () => ov.openFullSheet(({ close: c }) => <AllSessionsPage close={c} onOpen={openSession} />, { title: '학습 기록', bare: true })
  const { refetch } = useStats()
  useEffect(() => { refetch() }, []) // eslint-disable-line react-hooks/exhaustive-deps -- 열 때마다 최신으로

  return (
    <div className="relative flex h-[100dvh] w-full flex-col overflow-hidden font-hv" style={{ ...UNIT_STYLE, background: 'var(--hv-page)', color: INK }}>
      <Backdrop />
      {/* 머리글 — 고정, 아래 내용만 스크롤 */}
      <div className="relative mx-auto w-full shrink-0" style={{ maxWidth: u(560), padding: `calc(env(safe-area-inset-top) + ${u(56)}) ${u(23)} ${u(6)}` }}>
        <div className="relative flex items-center">
          <RoundBtn label="뒤로" onPress={close}><IcBack /></RoundBtn>
          <h1 className="absolute left-1/2 -translate-x-1/2" style={{ fontSize: u(22) }}>보카 통계</h1>
        </div>
      </div>
      <div className="relative min-h-0 w-full flex-1 overflow-y-auto overflow-x-hidden">
        <div className="mx-auto flex flex-col items-center" style={{ paddingTop: u(14), paddingBottom: `calc(env(safe-area-inset-bottom) + ${u(28)})` }}>
          <WeekPanel onOpen={openWeek} />
          <div style={{ marginTop: u(58) }}><ReviewPanel onWeak={openWeak} onMaster={openMaster} onStudied={openStudied} onAll={openReviewAll} onStudy={study} /></div>
          <div style={{ marginTop: u(16) }}><TimelinePanel onOpen={openSession} onAll={openTimelineAll} /></div>
        </div>
      </div>
    </div>
  )
}
