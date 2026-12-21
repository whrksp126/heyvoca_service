import { HvArt } from '../../components'
import { LOGO_OUTLINE } from './text'

/** 말풍선 — 히어로 위 응원 한 줄 */
function Bubble({ text }) {
  return (
    <div className="relative mb-2 max-w-[260px] rounded-2xl border-2 border-hv-line bg-white px-4 py-2 text-center font-hv text-[16px] leading-snug text-hv-ink shadow-[0_3px_0_#F0C9DD]">
      {text}
      <span className="absolute -bottom-[7px] left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 border-b-2 border-r-2 border-hv-line bg-white" />
    </div>
  )
}

/**
 * 중앙 히어로 — hey_b.hero(명판에 팔 걸친 헤이) 위 명판 영역에 로고 글자를 얹는다.
 * 클리어 상태면 cheer 포즈로 바꾸고 로고는 아래에 따로 둔다.
 */
export default function Hero({ cheerText, cleared }) {
  return (
    <div className="flex flex-col items-center">
      <Bubble text={cheerText} />
      {cleared ? (
        <>
          <HvArt group="hey_b" name="cheer" className="h-[180px] w-[180px]" />
          <p className={`-mt-1 font-hv text-[40px] leading-none ${LOGO_OUTLINE}`}><span className="text-hv-pink-edge">Hey</span><span className="text-[var(--c-4FAE5D,#4FAE5D)]">Voca</span></p>
        </>
      ) : (
        <div className="relative">
          <HvArt group="hey_b" name="hero" className="h-[196px] w-[222px]" />
          {/* 명판 자리(그림 아래쪽) 위 로고 글자 */}
          <p className={`pointer-events-none absolute inset-x-0 bottom-[9%] text-center font-hv text-[34px] leading-none ${LOGO_OUTLINE}`}>
            <span className="text-hv-pink-edge">Hey</span><span className="text-[var(--c-4FAE5D,#4FAE5D)]">Voca</span>
          </p>
        </div>
      )}
    </div>
  )
}
