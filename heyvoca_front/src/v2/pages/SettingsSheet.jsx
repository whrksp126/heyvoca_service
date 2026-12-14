import { MusicNotes, SpeakerHigh, Vibrate } from '@phosphor-icons/react'
import { ListRow, Toggle } from '../components'
import { useFeelSettings, setSetting, bgm } from '../lib/feel'

/** 설정 시트(임시) — 음악·효과음·진동. */
export default function SettingsSheet() {
  const s = useFeelSettings()
  return (
    <div className="rounded-2xl border-2 border-hv-line bg-hv-card">
      <ListRow icon={<MusicNotes size={20} weight="bold" />} label="배경 음악"
        right={<Toggle checked={s.music} onChange={(v) => { setSetting('music', v); if (v) bgm.start() }} label="배경 음악" />} />
      <div className="mx-3 h-px bg-hv-line-2" />
      <ListRow icon={<SpeakerHigh size={20} weight="bold" />} label="효과음"
        right={<Toggle checked={s.sfx} onChange={(v) => setSetting('sfx', v)} label="효과음" />} />
      <div className="mx-3 h-px bg-hv-line-2" />
      <ListRow icon={<Vibrate size={20} weight="bold" />} label="진동"
        right={<Toggle checked={s.vibe} onChange={(v) => setSetting('vibe', v)} label="진동" />} />
    </div>
  )
}
