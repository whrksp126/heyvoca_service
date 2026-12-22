// 학습 세션 진행 — '슬라이드 줄(queue)'을 상황에 따라 늘려 가는 연출가(director).
// 슬라이드 종류:
//   { kind: 'q', q, role }   문제 — role: main(일반) | sentence(실전 예문) | pretest(아는지 확인) | learn(새 단어 익히기) | retry(복습)
//   { kind: 'guide', g, data } 안내 — g: know | sentence | retry | combo | … (GUIDES 에 추가만 하면 어디서든 끼워 넣을 수 있다)
//   { kind: 'info', w }      새 단어 정보
// after(): 채점 직후, 다음 슬라이드 앞에 끼워 넣을 것들 / end(): 줄이 끝났을 때 이어 붙일 것들(없으면 세션 종료)
import { canSentence, dirPicker, matchQ, mcQ, sentenceQ, spellQ } from './build'

let uid = 0
const id = () => `s${++uid}`
const Q = (q, role) => ({ id: id(), kind: 'q', q, role })
const G = (g, data) => ({ id: id(), kind: 'guide', g, data })
const INFO = (w) => ({ id: id(), kind: 'info', w })

/** 안내 슬라이드 문구 — art 는 LearnScreen 의 GUIDE_ART 키 */
export const GUIDES = {
  know: { art: 'know', title: '이 단어를 아시나요?', sub: () => `뜻을 보고 철자를 써 보세요.\n알면 바로 다음 단어로 넘어가요.`, cta: '확인해 볼게요' },
  sentence: { art: 'sentence', title: '실전 예문으로\n학습해 봐요', sub: () => '단어가 실제 문장에서\n어떻게 쓰이는지 맞혀 봐요.', cta: '시작하기' },
  retry: { art: 'retry', title: '틀렸던 단어를\n다시 봐요', sub: (d) => `${d.n}개 단어를 맞힐 때까지 반복해요.\n지금 다시 보면 오래 기억나요!`, cta: '복습 시작' },
  combo: { art: 'combo', title: (d) => `${d.n}콤보 달성!`, sub: (d) => (d.n >= 10 ? '번개처럼 전부 맞혔어요!\n완벽한 집중력이에요.' : '번개처럼 빨라졌어요!\n이 기세 그대로 가 봐요.'), cta: '계속하기', celebrate: true },
  sentenceOnly: { art: 'sentence', title: '실전 예문\n학습', sub: (d) => `배운 단어 ${d.n}개로 문장을 완성해 봐요.\n문장 속에서 쓰임을 익혀요.`, cta: '시작하기' },
}

/**
 * 학습 중 문제 유형을 바꾸면 — from 번째 슬라이드부터 뜻 고르기·카드 맞추기·문장 완성 문제를 새 방향으로 다시 만든다.
 * (철자 쓰기·아는지 확인·안내·정보 슬라이드는 그대로) 바뀐 슬라이드는 새 id 라 화면이 새로 그려진다.
 */
export function rebuildFrom(queue, from, words, opts) {
  const dp = dirPicker(opts)
  let k = 0
  return queue.map((it, i) => {
    if (i < from || it.kind !== 'q' || it.role === 'pretest') return it
    const q = it.q
    let nq = null
    if (q.type === 'mc') nq = mcQ(q.word, words, 0, dp.next())
    else if (q.type === 'match') nq = matchQ(q.pairs, dp.matchDir(), dp.matchListen(q.pairs.length))
    else if (q.type === 'sentence') { nq = sentenceQ(q.key, dp.blank(k), 0, dp.listen(k)); k++ }
    if (!nq) return it
    return { ...it, id: id(), q: { ...q, ...nq } }
  })
}

const wrongWords = (r) => (r.items || []).filter((x) => !x.ok).map((x) => x.w)

/** 틀린 단어 → 다시 풀 문제(유형은 원래 문제를 따르고, 카드 맞추기는 뜻 고르기로) */
function retryOf(q, w, round, pool) {
  if (q.type === 'spell') return spellQ(w)
  if (q.type === 'sentence') return sentenceQ(w, q.blank, round + 1)
  return mcQ(w, pool, round + 1, q.dir === 'listen' || q.type === 'match' ? (q.dir === 'm2w' ? 'm2w' : 'w2m') : q.dir)
}

/** 단어 학습 일반 유형 — 뜻 고르기 → 철자 → 카드 맞추기(4개) → 뜻 고르기·철자 번갈아 */
// 실험실 '먼저 떠올려 보기'가 켜져 있으면 카드 맞추기는 빼고(떠올려 보기와 맞지 않는 유형) 뜻 고르기·철자만
function reviewMain(words, dp, noMatch = false) {
  const out = []
  let i = 0
  const solo = (w) => (out.filter((q) => q.type !== 'match').length % 2 ? spellQ(w) : mcQ(w, words, 0, dp.next()))
  while (i < words.length) {
    if (!noMatch && i === 2 && words.length - i >= 4) { out.push(matchQ(words.slice(i, i + 4), dp.matchDir(), dp.matchListen(4))); i += 4; continue }
    out.push(solo(words[i])); i += 1
  }
  return out
}

