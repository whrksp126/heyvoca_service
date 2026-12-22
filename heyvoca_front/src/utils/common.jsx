import { SUPPORTED_TTS_LANGS } from './lang';
import { getAudioCtx } from './audio';
import { nativeAudioOn, sendAudio, onAudioEvent } from '../v2/lib/feel/nativeAudio';

export const backendUrl = import.meta.env.VITE_BACKEND_URL;
export const nodeEnv = import.meta.env.VITE_ENV;
export const MAX_TEST_VOCABULARY_COUNT = 1000;
export const MIN_TEST_VOCABULARY_COUNT = 4;

export const stripHtmlTags = (html) => {
  if (html == null) return '';
  if (typeof html !== 'string') return String(html);
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return (doc.body.textContent || '').replace(/\s+/g, ' ').trim();
};

/*
  기억 구간 경계 — **다음 복습 간격(일)**. 프론트 전체의 단일 소스.

  백엔드 `app/services/fsrs/thresholds.py` 와 같은 값이어야 한다. 예전에는 이 숫자가
  common.jsx · forgettingPriority.js · vocaCrop.js · 문제 유형 플러그인에 각각 박혀 있어서,
  한 곳만 고치면 같은 단어가 단어장에서는 중기인데 밭에서는 새싹으로 보였다.

  농장 단계와 이름만 다르고 경계는 같다 — 단기 = 심은 씨앗·새싹, 중기 = 이파리, 장기 = 당근.
*/
export const STABILITY_SPROUT_DAYS = 5;    // 새싹 (단기 안에서 갈린다 — 농장 전용)
export const STABILITY_LEAF_DAYS   = 21;   // 단기/중기 경계 = 이파리 (Anki mature 기준과 같다)
export const STABILITY_CARROT_DAYS = 60;   // 중기/장기 경계 = 당근

// FSRS 기반 학습 상태 정의 (다음 복습 간격 기준)
export const MEMORY_STATES = {
  ALL: 'all',                  // 전체 (모든 암기 상태)
  UNLEARNED: 'unlearned',      // 미학습 (repetition: 0, ef: 2.5)
  OVERDUE: 'overdue',          // 복습 지연 (nextReview < 오늘)
  SHORT_TERM: 'shortTerm',     // 단기 복습 (간격 21일 미만)
  MEDIUM_TERM: 'mediumTerm',   // 중기 복습 (간격 21일 이상 60일 미만)
  LONG_TERM: 'longTerm'        // 장기 복습 (간격 60일 이상)
};

/**
 * 단어가 복습 지연 상태인지 판별 (next_review < 오늘)
 * @param {Object} word
 * @returns {boolean}
 */
export function isWordOverdue(word) {
  const next = word?.fsrs?.next_review;
  if (!next) return false;
  const d = new Date(next);
  d.setHours(0, 0, 0, 0);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return d < today;
}

/**
 * 단어의 암기 상태를 판단하는 함수 (FSRS 기반)
 * @param {Object} word - 단어 객체
 * @returns {string} - 암기 상태 (unlearned, shortTerm, mediumTerm, longTerm)
 */
export function getWordMemoryState(word) {
  const fsrs = word?.fsrs;
  if (!fsrs || fsrs.state === 'new' || !fsrs.state) return MEMORY_STATES.UNLEARNED;
  const stability = fsrs.stability ?? 0;
  if (stability < STABILITY_LEAF_DAYS) return MEMORY_STATES.SHORT_TERM;
  if (stability < STABILITY_CARROT_DAYS) return MEMORY_STATES.MEDIUM_TERM;
  return MEMORY_STATES.LONG_TERM;
}

// 쿠키 조회
export function getCookie(name) {
  const cookieString = document.cookie;
  const cookies = cookieString.split("; ");
  for (const cookie of cookies) {
    const [key, value] = cookie.split("=");
    if (key === name) return value;
  }
  return null;
}

// 쿠키 설정
export function setCookie(name, value, days = 365) {
  const date = new Date();
  date.setTime(date.getTime() + (days * 24 * 60 * 60 * 1000));
  const expires = "expires=" + date.toUTCString();
  document.cookie = name + "=" + value + "; " + expires + "; path=/";
  if (window.ReactNativeWebView) {
    window.ReactNativeWebView.postMessage(JSON.stringify({ 'type': 'setCookie', 'props': { name: name, value: value, expires: date.toUTCString() } }));
  }

}

// URL에서 마지막 경로 값을 가져오는 함수
export function getLastPathFromURL() {
  const path = window.location.pathname;
  let lastPath = path.substring(path.lastIndexOf('/') + 1);
  if (lastPath.endsWith('.html')) {
    lastPath = lastPath.substring(0, lastPath.lastIndexOf('.'));
  }
  return lastPath;
}

