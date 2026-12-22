import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { feel, useCountUp } from '../../lib/feel'
import Backdrop from '../home/Backdrop'
import { INK, Slab, outlined } from '../home/HomeParts'
import { u, UNIT_STYLE, padTop, padBot, COL } from '../home/scale'
import { Confetti, TONES, unitPx } from './fx'
import SpriteActor from '../common/SpriteActor'
import icSprout from '../../assets/hv/learn/ic_sprout@2x.webp'
import gemIcon from '../../assets/hv/profile/ic_gem@2x.webp'
import flame from '../../assets/hv/streak/flame@2x.webp'
import { WaterScene } from '../streak/FarmScene'
import { WeekRow } from '../streak/StreakSheet'

const SUB = 'var(--c-8C7466,#8C7466)'
const PASTEL = ['var(--c-FFB5A7,#FFB5A7)', 'var(--c-FFE29A,#FFE29A)', 'var(--c-B5E2D0,#B5E2D0)', 'var(--c-A8D8F0,#A8D8F0)', 'var(--c-CDB4DB,#CDB4DB)', 'var(--c-FFC8DD,#FFC8DD)', 'var(--c-BDE0A8,#BDE0A8)', 'var(--c-FFD0A0,#FFD0A0)']

const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

/** 단어별 집계 → 특별 표시(취약 · 완벽 암기 · 힌트 도움). 평범한 단어는 표시 없음. */
function summarize(answers) {
  const map = new Map()
  answers.forEach((a) => (a.items || []).forEach(({ w, ok }) => {
    const r = map.get(w.word) || { w, seen: 0, wrong: 0, hinted: false }
    r.seen += 1
    if (!ok) r.wrong += 1
    if (a.hint) r.hinted = true
    map.set(w.word, r)
  }))
  return [...map.values()].map((r) => {
    const ok = r.wrong === 0
    let badge = null
    if (!ok) badge = 'weak'
    else if (r.hinted) badge = 'hint'
    else if (r.seen >= 2) badge = 'master'
    return { ...r, ok, badge }
  })
}

const BADGE = {
  weak: { label: '취약', bg: 'var(--c-FFE3DE,#FFE3DE)', edge: 'var(--c-F0A99C,#F0A99C)', ink: 'var(--c-C24A3A,#C24A3A)' },
  master: { label: '완벽 암기', bg: 'var(--c-FFF1C7,#FFF1C7)', edge: 'var(--c-EEC562,#EEC562)', ink: 'var(--c-A96B0C,#A96B0C)' },
  hint: { label: '힌트 도움', bg: 'var(--c-E1F3F4,#E1F3F4)', edge: 'var(--c-9FD3D6,#9FD3D6)', ink: 'var(--c-2F7F84,#2F7F84)' },
  learned: { label: '새로 배움', bg: 'var(--c-E3F4E6,#E3F4E6)', edge: 'var(--c-A6D5AE,#A6D5AE)', ink: 'var(--c-3F7F48,#3F7F48)' },
  known: { label: '이미 알아요', bg: 'var(--c-FFF1C7,#FFF1C7)', edge: 'var(--c-EEC562,#EEC562)', ink: 'var(--c-A96B0C,#A96B0C)' },
}

/* ---------------- 1. 축하 — 마지막 문제 화면 위에 어둡게 덮고 스티커 ---------------- */

/** 가운데에서 사방으로 터졌다가 떨어지는 종이조각 */
function Burst({ count = 46 }) {
  const bits = useMemo(() => {
    let s = 7
    const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280 }
    const k = unitPx()
    return Array.from({ length: count }, (_, i) => {
      const ang = rnd() * Math.PI * 2
      const dist = 90 + rnd() * 120
      const dx = Math.cos(ang) * dist, dy = Math.sin(ang) * dist * 0.8 - 30, fall = 260 + rnd() * 260, rot = rnd() * 360
      return { i, x1: dx * k, y1: dy * k, x2: dx * 1.15 * k, y2: (dy + fall) * k, w: 7 + rnd() * 6, h: 10 + rnd() * 7, rot, d: 1.5 + rnd() * 0.9, c: PASTEL[i % PASTEL.length], round: rnd() > 0.72 }
    })
  }, [count])
  // CSS 애니메이션(transform·opacity)만 — 약한 폰에서도 메인 스레드가 막히지 않게
  return (
    <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 z-[2]">
      {bits.map((b) => (
        <span key={b.i} className="hv-bit" style={{ width: u(b.w), height: u(b.round ? b.w : b.h), borderRadius: b.round ? '50%' : u(2.5), background: b.c,
          '--x1': `${b.x1}px`, '--y1': `${b.y1}px`, '--x2': `${b.x2}px`, '--y2': `${b.y2}px`, '--r0': `${b.rot}deg`, '--rm': `${b.rot + 150}deg`, '--r1': `${b.rot + 420}deg`,
          animation: `hv-burst ${b.d}s linear .32s both` }} />
      ))}
    </div>
  )
}

