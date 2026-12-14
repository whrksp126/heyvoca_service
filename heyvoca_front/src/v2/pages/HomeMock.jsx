import { MagnifyingGlass, GearSix, Carrot, Plant, Check, Fire } from '@phosphor-icons/react'
import { Button, IconButton, Card, Badge, StampBadge, HvArt } from '../components'

/** G009 구조의 홈 목업 — 정적 데이터. 375×812 프레임 안에서 쓴다. */
export default function HomeMock() {
  return (
    <div className="hv-root relative flex h-[812px] w-[375px] shrink-0 flex-col overflow-hidden px-5 pb-6 pt-12 font-hv">
      {/* 상단: 아바타 + 아이콘 버튼 */}
      <div className="flex items-start justify-between">
        <div className="h-[58px] w-[58px] overflow-hidden rounded-[16px] border-2 border-hv-line bg-hv-sheet shadow-[0_3px_0_#F0C9DD]">
          <HvArt group="hey" name="base" className="h-full w-full origin-[50%_30%] translate-y-[10%] scale-[1.4] !rounded-none object-cover object-center" />
        </div>
        <div className="flex items-center gap-2 pt-1">
          <IconButton label="보석" badge={<Badge label="12" className="!right-[-6px] !top-[-6px]" />}>
            <HvArt group="icons" name="gem" className="h-7 w-7 !rounded-lg" />
          </IconButton>
          <IconButton label="검색"><MagnifyingGlass size={22} weight="bold" /></IconButton>
          <IconButton label="설정"><GearSix size={22} weight="bold" /></IconButton>
        </div>
      </div>

      {/* 카드 영역 */}
      <div className="mt-5 grid grid-cols-[1.12fr_1fr] gap-3">
        <Card tone="pink" className="flex flex-col p-3.5">
          <p className="font-hv text-[18px] leading-tight text-hv-ink">오늘 미션</p>
          <div className="mt-2 flex items-center gap-1.5 text-[15px] text-hv-ink-2">
            <span className="whitespace-nowrap rounded-full bg-white/70 px-2 py-0.5"><HvArt group="icons" name="drop" className="mr-0.5 inline-block h-4 w-4 align-[-3px] !rounded" />복습 <b className="font-hv text-hv-carrot">6</b></span>
            <span className="whitespace-nowrap rounded-full bg-white/70 px-2 py-0.5"><HvArt group="icons" name="sprout" className="mr-0.5 inline-block h-4 w-4 align-[-3px] !rounded" />신규 <b className="font-hv text-hv-carrot">5</b></span>
          </div>
          <div className="mt-3">
            <Button size="sm" variant="secondary" block>시작</Button>
          </div>
        </Card>
        <div className="flex flex-col gap-3">
          <Card tone="peach" className="flex items-center gap-2 px-3 py-3">
            <Carrot size={30} weight="fill" className="text-hv-carrot" />
            <span className="flex-1 font-hv text-[16px] leading-tight text-hv-ink">5일 연속</span>
            <Check size={20} weight="bold" className="text-hv-good" />
          </Card>
          <Card tone="lilac" className="flex items-center gap-2 px-2.5 py-2">
            <StampBadge level={4} size={52} />
            <div className="leading-tight">
              <p className="text-[12px] text-hv-ink-2">레벨</p>
              <p className="font-hv text-[15px] text-hv-ink">기억 지킴이</p>
            </div>
          </Card>
        </div>
      </div>

      {/* 히어로 자리 */}
      <div className="flex flex-1 flex-col items-center justify-center">
        <HvArt group="hey" name="base" className="h-[250px] w-[250px]" />
        <p className="-mt-1 font-hv text-[34px] leading-none text-hv-pink-edge [text-shadow:0_3px_0_#fff,0_-3px_0_#fff,3px_0_0_#fff,-3px_0_0_#fff,0_5px_0_rgba(107,63,85,.25)]">
          Hey<span className="text-hv-carrot">Voca</span>
        </p>
      </div>

      {/* 하단 CTA 2개 */}
      <div className="flex flex-col gap-3.5">
        <Button size="lg" block icon={<Fire size={22} weight="fill" />}>복습 6개 시작</Button>
        <Button size="lg" variant="secondary" block icon={<Plant size={22} weight="bold" className="text-hv-icon" />}>새 단어 5개 심기</Button>
      </div>
    </div>
  )
}
