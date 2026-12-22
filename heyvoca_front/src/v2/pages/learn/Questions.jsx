import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import usePress from '../../components/usePress'
import { feel, sfx, vibe } from '../../lib/feel'
import { INK } from '../home/HomeParts'
import { u, UNIT_STYLE } from '../home/scale'
import { createPortal } from 'react-dom'
import { RoundBtn } from '../common/TopBar'
import { TONES as TONE, Stamp, Shake } from './fx'
import icSpeaker from '../../assets/hv/dict/ic_speaker@2x.webp'

const SUB = 'var(--c-8C7466,#8C7466)'
const CARD = 'var(--c-FFFDF8,#FFFDF8)'
const LINE = 'var(--c-E3D3BC,#E3D3BC)'
const SHADE = 'var(--c-E9DCC8,#E9DCC8)'

const Img = ({ src, w, style }) => (
  <img src={src} alt="" draggable={false} className="pointer-events-none select-none object-contain" style={{ width: u(w), ...style }} />
)

/** 키보드가 있는 기기(마우스·트랙패드)인지 — 조각에 단축키 숫자를 보일지 */
const FINE = typeof window !== 'undefined' && window.matchMedia?.('(hover: hover) and (pointer: fine)').matches

/** 품사 꼬리표 */
function Pos({ children, tone = 'idle' }) {
  const [, edge, ink] = TONE[tone]
  return (
    <span className="hv-body inline-flex shrink-0 items-center whitespace-nowrap"
      style={{ height: u(21), padding: `0 ${u(6)}`, borderRadius: u(6), fontSize: u(11.5), background: tone === 'idle' ? 'var(--c-F6EEE3,#F6EEE3)' : 'rgba(var(--hv-glass-rgb),.7)', border: `${u(1.2)} solid ${tone === 'idle' ? 'var(--c-E3D3BC,#E3D3BC)' : edge}`, color: tone === 'idle' ? 'var(--c-8C7466,#8C7466)' : ink }}>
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
    <button type="button" aria-label={label} {...handlers} disabled={disabled} data-fly={tone === 'good' ? 'opt' : undefined} tabIndex={-1}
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
    <div className={`relative w-full ${className}`} data-fly={tone === 'good' ? 'card' : undefined}
      style={{ borderRadius: u(20), background: idle ? CARD : bg, border: `${u(2)} solid ${idle ? LINE : edge}`, boxShadow: `0 ${u(4)} 0 ${idle ? SHADE : edge}`, transition: 'background .15s, border-color .15s', ...style }}>
      {children}
      {(tone === 'good' || tone === 'bad' || ((tone === 'show' || tone === 'miss') && stampLabel)) && <Stamp kind={tone} label={stampLabel} />}
    </div>
  )
}

/** 숨긴 복사본의 높이를 잰다(px) — 자리를 미리 딱 맞게 잡아 두는 데 쓴다 */
function useHeight() {
  // 콜백 ref — 흔들기(Shake) 등으로 노드가 새로 만들어져도 새 노드를 다시 잰다. 떨어진 노드의 0 은 무시.
  const [h, setH] = useState(0)
  const ro = useRef(null)
  const ref = useCallback((el) => {
    ro.current?.disconnect()
    if (!el) return
    const on = () => { if (el.isConnected && el.offsetHeight) setH(el.offsetHeight) }
    on()
    ro.current = new ResizeObserver(on)
    ro.current.observe(el)
  }, [])
  useEffect(() => () => ro.current?.disconnect(), [])
  return [ref, h]
}

/**
 * 듣기 문제 — 글자를 흐리게 가려 두고, 누르면 보여 준다(채점되면 저절로 열린다).
 * 고르는 판(Tile) 안에 있어도 이 부분을 누르면 고르기가 아니라 '보기'만 한다.
 */
function Veil({ open, children, onOpen, className = '', style, labelLeft = false }) {
  const [shown, setShown] = useState(false)
  const on = open || shown
  const stop = (e) => e.stopPropagation()
  // 여는 자리는 '눌러서 보기' 글자와 그 둘레 조금뿐 — 나머지(가린 글자 위)를 누르면 아래 카드가 눌린다(듣기·고르기)
  return (
    <span className={`relative inline-block max-w-full ${className}`} style={style}>
      <span className="block" style={{ filter: on ? 'none' : `blur(${u(7)})`, opacity: on ? 1 : 0.75, transition: 'filter .25s, opacity .25s', userSelect: on ? 'auto' : 'none' }}>{children}</span>
      {!on && (
        <span className={`pointer-events-none absolute inset-0 flex items-center ${labelLeft ? 'justify-start' : 'justify-center'}`} style={{ paddingLeft: labelLeft ? u(6) : 0 }}>
          <span role="button" aria-label="눌러서 보기" className="hv-body pointer-events-auto whitespace-nowrap"
            onPointerDown={stop} onClick={stop} onPointerUp={(e) => { stop(e); feel.pick(); setShown(true); onOpen?.() }}
            style={{ padding: `${u(5)} ${u(8)}`, fontSize: u(12), color: 'var(--c-A08672,#A08672)', fontWeight: 700, cursor: 'pointer' }}>
            눌러서 보기
          </span>
        </span>
      )}
    </span>
  )
}

/** 카드 위 '듣기 문제' 띠 */
function ListenBadge() {
  return (
    <span className="hv-body absolute flex items-center" style={{ left: u(14), top: u(-13), height: u(24), padding: `0 ${u(10)}`, borderRadius: u(12), background: 'var(--c-EAF3FB,#EAF3FB)', border: `${u(1.6)} solid var(--c-A9CBEF,#A9CBEF)`, fontSize: u(12), color: 'var(--c-2F6FB0,#2F6FB0)', fontWeight: 700 }}>듣기 문제</span>
  )
}

