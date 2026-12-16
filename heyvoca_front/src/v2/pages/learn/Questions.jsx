import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import usePress from '../../components/usePress'
import { feel } from '../../lib/feel'
import { INK } from '../home/HomeParts'
import { u } from '../home/scale'
import { RoundBtn } from '../common/TopBar'
import { TONES as TONE, Stamp, Shake } from './fx'
import icSpeaker from '../../assets/hv/dict/ic_speaker@2x.webp'

const SUB = '#8C7466'
const CARD = '#FFFDF8'
const LINE = '#E3D3BC'
const SHADE = '#E9DCC8'

const Img = ({ src, w, style }) => (
  <img src={src} alt="" draggable={false} className="pointer-events-none select-none object-contain" style={{ width: u(w), ...style }} />
)

/** 품사 꼬리표 */
function Pos({ children, tone = 'idle' }) {
  const [, edge, ink] = TONE[tone]
  return (
    <span className="hv-body inline-flex shrink-0 items-center whitespace-nowrap"
      style={{ height: u(21), padding: `0 ${u(6)}`, borderRadius: u(6), fontSize: u(11.5), background: tone === 'idle' ? '#F6EEE3' : 'rgba(255,255,255,.7)', border: `${u(1.2)} solid ${tone === 'idle' ? '#E3D3BC' : edge}`, color: tone === 'idle' ? '#8C7466' : ink }}>
      {children}
    </span>
  )
}

/** 고르는 판 — 아래 두께 3이 눌리면 내려간다. 소리는 부르는 쪽에서(고름=pick, 놓기=place) */
function Tile({ tone = 'idle', onPress, disabled, children, style, className = '', label, radius = 14 }) {
  const { pressed, handlers } = usePress(disabled ? undefined : onPress, { minMs: 60, silent: true })
  const [bg, edge] = TONE[tone]
  // 눌림은 윗면만 내려가게 — 버튼 바깥 크기는 그대로라 아래 내용이 흔들리지 않는다
  const d = 3
  return (
    <button type="button" aria-label={label} {...handlers} disabled={disabled}
      className={`relative block w-full select-none touch-manipulation text-left ${className}`}
      style={style}>
      <span aria-hidden className="absolute inset-x-0 bottom-0" style={{ top: u(d), borderRadius: u(radius), background: tone === 'idle' ? SHADE : edge, opacity: tone === 'idle' ? 1 : 0.55 }} />
      <span className="relative block h-full" style={{ marginBottom: u(d), height: `calc(100% - ${u(d)})`, borderRadius: u(radius), background: bg, border: `${u(1.8)} solid ${edge}`, transform: `translateY(${pressed ? u(d) : 0})`, transition: 'background .15s, border-color .15s, transform 70ms' }}>
        {children}
      </span>
    </button>
  )
}

/** 결과에 따라 색이 바뀌는 큰 카드(단어·뜻·문장) */
function BigCard({ tone = 'idle', children, style, className = '', stampLabel }) {
  const [bg, edge] = TONE[tone]
  const idle = tone === 'idle'
  return (
    <div className={`relative w-full ${className}`}
      style={{ borderRadius: u(20), background: idle ? CARD : bg, border: `${u(2)} solid ${idle ? LINE : edge}`, boxShadow: `0 ${u(4)} 0 ${idle ? SHADE : edge}`, transition: 'background .15s, border-color .15s', ...style }}>
      {children}
      {(tone === 'good' || tone === 'bad' || (tone === 'show' && stampLabel)) && <Stamp kind={tone} label={stampLabel} />}
    </div>
  )
}

/** 단어 카드(위) — 단어·발음 기호·발음 듣기. listen 이면 채점 전까지 단어를 가리고 큰 스피커만 */
function WordCard({ w, onSpeak, tone = 'idle', listen }) {
  if (listen && tone === 'idle') {
    return (
      <BigCard tone={tone} className="flex flex-col items-center justify-center" style={{ height: u(150) }}>
        <RoundBtn label="단어 듣기" size={74} onPress={() => onSpeak(w)}><Img src={icSpeaker} w={42} /></RoundBtn>
        <p className="hv-body" style={{ marginTop: u(10), fontSize: u(13.5), color: SUB }}>잘 듣고 알맞은 뜻을 골라요</p>
      </BigCard>
    )
  }
  return (
    <BigCard tone={tone} className="flex items-center" style={{ height: u(150), padding: `0 ${u(18)} 0 ${u(20)}` }}>
      <div className="min-w-0 flex-1">
        {w.language === 'ja' && w.reading && w.reading !== w.word && <p className="hv-body" style={{ marginBottom: u(2), fontSize: u(14), color: SUB }}>{w.reading}</p>}
        <p className="font-hv break-words" style={{ fontSize: u(w.word.length > 18 ? 23 : w.word.length > 11 ? 28 : 33), lineHeight: 1.15, color: tone === 'idle' ? INK : TONE[tone][2] }}>{w.word}</p>
        {w.ipa && w.language !== 'ja' && <p className="hv-body" style={{ marginTop: u(6), fontSize: u(14), color: SUB }}>{w.ipa}</p>}
      </div>
      <RoundBtn label="발음 듣기" size={46} onPress={() => onSpeak(w)}><Img src={icSpeaker} w={26} /></RoundBtn>
    </BigCard>
  )
}

/** 뜻 카드(위) — 뜻 보고 단어 고르기 */
function MeaningCard({ w, tone = 'idle' }) {
  return (
    <BigCard tone={tone} className="flex items-center justify-center text-center" style={{ height: u(150), padding: `0 ${u(20)}` }}>
      <div className="flex max-w-full items-center justify-center" style={{ gap: u(8) }}>
        {w.pos && <Pos tone={tone}>{w.pos}</Pos>}
        <p className="font-hv break-keep text-left" style={{ fontSize: u(w.meaning.length > 16 ? 21 : 25), lineHeight: 1.3, color: tone === 'idle' ? INK : TONE[tone][2] }}>{w.meaning}</p>
      </div>
    </BigCard>
  )
}

