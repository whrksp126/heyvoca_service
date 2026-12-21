import { useState } from 'react'
import usePress from '../../components/usePress'
import { useOverlay } from '../../overlay'
import { saveAvatar } from '../../api'
import { INK } from '../home/HomeParts'
import { u, UNIT_STYLE } from '../home/scale'
import { RoundBtn, BROWN } from '../common/TopBar'
import { AVATARS, FRAMES, COSTUMES, lookOf } from './avatars'
import AvatarFrame, { AvatarLook } from './AvatarFrame'
import { feel } from '../../lib/feel'

export { AvatarFrame }

const TABS = [['face', '아바타'], ['frame', '프레임'], ['costume', '코스튬']]

const IcClose = () => (
  <svg viewBox="0 0 24 24" aria-hidden style={{ width: u(14), height: u(14) }}>
    <path d="M6 6 L18 18 M18 6 L6 18" stroke={BROWN} strokeWidth="3.2" strokeLinecap="round" />
  </svg>
)

function Tile({ selected, onPress, children, label }) {
  const { pressed, handlers } = usePress(onPress, { minMs: 70 })
  return (
    <button type="button" aria-label={label} aria-pressed={selected} {...handlers}
      className="relative select-none touch-manipulation transition-transform duration-[80ms]"
      style={{ transform: pressed ? 'scale(.92)' : 'none' }}>
      {children}
      {selected && (
        <>
          <span aria-hidden className="pointer-events-none absolute" style={{ inset: u(-4), borderRadius: u(18), border: `${u(3)} solid var(--c-F29A4A,#F29A4A)` }} />
          <span aria-hidden className="absolute flex items-center justify-center rounded-full" style={{ right: u(-6), bottom: u(-4), width: u(20), height: u(20), background: 'var(--c-F29A4A,#F29A4A)', border: `${u(2)} solid var(--c-FFFFFF,#FFFFFF)` }}>
            <svg viewBox="0 0 12 10" style={{ width: u(10), height: u(9) }}><path d="M1.5 5.2 L4.6 8 L10.5 1.6" stroke="var(--c-FFFFFF,#FFFFFF)" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </span>
        </>
      )}
    </button>
  )
}

/**
  * 프로필 꾸미기 바텀시트 — 탭(아바타/프레임/코스튬) + 4열 격자. 고르는 즉시 저장(지금은 더미)된다.
 */
export default function AvatarSheet({ avatar, frame, costume, close }) {
  const ov = useOverlay()
  const [tab, setTab] = useState('face')
  // 얼굴 · 프레임 · 코스튬은 서로 따로 — 하나를 바꿔도 나머지는 그대로(예전 저장값은 얼굴+코스튬으로 나눠 읽는다)
  const look = lookOf(avatar, costume)
  const [pick, setPick] = useState({ avatar: look.face.id, frame, costume: look.costume?.id || '' })
  // 고르면 바로 적용 — 저장 실패 때만 되돌리고 알린다
  const apply = async (next) => {
    const prev = pick
    setPick(next)
    try { await saveAvatar(next) } catch { setPick(prev); ov.toast('저장하지 못했어요') }
  }

  const tile = (bg, faceId, cos, extra) => (
    <span className="relative flex items-end justify-center overflow-hidden" style={{ width: u(70), height: u(70), borderRadius: u(14), background: bg }}>
      <AvatarLook avatar={faceId} costume={cos} width="80%" style={{ marginBottom: '-2%' }} />
      {extra}
    </span>
  )
  const faceBg = lookOf(pick.avatar).face.bg
  const items = tab === 'frame'
    ? FRAMES.map((f) => ({ key: f.id, label: `${f.name} 프레임`, selected: pick.frame === f.id, onPress: () => apply({ ...pick, frame: f.id }), node: <AvatarFrame avatar={pick.avatar} costume={pick.costume} frame={f} size={70} /> }))
    : tab === 'costume'
      ? [{ id: '', name: '코스튬 없음' }, ...COSTUMES].map((c) => ({ key: c.id || 'none', label: c.name, selected: pick.costume === c.id, onPress: () => apply({ ...pick, costume: c.id }),
        node: tile(faceBg, pick.avatar, c.id, !c.id && <span className="hv-body absolute rounded-full" style={{ left: u(4), top: u(4), padding: `${u(1)} ${u(6)}`, background: 'rgba(var(--hv-glass-rgb),.9)', fontSize: u(10.5), color: 'var(--c-9C8574,#9C8574)', fontWeight: 700 }}>없음</span>) }))
      : AVATARS.map((a) => ({ key: a.id, label: a.id, selected: pick.avatar === a.id, onPress: () => apply({ ...pick, avatar: a.id }), node: tile(a.bg, a.id, pick.costume) }))

  return (
    <div className="font-hv" style={{ ...UNIT_STYLE, color: INK }}>
      <div className="mx-auto overflow-hidden" style={{ maxWidth: u(560), background: 'var(--c-FFFBF0,#FFFBF0)', borderTop: `${u(2)} solid var(--c-CDB89C,#CDB89C)`, borderLeft: `${u(2)} solid var(--c-CDB89C,#CDB89C)`, borderRight: `${u(2)} solid var(--c-CDB89C,#CDB89C)`, borderRadius: `${u(24)} ${u(24)} 0 0` }}>
        <div className="mx-auto rounded-full" style={{ marginTop: u(8), width: u(44), height: u(5), background: 'var(--c-E2D4BE,#E2D4BE)' }} />
        <div className="relative flex items-center justify-center" style={{ height: u(46) }}>
          <h2 style={{ fontSize: u(19), color: INK }}>프로필 꾸미기</h2>
          <span className="absolute" style={{ right: u(16) }}><RoundBtn label="닫기" size={30} onPress={close}><IcClose /></RoundBtn></span>
        </div>

        {/* 탭 */}
        <div className="mx-auto flex rounded-full" style={{ width: u(320), padding: u(3), background: 'var(--c-F1E6D3,#F1E6D3)', boxShadow: `inset 0 ${u(2)} 0 rgba(120,90,60,.1)` }}>
          {TABS.map(([k, label]) => (
            <button key={k} type="button" onClick={() => { feel.tab(); setTab(k) }} className="flex-1 rounded-full transition-colors"
              style={{ height: u(32), fontSize: u(15), color: tab === k ? INK : 'var(--c-9C8574,#9C8574)', background: tab === k ? 'var(--c-FFFFFF,#FFFFFF)' : 'transparent', boxShadow: tab === k ? `0 ${u(2)} 0 var(--c-E2D4BE,#E2D4BE)` : 'none' }}>
              {label}
            </button>
          ))}
        </div>

        {/* 격자 */}
        <div className="mx-auto grid grid-cols-4 overflow-y-auto" style={{ width: u(336), height: u(282), gap: u(14), padding: `${u(16)} ${u(8)} ${u(12)}`, justifyItems: 'center', alignContent: 'start' }}>
          {items.map((it) => <Tile key={it.key} label={it.label} selected={it.selected} onPress={it.onPress}>{it.node}</Tile>)}
        </div>

        <div aria-hidden style={{ height: `calc(env(safe-area-inset-bottom) + ${u(12)})` }} />
      </div>
    </div>
  )
}
