import { Button, Card, HvArt, ProgressBar } from '../../components'
import { TITLE_OUTLINE, BIG_OUTLINE } from './text'

const stop = (e) => e.stopPropagation()

/** 오늘 미션(좌 큰 카드) — 상단 가랜드+화환, 큰 수치, 진한 알약(남은 수), 흰 알약 [시작] */
export function MissionCard({ today, empty = false, onStart }) {
  const left = Math.max(today.review_due - today.review_done, 0) + Math.max(today.new_target - today.new_done, 0)
  return (
    <Card tone="pink" onClick={empty ? undefined : onStart} className="relative flex h-full flex-col p-3.5 pt-6">
      <HvArt group="deco" name="garland" className="pointer-events-none absolute -top-3 left-1 h-9 w-[78%] !bg-transparent" />
      <HvArt group="deco" name="wreath" className="pointer-events-none absolute -right-3 -top-6 h-16 w-16 !bg-transparent" />
      <div className="flex items-center gap-1.5">
        <HvArt group="icons" name="mission" className="h-7 w-7 shrink-0 !rounded-lg" />
        <p className={`whitespace-nowrap font-hv text-[18px] leading-none ${TITLE_OUTLINE}`}>오늘 미션</p>
      </div>
      <div className="mt-2.5 flex items-end gap-3">
        <div>
          <p className="text-[12px] leading-none text-hv-ink-2">복습</p>
          <p className="font-hv text-[34px] leading-none text-hv-ink">{today.review_due}</p>
        </div>
        <span className="pb-1 font-hv text-[20px] text-hv-ink-2">·</span>
        <div>
          <p className="text-[12px] leading-none text-hv-ink-2">새 단어</p>
          <p className="font-hv text-[34px] leading-none text-hv-ink">{today.new_target}</p>
        </div>
      </div>
      <div className="mt-2.5 flex h-8 items-center justify-center gap-1.5 rounded-full bg-hv-pink-edge/40 font-hv text-[15px] text-hv-ink">
        <HvArt group="icons" name="clock" className="h-5 w-5 !rounded" />
        {today.cleared ? '클리어!' : empty ? '단어가 없어요' : `남은 ${left}개`}
      </div>
      {/* 안쪽 버튼은 버튼만 눌린다(카드로 이벤트를 올리지 않는다) */}
      {!empty && (
        <div className="mt-auto pt-3" onPointerDown={stop} onPointerUp={stop} onClick={stop}>
          <Button size="sm" variant="secondary" block onClick={onStart} className="!bg-white !text-hv-ink">시작</Button>
        </div>
      )}
    </Card>
  )
}

/** 연속 학습(우상) — 작은 라벨 + 큰 그림 + 큰 "N일" + 체크, 아래 최근 7일 점(오늘이 마지막 칸, 테두리 강조) */
export function StreakCard({ streak, onClick }) {
  const week = Array.isArray(streak.week) ? streak.week.slice(-7) : []
  const done = (d) => (d && typeof d === 'object' ? !!(d.studied ?? d.done) : !!d)
  return (
    <Card tone="peach" onClick={onClick} className="flex h-full flex-col justify-center gap-1 px-2.5 py-2">
      <p className="text-[12px] leading-none text-hv-ink-2">연속 학습</p>
      <div className="flex items-center gap-1.5">
        <HvArt group="icons" name="streak" className="h-11 w-11 shrink-0 !rounded-xl" />
        <p className={`min-w-0 flex-1 text-center font-hv text-[28px] leading-none ${BIG_OUTLINE}`}>{streak.days}일</p>
        {streak.studied_today && <HvArt group="icons" name="check" className="h-6 w-6 shrink-0 !rounded-lg" />}
      </div>
      <div className="flex items-center justify-between px-1">
        {Array.from({ length: 7 }, (_, i) => {
          const last = i === 6
          return (
            <span key={i} className={`h-3 w-3 rounded-full border-2 ${done(week[i]) ? 'border-hv-carrot bg-hv-carrot' : 'border-hv-outline/30 bg-white/70'} ${last ? '!border-hv-outline ring-2 ring-white' : ''}`} />
          )
        })}
      </div>
    </Card>
  )
}

/** 내 레벨(우하) — 도장 옆 큰 "Lv.N"(굵은 외곽선), 별칭, ProgressBar. 누르면 리포트(P5). */
export function LevelCard({ level, onClick }) {
  return (
    <Card tone="lilac" onClick={onClick} className="flex h-full flex-col justify-center gap-1.5 px-2.5 py-2.5">
      <div className="flex items-center gap-2">
        <HvArt group="icons" name="level" className="h-11 w-11 shrink-0 !rounded-xl" />
        <div className="min-w-0 flex-1 leading-tight">
          <p className={`font-hv text-[26px] leading-none ${BIG_OUTLINE}`}>Lv.{level.lv}</p>
          <p className="mt-1 truncate font-hv text-[15px] text-hv-ink">{level.name}</p>
        </div>
      </div>
      <ProgressBar value={level.progress || 0} height="h-3.5" />
    </Card>
  )
}
