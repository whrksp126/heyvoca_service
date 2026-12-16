// 손맛 한 번에 쓰기 — 이벤트 하나가 소리 + 진동을 같이 낸다.
import { sfx, unlockAudio } from './sfx'
import { vibe } from './haptics'

export { sfx, unlockAudio, vibe }
export { bgm } from './bgm'
export { useFeelSettings, setSetting, getSettings } from './settings'
export * from './motion'

export const feel = {
  tap: () => { sfx.tap(); vibe.tap() },
  correct: () => { sfx.correct(); vibe.correct() },
  wrong: () => { sfx.wrong(); vibe.wrong() },
  combo: (level) => { sfx.combo(level); vibe.combo(level) },
  reward: () => { sfx.reward(); vibe.reward() },
  levelup: () => { sfx.levelup(); vibe.levelup() },
  modalOpen: () => { sfx.modalOpen() },
  pick: () => { sfx.pick(); vibe.tap() },
  place: (n) => { sfx.place(n); vibe.tap() },
  fanfare: () => { sfx.fanfare(); vibe.burst() },
  pop: () => { sfx.pop() },
  match: () => { sfx.match(); vibe.correct() },
}
