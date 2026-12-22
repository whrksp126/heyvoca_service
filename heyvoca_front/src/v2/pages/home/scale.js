// 홈 화면 크기 단위 — 햄도쿠처럼 "전체를 같은 비율로" 키우고 줄인다.
// 기준 화면 390×780(pt). --u = min(화면폭/390, 화면높이/780) → 폰에선 1, 아이패드 세로 ≈1.31, 가로 ≈0.98.
// 카드·로고·버튼은 모두 u 배수라 비율이 그대로 유지되고, 헤더만 화면 폭을 따라 조금 더 넓게 펼쳐진다.
export const BASE_W = 390
export const BASE_H = 780
export const u = (n) => `calc(var(--u) * ${n})`
// 높이는 키보드에 흔들리지 않는 --hv-vh(lib/stableViewport.js) — 없으면 100dvh
export const UNIT_STYLE = { '--u': `min(calc(100vw / ${BASE_W}), calc(var(--hv-vh, 100dvh) / ${BASE_H}))` }

// 위·아래 여백 — 휴대폰의 상태 표시줄·홈 막대 높이(safe-area)를 '더하지' 않고 '겹쳐' 쓴다.
// 예전엔 safe-area + u(n) 이라 아이폰(위 59·아래 34)·새 Android 웹뷰에서 머리가 아래로, 아래 버튼이 위로 몰렸다.
// 노트10 같은 기기(safe-area 0)에서 보이는 간격(상태 표시줄 약 24 아래)을 기준으로 맞춘다.
// Android 는 앱이 웹뷰를 내비 바 위에서 끝내므로 아래 safe-area 를 쓰지 않는다(--hv-sab: 0px, V2App).
export const padTop = (n) => `max(${u(n)}, calc(var(--hv-sat, env(safe-area-inset-top)) + ${u(n)} - 24px))`
export const padBot = (n) => `max(${u(n)}, calc(var(--hv-sab, env(safe-area-inset-bottom)) + ${u(n)} - 20px))`

// 본문 폭 — 머리(X·더보기, 최대 u(560) · 좌우 u(23))와 같은 좌우 끝. 화면이 짧아 u 가 작아져도 가로는 꽉 채운다.
export const COL = `min(calc(100vw - ${u(46)}), ${u(514)})`
