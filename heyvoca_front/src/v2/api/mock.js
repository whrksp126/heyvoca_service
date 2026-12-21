// 더미 데이터 모드 — 로그인·백엔드 없이 v2 화면을 띄운다(화면 점검용).
// 기본은 실제 백엔드. 더미로 보려면 /v2?mock=default|empty|cleared|streak (sessionStorage 에 기억),
// 다시 실제로: /v2?mock=off. 또는 VITE_V2_MOCK=1 로 띄우면 항상 더미.

import { WEEK, SESSIONS, WEAK, MASTERED, STUDIED } from '../pages/stats/mock'

function mockFlag() {
  try {
    const q = new URLSearchParams(window.location.search).get('mock')
    if (q === 'off') sessionStorage.removeItem('hv2_mock')
    else if (q) sessionStorage.setItem('hv2_mock', q)
    return !!sessionStorage.getItem('hv2_mock')
  } catch {
    return false
  }
}
export const MOCK_ON = import.meta.env.VITE_V2_MOCK === '1' || mockFlag()

function scenario() {
  try {
    const q = new URLSearchParams(window.location.search).get('mock')
    if (q) sessionStorage.setItem('hv2_mock', q)
    return sessionStorage.getItem('hv2_mock') || 'default'
  } catch {
    return 'default'
  }
}

const inDays = (d, h = 0) => new Date(Date.now() + (d * 24 + h) * 3600e3).toISOString()

// 연속 학습 — 이번 주(월~일) 농작물. 수요일이 오늘인 예시: 월·화 학습, 수는 아직
const giftOpened = {}
function farmWeek(studiedToday) {
  const ti = (new Date().getDay() + 6) % 7
  const mon = new Date(Date.now() - ti * 864e5)
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(mon.getTime() + i * 864e5).toISOString().slice(0, 10)
    const state = i < ti ? (i === 1 && ti > 2 ? 'missed' : 'studied') : i === ti ? (studiedToday ? 'studied' : 'today') : 'future'
    let gift = null
    if ([2, 4, 6].includes(i)) {
      gift = giftOpened[i] ? { state: 'opened', reward: giftOpened[i] } : state === 'studied' ? { state: 'ready' } : state === 'missed' ? { state: 'missed' } : { state: 'waiting' }
      gift.big = i === 6
    }
    return { date: d, state, today: i === ti, gift }
  })
  return { week_start: days[0].date, today_idx: ti, stage: days.filter((x) => x.state === 'studied' || x.state === 'protected').length, days,
    harvest: [{ week: '2026-12-07', days: 7, kind: 'gold' }, { week: '2026-11-30', days: 5, kind: 'carrot' }, { week: '2026-11-23', days: 3, kind: 'carrot' }], gold: 1 }
}
function openGift(p) {
  const i = +p?.day
  const r = i === 6 ? [{ kind: 'gem', amount: 5 }, { kind: 'shield', amount: 1 }, { kind: 'gem', amount: 10 }][Math.floor(Math.random() * 3)] : { kind: 'gem', amount: 1 + Math.floor(Math.random() * 3) }
  giftOpened[i] = r
  if (r.kind === 'shield') store.owned.shield += 1
  return { reward: r, shields: store.owned.shield }
}

function home(s) {
  const base = {
    review_ready: s !== 'empty',
    today: { review_due: 6, review_done: 2, new_target: 5, new_done: 0, cleared: false },
    streak: { days: 6, best: 6, studied_today: false, week: [1, 1, 1, 1, 1, 1, 0], gifts: [null, null, 'purple', null, 'pink', null, 'yellow'], shields: store.owned.shield },
    level: { lv: 2, name: '첫 새싹', score: 30, next_threshold: 100, progress: 0.3 },
    last_session: null,
    cheer: 'default',
    cheer_params: {},
    // ↓ 새 필드(front_data_needs.md)
    daily: { done: 0, target: 10 },            // 데일리 챌린지: 오늘 학습한 단어 / 목표
    stats: { weak_count: 5 },                   // 보카 통계 카드: 취약 단어 수
    gift: { ends_at: inDays(21, 19) },          // 선물상자(이벤트) 마감 — 없으면 null
  }
  base.streak.farm = farmWeek(s === 'cleared')
  if (s === 'empty') return { ...base, today: { review_due: 0, review_done: 0, new_target: 0, new_done: 0, cleared: false }, streak: { ...base.streak, days: 0, week: [0, 0, 0, 0, 0, 0, 0] }, daily: { done: 0, target: 10 }, stats: { weak_count: 0 }, gift: null }
  if (s === 'cleared') return { ...base, today: { review_due: 6, review_done: 6, new_target: 5, new_done: 5, cleared: true }, streak: { ...base.streak, days: 7, studied_today: true }, daily: { done: 10, target: 10 } }
  if (s === 'streak') return { ...base, streak: { ...base.streak, days: 128, best: 128 } }
  return base
}