function Cheer({ perfect, title, summary, onContinue, gem }) {
  const [canGo, setCanGo] = useState(false)
  const [gemGo, setGemGo] = useState(false)
  const hasGem = gem?.n > 0
  useEffect(() => {
    const t1 = setTimeout(() => feel.pop(), 60)
    const t2 = setTimeout(() => (perfect ? feel.fanfare() : feel.celebrate()), 320)
    // 보석이 있으면 축하 멘트가 나온 뒤 이어서 보석 연출 → 끝나면 넘어갈 수 있다
    const t3 = setTimeout(() => (hasGem ? setGemGo(true) : setCanGo(true)), hasGem ? 1250 : 1700)
    return () => { clearTimeout(t1); clearTimeout(t2); clearTimeout(t3) }
  }, [perfect, hasGem])

  return (
    <motion.div className="absolute inset-0 flex flex-col items-center overflow-hidden" onClick={() => { if (canGo) { feel.tap(); onContinue() } }}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.18 } }} transition={{ duration: 0.22 }}
      style={{ background: 'rgba(38,26,16,.74)', padding: `${padTop(70)} 0 ${padBot(26)}` }}>
      <Confetti count={perfect ? 40 : 26} seed={3} />
      {hasGem && <GemFly before={gem.before} n={gem.n} start={gemGo} onDone={() => setCanGo(true)} />}

      {/* 제목 */}
      <motion.h1 className="relative z-[4]" initial={{ scale: 0.3, opacity: 0, y: 10 }} animate={{ scale: [0.3, 1.18, 0.96, 1], opacity: 1, y: 0 }} transition={{ duration: 0.38, times: [0, 0.55, 0.8, 1] }}
        style={{ fontSize: u(48), lineHeight: 1, ...outlined(perfect ? 'var(--c-E8742E,#E8742E)' : 'var(--c-D98A2B,#D98A2B)', 9) }}>
        {title}
      </motion.h1>

      {/* 스티커 + 뒤 빛 */}
      <div className="relative flex min-h-0 w-full flex-1 items-center justify-center">
        <motion.div aria-hidden className="absolute rounded-full"
          style={{ width: u(380), height: u(380), background: 'radial-gradient(circle, rgba(255,246,214,.62) 0%, rgba(255,226,150,.26) 38%, rgba(255,220,140,0) 68%)' }}
          initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: [0.4, 1.08, 1], opacity: 1 }} transition={{ delay: 0.25, duration: 0.5 }} />
        <motion.div aria-hidden className="absolute rounded-full"
          style={{ width: u(400), height: u(400), background: 'repeating-conic-gradient(rgba(255,236,170,.22) 0 9deg, rgba(255,236,170,0) 9deg 24deg)', maskImage: 'radial-gradient(circle, #000 22%, transparent 66%)', WebkitMaskImage: 'radial-gradient(circle, #000 22%, transparent 66%)', willChange: 'transform' }}
          initial={{ opacity: 0, rotate: 0 }} animate={{ opacity: 1, rotate: 360 }} transition={{ opacity: { delay: 0.35, duration: 0.4 }, rotate: { duration: 18, repeat: Infinity, ease: 'linear' } }} />
        {/* 처음 넣었던 스티커 등장(톡 붙는 느낌) 그대로 → 붙은 뒤 토끼가 움직인다(시트) */}
        <motion.div className="relative z-[1]"
          initial={{ scale: 0.5, opacity: 0, rotate: -6 }}
          animate={{ scale: [0.5, 1.25, 0.95, 1.05, 1], opacity: 1, rotate: [-6, 3, -1.5, 0, 0] }}
          transition={{ delay: 0.25, duration: 0.5, times: [0, 0.35, 0.6, 0.8, 1] }}>
          <SpriteActor name={perfect ? 'perfect' : 'good'} height={perfect ? 337 : 332} delay={620} />
        </motion.div>
        <Burst count={perfect ? 36 : 24} />
      </div>

      {/* 요약 한 줄 */}
      <motion.p className="relative z-[4] whitespace-pre-line text-center" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.75, duration: 0.25 }}
        style={{ fontSize: u(23), lineHeight: 1.32, color: 'var(--c-FFE071,#FFE071)', textShadow: `0 ${u(2)} 0 rgba(90,50,10,.55)`, padding: `0 ${u(30)}` }}>
        {summary}
      </motion.p>

      {/* 계속 — 연출이 끝난 뒤 */}
      <div className="relative z-[4] flex flex-col items-center" style={{ height: u(108), marginTop: u(22) }}>
        <AnimatePresence>
          {canGo && (
            <motion.div className="flex flex-col items-center" initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22 }}>
              <Slab label="결과 보기" face="var(--c-FD9F76,#FD9F76)" edge="var(--c-D17552,#D17552)" base="var(--c-E98660,#E98660)" depth={5} radius={20} onPress={onContinue} style={{ width: u(300), height: u(60) }}>
                <span className="flex h-full items-center justify-center" style={{ fontSize: u(23), ...outlined('var(--c-C9663F,#C9663F)', 5) }}>결과 보기</span>
              </Slab>
              <motion.span className="hv-body" animate={{ opacity: [0.45, 1, 0.45] }} transition={{ duration: 1.6, repeat: Infinity }}
                style={{ marginTop: u(14), fontSize: u(13.5), color: 'rgba(255,248,235,.8)' }}>화면을 눌러도 넘어가요</motion.span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  )
}

