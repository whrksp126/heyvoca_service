import { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { Button, Card, HvArt, HvEffect, ProgressBar } from '../../components'
import { FlyToTarget, bounceArrive, feel, useCountUp } from '../../lib/feel'

const center = (el) => {
  const r = el.getBoundingClientRect()
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
}

function headline(s) {
  if (s.correct_count >= s.word_count) return '완벽해요!'
  if (s.correct_count >= s.word_count * 0.6) return '잘했어요!'
  return '끝까지 했어요!'
}

function Stat({ icon, label, value }) {
  return (
    <div className="flex flex-col items-center gap-0.5 rounded-2xl border-2 border-hv-line bg-white px-1 py-2">
      <HvArt group="icons" name={icon} className="h-8 w-8 !bg-transparent" />
      <p className="font-hv text-[22px] leading-none text-hv-ink">{value}</p>
      <p className="text-[12px] leading-none text-hv-ink-2">{label}</p>
    </div>
  )
}

/** 결과 — 스티커 → 보상이 레벨 카드로 날아감 → 도착 통통 → 점수 카운트업·진행바 → [계속] */
export default function ResultView({ result, onContinue }) {
  const { summary: s, level, gem, mode } = result
  const { before, after } = level
  const gained = level.score_gained
  const from = useRef(null)
  const to = useRef(null)
  const [fly, setFly] = useState(null)
  const [hits, setHits] = useState(0)
  const [arrived, setArrived] = useState(false)
  const [filled, setFilled] = useState(false) // 레벨업: 바를 다 채운 뒤 새 레벨 바로 넘어간다

  useEffect(() => {
    feel.reward()
    const t = setTimeout(() => {
      if (gained > 0 && from.current && to.current) setFly({ from: center(from.current), to: center(to.current) })
      else setArrived(true)
    }, 700)
    return () => clearTimeout(t)
  }, [gained])

  useEffect(() => {
    if (!arrived || !level.leveled_up) return undefined
    const t = setTimeout(() => { setFilled(true); feel.levelup() }, 500)
    return () => clearTimeout(t)
  }, [arrived, level.leveled_up])

  const shownScore = useCountUp(arrived ? after.score : before.score, { from: before.score, duration: 600 })
  const shownLv = level.leveled_up && !filled ? before : after
  const progress = !arrived ? before.progress : level.leveled_up && !filled ? 1 : after.progress

  return (
    <div className="mx-auto flex h-full w-full max-w-[600px] flex-col px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(2.5rem,env(safe-area-inset-top))]">
      <div className="flex min-h-0 flex-1 flex-col justify-center gap-3 overflow-y-auto">
        <div ref={from}><HvEffect name="sticker" text={headline(s)} /></div>
        <HvArt group="hey_b" name="cheer" className="mx-auto h-[150px] w-[150px] shrink-0 !bg-transparent" />

        <div className="grid grid-cols-3 gap-2.5">
          <Stat icon="check" label="한 번에 맞힘" value={`${s.correct_count}/${s.word_count}`} />
          <Stat icon="flame" label="최고 연속" value={s.best_run} />
          {mode === 'plant'
            ? <Stat icon="seed" label="심은 씨앗" value={s.planted} />
            : <Stat icon="drop" label="물 준 단어" value={s.watered} />}
        </div>

        <motion.div key={hits} {...(hits ? bounceArrive : {})}>
          <Card tone="lilac" className="px-4 py-3">
            <div className="flex items-center gap-3">
              <div ref={to}><HvArt group="icons" name="level" className="h-12 w-12 !bg-transparent" /></div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-hv text-[20px] leading-tight text-hv-ink">Lv.{shownLv.lv} {shownLv.name}</p>
                <p className="font-hv text-[15px] text-hv-ink-2">
                  레벨 점수 {shownScore}{shownLv.next_threshold ? ` / ${shownLv.next_threshold}` : ''}
                </p>
              </div>
              {arrived && gained > 0 && <span className="rounded-full bg-white px-3 py-1 font-hv text-[18px] text-hv-pink-edge">+{gained}</span>}
            </div>
            <ProgressBar key={shownLv.lv} value={progress || 0} height="h-4" className="mt-2.5" />
          </Card>
        </motion.div>

        {filled && <HvEffect name="levelup" />}

        <div className="flex flex-wrap justify-center gap-2 font-hv text-[14px] text-hv-ink">
          {gem.after > gem.before && (
            <span className="flex items-center gap-1 rounded-full bg-white px-3 py-1"><HvArt group="icons" name="gem" className="h-5 w-5 !bg-transparent" />보석 +{gem.after - gem.before}</span>
          )}
          {result.daily_mission_complete && <span className="rounded-full bg-white px-3 py-1">오늘 미션 완료</span>}
          {(result.achievements || []).map((a) => (
            <span key={`${a.name}-${a.level}`} className="rounded-full bg-white px-3 py-1">업적 {a.name} Lv.{a.level}</span>
          ))}
        </div>
      </div>

      <Button size="lg" block onClick={onContinue}>계속</Button>

      {fly && (
        <FlyToTarget from={fly.from} to={fly.to} count={Math.min(Math.max(gained, 1), 5)}
          onArrive={() => { setHits((n) => n + 1); setArrived(true); feel.reward() }}
          onDone={() => setFly(null)}>
          <HvArt group="icons" name="sprout" className="h-10 w-10 !bg-transparent" />
        </FlyToTarget>
      )}
    </div>
  )
}