// 더미 안에서 바뀌는 값(아바타·프레임 변경) — 새로고침하면 초기화
const store = {
  motto: '매일 10분씩 기억 수확 중!', avatar: 'happy', frame: 'wood', gems: 240,
  owned: { shield: 2, combo: 0, hint: 5 },
  boughtBooks: new Set(),
  // 내 단어장(사전 '내 단어장' · 상점에서 사면 여기에 추가)
  myBooks: [
    { id: 'basic', title: '기초 영단어', cover: 'bk_daily', seed: 3, count: 24 },
    { id: 'mid300', title: '중급 필수 300 단어장', cover: 'bk_exam', seed: 11, count: 30 },
    { id: 'emotion', title: '감정 표현 단어장', cover: 'bk_theme', seed: 23, count: 18 },
    { id: 'travel', title: '여행 영어 필수 단어', cover: 'bk_daily', seed: 7, count: 22 },
    { id: 'biz', title: '비즈니스 이메일 표현', cover: 'bk_biz', seed: 15, count: 26 },
    { id: 'suneung', title: '수능 빈출 어휘', cover: 'bk_exam', seed: 19, count: 34 },
    { id: 'toeic_d1', title: '토익 Day 1 — 인사·채용', cover: 'bk_exam', seed: 27, count: 20 },
    { id: 'toeic_d2', title: '토익 Day 2 — 사무실', cover: 'bk_exam', seed: 31, count: 20 },
    { id: 'drama', title: '미드로 배우는 생활 표현', cover: 'bk_theme', seed: 35, count: 16 },
    { id: 'phrasal', title: '꼭 알아야 할 구동사', cover: 'bk_theme', seed: 39, count: 21 },
    { id: 'my1', title: '나만의 단어장 1', cover: 'it_emptybook', seed: 43, count: 9 },
    { id: 'my2', title: '오답 노트', cover: 'it_emptybook', seed: 47, count: 12 },
  ],
  settings: { daily_new: 5, show_examples: true, notify: { study: true, marketing: false, has_device: false }, theme: 'cream', learning_lang: 'en', lab: { recall_first: false, multi_lang: false }, study: { new_order: 'random', quiz_dir: 'mix', quiz_listen: true, auto_speak: true, sentence: false } },
}

const me = () => ({
  user: { id: 'mock-user', nickname: store.nickname || '건이건건', profile_image: null, avatar: store.avatar, frame: store.frame, costume: store.costume || '' },
  gem_cnt: store.gems,
  level: { lv: 4, name: '꾸준 물주기', score: 30, next_threshold: 100, progress: 0.3 },
})

// 프로필 화면(새 API) — front_data_needs.md
const profile = () => ({
  ...me(),
  started_at: '2026-12-05',
  motto: store.motto,
  // 기록 6칸 — 값이 없으면 칸은 남기고 '–'
  stats: {
    best_combo: { now: 9, best: 32 },       // 연속 정답
    weekly_words: 86,                        // 주간 학습량(이번 주 학습한 단어 수)
    streak_days: { now: 6, best: 24 },       // 연속 학습일
    learned_words: 128,                      // 학습 단어 수(한 번 이상 익힌 단어)
    perfect_count: 7,                        // 퍼펙트(전부 맞힌 학습 회차)
    tbd: null,                               // [미정]
  },
  // 업적 — 기존 6종 그대로. level 0 = 시작 전, next_goal 은 기준표 다음 레벨 문구(기존 '다음 …' 표기)
  achievements: {
    done: 29,
    total: 60,
    items: [
      { key: 'invite', name: '초대왕', lv: 0, max: 10, next_goal: '친구 초대 1명', badge: 'blue' },
      { key: 'attend', name: '출석왕', lv: 3, max: 10, next_goal: '누적 출석 50일', badge: 'purple' },
      { key: 'effort', name: '노력왕', lv: 6, max: 10, next_goal: '학습 300회', badge: 'orange' },
      { key: 'grit', name: '끈기왕', lv: 4, max: 10, next_goal: '연속 학습 21일', badge: 'green' },
      { key: 'reader', name: '독서왕', lv: 7, max: 10, next_goal: '단어장 40권 완독', badge: 'yellow' },
      { key: 'memory', name: '암기왕', lv: 10, max: 10, next_goal: null, badge: 'red' },
    ],
  },
})

