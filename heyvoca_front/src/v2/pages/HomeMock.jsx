import { Carrot, Plant, Check, Fire } from '@phosphor-icons/react'
import { Button, IconButton, Card, StampBadge, HvArt, getArtUrl } from '../components'

const MOCK_ME = {
  user: { id: 0, nickname: '헤이', profile_image: null },
  gem_cnt: 0,
  level: { lv: 4, name: '기억 지킴이', score: 0, next_threshold: 1, progress: 0 },
}

/** 프로필 액자 — 그림(deco.profile_frame)이 있으면 위에 얹고, 없으면 테두리 있는 정사각 자리표시. */
function ProfileFrame({ me, onClick }) {
  const frame = getArtUrl('deco', 'profile_frame')
  const img = me.user?.profile_image
  return (
    <IconButton label="프로필" onClick={onClick} className="!h-[62px] !w-[62px] !rounded-[18px] !p-0">
      <span className="absolute inset-[3px] overflow-hidden rounded-[14px] bg-hv-sheet">
        {img ? (
          <img src={img} alt="" draggable={false} className="h-full w-full object-cover" />
        ) : (
          <HvArt group="hey" name="base" className="h-full w-full origin-[50%_30%] translate-y-[10%] scale-[1.4] !rounded-none object-cover object-center" />
        )}
      </span>
      {frame ? (
        <img src={frame} alt="" draggable={false} className="pointer-events-none absolute -inset-1.5 h-[74px] w-[74px] max-w-none" />
      ) : (
        <span className="pointer-events-none absolute inset-0 rounded-[18px] border-[3px] border-hv-pink-edge/70" />
      )}
    </IconButton>
  )
}

/**
 * 홈 화면 — G009 구조. frame=true 면 375×812 고정 프레임(캡처·미리보기), 아니면 실제 화면(반응형).
 * me 가 없으면 목업값을 쓴다.
 */
export default function HomeMock({ me = MOCK_ME, frame = true, onProfile, onShop, onDict, onSettings }) {
  const lv = me.level || MOCK_ME.level
  const wrap = frame
    ? 'hv-root h-[812px] w-[375px] shrink-0 overflow-hidden pt-12'
    : 'mx-auto min-h-full w-full max-w-[600px] pt-[max(3rem,env(safe-area-inset-top))]'
  return (
    <div className={`relative flex flex-col px-5 pb-6 font-hv ${wrap}`}>
      {/* 헤더: 좌 프로필 액자 / 우 [상점][사전][설정] */}
      <div className="flex items-start justify-between">
        <div className="flex flex-col items-center gap-1.5">
          <ProfileFrame me={me} onClick={onProfile} />
          <span className="max-w-[80px] truncate text-[13px] text-hv-ink-2">{me.user?.nickname || ' '}</span>
        </div>
        <div className="flex items-center gap-2 pt-1">
          <IconButton label="상점" size="lg" onClick={onShop}><HvArt group="icons" name="shop" className="h-8 w-8 !rounded-lg" /></IconButton>
          <IconButton label="사전" size="lg" onClick={onDict}><HvArt group="icons" name="dict" className="h-8 w-8 !rounded-lg" /></IconButton>
          <IconButton label="설정" size="lg" onClick={onSettings}><HvArt group="icons" name="settings" className="h-8 w-8 !rounded-lg" /></IconButton>
        </div>
      </div>

      {/* 카드 영역 */}
      <div className="mt-4 grid grid-cols-[1.12fr_1fr] gap-3">
        <Card tone="pink" className="flex flex-col p-3.5">
          <p className="font-hv text-[18px] leading-tight text-hv-ink">오늘 미션</p>
          <div className="mt-2 flex items-center gap-1.5 text-[15px] text-hv-ink-2">
            <span className="whitespace-nowrap rounded-full bg-white/70 px-2 py-0.5"><HvArt group="icons" name="drop" className="mr-0.5 inline-block h-4 w-4 align-[-3px] !rounded" />복습 <b className="font-hv text-hv-carrot">6</b></span>
            <span className="whitespace-nowrap rounded-full bg-white/70 px-2 py-0.5"><HvArt group="icons" name="sprout" className="mr-0.5 inline-block h-4 w-4 align-[-3px] !rounded" />신규 <b className="font-hv text-hv-carrot">5</b></span>
          </div>
          <div className="mt-3"><Button size="sm" variant="secondary" block>시작</Button></div>
        </Card>
        <div className="flex flex-col gap-3">
          <Card tone="peach" className="flex items-center gap-2 px-3 py-3">
            <Carrot size={30} weight="fill" className="text-hv-carrot" />
            <span className="flex-1 font-hv text-[16px] leading-tight text-hv-ink">5일 연속</span>
            <Check size={20} weight="bold" className="text-hv-good" />
          </Card>
          <Card tone="lilac" className="flex items-center gap-2 px-2.5 py-2">
            <StampBadge level={lv.lv} size={52} />
            <div className="leading-tight">
              <p className="text-[12px] text-hv-ink-2">레벨</p>
              <p className="font-hv text-[15px] text-hv-ink">{lv.name}</p>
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