/** 신규 단어 확인 띠 — 'NEW · 이 단어 아시나요?' */
function NewBadge() {
  return (
    <span className="absolute left-1/2 flex items-center whitespace-nowrap" style={{ top: u(-14), transform: 'translateX(-50%)', height: u(27), padding: `0 ${u(11)} 0 ${u(4)}`, gap: u(6), borderRadius: u(14), background: 'var(--c-E4F5F0,#E4F5F0)', border: `${u(1.8)} solid var(--c-8FD3C2,#8FD3C2)`, boxShadow: `0 ${u(2)} 0 var(--c-BFE6DB,#BFE6DB)` }}>
      <span className="font-hv flex items-center" style={{ height: u(19), padding: `0 ${u(7)}`, borderRadius: u(10), background: 'var(--c-4FB7A2,#4FB7A2)', color: '#fff', fontSize: u(11.5), letterSpacing: '0.04em' }}>NEW</span>
      <span className="font-hv" style={{ fontSize: u(13.5), color: 'var(--c-2F7F72,#2F7F72)' }}>이 단어 아시나요?</span>
    </span>
  )
}

/** 단어 카드(위) — 단어·발음 기호·발음 듣기. listen 이면 채점 전까지 단어를 가리고 큰 스피커만 */
function WordCard({ w, onSpeak, tone = 'idle', listen }) {
  // 듣기 문제 — 단어는 흐리게 가려 두고(누르면 보임) 스피커는 그대로
  const body = (
    <>
      {w.language === 'ja' && w.reading && w.reading !== w.word && <p className="hv-body" style={{ marginBottom: u(2), fontSize: u(14), color: SUB }}>{w.reading}</p>}
      <p className="font-hv break-words" style={{ fontSize: u(w.word.length > 18 ? 23 : w.word.length > 11 ? 28 : 33), lineHeight: 1.15, color: tone === 'idle' ? INK : TONE[tone][2] }}>{w.word}</p>
      {w.ipa && w.language !== 'ja' && <p className="hv-body" style={{ marginTop: u(6), fontSize: u(14), color: SUB }}>{w.ipa}</p>}
    </>
  )
  return (
    <BigCard tone={tone} className="flex items-center" style={{ height: u(150), padding: `0 ${u(18)} 0 ${u(20)}` }}>
      {listen && tone === 'idle' && <ListenBadge />}
      <div className={listen ? 'flex min-w-0 flex-1 items-center self-stretch' : 'min-w-0 flex-1'} style={listen ? { marginRight: u(10) } : undefined}>
        {listen ? <Veil open={tone !== 'idle'} labelLeft className="flex h-full w-full items-center" style={{ display: 'flex' }}><div>{body}</div></Veil> : body}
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

export const McQuestion = forwardRef(function McQuestion({ q, graded, result, onReady, onSpeak, recall, autoSpeak, onCover, onUnknownNow }, ref) {
  const [pick, setPick] = useState(null)
  const m2w = q.dir === 'm2w' // 뜻 보고 단어 고르기 — 보기가 단어
  // 실험실 '먼저 떠올려 보기' — 보기를 가려 두고, 뜻을 떠올린 뒤 연다
  const [covered, setCovered] = useState(!!recall)
  useEffect(() => { onCover?.(covered && !graded); return () => onCover?.(false) }, [covered, graded]) // eslint-disable-line react-hooks/exhaustive-deps
  const showPos = !m2w && q.options.every((o) => o.pos)
  const [out, setOut] = useState(new Set()) // 힌트로 지운 보기

  useImperativeHandle(ref, () => ({
    grade: () => (pick === q.answer ? { kind: 'correct', items: [{ w: q.word, ok: true }] } : { kind: 'wrong', items: [{ w: q.word, ok: false, picked: q.options[pick]?.id }] }),
    unknown: () => { setPick(null); setCovered(false); return { kind: 'unknown', items: [{ w: q.word, ok: false }] } },
    hint: () => {
      if (covered) return false
      if (out.size > 0) return false
      const cand = q.options.map((_, i) => i).filter((i) => i !== q.answer && i !== pick)
      setOut(new Set([cand[0]]))
      return '틀린 보기 하나를 지웠어요'
    },
    // 키보드 — 1~4 로 보기 고르기
    key: (k) => { if (covered) return; const i = Number(k) - 1; if (i >= 0 && i < q.options.length) choose(i) },
  }), [pick, q, out, covered]) // eslint-disable-line react-hooks/exhaustive-deps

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
          <div className="absolute z-[2] flex flex-col items-center justify-center text-center" style={{ inset: `${u(-4)} ${u(-4)}`, borderRadius: u(18), background: 'rgba(var(--hv-page-rgb),.86)', backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)', border: `${u(2)} dashed ${LINE}` }}>
            <p className="font-hv" style={{ fontSize: u(19), color: INK }}>{m2w ? '이 뜻의 단어, 바로 떠오르나요?' : '이 단어의 뜻, 바로 떠오르나요?'}</p>
            <p className="hv-body break-keep" style={{ marginTop: u(7), padding: `0 ${u(18)}`, fontSize: u(13), lineHeight: 1.5, color: SUB }}>바로 떠오르지 않으면 아직 모르는 단어예요.<br />보기를 보고 짐작하지 말고 솔직하게 골라 주세요.</p>
            <div className="flex" style={{ marginTop: u(16), gap: u(10) }}>
              <button type="button" onClick={() => { feel.pick(); setCovered(false); onUnknownNow?.() }} className="font-hv"
                style={{ height: u(46), width: u(128), borderRadius: u(14), background: 'var(--c-FFFDF8,#FFFDF8)', border: `${u(1.8)} solid var(--c-D6C2A4,#D6C2A4)`, boxShadow: `0 ${u(3)} 0 var(--c-E6D5BA,#E6D5BA)`, fontSize: u(17), color: 'var(--c-7A6253,#7A6253)' }}>
                모르겠어요
              </button>
              <button type="button" onClick={() => { feel.pick(); setCovered(false) }} className="font-hv"
                style={{ height: u(46), width: u(128), borderRadius: u(14), background: 'var(--c-FD9F76,#FD9F76)', border: `${u(1.8)} solid var(--c-D17552,#D17552)`, boxShadow: `0 ${u(3)} 0 var(--c-E98660,#E98660)`, fontSize: u(17), color: '#fff' }}>
                알아요
              </button>
            </div>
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

function MatchCard({ tone, num, text, isWord, onPress, disabled, shake, sound, badge, wk }) {
  const [seen, setSeen] = useState(false) // 듣기 — '눌러서 보기'를 눌러 글자를 본 뒤엔 스피커 표시도 거둔다
  const stampKind = ['good', 'bad', 'pick', 'miss', 'show'].includes(tone) ? tone : null
  return (
    <Shake n={shake} data-match-w={wk}>
      <span className="relative block">
      {/* 듣기 카드 — 사지선다 위 카드처럼 왼쪽 위 테두리에 '듣기 문제' 띠 */}
      {badge && <span className="hv-body pointer-events-none absolute z-[2] flex items-center" style={{ left: u(22), top: u(-9), height: u(18), padding: `0 ${u(7)}`, borderRadius: u(9), background: 'var(--c-EAF3FB,#EAF3FB)', border: `${u(1.4)} solid var(--c-A9CBEF,#A9CBEF)`, fontSize: u(10.5), color: 'var(--c-2F6FB0,#2F6FB0)', fontWeight: 700 }}>듣기 문제</span>}
      <Tile tone={tone} onPress={onPress} disabled={disabled} label={text} style={{ height: u(78) }}>
        <span className="relative flex h-full items-center justify-center text-center" style={{ padding: `0 ${u(8)}` }}>
          {num != null && <span className="hv-body absolute" style={{ left: u(8), top: u(5), fontSize: u(11.5), color: tone === 'idle' ? SUB : TONE[tone][2] }}>{num}</span>}
          {(() => {
            const label = <span className={isWord ? 'font-hv break-words' : 'hv-body break-keep'} style={{ fontSize: u(isWord ? (text.length > 11 ? 15 : 17) : 14.5), lineHeight: 1.3, color: tone === 'idle' ? INK : TONE[tone][2] }}>{text}</span>
            if (!sound) return label
            // 듣기 — 가린 단어(딱 '눌러서 보기' 자리만 누르면 보임) + 오른쪽 스피커 표시.
            // 스피커는 '이 카드는 소리'라는 표시일 뿐 버튼이 아니다 — 카드를 누르면 고르면서 읽어 준다.
            return (
              <span className="flex w-full items-center" style={{ gap: u(4), paddingLeft: u(8), paddingRight: seen ? u(8) : u(4) }}>
                <span className={`min-w-0 flex-1 ${seen ? 'text-center' : 'text-left'}`}><Veil open={false} labelLeft onOpen={() => setSeen(true)} className="max-w-full" style={{ minWidth: u(72) }}>{label}</Veil></span>
                <AnimatePresence initial={false}>
                  {!seen && (
                    <motion.span key="spk" aria-hidden className="pointer-events-none flex shrink-0 items-center" initial={{ opacity: 1, width: 'auto' }} exit={{ opacity: 0, width: 0, transition: { duration: 0.22 } }}>
                      <Img src={icSpeaker} w={22} />
                    </motion.span>
                  )}
                </AnimatePresence>
              </span>
            )
          })()}
        </span>
        {stampKind && <Stamp key={stampKind} kind={stampKind} />}
      </Tile>
      </span>
    </Shake>
  )
}

/**
 * 왼쪽 단어(번호 있음) · 오른쪽 뜻(번호 없음). 단어와 뜻을 하나씩 고르면 바로 채점한다.
 * 맞으면 둘 다 초록 + 도장, 뜻에도 단어 번호가 붙는다.
 * 틀리면 둘 다 흔들리며 빨간 '오답' 도장 → 그 기록은 맞힐 때까지 남는다(연한 빨강 + 오답 도장).
 * 모두 맞히면 onDone.
 */
export const MatchQuestion = forwardRef(function MatchQuestion({ q, graded, onDone, onSpeak, autoSpeak, onPairOk, onPair }, ref) {
  // 듣기 카드 — 카드마다 따로(q.listen 번호들). 예전 문제(dir 'listen')는 네 장 모두. 맞히거나 채점되면 글자가 보인다
  const isListen = (k) => q.dir === 'listen' || (q.listen || []).includes(k)
  // 단어는 늘 왼쪽(번호 1~4) · 뜻은 오른쪽(번호 없음 → 맞히면 단어 번호가 붙는다)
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
    // 키보드 — 숫자로 왼쪽 단어를 고르고, 이어서 숫자로 오른쪽 뜻(위에서부터)을 고른다. Esc 는 고르기 취소
    key: (k) => {
      if (k === 'Escape') { setSel(null, null); return }
      const i = Number(k) - 1
      if (!(i >= 0 && i < n)) return
      if (selRef.current.w != null) tapM(i)
      else tapW(i)
    },
  }), [q, flash]) // eslint-disable-line react-hooks/exhaustive-deps

  const tryPair = (w, m) => {
    setSel(null, null)
    if (pairOfPos(m) === w) {
      feel.correct() // 사지선다 정답과 같은 소리(한 짝 = 한 문제)
      onPairOk?.(q.pairs[w], w)
      onPair?.(true)
      settle({ ...resRef.current, [w]: 'good' })
    } else {
      feel.wrong()
      picks.current[w] = pairOfPos(m)
      setLast((l) => ({ w, m, n: (l?.n || 0) + 1 }))
      later(() => setLast((l) => (l && l.w === w && l.m === m ? { ...l, w: null, m: null } : l)), 650)
      onPair?.(false)
      settle({ ...resRef.current, [w]: 'miss' })
    }
  }
  const tapW = (k) => {
    const { w, m } = selRef.current
    if (graded || resRef.current[k]) return
    if (isListen(k) || autoSpeak) onSpeak(q.pairs[k]) // 고른 단어를 읽어 준다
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
          <MatchCard key={`w${k}`} wk={k} disabled={graded} tone={toneW(k)} num={k + 1} text={p.word} isWord onPress={() => tapW(k)}
            sound={isListen(k) && !res[k]} badge={isListen(k) && !res[k]} shake={last?.w === k ? last.n : 0} />,
          <MatchCard key={`m${m}`} disabled={graded} tone={toneM(m)} num={res[mk] ? mk + 1 : null} text={q.pairs[mk].meaning.split(', ').slice(0, 2).join(', ')} onPress={() => tapM(m)}
            shake={last?.m === m ? last.n : 0} />,
        ]
        return cells
      })}
    </div>
  )
})

