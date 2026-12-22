// v2 효과음 — Zapsplat 실제 악기 녹음(마림바·나무 채·하프·종). 출처 표기: 설정 > 정보.
// 상황마다 다른 소리를 쓰되 모두 같은 따뜻한 나무·종 계열로 맞췄다.
import { getCtx, tone } from './audioCtx'
import { getSettings } from './settings'
import { playSample, preloadSamples } from './samples'

const MASTER = 0.9
let master = null
function out() {
  const c = getCtx()
  if (!c) return null
  if (!master || master.context !== c) {
    master = c.createGain()
    master.gain.value = MASTER
    master.connect(c.destination)
  }
  return master
}

function play(fn) {
  if (!getSettings().sfx) return
  const o = out()
  if (o) fn(o)
}

// 샘플 이름은 src/assets/sounds/feel/zap/<이름>.mp3. gain 은 자주 들리는 소리일수록 작게.
// 샘플이 아직 디코드되지 않았을 때만 아주 짧은 합성음으로 대신한다.
function s(name, gain = 1, opt = {}) {
  return (o) => playSample(o, name, { gain, ...opt })
}
function cue(name, gain, fallback) {
  return () => play((o) => { if (!s(name, gain)(o) && fallback) fallback(o) })
}
const softTick = (o) => tone(o, { freq: 700, slideTo: 520, dur: 0.06, type: 'sine', gain: 0.12 })

export const sfx = {
  /** 모든 버튼·탭 — 작은 '뽁'. 가장 자주 들리니 가장 작게. */
  tap: cue('tap', 0.4, softTick),
  /** 탭 바꾸기 — 다른 버튼과 같은 '톡'을 살짝 밝게(같은 집안 소리). */
  tab: () => play((o) => { if (!s('tap', 0.42, { rate: 1.12 })(o)) softTick(o) }),
  /** 정답 — 마림바 '띠링'. */
  correct: cue('correct', 0.95, softTick),
  /** 오답 — 낮고 부드러운 마림바(혼내지 않게). */
  wrong: cue('wrong', 0.85, softTick),
  /**
   * 콤보 — 세기 3~10(화면은 6번째 Nice ~ 10번째 Perfect 다섯 단계, feel.combo 가 늘려 넘긴다). 단계가 오를수록 마림바가 장음계로 한 칸씩 오르고,
   * 위에 소리가 한 겹씩 더해진다: 5~ 나무 채 두 음, 7~ 하프 상행, 9~ 하프 롤 + 퐁퐁.
   */
  combo(level = 3) {
    const k = Math.min(Math.max(level, 3), 10) - 3 // 0..7
    const SCALE = [0, 2, 4, 5, 7, 9, 11, 12]
    play((o) => {
      if (!s('combo', 0.9 + k * 0.03, { rate: Math.pow(2, SCALE[k] / 12) })(o)) softTick(o)
      if (k >= 2) s('match', 0.35 + k * 0.05, { rate: Math.pow(2, SCALE[k] / 12), start: 0.07 })(o)
      if (k >= 4) s('comboMilestone', 0.3 + (k - 4) * 0.12, { start: 0.1, rate: Math.pow(2, (k - 4) / 12) })(o)
      if (k >= 6) { s('perfect', 0.45 + (k - 6) * 0.2, { start: 0.18 })(o); s('confetti', 0.5, { start: 0.3 })(o) }
    })
  },
  /** 콤보 축하 안내 슬라이드 — 하프 상행. */
  comboMilestone: cue('comboMilestone', 1),
  /** 콤보 음성 — 'nice'·'great' … 단계가 오를수록 조금 더 높고 크게(최대 +3반음). */
  comboVoice(name, delay = 0.12, level = 3) {
    const k = Math.min(Math.max(level, 3), 10) - 3
    // 목소리 자체가 단계마다 더 신나게 녹음돼 있어 음높이는 거의 그대로(부자연스러운 변조 없이) — 크기만 조금씩
    play((o) => { playSample(o, `v_${name}`, { gain: 0.8 + k * 0.03, rate: Math.pow(2, (k * 0.12) / 12), start: delay }) })
  },
  /** 보상(보석) 등장 — 맑은 종. */
  reward: cue('gemAppear', 0.9),
  /** 보석이 날아가 개수에 닿음 — 작은 짤랑. */
  gemFly: cue('gemFly', 0.45),
  /** 진행 숫자에 빛 도착 — 아주 작은 '팅'. */
  orbArrive: cue('orbArrive', 0.6),
  /** 레벨업·업적 — 하프 마무리. */
  levelup: cue('achievement', 0.95),
  achievement: cue('achievement', 0.95),
  /** 보기 고름 — 나무 채 '톡'. */
  pick: cue('pick', 0.7, softTick),
  /** 조각 놓기 — 놓을수록 조금씩 높아진다. */
  place(n = 0) {
    play((o) => { if (!s('place', 0.9, { rate: Math.pow(2, Math.min(n, 7) / 12) })(o)) softTick(o) })
  },
  /** 조각 되돌리기 — 낮고 짧게. */
  unplace: cue('unplace', 0.8),
  /** 학습 완료 축하. */
  celebrate: cue('celebrate', 1),
  /** 완벽 — 하프 롤. */
  fanfare: cue('perfect', 1),
  perfect: cue('perfect', 1),
  /** 종이조각·작은 연출 — 짧은 '퐁퐁'. */
  pop: cue('confetti', 0.55),
  /** 카드 맞추기 한 쌍 정답 — 나무 채 두 음. */
  match: cue('match', 1, softTick),
  /** 안내 슬라이드 등장. */
  guide: cue('guide', 0.8),
  /** 시트·모달 열림 — 아주 작게. */
  modalOpen: cue('sheetOpen', 0.22),
  /** 설정 켜기·끄기. */
  toggleOn: cue('toggleOn', 0.7),
  toggleOff: cue('toggleOff', 0.7),
  /** 물 주기 — 물방울 퐁퐁. */
  water: cue('water', 0.8),
  /** 선물 열기. */
  giftOpen: cue('giftOpen', 0.85),
  /** 구매 완료. */
  purchase: cue('purchase', 0.9),
  /** 힌트 사용. */
  hint: cue('hint', 0.8),
  /** 방패로 콤보 지킴. */
  shield: cue('shield', 0.95),
  /** 잠긴 버튼·불가 — 작은 '툭툭'. */
  denied: cue('denied', 0.6),
}

/** 첫 사용자 제스처에서 호출해 오디오를 깨운다. */
export function unlockAudio() {
  getCtx()
  preloadSamples()
}
