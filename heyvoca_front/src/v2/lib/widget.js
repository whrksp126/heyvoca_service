// 홈 화면 위젯 — 웹이 위젯에 보여 줄 내용을 앱(네이티브)에 보낸다. 앱이 { kind, data } 를 저장해 위젯을 다시 그린다.
// 위젯 내용은 설정 '홈 화면 위젯'에서 고른다. 지금은 연속 기록만 만들어 두었고, 나머지는 같은 자리에 kind 만 늘리면 된다.
export const WIDGET_KINDS = [
  { id: 'streak', name: '연속 기록', sub: 'n일 연속 · 오늘 학습했는지', ready: true },
  { id: 'daily', name: '데일리 챌린지', sub: '오늘 단어 학습 · 새 단어 진행', ready: false },
  { id: 'weak', name: '취약 단어', sub: '자주 틀리는 단어 몇 개', ready: false },
  { id: 'recent', name: '최근 기록', sub: '마지막 학습 결과 한 줄', ready: false },
  { id: 'week', name: '주간 기록', sub: '이번 주 학습 횟수 · 단어 수', ready: false },
]
const KEY = 'hv2_widget_kind'

export function getWidgetKind() {
  try { const k = localStorage.getItem(KEY); return WIDGET_KINDS.some((w) => w.id === k && w.ready) ? k : 'streak' } catch { return 'streak' }
}
export function setWidgetKind(k) { try { localStorage.setItem(KEY, k) } catch { /* noop */ } }

/** 홈 데이터(h)로 위젯 내용을 만들어 보낸다 — 앱 밖(브라우저)에서는 아무것도 안 한다 */
export function pushWidget(h) {
  const rn = typeof window !== 'undefined' && window.ReactNativeWebView
  if (!rn || !h) return
  const kind = getWidgetKind()
  const data = kind === 'streak' ? { days: h.streak?.days ?? 0, studied_today: !!h.streak?.studied_today } : {}
  try { rn.postMessage(JSON.stringify({ type: 'widgetUpdate', props: { kind, data } })) } catch { /* noop */ }
}