// Access Token 갱신 함수
export async function refreshAccessToken() {
  try {
    const response = await fetch(`${backendUrl}/auth/refresh`, {
      method: 'POST',
      credentials: 'include', // refresh token 쿠키 포함
    });

    if (response.ok) {
      const data = await response.json();
      setCookie('userAccessToken', data.access_token);
      return true;
    }
    return false;
  } catch (error) {
    console.error('Token refresh failed:', error);
    return false;
  }
}

// GET/DELETE 쿼리 값 인코딩. 일부 호출부(api/search.jsx 등)는 예전에 직접 encodeURIComponent 를
// 해서 넘겼으므로, 이미 인코딩된 값(디코딩 후 재인코딩 결과가 원본과 같고 '%' 를 포함)은 그대로 둔다.
// → 이중 인코딩 방지. 그 외(한글·가나·공백·&·# 등)는 여기서 인코딩한다.
const encodeQueryValue = (value) => {
  const str = String(value);
  if (str.includes('%')) {
    try {
      if (encodeURIComponent(decodeURIComponent(str)) === str) return str;
    } catch (e) { /* 잘못된 % 시퀀스 → 평문으로 보고 인코딩 */ }
  }
  return encodeURIComponent(str);
};

// 비동기 fetch api
export async function fetchDataAsync(url, method, data, form = false) {
  const accessToken = getCookie("userAccessToken");

  let newUrl = url;
  const headers = {
    'Authorization': `Bearer ${accessToken}`
  }
  if (!form) { headers['Content-Type'] = `application/json` }
  const fetchOptions = { method, headers };

  if (method !== 'GET' && form) {
    const formData = new FormData();
    formData.append('json_data', JSON.stringify(data.json_data))
    data.form_data.forEach(({ key, value }) => {
      formData.append(key, value);
    })
    fetchOptions.body = formData
  }
  if (method !== 'GET' && !form) {
    fetchOptions.body = JSON.stringify(data);
  }
  if (method == 'GET' || method == 'DELETE') {
    newUrl += `?`
    for (const key in data) {
      newUrl += `${encodeURIComponent(key)}=${encodeQueryValue(data[key])}&`;
    }
  }
  fetchOptions.credentials = 'include';

  try {
    const response = await fetch(newUrl, fetchOptions);
    if (response.ok) {
      const contentType = response.headers.get('Content-Type') || '';
      if (contentType.includes('application/json')) {
        return await response.json();
      } else if (contentType.includes('image/') || contentType.includes('audio/') || contentType.includes('application/octet-stream')) {
        return await response.blob();
      } else if (contentType.includes('text/')) {
        return await response.text();
      } else {
        throw new Error('지원하지 않는 데이터 형식입니다.');
      }
    } else if (response.status === 401) {
      console.log("Access Token 만료: 갱신 시도");
      const refreshed = await refreshAccessToken();
      if (refreshed) {
        return await fetchDataAsync(url, method, data, form) // 새 Access Token으로 재요청
      } else {
        return null;
      }
    } else {
      return response;
    }
  } catch (error) {
    console.error(error);
    throw error;
  }
}

/**
 * Date 객체를 로컬 날짜 문자열(YYYY-MM-DD)로 변환
 * @param {Date} date 
 * @returns {string}
 */
export const toLocalDateString = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

// URL에서 파라미터 값 가져오기
export const getValueFromURL = (param) => {
  const urlParams = new URLSearchParams(window.location.search);
  return urlParams.get(param);
};

// 브라우저 autoplay 정책: 첫 user gesture로 unlock된 같은 Audio element만 후속 재생이 허용된다.
// 매번 new Audio()를 만들면 setTimeout/await 체인을 거친 후속 호출에서 NotAllowedError가 발생하므로,
// 모듈 레벨에서 하나의 인스턴스를 재사용한다.
let sharedAudio = null;
let currentRequestId = 0;
let currentAudioResolve = null; // 현재 재생 중인 오디오의 Promise resolve
let currentCleanup = null; // 현재 등록된 ended/error 리스너 제거 핸들

// 첫 user gesture에서 sharedAudio를 unlock하기 위한 무음 클립.
// 캐시 미스(uncached) 단어는 resolveTtsUrl await 이후에 play()가 호출되는데, 그 사이
// gesture activation이 만료되어 "첫 클릭 무음, 둘째 클릭부터 재생" 버그가 있었다.
// 클릭 동기 컨텍스트에서 무음을 한 번 play()해 element를 활성화하면 이후 async play()도 허용된다.
const SILENT_AUDIO = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=';
// unlock "성공"(무음 재생 resolve) 시에만 true. 실패하면 다음 gesture에서 다시 시도한다.
// (과거엔 시도 즉시 true로 막아, 자동재생 흐름이 먼저 실패하면 이후 탭에서도 영영 unlock 못 했다.)
let audioUnlocked = false;

