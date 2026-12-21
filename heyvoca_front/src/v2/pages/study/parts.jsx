// 학습 화면 조각들 — 뒤로 버튼·덩굴 진행바·지시문 띠·문제 카드·만나기 카드·보기 타일·결과 띠
import { motion } from 'framer-motion'
import { CaretLeft } from '@phosphor-icons/react'
import { Button, HvArt, HvEffect } from '../../components'
import usePress from '../../components/usePress'

export function BackButton({ onClick }) {
  const { pressed, handlers } = usePress(onClick)
  return (
    <button type="button" aria-label="뒤로" data-pressed={pressed} {...handlers}
      className="flex h-11 w-11 shrink-0 touch-manipulation select-none items-center justify-center rounded-2xl border-2 border-hv-line bg-white text-hv-icon shadow-[0_3px_0_#F0C9DD] transition-[transform,filter] duration-[80ms] data-[pressed=true]:scale-[0.88] data-[pressed=true]:brightness-[0.85]">
      <CaretLeft size={20} weight="bold" />
    </button>
  )
}

function Leaf({ className }) {
  return (
    <svg viewBox="0 0 16 12" className={`absolute h-3 w-4 ${className}`} aria-hidden>
      <path d="M1 11C2 3 8 0 15 1c0 7-6 11-14 10z" fill="var(--c-7CCB7E,#7CCB7E)" stroke="var(--c-3F8F55,#3F8F55)" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  )
}

/** 덩굴 진행바 — 채움 끝에서 헤이가 달리고 끝에는 해 */
export function VineBar({ done, total, label }) {
  const pct = total ? Math.min(done / total, 1) * 100 : 0
  return (
    <div className="relative min-w-0 flex-1 pt-6" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-label={label}>
      <div className="relative mr-4">
        <div className="relative h-5 overflow-hidden rounded-full border-2 border-[var(--c-A9D9AE,#A9D9AE)] bg-white">
          <motion.div className="h-full rounded-full bg-[var(--c-8FD694,#8FD694)] shadow-[inset_0_3px_0_rgba(255,255,255,.45)]" initial={false}
            animate={{ width: `${pct}%` }} transition={{ duration: 0.3, ease: 'easeOut' }} />
          <span className="absolute inset-0 text-center font-hv text-[13px] leading-4 text-hv-ink">{label}</span>
        </div>
        <Leaf className="-bottom-2 left-3" />
        <Leaf className="-bottom-2 left-[38%] -scale-x-100" />
        <Leaf className="-bottom-2 left-[72%]" />
        <motion.div className="absolute -top-8 -ml-5" initial={false} animate={{ left: `${Math.max(pct, 5)}%` }}
          transition={{ duration: 0.3, ease: 'easeOut' }}>
          <HvArt group="hey_b" name="base" className="h-10 w-10 !bg-transparent" />
        </motion.div>
      </div>
      <HvArt group="icons" name="sun" className="absolute -right-1 bottom-[-6px] h-8 w-8 !bg-transparent" />
    </div>
  )
}

export function Instruction({ icon = 'sprout', children }) {
  return (
    <div className="mx-auto flex items-center gap-2 rounded-full border-2 border-hv-line bg-white px-4 py-1.5 font-hv text-[16px] text-hv-ink">
      <HvArt group="icons" name={icon} className="h-6 w-6 !bg-transparent" />
      {children}
    </div>
  )
}