// 학습·계정 설정(설정 화면) — 소리·진동·발음 자동 재생은 기기 저장(lib/feel/settings.js)이라 여기 없음
const settings = () => ({
  ...store.settings,                              // daily_new · show_examples · notify{study,marketing} · theme · learning_lang · lab
  account: { provider: 'google', linked: true, email: 'he***@gmail.com' }, // 진행 상황 저장(계정 연동)
  app_version: '1.1.10 (34)',                     // 앱이 알려 주는 버전(웹뷰 브릿지) — 더미
})

// 사전(새 API) — 단어 몇 개만
const ex = (en, ko) => ({ en, ko })
// senses = 품사별 뜻 묶음, examples = 예문 여러 개(화면은 앞 2개 + 전체 보기)
const DICT = {
  ambiguous: { ipa: '/æmˈbɪɡjuəs/', senses: [{ pos: '형용사', meanings: ['애매한', '모호한', '두 가지 이상으로 해석되는'] }], examples: [
    ex('The answer was ambiguous.', '그 답변은 애매모호했다.'), ex('His role in the project is ambiguous.', '그 프로젝트에서 그의 역할은 모호하다.'),
    ex('The ending of the movie is deliberately ambiguous.', '그 영화의 결말은 일부러 모호하게 만들어졌다.'), ex('Avoid ambiguous words in a contract.', '계약서에서는 애매한 단어를 피하세요.'),
    ex('Her smile was ambiguous.', '그녀의 미소는 알 듯 말 듯했다.')],
    mine: { in_book: true, status: 'learning', books: ['중급 필수 300 단어장'], store_books: ['비즈니스 핵심 어휘'] } },
  ambiguity: { ipa: '/ˌæmbɪˈɡjuːəti/', senses: [{ pos: '명사', meanings: ['애매함', '모호성'] }], examples: [
    ex('There is no ambiguity in the rules.', '규칙에 애매한 점은 없다.'), ex('The ambiguity of the message caused confusion.', '메시지의 모호함이 혼란을 일으켰다.')],
    mine: { in_book: false, books: [], store_books: ['토익 필수 800'] } },
  ambitious: { ipa: '/æmˈbɪʃəs/', senses: [{ pos: '형용사', meanings: ['야심 있는', '야심 찬'] }], examples: [
    ex('She is an ambitious student.', '그녀는 야심 찬 학생이다.'), ex('That is an ambitious plan.', '그건 야심 찬 계획이다.'), ex('He is ambitious for success.', '그는 성공에 대한 야망이 크다.')],
    mine: { in_book: false, books: [], store_books: [] } },
  ambivalent: { ipa: '/æmˈbɪvələnt/', senses: [{ pos: '형용사', meanings: ['반대 감정이 공존하는', '마음이 오락가락하는'] }], examples: [
    ex('He felt ambivalent about moving.', '그는 이사에 대해 마음이 복잡했다.')],
    mine: { in_book: false, books: [], store_books: [] } },
  essential: { ipa: '/ɪˈsenʃl/', senses: [{ pos: '형용사', meanings: ['필수적인', '본질적인'] }, { pos: '명사', meanings: ['필수품', '요점'] }], examples: [
    ex('Water is essential for life.', '물은 생명에 필수적이다.'), ex('Pack only the essentials.', '꼭 필요한 것만 챙겨라.'), ex('Sleep is essential to good health.', '잠은 건강에 꼭 필요하다.'),
    ex('It is essential that you arrive on time.', '제시간에 도착하는 것이 중요하다.')],
    mine: { in_book: true, stage: '튼튼하게 자람', books: ['기초 영단어'], store_books: [] } },
  inevitable: { ipa: '/ɪnˈevɪtəbl/', senses: [{ pos: '형용사', meanings: ['불가피한', '필연적인'] }, { pos: '명사', meanings: ['피할 수 없는 일'] }], examples: [
    ex('Change is inevitable.', '변화는 불가피하다.'), ex('We must accept the inevitable.', '우리는 피할 수 없는 일을 받아들여야 한다.')],
    mine: { in_book: false, books: [], store_books: ['수능 핵심 어휘'] } },
  nuance: { ipa: '/ˈnuːɑːns/', senses: [{ pos: '명사', meanings: ['미묘한 차이', '뉘앙스'] }, { pos: '동사', meanings: ['미묘한 차이를 주다'] }], examples: [
    ex('She understood every nuance.', '그녀는 모든 미묘한 차이를 이해했다.'), ex('Translation loses some nuance.', '번역하면 뉘앙스가 조금 사라진다.'), ex('He nuanced his answer carefully.', '그는 답에 미묘한 차이를 신중히 더했다.')],
    mine: { in_book: false, books: [], store_books: [] } },
  cooperate: { ipa: '/koʊˈɑːpəreɪt/', senses: [{ pos: '동사', meanings: ['협력하다', '협조하다'] }], examples: [
    ex('We need to cooperate.', '우리는 협력해야 한다.'), ex('The witness refused to cooperate with the police.', '목격자는 경찰에 협조하기를 거부했다.')],
    mine: { in_book: false, books: [], store_books: [] } },
  resilience: { ipa: '/rɪˈzɪliəns/', senses: [{ pos: '명사', meanings: ['회복력', '탄력성'] }], examples: [
    ex('She showed great resilience.', '그녀는 대단한 회복력을 보였다.'), ex('Resilience helps children grow.', '회복력은 아이들이 성장하는 데 도움이 된다.'), ex('The rubber has high resilience.', '그 고무는 탄력성이 높다.')],
    mine: { in_book: true, stage: '새싹', books: ['감정 표현 단어장'], store_books: [] } },
  vulnerable: { ipa: '/ˈvʌlnərəbl/', senses: [{ pos: '형용사', meanings: ['취약한', '연약한', '상처받기 쉬운'] }], examples: [
    ex('Children are vulnerable to colds in winter.', '아이들은 겨울에 감기에 걸리기 쉽다.'), ex('He felt vulnerable after the surgery.', '그는 수술 후 몸이 약해졌다고 느꼈다.'),
    ex('The system is vulnerable to attack.', '그 시스템은 공격에 취약하다.')],
    mine: { in_book: false, books: [], store_books: [] } },
}
const added = new Set()