// 반드시 클릭 등 user gesture의 동기 호출 스택에서 호출되어야 한다.
// 자동재생(집중 반복 학습 등 gesture 밖 play)이 iOS WebView autoplay 정책에 막혀 무음+즉시 스킵되는
// 문제를, 앱 사용 중 발생한 gesture에서 element를 미리 unlock해 해결한다.
const primeAudioWithinGesture = () => {
  if (!sharedAudio) sharedAudio = new Audio();
  if (audioUnlocked) return;
  // 현재 실제 음성이 재생 중이면 unlock을 미룬다(무음 src로 덮어써 재생을 끊지 않도록).
  if (!sharedAudio.paused && sharedAudio.src && !sharedAudio.src.startsWith('data:')) return;
  // 최초 1회만 무음 재생으로 unlock한다(성공 여부와 무관하게 이후 재시도하지 않음).
  // 매 제스처마다 무음 HTMLAudio를 재생하면, 정답 탭 순간 재생되는 효과음(Web Audio)과
  // iOS 오디오 세션에서 충돌해 효과음 꼬리가 잘리는 문제가 있어 반드시 1회로 제한한다.
  // (첫 unlock은 학습 진입 전 네비게이션 탭에서 일어나므로 자동재생 시점엔 이미 unlock 상태)
  audioUnlocked = true;
  try {
    sharedAudio.src = SILENT_AUDIO;
    const p = sharedAudio.play();
    if (p && typeof p.catch === 'function') p.catch(() => { /* 무음 재생 reject 무시 */ });
  } catch (e) { /* noop */ }
};

// 앱 전역: 실제 user gesture에서 오디오를 미리 unlock한다(자동재생 대비).
// unlock에 성공할 때까지 리스너를 유지하다가, 성공하면 스스로 제거한다.
if (typeof window !== 'undefined') {
  const _tryUnlockAudio = () => {
    primeAudioWithinGesture();
    if (audioUnlocked) {
      window.removeEventListener('pointerdown', _tryUnlockAudio, true);
      window.removeEventListener('touchend', _tryUnlockAudio, true);
      window.removeEventListener('mousedown', _tryUnlockAudio, true);
      window.removeEventListener('keydown', _tryUnlockAudio, true);
    }
  };
  window.addEventListener('pointerdown', _tryUnlockAudio, true);
  window.addEventListener('touchend', _tryUnlockAudio, true);
  window.addEventListener('mousedown', _tryUnlockAudio, true);
  window.addEventListener('keydown', _tryUnlockAudio, true);
}

// ── 클라이언트 TTS 오디오 prefetch 캐시 ─────────────────────────────────
// presigned URL이 가리키는 mp3를 미리 받아 objectURL로 들고 있다가, 클릭 시
// 네트워크 왕복 없이 즉시 재생한다(클릭=즉시). objectstore가 CORS를 허용하므로
// fetch→blob 가능. 실패 시 prefetch는 null을 반환하고 getTextSound가 직접 재생으로 폴백.
const ttsBlobCache = new Map();   // key -> objectURL
const ttsInflight = new Map();    // key -> Promise<string|null>
const TTS_BLOB_CACHE_MAX = 500;

// presigned mp3 URL(원격) — 앱 네이티브 재생(농장 산책하기)에 넘겨 앱이 /tts/resolve 를 다시 부르지 않게 한다.
// 만료는 앱이 URL 의 X-Amz-Date/Expires 로 다시 판정하므로 여기서는 최신값만 들고 있는다.
const ttsUrlCache = new Map();    // key -> presigned URL

export const ttsVoiceFor = (lang) => {
  try {
    const tv = JSON.parse(localStorage.getItem('ttsVoices') || '{}');
    return tv && tv[lang] ? tv[lang] : '';
  } catch (e) { return ''; }
};

const ttsCacheKey = (text, lang) => `${lang}::${ttsVoiceFor(lang)}::${text}`;

// 백엔드 /tts/resolve만 호출해 presigned mp3 URL을 받는다(다운로드/blob 없음 → 빠름).
// 캐시 miss(비로그인 등)나 실패 시 null. <audio>에 직접 물려 progressive 재생하는 용도.
export const resolveTtsUrl = async (text, lang) => {
  const t = (text ?? '').trim();
  if (!t || !SUPPORTED_TTS_LANGS.includes(lang)) return null;
  try {
    const fetchData = { text: t, language: lang };
    const v = ttsVoiceFor(lang);
    if (v) fetchData.voice = v;
    const data = await fetchDataAsync(`${backendUrl}/tts/resolve`, 'GET', fetchData);
    const url = (data && data.url) || null;
    if (url) {
      if (ttsUrlCache.size >= TTS_BLOB_CACHE_MAX) ttsUrlCache.delete(ttsUrlCache.keys().next().value);
      ttsUrlCache.set(ttsCacheKey(t, lang), url);
    }
    return url;
  } catch (e) {
    return null;
  }
};

