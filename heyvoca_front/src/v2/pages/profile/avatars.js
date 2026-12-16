// 프로필 아바타·프레임 목록 — id 는 서버에 저장할 값(나중 백엔드). 그림은 assets/hv/profile/
const urls = import.meta.glob('../../assets/hv/profile/av_*@2x.webp', { eager: true, query: '?url', import: 'default' })
const src = (id) => urls[`../../assets/hv/profile/av_${id}@2x.webp`]

// 아바타 칸 바탕(파스텔) — 순서대로 돌려 쓴다
const TILE = ['#FCE3E6', '#DDEBFB', '#DDF1DF', '#FDE9D2', '#EAE2FA', '#FBF1C9']

const FACES = ['happy', 'smile', 'wink', 'love', 'shy', 'wow', 'sleepy', 'fight', 'laugh', 'tear', 'cool', 'think']
const COSTUMES = ['safari', 'chef', 'crown', 'artist']

export const AVATARS = [
  ...FACES.map((id, i) => ({ id, kind: 'face', src: src(id), bg: TILE[i % TILE.length] })),
  ...COSTUMES.map((id, i) => ({ id, kind: 'costume', src: src(id), bg: TILE[(i + 2) % TILE.length] })),
]

export const avatarOf = (id) => AVATARS.find((a) => a.id === id) || AVATARS[0]

// 프레임 — 테두리색 / 안쪽 테두리 / 바닥 그림자
export const FRAMES = [
  { id: 'wood', name: '나무', edge: '#D9B98E', inner: '#FFF4E2', base: '#C9A276' },
  { id: 'pink', name: '분홍', edge: '#F2AFB4', inner: '#FFF1F1', base: '#E3979D' },
  { id: 'mint', name: '민트', edge: '#9FD3B6', inner: '#EFFAF3', base: '#86BE9F' },
  { id: 'sky', name: '하늘', edge: '#9EC6EE', inner: '#EEF6FF', base: '#83AEDB' },
  { id: 'lilac', name: '보라', edge: '#BCAEEB', inner: '#F4F0FF', base: '#A295D8' },
  { id: 'gold', name: '금빛', edge: '#EBC65E', inner: '#FFF8DC', base: '#D2AB45' },
]

export const frameOf = (id) => FRAMES.find((f) => f.id === id) || FRAMES[0]
