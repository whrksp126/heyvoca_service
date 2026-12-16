import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { useOverlay } from '../../overlay'
import { MOCK_ON } from '../../api/mock'
import { speakWord, speakText, wordSay, meaningSay, prefetchSay } from '../../lib/tts'
import { feel } from '../../lib/feel'
import Backdrop from '../home/Backdrop'
import { INK, Slab, outlined } from '../home/HomeParts'
import { u, UNIT_STYLE } from '../home/scale'
import { RoundBtn, BROWN } from '../common/TopBar'
import { SheetFrame } from '../common/Sheet'
import { newDirector, reviewDirector } from './session'
import { GuideSlide, InfoSlide, guideCta } from './Slides'
import { McQuestion, MatchQuestion, SpellQuestion, SentenceQuestion, Keypad, KanaKeypad } from './Questions'
import { DUMMY_NEW, DUMMY_REVIEW } from './dummy'
import { completeStudy, getNewCandidates, recordAnswer, startStudy } from '../../api/study'
import { getSettings } from '../../api/settings'
import { useMe } from '../../api/me'
import { ComboWord, comboOf } from './fx'
import Result from './Result'

const SUB = '#8C7466'
import heyCheer from '../../assets/hv/learn/hey_cheer@2x.webp'
import heyComfort from '../../assets/hv/learn/hey_comfort@2x.webp'
import icUnknown from '../../assets/hv/learn/ic_unknown@2x.webp'
import icHint from '../../assets/hv/learn/ic_hint@2x.webp'

const Img = ({ src, w, style, className = '' }) => (
  <img src={src} alt="" draggable={false} className={`pointer-events-none select-none object-contain ${className}`} style={{ width: u(w), ...style }} />
)

const IcClose = () => (
  <svg viewBox="0 0 24 24" aria-hidden style={{ width: u(14), height: u(14) }}><path d="M6 6 L18 18 M18 6 L6 18" stroke={BROWN} strokeWidth="3.2" strokeLinecap="round" /></svg>
)
const IcMore = () => (
  <svg viewBox="0 0 24 24" aria-hidden style={{ width: u(18), height: u(18) }}>{[5, 12, 19].map((x) => <circle key={x} cx={x} cy="12" r="2.3" fill={BROWN} />)}</svg>
)

/** 발음 — 단어 객체({word, reading, language}) 또는 (문장, 언어). 더미 모드는 브라우저 음성 */
const speak = (x, lang = 'en') => {
  const t = typeof x === 'object' ? x : { word: x, language: lang }
  if (MOCK_ON && window.speechSynthesis) {
    window.speechSynthesis.cancel()
    const s = new SpeechSynthesisUtterance(t.word); s.lang = { ko: 'ko-KR', ja: 'ja-JP' }[t.language] || 'en-US'; window.speechSynthesis.speak(s)
  } else if (typeof x === 'object') speakWord(t)
  else speakText(x, lang)
}

/** 슬라이드가 나타날 때 읽을 것 — 보고 맞혀야 하는 쪽(단어 / 뜻 / 문장). 듣기 문제는 설정과 상관없이 읽는다 */
const showSay = (it, autoSpeak) => {
  if (!it || it.kind !== 'q') return null
  const qq = it.q
  if (qq.type === 'mc') return qq.dir === 'listen' || (autoSpeak && qq.dir !== 'm2w') ? wordSay(qq.word) : autoSpeak ? meaningSay(qq.word.meaning) : null
  if (qq.type === 'spell') return autoSpeak ? meaningSay(qq.word.meaning) : null
  if (qq.type === 'sentence') return autoSpeak ? (qq.blank === 'ko' ? [qq.en, qq.key.language || 'en'] : [qq.ko, 'ko']) : null
  return null
}
/** 미리 받아 둘 음성 — 보여 줄 때 읽을 것 + 누르면 읽는 단어(카드 맞추기·정보 슬라이드) */
const prefetchItem = (it, autoSpeak) => {
  if (!it || MOCK_ON) return
  prefetchSay(showSay(it, autoSpeak))
  if (it.kind === 'info') prefetchSay(wordSay(it.w))
  if (it.kind === 'q') {
    const ws = it.q.type === 'match' ? it.q.pairs : it.q.word ? [it.q.word] : []
    ws.forEach((w) => prefetchSay(wordSay(w)))
  }
}

/** 서버 기록용 문제 유형 */
const typeOf = (q) => (q.type === 'sentence' ? `sentence_${q.blank}` : q.type)