// 이미 받아 둔 presigned URL(없으면 null). 네트워크를 타지 않는다.
export const peekTtsUrl = (text, lang) => ttsUrlCache.get(ttsCacheKey((text ?? '').trim(), lang)) || null;

// 전역 동시성 상한 — resolve→mp3 다운로드→blob 생성을 앱 전체에서 최대 N개만 동시에 진행.
// 사용자가 직접 누른 재생(priority)은 상한·대기열을 건너뛰어 즉시 시작한다.
const TTS_PREFETCH_MAX_CONCURRENT = 4;
let ttsActive = 0;
const ttsWaiting = [];            // { key, start } 대기열(FIFO)
const ttsWaitingByKey = new Map(); // key -> 대기 항목(우선순위 승격용)

const pumpTtsQueue = () => {
  while (ttsActive < TTS_PREFETCH_MAX_CONCURRENT && ttsWaiting.length > 0) {
    const item = ttsWaiting.shift();
    if (item.started) continue; // 승격되어 이미 시작됨
    ttsWaitingByKey.delete(item.key);
    item.start();
  }
};

// 단일 텍스트의 mp3를 미리 받아 objectURL 캐시에 저장. 반환: objectURL | null
// opts.priority=true(클릭 재생 등): 동시성 상한을 무시하고 즉시 실행(대기 중이던 동일 키는 승격).
export const prefetchTextSound = (text, lang, opts) => {
  const t = (text ?? '').trim();
  if (!t || !SUPPORTED_TTS_LANGS.includes(lang)) return Promise.resolve(null);
  const key = ttsCacheKey(t, lang);
  if (ttsBlobCache.has(key)) return Promise.resolve(ttsBlobCache.get(key));
  const priority = !!(opts && opts.priority);
  if (ttsInflight.has(key)) {
    if (priority) {
      const w = ttsWaitingByKey.get(key);
      if (w && !w.started) { ttsWaitingByKey.delete(key); w.start(); }
    }
    return ttsInflight.get(key);
  }

  const run = async () => {
    try {
      const url = await resolveTtsUrl(t, lang);
      if (!url) return null;
      const resp = await fetch(url);
      if (!resp.ok) return null;
      const blob = await resp.blob();
      const objectUrl = URL.createObjectURL(blob);
      // 간단 FIFO 상한 관리
      if (ttsBlobCache.size >= TTS_BLOB_CACHE_MAX) {
        const firstKey = ttsBlobCache.keys().next().value;
        const oldUrl = ttsBlobCache.get(firstKey);
        ttsBlobCache.delete(firstKey);
        try { URL.revokeObjectURL(oldUrl); } catch (e) { /* noop */ }
      }
      ttsBlobCache.set(key, objectUrl);
      return objectUrl;
    } catch (e) {
      return null; // 실패 시 폴백(직접 재생)에 맡김
    }
  };

  const p = new Promise((resolve) => {
    const item = { key, started: false };
    item.start = () => {
      if (item.started) return;
      item.started = true;
      ttsActive += 1;
      run().then(resolve).finally(() => {
        ttsActive -= 1;
        ttsInflight.delete(key);
        pumpTtsQueue();
      });
    };
    if (priority || ttsActive < TTS_PREFETCH_MAX_CONCURRENT) {
      item.start();
    } else {
      ttsWaiting.push(item);
      ttsWaitingByKey.set(key, item);
    }
  });
  ttsInflight.set(key, p);
  return p;
};

// 목록을 동시성 제한으로 prefetch. 학습/테스트/결과 진입 시 백그라운드 호출.
// onProgress(done, total): 항목 하나가 prefetch될 때마다 진행률 콜백(선택) — 준비 화면 프로그래스바용.
export const prefetchTtsList = async (items, concurrency = 4, onProgress = null) => {
  if (!Array.isArray(items) || items.length === 0) return;
  const seen = new Set();
  const queue = [];
  for (const it of items) {
    const t = (it?.text ?? '').trim();
    const lang = it?.language;
    if (!t || !SUPPORTED_TTS_LANGS.includes(lang)) continue;
    const k = `${lang}::${t}`;
    if (seen.has(k)) continue;
    seen.add(k);
    queue.push({ text: t, lang });
  }
  const total = queue.length;
  if (total === 0) return;
  let done = 0;
  let idx = 0;
  const worker = async () => {
    while (idx < queue.length) {
      const cur = queue[idx++];
      await prefetchTextSound(cur.text, cur.lang);
      done += 1;
      if (typeof onProgress === 'function') {
        try { onProgress(done, total); } catch (e) { /* 콜백 오류는 무시 */ }
      }
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(concurrency, total) }, worker)
  );
};