// 단어 묶음 — 단어장 단어 목록 더미(시드로 돌려 가며 뽑는다)
const POOL = [
  ['abandon', '버리다'], ['ability', '능력'], ['absorb', '흡수하다'], ['accurate', '정확한'], ['achieve', '성취하다'], ['acquire', '얻다'],
  ['adapt', '적응하다'], ['adequate', '충분한'], ['admire', '존경하다'], ['advantage', '이점'], ['afford', '여유가 되다'], ['agenda', '안건'],
  ['ambiguous', '애매한'], ['analyze', '분석하다'], ['anticipate', '예상하다'], ['apparent', '명백한'], ['appreciate', '감사하다'], ['approach', '접근하다'],
  ['appropriate', '적절한'], ['arrange', '배열하다'], ['assume', '가정하다'], ['attach', '붙이다'], ['attempt', '시도하다'], ['available', '이용 가능한'],
  ['aware', '알고 있는'], ['benefit', '혜택'], ['budget', '예산'], ['candidate', '후보자'], ['capable', '유능한'], ['cooperate', '협력하다'],
  ['crucial', '결정적인'], ['deadline', '마감'], ['decline', '감소하다'], ['efficient', '효율적인'], ['essential', '필수적인'], ['estimate', '추정하다'],
  ['evaluate', '평가하다'], ['expand', '확장하다'], ['flexible', '유연한'], ['gradual', '점진적인'], ['inevitable', '불가피한'], ['nuance', '미묘한 차이'],
  ['negotiate', '협상하다'], ['obvious', '명백한'], ['priority', '우선순위'], ['reluctant', '꺼리는'], ['resilience', '회복력'], ['vulnerable', '취약한'],
]
const STAGES = ['새싹', '자라는 중', '튼튼하게 자람', '시들어 가요']
const pick = (seed, n) => Array.from({ length: Math.min(n, POOL.length) }, (_, i) => POOL[(seed * 7 + i * 5) % POOL.length])
const myWordSet = () => new Set(store.myBooks.flatMap((b) => pick(b.seed, b.count).map(([w]) => w)))
const bookWords = (b) => pick(b.seed, b.count).map(([word, meaning], i) => ({ word, meaning, stage: STAGES[(b.seed + i) % 7 % 4] }))
const myBooksList = () => ({
  all_count: myWordSet().size,
  books: store.myBooks.map((b) => ({ id: b.id, title: b.title, cover: b.cover, count: b.count })),
})
const myBookWords = (p) => {
  if (p?.id === 'all') {
    const seen = new Map()
    store.myBooks.forEach((b) => bookWords(b).forEach((w) => { if (!seen.has(w.word)) seen.set(w.word, w) }))
    return { id: 'all', title: '내 모든 단어', cover: null, words: [...seen.values()].sort((a, b) => a.word.localeCompare(b.word)) }
  }
  const b = store.myBooks.find((x) => x.id === p?.id)
  return b ? { id: b.id, title: b.title, cover: b.cover, words: bookWords(b) } : { error: 'not_found' }
}