/** 채점 결과 → 토끼 표정 + 말풍선 */
function feedback(q, r) {
  if (!r) return null
  if (q.pretest) {
    return r.kind === 'correct'
      ? { good: true, text: ['이미 알고 있네요!', '이 단어는 건너뛰고 다음으로 갈게요.'] }
      : { good: false, text: ['괜찮아요, 지금 배워 봐요!', `${q.word.word}의 뜻과 쓰임을 알려 줄게요.`] }
  }
  const w = q.type === 'match' ? null : q.type === 'sentence' ? q.key : q.word
  const short = w ? w.meaning.split(', ').slice(0, 2).join(', ') : ''
  switch (r.kind) {
    case 'correct':
      return { good: true, text: q.type === 'match' ? ['완벽해요!', '모든 짝을 한 번에 맞혔어요!'] : q.type === 'sentence' ? ['문장 완성!', '어순까지 정확해요!'] : q.type === 'spell' ? ['철자까지 완벽해요!', `${w.word}, 잘 기억하고 있네요!`] : ['우와, 정답이에요!', '단어와 뜻을 잘 알고 있네요!'] }
    case 'matchMiss':
      return { good: false, text: ['끝까지 잘 해냈어요!', `틀린 ${r.mistakes}개는 다시 만나게 될 거예요.`] }
    case 'wrong':
      return { good: false, text: ['아쉽지만 괜찮아요!', `${w.word}는 '${short}' 뜻이에요!`] }
    case 'wrongSentence':
      return { good: false, text: ['순서가 조금 달라요!', '정답 문장을 한 번 소리 내어 읽어 볼까요?'] }
    case 'wrongSpell':
      return { good: false, text: ['아깝다! 철자가 조금 달라요.', `정답은 ${w.word}예요. 다음엔 맞힐 수 있어요!`] }
    default:
      return { good: false, text: q.type === 'match' ? ['괜찮아요, 지금 알면 돼요!', '공개된 짝을 한 번 더 살펴보세요.'] : ['괜찮아요, 지금 알면 돼요!', `${w.word}는 '${short}' 뜻이에요.`] }
  }
}

const ok = (fb) => (fb.good ? ['#B9DAAE', '#D6EBCF', '#3F7F35'] : ['#EBCF8F', '#F3E3BE', '#A0631C'])

