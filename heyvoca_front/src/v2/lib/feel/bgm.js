// v2 BGM — 합성 루프(임시). 싱글턴이라 화면·모달이 바뀌어도 끊기지 않는다.
// 앱이 가려지면(visibilitychange) 정지, 복귀 시 재생. 끄면 페이드 없이 즉시 정지.
import { getCtx, tone } from './audioCtx'
import { getSettings, subscribeSettings } from './settings'

const BPM = 132
const BEAT = 60 / BPM
const LOOK_AHEAD = 0.35 // 초
const TICK_MS = 100

// 8마디(32박) 루프: C - Am - F - G 두 번. 멜로디는 C 메이저 펜타토닉.
const HZ = { C3: 130.81, F3: 174.61, G3: 196, A3: 220, C4: 261.63, D4: 293.66, E4: 329.63, G4: 392, A4: 440, C5: 523.25, D5: 587.33, E5: 659.25, G5: 783.99 }
const CHORDS = [
  [HZ.C3, HZ.E4, HZ.G4], [HZ.A3, HZ.C4, HZ.E4], [HZ.F3, HZ.A3, HZ.C4], [HZ.G3, HZ.D4, HZ.G4],
]
const MELODY = [ // [박 위치(루프 내), 음, 길이(박)]
  [0, 'E5', 1], [1, 'G5', 1], [2, 'E5', 1], [3, 'D5', 1],
  [4, 'C5', 1.5], [5.5, 'E5', 0.5], [6, 'A4', 2],
  [8, 'C5', 1], [9, 'D5', 1], [10, 'E5', 1], [11, 'C5', 1],
  [12, 'D5', 2], [14, 'G4', 2],
  [16, 'E5', 1], [17, 'G5', 1], [18, 'E5', 1], [19, 'D5', 1],
  [20, 'C5', 1], [21, 'D5', 1], [22, 'E5', 2],
  [24, 'A4', 1], [25, 'C5', 1], [26, 'D5', 1], [27, 'E5', 1],
  [28, 'D5', 1], [29, 'C5', 1], [30, 'G4', 2],
]
const LOOP_BEATS = 32
const VOLUME = 0.5

let bus = null
let timer = null
let nextLoopStart = 0
let playing = false
let hiddenPaused = false
let userStarted = false

function getBus() {
  const c = getCtx()
  if (!c) return null
  if (!bus) {
    bus = c.createGain()
    bus.gain.value = VOLUME
    bus.connect(c.destination)
  }
  return bus
}

function scheduleLoop(startTime) {
  const c = getCtx()
  const b = getBus()
  if (!c || !b) return
  const delay = startTime - c.currentTime
  // 코드(2박마다 베이스 + 얇은 화음)
  for (let beat = 0; beat < LOOP_BEATS; beat += 2) {
    const chord = CHORDS[Math.floor(beat / 4) % 4]
    const s = delay + beat * BEAT
    tone(b, { freq: chord[0], start: s, dur: BEAT * 1.6, type: 'triangle', gain: 0.1 })
    if (beat % 4 === 2) chord.slice(1).forEach((f) => tone(b, { freq: f, start: s, dur: BEAT * 1.2, type: 'sine', gain: 0.025 }))
  }
  MELODY.forEach(([beat, note, len]) => {
    tone(b, { freq: HZ[note], start: delay + beat * BEAT, dur: Math.max(len * BEAT * 0.9, 0.15), type: 'sine', gain: 0.07, attack: 0.01 })
  })
}

function tick() {
  const c = getCtx()
  if (!c || !playing) return
  while (nextLoopStart < c.currentTime + LOOK_AHEAD) {
    scheduleLoop(nextLoopStart)
    nextLoopStart += LOOP_BEATS * BEAT
  }
}

function startInternal() {
  const c = getCtx()
  if (!c || playing) return
  playing = true
  nextLoopStart = c.currentTime + 0.05
  tick()
  timer = setInterval(tick, TICK_MS)
}

function stopInternal() {
  playing = false
  if (timer) clearInterval(timer)
  timer = null
  // 이미 예약된 음은 버스를 갈아 끼워 즉시 끊는다.
  if (bus) {
    try { bus.disconnect() } catch { /* 이미 끊김 */ }
    bus = null
  }
}

export const bgm = {
  /** 사용자 제스처 안에서 호출. 설정이 꺼져 있으면 아무 일도 하지 않는다. */
  start() {
    userStarted = true
    if (getSettings().music && !document.hidden) startInternal()
  },
  stop() {
    userStarted = false
    stopInternal()
  },
  isPlaying: () => playing,
}

// 설정 토글 → 즉시 반영
subscribeSettings((s) => {
  if (!userStarted) return
  if (s.music && !document.hidden) startInternal()
  else stopInternal()
})

// 앱이 가려지면 정지, 복귀 시 재생
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (!userStarted) return
    if (document.hidden) {
      if (playing) { hiddenPaused = true; stopInternal() }
    } else if (hiddenPaused && getSettings().music) {
      hiddenPaused = false
      startInternal()
    }
  })
}
