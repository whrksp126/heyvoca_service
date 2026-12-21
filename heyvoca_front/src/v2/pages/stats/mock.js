// 통계 화면 더미 데이터 — 백엔드 연결 전까지(docs/front_data_needs.md 'H16' 참고).
// 기준일: 오늘. 날짜는 오늘로부터 며칠 전(ago)으로 적고 화면에서 계산한다.

const w = (word, meaning, pos = '명사') => ({ word, meaning, pos })

/** 이번 주(월~일) 하루별 — min: 학습 시간(분), words: 학습한 단어 수, sessions: 학습 횟수 */
export const WEEK = {
  days: [
    { min: 12, words: 24, sessions: 2 },
    { min: 0, words: 0, sessions: 0 },
    { min: 18, words: 35, sessions: 3 },
    { min: 9, words: 15, sessions: 1 },
    { min: 21, words: 42, sessions: 3 },
    { min: 6, words: 10, sessions: 1 },
    { min: 0, words: 0, sessions: 0 },
  ],
  last: { min: 52, words: 98, sessions: 7 }, // 지난주 합계
}

/** 최근 학습 기록 — type: review(단어 학습) | new(신규 단어 학습) */
export const SESSIONS = [
  { id: 's1', type: 'review', ago: 0, time: '21:14', sec: 262, questions: 11, correct: 9,
    words: [
      { ...w('happy', '행복한, 기쁜', '형용사'), ok: true, badge: 'master' }, { ...w('family', '가족'), ok: true }, { ...w('window', '창문'), ok: true },
      { ...w('kitchen', '부엌'), ok: true }, { ...w('weather', '날씨'), ok: true, badge: 'master' }, { ...w('apple', '사과'), ok: true },
      { ...w('early', '일찍, 이른', '부사'), ok: true }, { ...w('answer', '대답하다', '동사'), ok: false, badge: 'weak' },
      { ...w('travel', '여행하다', '동사'), ok: false, badge: 'weak' }, { ...w('remember', '기억하다', '동사'), ok: true, badge: 'hint' },
    ] },
  { id: 's2', type: 'new', ago: 0, time: '08:32', sec: 318, learned: 3, known: 2,
    words: [
      { ...w('decide', '결정하다', '동사'), badge: 'learned' }, { ...w('library', '도서관'), badge: 'learned' }, { ...w('carry', '나르다, 들고 가다', '동사'), badge: 'learned' },
      { ...w('invite', '초대하다', '동사'), badge: 'known' }, { ...w('hungry', '배고픈', '형용사'), badge: 'known' },
    ] },
  { id: 's3', type: 'review', ago: 1, time: '22:05', sec: 410, questions: 12, correct: 12,
    words: [
      { ...w('borrow', '빌리다', '동사'), ok: true, badge: 'master' }, { ...w('quiet', '조용한', '형용사'), ok: true }, { ...w('bright', '밝은', '형용사'), ok: true },
      { ...w('library', '도서관'), ok: true }, { ...w('tired', '피곤한', '형용사'), ok: true }, { ...w('busy', '바쁜', '형용사'), ok: true },
    ] },
  { id: 's4', type: 'review', ago: 1, time: '12:40', sec: 205, questions: 10, correct: 6,
    words: [
      { ...w('dangerous', '위험한', '형용사'), ok: false, badge: 'weak' }, { ...w('angry', '화난', '형용사'), ok: true },
      { ...w('weather', '날씨'), ok: false, badge: 'weak' }, { ...w('borrow', '빌리다', '동사'), ok: true },
      { ...w('lend', '빌려주다', '동사'), ok: false, badge: 'weak' }, { ...w('kitchen', '부엌'), ok: true },
    ] },
  { id: 's5', type: 'new', ago: 2, time: '19:18', sec: 276, learned: 4, known: 1,
    words: [
      { ...w('borrow', '빌리다', '동사'), badge: 'learned' }, { ...w('lend', '빌려주다', '동사'), badge: 'learned' }, { ...w('quiet', '조용한', '형용사'), badge: 'learned' },
      { ...w('bright', '밝은', '형용사'), badge: 'learned' }, { ...w('tired', '피곤한', '형용사'), badge: 'known' },
    ] },
  { id: 's6', type: 'review', ago: 3, time: '07:55', sec: 188, questions: 9, correct: 8,
    words: [{ ...w('family', '가족'), ok: true }, { ...w('window', '창문'), ok: true }, { ...w('early', '일찍, 이른', '부사'), ok: false, badge: 'weak' }] },
  { id: 's7', type: 'review', ago: 4, time: '21:30', sec: 330, questions: 12, correct: 10,
    words: [{ ...w('happy', '행복한, 기쁜', '형용사'), ok: true }, { ...w('answer', '대답하다', '동사'), ok: false, badge: 'weak' }] },
  { id: 's8', type: 'new', ago: 4, time: '08:10', sec: 240, learned: 5, known: 0,
    words: [{ ...w('weather', '날씨'), badge: 'learned' }, { ...w('travel', '여행하다', '동사'), badge: 'learned' }] },
]

