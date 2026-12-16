// v2 효과음 — Web Audio 합성 임시본 (P9 전에 무료 음원으로 교체 예정).
// 성격은 MOTION §7: 모든 탭 = 같은 '톡' 하나 / 좋은 일 = 밝은 고음(반짝·3음). 토스트·툴팁 전용 소리 없음.
import { getCtx, tone } from './audioCtx'
import { getSettings } from './settings'
import { playSample, preloadSamples } from './samples'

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
// 샘플 위에 얹는 아주 짧은 고음 반짝(정답을 더 상큼하게)
function sparkle(o) {
  tone(o, { freq: 2637, start: 0.04, dur: 0.09, type: 'sine', gain: 0.05 })
  tone(o, { freq: 3520, start: 0.09, dur: 0.12, type: 'sine', gain: 0.045 })
  return true
}

const NOTE = { C5: 523.25, D5: 587.33, E5: 659.25, G5: 783.99, A5: 880, C6: 1046.5, D6: 1174.66, E6: 1318.51, G6: 1567.98, A6: 1760, C7: 2093 }

export const sfx = {
  /** 모든 버튼·탭·토글 공통 '톡' — 약 700Hz 중심, 짧고 낮은 음량. */
  tap() {
    play((o) => {
      if (playSample(o, 'tap', { gain: 0.9 })) return
      tone(o, { freq: 820, slideTo: 560, dur: 0.07, type: 'sine', gain: 0.28 })
      tone(o, { freq: 1400, dur: 0.025, type: 'triangle', gain: 0.05 })
    })
  },
  /** 정답 — 밝은 짧은 2음 챠임. */
  correct() {
    play((o) => {
      if (playSample(o, 'correct', { gain: 1.1 }) && sparkle(o)) return
      tone(o, { freq: NOTE.E6, dur: 0.16, type: 'triangle', gain: 0.2 })
      tone(o, { freq: NOTE.A6, start: 0.07, dur: 0.26, type: 'triangle', gain: 0.2 })
      tone(o, { freq: NOTE.C7, start: 0.07, dur: 0.2, type: 'sine', gain: 0.06 })
    })
  },
  /** 오답 — 낮고 둥근 두 번 '뿌-웅'. 거칠지 않게. */
  wrong() {
    play((o) => {
      if (playSample(o, 'wrong', { gain: 0.9 })) return
      tone(o, { freq: 300, slideTo: 220, dur: 0.16, type: 'sine', gain: 0.3 })
      tone(o, { freq: 240, slideTo: 170, start: 0.14, dur: 0.24, type: 'sine', gain: 0.3 })
    })
  },
  /** 콤보 — 단계(1~)가 오를수록 음높이가 올라가는 3음 상승. */
  combo(level = 1) {
    const step = Math.min(Math.max(level, 1), 10) - 1
    const base = 560 * Math.pow(2, step / 12 * 1.4)
    play((o) => {
      if (playSample(o, 'combo', { gain: 1.05, rate: Math.pow(2, (Math.min(Math.max(level, 3), 8) - 3) * 2 / 12) })) return
      ;[1, 1.26, 1.5].forEach((m, i) => {
        tone(o, { freq: base * m, start: i * 0.07, dur: 0.2, type: 'triangle', gain: 0.2 })
        tone(o, { freq: base * m * 2, start: i * 0.07, dur: 0.12, type: 'sine', gain: 0.05 })
      })
    })
  },
  /** 보상 도착 — 짧은 반짝. */
  reward() {
    play((o) => {
      if (playSample(o, 'bonus', { gain: 1 })) return
      tone(o, { freq: NOTE.G6, dur: 0.14, type: 'sine', gain: 0.18 })
      tone(o, { freq: NOTE.C7, start: 0.06, dur: 0.22, type: 'sine', gain: 0.16 })
      tone(o, { freq: 3136, start: 0.1, dur: 0.12, type: 'sine', gain: 0.05 })
    })
  },
  /** 레벨업 — 4음 상승 팡파레. */
  levelup() {
    play((o) => {
      if (playSample(o, 'xpUp', { gain: 1 })) return
      ;[NOTE.C6, NOTE.E6, NOTE.G6, NOTE.C7].forEach((f, i) => {
        tone(o, { freq: f, start: i * 0.11, dur: i === 3 ? 0.6 : 0.2, type: 'triangle', gain: 0.22 })
      })
      tone(o, { freq: NOTE.G5, start: 0.33, dur: 0.6, type: 'sine', gain: 0.1 })
      tone(o, { freq: NOTE.C7 * 1.5, start: 0.44, dur: 0.3, type: 'sine', gain: 0.05 })
    })
  },
  /** 보기 고름 — 탭보다 살짝 높은 '똑'(좋은 일은 아니라 밝은 화음은 쓰지 않는다). */
  pick() {
    play((o) => {
      if (playSample(o, 'select', { gain: 1 })) return
      tone(o, { freq: 980, slideTo: 760, dur: 0.06, type: 'sine', gain: 0.24 })
      tone(o, { freq: 1960, dur: 0.03, type: 'triangle', gain: 0.05 })
    })
  },
  /** 조각 놓기 — 나무 블록 '톡' 느낌, 놓을수록 조금씩 높아진다. */
  place(n = 0) {
    const f = 620 * Math.pow(2, Math.min(n, 8) / 12)
    play((o) => {
      if (playSample(o, 'progress', { gain: 1.1, rate: Math.pow(2, Math.min(n, 8) / 12) })) return
      tone(o, { freq: f, slideTo: f * 0.8, dur: 0.07, type: 'triangle', gain: 0.26 })
      tone(o, { freq: f * 2.5, dur: 0.02, type: 'sine', gain: 0.05 })
    })
  },
  /** 결과 팡파레 — '완벽해요' 배지. 5음 상승 + 받침 화음. */
  fanfare() {
    play((o) => {
      if (playSample(o, 'perfect', { gain: 1.1 }) && playSample(o, 'complete', { gain: 0.8, start: 0.45 })) return
      ;[NOTE.G5, NOTE.C6, NOTE.E6, NOTE.G6, NOTE.C7].forEach((f, i) => {
        tone(o, { freq: f, start: i * 0.09, dur: i === 4 ? 0.75 : 0.18, type: 'triangle', gain: 0.21 })
      })
      tone(o, { freq: NOTE.C6, start: 0.36, dur: 0.8, type: 'sine', gain: 0.1 })
      tone(o, { freq: NOTE.E6, start: 0.36, dur: 0.8, type: 'sine', gain: 0.08 })
      ;[0.5, 0.62, 0.74].forEach((t, i) => tone(o, { freq: 3136 + i * 400, start: t, dur: 0.08, type: 'sine', gain: 0.05 }))
    })
  },
  /** 종이조각 터짐 — 짧은 '퐁' 여러 개. */
  pop() {
    play((o) => {
      tone(o, { freq: 520, slideTo: 1200, dur: 0.1, type: 'sine', gain: 0.2 })
      tone(o, { freq: 2600, start: 0.05, dur: 0.06, type: 'sine', gain: 0.06 })
    })
  },
  /** 카드 맞추기 한 쌍 정답 — 짧고 밝게 */
  match() {
    play((o) => {
      if (playSample(o, 'match', { gain: 1.05 }) && sparkle(o)) return
      tone(o, { freq: NOTE.G6, dur: 0.12, type: 'triangle', gain: 0.2 })
      tone(o, { freq: NOTE.C7, start: 0.06, dur: 0.2, type: 'triangle', gain: 0.18 })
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
  preloadSamples()
}