// 상점(새 API) — 기획 시안(상점·단어장 스토어 / 학습 아이템) 그대로
const SHOP_BOOKS = [
  { id: 'toeic850', title: '토익 850+ 필수 영단어 200', category: 'exam', total: 200, new_words: 142, owned_words: 58, level: 3, price: 150, badge: '인기', cover: 'bk_toeic' },
  { id: 'daily150', title: '일상 회화 필수 구동사 150', category: 'daily', total: 150, new_words: 135, owned_words: 15, level: 2, price: 120, cover: 'bk_daily' },
  { id: 'biz250', title: '비즈니스 실무 영어 핵심 250', category: 'biz', total: 250, new_words: 210, owned_words: 40, level: 3, price: 180, badge: '추천', cover: 'bk_biz' },
  { id: 'travel120', title: '여행 영어 바로 쓰는 표현 120', category: 'theme', total: 120, new_words: 98, owned_words: 22, level: 1, price: 90, cover: 'bk_travel' },
  { id: 'suneung300', title: '수능 핵심 어휘 300', category: 'exam', total: 300, new_words: 260, owned_words: 40, level: 4, price: 200, cover: 'bk_suneung' },
  { id: 'basic100', title: '왕기초 생활 단어 100', category: 'daily', total: 100, new_words: 60, owned_words: 40, level: 1, price: 60, cover: 'bk_basic' },
]
const SHOP_ITEMS = [
  { key: 'shield', name: '연속 학습 보호권', desc: '복습을 하루 쉬어도 연속 학습 일수가 유지돼요!', price: 30, tone: 'yellow', badge: '인기' },
  { key: 'combo', name: '콤보 방패', desc: '문제를 1번 틀려도 콤보가 초기화되지 않아요!', price: 10, tone: 'mint' },
  { key: 'hint', name: '힌트 돋보기', desc: '도저히 모를 때 첫 글자나 예문 힌트를 보여 줘요', price: 2, tone: 'peach' },
]
const shop = () => ({
  gems: store.gems,
  categories: [{ key: 'all', label: '전체' }, { key: 'daily', label: '기초·일상' }, { key: 'exam', label: '시험·공인' }, { key: 'biz', label: '비즈니스' }, { key: 'theme', label: '테마별' }],
  empty_book: { price: 80 },
  books: SHOP_BOOKS.map((b) => ({ ...b, bought: store.boughtBooks.has(b.id) })),
  items: SHOP_ITEMS.map((it) => ({ ...it, owned: store.owned[it.key] || 0 })),
})
const SEED = { toeic850: 5, daily150: 9, biz250: 13, travel120: 17, suneung300: 21, basic100: 2 }
const SHOP_SHOW = 40 // 상세에서 보여 주는 단어 수(나머지는 '외 N개')
const shopBook = (p) => {
  const b = SHOP_BOOKS.find((x) => x.id === p?.id)
  if (!b) return { error: 'not_found' }
  const bought = store.boughtBooks.has(b.id)
  // 더미: 보유 비율(owned_words/total)에 맞춰 표본 단어의 보유 여부를 고르게 나눈다
  const ratio = b.owned_words / b.total
  const words = pick(SEED[b.id] || 1, SHOP_SHOW).map(([word, meaning], i) => ({
    word, meaning, owned: bought || Math.floor((i + 1) * ratio) > Math.floor(i * ratio),
  }))
  const owned = bought ? b.total : b.owned_words
  return { ...b, bought, words, counts: { all: b.total, new: b.total - owned, owned } }
}
const shopBuy = (p) => {
  const price = p?.kind === 'empty_book' ? 80 : p?.kind === 'book' ? SHOP_BOOKS.find((b) => b.id === p.id)?.price : SHOP_ITEMS.find((i) => i.key === p?.id)?.price
  if (price == null) return { error: 'not_found' }
  if (store.gems < price) return { error: 'not_enough_gems' }
  store.gems -= price
  if (p.kind === 'book') {
    store.boughtBooks.add(p.id)
    const b = SHOP_BOOKS.find((x) => x.id === p.id)
    store.myBooks.push({ id: b.id, title: b.title, cover: { daily: 'bk_daily', exam: 'bk_exam', biz: 'bk_biz', theme: 'bk_theme' }[b.category], seed: SEED[b.id] || 1, count: Math.min(b.total, SHOP_SHOW) })
  }
  if (p.kind === 'empty_book') store.myBooks.push({ id: `empty${store.myBooks.length}`, title: `나만의 단어장 ${store.myBooks.filter((x) => x.id.startsWith('empty')).length + 1}`, cover: 'it_emptybook', seed: 1, count: 0 })
  if (p.kind === 'item') store.owned[p.id] = (store.owned[p.id] || 0) + 1
  return { gems: store.gems }
}