/** 채점 피드백 자리 — 문제와 버튼 사이에 늘 같은 높이로 비워 두고, 채점 뒤 말풍선만 뜬다 */
function FeedbackZone({ fb }) {
  return (
    <div className="relative mx-auto shrink-0" style={{ width: u(343), height: u(104) }}>
      <AnimatePresence>
        {fb && (
          <motion.div key={fb.good ? 'g' : 'b'} className="absolute" style={{ left: u(112), right: 0, bottom: u(8), transformOrigin: '0% 100%' }}
            initial={{ opacity: 0, scale: 0.7, y: 10 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.1 } }}
            transition={{ delay: 0.16, type: 'spring', damping: 15, stiffness: 330 }}>
            <div className="relative hv-body" style={{ padding: `${u(10)} ${u(14)}`, borderRadius: u(16), background: '#FFFDF8', border: `${u(1.8)} solid ${ok(fb)[0]}`, boxShadow: `0 ${u(3)} 0 ${ok(fb)[1]}`, fontSize: u(13.5), lineHeight: 1.45, color: INK }}>
              {/* 꼬리 — 왼쪽 아래 토끼 쪽으로 */}
              <span aria-hidden className="absolute" style={{ left: u(-7), bottom: u(14), width: u(12), height: u(12), background: '#FFFDF8', borderLeft: `${u(1.8)} solid ${ok(fb)[0]}`, borderBottom: `${u(1.8)} solid ${ok(fb)[0]}`, transform: 'rotate(45deg)' }} />
              <p className="font-hv" style={{ fontSize: u(15), color: ok(fb)[2] }}>{fb.text[0]}</p>
              <p className="break-keep" style={{ marginTop: u(2) }}>{fb.text[1]}</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/**
 * 아래 왼쪽 자리 — 채점 전: 모르겠어요·힌트 / 채점 뒤: 버튼이 내려가고 토끼가 아래에서 올라온다.
 * 토끼는 버튼 줄 아래쪽을 기준으로 잘려서(overflow-hidden) 땅에서 솟는 것처럼 보인다.
 */
function LeftSlot({ fb, onUnknown, onHint, buttons = true, noHint = false }) {
  return (
    <div className="relative shrink-0" style={{ width: u(118), height: u(54) }}>
      <AnimatePresence initial={false}>
        {!fb && buttons && (
          <motion.div key="btns" className="absolute inset-0 flex" style={{ gap: u(10) }}
            initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 30, transition: { duration: 0.14 } }}>
            <SquareBtn label="모르겠어요" icon={icUnknown} onPress={onUnknown} />
            {!noHint && <SquareBtn label="힌트" icon={icHint} onPress={onHint} />}
          </motion.div>
        )}
      </AnimatePresence>
      <div className="pointer-events-none absolute overflow-hidden" style={{ left: u(-8), right: u(-4), bottom: u(-2), height: u(170) }}>
        <AnimatePresence>
          {fb && (
            <motion.div key={fb.good ? 'g' : 'b'} className="absolute flex justify-center" style={{ left: 0, right: 0, bottom: 0 }}
              initial={{ y: '105%' }} animate={{ y: 0 }} exit={{ y: '105%', transition: { duration: 0.15 } }}
              transition={{ delay: 0.06, type: 'spring', damping: 14, stiffness: 260 }}>
              <Img src={fb.good ? heyCheer : heyComfort} w={fb.good ? 116 : 104} />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}

/** 아래 왼쪽 작은 버튼(모르겠어요·힌트) */
function SquareBtn({ label, icon, onPress }) {
  return (
    <Slab label={label} face="#FFFDF8" edge="#D6C2A4" base="#E6D5BA" depth={4} radius={16} onPress={onPress} style={{ width: u(54), height: u(54) }}>
      <span className="flex h-full items-center justify-center"><Img src={icon} w={30} /></span>
    </Slab>
  )
}

/** 채점 / 다음 버튼 */
function MainBtn({ label, on, onPress, arrow }) {
  const T = on
    ? { face: '#FD9F76', edge: '#D17552', base: '#E98660', stroke: '#C9663F' }
    : { face: '#EAE1D5', edge: '#D3C5B3', base: '#DDD0BF', stroke: null }
  return (
    <Slab label={label} face={T.face} edge={T.edge} base={T.base} depth={on ? 5 : 3} radius={18} onPress={on ? onPress : undefined}
      className="flex-1" style={{ height: u(54), cursor: on ? 'pointer' : 'default' }}>
      <span className="flex h-full items-center justify-center" style={{ gap: u(4) }}>
        <span style={{ fontSize: u(21), lineHeight: 1, ...(on ? outlined(T.stroke, 4.5) : { color: '#B3A497' }) }}>{label}</span>
        {arrow && on && (
          <svg viewBox="0 0 12 18" aria-hidden style={{ width: u(10), height: u(15) }}>
            <path d="M3 3 L9 9 L3 15" stroke={T.stroke} strokeWidth="5.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M3 3 L9 9 L3 15" stroke="#fff" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </span>
    </Slab>
  )
}

function ConfirmLeave({ close, onLeave }) {
  return (
    <SheetFrame title="학습을 그만할까요?" close={close}
      footer={(
        <div className="flex justify-center" style={{ gap: u(10) }}>
          <Slab label="그만하기" face="#FFFDF8" edge="#D6C2A4" base="#E6D5BA" depth={5} radius={16} onPress={onLeave} style={{ width: u(130), height: u(52) }}>
            <span className="flex h-full items-center justify-center" style={{ fontSize: u(18), color: '#7A6253' }}>그만하기</span>
          </Slab>
          <Slab label="계속하기" face="#FD9F76" edge="#D17552" base="#E98660" depth={5} radius={16} onPress={close} style={{ width: u(180), height: u(52) }}>
            <span className="flex h-full items-center justify-center" style={{ fontSize: u(20), ...outlined('#C9663F', 4) }}>계속하기</span>
          </Slab>
        </div>
      )}>
      <div className="flex flex-col items-center text-center" style={{ padding: `${u(4)} 0 ${u(6)}` }}>
        <Img src={heyComfort} w={92} />
        <p className="hv-body break-keep" style={{ marginTop: u(10), fontSize: u(14.5), lineHeight: 1.5, color: SUB }}>지금까지 푼 문제는 기록돼요.<br />남은 문제는 이어서 풀 수 없어요.</p>
      </div>
    </SheetFrame>
  )
}

function MoreRow({ label, sub, onPress, danger }) {
  return (
    <button type="button" onClick={onPress} className="flex w-full items-center text-left"
      style={{ minHeight: u(56), padding: `0 ${u(4)}`, borderBottom: `${u(1.2)} solid #EFE5D6` }}>
      <span className="flex-1">
        <span className="block" style={{ fontSize: u(16), color: danger ? '#C4503F' : INK }}>{label}</span>
        {sub && <span className="hv-body block" style={{ fontSize: u(12.5), color: SUB }}>{sub}</span>}
      </span>
    </button>
  )
}

function MoreSheet({ close, onReport, onLeave }) {
  return (
    <SheetFrame title="더보기" close={close}>
      <MoreRow label="이 문제 신고하기" sub="뜻이나 보기가 이상하면 알려 주세요" onPress={() => { close(); onReport() }} />
      <MoreRow label="학습 그만하기" danger onPress={() => { close(); onLeave() }} />
    </SheetFrame>
  )
}

/** 학습 준비 중 · 풀 단어 없음 · 오류 */
function Waiting({ phase, mode, reason, onHome, onRetry, onMore }) {
  const isNew = mode === 'new'
  const T = {
    loading: { title: isNew ? '새 단어를 고르는 중' : '오늘 볼 단어를 고르는 중', sub: '잠깐만 기다려 주세요', art: heyCheer },
    empty: reason === 'daily_limit_or_no_words'
      ? { title: '오늘 새 단어는 다 배웠어요', sub: '내일 또 새 단어를 준비해 둘게요.\n단어장에 단어를 더 담아도 좋아요.', art: heyCheer }
      : isNew
        ? { title: '배울 새 단어가 없어요', sub: '상점에서 단어장을 고르거나\n사전에서 단어를 담아 보세요.', art: heyComfort }
        : { title: '지금 복습할 단어가 없어요', sub: '신규 단어 학습으로\n새 단어부터 배워 볼까요?', art: heyComfort },
    error: { title: '학습을 불러오지 못했어요', sub: reason || '잠시 뒤 다시 시도해 주세요.', art: heyComfort },
  }[phase]
  return (
    <div className="relative flex h-[100dvh] w-full flex-col items-center justify-center overflow-hidden font-hv" style={{ ...UNIT_STYLE, background: '#FDF8EF', color: INK }}>
      <Backdrop />
      <motion.div className="relative flex flex-col items-center text-center" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
        <motion.div animate={phase === 'loading' ? { y: [0, -8, 0] } : {}} transition={{ repeat: Infinity, duration: 0.9 }}>
          <Img src={T.art} w={132} />
        </motion.div>
        <p style={{ marginTop: u(14), fontSize: u(22) }}>{T.title}</p>
        <p className="hv-body whitespace-pre-line" style={{ marginTop: u(8), fontSize: u(14.5), lineHeight: 1.5, color: SUB }}>{T.sub}</p>
      </motion.div>
      {phase !== 'loading' && (
        <div className="relative flex" style={{ marginTop: u(28), gap: u(10) }}>
          <Slab label="홈으로" face="#FFFDF8" edge="#D6C2A4" base="#E6D5BA" depth={5} radius={16} onPress={onHome} style={{ width: u(130), height: u(52) }}>
            <span className="flex h-full items-center justify-center" style={{ fontSize: u(18), color: '#7A6253' }}>홈으로</span>
          </Slab>
          {phase === 'empty' && reason === 'daily_limit_or_no_words' && (
            <Slab label="더 배울래요" face="#7FD3C2" edge="#4FA896" base="#63BBA9" depth={5} radius={16} onPress={onMore} style={{ width: u(150), height: u(52) }}>
              <span className="flex h-full items-center justify-center" style={{ fontSize: u(19), ...outlined('#3E9483', 4) }}>더 배울래요</span>
            </Slab>
          )}
          {phase === 'error' && (
            <Slab label="다시 시도" face="#FD9F76" edge="#D17552" base="#E98660" depth={5} radius={16} onPress={onRetry} style={{ width: u(150), height: u(52) }}>
              <span className="flex h-full items-center justify-center" style={{ fontSize: u(19), ...outlined('#C9663F', 4) }}>다시 시도</span>
            </Slab>
          )}
        </div>
      )}
    </div>
  )
}

const PICK_MAX = 10

/** 신규 단어 직접 고르기(설정 '매번 직접 고르기') — 아직 안 심은 단어 목록에서 배울 단어를 고른다 */
function PickWords({ data, onStart, onClose }) {
  const [sel, setSel] = useState([])
  const toggle = (id) => {
    feel.pick()
    setSel((x) => (x.includes(id) ? x.filter((y) => y !== id) : x.length >= PICK_MAX ? x : [...x, id]))
  }
  const words = data?.words || []
  return (
    <div className="relative flex h-[100dvh] w-full flex-col overflow-hidden font-hv" style={{ ...UNIT_STYLE, background: '#FDF8EF', color: INK }}>
      <Backdrop />
      <div className="relative mx-auto w-full shrink-0" style={{ maxWidth: u(560), padding: `calc(env(safe-area-inset-top) + ${u(52)}) ${u(23)} 0` }}>
        <div className="relative flex items-center justify-center">
          <span className="absolute left-0"><RoundBtn label="닫기" size={36} onPress={onClose}><IcClose /></RoundBtn></span>
          <h1 style={{ fontSize: u(22) }}>배울 단어 고르기</h1>
        </div>
        <p className="hv-body text-center" style={{ marginTop: u(8), fontSize: u(13.5), color: SUB }}>
          아직 배우지 않은 단어 {data?.total ?? words.length}개 · 최대 {PICK_MAX}개까지 골라요
        </p>
      </div>
      <div className="relative min-h-0 flex-1 overflow-y-auto" style={{ scrollbarWidth: 'none' }}>
        <div className="mx-auto flex flex-col" style={{ width: u(343), gap: u(8), padding: `${u(14)} 0 ${u(16)}` }}>
          {words.map((w) => {
            const on = sel.includes(w.id)
            return (
              <button key={w.id} type="button" onClick={() => toggle(w.id)} className="flex w-full items-center text-left"
                style={{ minHeight: u(58), padding: `${u(8)} ${u(14)}`, gap: u(12), borderRadius: u(14), background: on ? '#FFF4E2' : '#FFFDF8', border: `${u(2)} solid ${on ? '#F29A4A' : '#E6D8C2'}` }}>
                <span className="flex shrink-0 items-center justify-center" style={{ width: u(24), height: u(24), borderRadius: u(8), background: on ? '#F29A4A' : '#fff', border: `${u(2)} solid ${on ? '#F29A4A' : '#D9C7AE'}` }}>
                  {on && <svg viewBox="0 0 12 10" style={{ width: u(12), height: u(10) }}><path d="M1.5 5.2 L4.6 8 L10.5 1.6" stroke="#fff" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>}
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="break-words" style={{ fontSize: u(18), lineHeight: 1.2 }}>{w.word}</span>
                  <span className="hv-body truncate" style={{ marginTop: u(2), fontSize: u(13), color: SUB }}>{w.meaning}</span>
                </span>
                {w.level && <span className="hv-body shrink-0" style={{ padding: `${u(2)} ${u(8)}`, borderRadius: u(8), background: '#F3E6D2', fontSize: u(12), color: '#7A6253', fontWeight: 700 }}>{w.level}</span>}
              </button>
            )
          })}
        </div>
      </div>
      <div className="relative mx-auto flex shrink-0" style={{ width: u(343), padding: `${u(8)} 0 calc(env(safe-area-inset-bottom) + ${u(22)})` }}>
        <MainBtn label={sel.length ? `${sel.length}개 배우기` : '단어를 골라 주세요'} on={sel.length > 0} arrow onPress={() => onStart(sel)} />
      </div>
    </div>
  )
}

/** 진행 표시 — 단어 학습: 문제 번호 / 신규: 단어 번호 / 복습 중: '복습' */
function progressOf(queue, pos, mode) {
  const item = queue[pos]
  if (item?.role === 'retry' || item?.g === 'retry') return { tag: '복습' }
  if (mode === 'new') {
    let n = 1
    for (let i = pos; i >= 0; i--) if (queue[i]?.g === 'know') { n = queue[i].data.n; break }
    return { tag: '단어', cur: n, total: queue.find((x) => x.g === 'know')?.data.total || 5 }
  }
  const qs = queue.filter((x) => x.kind === 'q' && x.role !== 'retry')
  const done = queue.slice(0, pos + 1).filter((x) => x.kind === 'q' && x.role !== 'retry').length
  // 실전 예문 2문제는 나중에 끼워지지만 처음부터 전체 수에 넣어 둔다(숫자가 갑자기 늘지 않게)
  const total = qs.length + (queue.some((x) => x.role === 'sentence') ? 0 : 2)
  return { cur: Math.max(1, done), total }
}

/**
 * /v2/study?mode=review|plant — 학습 화면(더미).
 * 슬라이드 줄(session.js)을 한 장씩 보여 준다: 문제 · 안내 · 새 단어 정보.
 * 위: 닫기 · 진행 · 더보기 / 가운데: 슬라이드 / 그 아래: 피드백 자리(항상 같은 높이) / 아래: 모르겠어요 · 힌트 · 채점→다음
 * 확인용: ?q=match|spell|sentence (단어 학습에서 그 유형부터 — sentence 는 실전 예문 단계부터)
 */
export default function LearnScreen() {
  const navigate = useNavigate()
  const location = useLocation()
  const [params] = useSearchParams()
  const ov = useOverlay()
  const mode = params.get('mode') === 'plant' ? 'new' : 'review'
  const me = useMe()
  const recall = !!me.data?.lab?.recall_first

  const dirRef = useRef(null)
  const sidRef = useRef(null)
  const optsRef = useRef({}) // 학습 설정 — 문제 방향·듣기 문제·자동 읽기
  const build = (words) => {
    const dir = mode === 'new' ? newDirector(words, optsRef.current) : reviewDirector(words, optsRef.current)
    dirRef.current = dir
    const want = params.get('q')
    let items = dir.initial()
    let at = 0
    if (mode === 'review' && want === 'sentence') items = dir.end()
    else if (want) at = Math.max(0, items.findIndex((x) => x.q?.type === want))
    return { queue: items, pos: at }
  }
  const [{ queue, pos }, setSlides] = useState({ queue: [], pos: 0 })
  const [ready, setReady] = useState(false)
  const [result, setResult] = useState(null)
  const [answers, setAnswers] = useState([]) // 문제별 채점 결과(결과 화면용)
  const hintUsed = useRef(false) // 이 문제에서 힌트를 썼는지(결과 화면 '힌트 도움' 표시용)
  const [streak, setStreak] = useState(0) // 연속 정답 — 3부터 콤보 단어, 5·10·15 는 안내 슬라이드
  const [phase, setPhase] = useState('loading') // loading | empty | error | play | done
  const [empty, setEmpty] = useState(null)
  const [reward, setReward] = useState(null) // 완료 응답(보석·업적)
  const startAt0 = useRef(Date.now())
  const qAt = useRef(Date.now()) // 이 문제를 연 시각(풀이 시간 기록)
  const chainOk = useRef({}) // 신규 단어 익히기 줄 — 단어별로 모두 맞혔는지
  const [seconds, setSeconds] = useState(0)
  const qref = useRef(null)

  // 세션 시작 — 서버가 단어 묶음을 주고, 문제는 여기서 만든다. 더미 모드는 더미 단어.
  const [cands, setCands] = useState(null)
  const start = useCallback(async (force = false, ids = null) => {
    setPhase('loading'); setReward(null); setAnswers([]); setStreak(0); setResult(null); setReady(false)
    hintUsed.current = false; chainOk.current = {}
    try {
      try { optsRef.current = (await getSettings())?.study || {} } catch { optsRef.current = {} }
      // 설정 '매번 직접 고르기' — 먼저 고르는 화면
      if (mode === 'new' && !ids && optsRef.current.new_order === 'pick') {
        const c = await getNewCandidates()
        if (!c?.words?.length) { setEmpty('no_words'); setPhase('empty'); return }
        setCands(c); setPhase('pick'); return
      }
      let words
      if (MOCK_ON) { words = mode === 'new' ? DUMMY_NEW : DUMMY_REVIEW; sidRef.current = null }
      else {
        const res = await startStudy(mode === 'new' ? 'plant' : 'review', { force: force === true, ids })
        sidRef.current = res?.session_id || null
        words = res?.words || []
        if (!words.length) { setEmpty(res?.empty_reason || 'no_words'); setPhase('empty'); return }
      }
      setSlides(build(words))
      startAt0.current = Date.now(); qAt.current = Date.now()
      setPhase('play')
    } catch (e) {
      setEmpty(e?.message || '')
      setPhase('error')
    }
  }, [mode]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { start(false) }, [start])

  const item = queue[pos] || { kind: 'none', id: 'none' }
  const q = item.kind === 'q' ? item.q : null
  const graded = !!result

  // 채점 결과를 서버에 남긴다(실패해도 학습은 계속). 단어당 FSRS 기록은 한 번 — 서버가 중복을 막는다.
  const report = (r) => {
    const sid = sidRef.current
    if (!sid || !r?.items) return
    const time = Date.now() - qAt.current
    const type = typeOf(q)
    r.items.forEach((x) => {
      const body = { user_voca_id: x.w.id, type, correct: !!x.ok, time_taken_ms: time, hint_used: hintUsed.current ? 1 : 0 }
      if (x.picked && !x.ok) body.picked_id = x.picked
      if (item.role === 'pretest') {
        // 알면 바로 기록(이미 아는 단어) / 모르면 흐름만 — 익히기를 마친 뒤 기록한다
        if (x.ok) { body.record = true; body.type = 'spell' } else body.graded = false
      } else if (item.role === 'main') body.record = true
      else if (item.role === 'learn') {
        if (!x.ok) chainOk.current[x.w.id] = false
        if (item.last) { body.record = true; body.correct = chainOk.current[x.w.id] !== false && !!x.ok }
      } else if (item.role === 'retry') body.retry = true
      recordAnswer(sid, body)
    })
  }

  const finish = async () => {
    setSeconds(Math.round((Date.now() - startAt0.current) / 1000))
    setPhase('done')
    if (sidRef.current) {
      try { setReward(await completeStudy(sidRef.current)) } catch { /* 결과 화면은 그대로 보여 준다 */ }
    }
  }

  const leave = useCallback(() => {
    if (location.state?.fromHome) navigate(-1)
    else navigate('/v2', { replace: true })
  }, [location.state, navigate])

  const askLeave = () => ov.openSheet(({ close }) => <ConfirmLeave close={close} onLeave={() => { close(); setTimeout(leave, 0) }} />, { title: '학습 그만하기', bare: true })
  const openMore = () => ov.openSheet(({ close }) => <MoreSheet close={close} onReport={() => ov.toast('신고를 보냈어요. 고마워요!')} onLeave={askLeave} />, { title: '더보기', bare: true })

  // 채점 확정 — 소리·진동·콤보·기록을 한곳에서. '아는지 확인'은 기록·콤보에 넣지 않는다.
  const settle = (r) => {
    if (!r) return
    const ok = r.kind === 'correct'
    if (q.type !== 'match') { if (ok) feel.correct(); else feel.wrong() }
    if (!q.pretest) {
      const nextStreak = ok ? streak + 1 : 0
      setStreak(nextStreak)
      if (ok && comboOf(nextStreak)) setTimeout(() => feel.combo(nextStreak), 120)
      setAnswers((a) => [...a, { ...r, hint: hintUsed.current, role: item.role }])
    }
    report(r)
    setResult(r)
  }
  const grade = () => settle(qref.current?.grade())
  const unknown = () => { if (!graded) settle(qref.current?.unknown() || { kind: 'unknown' }) }
  const hint = () => {
    if (graded) return
    const msg = qref.current?.hint()
    if (msg) hintUsed.current = true
    ov.toast(msg || '이 문제에서는 힌트를 더 쓸 수 없어요')
  }
  // 다음 — 연출가가 끼워 넣을 슬라이드(안내·정보·복습)를 받아 줄을 늘린 뒤 한 장 넘긴다
  const next = () => {
    const dir = dirRef.current
    let list = queue
    const ins = item.kind === 'q' && result ? dir.after(item, result, streak) : []
    if (ins.length) list = [...list.slice(0, pos + 1), ...ins, ...list.slice(pos + 1)]
    if (pos + 1 >= list.length) {
      const tail = dir.end()
      if (!tail.length) { finish(); return }
      list = [...list, ...tail]
    }
    setSlides({ queue: list, pos: pos + 1 })
    setReady(false); setResult(null); hintUsed.current = false; qAt.current = Date.now()
  }

  const onType = useCallback((ch) => qref.current?.type?.(ch), [])
  const onBack = useCallback(() => qref.current?.back?.(), [])
  const onReplace = useCallback((ch) => qref.current?.replace?.(ch), [])
  const getLast = useCallback(() => qref.current?.last?.() || '', [])

  const isQ = item.kind === 'q'
  const fb = isQ ? feedback(q, result) : null
  const autoSpeak = optsRef.current.auto_speak !== false

  // 슬라이드가 나타나면 문제를 읽어 주고, 다음 2장의 음성을 미리 받아 둔다(기존 앱과 같은 방식)
  useEffect(() => {
    if (phase !== 'play') return undefined
    for (let d = 1; d <= 2; d++) prefetchItem(queue[pos + d], autoSpeak)
    const say = showSay(item, autoSpeak)
    if (!say) return undefined
    const t = setTimeout(() => speak(say[0], say[1]), 300)
    return () => clearTimeout(t)
  }, [item.id, phase]) // eslint-disable-line react-hooks/exhaustive-deps

  const showKeys = isQ && q.type === 'spell' && !graded
  const kana = showKeys && q.word.language === 'ja'
  // 카드 맞추기는 채점 버튼이 없다 — 모든 단어가 채점될 때까지 꺼진 '다음', 끝나면 켜진 '다음'
  const mainLabel = item.kind === 'guide' ? guideCta(item.g) : item.kind === 'info' ? '외웠어요' : graded || q?.type === 'match' ? '다음' : '채점'
  const mainOn = !isQ || graded || ready
  const mainPress = !isQ || graded ? next : grade

  const common = { ref: qref, q, graded, result, onReady: setReady, onSpeak: speak, autoSpeak }
  // 개발 확인용 — 자동 풀이 스크립트가 지금 문제를 읽는다(빌드에는 들어가지 않음)
  if (import.meta.env.DEV && typeof window !== 'undefined') window.__hvLearn = { item, q, graded, phase }
  const prog = progressOf(queue, pos, mode)

  useEffect(() => { window.scrollTo(0, 0) }, [phase])

  if (phase === 'pick') return <PickWords data={cands} onStart={(ids) => start(false, ids)} onClose={leave} />
  if (phase === 'loading' || phase === 'empty' || phase === 'error') {
    return <Waiting phase={phase} mode={mode} reason={empty} onHome={leave} onRetry={() => start(false)} onMore={() => start(true)} />
  }

  return (
    <div className="relative flex h-[100dvh] w-full flex-col overflow-hidden font-hv" style={{ ...UNIT_STYLE, background: '#FDF8EF', color: INK }}>
      <Backdrop />

      {/* 위 고정 — 닫기 · 진행 · 더보기 */}
      <div className="relative mx-auto w-full shrink-0" style={{ maxWidth: u(560), padding: `calc(env(safe-area-inset-top) + ${u(52)}) ${u(23)} 0` }}>
        <div className="relative flex items-center justify-between">
          <RoundBtn label="닫기" size={36} onPress={askLeave}><IcClose /></RoundBtn>
          <div className="flex items-center" style={{ height: u(32), padding: `0 ${u(14)}`, gap: u(4), borderRadius: u(16), background: prog.tag === '복습' ? '#DDF0F1' : '#F3E6D2', border: `${u(1.5)} solid ${prog.tag === '복습' ? '#A9D6D9' : '#E6D5BC'}` }}>
            {prog.tag && <span className="hv-body" style={{ fontSize: u(14), color: prog.tag === '복습' ? '#2F7F84' : SUB, fontWeight: 700 }}>{prog.tag}</span>}
            {prog.cur != null && (
              <>
                <span style={{ fontSize: u(16), color: INK }}>{prog.tag ? prog.cur : String(prog.cur).padStart(2, '0')}</span>
                <span className="hv-body" style={{ fontSize: u(14), color: SUB }}>/ {prog.total}</span>
              </>
            )}
          </div>
          <RoundBtn label="더보기" size={36} onPress={openMore}><IcMore /></RoundBtn>
        </div>
      </div>

      {/* 슬라이드 */}
      <div className="relative flex min-h-0 flex-1 flex-col overflow-y-auto" style={{ scrollbarWidth: 'none' }}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={item.id} className="mx-auto flex w-full flex-1 flex-col" style={{ width: u(343), padding: `${u(22)} 0 ${u(8)}` }}
            initial={{ opacity: 0, x: 28 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -28 }} transition={{ duration: 0.2 }}>
            {item.kind === 'guide' && <GuideSlide g={item.g} data={item.data} />}
            {item.kind === 'info' && <InfoSlide w={item.w} onSpeak={speak} />}
            {isQ && q.type === 'mc' && <McQuestion key={item.id} {...common} recall={recall && !q.pretest} />}
            {isQ && q.type === 'match' && <MatchQuestion {...common} onDone={settle} />}
            {isQ && q.type === 'spell' && <SpellQuestion {...common} />}
            {isQ && q.type === 'sentence' && <SentenceQuestion {...common} />}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* 콤보 단어 — 문제 아래 빈자리(피드백 자리 바로 위)에 */}
      <div className="relative mx-auto w-full shrink-0" style={{ height: 0 }}>
        {graded && result?.kind === 'correct' && !q?.pretest && <ComboWord n={streak} />}
      </div>

      {/* 피드백 자리 — 문제와 버튼 사이에 늘 같은 높이 */}
      <FeedbackZone fb={fb} />

      {/* 아래 고정 — (모르겠어요 · 힌트 | 토끼) · 채점/다음 */}
      <div className="relative z-[1] mx-auto flex shrink-0 items-end" style={{ width: u(343), gap: u(10), padding: `${u(6)} 0 ${showKeys ? u(12) : `calc(env(safe-area-inset-bottom) + ${u(22)})`}` }}>
        {isQ && <LeftSlot fb={fb} onUnknown={unknown} onHint={hint} buttons={isQ} noHint={!!q?.pretest} />}
        <MainBtn label={mainLabel} on={mainOn} arrow={graded || item.kind === 'guide'} onPress={mainPress} />
      </div>

      {/* 철자 쓰기 키패드 — 채점 전까지 */}
      <AnimatePresence initial={false}>
        {showKeys && (
          <motion.div key="keys" className="relative shrink-0" initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%', transition: { duration: 0.18 } }} transition={{ type: 'spring', damping: 30, stiffness: 380 }}>
            {kana ? <KanaKeypad onType={onType} onBack={onBack} onReplace={onReplace} getLast={getLast} /> : <Keypad onType={onType} onBack={onBack} />}
          </motion.div>
        )}
      </AnimatePresence>

      {/* 학습 종료 — 마지막 슬라이드 위에 축하 → 단어 목록 */}
      {phase === 'done' && (
        <Result mode={mode} answers={answers} seconds={seconds} onHome={leave} onNext={() => start(false)} reward={reward}
          known={mode === 'new' ? dirRef.current.known : null} learned={mode === 'new' ? dirRef.current.learned : null} />
      )}
    </div>
  )
}
