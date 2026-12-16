import { useState } from 'react'
import usePress from '../../components/usePress'
import { useOverlay } from '../../overlay'
import { saveAvatar } from '../../api'
import { INK } from '../home/HomeParts'
import { u, UNIT_STYLE } from '../home/scale'
import { RoundBtn, BROWN } from '../common/TopBar'
import { AVATARS, FRAMES, avatarOf } from './avatars'
import AvatarFrame from './AvatarFrame'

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
          <span aria-hidden className="pointer-events-none absolute" style={{ inset: u(-4), borderRadius: u(18), border: `${u(3)} solid #F29A4A` }} />
          <span aria-hidden className="absolute flex items-center justify-center rounded-full" style={{ right: u(-6), bottom: u(-4), width: u(20), height: u(20), background: '#F29A4A', border: `${u(2)} solid #fff` }}>
            <svg viewBox="0 0 12 10" style={{ width: u(10), height: u(9) }}><path d="M1.5 5.2 L4.6 8 L10.5 1.6" stroke="#fff" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </span>
        </>
      )}
    </button>
  )
}

/**
  * 프로필 꾸미기 바텀시트 — 탭(아바타/프레임/코스튬) + 4열 격자. 고르는 즉시 저장(지금은 더미)된다.
 */
export default function AvatarSheet({ avatar, frame, close }) {
  const ov = useOverlay()
  const [tab, setTab] = useState(avatarOf(avatar).kind === 'costume' ? 'costume' : 'face')
  const [pick, setPick] = useState({ avatar, frame })
  // 고르면 바로 적용 — 저장 실패 때만 되돌리고 알린다
  const apply = async (next) => {
    const prev = pick
    setPick(next)
    try { await saveAvatar(next) } catch { setPick(prev); ov.toast('저장하지 못했어요') }
  }

  const items = tab === 'frame'
    ? FRAMES.map((f) => ({ key: f.id, label: `${f.name} 프레임`, selected: pick.frame === f.id, onPress: () => apply({ ...pick, frame: f.id }), node: <AvatarFrame avatar={pick.avatar} frame={f} size={70} /> }))
    : AVATARS.filter((a) => a.kind === tab).map((a) => ({ key: a.id, label: a.id, selected: pick.avatar === a.id, onPress: () => apply({ ...pick, avatar: a.id }), node: (
      <span className="flex items-end justify-center overflow-hidden" style={{ width: u(70), height: u(70), borderRadius: u(14), background: a.bg }}>
        <img src={a.src} alt="" draggable={false} className="pointer-events-none select-none object-contain" style={{ width: '80%', marginBottom: '-2%' }} />
      </span>
    ) }))

  return (
    <div className="font-hv" style={{ ...UNIT_STYLE, color: INK }}>
      <div className="mx-auto overflow-hidden" style={{ maxWidth: u(560), background: '#FFFBF0', borderTop: `${u(2)} solid #CDB89C`, borderLeft: `${u(2)} solid #CDB89C`, borderRight: `${u(2)} solid #CDB89C`, borderRadius: `${u(24)} ${u(24)} 0 0` }}>
        <div className="mx-auto rounded-full" style={{ marginTop: u(8), width: u(44), height: u(5), background: '#E2D4BE' }} />
        <div className="relative flex items-center justify-center" style={{ height: u(46) }}>
          <h2 style={{ fontSize: u(19), color: INK }}>프로필 꾸미기</h2>
          <span className="absolute" style={{ right: u(16) }}><RoundBtn label="닫기" size={30} onPress={close}><IcClose /></RoundBtn></span>
        </div>

        {/* 탭 */}
        <div className="mx-auto flex rounded-full" style={{ width: u(320), padding: u(3), background: '#F1E6D3', boxShadow: `inset 0 ${u(2)} 0 rgba(120,90,60,.1)` }}>
          {TABS.map(([k, label]) => (
            <button key={k} type="button" onClick={() => setTab(k)} className="flex-1 rounded-full transition-colors"
              style={{ height: u(32), fontSize: u(15), color: tab === k ? INK : '#9C8574', background: tab === k ? '#fff' : 'transparent', boxShadow: tab === k ? `0 ${u(2)} 0 #E2D4BE` : 'none' }}>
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