/** 취약 단어 — 자주 틀린 순. total 은 전체 개수(목록은 앞부분만 내려온다고 가정) */
export const WEAK = {
  total: 412,
  items: [
    { ...w('answer', '대답하다', '동사'), wrong: 5, seen: 8, lastAgo: 0, history: [0, 1, 4, 6, 9] },
    { ...w('travel', '여행하다', '동사'), wrong: 4, seen: 7, lastAgo: 0, history: [0, 2, 5, 8] },
    { ...w('dangerous', '위험한', '형용사'), wrong: 4, seen: 6, lastAgo: 1, history: [1, 3, 7, 10] },
    { ...w('lend', '빌려주다', '동사'), wrong: 3, seen: 5, lastAgo: 1, history: [1, 4, 6] },
    { ...w('weather', '날씨'), wrong: 3, seen: 9, lastAgo: 1, history: [1, 5, 12] },
    { ...w('early', '일찍, 이른', '부사'), wrong: 2, seen: 6, lastAgo: 3, history: [3, 8] },
    { ...w('remember', '기억하다', '동사'), wrong: 2, seen: 5, lastAgo: 4, history: [4, 9] },
    { ...w('borrow', '빌리다', '동사'), wrong: 2, seen: 7, lastAgo: 5, history: [5, 11] },
    { ...w('quiet', '조용한', '형용사'), wrong: 2, seen: 4, lastAgo: 6, history: [6, 10] },
    { ...w('bright', '밝은', '형용사'), wrong: 1, seen: 3, lastAgo: 6, history: [6] },
    { ...w('carry', '나르다, 들고 가다', '동사'), wrong: 1, seen: 4, lastAgo: 7, history: [7] },
    { ...w('invite', '초대하다', '동사'), wrong: 1, seen: 3, lastAgo: 8, history: [8] },
  ],
}

/** 헷갈림 — 서로 바꿔 고른 단어 짝. count = 헷갈린 횟수 */
export const MASTERED = {
  total: 26,
  items: [
    { ...w('family', '가족', '명사'), seen: 6, right: 6, run: 6, lastAgo: 0 },
    { ...w('happy', '행복한', '형용사'), seen: 5, right: 5, run: 5, lastAgo: 0 },
    { ...w('window', '창문', '명사'), seen: 5, right: 4, run: 4, lastAgo: 1 },
    { ...w('apple', '사과', '명사'), seen: 4, right: 4, run: 4, lastAgo: 1 },
    { ...w('kitchen', '부엌', '명사'), seen: 4, right: 3, run: 3, lastAgo: 2 },
    { ...w('travel', '여행하다', '동사'), seen: 3, right: 3, run: 3, lastAgo: 3 },
  ],
}

export const CONFUSED = {
  total: 37,
  items: [
    { a: w('borrow', '빌리다', '동사'), b: w('lend', '빌려주다', '동사'), count: 4, lastAgo: 1 },
    { a: w('quiet', '조용한', '형용사'), b: w('quite', '꽤, 상당히', '부사'), count: 3, lastAgo: 2 },
    { a: w('kitchen', '부엌'), b: w('chicken', '닭, 닭고기'), count: 3, lastAgo: 3 },
    { a: w('weather', '날씨'), b: w('whether', '~인지 아닌지', '접속사'), count: 2, lastAgo: 1 },
    { a: w('tired', '피곤한', '형용사'), b: w('tried', '노력했다', '동사'), count: 2, lastAgo: 4 },
    { a: w('angry', '화난', '형용사'), b: w('hungry', '배고픈', '형용사'), count: 2, lastAgo: 5 },
    { a: w('desert', '사막'), b: w('dessert', '디저트'), count: 1, lastAgo: 6 },
  ],
}

// 학습한 단어 전부 — 최근에 본 순
export const STUDIED = (() => {
  const all = [...WEAK.items.map((w) => ({ ...w, right: w.seen - w.wrong })), ...MASTERED.items]
  const items = all.map((w, i) => ({ id: w.id ?? 900 + i, word: w.word, meaning: w.meaning, pos: w.pos, seen: w.seen, right: w.right, lastAgo: Math.min(w.lastAgo ?? 0, 6) }))
    .sort((a, b) => a.lastAgo - b.lastAgo)
  return { total: 64, items: items.slice(0, 10), more: true, all: items }
})()