// 백엔드 /tts/resolve가 objectstore presigned URL을 JSON으로 반환 → 직접 재생.
// 클라이언트 blob 캐시에 있으면 네트워크 없이 즉시 재생, 없으면 받아서(생성 포함) 재생.
// 캐시 미스(비로그인 등)면 url이 없으므로 조용히 종료한다.
// onMeta: 오디오 메타데이터 로드 시 실제 재생 길이(초)를 전달하는 콜백(선택).
//         ripple 등 시각 효과를 실제 재생 시간에 동기화하는 데 사용한다.
// rate: 재생 배속(선택, 기본 1). 듣고 받아쓰기(listenArrange)의 "0.7배속 다시 듣기" 전용 —
//       sharedAudio 는 앱 전체가 공유하는 단일 인스턴스라, 다음 호출이 rate를 명시하지 않으면
//       항상 1로 되돌려 다른 화면(예: 사지선다 듣기)이 느려진 채로 남지 않게 한다.
// 다른 오디오 경로(Web Audio 로 직접 재생하는 느린 단어별 재생 등)가 getTextSound/stopCurrentSound 에
// 선점당해 같이 멈추도록 등록하는 훅.
const soundPreemptHooks = new Set();
export const registerSoundPreempt = (fn) => { soundPreemptHooks.add(fn); };
const runPreemptHooks = () => {
  soundPreemptHooks.forEach((fn) => { try { fn(); } catch (e) { /* noop */ } });
};

// 세션 시작 버튼 등 사용자 제스처의 동기 스택에서 호출 — 공유 AudioContext 를 깨워 둔다.
// 이후 라우트 전환·await 뒤(제스처 밖)에서 시작하는 첫 자동 재생이 suspended 로 무음이 되는 걸 막는다.
export const unlockTtsAudio = () => {
  try {
    const ctx = getAudioCtx();
    if (ctx && ctx.state !== 'running') ctx.resume().catch(() => { /* noop */ });
  } catch (e) { /* noop */ }
};

// ── Web Audio 기반 TTS 재생 ───────────────────────────────────────────
const IS_IOS = typeof navigator !== 'undefined'
  && (/iP(hone|ad|od)/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
const STALL_CHECK_MS = 550;
const TTS_DECODED_MAX = 60;
const ttsDecoded = new Map(); // key -> AudioBuffer (FIFO)

const setPreservesPitch = (el) => {
  try {
    el.preservesPitch = true;
    el.webkitPreservesPitch = true;
    el.mozPreservesPitch = true;
  } catch (e) { /* noop */ }
};

const decodeTtsBuffer = async (ctx, audioUrl, key) => {
  if (ttsDecoded.has(key)) return ttsDecoded.get(key);
  const resp = await fetch(audioUrl); // objectURL(blob) — 네트워크 없음
  const ab = await resp.arrayBuffer();
  const buf = await new Promise((resolve, reject) => {
    try {
      const ret = ctx.decodeAudioData(ab, resolve, reject);
      if (ret && typeof ret.then === 'function') ret.then(resolve, reject);
    } catch (e) { reject(e); }
  });
  if (ttsDecoded.size >= TTS_DECODED_MAX) ttsDecoded.delete(ttsDecoded.keys().next().value);
  ttsDecoded.set(key, buf);
  return buf;
};

// 소리가 실제로 끝나는 지점(초) — 버퍼 끝에서부터 무음(|샘플| < -40dB)을 걷어낸 위치 + 여유 0.1초.
// Edge TTS 일본어 단독 글자 mp3 는 1.87초 중 소리가 0.5초 남짓이고 나머지 1.3초 이상이 무음 꼬리라
// (2026-10-25 objectstore 실측), 파일 끝(onended)을 기다리면 "소리는 끝났는데 한참 뒤에야" 끝 신호가 온다.
const ttsAudibleEnd = new WeakMap(); // AudioBuffer -> seconds
const audibleEndOf = (buf) => {
  if (ttsAudibleEnd.has(buf)) return ttsAudibleEnd.get(buf);
  let last = -1;
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const data = buf.getChannelData(c);
    for (let i = data.length - 1; i > last; i--) {
      if (Math.abs(data[i]) > 0.01) { last = i; break; }
    }
  }
  const end = last < 0 ? buf.duration : Math.min(buf.duration, last / buf.sampleRate + 0.1);
  ttsAudibleEnd.set(buf, end);
  return end;
};

