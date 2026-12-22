// v2 BGM — 마림바·칼림바 루프(실제 악기 사운드폰트로 연주한 파일, scripts/hv-sounds/bgm_render.py).
// 파일을 받지 못하면 아래 합성 루프로 대신한다. 싱글턴이라 화면·모달이 바뀌어도 끊기지 않는다.
// 앱이 가려지면(visibilitychange) 정지, 복귀 시 재생. 끄면 페이드 없이 즉시 정지.
import { getCtx, tone, onAudioCtxReset } from './audioCtx'
import { getSettings, subscribeSettings } from './settings'
import loopUrl from '../../../assets/sounds/bgm/bgm_marimba.m4a?url'
import { nativeHas, sendAudio } from './nativeAudio'

// 파일은 같은 루프 두 바퀴(29.09초). [L/2, 3L/2] 를 반복하면 인코더 앞 무음과 상관없이 이음매가 없다.
const FILE_LOOP_SEC = 32 * 60 / 132
export const BGM_URL = loopUrl
export const BGM_LOOP = [FILE_LOOP_SEC / 2, FILE_LOOP_SEC * 1.5]
let nativeOn = false // 앱이 틀고 있음(앱이 배경·복귀 때 스스로 멈추고 다시 튼다)
const FILE_GAIN = 0.32
let fileBuf = null
let fileState = 'idle' // idle | loading | ready | failed
let fileSrc = null

function loadFile() {
  const c = getCtx()
  if (!c || fileState !== 'idle') return
  fileState = 'loading'
  fetch(loopUrl).then((r) => r.arrayBuffer()).then((a) => c.decodeAudioData(a)).then((b) => {
    fileBuf = b; fileState = 'ready'
    if (playing && !fileSrc) { stopSynth(); startFile() }
  }).catch(() => {
    fileState = 'failed'
    if (playing && !timer) startSynth()
  })
}

function startFile() {
  const c = getCtx()
  const b = getBus()
  if (!c || !b || !fileBuf) return false
  const src = c.createBufferSource()
  src.buffer = fileBuf
  src.loop = true
  src.loopStart = FILE_LOOP_SEC / 2
  src.loopEnd = FILE_LOOP_SEC * 1.5
  const g = c.createGain()
  g.gain.value = FILE_GAIN / VOLUME
  src.connect(g); g.connect(b)
  src.start(c.currentTime + 0.02)
  fileSrc = src
  return true
}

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
  if (!bus || bus.context !== c) {
    bus = c.createGain()
    bus.gain.value = VOLUME
    bus.connect(c.destination)
  }
  return bus
}

// 베이스 — 부드러운 뜯는 소리(사인 + 옥타브 위 아주 약하게, 저역 통과). 삼각파는 홀수 배음이 윙윙거려 쓰지 않는다.
function bass(dest, freq, start, dur, gain) {
  const c = getCtx()
  if (!c) return
  const t0 = c.currentTime + start
  const lp = c.createBiquadFilter()
  lp.type = 'lowpass'
  lp.frequency.value = 520
  lp.Q.value = 0.5
  const g = c.createGain()
  g.gain.setValueAtTime(0.0001, t0)
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.025)
  g.gain.exponentialRampToValueAtTime(gain * 0.45, t0 + dur * 0.45)
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
  ;[[1, 1], [2, 0.18]].forEach(([mul, amp]) => {
    const o = c.createOscillator()
    const og = c.createGain()
    o.type = 'sine'
    o.frequency.setValueAtTime(freq * mul, t0)
    og.gain.value = amp
    o.connect(og); og.connect(lp)
    o.start(t0); o.stop(t0 + dur + 0.05)
  })
  lp.connect(g)
  g.connect(dest)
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
    bass(b, chord[0], s, BEAT * 1.7, 0.13)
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

function startSynth() {
  const c = getCtx()
  nextLoopStart = c.currentTime + 0.05
  tick()
  timer = setInterval(tick, TICK_MS)
}

function stopSynth() {
  if (timer) clearInterval(timer)
  timer = null
  if (bus) {
    try { bus.disconnect() } catch { /* 이미 끊김 */ }
    bus = null
  }
}

function startInternal() {
  if (playing) return
  if (nativeHas('bgm')) {
    playing = true; nativeOn = true
    sendAudio('audio_bgm', { action: 'start', key: 'bgm', gain: FILE_GAIN })
    return
  }
  const c = getCtx()
  if (!c) return
  playing = true
  if (startFile()) return
  loadFile()
  // 파일을 받는 동안은 조용히 기다리고, 받지 못했을 때만 합성 루프로 대신한다.
  if (fileState === 'failed') startSynth()
}

function stopInternal() {
  playing = false
  if (nativeOn) { nativeOn = false; sendAudio('audio_bgm', { action: 'stop' }) }
  if (fileSrc) { try { fileSrc.stop() } catch { /* 이미 멈춤 */ } fileSrc = null }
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
  isNative: () => nativeOn,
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
    if (!userStarted || nativeOn) return
    if (document.hidden) {
      if (playing) { hiddenPaused = true; stopInternal() }
    } else if (hiddenPaused && getSettings().music) {
      hiddenPaused = false
      startInternal()
    }
  })
}

// 앱 복귀 후 컨텍스트를 새로 만들면(utils/audio) 옛 컨텍스트에 붙은 루프를 새 컨텍스트에서 다시 튼다.
onAudioCtxReset(() => {
  if (nativeOn) return
  const was = playing
  if (fileSrc) { try { fileSrc.stop() } catch { /* noop */ } fileSrc = null }
  if (timer) clearInterval(timer)
  timer = null
  bus = null
  playing = false
  if (was && userStarted && getSettings().music && !document.hidden) startInternal()
  else if (userStarted && getSettings().music && !document.hidden) { hiddenPaused = false; startInternal() }
})
