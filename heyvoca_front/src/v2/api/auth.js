// 로그아웃 · 계정 삭제 — 기존 앱(v1 AccountNewFullSheet/UserContext)과 같은 API·정리 절차.
// v2 는 UserContext 밖의 별도 트리라 앱 콜백(google_logout_app_callback)을 기다리지 않고
// 서버 처리를 직접 끝낸 뒤, 앱이면 구글 세션만 따로 끊게 한다(애플 로그인도 같은 경로로 안전).
import { backendUrl, fetchDataAsync, setCookie } from '../../utils/common'
import { MOCK_ON } from './mock'
import { clearAll } from './query'
import { bgm } from '../lib/feel'

/**
 * 로그인 화면으로 — 페이지를 새로 불러오지 않고(전체 새로고침은 dev 에서 모듈을 다시 받느라 흰 화면이 길었다)
 * 라우터만 바꾼다. 앞 계정의 화면 캐시는 비운다.
 */
function goLogin() {
  try { bgm.stop() } catch { /* noop */ }
  clearAll()
  try {
    window.history.replaceState(null, '', '/login')
    window.dispatchEvent(new PopStateEvent('popstate', { state: null }))
  } catch { window.location.replace('/login') }
}

const inApp = () => typeof window !== 'undefined' && !!window.ReactNativeWebView

function appSignOut() {
  if (!inApp()) return
  try {
    window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'launchGoogleLogout' }))
    window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'setAnalyticsUserId', userId: null }))
  } catch { /* noop */ }
}

/** 저장소를 비우되, 다시 로그인했을 때 새 화면(/v2)으로 들어오도록 hv2 플래그만 남긴다 */
function wipe({ all }) {
  const keepHv2 = localStorage.getItem('hv2')
  if (all) { localStorage.clear(); sessionStorage.clear() }
  if (keepHv2) localStorage.setItem('hv2', keepHv2)
  setCookie('userAccessToken', '', -1)
}

const ok = (res) => res && !(typeof Response !== 'undefined' && res instanceof Response) && (res.code === 200 || res.ok === true)

export async function logout() {
  if (MOCK_ON) throw new Error('더미 모드에서는 로그아웃할 수 없어요')
  const res = await fetchDataAsync(`${backendUrl}/auth/logout`, 'POST', {})
  if (!ok(res)) throw new Error('로그아웃하지 못했어요')
  appSignOut()
  wipe({ all: false })
  goLogin()
}

export async function withdraw() {
  if (MOCK_ON) throw new Error('더미 모드에서는 계정을 삭제할 수 없어요')
  const res = await fetchDataAsync(`${backendUrl}/auth/withdraw`, 'DELETE', {})
  if (!ok(res)) throw new Error('계정을 삭제하지 못했어요')
  appSignOut()
  wipe({ all: true })
  goLogin()
}