/* ---------------- 철자 쓰기(뜻 보고 단어 쓰기) ---------------- */

const toHira = (s) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
/** 철자 칸 하나 — 비교는 대소문자·가타카나 구분 없이 */
const norm = (c) => toHira(c || '').toLowerCase()
/** 쓰는 칸인지(띄어쓰기·하이픈·문장부호는 미리 채워 둔다) */
const isSlot = (c, ja) => (ja ? /[ぁ-ゖァ-ヶーa-zA-Z0-9]/.test(c) : /[a-zA-Z0-9]/.test(c))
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
      setLetters((l) => { const i = l.findIndex((c) => !c); if (i < 0) { sfx.tap(); return l } feel.place(i); const x = l.slice(); x[i] = isKata(chars[i]) ? toKata(ch) : ch; return x })
    },
    // 가나 키패드 — 같은 키를 연달아 누르면 마지막 글자를 바꾼다 / ゛゜小 는 마지막 글자 모양을 돌린다
    replace: (ch) => {
      if (graded) return
      const i = lastTyped()
      if (i < 0) return
      feel.place(i)
      setLetters((l) => { const x = l.slice(); x[i] = isKata(chars[i]) ? toKata(ch) : ch; return x })
    },
    last: () => { const i = lastTyped(); return i < 0 ? '' : toHira(letters[i]) },
    back: () => {
      if (graded) return
      setLetters((l) => {
        for (let i = l.length - 1; i >= 0; i--) if (l[i] && !fixed(i)) { feel.unplace(); const x = l.slice(); x[i] = ''; return x }
        sfx.tap()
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
  // '아는지 확인'에서 틀리면 — 오답이라는 건 분명히(연한 빨강 + '몰랐어요' 도장), 다만 흔들기 없이 부드럽게
  const learnIt = q.pretest && graded && result?.kind !== 'correct'
  const cardTone = !graded ? 'idle' : result?.kind === 'correct' ? 'good' : learnIt ? 'miss' : 'bad'

  const slot = (i) => {
    const c = letters[i]
    const shownCh = revealed && graded ? chars[i] : c
    let color = INK
    let line = 'var(--c-CDB89C,#CDB89C)'
    if (!slots[i]) line = 'transparent'
    else if (graded) {
      const ok = !revealed && norm(c) === norm(chars[i])
      color = revealed ? TONE.show[2] : ok ? TONE.good[2] : TONE.bad[2]
      line = revealed ? TONE.show[1] : ok ? TONE.good[1] : TONE.bad[1]
    } else if (i < given) { color = 'var(--c-A08A78,#A08A78)' }
    else if (hinted[i]) { color = 'var(--c-3E9A8C,#3E9A8C)'; line = 'var(--c-8FD3C7,#8FD3C7)' }
    else if (i === cursor) { line = 'var(--c-F08A4B,#F08A4B)' }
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
      <BigCard tone={cardTone} stampLabel={learnIt ? '몰랐어요' : undefined} className="flex flex-col items-center justify-center text-center" style={{ minHeight: u(214), padding: `${u(18)} ${u(16)} ${u(12)}` }}>
        {/* 신규 단어 확인 문제 표시 — 카드 위 테두리에 걸친 띠(높이를 차지하지 않는다) */}
        {q.pretest && <NewBadge />}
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
// 조각 크기 — 답 자리가 넘치면 한 단계씩 줄인다(0 보통 · 1 작게 · 2 더 작게)
const CHUNK = [{ h: 45, p: 14, en: 16, ko: 15.5 }, { h: 39, p: 11, en: 14.5, ko: 14 }, { h: 34, p: 8, en: 13, ko: 12.5 }, { h: 30, p: 6, en: 12, ko: 11.5 }]

function Chunk({ text, en, tone = 'idle', onPress, disabled, ghost, size = 0, keyNo }) {
  const Z = CHUNK[size]
  if (ghost) {
    // 자리만 남긴다(조각을 쓰면 아래 줄이 다시 흐르지 않게)
    return (
      <span aria-hidden className={en ? 'font-hv' : 'hv-body'}
        style={{ display: 'inline-flex', alignItems: 'center', height: u(Z.h), padding: `0 ${u(Z.p)}`, borderRadius: u(12), border: `${u(1.8)} dashed var(--c-E3D3BC,#E3D3BC)`, background: 'rgba(var(--hv-glass-rgb),.45)', fontSize: u(en ? Z.en : Z.ko), color: 'transparent' }}>
        {text}
      </span>
    )
  }
  return (
    <Tile tone={tone} onPress={onPress} disabled={disabled} label={text} radius={12} style={{ width: 'auto', height: u(Z.h) }}>
      <span className={`flex h-full items-center whitespace-nowrap ${en ? 'font-hv' : 'hv-body'}`}
        style={{ padding: `0 ${u(Z.p)}`, fontSize: u(en ? Z.en : Z.ko), color: tone === 'idle' ? INK : TONE[tone][2] }}>
        {text}
      </span>
      {keyNo != null && <span aria-hidden className="hv-body absolute" style={{ left: u(4), top: u(1), fontSize: u(9.5), color: 'var(--c-B6A08A,#B6A08A)' }}>{keyNo}</span>}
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
  const marks = q.marks || []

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
    // 키보드 — 숫자로 아래 조각 놓기(조각 왼쪽 위 작은 숫자), Backspace 로 마지막 조각 되돌리기
    key: (k) => {
      if (k === 'Backspace') { if (placed.length) takeBack(placed[placed.length - 1]); return }
      const b = q.bank[Number(k) - 1]
      if (b) put(b.id)
    },
  }), [placed, q, hintUsed, need, graded]) // eslint-disable-line react-hooks/exhaustive-deps

  const put = (id, at = placed.length) => {
    if (graded || placed.includes(id) || placed.length >= need) return
    feel.place(placed.length)
    const x = placed.slice(); x.splice(Math.min(at, x.length), 0, id); setPlaced(x)
  }
  const takeBack = (id) => {
    if (graded) return
    feel.unplace()
    setPlaced(placed.filter((x) => x !== id))
  }
  const move = (id, at) => { // 놓인 조각 순서 바꾸기
    if (graded) return
    const x = placed.filter((v) => v !== id); x.splice(Math.min(at, x.length), 0, id)
    feel.place(at); setPlaced(x)
  }
  const reset = () => { if (graded) return; if (placed.length) { feel.unplace(); setPlaced([]) } }

  // 끌어다 놓기 — 아래 조각을 답 자리로, 놓인 조각은 자리 바꾸기·밖으로 빼기. 살짝만 움직이면 그냥 누름으로 본다
  const [drag, setDrag] = useState(null) // { id, from:'bank'|'ans', t, x, y, dx, dy }
  const dragRef = useRef(null)
  const insertAt = (x, y) => {
    const el = ansRef.current
    if (!el) return -1
    const r = el.getBoundingClientRect()
    if (x < r.left - 30 || x > r.right + 30 || y < r.top - 40 || y > r.bottom + 40) return -1
    const nodes = [...el.querySelectorAll('[data-pi]')].filter((n) => n.dataset.pi !== dragRef.current?.id)
    for (let i = 0; i < nodes.length; i++) {
      const b = nodes[i].getBoundingClientRect()
      if (y < b.top) return i
      if (y <= b.bottom && x < b.left + b.width / 2) return i
    }
    return nodes.length
  }
  const dragProps = (id, from, t, onTap) => (graded ? {} : {
    style: { touchAction: 'none' },
    onPointerDown: (e) => {
      if (e.button !== undefined && e.button !== 0) return
      const r = e.currentTarget.getBoundingClientRect()
      dragRef.current = { id, from, t, sx: e.clientX, sy: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, on: false, w: r.width }
      e.currentTarget.setPointerCapture?.(e.pointerId)
    },
    onPointerMove: (e) => {
      const d = dragRef.current
      if (!d) return
      if (!d.on && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 8) return
      d.on = true
      setDrag({ ...d, x: e.clientX, y: e.clientY, at: insertAt(e.clientX, e.clientY) })
    },
    onPointerUp: (e) => {
      const d = dragRef.current
      dragRef.current = null
      if (!d) return
      if (!d.on) { onTap(); return }
      setDrag(null)
      const at = insertAt(e.clientX, e.clientY)
      if (d.from === 'bank') { if (at >= 0) put(d.id, at) }
      else if (at < 0) takeBack(d.id)
      else move(d.id, at)
    },
    onPointerCancel: () => { dragRef.current = null; setDrag(null) },
  })

  const cardTone = !graded ? 'idle' : result?.kind === 'correct' ? 'good' : 'bad'
  const listen = !!q.listen // 듣기 문제 — 보이는 쪽 문장을 가려 두고 소리로 맞힌다(누르면 보임)

  // 답 자리에 놓인 조각이 잡아 둔 높이를 넘치면(오답 조각이 더 길 때 등) 조각을 한 단계씩 줄인다
  const [size, setSize] = useState(0)
  const ansRef = useRef(null)
  useLayoutEffect(() => {
    const el = ansRef.current
    if (!el || size >= CHUNK.length - 1 || !placed.length || !measH) return
    // 숨긴 높이 재기용 복사본(첫 자식)은 빼고, 놓인 조각이 아래로 넘쳤는지만 본다
    // 레이아웃 위치(offsetTop)로 잰다 — 놓이는 조각의 튀어 오르는 움직임(transform)에 속지 않게
    const bottom = Math.max(...[...el.children].slice(1).map((c) => c.offsetTop + c.offsetHeight))
    if (bottom > el.clientHeight + 2) setSize(size + 1)
  })

  // 답 자리 높이는 문제마다 한 번 정해 고정 — 조각을 놓든 채점하든 카드 높이가 변하지 않는다.
  // 정답 조각들로 채웠을 때의 높이를 숨긴 복사본으로 실제로 재서 딱 그만큼만 잡는다.
  // 정답 조각 기준으로 잰다 — 더 긴 오답 조각이 놓여 넘치면 위에서 조각 크기를 한 단계씩 줄여 맞춘다
  const widest = q.chunks.map((t, i) => ({ id: `m${i}`, t }))
  const [measRef, measH] = useHeight()
  const [fixRef, fixH] = useHeight()
  const fixText = enBlank ? q.en : q.ko
  const answerStyle = { gap: `${u(8)} ${u(7)}`, alignContent: 'center' }

  // 답 자리 — 놓은 조각 + 남은 자리 밑줄
  const answer = (
    <div ref={ansRef} className="relative flex flex-wrap items-center" style={{ ...answerStyle, height: measH ? measH : u(45) }}>
      {/* 높이 재기용 숨긴 복사본 */}
      <div ref={measRef} aria-hidden className="pointer-events-none invisible absolute inset-x-0 top-0 flex flex-wrap items-center" style={answerStyle}>
        {widest.map((b, i) => (
          <span key={b.id} className="inline-flex items-center" style={{ gap: u(3) }}>
            {marks[i]?.pre && <span className={enBlank && latin ? 'font-hv' : 'hv-body'} style={{ fontSize: u(enBlank && latin ? CHUNK[0].en + 1 : CHUNK[0].ko + 1), margin: `0 ${u(-3)}` }}>{marks[i].pre}</span>}
            <Chunk text={b.t} en={enBlank && latin} ghost />
            {marks[i]?.post && <span className={enBlank && latin ? 'font-hv' : 'hv-body'} style={{ fontSize: u(enBlank && latin ? CHUNK[0].en + 1 : CHUNK[0].ko + 1), margin: `0 ${u(-3)}` }}>{marks[i].post}</span>}
          </span>
        ))}
      </div>
      {Array.from({ length: need }, (_, i) => {
        const shown = revealed && graded ? { id: `r${i}`, t: q.chunks[i] } : placed[i] != null ? byId[placed[i]] : null
        const mk = marks[i] || {}
        const P = (t) => (t ? <span aria-hidden className={enBlank && latin ? 'font-hv' : 'hv-body'} style={{ fontSize: u(enBlank && latin ? CHUNK[size].en + 1 : CHUNK[size].ko + 1), color: 'var(--c-8A6A55,#8A6A55)', margin: `0 ${u(-3)}` }}>{t}</span> : null)
        // 끌고 있는 자리 표시 — 여기 들어간다
        const gapHere = drag && drag.at === i
        return (
          <span key={shown ? shown.id : `s${i}`} className="inline-flex items-center" style={{ gap: u(3) }}>
            {gapHere && <span aria-hidden className="inline-block rounded-full" style={{ width: u(4), height: u(CHUNK[size].h - 8), background: 'var(--c-F08A4B,#F08A4B)' }} />}
            {P(mk.pre)}
            {shown ? (
              <motion.div data-pi={shown.id} initial={{ scale: 0.6, y: 18, opacity: 0 }} animate={{ scale: 1, y: 0, opacity: drag?.id === shown.id ? 0.3 : 1 }} transition={{ type: 'spring', damping: 17, stiffness: 520 }}
                {...dragProps(shown.id, 'ans', shown.t, () => takeBack(shown.id))}>
                <Chunk text={shown.t} en={enBlank && latin} disabled={graded} size={size}
                  tone={!graded ? 'idle' : revealed ? 'show' : okAt(i) ? 'good' : 'bad'} />
              </motion.div>
            ) : !graded ? (
              <span aria-hidden className="inline-block rounded-full"
                style={{ width: u(46 - size * 8), height: u(3.5), marginTop: u(CHUNK[size].h - 17), background: i === placed.length ? 'var(--c-F08A4B,#F08A4B)' : 'var(--c-D9C7AE,#D9C7AE)' }} />
            ) : null}
            {P(mk.post)}
          </span>
        )
      })}
      {drag && drag.at === placed.length && placed.length < need && <span aria-hidden className="inline-block rounded-full" style={{ width: u(4), height: u(CHUNK[size].h - 8), background: 'var(--c-F08A4B,#F08A4B)' }} />}
    </div>
  )
  const keyBold = (text, word) => {
    const i = text.toLowerCase().indexOf((word || '').toLowerCase())
    if (i < 0) return text
    return <>{text.slice(0, i)}<b style={{ color: 'var(--c-C9663F,#C9663F)' }}>{text.slice(i, i + word.length)}</b>{text.slice(i + word.length)}</>
  }

  const veil = (el) => (listen ? <Veil open={graded} className="w-full" style={{ display: "block" }}>{el}</Veil> : el)
  // 줄마다 오른쪽 끝에 스피커. 빈칸 줄은 채점 뒤에야 스피커가 나온다(문장이 완성됐을 때만 들려줌).
  const enRow = (
    <div className="flex" style={{ gap: u(8) }}>
      <div className="min-w-0 flex-1">
        {enBlank ? answer : veil(<p className="font-hv break-keep" style={{ fontSize: u(19), lineHeight: 1.45, color: INK }}>{keyBold(q.en, q.key.word)}</p>)}
      </div>
      <RowSpeaker onSpeak={onSpeak} text={q.en} lang={lang} show={!enBlank || graded} />
    </div>
  )
  const koRow = (
    <div className="flex" style={{ gap: u(8) }}>
      <div className="min-w-0 flex-1">
        {!enBlank ? answer : veil(<p className="hv-body break-keep" style={{ fontSize: u(16.5), lineHeight: 1.5, color: 'var(--c-6E5345,#6E5345)' }}>{q.ko}</p>)}
      </div>
      <RowSpeaker onSpeak={onSpeak} text={q.ko} lang="ko" show={enBlank || graded} />
    </div>
  )

  return (
    <div className="flex w-full flex-col items-center">
      <Shake n={cardTone === 'bad' ? 1 : 0} className="w-full">
        <BigCard tone={cardTone} style={{ padding: `${u(16)} ${u(14)} ${u(14)} ${u(16)}` }}>
          {listen && !graded && <ListenBadge />}
          {/* 위: 영어 / 아래: 한글 — 빈칸이 어느 쪽이든 배치는 같다 */}
          {enRow}
          <div aria-hidden style={{ margin: `${u(10)} 0`, borderTop: `${u(1.5)} dashed var(--c-E3D3BC,#E3D3BC)` }} />
          {koRow}
          {/* 정답 줄 — 정답 문장이 차지할 높이만큼만 처음부터 잡아 두고 틀렸을 때만 채운다(카드 높이 고정) */}
          <div className="relative" style={{ marginTop: u(8), height: fixH || u(20) }}>
            <p ref={fixRef} aria-hidden className={`invisible absolute inset-x-0 top-0 break-keep ${enBlank ? 'font-hv' : 'hv-body'}`} style={{ fontSize: u(14), lineHeight: 1.45 }}>
              <span className="hv-body" style={{ fontSize: u(12.5), marginRight: u(6) }}>정답</span>{fixText}
            </p>
            {graded && cardTone === 'bad' && !revealed && (
              <motion.p className={`absolute inset-x-0 top-0 break-keep ${enBlank ? 'font-hv' : 'hv-body'}`} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
                style={{ fontSize: u(14), lineHeight: 1.45, color: TONE.good[2] }}>
                <span className="hv-body" style={{ fontSize: u(12.5), color: SUB, marginRight: u(6) }}>정답</span>{fixText}
              </motion.p>
            )}
          </div>
        </BigCard>
      </Shake>

      {/* 조각 */}
      <div className="flex flex-wrap items-center justify-center" style={{ marginTop: u(18), gap: `${u(9)} ${u(8)}`, opacity: graded ? 0 : 1, pointerEvents: graded ? 'none' : 'auto', transition: 'opacity .2s' }}>
        {/* 맨 앞 — 놓은 조각 모두 되돌리기 */}
        <Tile tone="idle" onPress={reset} label="처음부터 다시" radius={12} style={{ width: u(CHUNK[0].h), height: u(CHUNK[0].h), opacity: placed.length ? 1 : 0.55 }}>
          <span className="flex h-full w-full items-center justify-center">
            <svg viewBox="0 0 24 24" aria-hidden style={{ width: u(21), height: u(21) }}>
              <path d="M5 12 a7 7 0 1 0 2.2 -5.1" fill="none" stroke="var(--c-8A5A3C,#8A5A3C)" strokeWidth="2.6" strokeLinecap="round" />
              <path d="M6.2 2.8 L6.9 7.4 L11.4 6.4" fill="none" stroke="var(--c-8A5A3C,#8A5A3C)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
        </Tile>
        {q.bank.map((b) => (placed.includes(b.id) || (graded && revealed)
          ? <Chunk key={b.id} text={b.t} en={enBlank && latin} ghost />
          : (
            <div key={b.id} {...dragProps(b.id, 'bank', b.t, () => put(b.id))} style={{ touchAction: 'none', opacity: drag?.id === b.id ? 0.3 : 1 }}>
              <Chunk text={b.t} en={enBlank && latin} disabled={graded} keyNo={FINE && q.bank.length <= 9 ? q.bank.indexOf(b) + 1 : null} />
            </div>
          )))}
      </div>

      {/* 끌고 있는 조각 — 손가락을 따라온다 */}
      {drag && createPortal(
        <div className="pointer-events-none fixed z-[80] font-hv" style={{ ...UNIT_STYLE, left: drag.x - drag.dx, top: drag.y - drag.dy, transform: 'scale(1.06) rotate(-2deg)', filter: 'drop-shadow(0 6px 8px rgba(80,50,20,.25))', color: INK }}>
          <Chunk text={drag.t} en={enBlank && latin} />
        </div>, document.body)}
    </div>
  )
})

/* ---------------- 키패드 ---------------- */

const NUMS = '1234567890'
const ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm']
const SYMS = ['-/:;()&@"', ".,?!'#%*+", '=_~<>[]']
const PAD_BOTTOM = 30 // 휴대폰 기본 키보드처럼 아래에 여유를 둔다(홈 막대·제스처 영역과 겹치지 않게)

// 키 손맛 — 누를 때마다 진동. 글자를 넣는 키는 놓이는 소리(place)가 따로 나고, 기능 키(fn)는 '톡' 소리를 낸다
const keyFeel = (fn) => { vibe.key(); if (fn) sfx.tap() }

// 지우기처럼 꾹 누르면 이어서 반복하는 키 — 0.45초 뒤부터 반복, 점점 빨라진다(휴대폰 기본 키보드처럼)
function useRepeat(onPress) {
  const t = useRef(null)
  const stop = () => { clearTimeout(t.current); t.current = null }
  const start = () => {
    stop()
    let n = 0
    const tick = () => { n += 1; vibe.key(); onPress(); t.current = setTimeout(tick, n < 6 ? 95 : n < 16 ? 60 : 35) }
    t.current = setTimeout(tick, 450)
  }
  useEffect(() => stop, [])
  return { start, stop }
}

function Key({ label, onPress, wide, children, h = 42, tone, fs = 19, grow, fn, repeat, pop }) {
  const [down, setDown] = useState(false)
  const rp = useRepeat(onPress)
  const bg = tone === 'dark' ? 'var(--c-E8D9C2,#E8D9C2)' : tone === 'on' ? 'var(--c-FFE1CC,#FFE1CC)' : CARD
  const up = () => { setDown(false); rp.stop() }
  return (
    <button type="button" aria-label={label}
      onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture?.(e.pointerId); setDown(true); keyFeel(fn); onPress(); if (repeat) rp.start() }}
      onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up} onContextMenu={(e) => e.preventDefault()}
      className="relative flex min-w-0 select-none touch-manipulation items-center justify-center font-hv"
      style={{ flex: grow ?? (wide ? 1.55 : 1), height: u(h), borderRadius: u(9), background: down ? 'var(--c-F3E6D2,#F3E6D2)' : bg, border: `${u(1.5)} solid var(--c-DCCBB2,#DCCBB2)`, boxShadow: down ? 'none' : `0 ${u(3)} 0 var(--c-DCCBB2,#DCCBB2)`, transform: down ? `translateY(${u(2)})` : 'none', fontSize: u(fs), color: INK, WebkitTouchCallout: 'none' }}>
      {children ?? label}
      {/* 글자 키 — 누르는 동안 손가락 위로 글자 풍선(휴대폰 기본 키보드처럼) */}
      {pop && down && (
        <span aria-hidden className="pointer-events-none absolute left-1/2 z-[5] flex items-center justify-center font-hv"
          style={{ bottom: '100%', transform: 'translateX(-50%)', marginBottom: u(4), minWidth: u(40), height: u(48), padding: `0 ${u(6)}`, borderRadius: u(10), background: CARD, border: `${u(1.5)} solid var(--c-DCCBB2,#DCCBB2)`, boxShadow: `0 ${u(4)} ${u(8)} rgba(80,50,20,.18)`, fontSize: u(26), color: INK }}>
          {label}
        </span>
      )}
    </button>
  )
}

