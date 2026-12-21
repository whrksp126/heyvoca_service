import { useState } from 'react'
import usePress from '../../components/usePress'
import { useOverlay } from '../../overlay'
import { useProfile, saveMotto } from '../../api'
import { saveNickname } from '../../api/profile'
import { SheetFrame } from '../common/Sheet'
import Backdrop from '../home/Backdrop'
import { INK, Slab, outlined } from '../home/HomeParts'
import { u, UNIT_STYLE } from '../home/scale'
import { RoundBtn, IcBack } from '../common/TopBar'
import AvatarSheet, { AvatarFrame } from './AvatarSheet'
import AchievementSheet from './AchievementSheet'
import { frameOf } from './avatars'
import icEdit from '../../assets/hv/profile/ic_edit@2x.webp'

const badgeUrls = import.meta.glob('../../assets/hv/profile/badge_*@2x.webp', { eager: true, query: '?url', import: 'default' })
const badgeSrc = (c) => badgeUrls[`../../assets/hv/profile/badge_${c}@2x.webp`]
const RIBBON = { red: 'var(--c-C9504D,#C9504D)', purple: 'var(--c-8E5CC4,#8E5CC4)', orange: 'var(--c-D57728,#D57728)', blue: 'var(--c-3F86C4,#3F86C4)', yellow: 'var(--c-C79A1C,#C79A1C)', green: 'var(--c-5A9A3A,#5A9A3A)' }

const CARD = 'var(--c-FFFBF0,#FFFBF0)'
const EDGE = 'var(--c-CDB89C,#CDB89C)'
const BASE = 'var(--c-EEDDC2,#EEDDC2)'
const SUB = 'var(--c-8C7466,#8C7466)'
const TITLE = 'var(--c-8A7566,#8A7566)'

const Img = ({ src, w, style, className = '' }) => (
  <img src={src} alt="" draggable={false} className={`pointer-events-none select-none object-contain ${className}`} style={{ width: u(w), ...style }} />
)

function Panel({ children, style }) {
  return (
    <div className="relative" style={{ paddingBottom: u(4), ...style }}>
      <div aria-hidden className="absolute inset-x-0 bottom-0" style={{ top: u(4), borderRadius: u(18), background: BASE, border: `${u(2)} solid ${EDGE}` }} />
      <div className="relative overflow-hidden" style={{ borderRadius: u(18), background: CARD, border: `${u(2)} solid ${EDGE}` }}>{children}</div>
    </div>
  )
}

