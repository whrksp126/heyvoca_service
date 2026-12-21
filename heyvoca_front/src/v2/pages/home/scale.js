// 홈 화면 크기 단위 — 햄도쿠처럼 "전체를 같은 비율로" 키우고 줄인다.
// 기준 화면 390×780(pt). --u = min(화면폭/390, 화면높이/780) → 폰에선 1, 아이패드 세로 ≈1.31, 가로 ≈0.98.
// 카드·로고·버튼은 모두 u 배수라 비율이 그대로 유지되고, 헤더만 화면 폭을 따라 조금 더 넓게 펼쳐진다.
export const BASE_W = 390
export const BASE_H = 780
export const u = (n) => `calc(var(--u) * ${n})`
// 높이는 키보드에 흔들리지 않는 --hv-vh(lib/stableViewport.js) — 없으면 100dvh
export const UNIT_STYLE = { '--u': `min(calc(100vw / ${BASE_W}), calc(var(--hv-vh, 100dvh) / ${BASE_H}))` }
