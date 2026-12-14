// v2 효과음 — Web Audio 합성 임시본 (P9 전에 무료 음원으로 교체 예정).
// 성격은 MOTION §7: 모든 탭 = 같은 '톡' 하나 / 좋은 일 = 밝은 고음(반짝·3음). 토스트·툴팁 전용 소리 없음.
import { getCtx, tone } from './audioCtx'
import { getSettings } from './settings'

const MASTER = 0.9
let master = null
function out() {
  const c = getCtx()
  if (!c) return null
  if (!master) {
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

// 도레미솔라 펜타토닉 (C6 근처의 밝은 음역)
const NOTE = { C5: 523.25, D5: 587.33, E5: 659.25, G5: 783.99, A5: 880, C6: 1046.5, D6: 1174.66, E6: 1318.51, G6: 1567.98, A6: 1760, C7: 2093 }

export const sfx = {
  /** 모든 버튼·탭·토글 공통 '톡' — 약 700Hz 중심, 짧고 낮은 음량. */
  tap() {
    play((o) => {
      tone(o, { freq: 820, slideTo: 560, dur: 0.07, type: 'sine', gain: 0.28 })
      tone(o, { freq: 1400, dur: 0.025, type: 'triangle', gain: 0.05 })
    })
  },
  /** 정답 — 밝은 짧은 2음 챠임. */
  correct() {
    play((o) => {
      tone(o, { freq: NOTE.E6, dur: 0.16, type: 'triangle', gain: 0.2 })
      tone(o, { freq: NOTE.A6, start: 0.07, dur: 0.26, type: 'triangle', gain: 0.2 })
      tone(o, { freq: NOTE.C7, start: 0.07, dur: 0.2, type: 'sine', gain: 0.06 })
    })
  },
  /** 오답 — 낮고 둥근 두 번 '뿌-웅'. 거칠지 않게. */
  wrong() {
    play((o) => {
      tone(o, { freq: 300, slideTo: 220, dur: 0.16, type: 'sine', gain: 0.3 })
      tone(o, { freq: 240, slideTo: 170, start: 0.14, dur: 0.24, type: 'sine', gain: 0.3 })
    })
  },
  /** 콤보 — 단계(1~)가 오를수록 음높이가 올라가는 3음 상승. */
  combo(level = 1) {
    const step = Math.min(Math.max(level, 1), 10) - 1
    const base = 560 * Math.pow(2, step / 12 * 1.4)
    play((o) => {
      ;[1, 1.26, 1.5].forEach((m, i) => {
        tone(o, { freq: base * m, start: i * 0.07, dur: 0.2, type: 'triangle', gain: 0.2 })
        tone(o, { freq: base * m * 2, start: i * 0.07, dur: 0.12, type: 'sine', gain: 0.05 })
      })
    })
  },
  /** 보상 도착 — 짧은 반짝. */
  reward() {
    play((o) => {
      tone(o, { freq: NOTE.G6, dur: 0.14, type: 'sine', gain: 0.18 })
      tone(o, { freq: NOTE.C7, start: 0.06, dur: 0.22, type: 'sine', gain: 0.16 })
      tone(o, { freq: 3136, start: 0.1, dur: 0.12, type: 'sine', gain: 0.05 })
    })
  },
  /** 레벨업 — 4음 상승 팡파레. */
  levelup() {
    play((o) => {
      ;[NOTE.C6, NOTE.E6, NOTE.G6, NOTE.C7].forEach((f, i) => {
        tone(o, { freq: f, start: i * 0.11, dur: i === 3 ? 0.6 : 0.2, type: 'triangle', gain: 0.22 })
      })
      tone(o, { freq: NOTE.G5, start: 0.33, dur: 0.6, type: 'sine', gain: 0.1 })
      tone(o, { freq: NOTE.C7 * 1.5, start: 0.44, dur: 0.3, type: 'sine', gain: 0.05 })
    })
  },
  /** 모달 열림 — 아주 작은 '퐁'(원칙상 전용 소리는 없는 쪽이라 가장 약하게). */
  modalOpen() {
    play((o) => {
      tone(o, { freq: 420, slideTo: 620, dur: 0.09, type: 'sine', gain: 0.1 })
    })
  },
}

/** 첫 사용자 제스처에서 호출해 오디오를 깨운다. */
export function unlockAudio() {
  getCtx()
}