/* ---------------- 사지선다(뜻 고르기) ---------------- */

export const McQuestion = forwardRef(function McQuestion({ q, graded, result, onReady, onSpeak, recall, autoSpeak }, ref) {
  const [pick, setPick] = useState(null)
  const m2w = q.dir === 'm2w' // 뜻 보고 단어 고르기 — 보기가 단어
  // 실험실 '먼저 떠올려 보기' — 보기를 가려 두고, 뜻을 떠올린 뒤 연다
  const [covered, setCovered] = useState(!!recall)
  const showPos = !m2w && q.options.every((o) => o.pos)
  const [out, setOut] = useState(new Set()) // 힌트로 지운 보기

  useImperativeHandle(ref, () => ({
    grade: () => (pick === q.answer ? { kind: 'correct', items: [{ w: q.word, ok: true }] } : { kind: 'wrong', items: [{ w: q.word, ok: false, picked: q.options[pick]?.id }] }),
    unknown: () => { setPick(null); setCovered(false); return { kind: 'unknown', items: [{ w: q.word, ok: false }] } },
    hint: () => {
      if (covered) { setCovered(false); return '보기를 열었어요' }
      if (out.size > 0) return false
      const cand = q.options.map((_, i) => i).filter((i) => i !== q.answer && i !== pick)
      setOut(new Set([cand[0]]))
      return '틀린 보기 하나를 지웠어요'
    },
  }), [pick, q, out, covered])

  const choose = (i) => {
    if (graded || out.has(i)) return
    feel.pick(); setPick(i); onReady(true)
    if (m2w && autoSpeak) onSpeak(q.options[i]) // 고른 단어를 읽어 준다
  }

  // 오답·모르겠어요: 단어 카드와 고른 뜻을 오답으로, 맞는 뜻은 정답으로
  const wrong = graded && result?.kind !== 'correct'
  const wordTone = !graded ? 'idle' : wrong ? 'bad' : 'good'
  return (
    <div className="flex w-full flex-col">
      <Shake n={wrong ? 1 : 0}>
        {m2w ? <MeaningCard w={q.word} tone={wordTone} /> : <WordCard w={q.word} onSpeak={onSpeak} tone={wordTone} listen={q.dir === 'listen'} />}
      </Shake>
      <div className="relative flex flex-col" style={{ marginTop: u(20), gap: u(13) }}>
        {covered && !graded && (
          <div className="absolute z-[2] flex flex-col items-center justify-center text-center" style={{ inset: `${u(-4)} ${u(-4)}`, borderRadius: u(18), background: 'rgba(253,248,239,.86)', backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)', border: `${u(2)} dashed ${LINE}` }}>
            <p className="font-hv" style={{ fontSize: u(19), color: INK }}>{m2w ? '먼저 단어를 떠올려 보세요' : '먼저 뜻을 떠올려 보세요'}</p>
            <p className="hv-body" style={{ marginTop: u(6), fontSize: u(13.5), color: SUB }}>떠올렸으면 보기를 열어 확인해요</p>
            <button type="button" onClick={() => { feel.pick(); setCovered(false) }} className="font-hv"
              style={{ marginTop: u(16), height: u(46), padding: `0 ${u(26)}`, borderRadius: u(14), background: '#FD9F76', border: `${u(1.8)} solid #D17552`, boxShadow: `0 ${u(3)} 0 #E98660`, fontSize: u(17), color: '#fff' }}>
              보기 열기
            </button>
          </div>
        )}
        {q.options.map((o, i) => {
          let tone = 'idle'
          if (graded) {
            if (i === q.answer) tone = 'good'
            else if (i === pick) tone = 'bad'
          } else if (i === pick) tone = 'pick'
          const gone = out.has(i)
          const dim = (graded && tone === 'idle') || gone
          return (
            <Shake key={o.id ?? o.word} n={tone === 'bad' ? 1 : 0}>
              <Tile tone={tone} onPress={() => choose(i)} disabled={graded || gone} label={m2w ? o.word : o.meaning}
                style={{ opacity: dim ? (gone ? 0.38 : 0.7) : 1 }}>
                <span className="relative flex items-center" style={{ minHeight: u(46), padding: `${u(9)} ${u(14)} ${u(9)} ${u(20)}`, gap: u(8) }}>
                  <span className="hv-body absolute" style={{ left: u(7), top: u(4), fontSize: u(10.5), color: SUB }}>{i + 1}</span>
                  {showPos && <Pos tone={tone}>{o.pos}</Pos>}
                  <span className={`${m2w ? 'font-hv break-words' : 'hv-body break-keep'} min-w-0 flex-1`} style={{ fontSize: u(m2w ? 18 : 15.5), lineHeight: 1.35, color: tone === 'idle' ? INK : TONE[tone][2], textDecoration: gone ? 'line-through' : 'none' }}>{m2w ? o.word : o.meaning}</span>
                </span>
                {tone !== 'idle' && <Stamp key={tone} kind={tone} label={tone === 'good' && pick !== i ? '정답' : undefined} />}
              </Tile>
            </Shake>
          )
        })}
      </div>
    </div>
  )
})

/* ---------------- 카드 맞추기 ---------------- */

function MatchCard({ tone, num, text, isWord, onPress, disabled, shake, sound }) {
  const stampKind = ['good', 'bad', 'pick', 'miss', 'show'].includes(tone) ? tone : null
  return (
    <Shake n={shake}>
      <Tile tone={tone} onPress={onPress} disabled={disabled} label={text} style={{ height: u(78) }}>
        <span className="relative flex h-full items-center justify-center text-center" style={{ padding: `0 ${u(8)}` }}>
          {num != null && <span className="hv-body absolute" style={{ left: u(8), top: u(5), fontSize: u(11.5), color: tone === 'idle' ? SUB : TONE[tone][2] }}>{num}</span>}
          {sound
            ? <Img src={icSpeaker} w={34} />
            : <span className={isWord ? 'font-hv break-words' : 'hv-body break-keep'} style={{ fontSize: u(isWord ? (text.length > 11 ? 15 : 17) : 14.5), lineHeight: 1.3, color: tone === 'idle' ? INK : TONE[tone][2] }}>{text}</span>}
        </span>
        {stampKind && <Stamp key={stampKind} kind={stampKind} />}
      </Tile>
    </Shake>
  )
}

/**
 * 왼쪽 단어(번호 있음) · 오른쪽 뜻(번호 없음). 단어와 뜻을 하나씩 고르면 바로 채점한다.
 * 맞으면 둘 다 초록 + 도장, 뜻에도 단어 번호가 붙는다.
 * 틀리면 둘 다 흔들리며 빨간 '오답' 도장 → 그 기록은 맞힐 때까지 남는다(연한 빨강 + 오답 도장).
 * 모두 맞히면 onDone.
 */
export const MatchQuestion = forwardRef(function MatchQuestion({ q, graded, onDone, onSpeak, autoSpeak }, ref) {
  const listen = q.dir === 'listen' // 단어 칸은 소리로만 — 맞히거나 채점되면 글자가 보인다
  const swap = q.dir === 'm2w' // 왼쪽 뜻 · 오른쪽 단어
  // 규칙: 단어 하나 + 뜻 하나를 고르면 바로 채점한다. 단어마다 기회는 한 번 —
  //  맞으면 두 칸 모두 정답, 틀리면 그 단어와 그 단어의 진짜 뜻이 오답으로 남는다(다시 풀지 않음).
  //  내가 잘못 고른 뜻 칸은 다른 단어의 짝이라 잠깐 흔들린 뒤 다시 고를 수 있게 둔다.
  //  모든 단어가 채점되면 onDone → 아래 '다음' 버튼이 켜진다.
  const n = q.pairs.length
  const [selW, setSelW] = useState(null)
  const [selM, setSelM] = useState(null) // 뜻 칸 위치(0..n-1)
  const [res, setRes] = useState({}) // 단어 번호 → 'good' | 'miss' | 'show'
  const [last, setLast] = useState(null) // 방금 틀린 { w, m, n } — 흔들기·진한 빨강
  const picks = useRef({}) // 틀린 단어 번호 → 잘못 고른 뜻의 단어 번호(헷갈린 짝 기록용)
  const [flash, setFlash] = useState(null) // 힌트로 반짝이는 단어 번호
  const timers = useRef([])
  useEffect(() => () => timers.current.forEach(clearTimeout), [])
  const later = (fn, ms) => timers.current.push(setTimeout(fn, ms))

  const pairOfPos = (m) => q.meanings[m] // 뜻 칸 → 단어 번호
  // 누름 처리는 손을 뗀 뒤 조금 늦게 실행되므로, 고른 칸·결과는 ref 로도 들고 있어야 빠른 연속 탭이 꼬이지 않는다
  const selRef = useRef({ w: null, m: null })
  const setSel = (w, m) => { selRef.current = { w, m }; setSelW(w); setSelM(m) }
  const resRef = useRef({})
  const settle = (next) => {
    resRef.current = next
    setRes(next)
    if (Object.keys(next).length === n) {
      const vals = Object.values(next)
      const miss = vals.filter((v) => v !== 'good').length
      const items = q.pairs.map((p, k) => ({ w: p, ok: next[k] === 'good', picked: picks.current[k] != null ? q.pairs[picks.current[k]].id : undefined }))
      later(() => onDone({ kind: miss ? 'matchMiss' : 'correct', mistakes: miss, items }), 450)
    }
  }

  useImperativeHandle(ref, () => ({
    grade: () => null,
    unknown: () => {
      const next = { ...resRef.current }
      q.pairs.forEach((_, k) => { if (!next[k]) next[k] = 'show' })
      resRef.current = next
      setRes(next); setSel(null, null)
      return { kind: 'unknown', items: q.pairs.map((p, k) => ({ w: p, ok: next[k] === 'good' })) }
    },
    hint: () => {
      if (flash != null) return false
      const k = q.pairs.map((_, i) => i).find((i) => !resRef.current[i])
      if (k == null) return false
      setFlash(k); later(() => setFlash(null), 1400)
      return '짝 하나를 살짝 보여 줄게요'
    },
  }), [q, flash])

  const tryPair = (w, m) => {
    setSel(null, null)
    if (pairOfPos(m) === w) {
      feel.match()
      settle({ ...resRef.current, [w]: 'good' })
    } else {
      feel.wrong()
      picks.current[w] = pairOfPos(m)
      setLast((l) => ({ w, m, n: (l?.n || 0) + 1 }))
      later(() => setLast((l) => (l && l.w === w && l.m === m ? { ...l, w: null, m: null } : l)), 650)
      settle({ ...resRef.current, [w]: 'miss' })
    }
  }
  const tapW = (k) => {
    const { w, m } = selRef.current
    if (graded || resRef.current[k]) return
    if (listen || autoSpeak) onSpeak(q.pairs[k]) // 고른 단어를 읽어 준다
    if (m != null) tryPair(k, m)
    else { feel.pick(); setSel(w === k ? null : k, null) }
  }
  const tapM = (mm) => {
    const { w, m } = selRef.current
    if (graded || resRef.current[pairOfPos(mm)]) return
    if (w != null) tryPair(w, mm)
    else { feel.pick(); setSel(null, m === mm ? null : mm) }
  }

  const toneW = (k) => {
    if (last?.w === k) return 'bad'
    if (res[k]) return res[k]
    if (flash === k) return 'hint'
    if (selW === k) return 'pick'
    return 'idle'
  }
  const toneM = (m) => {
    const k = pairOfPos(m)
    if (last?.m === m) return 'bad'
    if (res[k]) return res[k]
    if (flash === k) return 'hint'
    if (selM === m) return 'pick'
    return 'idle'
  }

  return (
    <div className="grid w-full grid-cols-2" style={{ columnGap: u(11), rowGap: u(13), paddingTop: u(6) }}>
      {q.pairs.map((p, k) => {
        const m = k // 행 k: 왼쪽 단어 k, 오른쪽 뜻 칸 k
        const mk = pairOfPos(m)
        const cells = [
          <MatchCard key={`w${k}`} disabled={graded} tone={toneW(k)} num={k + 1} text={p.word} isWord onPress={() => tapW(k)}
            sound={listen && !res[k]} shake={last?.w === k ? last.n : 0} />,
          <MatchCard key={`m${m}`} disabled={graded} tone={toneM(m)} num={res[mk] ? mk + 1 : null} text={q.pairs[mk].meaning.split(', ').slice(0, 2).join(', ')} onPress={() => tapM(m)}
            shake={last?.m === m ? last.n : 0} />,
        ]
        return swap ? cells.reverse() : cells
      })}
    </div>
  )
})

/* ---------------- 철자 쓰기(뜻 보고 단어 쓰기) ---------------- */

const toHira = (s) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
/** 철자 칸 하나 — 비교는 대소문자·가타카나 구분 없이 */
const norm = (c) => toHira(c || '').toLowerCase()
/** 쓰는 칸인지(띄어쓰기·하이픈·문장부호는 미리 채워 둔다) */
const isSlot = (c, ja) => (ja ? /[ぁ-ゖァ-ヶーa-zA-Z]/.test(c) : /[a-zA-Z]/.test(c))
const toKata = (s) => s.replace(/[\u3041-\u3096]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60))
const isKata = (c) => /[\u30A1-\u30F6]/.test(c || '')
/** 철자 정답 — 일본어는 읽기(가타카나 단어는 가타카나 그대로). 채점은 히라가나·가타카나를 구분하지 않는다 */
export const spellAnswer = (w) => (w.language === 'ja' ? (w.reading || w.word) : w.word)