/* ---------------- 1.5 연속 학습 — 농장에 물 주기(오늘 첫 학습일 때만) ---------------- */


function FarmWater({ before, after, days, prevDays, onContinue }) {
  const [canGo, setCanGo] = useState(false)
  // 연속 일수 — 어제까지의 숫자에서 시작해 물 주기와 함께 +1 로 바뀐다
  const [shown, setShown] = useState(prevDays ?? Math.max(0, days - 1))
  const week = days > 0 && days % 7 === 0
  const grown = (after?.stage ?? 0) > (before?.stage ?? 0)
  useEffect(() => {
    const t0 = setTimeout(() => feel.water(), 200)
    const t1 = setTimeout(() => { if (grown) feel.reward(); else feel.water() }, 1300)
    const t2 = setTimeout(() => setCanGo(true), 2300)
    const t3 = setTimeout(() => { setShown(days); feel.orbArrive() }, 900)
    return () => { clearTimeout(t0); clearTimeout(t1); clearTimeout(t2); clearTimeout(t3) }
  }, [grown, days])
  const stage = after?.stage ?? 0
  const line = stage >= 7 ? '이번 주 당근을 다 키웠어요!' : stage === 1 ? '이번 주 씨앗을 심었어요!' : '당근이 한 뼘 더 자랐어요!'
  return (
    <motion.div className="absolute inset-0 flex flex-col items-center overflow-hidden" onClick={() => { if (canGo) { feel.tap(); onContinue() } }}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.18 } }}
      style={{ background: 'var(--hv-page)', padding: `${padTop(76)} 0 ${padBot(26)}` }}>
      <Backdrop />
      <motion.p className="relative" initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: [0.4, 1.15, 1], opacity: 1 }} transition={{ duration: 0.35 }}
        style={{ fontSize: u(30), ...outlined('var(--c-E8742E,#E8742E)', 7) }}>
        오늘의 연속 학습 성공!
      </motion.p>
      <motion.div className="relative flex items-end" style={{ marginTop: u(10), gap: u(4) }} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }}>
        <img src={flame} alt="" style={{ width: u(30) }} />
        <motion.span key={shown} initial={shown === days ? { scale: 1.9, y: -6 } : false} animate={{ scale: 1, y: 0 }} transition={{ type: 'spring', damping: 8, stiffness: 320 }}
          style={{ display: 'inline-block', fontSize: u(40), lineHeight: 0.9, color: 'var(--c-F5832F,#F5832F)' }}>{shown}</motion.span>
        <span style={{ fontSize: u(19), color: INK }}>일 연속</span>
      </motion.div>
      {week && (
        <motion.div className="relative" initial={{ scale: 0, rotate: -8 }} animate={{ scale: [0, 1.15, 1], rotate: [-8, 3, -2] }} transition={{ delay: 1.0, duration: 0.4 }}
          style={{ marginTop: u(8), padding: `${u(5)} ${u(14)}`, borderRadius: u(999), background: 'var(--c-FFE7A8,#FFE7A8)', border: `${u(2)} solid var(--c-E0A73E,#E0A73E)`, fontSize: u(16), color: 'var(--c-9A5B12,#9A5B12)' }}>
          {days === 7 ? '일주일 연속 달성!' : `${days / 7}주 연속 달성!`}
        </motion.div>
      )}

      <div className="relative flex w-full flex-1 items-center justify-center">
        <WaterScene from={before?.stage ?? 0} stage={after?.stage ?? 0} />
      </div>

      <motion.p className="relative" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.4 }} style={{ fontSize: u(21), color: INK }}>{line}</motion.p>
      {/* 이번 주 — 연속 학습 화면과 같은 칸(불꽃 체크·보호권·선물 상자), 오늘 칸이 톡 나타난다 */}
      <div className="relative" style={{ marginTop: u(14) }}>
        {after?.days?.length ? <WeekRow days={after.days} popToday /> : null}
      </div>

      <div className="relative flex flex-col items-center" style={{ height: u(96), marginTop: u(22) }}>
        <AnimatePresence>
          {canGo && (
            <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }}>
              <Slab label="결과 보기" face="var(--c-FD9F76,#FD9F76)" edge="var(--c-D17552,#D17552)" base="var(--c-E98660,#E98660)" depth={5} radius={20} onPress={onContinue} style={{ width: u(300), height: u(60) }}>
                <span className="flex h-full items-center justify-center" style={{ fontSize: u(23), ...outlined('var(--c-C9663F,#C9663F)', 5) }}>결과 보기</span>
              </Slab>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  )
}

