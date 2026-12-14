import { useEffect } from 'react'
import { Button, HvArt, getArtUrl } from '../../components'
import { feel } from '../../lib/feel'
import { BIG_OUTLINE } from '../home/text'

const DAY = ['일', '월', '화', '수', '목', '금', '토']

/** 장식 그림 — 파일이 없으면 아무것도 그리지 않는다(자리표시도 없음). */
function Deco({ name, className }) {
  return getArtUrl('deco', name) ? <HvArt group="deco" name={name} className={`!bg-transparent ${className}`} /> : null
}

/**
 * 연속 학습 — streak.show_screen 일 때만. 7일 단위 이정표 날은 선물상자를 **표시만** 한다(지급·지급 문구 없음).
 */
export default function StreakView({ streak, onContinue }) {
  useEffect(() => { feel.reward() }, [])
  const [y, m, d] = streak.week_end.split('-').map(Number)
  const cells = streak.week.map((done, i) => {
    const date = new Date(y, m - 1, d - (6 - i))
    const dayNo = streak.days - (6 - i) // 이어지는 구간에서 몇 번째 날인지
    return { done: !!done, today: i === 6, label: DAY[date.getDay()], gift: !!done && dayNo > 0 && dayNo % 7 === 0 }
  })

  return (
    <div className="mx-auto flex h-full w-full max-w-[600px] flex-col px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(2.5rem,env(safe-area-inset-top))]">
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto">
        {/* 밭 장면: 뒤 화분 상자 + 헤이, 앞 좌우에 표지판·우체통 */}
        <div className="relative h-[230px] w-full max-w-[335px] shrink-0">
          <HvArt group="hey_b" name="wave" className="absolute left-1/2 top-0 h-[150px] w-[150px] -translate-x-1/2 !bg-transparent" />
          <Deco name="planter" className="absolute left-1/2 top-[96px] h-[110px] w-[230px] -translate-x-1/2" />
          <div className="absolute bottom-0 left-0 h-[84px] w-[104px]">
            <Deco name="sign" className="h-full w-full" />
            {getArtUrl('deco', 'sign') && (
              <p className="absolute inset-x-0 top-[28%] text-center font-hv text-[13px] leading-tight text-hv-ink">여기는<br />보카 농장</p>
            )}
          </div>
          <Deco name="mailbox" className="absolute bottom-0 right-0 h-[96px] w-[74px]" />
        </div>

        <p className="mt-4 flex items-end gap-1.5">
          <span className={`font-hv text-[76px] leading-none ${BIG_OUTLINE}`}>{streak.days}</span>
          <span className="pb-1.5 font-hv text-[28px] leading-none text-hv-ink">일 연속</span>
        </p>
        <p className="mt-2 font-hv text-[17px] text-hv-ink">보카 밭을 꾸준히 가꾸고 있어요!</p>
        <p className="mt-3 rounded-full border-2 border-hv-line bg-white px-6 py-1.5 font-hv text-[16px] text-hv-ink">최고 기록 {streak.best}일</p>

        <ol className="mt-5 grid w-full grid-cols-7 gap-1">
          {cells.map((c, i) => (
            <li key={i} className="flex flex-col items-center gap-1.5">
              <span className={`font-hv text-[14px] ${c.today ? 'text-hv-pink-edge' : 'text-hv-ink-2'}`}>{c.label}</span>
              {c.gift && getArtUrl('deco', 'gift') ? (
                <Deco name="gift" className="h-11 w-11" />
              ) : (
                <span className={`flex h-11 w-11 items-center justify-center rounded-full border-2 ${c.done ? 'border-hv-good bg-hv-mint-card' : 'border-hv-line bg-white'}`}>
                  {c.done && <HvArt group="icons" name="check" className="h-7 w-7 !bg-transparent" />}
                </span>
              )}
            </li>
          ))}
        </ol>
      </div>
      <Button size="lg" block onClick={onContinue} className="mt-3">계속하기</Button>
    </div>
  )
}
