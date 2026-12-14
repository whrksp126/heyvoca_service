// v2 API 클라이언트 — 기존 utils/common 의 fetchDataAsync(쿠키 access token + 401 시 refresh 재시도)를 그대로 쓴다.
// 응답 규약: { ok: true, data } / { ok: false, error: { code, message } }
import { backendUrl, fetchDataAsync } from '../../utils/common'

export class ApiError extends Error {
  constructor(code, message, status = 0) {
    super(message || code)
    this.name = 'ApiError'
    this.code = code
    this.status = status
  }
}

/** /v2/* 호출. 성공하면 data 만 돌려주고, 실패하면 ApiError 를 던진다(401 = 로그인 필요). */
export async function v2Fetch(path, method = 'GET', params = {}) {
  let res
  try {
    res = await fetchDataAsync(`${backendUrl}/v2${path}`, method, params)
  } catch (e) {
    throw new ApiError('network', e?.message || '네트워크 오류', 0)
  }
  // refresh 까지 실패하면 fetchDataAsync 가 null 을 돌려준다 → 로그인 필요
  if (res === null || res === undefined) throw new ApiError('unauthorized', '로그인이 필요해요', 401)
  // 2xx 가 아니면 Response 객체가 그대로 온다
  if (typeof Response !== 'undefined' && res instanceof Response) {
    let body = null
    try { body = await res.json() } catch { /* JSON 아님 */ }
    const err = body?.error
    throw new ApiError(err?.code || `http_${res.status}`, err?.message || `요청 실패 (${res.status})`, res.status)
  }
  if (res && res.ok === false) {
    throw new ApiError(res.error?.code || 'error', res.error?.message || '요청 실패', 400)
  }
  return res?.data
}

/** 기존(v1) 읽기 API 호출 — v2 에 아직 없는 값만. 응답 규약: { code: 200, data }. 실패하면 ApiError. */
export async function v1Get(path) {
  const res = await fetchDataAsync(`${backendUrl}${path}`, 'GET', {})
  if (res?.code !== 200) throw new ApiError('v1_error', '요청 실패', 400)
  return res.data
}