const V2 = {
  'GET /stats': () => ({ week: WEEK, sessions: SESSIONS, weak: { ...WEAK, items: WEAK.items.slice(0, 10), more: true }, mastered: { ...MASTERED, more: false }, studied: { total: STUDIED.total, items: STUDIED.items, more: true } }),
  'GET /stats/studied': (p) => ({ items: STUDIED.all.slice((+p?.page || 0) * 10, (+p?.page || 0) * 10 + 10), more: false, total: STUDIED.total }),
  'GET /stats/mastered': () => ({ items: MASTERED.items, more: false, total: MASTERED.total }),
  'GET /items': () => ({ combo: store.owned.combo || 0, hint: store.owned.hint || 0, free_hint: store.freeHint ?? 3, gems: store.gems, streak: { current: +(new URLSearchParams(window.location.search).get('combo') || 3), status: 'ACTIVE', at_risk: null } }),
  'POST /combo/forfeit': () => V2['GET /items'](),
  'POST /items/use': (p) => {
    if (p?.key === 'hint' && (store.freeHint ?? 3) > 0) { store.freeHint = (store.freeHint ?? 3) - 1; return { ...V2['GET /items'](), used: 'free' } }
    if (!(store.owned[p?.key] > 0)) return { error: 'not_enough_items' }
    store.owned[p.key] -= 1
    return { ...V2['GET /items'](), used: 'item' }
  },
  'GET /stats/weak': (p) => ({ items: WEAK.items.slice((+p?.page || 0) * 10, (+p?.page || 0) * 10 + 10), more: false, total: WEAK.total }),
  'GET /stats/sessions': () => ({ items: [], more: false }),
  'GET /home': () => home(scenario()),
  'POST /streak/gift': openGift,
  'GET /me': me,
  'GET /settings': settings,
  'GET /profile': profile,
  'GET /shop': shop,
  'GET /shop/book': shopBook,
  'GET /study/new-candidates': () => ({ total: 8, words: [
    ['decide', '결정하다', 'A2'], ['invite', '초대하다', 'A2'], ['library', '도서관', 'A1'], ['hungry', '배고픈', 'A1'],
    ['carry', '나르다, 들고 가다', 'A2'], ['borrow', '빌리다', 'A2'], ['quiet', '조용한', 'A1'], ['travel', '여행하다', 'A1'],
  ].map(([word, meaning, level], i) => ({ id: 900 + i, word, meaning, level })) }),
  'GET /books': myBooksList,
  'GET /books/words': myBookWords,
  'POST /books/rename': (p) => { const b = store.myBooks.find((x) => x.id === p.id); if (b) b.title = String(p.title || '').trim().slice(0, 36) || b.title; return { id: p.id, title: b?.title, books: myBooksList() } },
  'POST /books/delete': (p) => { store.myBooks = store.myBooks.filter((x) => x.id !== p.id); return { books: myBooksList() } },
  'POST /me/nickname': (p) => { store.nickname = String(p.nickname || '').trim().slice(0, 12); return me() },
  'POST /settings': (p) => {
    const { notify, lab, study, ...rest } = p || {}
    Object.assign(store.settings, rest)
    if (notify) store.settings.notify = { ...store.settings.notify, ...notify }
    if (study) store.settings.study = { ...store.settings.study, ...study }
    if (lab) { store.settings.lab = { ...store.settings.lab, ...lab }; if (lab.multi_lang === false) store.settings.learning_lang = 'en' }
    return settings()
  },
  'POST /settings/device-token': () => store.settings.notify,
  'POST /shop/buy': shopBuy,
  'POST /me/motto': (p) => { store.motto = String(p?.motto || '').slice(0, 30); return { motto: store.motto } },
  'GET /dict/home': () => ({ recent: ['ambiguous', 'resilience', 'vulnerable'], recommended: ['essential', 'inevitable', 'nuance', 'cooperate', 'resilience'] }),
  'GET /dict/suggest': (p) => {
    const q = String(p?.q || '').trim().toLowerCase()
    // 연관 검색어 — 단어 + 대표 품사·뜻 한 줄(목록에서 미리 보기)
    return { items: q ? Object.keys(DICT).filter((w) => w.startsWith(q)).slice(0, 8).map((w) => ({ word: w, pos: DICT[w].senses[0].pos, meaning: DICT[w].senses[0].meanings.slice(0, 2).join(', ') })) : [] }
  },
  'GET /dict/word': (p) => {
    const w = String(p?.w || '').trim().toLowerCase()
    const d = DICT[w]
    if (!d) return { word: w, found: false }
    const mine = added.has(w) ? { ...d.mine, in_book: true, stage: d.mine.stage || '새싹', books: d.mine.books.length ? d.mine.books : ['내 단어장'] } : d.mine
    return { word: w, found: true, ...d, mine }
  },
  'POST /dict/add': (p) => { added.add(String(p?.w || '').toLowerCase()); return { ok: true } },
  'POST /me/avatar': (p) => { if (p?.avatar) store.avatar = p.avatar; if (p?.frame) store.frame = p.frame; if (p?.costume != null) store.costume = p.costume; return me() },
}
const V1 = {
  // 업적 달성 기준(기존 /mainpage/achievement_criteria) — 이름별 레벨 표
  '/mainpage/achievement_criteria': () => {
    const T = { 초대왕: ['친구 초대', '명', [1, 2, 3, 5, 7, 10, 15, 20, 30, 50]], 출석왕: ['누적 출석', '일', [1, 7, 14, 30, 50, 100, 150, 200, 300, 365]],
      노력왕: ['학습', '회', [1, 10, 30, 50, 100, 200, 300, 500, 700, 1000]], 끈기왕: ['연속 학습', '일', [3, 7, 14, 21, 30, 50, 70, 100, 150, 200]],
      독서왕: ['단어장', '권 완독', [1, 3, 5, 10, 15, 20, 30, 40, 50, 70]], 암기왕: ['단어', '개 암기', [10, 50, 100, 200, 300, 500, 700, 1000, 1500, 2000]] }
    return Object.fromEntries(Object.entries(T).map(([k, [a, b, vals]]) => [k, vals.map((v, i) => ({ level: i + 1, goal: `${a} ${v}${b}`, target_value: v, reward: (i + 1) * 2 }))]))
  },
  '/farm/today-tasks': () => ({ seeds_left: scenario() === 'empty' ? 0 : 40 }),
}

const delay = (v) => new Promise((r) => setTimeout(() => r(v), 120))

/** 더미 응답. 없는 경로는 null(호출 측에서 '더미 없음' 오류로 처리). */
export function mockV2(path, method, params) {
  const fn = V2[`${method.toUpperCase()} ${path.split('?')[0]}`]
  return fn ? delay(structuredClone(fn(params))) : null
}
export function mockV1(path) {
  const fn = V1[path.split('?')[0]]
  return fn ? delay(structuredClone(fn())) : null
}