export const SpellQuestion = forwardRef(function SpellQuestion({ q, graded, result, onReady, onSpeak }, ref) {
  const ja = q.word.language === 'ja'
  const ans = spellAnswer(q.word)
  const chars = [...ans]
  const n = chars.length
  const slots = chars.map((c) => isSlot(c, ja))
  // 앞 글자 1~2개는 미리 채워 둔다(쓰는 칸 기준)
  const given = (() => {
    const want = slots.filter(Boolean).length <= 4 ? 1 : 2
    let seen = 0
    for (let i = 0; i < n; i++) { if (slots[i]) seen += 1; if (seen === want) return i + 1 }
    return 0
  })()
  const [letters, setLetters] = useState(() => chars.map((c, i) => (i < given || !slots[i] ? c : '')))
  const [hinted, setHinted] = useState(() => Array(n).fill(false))
  const [revealed, setRevealed] = useState(false)
  const fixed = (i) => i < given || !slots[i] || hinted[i]
  const lastTyped = () => { for (let i = n - 1; i >= 0; i--) if (letters[i] && !fixed(i)) return i; return -1 }

  useEffect(() => { onReady(letters.every(Boolean)) }, [letters]) // eslint-disable-line react-hooks/exhaustive-deps

  useImperativeHandle(ref, () => ({
    grade: () => {
      const ok = letters.map(norm).join('') === chars.map(norm).join('')
      return { kind: ok ? 'correct' : 'wrongSpell', items: [{ w: q.word, ok }] }
    },
    unknown: () => { setRevealed(true); return { kind: 'unknown', items: [{ w: q.word, ok: false }] } },
    hint: () => {
      const i = letters.findIndex((c, k) => slots[k] && norm(c) !== norm(chars[k]))
      if (i < 0 || hinted.filter(Boolean).length >= Math.max(1, Math.floor((slots.filter(Boolean).length - 1) / 3))) return false
      setLetters((l) => l.map((c, k) => (k === i ? chars[k] : c)))
      setHinted((h) => h.map((v, k) => (k === i ? true : v)))
      return `${i + 1}번째 글자를 채웠어요`
    },
    type: (ch) => {
      if (graded) return
      setLetters((l) => { const i = l.findIndex((c) => !c); if (i < 0) return l; feel.place(i); const x = l.slice(); x[i] = isKata(chars[i]) ? toKata(ch) : ch; return x })
    },
    // 가나 키패드 — 같은 키를 연달아 누르면 마지막 글자를 바꾼다 / ゛゜小 는 마지막 글자 모양을 돌린다
    replace: (ch) => {
      if (graded) return
      const i = lastTyped()
      if (i < 0) return
      setLetters((l) => { const x = l.slice(); x[i] = isKata(chars[i]) ? toKata(ch) : ch; return x })
    },
    last: () => { const i = lastTyped(); return i < 0 ? '' : toHira(letters[i]) },
    back: () => {
      if (graded) return
      setLetters((l) => {
        for (let i = l.length - 1; i >= 0; i--) if (l[i] && !fixed(i)) { feel.tap(); const x = l.slice(); x[i] = ''; return x }
        return l
      })
    },
  }), [letters, hinted, ans, n, given, graded, q]) // eslint-disable-line react-hooks/exhaustive-deps

  const cursor = letters.findIndex((c) => !c)
  const gap = 4
  // 단어(띄어쓰기) 단위로 묶어 줄바꿈 — 한 단어는 쪼개지 않는다. 칸 크기는 가장 긴 단어가 한 줄(300u)에 들어가게.
  const groups = []
  chars.forEach((c, i) => {
    if (c === ' ') { groups.push(null); return }
    if (!groups.length || groups[groups.length - 1] === null) groups.push([])
    groups[groups.length - 1].push(i)
  })
  const words = groups.filter(Boolean)
  const longest = Math.max(1, ...words.map((g) => g.length))
  const cell = Math.max(15, Math.min(ja ? 30 : 26, (300 - (longest - 1) * gap) / longest, n > 14 ? 21 : 99))
  const showAnswer = graded && (revealed || result?.kind !== 'correct')
  // '아는지 확인'에서 모르는 건 실패가 아니다 — 빨간 오답 대신 노란 '배울 단어'
  const learnIt = q.pretest && graded && result?.kind !== 'correct'
  const cardTone = !graded ? 'idle' : result?.kind === 'correct' ? 'good' : learnIt ? 'show' : 'bad'

  const slot = (i) => {
    const c = letters[i]
    const shownCh = revealed && graded ? chars[i] : c
    let color = INK
    let line = '#CDB89C'
    if (!slots[i]) line = 'transparent'
    else if (graded) {
      const ok = !revealed && norm(c) === norm(chars[i])
      color = revealed ? TONE.show[2] : ok ? TONE.good[2] : TONE.bad[2]
      line = revealed ? TONE.show[1] : ok ? TONE.good[1] : TONE.bad[1]
      if (learnIt) { color = TONE.show[2]; line = TONE.show[1] }
    } else if (i < given) { color = '#A08A78' }
    else if (hinted[i]) { color = '#3E9A8C'; line = '#8FD3C7' }
    else if (i === cursor) { line = '#F08A4B' }
    return (
      <span key={i} className="relative flex items-end justify-center font-hv"
        style={{ width: u(slots[i] ? cell : cell * 0.5), height: u(cell * 1.45), fontSize: u(cell * (ja ? 0.92 : 1.05)), lineHeight: 1, color, paddingBottom: u(3) }}>
        {shownCh && (
          <motion.span key={shownCh} initial={i >= given && slots[i] && !graded ? { y: -6, scale: 1.3, opacity: 0 } : false} animate={{ y: 0, scale: 1, opacity: 1 }} transition={{ duration: 0.12 }}>{shownCh}</motion.span>
        )}
        <span aria-hidden className={`absolute inset-x-0 bottom-0 rounded-full ${!graded && i === cursor ? 'animate-pulse' : ''}`}
          style={{ height: u(i === cursor && !graded ? 3.5 : 3), background: line }} />
      </span>
    )
  }

  return (
    <Shake n={cardTone === 'bad' ? 1 : 0}>
      <BigCard tone={cardTone} stampLabel={learnIt ? '배울 단어' : undefined} className="flex flex-col items-center justify-center text-center" style={{ minHeight: u(214), padding: `${u(18)} ${u(16)} ${u(12)}` }}>
        {/* 품사 + 뜻 — 한 줄 */}
        <div className="flex max-w-full items-center justify-center" style={{ gap: u(8) }}>
          {q.word.pos && <Pos>{q.word.pos}</Pos>}
          <p className="font-hv break-keep text-left" style={{ fontSize: u(22), lineHeight: 1.3, color: INK }}>{q.word.meaning}</p>
        </div>
        {/* 일본어 — 무엇의 읽기를 쓰는지 한자 표기를 작게 */}
        {ja && q.word.word !== ans && <p className="hv-body" style={{ marginTop: u(6), fontSize: u(15), color: SUB }}>{q.word.word}</p>}

        {/* 빈칸 — a p _ _ _ / 단어 단위로 줄바꿈 */}
        <div className="flex max-w-full flex-wrap justify-center" style={{ marginTop: u(ja ? 14 : 22), rowGap: u(8), columnGap: u(cell * 0.75) }}>
          {words.map((g) => (
            <span key={g[0]} className="flex whitespace-nowrap" style={{ gap: u(gap) }}>{g.map(slot)}</span>
          ))}
        </div>

        {/* 정답 줄 — 자리는 처음부터 잡아 두고(보이지 않게) 틀렸을 때만 드러낸다 → 카드 높이 고정 */}
        <motion.div className="flex max-w-full items-center justify-center" style={{ marginTop: u(14), minHeight: u(34), gap: u(8), visibility: showAnswer ? 'visible' : 'hidden' }}
          initial={false} animate={showAnswer ? { opacity: 1, y: 0 } : { opacity: 0, y: 6 }}>
          <span className="hv-body shrink-0" style={{ fontSize: u(13.5), color: SUB }}>정답</span>
          <span className="font-hv break-words text-left" style={{ fontSize: u(ans.length > 16 ? 17 : 20), lineHeight: 1.3, color: TONE.good[2] }}>{ans}</span>
          <span className="shrink-0"><RoundBtn label="발음 듣기" size={30} onPress={() => onSpeak(q.word)}><Img src={icSpeaker} w={18} /></RoundBtn></span>
        </motion.div>
      </BigCard>
    </Shake>
  )
})