// HTMLAudio 경로(iOS)용 — 같은 blob 을 디코드해(캐시) 소리 끝 지점만 구한다. 실패하면 null.
const audibleEndForUrl = async (audioUrl, key) => {
  const ctx = getAudioCtx();
  if (!ctx) return null;
  try {
    return audibleEndOf(await decodeTtsBuffer(ctx, audioUrl, key));
  } catch (e) {
    return null;
  }
};

// ── 앱 네이티브 발음 재생 ──────────────────────────────────────────────
// 웹이 받아 둔 mp3(blob)를 base64 로 앱에 넘기고, 앱이 재생·끝을 알려 준다(audio_tts_event).
const nativeB64 = new Map(); // key -> base64 (FIFO)
const hashKey = (str) => { let h = 5381; for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0; return `t${(h >>> 0).toString(36)}${str.length}`; };
const blobB64 = async (audioUrl, key) => {
  if (nativeB64.has(key)) return nativeB64.get(key);
  const blob = await (await fetch(audioUrl)).blob();
  const b64 = await new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result).split(',')[1] || '');
    fr.onerror = reject;
    fr.readAsDataURL(blob);
  });
  if (nativeB64.size >= 120) nativeB64.delete(nativeB64.keys().next().value);
  nativeB64.set(key, b64);
  return b64;
};
const playViaNative = async (audioUrl, key, rate, onMeta, requestId) => {
  let data;
  try { data = await blobB64(audioUrl, key); } catch (e) { return null; }
  if (requestId !== currentRequestId) return true;
  if (!data) return null;
  const id = `tts${requestId}`;
  return new Promise((resolve) => {
    let started = false;
    let done = false;
    let startTimer = null;
    let watchdog = null;
    const finish = (v) => {
      if (done) return;
      done = true;
      off();
      if (startTimer) clearTimeout(startTimer);
      if (watchdog) clearTimeout(watchdog);
      if (currentCleanup === cleanup) currentCleanup = null;
      if (currentAudioResolve === resolve) currentAudioResolve = null;
      resolve(v);
    };
    const cleanup = () => { sendAudio('audio_tts_stop', { id }); finish(true); };
    const off = onAudioEvent((type, p) => {
      if (type !== 'audio_tts_event' || p.id !== id) return;
      if (p.kind === 'start') {
        started = true;
        const dur = Number(p.duration);
        if (Number.isFinite(dur) && dur > 0) {
          if (typeof onMeta === 'function') { try { onMeta(dur); } catch (e) { /* noop */ } }
          watchdog = setTimeout(() => finish(true), (dur / (rate || 1) + 1.2) * 1000);
        }
      } else if (p.kind === 'end') finish(true);
      else if (p.kind === 'error') finish(started ? true : null);
    });
    currentCleanup = cleanup;
    currentAudioResolve = resolve;
    // 앱이 2.5초 안에 시작을 알리지 않으면 웹 재생으로 넘긴다
    startTimer = setTimeout(() => { if (!started) finish(null); }, 2500);
    sendAudio('audio_tts', { id, key: hashKey(key), data, rate: rate || 1 });
  });
};

// 공유 AudioContext 로 재생. 성공적으로 시작해 끝(또는 중단)나면 true 로 resolve,
// 컨텍스트 사용 불가/디코드 실패면 null(→ 호출부가 HTMLAudio 폴백).
// endAtAudible — 파일 끝 대신 소리가 끝나는 지점(audibleEndOf)에서 끝낸다(opt-in, getTextSound 참고).
const playViaWebAudio = async (audioUrl, key, rate, onMeta, requestId, endAtAudible = false) => {
  const ctx = getAudioCtx();
  if (!ctx) return null;
  try {
    if (ctx.state !== 'running') {
      await Promise.race([
        ctx.resume().catch(() => {}),
        new Promise((r) => setTimeout(r, 900)),
      ]);
      if (ctx.state !== 'running') return null;
    }
    const buf = await decodeTtsBuffer(ctx, audioUrl, key);
    if (requestId !== currentRequestId) return true; // 더 새 요청이 있음 — 조용히 종료
    if (typeof onMeta === 'function') {
      try { onMeta(buf.duration); } catch { /* noop */ }
    }
    return await new Promise((resolve) => {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = rate;
      src.connect(ctx.destination);
      let timer = null;
      const cleanup = () => {
        if (timer) { clearTimeout(timer); timer = null; }
        src.onended = null;
        try { src.stop(); } catch (e) { /* noop */ }
        try { src.disconnect(); } catch (e) { /* noop */ }
        if (currentCleanup === cleanup) currentCleanup = null;
        if (currentAudioResolve === resolve) currentAudioResolve = null;
        resolve(true);
      };
      src.onended = cleanup;
      timer = endAtAudible
        ? setTimeout(cleanup, (audibleEndOf(buf) / rate) * 1000) // 무음 꼬리는 기다리지 않는다
        : setTimeout(cleanup, (buf.duration / rate + 0.5) * 1000); // onended 누락 대비
      currentCleanup = cleanup;
      currentAudioResolve = resolve;
      src.start(0);
    });
  } catch (e) {
    console.warn('Web Audio TTS 재생 실패:', e);
    return null;
  }
};

