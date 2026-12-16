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
  combo: { art: 'combo', title: (d) => `${d.n}연속 정답!`, sub: (d) => (d.n >= 10 ? '완전히 불타올랐어요!\n이 기세 그대로 가 봐요.' : '손이 풀렸네요!\n이 기세 그대로 가 봐요.'), cta: '계속하기', celebrate: true },
}
const COMBO_GUIDES = [5, 10, 15]

const wrongWords = (r) => (r.items || []).filter((x) => !x.ok).map((x) => x.w)

/** 틀린 단어 → 다시 풀 문제(유형은 원래 문제를 따르고, 카드 맞추기는 뜻 고르기로) */
function retryOf(q, w, round, pool) {
  if (q.type === 'spell') return spellQ(w)
  if (q.type === 'sentence') return sentenceQ(w, q.blank, round + 1)
  return mcQ(w, pool, round + 1, q.dir === 'listen' || q.type === 'match' ? (q.dir === 'm2w' ? 'm2w' : 'w2m') : q.dir)
}

/** 단어 학습 일반 유형 — 뜻 고르기 → 철자 → 카드 맞추기(4개) → 뜻 고르기·철자 번갈아 */
function reviewMain(words, dp) {
  const out = []
  let i = 0
  const solo = (w) => (out.filter((q) => q.type !== 'match').length % 2 ? spellQ(w) : mcQ(w, words, 0, dp.next()))
  while (i < words.length) {
    if (i === 2 && words.length - i >= 4) { out.push(matchQ(words.slice(i, i + 4), dp.next())); i += 4; continue }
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
    common(item, r, streak) {
      const out = []
      if (r.kind === 'correct' && COMBO_GUIDES.includes(streak)) out.push(G('combo', { n: streak }))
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

/** 단어 학습 — 일반 유형 → 실전 예문 2문제(맞힌 단어 중에서) → 틀린 단어 반복 */
export function reviewDirector(words, opts) {
  const b = base(words)
  const dp = dirPicker(opts)
  let stage = 'main'
  const right = []
  return {
    mode: 'review',
    words,
    initial: () => reviewMain(words, dp).map((q) => Q(q, 'main')),
    after(item, r, streak) {
      if (item.kind !== 'q') return []
      ;(r.items || []).forEach((x) => { if (x.ok && canSentence(x.w) && !right.includes(x.w)) right.push(x.w) })
      return b.common(item, r, streak)
    },
    end() {
      if (stage === 'main') {
        stage = 'sentence'
        // 잘한 단어(맞힌 순서 뒤쪽 = 최근) 2개, 모자라면 예문 있는 다른 단어로 채운다
        const picks = [...right].reverse().slice(0, 2)
        for (const w of [...words].reverse()) if (picks.length < 2 && canSentence(w) && !picks.includes(w)) picks.push(w)
        if (picks.length) return [G('sentence'), ...picks.map((w, k) => Q(sentenceQ(w, dp.blank(k)), 'sentence'))]
      }
      stage = 'retry'
      return b.retryTail()
    },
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
  const intro = (i) => (i < words.length ? [G('know', { n: i + 1, total: words.length }), Q({ ...spellQ(words[i]), pretest: true, wi: i }, 'pretest')] : [])
  return {
    mode: 'new',
    words,
    known,
    learned,
    initial: () => intro(0),
    after(item, r, streak) {
      if (item.kind !== 'q') return []
      if (item.role === 'pretest') {
        const w = item.q.word
        const i = item.q.wi
        if (r.kind === 'correct') { known.push(w); return intro(i + 1) }
        learned.push(w)
        const blank = dp.blank(learned.length - 1)
        // 익히기 줄의 마지막 문제(last)에서 이 단어의 첫 기록을 남긴다
        const chain = [Q({ ...mcQ(w, words, 0, dp.next()), wi: i }, 'learn'), Q({ ...spellQ(w), wi: i }, 'learn')]
        if (canSentence(w)) chain.push(G('sentence', { short: true }), Q({ ...sentenceQ(w, blank), wi: i }, 'learn'))
        chain[chain.length - 1].last = true
        return [INFO(w), ...chain, ...intro(i + 1)]
      }
      return b.common(item, r, streak)
    },
    end: () => b.retryTail(),
  }
}