function base(all) {
  const pool = new Map() // 단어 → 다시 풀 문제
  let round = 0
  let retryStarted = false
  return {
    pool,
    save: () => ({ pool: [...pool.entries()], round, retryStarted }),
    load(x) { if (!x) return; pool.clear(); (x.pool || []).forEach(([k, v]) => pool.set(k, v)); round = x.round || 0; retryStarted = !!x.retryStarted },
    // hit: 이번 채점으로 넘어선 전역 콤보 축하 기준(5·10·20…, 없으면 0) — 화면이 계산해 넘긴다
    common(item, r, hit) {
      const out = []
      if (hit) out.push(G('combo', { n: hit }))
      wrongWords(r).forEach((w) => pool.set(w.id, retryOf(item.q, w, round, all)))
      return out
    },
    retryTail() {
      if (!pool.size) return []
      round += 1
      const qs = [...pool.values()].map((q) => Q(q, 'retry'))
      const n = pool.size
      pool.clear()
      if (retryStarted) return qs
      retryStarted = true
      return [G('retry', { n }), ...qs]
    },
  }
}

/** 단어 학습 — 단어 문제만(뜻 고르기·철자·카드 맞추기) → 틀린 단어 반복. 실전 예문은 홈의 '실전 예문' 버튼으로 따로 */
export function reviewDirector(words, opts) {
  const b = base(words)
  const dp = dirPicker(opts)
  return {
    mode: 'review',
    words,
    initial: () => reviewMain(words, dp, !!opts?.recall).map((q) => Q(q, 'main')),
    after(item, r, hit) {
      if (item.kind !== 'q') return []
      return b.common(item, r, hit)
    },
    end: () => b.retryTail(),
    snap: () => ({ b: b.save() }),
    revive(x) { b.load(x?.b) },
  }
}

/** 실전 예문 학습 — 배운 단어의 예문으로 문장 완성만(영어↔한글 번갈아) → 틀린 문장 반복 */
export function sentenceDirector(words, opts) {
  const b = base(words)
  const dp = dirPicker(opts)
  const ws = words.filter(canSentence)
  return {
    mode: 'sentence',
    words: ws,
    initial: () => ws.map((w, k) => Q(sentenceQ(w, dp.blank(k), 0, dp.listen(k)), 'main')),
    after(item, r, hit) {
      if (item.kind !== 'q') return []
      return b.common(item, r, hit)
    },
    end: () => b.retryTail(),
    snap: () => ({ b: b.save() }),
    revive(x) { b.load(x?.b) },
  }
}

/**
 * 신규 단어 학습 — 단어마다: '이 단어를 아시나요?' → 철자 쓰기로 확인
 *   알면 → 다음 단어 / 모르면 → 정보 → 뜻 고르기 → 철자 쓰기 → '실전 예문' 안내 → 문장 완성 → 다음 단어
 * 다 끝나면 익히는 중 틀렸던 문제만 맞힐 때까지 반복(아는지 확인에서 틀린 건 '몰랐다'일 뿐이라 복습에 넣지 않음)
 */
export function newDirector(words, opts) {
  const b = base(words)
  const dp = dirPicker(opts)
  const known = []
  const learned = []
  // '이 단어를 아시나요?' 안내는 처음 한 번만 — 그 뒤로는 철자 카드의 'NEW 이 단어 아시나요?' 띠로 알린다
  const intro = (i) => (i < words.length
    ? [...(i === 0 ? [G('know', { n: 1, total: words.length })] : []), Q({ ...spellQ(words[i]), pretest: true, wi: i, n: i + 1, total: words.length }, 'pretest')]
    : [])
  return {
    mode: 'new',
    words,
    known,
    learned,
    initial: () => intro(0),
    after(item, r, hit) {
      if (item.kind !== 'q') return []
      if (item.role === 'pretest') {
        const w = item.q.word
        const i = item.q.wi
        if (r.kind === 'correct') { known.push(w); return intro(i + 1) }
        learned.push(w)
        // 익히기 줄의 마지막 문제(last)에서 이 단어의 첫 기록을 남긴다
        const chain = [Q({ ...mcQ(w, words, 0, dp.next()), wi: i }, 'learn'), Q({ ...spellQ(w), wi: i }, 'learn')]
        chain[chain.length - 1].last = true
        return [INFO(w), ...chain, ...intro(i + 1)]
      }
      return b.common(item, r, hit)
    },
    end: () => b.retryTail(),
    snap: () => ({ b: b.save(), known, learned }),
    revive(x) { b.load(x?.b); known.splice(0, known.length, ...(x?.known || [])); learned.splice(0, learned.length, ...(x?.learned || [])) },
  }
}