const IcBack = () => (
  <svg viewBox="0 0 28 20" aria-hidden style={{ width: u(24), height: u(17) }}>
    <path d="M9 2 H25 a2 2 0 0 1 2 2 V16 a2 2 0 0 1 -2 2 H9 L2 10 Z" fill="none" stroke="var(--c-8A5A3C,#8A5A3C)" strokeWidth="2.2" strokeLinejoin="round" />
    <path d="M13 7 L19 13 M19 7 L13 13" stroke="var(--c-8A5A3C,#8A5A3C)" strokeWidth="2.2" strokeLinecap="round" />
  </svg>
)
const IcShift = ({ on, lock }) => (
  <svg viewBox="0 0 24 24" aria-hidden style={{ width: u(20), height: u(20) }}>
    <path d="M12 3 L21 12 H16 V19 H8 V12 H3 Z" fill={on ? 'var(--c-8A5A3C,#8A5A3C)' : 'none'} stroke="var(--c-8A5A3C,#8A5A3C)" strokeWidth="2" strokeLinejoin="round" />
    {lock && <path d="M8 22 H16" stroke="var(--c-8A5A3C,#8A5A3C)" strokeWidth="2" strokeLinecap="round" />}
  </svg>
)

/** 영어 키보드 — 숫자 줄 + QWERTY + (Shift · 지우기) + (기호 전환 · 스페이스 · 마침표). 실제 키보드도 받는다. */
export function Keypad({ onType, onBack }) {
  const [shift, setShift] = useState(0) // 0 끔 · 1 한 글자 · 2 고정(두 번 누름)
  const [sym, setSym] = useState(false)
  const shiftAt = useRef(0)
  useEffect(() => {
    const h = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key.length === 1 && /[a-zA-Z0-9 \-'.,?!/:;()&@"#%*+=_~<>[\]]/.test(e.key)) { onType(e.key); e.preventDefault() }
      else if (e.key === 'Backspace') { onBack(); e.preventDefault() }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onType, onBack])
  const typeCh = (ch) => {
    const up = !sym && shift > 0 ? ch.toUpperCase() : ch
    onType(up)
    if (shift === 1) setShift(0)
  }
  const pressShift = () => {
    const now = Date.now()
    if (shift === 1 && now - shiftAt.current < 350) setShift(2)
    else setShift(shift ? 0 : 1)
    shiftAt.current = now
  }
  const rows = sym ? SYMS : ROWS
  return (
    <div className="w-full" style={{ background: 'var(--c-F4E9D8,#F4E9D8)', borderTop: `${u(1.5)} solid ${LINE}`, padding: `${u(8)} ${u(5)} calc(env(safe-area-inset-bottom) + ${u(PAD_BOTTOM)})` }}>
      <div className="mx-auto flex flex-col" style={{ maxWidth: u(430), gap: u(8) }}>
        <div className="flex" style={{ gap: u(4) }}>
          {NUMS.split('').map((ch) => <Key key={ch} label={ch} h={36} fs={17} tone="dark" pop onPress={() => onType(ch)} />)}
        </div>
        {rows.map((row, r) => (
          <div key={row} className="flex" style={{ gap: u(4), padding: r === 1 && !sym ? `0 ${u(15)}` : 0 }}>
            {r === 2 && (sym
              ? <Key label="영문" wide tone="dark" fs={15} fn onPress={() => setSym(false)}>ABC</Key>
              : <Key label="대문자" wide tone={shift ? 'on' : 'dark'} fn onPress={pressShift}><IcShift on={shift > 0} lock={shift === 2} /></Key>)}
            {row.split('').map((ch) => {
              const shown = !sym && shift > 0 ? ch.toUpperCase() : ch
              return <Key key={ch} label={shown} pop onPress={() => typeCh(ch)} />
            })}
            {r === 2 && <Key label="지우기" wide tone="dark" repeat onPress={onBack}><IcBack /></Key>}
          </div>
        ))}
        <div className="flex" style={{ gap: u(4) }}>
          <Key label={sym ? '영문' : '기호'} grow={1.6} tone="dark" fs={15} fn onPress={() => setSym((v) => !v)}>{sym ? 'ABC' : '#+='}</Key>
          <Key label="하이픈" tone="dark" onPress={() => onType('-')}>-</Key>
          <Key label="띄어쓰기" grow={4.6} onPress={() => onType(' ')}><span className="hv-body" style={{ fontSize: u(13), color: 'var(--c-A08672,#A08672)' }}>space</span></Key>
          <Key label="아포스트로피" tone="dark" onPress={() => onType("'")}>{"'"}</Key>
          <Key label="마침표" tone="dark" onPress={() => onType('.')}>.</Key>
        </div>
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
  ['、。？！', 'わをんー', '「」・…'],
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
      onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture?.(e.pointerId); vibe.key(); setDown({ x: e.clientX, y: e.clientY }); setDir(0) }}
      onPointerMove={(e) => setDir(dirOf(e))}
      onPointerUp={(e) => { const d = dirOf(e); setDown(null); setDir(0); if (d && chs[d]) onFlick(chs[d]); else onTap() }}
      onPointerCancel={() => { setDown(null); setDir(0) }}
      className="relative flex flex-1 select-none touch-manipulation items-center justify-center font-hv"
      style={{ height: u(48), borderRadius: u(10), background: down ? 'var(--c-F3E6D2,#F3E6D2)' : CARD, border: `${u(1.5)} solid var(--c-DCCBB2,#DCCBB2)`, boxShadow: down ? 'none' : `0 ${u(3)} 0 var(--c-DCCBB2,#DCCBB2)`, transform: down ? `translateY(${u(2)})` : 'none', fontSize: u(21), color: INK }}>
      {down && dir && chs[dir] ? <span style={{ color: 'var(--c-E07A3A,#E07A3A)' }}>{chs[dir]}</span> : chs[0]}
      {/* 밀어 쓰기 안내 — 누르고 있는 동안 둘레에 */}
      {down && !dir && (
        <span aria-hidden className="pointer-events-none absolute inset-0 hv-body" style={{ fontSize: u(10.5), color: 'var(--c-B3A497,#B3A497)' }}>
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
    sfx.tap()
    if (m) onReplace(m)
  }
  const back = () => { tap.current = { row: null, at: 0, i: 0 }; onBack() }

  // 실제 키보드(데스크톱 일본어 입력)도 받는다
  useEffect(() => {
    const h = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return
      if (/^[ぁ-ゖァ-ヶー0-9、。？！「」・… ]$/.test(e.key)) { onType(e.key); e.preventDefault() }
      else if (e.key === 'Backspace') { onBack(); e.preventDefault() }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onType, onBack])

  const side = (label, onPress, children, repeat) => <Key label={label} onPress={onPress} h={46} tone="dark" repeat={repeat}>{children}</Key>
  return (
    <div className="w-full" style={{ background: 'var(--c-F4E9D8,#F4E9D8)', borderTop: `${u(1.5)} solid ${LINE}`, padding: `${u(8)} ${u(8)} calc(env(safe-area-inset-bottom) + ${u(PAD_BOTTOM)})` }}>
      <div className="mx-auto flex flex-col" style={{ maxWidth: u(380), gap: u(7) }}>
        <div className="flex" style={{ gap: u(4) }}>
          {NUMS.split('').map((ch) => <Key key={ch} label={ch} h={34} fs={16} tone="dark" onPress={() => flick(ch)} />)}
        </div>
        {KANA.map((row, r) => (
          <div key={r} className="flex" style={{ gap: u(7) }}>
            {row.map((k, c) => (k
              ? <KanaKey key={k} row={k} onTap={() => press(k)} onFlick={flick} />
              : <span key={`e${c}`} className="flex-1" />))}
            <div className="flex" style={{ flex: 1 }}>
              {r === 0 && side('지우기', back, <IcBack />, true)}
              {r === 1 && side('탁점·반탁점·작은 글자', mark, <span style={{ fontSize: u(15) }}>゛゜小</span>)}
              {r === 2 && side('장음', () => flick('ー'), 'ー')}
              {r === 3 && side('띄어쓰기', () => flick(' '), <span className="hv-body" style={{ fontSize: u(12), color: 'var(--c-A08672,#A08672)' }}>空白</span>)}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
