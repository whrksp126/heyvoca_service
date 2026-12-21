// 프로필 아바타·프레임 목록 — id 는 서버에 저장할 값(나중 백엔드). 그림은 assets/hv/profile/
const urls = import.meta.glob('../../assets/hv/profile/av_*@2x.webp', { eager: true, query: '?url', import: 'default' })
const src = (id) => urls[`../../assets/hv/profile/av_${id}@2x.webp`]

// 아바타 칸 바탕(파스텔) — 순서대로 돌려 쓴다
const TILE = ['var(--c-FCE3E6,#FCE3E6)', 'var(--c-DDEBFB,#DDEBFB)', 'var(--c-DDF1DF,#DDF1DF)', 'var(--c-FDE9D2,#FDE9D2)', 'var(--c-EAE2FA,#EAE2FA)', 'var(--c-FBF1C9,#FBF1C9)']

const FACES = ['happy', 'smile', 'wink', 'love', 'shy', 'wow', 'sleepy', 'fight', 'laugh', 'tear', 'cool', 'think']

// 얼굴마다 머리 자리(그림 상자 비율) — 그림마다 머리 크기·위치가 달라서 코스튬을 여기에 맞춘다.
// cx: 머리 가운데 x · crown: 정수리 y · hw: 머리 폭 · rot: 머리 기울기(도). 그림 알파에서 잰 값(scripts 없이 1회 측정).
const HEAD = {
  happy: { cx: 0.497, crown: 0.301, hw: 0.923 },
  smile: { cx: 0.5, crown: 0.298, hw: 0.927 },
  wink: { cx: 0.495, crown: 0.298, hw: 0.927 },
  love: { cx: 0.497, crown: 0.298, hw: 0.922 },
  shy: { cx: 0.497, crown: 0.305, hw: 0.923 },
  wow: { cx: 0.437, crown: 0.386, hw: 0.82 },
  sleepy: { cx: 0.394, crown: 0.456, hw: 0.724 },
  fight: { cx: 0.497, crown: 0.309, hw: 0.924 },
  laugh: { cx: 0.523, crown: 0.43, hw: 0.756 },
  tear: { cx: 0.5, crown: 0.302, hw: 0.93 },
  cool: { cx: 0.442, crown: 0.385, hw: 0.821 },
  think: { cx: 0.378, crown: 0.469, hw: 0.702 },
}
const REF = HEAD.happy

export const AVATARS = FACES.map((id, i) => ({ id, kind: 'face', src: src(id), bg: TILE[i % TILE.length], head: HEAD[id] || REF }))

/** 기준 얼굴(happy) 좌표로 정한 소품 위치 → 이 얼굴의 머리 자리로 옮긴다(머리 폭 비율만큼 크기도) */
export function placeOn(face, p) {
  const h = face?.head || REF
  const k = h.hw / REF.hw
  return {
    w: p.w * k,
    cx: h.cx + (p.cx - REF.cx) * k,
    bottom: h.crown + (p.bottom - REF.crown) * k,
    rot: (p.rot || 0) + (h.rot || 0),
  }
}

/**
 * 코스튬 — 얼굴 위에 겹치는 소품(얼굴·프레임과 따로 고른다).
 * 위치는 얼굴 그림 상자 기준 비율: w(폭) · cx(가운데 x) · bottom(소품 아래 끝 y) · rot(기울기)
 */
const cos = import.meta.glob('../../assets/hv/profile/cos_*@2x.webp', { eager: true, query: '?url', import: 'default' })
const cosSrc = (id) => cos[`../../assets/hv/profile/cos_${id}@2x.webp`]
export const COSTUMES = [
  { id: 'safari', name: '탐험 모자', parts: [{ src: cosSrc('safari'), w: 0.72, cx: 0.5, bottom: 0.435 }] },
  { id: 'chef', name: '요리사 모자', parts: [{ src: cosSrc('chef'), w: 0.6, cx: 0.5, bottom: 0.43 }] },
  { id: 'crown', name: '왕관', parts: [{ src: cosSrc('crown'), w: 0.42, cx: 0.5, bottom: 0.36 }] },
  { id: 'artist', name: '화가 베레모', parts: [{ src: cosSrc('beret'), w: 0.5, cx: 0.52, bottom: 0.385, rot: 6 }], glasses: true },
]
export const costumeOf = (id) => COSTUMES.find((c) => c.id === id) || null

/** 예전 저장값(아바타 칸에 코스튬 id) → 얼굴 happy + 그 코스튬 */
export function lookOf(avatar, costume) {
  if (costumeOf(avatar)) return { face: AVATARS[0], costume: costumeOf(costume) || costumeOf(avatar) }
  return { face: AVATARS.find((a) => a.id === avatar) || AVATARS[0], costume: costumeOf(costume) }
}

export const avatarOf = (id) => lookOf(id).face

// 프레임 — 테두리색 / 안쪽 테두리 / 바닥 그림자
export const FRAMES = [
  { id: 'wood', name: '나무', edge: 'var(--c-D9B98E,#D9B98E)', inner: 'var(--c-FFF4E2,#FFF4E2)', base: 'var(--c-C9A276,#C9A276)' },
  { id: 'pink', name: '분홍', edge: 'var(--c-F2AFB4,#F2AFB4)', inner: 'var(--c-FFF1F1,#FFF1F1)', base: 'var(--c-E3979D,#E3979D)' },
  { id: 'mint', name: '민트', edge: 'var(--c-9FD3B6,#9FD3B6)', inner: 'var(--c-EFFAF3,#EFFAF3)', base: 'var(--c-86BE9F,#86BE9F)' },
  { id: 'sky', name: '하늘', edge: 'var(--c-9EC6EE,#9EC6EE)', inner: 'var(--c-EEF6FF,#EEF6FF)', base: 'var(--c-83AEDB,#83AEDB)' },
  { id: 'lilac', name: '보라', edge: 'var(--c-BCAEEB,#BCAEEB)', inner: 'var(--c-F4F0FF,#F4F0FF)', base: 'var(--c-A295D8,#A295D8)' },
  { id: 'gold', name: '금빛', edge: 'var(--c-EBC65E,#EBC65E)', inner: 'var(--c-FFF8DC,#FFF8DC)', base: 'var(--c-D2AB45,#D2AB45)' },
]

export const frameOf = (id) => FRAMES.find((f) => f.id === id) || FRAMES[0]