/* ---------------- 문장 완성(단어 조각 놓기) ---------------- */

/** 조각 — 아래 조각 통과 위 답 자리에서 같은 모양 */
function Chunk({ text, en, tone = 'idle', onPress, disabled, ghost }) {
  if (ghost) {
    // 자리만 남긴다(조각을 쓰면 아래 줄이 다시 흐르지 않게)
    return (
      <span aria-hidden className={en ? 'font-hv' : 'hv-body'}
        style={{ display: 'inline-flex', alignItems: 'center', height: u(42), padding: `0 ${u(14)}`, borderRadius: u(12), border: `${u(1.8)} dashed #E3D3BC`, background: 'rgba(240,230,215,.45)', fontSize: u(en ? 16 : 15.5), color: 'transparent' }}>
        {text}
      </span>
    )
  }
  return (
    <Tile tone={tone} onPress={onPress} disabled={disabled} label={text} radius={12} style={{ width: 'auto', height: u(45) }}>
      <span className={`flex h-full items-center whitespace-nowrap ${en ? 'font-hv' : 'hv-body'}`}
        style={{ padding: `0 ${u(14)}`, fontSize: u(en ? 16 : 15.5), color: tone === 'idle' ? INK : TONE[tone][2] }}>
        {text}
      </span>
    </Tile>
  )
}