// opts.endAtAudible — 재생 Promise 를 파일 끝이 아니라 소리가 끝나는 지점에서 resolve 한다(무음 꼬리 생략).
// 글자 학습(utils/scriptData.js)만 켠다 — 끝 신호를 기다려 "다음"을 여는 화면(2026-10-25 QA 4차).
export const getTextSound = async (text, lang, onMeta, rate = 1, opts = {}) => {
  const endAtAudible = !!opts?.endAtAudible;
  runPreemptHooks();
  // 오디오 unlock은 전역 gesture 리스너(_tryUnlockAudio)가 실제 첫 탭에서 처리한다.
  // 여기서(대개 gesture 밖에서 호출됨) prime하면 one-shot unlock을 헛되이 소모해
  // 자동재생이 영영 무음이 되므로, 여기서는 prime을 호출하지 않는다.

  // 이전 재생의 cleanup을 먼저 호출하여 리스너 제거 + resolve.
  if (currentCleanup) {
    currentCleanup();
    currentCleanup = null;
  }
  if (sharedAudio && !sharedAudio.paused) {
    sharedAudio.pause();
    sharedAudio.currentTime = 0;
  }
  if (currentAudioResolve) {
    currentAudioResolve();
    currentAudioResolve = null;
  }

  // 새로운 요청 ID 생성 (이전 요청과 구분하기 위해)
  const requestId = ++currentRequestId;

  try {
    // 1) 클라이언트 blob 캐시 동기 조회 → 있으면 네트워크 없이 즉시 재생
    const key = ttsCacheKey(text, lang);
    let audioUrl = ttsBlobCache.get(key) || null;

    // 2) blob 캐시 miss → mp3 blob을 받아 objectURL로 재생.
    //    presigned URL을 <audio>에 직접 물리면 응답 Content-Type에 따라 NotSupportedError가
    //    날 수 있으므로(캐시 미스 첫 클릭 무음 원인), blob을 받아 재생한다(느리지만 확실).
    //    prefetchTextSound가 resolve→fetch→objectURL 후 캐시까지 채운다(inflight 재사용).
    if (!audioUrl) {
      audioUrl = await prefetchTextSound(text, lang, { priority: true });
      // 받아오는 사이 더 새 요청이 왔으면 무효화
      if (requestId !== currentRequestId) {
        return;
      }
    }

    if (!audioUrl) {
      // 캐시 미스(비로그인) 또는 resolve/다운로드 실패 — 음성 없이 조용히 종료
      return;
    }

    const playRate = Number.isFinite(rate) && rate > 0 ? rate : 1;

    // 0순위: 앱 네이티브 재생(새 앱) — 앱에 다녀와도 첫 터치 없이 소리가 난다. 앱이 응답하지 않으면 아래 웹 재생으로.
    if (nativeAudioOn()) {
      const played = await playViaNative(audioUrl, key, playRate, onMeta, requestId);
      if (played !== null) return;
      if (requestId !== currentRequestId) return;
    }

    // 1순위: Web Audio(공유 AudioContext). Android WebView 에서 HTMLMediaElement 재생이 세션 도중
    // 통째로 멈추는(currentTime 정지) 사례가 있어 기본 경로로 쓴다. iOS 는 무음 스위치 정책 때문에
    // HTMLAudio 를 먼저 쓰고, 멈추면 Web Audio 로 폴백한다.
    // 느린 재생(rate != 1)은 Web Audio 가 음높이를 같이 낮추므로 HTMLAudio(preservesPitch)를 유지한다.
    if (!IS_IOS && playRate === 1) {
      const played = await playViaWebAudio(audioUrl, key, 1, onMeta, requestId, endAtAudible);
      if (played !== null) return;
      if (requestId !== currentRequestId) return;
    }

    if (!sharedAudio) sharedAudio = new Audio();
    sharedAudio.src = audioUrl;
    sharedAudio.playbackRate = playRate;
    setPreservesPitch(sharedAudio);

    // 오디오 재생 완료까지 기다리는 Promise 반환
    return new Promise((resolve) => {
      currentAudioResolve = resolve;

      let watchdog = null;
      let stallTimer = null;
      let audibleTimer = null;

      const cleanup = () => {
        sharedAudio.removeEventListener('ended', cleanup);
        sharedAudio.removeEventListener('error', cleanup);
        sharedAudio.removeEventListener('loadedmetadata', scheduleWatchdog);
        if (watchdog) { clearTimeout(watchdog); watchdog = null; }
        if (stallTimer) { clearTimeout(stallTimer); stallTimer = null; }
        if (audibleTimer) { clearTimeout(audibleTimer); audibleTimer = null; }
        if (currentCleanup === cleanup) currentCleanup = null;
        if (currentAudioResolve === resolve) {
          currentAudioResolve = null;
        }
        resolve();
      };

      // 'ended' 이벤트가 일부 환경(WebView/짧은 mp3)에서 누락될 수 있어,
      // 재생 길이 기반 안전 타이머로 반드시 종료 처리한다.
      const scheduleWatchdog = () => {
        const dur = sharedAudio.duration;
        if (Number.isFinite(dur) && dur > 0) {
          if (typeof onMeta === 'function') {
            try { onMeta(dur); } catch { /* 콜백 오류는 재생에 영향 주지 않음 */ }
          }
          if (watchdog) clearTimeout(watchdog);
          // playbackRate(0.7배속 등)만큼 실제 재생 시간이 늘어나므로 나눠서 계산한다 —
          // 안 그러면 느린 재생이 끝나기 전에 워치독이 먼저 잘라먹는다.
          const effectiveRate = sharedAudio.playbackRate || 1;
          watchdog = setTimeout(cleanup, (dur / effectiveRate + 0.4) * 1000);
        }
      };

      currentCleanup = cleanup;

      sharedAudio.addEventListener('ended', cleanup);
      sharedAudio.addEventListener('error', cleanup);
      sharedAudio.addEventListener('loadedmetadata', scheduleWatchdog);
      scheduleWatchdog(); // 메타데이터가 이미 로드된 경우 대비

      sharedAudio.play().then(() => {
        if (endAtAudible) {
          audibleEndForUrl(audioUrl, key).then((end) => {
            if (end == null || currentCleanup !== cleanup) return;
            const remain = Math.max(0, end - (sharedAudio.currentTime || 0)) / (sharedAudio.playbackRate || 1);
            audibleTimer = setTimeout(cleanup, remain * 1000);
          });
        }
        // 정지 감지: play() 는 성공하는데 currentTime 이 흐르지 않는 WebView 증상 → 같은 blob 을 Web Audio 로 재생.
        stallTimer = setTimeout(async () => {
          stallTimer = null;
          if (requestId !== currentRequestId || currentCleanup !== cleanup) return;
          if (sharedAudio.ended || sharedAudio.currentTime > 0.05) return;
          try { sharedAudio.pause(); } catch (e) { /* noop */ }
          console.warn('HTMLAudio 재생 정지 감지 → Web Audio 폴백');
          // HTMLAudio 쪽 리스너·워치독만 걷고, 호출자 Promise 는 폴백 재생이 끝날 때 resolve 한다.
          sharedAudio.removeEventListener('ended', cleanup);
          sharedAudio.removeEventListener('error', cleanup);
          sharedAudio.removeEventListener('loadedmetadata', scheduleWatchdog);
          if (watchdog) { clearTimeout(watchdog); watchdog = null; }
          if (audibleTimer) { clearTimeout(audibleTimer); audibleTimer = null; }
          currentCleanup = null;
          currentAudioResolve = null;
          // 중지(stopCurrentSound)가 폴백 재생을 끊을 수 있도록 playViaWebAudio 가 cleanup 슬롯을 점유한다.
          await playViaWebAudio(audioUrl, key, playRate, onMeta, requestId, endAtAudible);
          resolve();
        }, STALL_CHECK_MS);
      }).catch(err => {
        console.error('오디오 재생 실패:', err);
        cleanup();
      });
    });
  } catch (error) {
    console.error('TTS 요청 실패:', error);
  }
}

export const stopCurrentSound = () => {
  runPreemptHooks();
  if (nativeAudioOn()) sendAudio('audio_tts_stop', {});
  if (currentCleanup) {
    currentCleanup();
    currentCleanup = null;
  }
  if (sharedAudio && !sharedAudio.paused) {
    sharedAudio.pause();
    sharedAudio.currentTime = 0;
  }
  if (currentAudioResolve) {
    currentAudioResolve();
    currentAudioResolve = null;
  }
  currentRequestId++;
};

// 효과음 재생 함수
export const playButtonSound = (audioUrl) => {
  const audio = new Audio(audioUrl); // 효과음 파일 경로
  audio.volume = 0.5; // 볼륨 설정
  audio.play().catch(err => console.log('효과음 재생 실패:', err));
};
