import { useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { backendUrl, fetchDataAsync } from '../../../utils/common'
import postMessageManager from '../../../utils/postMessageManager'
import { nativeUnavailableReason, describeBridgeError, canUseNative, getNativeEnv } from '../../../utils/nativeBridge'
import { useOverlay } from '../../overlay'
import { feel } from '../../lib/feel'
import Backdrop from '../home/Backdrop'
import { INK, Slab, outlined } from '../home/HomeParts'
import { u, UNIT_STYLE } from '../home/scale'
import { RoundBtn, IcBack } from '../common/TopBar'
import icCamera from '../../assets/hv/dict/ic_camera@2x.webp'
import heyLook from '../../assets/hv/dict/hey_look@2x.webp'

const SUB = '#8C7466'
const LINE = '#E6DCC9'

const meaningOf = (mw) => (mw.meanings || []).slice(0, 2).map((m) => (typeof m === 'string' ? m : m?.meaning || '')).filter(Boolean).join(', ')

const IcAlbum = () => (
  <svg viewBox="0 0 32 32" aria-hidden style={{ width: u(30), height: u(30) }}>
    <rect x="4" y="6" width="24" height="20" rx="5" fill="#FFF3C9" stroke="#8A5A3C" strokeWidth="2.4" />
    <circle cx="12" cy="13" r="2.6" fill="#F6A55B" />
    <path d="M6 24 L13 17 L18 21 L22 17 L27 22" fill="none" stroke="#7FB76A" strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round" />
  </svg>
)

/**
 * 사진으로 찾기 — 카메라로 찍거나 앨범에서 고르면 앱(ML Kit)이 글자를 읽고, 사전에 있는 단어만 골라 보여 준다.
 * 단어를 누르면 사전에서 그 단어를 연다. 기존 OCR(앱 openImagePicker → ocrResult, 서버 /ocr/words) 그대로.
 */
export default function OcrPage({ close, learning = 'en', onPick }) {
  const ov = useOverlay()
  const ja = learning === 'ja'
  const [phase, setPhase] = useState('choose') // choose | wait | result
  const [payload, setPayload] = useState(null)
  const [matched, setMatched] = useState([])
  const [busy, setBusy] = useState(false)
  const [sel, setSel] = useState(null)
  const boxRef = useRef(null)
  const [box, setBox] = useState({ w: 0, h: 0 })

  useEffect(() => {
    const offs = [
      postMessageManager.waitFor('ocrResult', async (m) => {
        const d = m?.data || {}
        setPayload({ words: d.words || [], img: d.imageBase64 || null, size: d.photoSize || { width: 0, height: 0 } })
        setSel(null); setMatched([]); setPhase('result'); setBusy(true)
        try {
          const res = await fetchDataAsync(`${backendUrl}/ocr/words?lang=${encodeURIComponent(learning)}`, 'POST', { words: d.words || [], lang: learning })
          setMatched(res?.code === 200 ? res.data?.matched_words || [] : [])
        } catch { setMatched([]) } finally { setBusy(false) }
      }),
      postMessageManager.waitFor('ocrCancel', () => setPhase((p) => (p === 'wait' ? (payload ? 'result' : 'choose') : p))),
      postMessageManager.waitFor('ocrError', (m) => { ov.toast(m?.data?.message || '사진에서 글자를 읽지 못했어요'); setPhase(payload ? 'result' : 'choose') }),
    ]
    return () => offs.forEach((f) => f())
  }, [learning, payload, ov])

  useEffect(() => {
    const el = boxRef.current
    if (!el) return undefined
    const ro = new ResizeObserver(() => { const r = el.getBoundingClientRect(); setBox({ w: r.width, h: r.height }) })
    ro.observe(el)
    return () => ro.disconnect()
  }, [phase])

  const pickSource = (source) => {
    feel.tap()
    const blocked = nativeUnavailableReason('openImagePicker')
    if (blocked) { ov.toast(getNativeEnv().isApp ? describeBridgeError(blocked, '사진을 불러오지 못했어요') : '사진으로 찾기는 앱에서 쓸 수 있어요'); return }
    if (ja && !canUseNative('openImagePickerLang')) { ov.toast('일본어 사진 인식은 앱 업데이트 후 지원돼요'); return }
    setPhase('wait')
    postMessageManager.sendMessageToReactNative('openImagePicker', { source, lang: learning })
  }

  // 사진 위 표시 — 사전에 있는 단어가 찍힌 자리
  const pw = payload?.size?.width || 0
  const ph = payload?.size?.height || 0
  const fit = pw && ph && box.w && box.h ? Math.min(box.w / pw, box.h / ph) : 0
  const marks = useMemo(() => {
    if (!payload?.words || !matched.length) return []
    const by = new Map(matched.map((mw) => [ja ? mw.word : mw.word?.toLowerCase(), mw]))
    const out = []
    payload.words.forEach((w, i) => {
      const mw = by.get(ja ? w.text || '' : (w.text || '').toLowerCase())
      if (mw && w.boundingBox) out.push({ i, mw, b: w.boundingBox })
    })
    return out
  }, [payload, matched, ja])

  const choose = (mw) => { feel.pick(); setSel(mw) }
  const open = (mw) => { feel.tap(); onPick(mw.word); close() }

  return (
    <div className="relative flex h-[100dvh] w-full flex-col overflow-hidden font-hv" style={{ ...UNIT_STYLE, background: '#FDF8EF', color: INK }}>
      <Backdrop />
      <div className="relative mx-auto w-full shrink-0" style={{ maxWidth: u(560), padding: `calc(env(safe-area-inset-top) + ${u(56)}) ${u(23)} 0` }}>
        <div className="relative flex items-center">
          <RoundBtn label="뒤로" onPress={close}><IcBack /></RoundBtn>
          <h1 className="absolute left-1/2 -translate-x-1/2" style={{ fontSize: u(22) }}>사진으로 찾기</h1>
        </div>
      </div>

      {phase !== 'result' ? (
        <div className="relative flex min-h-0 flex-1 flex-col items-center justify-center" style={{ gap: u(16), paddingBottom: u(40) }}>
          <img src={heyLook} alt="" draggable={false} style={{ width: u(150) }} />
          <span className="text-center break-keep" style={{ fontSize: u(19) }}>{phase === 'wait' ? '사진을 읽고 있어요' : '책이나 화면 속 단어를 찍어 보세요'}</span>
          <span className="hv-body text-center break-keep" style={{ marginTop: u(-8), fontSize: u(13.5), color: SUB }}>사진 속 글자 중 사전에 있는 단어를 골라 드려요</span>
          <div className="flex" style={{ width: u(320), gap: u(12), marginTop: u(10), opacity: phase === 'wait' ? 0.5 : 1, pointerEvents: phase === 'wait' ? 'none' : 'auto' }}>
            <Slab label="카메라로 찍기" face="#E6F4EC" edge="#9CC9AE" base="#BFDCCB" depth={5} radius={18} onPress={() => pickSource('camera')} style={{ flex: 1, height: u(104) }}>
              <span className="flex h-full flex-col items-center justify-center" style={{ gap: u(8) }}>
                <img src={icCamera} alt="" draggable={false} style={{ width: u(32) }} />
                <span style={{ fontSize: u(16) }}>카메라로 찍기</span>
              </span>
            </Slab>
            <Slab label="앨범에서 고르기" face="#FFF6DC" edge="#E3C97F" base="#F1DDA6" depth={5} radius={18} onPress={() => pickSource('library')} style={{ flex: 1, height: u(104) }}>
              <span className="flex h-full flex-col items-center justify-center" style={{ gap: u(8) }}>
                <IcAlbum />
                <span style={{ fontSize: u(16) }}>앨범에서 고르기</span>
              </span>
            </Slab>
          </div>
        </div>
      ) : (
        <div className="relative flex min-h-0 flex-1 flex-col items-center" style={{ padding: `${u(16)} 0 0` }}>
          {/* 사진 + 찾은 단어 표시 */}
          <div ref={boxRef} className="relative shrink-0 overflow-hidden" style={{ width: u(343), height: u(250), borderRadius: u(18), background: '#2B211B', border: `${u(2)} solid #CDB89C` }}>
            {payload?.img && fit > 0 && (
              <div className="absolute" style={{ left: (box.w - pw * fit) / 2, top: (box.h - ph * fit) / 2, width: pw * fit, height: ph * fit }}>
                <img src={`data:image/jpeg;base64,${payload.img}`} alt="" draggable={false} className="absolute inset-0 h-full w-full" />
                {marks.map(({ i, mw, b }) => {
                  const on = sel && sel.id === mw.id
                  return (
                    <button key={i} type="button" aria-label={mw.word} onClick={() => choose(mw)} className="absolute"
                      style={{ left: b.x * fit - 2, top: b.y * fit - 2, width: b.width * fit + 4, height: b.height * fit + 4, borderRadius: 5,
                        background: on ? 'rgba(253,182,96,.45)' : 'rgba(127,200,169,.32)', border: `2px solid ${on ? '#F08A00' : '#4FA585'}` }} />
                  )
                })}
              </div>
            )}
          </div>

          {/* 찾은 단어 목록 */}
          <div className="flex w-full items-center justify-between" style={{ width: u(343), marginTop: u(16) }}>
            <span style={{ fontSize: u(16) }}>찾은 단어 <span className="hv-body" style={{ fontSize: u(13), color: SUB }}>{busy ? '' : `${matched.length}개`}</span></span>
            <button type="button" onClick={() => { feel.tap(); setPhase('choose'); setPayload(null) }} className="hv-body" style={{ fontSize: u(13.5), color: SUB, textDecoration: 'underline' }}>다시 찍기</button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto" style={{ width: u(343), marginTop: u(8), paddingBottom: `calc(env(safe-area-inset-bottom) + ${u(20)})`, scrollbarWidth: 'none' }}>
            {busy && <span className="hv-body block text-center" style={{ marginTop: u(24), fontSize: u(14), color: SUB }}>사전에서 찾는 중…</span>}
            {!busy && matched.length === 0 && <span className="hv-body block text-center break-keep" style={{ marginTop: u(24), fontSize: u(14), color: SUB }}>사전에 있는 단어를 찾지 못했어요. 글자가 잘 보이게 다시 찍어 보세요</span>}
            {!busy && matched.length > 0 && (
              <div className="overflow-hidden" style={{ borderRadius: u(16), background: '#FFFDF8', border: `${u(1.5)} solid #E6D8C2` }}>
                {matched.map((mw, k) => {
                  const on = sel && sel.id === mw.id
                  return (
                    <motion.button key={mw.id || mw.word} type="button" onClick={() => open(mw)} onPointerEnter={() => setSel(mw)} className="flex w-full items-center text-left"
                      initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: Math.min(k, 8) * 0.03 }}
                      style={{ padding: `${u(12)} ${u(14)}`, gap: u(12), background: on ? '#FFF3DE' : 'transparent', borderBottom: k === matched.length - 1 ? 'none' : `${u(1.2)} solid ${LINE}` }}>
                      <span className="shrink-0" style={{ minWidth: u(92), fontSize: u(18) }}>{mw.word}</span>
                      <span className="hv-body min-w-0 flex-1 truncate" style={{ fontSize: u(14), color: '#6E584B' }}>{meaningOf(mw)}</span>
                      <span className="shrink-0" style={{ fontSize: u(13), ...outlined('#D98C34', 3) }}>찾기</span>
                    </motion.button>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
