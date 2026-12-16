import { u } from '../home/scale'
import { avatarOf } from './avatars'

/**
 * 아바타 그림 + 프레임 — 프로필·시트 공용. 버튼이 아니라 액자라서 두께(아래 받침) 없이 평평하게:
 * 바깥 색 띠(가는 진한 테) → 밝은 안쪽 테 → 그림 바탕.
 */
export default function AvatarFrame({ avatar, frame, size = 78, radius }) {
  const a = avatarOf(avatar)
  const r = radius ?? size * 0.2
  const band = size * 0.085
  return (
    <span className="relative block shrink-0" style={{ width: u(size), height: u(size), padding: u(band), borderRadius: u(r), background: frame.edge, border: `${u(1.5)} solid ${frame.base}` }}>
      <span className="relative flex h-full w-full items-end justify-center overflow-hidden"
        style={{ borderRadius: u(r * 0.62), background: a.bg, border: `${u(Math.max(2, size * 0.03))} solid ${frame.inner}`, boxShadow: `0 0 0 ${u(1.2)} ${frame.base}` }}>
        <img src={a.src} alt="" draggable={false} className="pointer-events-none select-none object-contain" style={{ width: '84%', marginBottom: '-3%' }} />
      </span>
    </span>
  )
}