/**
 * 위 영어 · 아래 한글(항상 이 순서). blank 쪽 줄이 조각을 놓는 자리가 된다.
 * 조각을 순서대로 눌러 놓고, 놓은 조각을 다시 누르면 아래로 돌아간다.
 */
function RowSpeaker({ text, lang, show, onSpeak }) {
  return (
    <div className="shrink-0" style={{ width: u(34), alignSelf: 'center' }}>
      <AnimatePresence>
        {show && (
          <motion.div initial={{ scale: 0, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0, opacity: 0 }} transition={{ type: 'spring', damping: 14, stiffness: 420 }}>
            <RoundBtn label={lang === 'ko' ? '한글 문장 듣기' : '예문 듣기'} size={34} onPress={() => onSpeak(text, lang)}><Img src={icSpeaker} w={20} /></RoundBtn>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

export const SentenceQuestion = forwardRef(function SentenceQuestion({ q, graded, result, onReady, onSpeak }, ref) {
  const [placed, setPlaced] = useState([]) // bank id 순서
  const [revealed, setRevealed] = useState(false)
  const [hintUsed, setHintUsed] = useState(false)
  const need = q.chunks.length
  const enBlank = q.blank === 'en'
  const lang = q.key.language || 'en'
  const latin = lang !== 'ja' // 위 줄이 라틴 문자인지(글꼴·폭)
  const byId = Object.fromEntries(q.bank.map((b) => [b.id, b]))

  useEffect(() => { onReady(placed.length === need) }, [placed]) // eslint-disable-line react-hooks/exhaustive-deps

  const okAt = (i) => byId[placed[i]]?.t === q.chunks[i]

  useImperativeHandle(ref, () => ({
    grade: () => {
      const ok = placed.every((_, i) => okAt(i))
      return { kind: ok ? 'correct' : 'wrongSentence', items: [{ w: q.key, ok }] }
    },
    unknown: () => { setRevealed(true); return { kind: 'unknown', items: [{ w: q.key, ok: false }] } },
    hint: () => {
      if (hintUsed) return false
      // 앞에서부터 맞는 데까지만 남기고, 다음 맞는 조각 하나를 놓아 준다
      let keep = 0
      while (keep < placed.length && okAt(keep)) keep++
      if (keep >= need) return false
      const nextId = q.bank.find((b) => b.at === keep)?.id
      setPlaced([...placed.slice(0, keep), nextId])
      setHintUsed(true)
      return `${keep + 1}번째 조각을 놓아 줬어요`
    },
  }), [placed, q, hintUsed, need]) // eslint-disable-line react-hooks/exhaustive-deps

  const put = (id) => {
    if (graded || placed.includes(id) || placed.length >= need) return
    feel.place(placed.length)
    setPlaced([...placed, id])
  }
  const takeBack = (id) => {
    if (graded) return
    feel.tap()
    setPlaced(placed.filter((x) => x !== id))
  }

  const cardTone = !graded ? 'idle' : result?.kind === 'correct' ? 'good' : 'bad'

  // 답 자리 높이는 문제마다 한 번 정해 고정 — 조각을 놓든 채점하든 카드 높이가 변하지 않는다.
  // 가장 긴 경우(정답 조각을 다 놓았을 때)의 줄 수를 글자 폭으로 어림한다.
  const lines = (() => {
    const cw = enBlank && latin ? 8.6 : 15.5 // 글자 1개 대략 폭(u)
    const avail = 343 - 30 - 42 // 카드 안쪽 폭 - 스피커 자리
    let line = 1
    let x = 0
    q.chunks.forEach((t) => {
      const w = Math.max(46, t.length * cw + 30) + 7
      if (x + w > avail && x > 0) { line += 1; x = 0 }
      x += w
    })
    return Math.max(2, line)
  })()
  const answerH = lines * 45 + (lines - 1) * 10 + 8

  // 답 자리 — 놓은 조각 + 남은 자리 밑줄
  const answer = (
    <div className="flex flex-wrap items-center overflow-hidden" style={{ height: u(answerH), gap: `${u(10)} ${u(7)}`, alignContent: 'center' }}>
      {(revealed && graded ? q.chunks.map((t, i) => ({ id: `r${i}`, t })) : placed.map((id) => byId[id])).map((b, i) => (
        <motion.div key={b.id} initial={{ scale: 0.6, y: 18, opacity: 0 }} animate={{ scale: 1, y: 0, opacity: 1 }} transition={{ type: 'spring', damping: 17, stiffness: 520 }}>
          <Chunk text={b.t} en={enBlank && latin} disabled={graded}
            tone={!graded ? 'idle' : revealed ? 'show' : okAt(i) ? 'good' : 'bad'}
            onPress={() => takeBack(b.id)} />
        </motion.div>
      ))}
      {!graded && Array.from({ length: need - placed.length }, (_, i) => (
        <span key={`s${i}`} aria-hidden className="inline-block rounded-full"
          style={{ width: u(46), height: u(3.5), marginTop: u(30), background: i === 0 ? '#F08A4B' : '#D9C7AE' }} />
      ))}
    </div>
  )
  const keyBold = (text, word) => {
    const i = text.toLowerCase().indexOf((word || '').toLowerCase())
    if (i < 0) return text
    return <>{text.slice(0, i)}<b style={{ color: '#C9663F' }}>{text.slice(i, i + word.length)}</b>{text.slice(i + word.length)}</>
  }

  // 줄마다 오른쪽 끝에 스피커. 빈칸 줄은 채점 뒤에야 스피커가 나온다(문장이 완성됐을 때만 들려줌).
  const enRow = (
    <div className="flex" style={{ gap: u(8) }}>
      <div className="min-w-0 flex-1">
        {enBlank ? answer : <p className="font-hv break-keep" style={{ fontSize: u(19), lineHeight: 1.45, color: INK }}>{keyBold(q.en, q.key.word)}</p>}
      </div>
      <RowSpeaker onSpeak={onSpeak} text={q.en} lang={lang} show={!enBlank || graded} />
    </div>
  )
  const koRow = (
    <div className="flex" style={{ gap: u(8) }}>
      <div className="min-w-0 flex-1">
        {!enBlank ? answer : <p className="hv-body break-keep" style={{ fontSize: u(16.5), lineHeight: 1.5, color: '#6E5345' }}>{q.ko}</p>}
      </div>
      <RowSpeaker onSpeak={onSpeak} text={q.ko} lang="ko" show={enBlank || graded} />
    </div>
  )

  return (
    <div className="flex w-full flex-col items-center">
      <Shake n={cardTone === 'bad' ? 1 : 0} className="w-full">
        <BigCard tone={cardTone} style={{ padding: `${u(16)} ${u(14)} ${u(14)} ${u(16)}` }}>
          {/* 위: 영어 / 아래: 한글 — 빈칸이 어느 쪽이든 배치는 같다 */}
          {enRow}
          <div aria-hidden style={{ margin: `${u(12)} 0`, borderTop: `${u(1.5)} dashed #E3D3BC` }} />
          {koRow}
          {/* 정답 줄 — 자리는 처음부터 잡아 두고 틀렸을 때만 채운다(카드 높이 고정) */}
          <div style={{ marginTop: u(10), height: u(42), overflow: 'hidden' }}>
            {graded && cardTone === 'bad' && !revealed && (
              <motion.p className={`break-keep ${enBlank ? 'font-hv' : 'hv-body'}`} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
                style={{ fontSize: u(14), lineHeight: 1.45, color: TONE.good[2] }}>
                <span className="hv-body" style={{ fontSize: u(12.5), color: SUB, marginRight: u(6) }}>정답</span>{q.chunks.join(q.sep ?? ' ')}
              </motion.p>
            )}
          </div>
        </BigCard>
      </Shake>

      {/* 조각 */}
      <div className="flex flex-wrap justify-center" style={{ marginTop: u(22), gap: `${u(10)} ${u(8)}`, opacity: graded ? 0 : 1, pointerEvents: graded ? 'none' : 'auto', transition: 'opacity .2s' }}>
        {q.bank.map((b) => (placed.includes(b.id) || (graded && revealed)
          ? <Chunk key={b.id} text={b.t} en={enBlank && latin} ghost />
          : <Chunk key={b.id} text={b.t} en={enBlank && latin} disabled={graded} onPress={() => put(b.id)} />))}
      </div>
    </div>
  )
})

/* ---------------- 키패드 ---------------- */

const ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm']

function Key({ label, onPress, wide, children, h = 44 }) {
  const [down, setDown] = useState(false)
  return (
    <button type="button" aria-label={label}
      onPointerDown={(e) => { e.preventDefault(); setDown(true); onPress() }}
      onPointerUp={() => setDown(false)} onPointerLeave={() => setDown(false)} onPointerCancel={() => setDown(false)}
      className="relative flex select-none touch-manipulation items-center justify-center font-hv"
      style={{ flex: wide ? 1.55 : 1, height: u(h), borderRadius: u(9), background: down ? '#F3E6D2' : CARD, border: `${u(1.5)} solid #DCCBB2`, boxShadow: down ? 'none' : `0 ${u(3)} 0 #DCCBB2`, transform: down ? `translateY(${u(2)})` : 'none', fontSize: u(19), color: INK }}>
      {children ?? label}
    </button>
  )
}

export function Keypad({ onType, onBack }) {
  // 실제 키보드(데스크톱)도 받는다
  useEffect(() => {
    const h = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (/^[a-zA-Z]$/.test(e.key)) { onType(e.key.toLowerCase()); e.preventDefault() }
      else if (e.key === 'Backspace') { onBack(); e.preventDefault() }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onType, onBack])
  return (
    <div className="w-full" style={{ background: '#F4E9D8', borderTop: `${u(1.5)} solid ${LINE}`, padding: `${u(9)} ${u(6)} calc(env(safe-area-inset-bottom) + ${u(10)})` }}>
      <div className="mx-auto flex flex-col" style={{ maxWidth: u(420), gap: u(9) }}>
        {ROWS.map((row, r) => (
          <div key={row} className="flex" style={{ gap: u(5), padding: r === 1 ? `0 ${u(16)}` : 0 }}>
            {row.split('').map((ch) => <Key key={ch} label={ch} onPress={() => onType(ch)} />)}
            {r === 2 && (
              <Key label="지우기" wide onPress={onBack}>
                <svg viewBox="0 0 28 20" aria-hidden style={{ width: u(24), height: u(17) }}>
                  <path d="M9 2 H25 a2 2 0 0 1 2 2 V16 a2 2 0 0 1 -2 2 H9 L2 10 Z" fill="none" stroke="#8A5A3C" strokeWidth="2.2" strokeLinejoin="round" />
                  <path d="M13 7 L19 13 M19 7 L13 13" stroke="#8A5A3C" strokeWidth="2.2" strokeLinecap="round" />
                </svg>
              </Key>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

/* ---------------- 일본어 가나 키패드(10키) ---------------- */
// 한 번 누르면 첫 글자, 같은 키를 이어 누르면 다음 글자(あ→い→う…), 밀어 쓰기: ←い ↑う →え ↓お
const KANA = [
  ['あいうえお', 'かきくけこ', 'さしすせそ'],
  ['たちつてと', 'なにぬねの', 'はひふへほ'],
  ['まみむめも', 'やゆよ', 'らりるれろ'],
  [null, 'わをんー', null],
]
// ゛゜小 — 마지막 글자 모양을 차례로 돌린다
const MARKS = ['あぁ', 'いぃ', 'うぅゔ', 'えぇ', 'おぉ', 'かが', 'きぎ', 'くぐ', 'けげ', 'こご', 'さざ', 'しじ', 'すず', 'せぜ', 'そぞ', 'ただ', 'ちぢ', 'つっづ', 'てで', 'とど', 'はばぱ', 'ひびぴ', 'ふぶぷ', 'へべぺ', 'ほぼぽ', 'やゃ', 'ゆゅ', 'よょ', 'わゎ']
export const markOf = (ch) => {
  const g = MARKS.find((m) => m.includes(ch))
  if (!g) return null
  const chs = [...g]
  return chs[(chs.indexOf(ch) + 1) % chs.length]
}

function KanaKey({ row, onTap, onFlick }) {
  const [down, setDown] = useState(null) // 누른 위치
  const [dir, setDir] = useState(0)
  const chs = [...row]
  const dirOf = (e) => {
    if (!down) return 0
    const dx = e.clientX - down.x
    const dy = e.clientY - down.y
    if (Math.hypot(dx, dy) < 18) return 0
    if (Math.abs(dx) > Math.abs(dy)) return dx < 0 ? 1 : 3
    return dy < 0 ? 2 : 4
  }
  return (
    <button type="button" aria-label={chs[0]}
      onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture?.(e.pointerId); setDown({ x: e.clientX, y: e.clientY }); setDir(0) }}
      onPointerMove={(e) => setDir(dirOf(e))}
      onPointerUp={(e) => { const d = dirOf(e); setDown(null); setDir(0); if (d && chs[d]) onFlick(chs[d]); else onTap() }}
      onPointerCancel={() => { setDown(null); setDir(0) }}
      className="relative flex flex-1 select-none touch-manipulation items-center justify-center font-hv"
      style={{ height: u(48), borderRadius: u(10), background: down ? '#F3E6D2' : CARD, border: `${u(1.5)} solid #DCCBB2`, boxShadow: down ? 'none' : `0 ${u(3)} 0 #DCCBB2`, transform: down ? `translateY(${u(2)})` : 'none', fontSize: u(21), color: INK }}>
      {down && dir && chs[dir] ? <span style={{ color: '#E07A3A' }}>{chs[dir]}</span> : chs[0]}
      {/* 밀어 쓰기 안내 — 누르고 있는 동안 둘레에 */}
      {down && !dir && (
        <span aria-hidden className="pointer-events-none absolute inset-0 hv-body" style={{ fontSize: u(10.5), color: '#B3A497' }}>
          {chs[1] && <span className="absolute" style={{ left: u(5), top: '50%', transform: 'translateY(-50%)' }}>{chs[1]}</span>}
          {chs[2] && <span className="absolute" style={{ top: u(2), left: '50%', transform: 'translateX(-50%)' }}>{chs[2]}</span>}
          {chs[3] && <span className="absolute" style={{ right: u(5), top: '50%', transform: 'translateY(-50%)' }}>{chs[3]}</span>}
          {chs[4] && <span className="absolute" style={{ bottom: u(1), left: '50%', transform: 'translateX(-50%)' }}>{chs[4]}</span>}
        </span>
      )}
    </button>
  )
}

export function KanaKeypad({ onType, onReplace, onBack, getLast }) {
  const tap = useRef({ row: null, at: 0, i: 0 })
  const press = (row) => {
    const now = Date.now()
    const t = tap.current
    const chs = [...row]
    if (t.row === row && now - t.at < 1100 && getLast() === chs[t.i]) {
      t.i = (t.i + 1) % chs.length
      onReplace(chs[t.i])
    } else {
      t.i = 0
      onType(chs[0])
    }
    t.row = row; t.at = now
  }
  const flick = (ch) => { tap.current = { row: null, at: 0, i: 0 }; onType(ch) }
  const mark = () => {
    tap.current = { row: null, at: 0, i: 0 }
    const m = markOf(getLast())
    if (m) { feel.tap(); onReplace(m) }
  }
  const back = () => { tap.current = { row: null, at: 0, i: 0 }; onBack() }

  // 실제 키보드(데스크톱 일본어 입력)도 받는다
  useEffect(() => {
    const h = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return
      if (/^[ぁ-ゖァ-ヶー]$/.test(e.key)) { onType(e.key); e.preventDefault() }
      else if (e.key === 'Backspace') { onBack(); e.preventDefault() }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onType, onBack])

  const side = (label, onPress, children) => <Key label={label} onPress={onPress} h={48}>{children}</Key>
  return (
    <div className="w-full" style={{ background: '#F4E9D8', borderTop: `${u(1.5)} solid ${LINE}`, padding: `${u(9)} ${u(8)} calc(env(safe-area-inset-bottom) + ${u(10)})` }}>
      <div className="mx-auto flex flex-col" style={{ maxWidth: u(380), gap: u(8) }}>
        {KANA.map((row, r) => (
          <div key={r} className="flex" style={{ gap: u(7) }}>
            {row.map((k, c) => (k
              ? <KanaKey key={k} row={k} onTap={() => press(k)} onFlick={flick} />
              : <span key={`e${c}`} className="flex-1" />))}
            <div className="flex" style={{ flex: 1 }}>
              {r === 0 && side('지우기', back, (
                <svg viewBox="0 0 28 20" aria-hidden style={{ width: u(24), height: u(17) }}>
                  <path d="M9 2 H25 a2 2 0 0 1 2 2 V16 a2 2 0 0 1 -2 2 H9 L2 10 Z" fill="none" stroke="#8A5A3C" strokeWidth="2.2" strokeLinejoin="round" />
                  <path d="M13 7 L19 13 M19 7 L13 13" stroke="#8A5A3C" strokeWidth="2.2" strokeLinecap="round" />
                </svg>
              ))}
              {r === 1 && side('탁점·반탁점·작은 글자', mark, <span style={{ fontSize: u(15) }}>゛゜小</span>)}
              {r === 2 && side('장음', () => flick('ー'), 'ー')}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
