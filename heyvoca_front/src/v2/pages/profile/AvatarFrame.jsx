import { u } from '../home/scale'
import { lookOf, placeOn } from './avatars'

/** 동그란 갈색 테 안경(화가 코스튬) — 얼굴 그림 상자 기준 비율 위치 */
const Glasses = ({ face }) => {
  const g = placeOn(face, { w: 0.66, cx: 0.5, bottom: 0.5 }) // bottom 자리에 안경 위쪽 y
  return (
  <svg viewBox="0 0 100 40" aria-hidden className="absolute" style={{ left: `${(g.cx - g.w / 2) * 100}%`, width: `${g.w * 100}%`, top: `${g.bottom * 100}%` }}>
    <circle cx="25" cy="20" r="15" fill="rgba(255,255,255,.25)" stroke="var(--c-6B4632,#6B4632)" strokeWidth="5" />
    <circle cx="75" cy="20" r="15" fill="rgba(255,255,255,.25)" stroke="var(--c-6B4632,#6B4632)" strokeWidth="5" />
    <path d="M40 18 Q50 12 60 18" fill="none" stroke="var(--c-6B4632,#6B4632)" strokeWidth="5" strokeLinecap="round" />
  </svg>
  )
}

/** 얼굴 + 코스튬 소품을 한 상자에 겹친다(얼굴 그림 비율 196:236) */
export function AvatarLook({ avatar, costume, width = '84%', style }) {
  const { face, costume: c } = lookOf(avatar, costume)
  return (
    <span className="relative block" style={{ width, aspectRatio: '196 / 236', ...style }}>
      <img src={face.src} alt="" draggable={false} className="pointer-events-none absolute inset-0 h-full w-full select-none object-contain object-bottom" />
      {c?.glasses && face.id !== 'cool' && <Glasses face={face} />}
      {c?.parts.map((part, i) => {
        const p = placeOn(face, part)
        return (
          <img key={i} src={part.src} alt="" draggable={false} className="pointer-events-none absolute select-none"
            style={{ width: `${p.w * 100}%`, left: `${(p.cx - p.w / 2) * 100}%`, bottom: `${(1 - p.bottom) * 100}%`, transform: p.rot ? `rotate(${p.rot}deg)` : undefined, transformOrigin: '50% 100%' }} />
        )
      })}
    </span>
  )
}

/**
 * 아바타 그림 + 프레임 — 프로필·시트 공용. 버튼이 아니라 액자라서 두께(아래 받침) 없이 평평하게:
 * 바깥 색 띠(가는 진한 테) → 밝은 안쪽 테 → 그림 바탕.
 */
export default function AvatarFrame({ avatar, costume, frame, size = 78, radius }) {
  const { face } = lookOf(avatar, costume)
  const r = radius ?? size * 0.2
  const band = size * 0.085
  return (
    <span className="relative block shrink-0" style={{ width: u(size), height: u(size), padding: u(band), borderRadius: u(r), background: frame.edge, border: `${u(1.5)} solid ${frame.base}` }}>
      <span className="relative flex h-full w-full items-end justify-center overflow-hidden"
        style={{ borderRadius: u(r * 0.62), background: face.bg, border: `${u(Math.max(2, size * 0.03))} solid ${frame.inner}`, boxShadow: `0 0 0 ${u(1.2)} ${frame.base}` }}>
        <AvatarLook avatar={avatar} costume={costume} style={{ marginBottom: '-3%' }} />
      </span>
    </span>
  )
}
