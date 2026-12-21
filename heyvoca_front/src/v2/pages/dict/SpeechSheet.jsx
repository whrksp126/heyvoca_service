import { useEffect, useRef, useState } from 'react'
import postMessageManager from '../../../utils/postMessageManager'
import { getNativeEnv } from '../../../utils/nativeBridge'
import { feel } from '../../lib/feel'
import { INK, Slab, outlined } from '../home/HomeParts'
import { u, UNIT_STYLE } from '../home/scale'
import { RoundBtn } from '../common/TopBar'
import icMic from '../../assets/hv/dict/ic_mic@2x.webp'

const EDGE = 'var(--c-CDB89C,#CDB89C)'
const SUB = 'var(--c-8C7466,#8C7466)'

const LANGS = {
  en: [['en-US', '영어로 말하기'], ['ko-KR', '한국어로 말하기']],
  ja: [['ja-JP', '일본어로 말하기'], ['ko-KR', '한국어로 말하기']],
}

/** 앱(기기 음성 인식) 또는 브라우저(Web Speech) 중 쓸 수 있는 쪽으로 한 번 듣는다 */
function useListener(onPartial, onFinal, onError, onEnd) {
  const web = useRef(null)
  const cb = useRef({ onPartial, onFinal, onError, onEnd })
  cb.current = { onPartial, onFinal, onError, onEnd }
  const app = getNativeEnv().isApp

  useEffect(() => {
    if (!app) return undefined
    const offs = [
      postMessageManager.waitFor('speechPartial', (m) => cb.current.onPartial(m?.data?.text || '')),
      postMessageManager.waitFor('speechResult', (m) => cb.current.onFinal(m?.data?.text || '', m?.data?.alts || [])),
      postMessageManager.waitFor('speechError', (m) => cb.current.onError(m?.data?.code || '', m?.data?.message || '')),
      postMessageManager.waitFor('speechEnd', () => cb.current.onEnd()),
      postMessageManager.waitFor('unsupported_message', (m) => { if (m?.requestType === 'startSpeech') cb.current.onError('old_app', '') }),
    ]
    return () => { offs.forEach((f) => f()); postMessageManager.sendMessageToReactNative('stopSpeech', {}) }
  }, [app])

  const start = (lang) => {
    if (app) { postMessageManager.sendMessageToReactNative('startSpeech', { lang }); return }
    const SR = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition)
    if (!SR) { cb.current.onError('unavailable', ''); return }
    const r = new SR()
    r.lang = lang; r.interimResults = true; r.maxAlternatives = 5
    r.onresult = (e) => {
      const res = e.results[e.results.length - 1]
      if (res.isFinal) cb.current.onFinal(res[0].transcript, [...res].map((x) => x.transcript))
      else cb.current.onPartial(res[0].transcript)
    }
    r.onerror = (e) => cb.current.onError(e.error === 'not-allowed' ? 'permission' : e.error || 'error', '')
    r.onend = () => cb.current.onEnd()
    web.current = r
    r.start()
  }
  const stop = () => { if (app) postMessageManager.sendMessageToReactNative('stopSpeech', {}); else web.current?.stop() }
  useEffect(() => () => web.current?.abort?.(), [])
  return { start, stop }
}

const errText = (code, msg) => ({
  permission: '마이크 권한을 허용해 주세요',
  unavailable: '이 기기에서는 말로 찾기를 쓸 수 없어요',
  old_app: '앱을 업데이트하면 말로 찾을 수 있어요',
  'no-speech': '아무 말도 듣지 못했어요',
  7: '알아듣지 못했어요. 다시 말해 주세요',
  6: '아무 말도 듣지 못했어요',
}[code] || msg || '알아듣지 못했어요. 다시 말해 주세요')

/** 첫 단어(또는 짧은 구)만 — 검색창에 넣을 말 */
const clean = (t) => (t || '').trim().replace(/[.,!?。、！？]+$/g, '')

