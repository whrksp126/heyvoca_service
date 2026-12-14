import { Button, Card, HvArt } from '../../components'
import { CTA_OUTLINE } from './text'

/** 하단 CTA — 주 버튼(큰 핑크 젤리, 폭 ~80%) + 보조(민트 카드형: 씨앗 + 이름 + 흰 알약). */
export default function BottomCtas({ today, empty = false, onReview, onNew }) {
  const reviewLeft = Math.max(today.review_due - today.review_done, 0)
  const newLeft = Math.max(today.new_target - today.new_done, 0)
  const newIsMain = reviewLeft === 0 && !today.cleared

  if (empty) {
    return (
      <Card tone="mint" className="px-4 py-4 text-center">
        <p className="font-hv text-[18px] text-hv-ink">아직 심을 단어가 없어요</p>
        <p className="mt-1 text-[13px] text-hv-ink-2">단어장 화면은 아직 준비 중이에요</p>
      </Card>
    )
  }

  return (
    <div className="flex flex-col items-center gap-3.5">
      {today.cleared ? (
        <Button size="lg" variant="good" onClick={onReview} className="w-[80%]">
          <span className={`text-[22px] ${CTA_OUTLINE.replace('--hv-pink-base', '--hv-good-base')}`}>오늘 클리어!</span>
        </Button>
      ) : (
        <Button size="lg" onClick={newIsMain ? onNew : onReview} className="w-[80%]">
          <span className={`text-[22px] ${CTA_OUTLINE}`}>{newIsMain ? `새 단어 심기 ${newLeft}개` : `오늘 복습 ${reviewLeft}개`}</span>
        </Button>
      )}
      {!newIsMain && (
        <Card tone="mint" onClick={onNew} className="flex h-[64px] w-[88%] items-center gap-3 px-4">
          <HvArt group="icons" name="seed" className="h-10 w-10 shrink-0 !rounded-xl" />
          <span className="flex-1 font-hv text-[18px] text-hv-ink">새 단어 심기</span>
          <span className="rounded-full bg-white px-4 py-1.5 font-hv text-[16px] text-hv-ink shadow-[0_2px_0_rgba(0,0,0,.06)]">{newLeft}개</span>
        </Card>
      )}
    </div>
  )
}