/* ---------------- 1.6 보석 — 축하 화면 그대로에서: 가운데 작은 보석들 → 왼쪽 위 보석 칸이 미끄러져 나옴 → 날아 들어감 → 칸이 다시 들어감 ---------------- */

const GEM_MAX = 12 // 날아가는 보석 개수 상한(받은 개수가 더 많아도 숫자는 정확히 오른다)

function GemFly({ before, n, start, onDone }) {
  const k = Math.min(n, GEM_MAX)
  const [phase, setPhase] = useState('wait') // wait → show → box → fly → out
  const [shown, setShown] = useState(before)
  const [vecs, setVecs] = useState(null)
  const gemRefs = useRef([])
  const boxRef = useRef(null)
  const timers = useRef([])
  const later = (fn, ms) => timers.current.push(setTimeout(fn, ms))
  useEffect(() => () => timers.current.forEach(clearTimeout), [])
  useEffect(() => {
    if (!start) return
    setPhase('show'); feel.reward()
    later(() => setPhase('box'), 550)
    later(() => {
      const b = boxRef.current?.querySelector('img')?.getBoundingClientRect()
      if (!b) { onDone(); return }
      setVecs(gemRefs.current.map((el) => {
        const a = el?.getBoundingClientRect()
        return a ? { dx: b.left + b.width / 2 - (a.left + a.width / 2), dy: b.top + b.height / 2 - (a.top + a.height / 2) } : { dx: 0, dy: 0 }
      }))
      setPhase('fly')
      for (let i = 0; i < k; i++) later(() => { feel.gemFly(); setShown(before + Math.round((n * (i + 1)) / k)) }, 520 + i * 75)
      later(() => setPhase('out'), 520 + k * 75 + 600)
      later(onDone, 520 + k * 75 + 900)
    }, 950)
  }, [start]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!n) return null
  const boxIn = phase === 'box' || phase === 'fly'
  return (
    <>
      {/* 왼쪽 위 — 내 보석 칸(왼쪽에서 나왔다가 다시 들어간다) */}
      <motion.div ref={boxRef} className="absolute z-[6] flex items-center" initial={{ x: '-140%' }} animate={{ x: boxIn ? 0 : '-140%' }} transition={{ type: 'spring', damping: 20, stiffness: 260 }}
        style={{ left: u(16), top: `${padTop(50)}`, height: u(42), padding: `0 ${u(16)} 0 ${u(8)}`, gap: u(6), borderRadius: u(21), background: 'var(--c-FFFDF8,#FFFDF8)', border: `${u(2)} solid var(--c-A9CBEF,#A9CBEF)`, boxShadow: `0 ${u(3)} 0 var(--c-8DB4DF,#8DB4DF)` }}>
        <motion.img key={shown} src={gemIcon} alt="" style={{ width: u(28) }} initial={{ scale: shown === before ? 1 : 1.55 }} animate={{ scale: 1 }} transition={{ type: 'spring', damping: 9, stiffness: 420 }} />
        <span className="font-hv" style={{ fontSize: u(21), color: 'var(--c-2F6FB0,#2F6FB0)', minWidth: u(30) }}>{shown}</span>
      </motion.div>
      {/* 가운데 — 받은 보석들(작게) + 개수 */}
      <div className="pointer-events-none absolute inset-x-0 z-[5] flex flex-col items-center" style={{ top: '58%' }}>
        <div className="flex flex-wrap justify-center" style={{ width: u(k > 6 ? 230 : 260), gap: `${u(4)} ${u(6)}` }}>
          {Array.from({ length: k }, (_, i) => (
            <motion.img key={i} ref={(el) => { gemRefs.current[i] = el }} src={gemIcon} alt="" draggable={false} className="select-none"
              style={{ width: u(32), filter: `drop-shadow(0 0 ${u(5)} rgba(200,230,255,.9))` }}
              initial={{ scale: 0, opacity: 0 }}
              animate={phase === 'wait' ? { scale: 0, opacity: 0 }
                : phase === 'fly' || phase === 'out' ? { x: vecs?.[i]?.dx ?? 0, y: vecs?.[i]?.dy ?? 0, scale: [1, 1.15, 0.6], opacity: [1, 1, 0] }
                  : { scale: [0, 1.3, 1], opacity: 1, y: [8, -4, 0] }}
              transition={phase === 'fly' || phase === 'out' ? { duration: 0.55, delay: i * 0.075, ease: [0.5, 0, 0.75, 0.6], opacity: { duration: 0.55, delay: i * 0.075, times: [0, 0.85, 1] } } : { duration: 0.32, delay: i * 0.04 }} />
          ))}
        </div>
        <motion.span className="font-hv" initial={{ opacity: 0, scale: 0.5 }} animate={phase === 'show' || phase === 'box' ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.8 }}
          style={{ marginTop: u(6), fontSize: u(22), ...outlined('var(--c-3E86D0,#3E86D0)', 5) }}>보석 +{n}</motion.span>
      </div>
    </>
  )
}

