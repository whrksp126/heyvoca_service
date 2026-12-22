import { useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { backendUrl, fetchDataAsync } from '../../../utils/common'
import postMessageManager from '../../../utils/postMessageManager'
import { nativeUnavailableReason, describeBridgeError, canUseNative, getNativeEnv } from '../../../utils/nativeBridge'
import { useOverlay } from '../../overlay'
import { feel } from '../../lib/feel'
import Backdrop from '../home/Backdrop'
import { INK, Slab, outlined } from '../home/HomeParts'
import { u, UNIT_STYLE, padTop, padBot, COL } from '../home/scale'
import { RoundBtn, IcBack } from '../common/TopBar'
import { showNotice } from '../common/notice'
import icCamera from '../../assets/hv/dict/ic_camera@2x.webp'
import heyLook from '../../assets/hv/dict/hey_look@2x.webp'

const SUB = 'var(--c-8C7466,#8C7466)'
const LINE = 'var(--c-E6DCC9,#E6DCC9)'

const meaningOf = (mw) => (mw.meanings || []).slice(0, 2).map((m) => (typeof m === 'string' ? m : m?.meaning || '')).filter(Boolean).join(', ')

const IcAlbum = () => (
  <svg viewBox="0 0 32 32" aria-hidden style={{ width: u(30), height: u(30) }}>
    <rect x="4" y="6" width="24" height="20" rx="5" fill="var(--c-FFF3C9,#FFF3C9)" stroke="var(--c-8A5A3C,#8A5A3C)" strokeWidth="2.4" />
    <circle cx="12" cy="13" r="2.6" fill="var(--c-F6A55B,#F6A55B)" />
    <path d="M6 24 L13 17 L18 21 L22 17 L27 22" fill="none" stroke="var(--c-7FB76A,#7FB76A)" strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round" />
  </svg>
)

/**
 * 사진으로 찾기 — 카메라로 찍거나 앨범에서 고르면 앱(ML Kit)이 글자를 읽고, 사전에 있는 단어만 골라 보여 준다.
 * 단어를 누르면 사전에서 그 단어를 연다. 기존 OCR(앱 openImagePicker → ocrResult, 서버 /ocr/words) 그대로.
 */
const RESUME_KEY = 'hv2:resumeOcr'
/** 설정 앱에서 권한을 켜고 돌아왔는지 — 15분 안이면 한 번만 꺼내 준다 */
export function takeOcrResume() {
  try {
    const r = JSON.parse(localStorage.getItem(RESUME_KEY) || 'null')
    localStorage.removeItem(RESUME_KEY)
    return r && Date.now() - r.t < 15 * 60 * 1000 ? r : null
  } catch { return null }
}

export default function OcrPage({ close, learning = 'en', onPick, autoSource }) {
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
        const img = d.imageBase64 || null
        const size = d.photoSize || { width: 0, height: 0 }
        setPayload({ words: d.words || [], img, size })
        // 앱이 크기를 못 주면(0) 사진 자체 크기로 — 0 이면 사진도 표시도 안 그려진다
        if (img && !(size.width && size.height)) {
          const im = new Image()
          im.onload = () => setPayload((p) => (p && p.img === img ? { ...p, size: { width: im.naturalWidth, height: im.naturalHeight } } : p))
          im.src = img.startsWith('data:') ? img : `data:image/jpeg;base64,${img}`
        }
        setSel(null); setMatched([]); setPhase('result'); setBusy(true)
        try {
          const res = await fetchDataAsync(`${backendUrl}/ocr/words?lang=${encodeURIComponent(learning)}`, 'POST', { words: d.words || [], lang: learning })
          setMatched(res?.code === 200 ? res.data?.matched_words || [] : [])
        } catch { setMatched([]) } finally { setBusy(false) }
      }),
      postMessageManager.waitFor('ocrCancel', () => setPhase((p) => (p === 'wait' ? (payload ? 'result' : 'choose') : p))),
      // 카메라·사진 권한이 꺼져 있을 때 — 앱이 알려 주면 설정 앱으로 바로 가는 안내를 띄운다
      postMessageManager.waitFor('ocrPermission', async (m) => {
        postMessageManager.sendMessageToReactNative('ocrPermissionAck', {})
        const what = m?.data?.source === 'library' ? '사진' : '카메라'
        setPhase(payload ? 'result' : 'choose')
        const go = await showNotice({ title: `${what} 권한이 필요해요`, ok: '설정 열기', cancel: '닫기' })
        if (go) {
          // iOS 는 권한을 바꾸면 앱을 새로 띄운다 — 돌아오면 사진 찾기를 바로 다시 연다
          try { localStorage.setItem(RESUME_KEY, JSON.stringify({ t: Date.now(), source: m?.data?.source === 'library' ? 'library' : 'camera' })) } catch { /* noop */ }
          postMessageManager.sendMessageToReactNative('openAppSettings', {})
        }
      }),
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

  useEffect(() => {
    if (!autoSource) return undefined
    const t = setTimeout(() => pickSource(autoSource), 450)
    return () => clearTimeout(t)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // 사진 위 표시 — 사전에 있는 단어가 찍힌 자리
  const pw = payload?.size?.width || 0
  const ph = payload?.size?.height || 0
  const fit = pw && ph && box.w && box.h ? Math.min(box.w / pw, box.h / ph) : 0
  const marks = useMemo(() => {
    if (!payload?.words || !matched.length) return []
    // 사진 속 글자는 'apple,' '(word)' 처럼 문장부호가 붙어 온다 — 앞뒤 부호를 떼고 맞춘다
    const key = (t) => (ja ? (t || '') : (t || '').toLowerCase()).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
    const by = new Map(matched.map((mw) => [key(mw.word), mw]))
    const out = []
    payload.words.forEach((w, i) => {
      const mw = by.get(key(w.text))
      if (mw && w.boundingBox) out.push({ i, mw, b: w.boundingBox })
    })
    return out
  }, [payload, matched, ja])

  const choose = (mw) => { feel.pick(); setSel(mw) }
  const open = (mw) => { feel.tap(); onPick(mw.word); close() }

  return (
    <div className="relative flex h-[100dvh] w-full flex-col overflow-hidden font-hv" style={{ ...UNIT_STYLE, background: 'var(--hv-page)', color: INK }}>
      <Backdrop />
      <div className="relative mx-auto w-full shrink-0" style={{ maxWidth: u(560), padding: `${padTop(56)} ${u(23)} 0` }}>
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
            <Slab label="카메라로 찍기" face="var(--c-E6F4EC,#E6F4EC)" edge="var(--c-9CC9AE,#9CC9AE)" base="var(--c-BFDCCB,#BFDCCB)" depth={5} radius={18} onPress={() => pickSource('camera')} style={{ flex: 1, height: u(104) }}>
              <span className="flex h-full flex-col items-center justify-center" style={{ gap: u(8) }}>
                <img src={icCamera} alt="" draggable={false} style={{ width: u(32) }} />
                <span style={{ fontSize: u(16) }}>카메라로 찍기</span>
              </span>
            </Slab>
            <Slab label="앨범에서 고르기" face="var(--c-FFF6DC,#FFF6DC)" edge="var(--c-E3C97F,#E3C97F)" base="var(--c-F1DDA6,#F1DDA6)" depth={5} radius={18} onPress={() => pickSource('library')} style={{ flex: 1, height: u(104) }}>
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
          <div ref={boxRef} className="relative shrink-0 overflow-hidden" style={{ width: COL, height: u(300), borderRadius: u(18), background: 'var(--c-2B211B,#2B211B)', border: `${u(2)} solid var(--c-CDB89C,#CDB89C)` }}>
            {payload?.img && fit > 0 && (
              <div className="absolute" style={{ left: (box.w - pw * fit) / 2, top: (box.h - ph * fit) / 2, width: pw * fit, height: ph * fit }}>
                <img src={payload.img.startsWith('data:') ? payload.img : `data:image/jpeg;base64,${payload.img}`} alt="촬영한 사진" draggable={false} className="absolute inset-0 h-full w-full" />
                {marks.map(({ i, mw, b }) => {
                  const on = sel && sel.id === mw.id
                  return (
                    <button key={i} type="button" aria-label={mw.word} onClick={() => choose(mw)} className="absolute"
                      style={{ left: (b.left ?? b.x ?? 0) * fit - 2, top: (b.top ?? b.y ?? 0) * fit - 1, width: b.width * fit + 4, height: b.height * fit + 2, borderRadius: 3,
                        background: on ? 'rgba(255,150,40,.55)' : 'rgba(255,226,60,.55)', mixBlendMode: 'multiply',
                        boxShadow: on ? '0 0 0 2px var(--c-F08A00,#F08A00)' : 'none', transition: 'background .15s' }} />
                  )
                })}
              </div>
            )}
          </div>

          {/* 찾은 단어 목록 */}
          <div className="flex w-full items-center justify-between" style={{ width: COL, marginTop: u(16) }}>
            <span style={{ fontSize: u(16) }}>찾은 단어 <span className="hv-body" style={{ fontSize: u(13), color: SUB }}>{busy ? '' : `${matched.length}개`}</span></span>
            <button type="button" onClick={() => { feel.tap(); setPhase('choose'); setPayload(null) }} className="hv-body" style={{ fontSize: u(13.5), color: SUB, textDecoration: 'underline' }}>다시 찍기</button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto" style={{ width: COL, marginTop: u(8), paddingBottom: `${padBot(20)}`, scrollbarWidth: 'none' }}>
            {busy && <span className="hv-body block text-center" style={{ marginTop: u(24), fontSize: u(14), color: SUB }}>사전에서 찾는 중…</span>}
            {!busy && matched.length === 0 && <span className="hv-body block text-center break-keep" style={{ marginTop: u(24), fontSize: u(14), color: SUB }}>사전에 있는 단어를 찾지 못했어요. 글자가 잘 보이게 다시 찍어 보세요</span>}
            {!busy && matched.length > 0 && (
              <div className="overflow-hidden" style={{ borderRadius: u(16), background: 'var(--c-FFFDF8,#FFFDF8)', border: `${u(1.5)} solid var(--c-E6D8C2,#E6D8C2)` }}>
                {matched.map((mw, k) => {
                  const on = sel && sel.id === mw.id
                  return (
                    <motion.button key={mw.id || mw.word} type="button" onClick={() => open(mw)} onPointerEnter={() => setSel(mw)} className="flex w-full items-center text-left"
                      initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: Math.min(k, 8) * 0.03 }}
                      style={{ padding: `${u(12)} ${u(14)}`, gap: u(12), background: on ? 'var(--c-FFF3DE,#FFF3DE)' : 'transparent', borderBottom: k === matched.length - 1 ? 'none' : `${u(1.2)} solid ${LINE}` }}>
                      <span className="shrink-0" style={{ minWidth: u(92), fontSize: u(18) }}>{mw.word}</span>
                      <span className="hv-body min-w-0 flex-1 truncate" style={{ fontSize: u(14), color: 'var(--c-6E584B,#6E584B)' }}>{meaningOf(mw)}</span>
                      <span className="shrink-0" style={{ fontSize: u(13), ...outlined('var(--c-D98C34,#D98C34)', 3) }}>찾기</span>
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