const Chevron = ({ color = 'var(--c-A8968A,#A8968A)' }) => (
  <svg viewBox="0 0 10 16" aria-hidden style={{ width: u(7), height: u(11) }}>
    <path d="M2 2 L8 8 L2 14" stroke={color} strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

function LinkBtn({ children, onPress }) {
  const { pressed, handlers } = usePress(onPress, { minMs: 60 })
  return (
    <button type="button" {...handlers} className="flex items-center select-none" style={{ gap: u(4), opacity: pressed ? 0.6 : 1 }}>
      <span className="hv-body" style={{ fontSize: u(14), color: 'var(--c-7A6253,#7A6253)' }}>{children}</span><Chevron />
    </button>
  )
}

/* 기록 칸 아이콘 — 홈 우측 상단 아이콘과 같은 결의 그림(hv-sprites profile_stat_icons) */
const statUrls = import.meta.glob('../../assets/hv/profile/st_*@2x.webp', { eager: true, query: '?url', import: 'default' })
const statSrc = (k) => statUrls[`../../assets/hv/profile/st_${k}@2x.webp`]

function StatTile({ icon, title, value, unit, sub }) {
  return (
    <div className="flex min-w-0 flex-col justify-center" style={{ height: u(60), padding: `0 ${u(9)}`, borderRadius: u(12), background: 'var(--c-FFFFFF,#FFFFFF)', boxShadow: `0 0 0 ${u(1)} var(--c-EFE5D6,#EFE5D6)` }}>
      <span className="flex items-center" style={{ gap: u(4) }}>
        <Img src={statSrc(icon)} w={16} className="shrink-0" style={{ height: u(16) }} />
        <span className="hv-body truncate" style={{ fontSize: u(12.5), lineHeight: 1.2, color: TITLE }}>{title}</span>
      </span>
      <span className="flex items-baseline whitespace-nowrap" style={{ marginTop: u(3), gap: u(3) }}>
        <span style={{ fontSize: u(21), lineHeight: 1.05, color: INK }}>{value}</span>
        {unit && <span style={{ fontSize: u(12), color: INK }}>{unit}</span>}
        {sub && <span className="hv-body" style={{ marginLeft: u(2), fontSize: u(10.5), color: SUB }}>{sub}</span>}
      </span>
    </div>
  )
}

const achDesc = (it) => (it.lv <= 0 ? `첫 목표 ${it.next_goal}` : it.next_goal ? `다음 ${it.next_goal}` : '모두 달성')

function Badge({ item, onPress }) {
  const { pressed, handlers } = usePress(onPress, { minMs: 80 })
  const locked = item.lv <= 0
  return (
    <button type="button" aria-label={`${item.name} ${locked ? '시작 전' : `Lv.${item.lv}`}`} {...handlers} className="flex select-none touch-manipulation flex-col items-center transition-transform duration-[80ms]"
      style={{ width: u(108), transform: pressed ? 'scale(.93)' : 'none' }}>
      <span className="relative" style={{ width: u(72), filter: locked ? 'grayscale(1) opacity(.45)' : 'none' }}>
        <Img src={badgeSrc(item.badge)} w={72} />
        {!locked && <span className="absolute inset-x-0 text-center" style={{ bottom: '9%', fontSize: u(11.5), lineHeight: 1, ...outlined(RIBBON[item.badge] || 'var(--c-B07040,#B07040)', 3) }}>Lv.{item.lv}</span>}
      </span>
      <span style={{ marginTop: u(3), fontSize: u(15), color: locked ? 'var(--c-A8968A,#A8968A)' : INK }}>{item.name}{!locked && ` Lv.${item.lv}`}</span>
      <span className="hv-body truncate" style={{ maxWidth: '100%', fontSize: u(11), color: SUB }}>{achDesc(item)}</span>
    </button>
  )
}

/** 상태 메시지 — 늘 고칠 수 있는 입력칸 모양(30자). 칸을 벗어나거나 완료를 누르면 저장 */
function MottoField({ value, onSave }) {
  const [text, setText] = useState(null) // null = 서버 값 그대로 보여 줌
  const [focus, setFocus] = useState(false)
  const shown = text ?? value ?? ''
  const done = () => {
    setFocus(false)
    if (text == null) return
    const t = text.trim()
    setText(null)
    if (t !== (value || '')) onSave(t)
  }
  return (
    <label className="flex items-center" style={{ height: u(32), padding: `0 ${u(9)} 0 ${u(11)}`, gap: u(6), borderRadius: u(9), background: 'var(--c-FFFFFF,#FFFFFF)',
      border: `${u(1.5)} solid ${focus ? 'var(--c-F2B866,#F2B866)' : 'var(--c-E6D8C2,#E6D8C2)'}`, boxShadow: `inset 0 ${u(1.5)} 0 rgba(120,90,60,.06)` }}>
      <input value={shown} maxLength={30} onChange={(e) => setText(e.target.value)} onFocus={() => setFocus(true)} onBlur={done}
        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} placeholder="한마디를 적어 보세요" aria-label="한마디"
        className="hv-body min-w-0 flex-1 bg-transparent outline-none placeholder:text-[var(--c-BBA88F,#BBA88F)]" style={{ fontSize: u(13), color: 'var(--c-5B4338,#5B4338)' }} />
      <svg viewBox="0 0 24 24" aria-hidden className="shrink-0" style={{ width: u(13), height: u(13), opacity: focus ? 0 : 0.7 }}>
        <path d="M4 20 L4.8 15.6 L15.5 4.9 a2.2 2.2 0 0 1 3.1 0 l0.5 0.5 a2.2 2.2 0 0 1 0 3.1 L8.4 19.2 Z M13.5 6.9 L17.1 10.5" stroke="var(--c-B49C86,#B49C86)" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </label>
  )
}