/**
 * 말로 찾기 시트 — 열리면 바로 듣는다. 다 들으면 알아들은 말 후보를 보여 주고, 고르면 사전에서 찾는다.
 */
export default function SpeechSheet({ learning = 'en', onPick, close }) {
  const langs = LANGS[learning === 'ja' ? 'ja' : 'en']
  const [lang, setLang] = useState(langs[0][0])
  const [state, setState] = useState('idle') // idle | listening | done | error
  const [text, setText] = useState('')
  const [alts, setAlts] = useState([])
  const [err, setErr] = useState('')
  const finalRef = useRef(false)
  const endTimer = useRef(null)
  useEffect(() => () => clearTimeout(endTimer.current), [])

  const L = useListener(
    (t) => { setText(t) },
    (t, a) => { finalRef.current = true; setText(t); setAlts([...new Set([t, ...a].map(clean).filter(Boolean))].slice(0, 5)); setState('done'); feel.pick() },
    (code, m) => { setErr(errText(code, m)); setState('error'); feel.denied() },
    // '말 끝남'은 결과보다 먼저 온다(기기 인식) — 바로 오류로 바꾸면 물결이 꺼졌다 켜지며 깜빡인다.
    // 조금 기다려도 결과·오류가 없을 때만 못 들은 것으로 본다.
    () => { clearTimeout(endTimer.current); endTimer.current = setTimeout(() => { if (!finalRef.current) setState((s) => (s === 'listening' ? 'error' : s)) }, 2500) },
  )
  const go = (lg = lang) => { clearTimeout(endTimer.current); finalRef.current = false; setText(''); setAlts([]); setErr(''); setState('listening'); feel.tap(); L.start(lg) }

  useEffect(() => { const t = setTimeout(() => go(), 350); return () => clearTimeout(t) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (state === 'error' && !err) setErr('아무 말도 듣지 못했어요') }, [state, err])

  const listening = state === 'listening'
  return (
    <div className="font-hv" style={{ ...UNIT_STYLE, color: INK }}>
      <div className="mx-auto flex flex-col items-center" style={{ maxWidth: u(560), background: 'var(--c-FFFBF0,#FFFBF0)', border: `${u(2)} solid ${EDGE}`, borderBottom: 'none', borderRadius: `${u(24)} ${u(24)} 0 0`, padding: `0 ${u(20)} calc(env(safe-area-inset-bottom) + ${u(22)})` }}>
        <div className="mx-auto shrink-0 rounded-full" style={{ marginTop: u(8), width: u(44), height: u(5), background: 'var(--c-E2D4BE,#E2D4BE)' }} />
        <div className="relative flex w-full shrink-0 items-center justify-center" style={{ height: u(46) }}>
          <h2 style={{ fontSize: u(19) }}>말로 찾기</h2>
          <span className="absolute" style={{ right: u(-4) }}>
            <RoundBtn label="닫기" size={30} onPress={close}>
              <svg viewBox="0 0 24 24" aria-hidden style={{ width: u(13), height: u(13) }}><path d="M6 6 L18 18 M18 6 L6 18" stroke="var(--c-8A5A3C,#8A5A3C)" strokeWidth="3.2" strokeLinecap="round" /></svg>
            </RoundBtn>
          </span>
        </div>

        {/* 말할 언어 */}
        <div className="flex" style={{ marginTop: u(4), padding: u(4), gap: u(4), borderRadius: u(16), background: 'var(--c-F3E7D4,#F3E7D4)', border: `${u(1.5)} solid var(--c-E2CFB2,#E2CFB2)` }}>
          {langs.map(([k, label]) => {
            const on = k === lang
            return (
              <button key={k} type="button" onClick={() => { if (on) return; feel.tab(); setLang(k); L.stop(); setTimeout(() => go(k), 250) }}
                style={{ height: u(34), padding: `0 ${u(14)}`, borderRadius: u(12), background: on ? 'var(--c-FFFDF8,#FFFDF8)' : 'transparent', boxShadow: on ? `0 ${u(2)} 0 var(--c-E2D4BE,#E2D4BE)` : 'none', fontSize: u(14.5), color: on ? INK : 'var(--c-9C8574,#9C8574)' }}>{label}</button>
            )
          })}
        </div>

        {/* 마이크 — 듣는 동안 물결 */}
        <div className="relative flex items-center justify-center" style={{ width: u(170), height: u(170), marginTop: u(14) }}>
          {/* 물결은 늘 그려 두고 켜고 끄기만(CSS) — 마운트·해제가 반복되면 깜빡인다 */}
          {[0, 1, 2].map((i) => (
            <span key={i} aria-hidden className="hv-ripple absolute rounded-full"
              style={{ width: u(104), height: u(104), border: `${u(3)} solid var(--c-F4A898,#F4A898)`, animationDelay: `${-i * 0.6}s`, animationPlayState: listening ? 'running' : 'paused', opacity: listening ? undefined : 0, visibility: listening ? 'visible' : 'hidden' }} />
          ))}
          <Slab label={listening ? '그만 듣기' : '다시 듣기'} face={listening ? 'var(--c-FDE2DC,#FDE2DC)' : 'var(--c-FFFDF8,#FFFDF8)'} edge={listening ? 'var(--c-E9A699,#E9A699)' : 'var(--c-D6C2A4,#D6C2A4)'} base={listening ? 'var(--c-F2C2B8,#F2C2B8)' : 'var(--c-E6D5BA,#E6D5BA)'} depth={5} radius={999}
            onPress={() => (listening ? L.stop() : go())} style={{ width: u(104), height: u(104) }}>
            <span className="flex h-full items-center justify-center"><img src={icMic} alt="" draggable={false} style={{ width: u(34) }} /></span>
          </Slab>
        </div>

        {/* 들은 말 */}
        <div className="flex w-full flex-col items-center" style={{ minHeight: u(118), marginTop: u(6) }}>
          {state === 'error' ? (
            <>
              <span className="hv-body text-center break-keep" style={{ fontSize: u(15), color: 'var(--c-C4503F,#C4503F)' }}>{err}</span>
              <span className="hv-body" style={{ marginTop: u(6), fontSize: u(13), color: SUB }}>마이크를 눌러 다시 말해 보세요</span>
            </>
          ) : state === 'done' && alts.length ? (
            <>
              <span className="hv-body" style={{ fontSize: u(13), color: SUB }}>이 말이 맞나요? 눌러서 찾아요</span>
              <div className="flex flex-wrap justify-center" style={{ marginTop: u(10), gap: u(8) }}>
                {alts.map((a, i) => (
                  <button key={a} type="button" onClick={() => { feel.tap(); onPick(a); close() }}
                    style={{ height: u(42), padding: `0 ${u(16)}`, borderRadius: u(14), background: i === 0 ? 'var(--c-FDB660,#FDB660)' : 'var(--c-FFFDF8,#FFFDF8)', border: `${u(2)} solid ${i === 0 ? 'var(--c-D98C34,#D98C34)' : 'var(--c-E2CFB2,#E2CFB2)'}`, boxShadow: `0 ${u(3)} 0 ${i === 0 ? 'var(--c-E9A04B,#E9A04B)' : 'var(--c-EADBC3,#EADBC3)'}`, fontSize: u(17) }}>
                    <span style={i === 0 ? outlined('var(--c-C77B26,#C77B26)', 4) : { color: INK }}>{a}</span>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              <span className="text-center break-keep" style={{ fontSize: u(22), color: text ? INK : 'var(--c-C2B19F,#C2B19F)' }}>{text || (listening ? '듣고 있어요…' : '마이크를 눌러 말해 보세요')}</span>
              <span className="hv-body" style={{ marginTop: u(6), fontSize: u(13), color: SUB }}>{listening ? '찾을 단어를 또박또박 말해 주세요' : ''}</span>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
