// v2 진동 — 기존 브릿지(src/lib/feel/haptics.js)의 haptic(kind) 를 이벤트 이름으로 매핑한다 (MOTION §8).
import { haptic } from '../../../lib/feel/haptics'
import { getSettings } from './settings'

const later = (fn, ms) => setTimeout(fn, ms)

function fire(kind) {
  if (!getSettings().vibe) return
  haptic(kind)
}

export const vibe = {
  /** 모든 탭(톡과 동시) — light */
  tap: () => fire('light'),
  /** 가상 키보드 키 — 기본 키보드처럼 누를 때마다 또렷한 '톡'(가장 약한 tick 은 기기에 따라 거의 안 느껴진다) */
  key: () => fire('medium'),
  /** 정답 1회 — medium 1회 */
  correct: () => fire('medium'),
  /** 오답·X — light 2회 짧게 */
  wrong: () => { fire('light'); later(() => fire('light'), 90) },
  /** 콤보 단어 — 3~7 medium, 8~10 heavy */
  combo: (level = 3) => fire(level >= 8 ? 'heavy' : 'medium'),
  /** 보상 도착 — light, 아이템마다 */
  reward: () => fire('light'),
  /** 거대 보상 터짐 / 완벽해요 — heavy → success */
  burst: () => { fire('heavy'); later(() => fire('success'), 140) },
  /** 체크 도장 — medium 1회 */
  stamp: () => fire('medium'),
  /** 레벨업 — heavy → success */
  levelup: () => { fire('heavy'); later(() => fire('success'), 140) },
}