const IcFlag = () => (
  <svg viewBox="0 0 24 24" aria-hidden style={{ width: u(12), height: u(12) }}>
    <path d="M5.5 21 V3.5 M5.5 4.5 H17 L14.5 8.5 L17 12.5 H5.5" stroke={SUB} strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

/** 닉네임 바꾸기 시트 — 1~12자 */
function NicknameSheet({ value, close }) {
  const ov = useOverlay()
  const [text, setText] = useState(value || '')
  const [busy, setBusy] = useState(false)
  const t = text.trim()
  const ok = t.length >= 1 && t.length <= 12 && t !== value
  const save = async () => {
    if (!ok || busy) return
    setBusy(true)
    try { await saveNickname(t); ov.toast('닉네임을 바꿨어요!'); close() } catch (e) { ov.toast(e?.message || '바꾸지 못했어요'); setBusy(false) }
  }
  return (
    <SheetFrame title="닉네임 바꾸기" close={close}
      footer={(
        <Slab label="바꾸기" face={ok ? 'var(--c-FD9F76,#FD9F76)' : 'var(--c-EAE1D5,#EAE1D5)'} edge={ok ? 'var(--c-D17552,#D17552)' : 'var(--c-D3C5B3,#D3C5B3)'} base={ok ? 'var(--c-E98660,#E98660)' : 'var(--c-DDD0BF,#DDD0BF)'} depth={ok ? 5 : 3} radius={16} onPress={ok ? save : undefined} style={{ width: '100%', height: u(54) }}>
          <span className="flex h-full items-center justify-center" style={{ fontSize: u(20), ...(ok ? outlined('var(--c-C9663F,#C9663F)', 4) : { color: 'var(--c-B3A497,#B3A497)' }) }}>바꾸기</span>
        </Slab>
      )}>
      <label className="flex items-center" style={{ marginTop: u(4), height: u(52), padding: `0 ${u(14)}`, borderRadius: u(14), background: 'var(--c-FFFFFF,#FFFFFF)', border: `${u(2)} solid var(--c-F2B866,#F2B866)` }}>
        <input autoFocus value={text} maxLength={12} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') save() }}
          aria-label="닉네임" placeholder="닉네임" className="min-w-0 flex-1 bg-transparent font-hv outline-none" style={{ fontSize: u(19), color: INK }} />
        <span className="hv-body shrink-0" style={{ fontSize: u(12.5), color: SUB }}>{t.length} / 12</span>
      </label>
      <p className="hv-body text-center" style={{ marginTop: u(12), fontSize: u(12.5), color: SUB }}>1~12자로 지어 주세요</p>
    </SheetFrame>
  )
}

const fmtDate = (s) => (s ? s.replaceAll('-', '.') : '')
const num = (v) => (v == null ? '–' : Number(v).toLocaleString())

/** 프로필 풀시트 — 홈 좌측 상단 프로필 버튼으로 오른쪽에서 들어온다. 데이터는 /v2/profile(지금은 더미). */
export default function ProfilePage({ close }) {
  const ov = useOverlay()
  const p = useProfile().data
  const openAch = (focus) => ov.openSheet(({ close: c }) => <AchievementSheet items={ach.items} focus={focus} close={c} />, { title: '업적 달성 기준', bare: true })
  const user = p?.user || {}
  const frame = frameOf(user.frame)
  const st = p?.stats || {}
  const ach = p?.achievements || { done: 0, total: 0, items: [] }

  const openAvatar = () => ov.openSheet(({ close: c }) => <AvatarSheet avatar={user.avatar} frame={user.frame} costume={user.costume} close={c} />, { title: '프로필 꾸미기', bare: true })
  const openNickname = () => ov.openSheet(({ close: c }) => <NicknameSheet value={user.nickname} close={c} />, { title: '닉네임 바꾸기', bare: true })
  const onMotto = async (t) => {
    try { await saveMotto(t); ov.toast('한마디를 바꿨어요!') } catch { ov.toast('저장하지 못했어요') }
  }

  const stats = [
    { icon: 'combo', title: '연속 정답', value: num(st.best_combo?.now), sub: st.best_combo ? `최고 ${num(st.best_combo.best)}` : null },
    { icon: 'week', title: '주간 학습량', value: num(st.weekly_words), unit: st.weekly_words == null ? null : '단어' },
    { icon: 'streak', title: '연속 학습일', value: num(st.streak_days?.now), unit: st.streak_days ? '일' : null, sub: st.streak_days ? `최고 ${num(st.streak_days.best)}일` : null },
    { icon: 'words', title: '학습 단어 수', value: num(st.learned_words), unit: st.learned_words == null ? null : '단어' },
    { icon: 'perfect', title: '퍼펙트', value: num(st.perfect_count), unit: st.perfect_count == null ? null : '회' },
    { icon: 'tbd', title: '준비 중', value: num(st.tbd) },
  ]

  return (
    <div className="relative min-h-full w-full overflow-hidden font-hv" style={{ ...UNIT_STYLE, background: 'var(--hv-page)', color: INK }}>
      <Backdrop />
      <div className="relative mx-auto flex min-h-[100dvh] flex-col items-center"
        style={{ paddingTop: `calc(env(safe-area-inset-top) + ${u(56)})`, paddingBottom: `calc(env(safe-area-inset-bottom) + ${u(28)})` }}>

        {/* 머리글 */}
        <div className="relative w-full" style={{ maxWidth: u(560), padding: `0 ${u(23)}` }}>
          <div className="relative flex items-center">
            <RoundBtn label="뒤로" onPress={close}><IcBack /></RoundBtn>
            <h1 className="absolute left-1/2 -translate-x-1/2" style={{ fontSize: u(22), color: INK }}>프로필</h1>
          </div>
        </div>

        {/* 프로필 카드 */}
        <Panel style={{ width: u(343), marginTop: u(18) }}>
          <div className="flex items-center" style={{ gap: u(13), padding: `${u(16)} ${u(14)} ${u(14)}` }}>
            <button type="button" aria-label="프로필 꾸미기" onClick={openAvatar} className="relative shrink-0">
              <AvatarFrame avatar={user.avatar} costume={user.costume} frame={frame} size={100} />
              <Img src={icEdit} w={30} className="absolute" style={{ right: u(-9), top: u(-9), filter: 'drop-shadow(0 1px 1.5px rgba(120,80,50,.25))' }} />
            </button>
            <div className="flex min-w-0 flex-1 flex-col">
              <MottoField value={p?.motto} onSave={onMotto} />
              <button type="button" aria-label="닉네임 바꾸기" onClick={openNickname} className="flex min-w-0 items-center text-left" style={{ marginTop: u(9), gap: u(5) }}>
                <span className="truncate" style={{ fontSize: u(22), lineHeight: 1.2 }}>{user.nickname || ' '}</span>
                <svg viewBox="0 0 24 24" aria-hidden className="shrink-0" style={{ width: u(13), height: u(13), opacity: 0.6 }}>
                  <path d="M4 20 L4.8 15.6 L15.5 4.9 a2.2 2.2 0 0 1 3.1 0 l0.5 0.5 a2.2 2.2 0 0 1 0 3.1 L8.4 19.2 Z M13.5 6.9 L17.1 10.5" stroke="var(--c-B49C86,#B49C86)" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
              <span className="flex items-center" style={{ gap: u(4), marginTop: u(4) }}>
                <IcFlag />
                <span className="hv-body" style={{ fontSize: u(12), color: SUB }}>{fmtDate(p?.started_at)} 시작</span>
              </span>
            </div>
          </div>
          <div className="grid grid-cols-3" style={{ gap: u(7), padding: `${u(11)} ${u(11)} ${u(12)}`, background: 'var(--c-F7EFE0,#F7EFE0)', borderTop: `${u(1.5)} solid var(--c-EDE2CF,#EDE2CF)` }}>
            {stats.map((s) => <StatTile key={s.icon} {...s} />)}
          </div>
        </Panel>

        {/* 나의 업적 */}
        <div className="flex items-end justify-between" style={{ width: u(343), marginTop: u(22), padding: `0 ${u(4)}` }}>
          <span style={{ fontSize: u(18) }}>나의 업적 <span className="hv-body" style={{ fontSize: u(13), color: SUB }}>(달성 {ach.done} / {ach.total})</span></span>
          <LinkBtn onPress={() => openAch()}>달성 기준</LinkBtn>
        </div>
        <div className="grid grid-cols-3" style={{ width: u(343), marginTop: u(10), rowGap: u(12), justifyItems: 'center' }}>
          {ach.items.map((it) => <Badge key={it.key} item={it} onPress={() => openAch(it.key)} />)}
        </div>
      </div>
    </div>
  )
}