/* ---------------- 1.8 업적 달성 — 한 장에 하나씩(여러 개면 이어서) ---------------- */

const BADGE_URLS = import.meta.glob('../../assets/hv/profile/badge_*@2x.webp', { eager: true, query: '?url', import: 'default' })
const ACH_BADGE = { 초대왕: 'blue', 출석왕: 'purple', 노력왕: 'orange', 끈기왕: 'green', 독서왕: 'yellow', 암기왕: 'red' }
const RIBBON = { red: 'var(--c-C9504D,#C9504D)', purple: 'var(--c-8E5CC4,#8E5CC4)', orange: 'var(--c-D57728,#D57728)', blue: 'var(--c-3F86C4,#3F86C4)', yellow: 'var(--c-C79A1C,#C79A1C)', green: 'var(--c-5A9A3A,#5A9A3A)' }
const badgeOf = (a) => { const c = ACH_BADGE[a.name] || 'orange'; return { c, src: BADGE_URLS[`../../assets/hv/profile/badge_${c}@2x.webp`] } }

function AchieveSlide({ a, onContinue }) {
  const [canGo, setCanGo] = useState(false)
  const { c, src } = badgeOf(a)
  useEffect(() => {
    const t1 = setTimeout(() => feel.achievement(), 280)
    const t2 = setTimeout(() => setCanGo(true), 1300)
    return () => { clearTimeout(t1); clearTimeout(t2) }
  }, [a])
  return (
    <motion.div className="absolute inset-0 flex flex-col items-center overflow-hidden" onClick={() => { if (canGo) { feel.tap(); onContinue() } }}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.18 } }}
      style={{ background: 'rgba(38,26,16,.78)', padding: `${padTop(80)} 0 ${padBot(26)}` }}>
      <motion.h1 className="relative z-[4]" initial={{ scale: 0.3, opacity: 0 }} animate={{ scale: [0.3, 1.18, 0.96, 1], opacity: 1 }} transition={{ duration: 0.38, times: [0, 0.55, 0.8, 1] }}
        style={{ fontSize: u(42), lineHeight: 1, ...outlined('var(--c-8E5CC4,#8E5CC4)', 8) }}>업적 달성!</motion.h1>
      <div className="relative flex min-h-0 w-full flex-1 items-center justify-center">
        <motion.div aria-hidden className="absolute rounded-full"
          style={{ width: u(360), height: u(360), background: 'repeating-conic-gradient(rgba(255,236,170,.2) 0 9deg, rgba(255,236,170,0) 9deg 24deg)', maskImage: 'radial-gradient(circle, #000 22%, transparent 66%)', WebkitMaskImage: 'radial-gradient(circle, #000 22%, transparent 66%)', willChange: 'transform' }}
          initial={{ opacity: 0 }} animate={{ opacity: 1, rotate: 360 }} transition={{ opacity: { delay: 0.3 }, rotate: { duration: 18, repeat: Infinity, ease: 'linear' } }} />
        <motion.div aria-hidden className="absolute rounded-full" style={{ width: u(240), height: u(240), background: 'radial-gradient(circle, rgba(255,246,214,.55) 0%, rgba(255,226,150,.2) 42%, rgba(255,220,140,0) 70%)' }}
          initial={{ scale: 0.3 }} animate={{ scale: 1 }} transition={{ delay: 0.2, duration: 0.45 }} />
        <motion.div className="relative" style={{ width: u(170) }}
          initial={{ scale: 0.3, rotate: -20, opacity: 0, y: -40 }} animate={{ scale: [0.3, 1.2, 0.95, 1], rotate: [-20, 8, -3, 0], opacity: 1, y: 0 }} transition={{ delay: 0.2, duration: 0.55 }}>
          <img src={src} alt="" draggable={false} className="pointer-events-none w-full select-none" />
          <span className="absolute inset-x-0 text-center" style={{ bottom: '9%', fontSize: u(25), lineHeight: 1, ...outlined(RIBBON[c], 5) }}>Lv.{a.level}</span>
        </motion.div>
        <Burst count={34} />
      </div>
      <motion.p className="relative z-[4] text-center" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.7 }}
        style={{ fontSize: u(28), color: 'var(--c-FFE071,#FFE071)', textShadow: `0 ${u(2)} 0 rgba(90,50,10,.55)` }}>{a.name} Lv.{a.level}</motion.p>
      <motion.p className="hv-body relative z-[4] text-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.85 }}
        style={{ marginTop: u(6), fontSize: u(15), color: 'rgba(255,248,235,.85)' }}>새 업적 단계를 달성했어요! 프로필에서 볼 수 있어요.</motion.p>
      <div className="relative z-[4] flex flex-col items-center" style={{ height: u(96), marginTop: u(22) }}>
        <AnimatePresence>
          {canGo && (
            <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }}>
              <Slab label="계속" face="var(--c-FD9F76,#FD9F76)" edge="var(--c-D17552,#D17552)" base="var(--c-E98660,#E98660)" depth={5} radius={20} onPress={onContinue} style={{ width: u(300), height: u(60) }}>
                <span className="flex h-full items-center justify-center" style={{ fontSize: u(23), ...outlined('var(--c-C9663F,#C9663F)', 5) }}>계속</span>
              </Slab>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  )
}

