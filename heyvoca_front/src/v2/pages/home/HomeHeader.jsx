import { IconButton, HvArt, getArtUrl } from '../../components'

/** 프로필 액자 — 그림(deco.profile_frame)을 얹고, 사진이 없으면 hey_b.avatar. */
function ProfileFrame({ image, onClick }) {
  const frame = getArtUrl('deco', 'profile_frame')
  return (
    <IconButton label="프로필" onClick={onClick} className="!h-[62px] !w-[62px] !rounded-[18px] !p-0">
      <span className="absolute inset-[3px] overflow-hidden rounded-[14px] bg-hv-sheet">
        {image
          ? <img src={image} alt="" draggable={false} className="h-full w-full object-cover" />
          : <HvArt group="hey_b" name="avatar" className="h-full w-full !rounded-none object-cover" />}
      </span>
      {frame
        ? <img src={frame} alt="" draggable={false} className="pointer-events-none absolute -inset-1.5 h-[74px] w-[74px] max-w-none" />
        : <span className="pointer-events-none absolute inset-0 rounded-[18px] border-[3px] border-hv-pink-edge/70" />}
    </IconButton>
  )
}

/** 헤더 — 좌 프로필 액자 + 닉네임 / 우 [상점][사전][설정]. 보석 표시 없음. */
export default function HomeHeader({ nickname, image, onProfile, onShop, onDict, onSettings }) {
  return (
    <div className="flex items-start justify-between">
      <div className="flex flex-col items-center gap-1.5">
        <ProfileFrame image={image} onClick={onProfile} />
        <span className="max-w-[84px] truncate text-[13px] text-hv-ink-2">{nickname || ' '}</span>
      </div>
      <div className="flex items-center gap-2 pt-1">
        <IconButton label="상점" size="lg" onClick={onShop}><HvArt group="icons" name="shop" className="h-8 w-8 !rounded-lg" /></IconButton>
        <IconButton label="사전" size="lg" onClick={onDict}><HvArt group="icons" name="dict" className="h-8 w-8 !rounded-lg" /></IconButton>
        <IconButton label="설정" size="lg" onClick={onSettings}><HvArt group="icons" name="settings" className="h-8 w-8 !rounded-lg" /></IconButton>
      </div>
    </div>
  )
}
