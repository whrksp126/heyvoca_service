// 단어 묶음 → 문제. 문제 type: 'mc'(뜻 고르기) | 'match'(카드 맞추기) | 'spell'(뜻 보고 철자 쓰기) | 'sentence'(문장 조각 완성)
// 단어 모양: { id, word, reading?, ipa, pos, meaning, language, distractors?, ex }

/** 보기·조각 순서를 단어별 고정 시드로 섞는다(같은 문제는 같은 화면) */
export function shuffle(arr, seed) {
  const a = arr.slice()
  let s = Math.abs(seed) % 233280
  for (let i = a.length - 1; i > 0; i--) {
    s = (s * 9301 + 49297) % 233280
    const j = Math.floor((s / 233280) * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}
export const seedOf = (str, n = 0) => [...String(str)].reduce((a, c) => a + c.charCodeAt(0), 0) + n * 31

/** 뜻 고르기 — 서버가 준 오답 뜻(distractors)을 쓰고, 모자라면 같은 세션의 다른 단어 뜻으로 채운다
 * dir: 'w2m'(단어 보고 뜻) | 'listen'(단어 듣고 뜻) | 'm2w'(뜻 보고 단어 — 보기는 같은 세션의 다른 단어) */
export function mcQ(w, pool = [], n = 0, dir = 'w2m') {
  if (dir === 'm2w') {
    const others = shuffle(pool.filter((x) => x.id !== w.id && x.word !== w.word), seedOf(w.word, n))
    const seenW = new Set([w.word])
    const wrongW = []
    others.forEach((x) => { if (wrongW.length < 3 && !seenW.has(x.word)) { seenW.add(x.word); wrongW.push(x) } })
    if (wrongW.length >= 2) {
      const opts = [w, ...wrongW]
      const ord = shuffle(opts.map((_, i) => i), seedOf(w.word, n + 7))
      return { type: 'mc', dir, word: w, options: ord.map((k) => opts[k]), answer: ord.indexOf(0) }
    }
    dir = 'w2m' // 보기로 쓸 다른 단어가 모자라면 단어 → 뜻으로
  }
  const seen = new Set([w.meaning])
  const wrong = []
  ;(w.distractors || []).forEach((m, i) => {
    if (wrong.length < 3 && m && !seen.has(m)) { seen.add(m); wrong.push({ id: null, word: `${w.word}#${i}`, meaning: m, pos: '' }) }
  })
  shuffle(pool.filter((x) => x.id !== w.id), seedOf(w.word, n)).forEach((x) => {
    if (wrong.length < 3 && x.meaning && !seen.has(x.meaning)) { seen.add(x.meaning); wrong.push(x) }
  })
  const options = [w, ...wrong]
  const order = shuffle(options.map((_, i) => i), seedOf(w.word, n + 7))
  return { type: 'mc', dir, word: w, options: order.map((k) => options[k]), answer: order.indexOf(0) }
}

/** 카드 맞추기 — dir: 'w2m'(왼쪽 단어·오른쪽 뜻) | 'm2w'(왼쪽 뜻·오른쪽 단어) | 'listen'(단어 칸은 소리로만) */
export function matchQ(ws, dir = 'w2m', listen = []) {
  return { type: 'match', dir, listen, pairs: ws, meanings: shuffle(ws.map((_, k) => k), seedOf(ws.map((w) => w.word).join(''), 3)) }
}

/**
 * 문제 방향 고르기 — 설정(quiz_dir: w2m | m2w | mix, quiz_listen)에 따라 문제마다 방향을 정한다.
 * mix 는 번갈아, 듣기를 켜면 뜻 고르기·카드 맞추기 세 번에 한 번은 듣기 문제.
 */
export function dirPicker(opts = {}) {
  // 설정은 학습 중에도 바뀔 수 있어(더보기 → 문제 유형) 부를 때마다 opts 를 다시 읽는다
  let k = 0
  return {
    next() {
      const want = opts.quiz_dir || 'mix'
      const i = k++
      if (opts.quiz_listen !== false && (i % 3 === 2 || opts._listenAll)) return 'listen'
      if (want === 'mix') return i % 2 ? 'm2w' : 'w2m'
      return want
    },
    // 카드 맞추기 — 방향은 규칙대로, 듣기는 카드마다 따로(사지선다 위 카드 하나 = 카드 맞추기 단어 카드 하나).
    matchDir() {
      const want = opts.quiz_dir || 'mix'
      return want === 'mix' ? 'w2m' : want
    },
    /** 듣기로 낼 단어 카드 번호들 — 듣기를 켰으면 네 장 중 0~2장(대개 1~2장)을 무작위로 */
    matchListen(n) {
      if (opts.quiz_listen === false) return []
      const idx = Array.from({ length: n }, (_, i) => i)
      if (opts._listenAll) return idx
      const cnt = [0, 1, 1, 2, 2][Math.floor(Math.random() * 5)]
      return shuffle(idx, Math.floor(Math.random() * 1e6)).slice(0, cnt)
    },
    // 문장 완성도 듣기를 켜면 세 문제에 한 번은 보이는 쪽 문장을 가려 두고 소리로 맞힌다
    listen(i) { return opts.quiz_listen !== false && (i % 3 === 2 || !!opts._listenAll) },
    blank(i) { // 문장 완성 — 단어→뜻 이면 영어 보고 한글 조립, 뜻→단어 면 한글 보고 영어 조립
      const want = opts.quiz_dir || 'mix'
      if (want === 'w2m') return 'ko'
      if (want === 'm2w') return 'en'
      return i % 2 ? 'ko' : 'en'
    },
  }
}

export const spellQ = (w) => ({ type: 'spell', word: w })

export const canSentence = (w) => !!(w?.ex?.enChunks?.length >= 2 && w.ex.koChunks?.length >= 2)

const PUNCT_EDGE = /^(["'“‘(「『（]*)(.*?)([.,!?;:…"'”’)」』）。、？！：；]*)$/su

/** 문장 완성 — 위 학습 언어 · 아래 한글 고정. blank 쪽을 조각으로 완성 */
export function sentenceQ(w, blank, n = 0, listen = false) {
  const { en, ko } = w.ex
  // 조각 앞뒤의 문장부호(. , ? ! 。 、 따옴표 등)는 보기에서 떼어 답 자리에 미리 적어 둔다 —
  // 마침표가 붙은 조각은 '맨 끝 조각'이라는 힌트가 되기 때문
  const split = (t) => {
    const m = String(t).match(PUNCT_EDGE)
    const core = m ? m[2] : String(t)
    return core ? { pre: m ? m[1] : '', core, post: m ? m[3] : '' } : { pre: '', core: String(t), post: '' }
  }
  const raw = blank === 'en' ? w.ex.enChunks : w.ex.koChunks
  const parts = raw.map(split)
  const chunks = parts.map((x) => x.core)
  const marks = parts.map(({ pre, post }) => ({ pre, post }))
  const extra = ((blank === 'en' ? w.ex.enExtra : w.ex.koExtra) || []).map((t) => split(t).core)
  const all = [...chunks.map((t, k) => ({ id: `c${k}`, t, at: k })), ...extra.map((t, k) => ({ id: `x${k}`, t, at: -1 }))]
  // 일본어 문장은 띄어 쓰지 않는다
  const sep = blank === 'en' && w.language === 'ja' ? '' : ' '
  return { type: 'sentence', blank, en, ko, chunks, marks, sep, key: w, listen, bank: shuffle(all, seedOf(w.word, n + 11)) }
}

/** 이 문제가 다루는 단어들 */
export const wordsOf = (q) => (q.type === 'match' ? q.pairs : [q.type === 'sentence' ? q.key : q.word])