/* ---------------- 2. 단어 결과 ---------------- */

function Stat({ label, value, suffix = '', delay, format }) {
  const [go, setGo] = useState(false)
  useEffect(() => { const t = setTimeout(() => setGo(true), delay * 1000); return () => clearTimeout(t) }, [delay])
  const v = useCountUp(go ? value : 0, { duration: 600 })
  return (
    <motion.div className="flex flex-1 flex-col items-center" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay, duration: 0.22 }}
      style={{ padding: `${u(10)} 0 ${u(9)}`, borderRadius: u(16), background: 'var(--c-FFFDF8,#FFFDF8)', border: `${u(2)} solid var(--c-E3D3BC,#E3D3BC)`, boxShadow: `0 ${u(3)} 0 var(--c-E9DCC8,#E9DCC8)` }}>
      <span className="hv-body" style={{ fontSize: u(12.5), color: SUB }}>{label}</span>
      <span className="font-hv" style={{ marginTop: u(2), fontSize: u(24), lineHeight: 1.1, color: INK }}>{format ? format(v) : v}{suffix}</span>
    </motion.div>
  )
}

function Mark({ ok, sprout }) {
  if (sprout) {
    return (
      <span className="flex shrink-0 items-center justify-center rounded-full" style={{ width: u(30), height: u(30), background: 'var(--c-E8F5EA,#E8F5EA)', border: `${u(2)} solid var(--c-B5DDBB,#B5DDBB)` }}>
        <img src={icSprout} alt="" style={{ width: u(19) }} />
      </span>
    )
  }
  const [bg, edge, ink] = TONES[ok ? 'good' : 'bad']
  return (
    <span className="flex shrink-0 items-center justify-center rounded-full" style={{ width: u(30), height: u(30), background: bg, border: `${u(2)} solid ${edge}` }}>
      <svg viewBox="0 0 16 16" aria-hidden style={{ width: u(14), height: u(14) }}>
        {ok ? <path d="M3 8.5 L6.5 12 L13 4.5" stroke={ink} strokeWidth="2.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          : <path d="M4 4 L12 12 M12 4 L4 12" stroke={ink} strokeWidth="2.8" strokeLinecap="round" />}
      </svg>
    </span>
  )
}

function Badge({ kind, delay }) {
  const b = BADGE[kind]
  useEffect(() => { const t = setTimeout(() => feel.pop(), delay * 1000); return () => clearTimeout(t) }, [delay])
  return (
    <motion.span className="hv-body shrink-0 whitespace-nowrap" initial={{ scale: 0, rotate: -12 }} animate={{ scale: [0, 1.25, 1], rotate: [-12, 4, -3] }} transition={{ delay, duration: 0.32 }}
      style={{ fontSize: u(12.5), padding: `${u(4)} ${u(9)}`, borderRadius: u(10), background: b.bg, border: `${u(1.8)} solid ${b.edge}`, color: b.ink, fontWeight: 700 }}>
      {b.label}
    </motion.span>
  )
}

function Words({ mode, answers, seconds, onHome, onNext, known, learned }) {
  const isNew = mode === 'new'
  // 신규 학습은 채점 표시 없이 '새로 배움 / 이미 알아요'만
  const words = isNew
    ? [...learned.map((w) => ({ w, badge: 'learned' })), ...known.map((w) => ({ w, badge: 'known' }))]
    : summarize(answers)
  const total = answers.length
  const right = answers.filter((a) => a.kind === 'correct').length
  const rate = total ? Math.round((right / total) * 100) : 0
  const rowAt = (i) => 0.55 + i * 0.14
  const [showBtns, setShowBtns] = useState(false)
  useEffect(() => { const t = setTimeout(() => setShowBtns(true), (0.65 + words.length * 0.14) * 1000); return () => clearTimeout(t) }, [words.length])

  return (
    <motion.div className="absolute inset-0 flex flex-col overflow-hidden" style={{ background: 'var(--hv-page)' }}
      initial={{ x: '100%' }} animate={{ x: 0 }} transition={{ type: 'spring', damping: 30, stiffness: 300 }}>
      <Backdrop />
      <div className="relative flex min-h-0 flex-1 flex-col items-center overflow-y-auto" style={{ scrollbarWidth: 'none', padding: `${padTop(54)} 0 calc(${padBot(22)} + ${u(96)})` }}>
        <h1 style={{ fontSize: u(30), lineHeight: 1, ...outlined('var(--c-E07A3A,#E07A3A)', 6.5) }}>학습 결과</h1>

        <div className="flex" style={{ width: COL, gap: u(9), marginTop: u(20) }}>
          {isNew ? (
            <>
              <Stat label="새로 배운 단어" value={learned.length} delay={0.2} />
              <Stat label="이미 알던 단어" value={known.length} delay={0.28} />
            </>
          ) : (
            <>
              <Stat label="맞힌 문제" value={right} suffix={` / ${total}`} delay={0.2} />
              <Stat label="정답률" value={rate} suffix="%" delay={0.28} />
            </>
          )}
          <Stat label="걸린 시간" value={seconds} delay={0.36} format={mmss} />
        </div>

        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.42 }}
          style={{ width: COL, marginTop: u(14), borderRadius: u(18), background: 'var(--c-FFFDF8,#FFFDF8)', border: `${u(2)} solid var(--c-E3D3BC,#E3D3BC)`, boxShadow: `0 ${u(3)} 0 var(--c-E9DCC8,#E9DCC8)`, padding: `${u(12)} ${u(14)} ${u(4)}` }}>
          <div className="flex items-center justify-between" style={{ marginBottom: u(4) }}>
            <span style={{ fontSize: u(16) }}>{isNew ? '오늘 배운 새 단어' : '오늘 만난 단어'}</span>
            <span className="hv-body" style={{ fontSize: u(12.5), color: SUB }}>{isNew ? `${words.length}개` : `${words.filter((x) => x.ok).length} / ${words.length}`}</span>
          </div>
          {words.map((r, i) => (
            <motion.div key={r.w.id ?? r.w.word} className="flex items-center" initial={{ opacity: 0, x: 18 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: rowAt(i), duration: 0.2 }}
              style={{ minHeight: u(58), gap: u(12), padding: `${u(8)} 0`, borderTop: i ? `${u(1.2)} solid var(--c-EFE5D6,#EFE5D6)` : 'none' }}>
              {!isNew && <Mark ok={r.ok} />}
              <div className="min-w-0 flex-1">
                <span className="font-hv block truncate" style={{ fontSize: u(17), lineHeight: 1.2, color: INK }}>{r.w.word}</span>
                <span className="hv-body block truncate" style={{ marginTop: u(3), fontSize: u(13), lineHeight: 1.25, color: SUB }}>{r.w.meaning.split(', ').slice(0, 2).join(', ')}</span>
              </div>
              {r.badge && <Badge kind={r.badge} delay={rowAt(i) + 0.12} />}
            </motion.div>
          ))}
        </motion.div>
      </div>

      {/* 버튼 줄은 목록 위에 떠 있다 — 위쪽을 투명하게 풀어 단어가 버튼 아래로 살짝 비쳐 흘러가게(잘린 느낌 X) */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0" style={{ height: `calc(${padBot(22)} + ${u(118)})`, background: 'linear-gradient(to bottom, rgba(var(--hv-page-rgb),0) 0%, var(--hv-page) 46%)' }} />
      <div className="absolute inset-x-0 bottom-0 mx-auto flex" style={{ width: COL, gap: u(10), padding: `${u(8)} 0 ${padBot(22)}`, minHeight: u(86) }}>
        {showBtns && (
          <>
            <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
              <Slab label="홈으로" face="var(--c-FFFDF8,#FFFDF8)" edge="var(--c-D6C2A4,#D6C2A4)" base="var(--c-E6D5BA,#E6D5BA)" depth={5} radius={18} onPress={onHome} style={{ width: u(116), height: u(56) }}>
                <span className="flex h-full items-center justify-center" style={{ fontSize: u(18), color: 'var(--c-7A6253,#7A6253)' }}>홈으로</span>
              </Slab>
            </motion.div>
            <motion.div className="flex-1" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.06, duration: 0.2 }}>
              <Slab label="다음 학습" face="var(--c-FD9F76,#FD9F76)" edge="var(--c-D17552,#D17552)" base="var(--c-E98660,#E98660)" depth={5} radius={18} onPress={onNext} style={{ width: '100%', height: u(56) }}>
                <span className="flex h-full items-center justify-center" style={{ fontSize: u(22), ...outlined('var(--c-C9663F,#C9663F)', 4.5) }}>다음 학습 ›</span>
              </Slab>
            </motion.div>
          </>
        )}
      </div>
    </motion.div>
  )
}