function SpeakerArt() {
  return (
    <svg viewBox="0 0 32 32" className="h-7 w-7" aria-hidden>
      <path d="M4 12h5l8-7v22l-8-7H4z" fill="var(--c-FF88DC,#FF88DC)" stroke="var(--c-6B3F55,#6B3F55)" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M22 11c3 3 3 7 0 10M25.500 7c5 5 5 13 0 18" fill="none" stroke="var(--c-6B3F55,#6B3F55)" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  )
}

export function SpeakerButton({ onClick }) {
  const { pressed, handlers } = usePress(onClick, { silent: true })
  return (
    <button type="button" aria-label="발음 듣기" data-pressed={pressed} {...handlers}
      className="flex h-14 w-14 touch-manipulation select-none items-center justify-center rounded-full border-2 border-hv-line bg-hv-sheet shadow-[0_4px_0_#F0C9DD] transition-[transform,filter,box-shadow] duration-[80ms] data-[pressed=true]:translate-y-[3px] data-[pressed=true]:scale-[0.92] data-[pressed=true]:shadow-[0_1px_0_#F0C9DD]">
      <SpeakerArt />
    </button>
  )
}

// 긴 단어가 카드를 넘지 않게 길이에 따라 크기를 줄인다
const wordSize = (w) => (w.length > 16 ? 'text-[28px]' : w.length > 10 ? 'text-[36px]' : 'text-[46px]')

function Reading({ prompt }) {
  const parts = [prompt.reading, prompt.romaji].filter((v) => v && v !== prompt.word)
  const text = parts.length ? parts.join(' · ') : prompt.pronunciation !== prompt.word ? prompt.pronunciation : null
  return text ? <p className="mt-1.5 break-all text-[15px] text-hv-ink-2 hv-body">{text}</p> : null
}

const posText = (list) => [...new Set((list || []).filter(Boolean))].join(' · ')

const PAPER = 'relative w-full rounded-[24px] border-2 border-hv-line bg-hv-card-2 px-5 text-center shadow-[0_5px_0_#F0C9DD]'

export function QuestionCard({ prompt, onSpeak }) {
  if (prompt.word) {
    return (
      <div className={`${PAPER} flex min-h-[200px] flex-col items-center justify-center py-6`}>
        <p className={`max-w-full break-words font-hv leading-tight text-hv-ink ${wordSize(prompt.word)}`}>{prompt.word}</p>
        <Reading prompt={prompt} />
        <div className="mt-4"><SpeakerButton onClick={onSpeak} /></div>
      </div>
    )
  }
  const meanings = (prompt.meanings || []).slice(0, 3).join(', ')
  return (
    <div className={`${PAPER} flex min-h-[200px] flex-col items-center justify-center py-6`}>
      <p className={`max-w-full break-keep font-hv leading-snug text-hv-ink [overflow-wrap:anywhere] ${meanings.length > 24 ? 'text-[24px]' : 'text-[32px]'}`}>{meanings}</p>
      {posText(prompt.meaning_pos) && <p className="mt-2 text-[14px] text-hv-ink-2">{posText(prompt.meaning_pos)}</p>}
    </div>
  )
}

// 예문의 <strong class="target-word">…</strong> 만 강조(HTML 주입 없이)
function Marked({ html }) {
  return String(html || '').split(/(<strong\b[^>]*>[\s\S]*?<\/strong>)/i).map((chunk, i) => {
    const text = chunk.replace(/<[^>]*>/g, '')
    return chunk.startsWith('<strong') ? <b key={i} className="text-hv-pink-edge">{text}</b> : <span key={i}>{text}</span>
  })
}

export function MeetCard({ prompt, onSpeak }) {
  const ex = prompt.example
  return (
    <div className={`${PAPER} flex flex-col items-center py-6`}>
      <span className="absolute -top-3 rounded-full border-2 border-white bg-[var(--c-4FAE5D,#4FAE5D)] px-3 py-1 font-hv text-[13px] leading-none text-white">새 씨앗</span>
      <p className={`max-w-full break-words font-hv leading-tight text-hv-ink ${wordSize(prompt.word)}`}>{prompt.word}</p>
      <Reading prompt={prompt} />
      <div className="mt-3"><SpeakerButton onClick={onSpeak} /></div>
      <p className="mt-4 max-w-full break-keep font-hv text-[26px] leading-snug text-hv-ink [overflow-wrap:anywhere]">{(prompt.meanings || []).slice(0, 3).join(', ')}</p>
      {posText(prompt.meaning_pos) && <p className="mt-1 text-[13px] text-hv-ink-2">{posText(prompt.meaning_pos)}</p>}
      {ex?.origin && (
        <div className="hv-body mt-4 w-full rounded-2xl border border-hv-line-2 bg-hv-sheet px-4 py-3 text-left text-[15px] leading-relaxed">
          <p className="text-hv-ink"><Marked html={ex.origin} /></p>
          {ex.meaning && <p className="mt-1 text-hv-ink-2"><Marked html={ex.meaning} /></p>}
        </div>
      )}
    </div>
  )
}

// 타일 상태: idle(연핑크 중립) | picked(보낸 직후) | correct | wrong | dim
const TILE = {
  idle: '[--face:var(--hv-soft-hi)] [--edge:var(--hv-soft-edge)] text-hv-ink',
  picked: '[--face:var(--hv-pink-card)] [--edge:var(--hv-pink-edge)] text-hv-ink',
  correct: '[--face:var(--hv-mint-card)] [--edge:var(--hv-good)] text-[var(--c-1F6B48,#1F6B48)]',
  wrong: '[--face:var(--c-FFD9D3,#FFD9D3)] [--edge:var(--hv-bad)] text-[var(--c-A33627,#A33627)]',
  dim: '[--face:var(--hv-soft-hi)] [--edge:var(--hv-soft-edge)] text-hv-ink-3',
}

export function ChoiceTile({ index, text, state, locked, onPick }) {
  const { pressed, handlers } = usePress(onPick, { disabled: locked, minMs: 90 })
  return (
    <motion.div className="relative flex" animate={state === 'wrong' ? { x: [0, -8, 8, -6, 6, -2, 0] } : { x: 0 }}
      transition={{ duration: 0.36 }}>
      <button type="button" data-pressed={pressed} data-state={state} aria-disabled={locked} {...handlers}
        className={`flex min-h-[68px] w-full touch-manipulation select-none items-center justify-center rounded-[20px] border-2 border-[var(--edge)] bg-[var(--face)] px-4 py-3 font-hv shadow-[0_5px_0_var(--edge),inset_0_3px_0_rgba(255,255,255,.7)] transition-[transform,filter,box-shadow] duration-[80ms] data-[pressed=true]:translate-y-[3px] data-[pressed=true]:scale-[0.94] data-[pressed=true]:brightness-[0.88] data-[pressed=true]:shadow-[0_2px_0_var(--edge)] ${TILE[state]}`}>
        <span className={`min-w-0 break-keep text-center leading-snug [overflow-wrap:anywhere] ${text.length > 18 ? 'text-[17px]' : 'text-[20px]'}`}>{text}</span>
      </button>
      <span className={`pointer-events-none absolute -left-1.5 -top-2 flex h-7 w-7 items-center justify-center rounded-full border-2 bg-white font-hv text-[14px] leading-none ${state === 'correct' ? 'border-hv-good text-hv-good' : state === 'wrong' ? 'border-hv-bad text-hv-bad' : 'border-hv-line text-hv-ink-2'}`}>{index + 1}</span>
      {state === 'correct' && <HvEffect name="stamp-correct" className="-bottom-6 -right-3" />}
      {state === 'wrong' && <HvEffect name="stamp-wrong" className="-bottom-6 -right-3" />}
    </motion.div>
  )
}

export function ResultBand({ result, nextLabel, onNext }) {
  const ok = result.correct
  return (
    <motion.div initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.16 }}
      className={`rounded-t-[24px] border-2 border-b-0 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 ${ok ? 'border-hv-good bg-[var(--c-EAF9F1,#EAF9F1)]' : 'border-hv-bad bg-[var(--c-FFF0ED,#FFF0ED)]'}`}>
      <div className="flex items-center gap-3">
        <HvArt group="hey_b" name={ok ? 'cheer' : 'pout'} className="h-[76px] w-[76px] shrink-0 !bg-transparent" />
        <div className="min-w-0 flex-1" aria-live="polite">
          <p className={`font-hv text-[22px] leading-tight ${ok ? 'text-[var(--c-1F7A52,#1F7A52)]' : 'text-[var(--c-B5402F,#B5402F)]'}`}>{ok ? '정답이에요!' : '아쉬워요!'}</p>
          <p className="mt-1 break-keep text-[16px] leading-snug text-hv-ink [overflow-wrap:anywhere]">{result.word} : {result.meaning}</p>
        </div>
      </div>
      <Button block variant={ok ? 'good' : 'primary'} onClick={onNext} className="mt-2.5">{nextLabel}</Button>
    </motion.div>
  )
}