/**
 * 학습 결과 — 햄도쿠 스테이지 종료처럼 두 장.
 *  1) 축하: 마지막 문제 화면을 어둡게 덮고 제목 팝 → 스티커 스프링(0.5→1.25→0.95→1.05→1) + 뒤 빛 + 종이조각 터짐 + 팡파레 → 노란 요약 → 결과 보기
 *  2) 단어 결과: 왼쪽 채점 표시 · 단어(아래 뜻) · 오른쪽 특별 표시(취약/완벽 암기/힌트 도움) · 홈으로 | 다음 학습
 */
export default function Result({ mode, answers, seconds, onHome, onNext, known, learned, reward, farm }) {
  const [step, setStep] = useState(0)
  const total = answers.length
  const right = answers.filter((a) => a.kind === 'correct').length
  const rate = total ? Math.round((right / total) * 100) : 0
  const perfect = right === total
  const isNew = mode === 'new'
  const title = isNew ? '다 배웠어요!' : perfect ? '완벽해요!' : rate >= 60 ? '잘했어요!' : '수고했어요!'
  const summary = isNew
    ? (learned.length ? `새 단어 ${learned.length}개를 배웠어요!${known.length ? `\n이미 알던 단어도 ${known.length}개!` : ''}` : `${known.length}개 모두 이미 알고 있었어요!`)
    : perfect ? `실수 0회!\n${total}문제를 모두 맞혔어요!` : `${total}문제 중 ${right}문제 정답!\n틀린 단어도 끝까지 복습했어요.`
  // farm: { before, after, days } — 오늘 첫 학습으로 연속 기록을 채웠을 때만 물 주기 장면을 끼운다
  const gemBefore = reward?.gem?.before ?? 0
  const gemUp = Math.max(0, (reward?.gem?.after ?? 0) - gemBefore)
  const achs = reward?.achievements || []
  // 장 순서: 축하(+보석) → 물 주기(오늘 첫 학습) → 업적(하나씩) → 단어 결과
  const [ai, setAi] = useState(0)
  const toAch = () => (achs.length ? setStep(3) : setStep(2))
  const go = () => (farm ? setStep(1) : toAch())

  return (
    <div className="absolute inset-0 z-[40] font-hv" style={{ ...UNIT_STYLE, color: INK }}>
      <AnimatePresence>
        {step === 0 && <Cheer key="cheer" perfect={isNew ? true : perfect} title={title} summary={summary} onContinue={go} gem={{ before: gemBefore, n: gemUp }} />}
      </AnimatePresence>
      <AnimatePresence>
        {step === 1 && farm && <FarmWater key="farm" before={farm.before} after={farm.after} days={farm.days} prevDays={farm.prevDays} onContinue={toAch} />}
      </AnimatePresence>
      <AnimatePresence>
        {step === 3 && achs[ai] && <AchieveSlide key={`ach${ai}`} a={achs[ai]} onContinue={() => (ai + 1 < achs.length ? setAi(ai + 1) : setStep(2))} />}
      </AnimatePresence>
      {step === 2 && <Words mode={mode} answers={answers} seconds={seconds} onHome={onHome} onNext={onNext} known={known} learned={learned} />}
    </div>
  )
}
