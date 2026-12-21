import { useEffect } from 'react'
import { motion } from 'framer-motion'
import { feel } from '../../lib/feel'
import { INK, outlined } from '../home/HomeParts'
import { u } from '../home/scale'
import { RoundBtn } from '../common/TopBar'
import { GUIDES } from './session'
import guideKnow from '../../assets/hv/learn/guide_know@2x.webp'
import guideSentence from '../../assets/hv/learn/guide_sentence@2x.webp'
import guideRetry from '../../assets/hv/learn/guide_retry@2x.webp'
import guideCombo from '../../assets/hv/learn/guide_bolt@2x.webp'
import icSpeaker from '../../assets/hv/dict/ic_speaker@2x.webp'

const SUB = 'var(--c-8C7466,#8C7466)'
const CARD = 'var(--c-FFFDF8,#FFFDF8)'
const LINE = 'var(--c-E3D3BC,#E3D3BC)'
const SHADE = 'var(--c-E9DCC8,#E9DCC8)'
const ART = { know: guideKnow, sentence: guideSentence, retry: guideRetry, combo: guideCombo }
const GLOW = { know: 'var(--c-FFE7B8,#FFE7B8)', sentence: 'var(--c-D9EFD0,#D9EFD0)', retry: 'var(--c-D3ECEE,#D3ECEE)', combo: 'var(--c-FFF0A8,#FFF0A8)' }
const TITLE = { know: 'var(--c-E8742E,#E8742E)', sentence: 'var(--c-5E9E4E,#5E9E4E)', retry: 'var(--c-3E9A9E,#3E9A9E)', combo: 'var(--c-E8A400,#E8A400)' }

const val = (v, d) => (typeof v === 'function' ? v(d || {}) : v)

/** 안내 슬라이드 — 문제와 문제 사이에 끼워 넣는 한 장. 그림 · 제목 · 설명(+ 작은 칩) */
export function GuideSlide({ g, data }) {
  const G = GUIDES[g]
  useEffect(() => {
    const t = setTimeout(() => (G.celebrate ? feel.comboMilestone() : feel.guide()), 120)
    return () => clearTimeout(t)
  }, [G, data])
  const chip = G.chip && val(G.chip, data)
  return (
    <div className="flex flex-1 flex-col items-center justify-center text-center" style={{ paddingBottom: u(10) }}>
      {chip && (
        <motion.span className="hv-body" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }}
          style={{ marginBottom: u(10), padding: `${u(4)} ${u(12)}`, borderRadius: u(12), background: 'var(--c-F3E6D2,#F3E6D2)', border: `${u(1.5)} solid var(--c-E6D5BC,#E6D5BC)`, fontSize: u(13), color: 'var(--c-7A6253,#7A6253)', fontWeight: 700 }}>
          {chip}
        </motion.span>
      )}
      <div className="relative flex items-center justify-center" style={{ width: u(250), height: u(230) }}>
        <motion.div aria-hidden className="absolute rounded-full" style={{ width: u(230), height: u(230), background: `radial-gradient(circle, ${GLOW[G.art]} 0%, ${GLOW[G.art]}aa 42%, ${GLOW[G.art]}00 70%)` }}
          initial={{ scale: 0.3, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.35 }} />
        {G.celebrate && (
          <motion.div aria-hidden className="absolute rounded-full"
            style={{ width: u(270), height: u(270), background: 'repeating-conic-gradient(rgba(255,222,90,.4) 0 9deg, rgba(255,222,90,0) 9deg 24deg)', maskImage: 'radial-gradient(circle, #000 25%, transparent 68%)', WebkitMaskImage: 'radial-gradient(circle, #000 25%, transparent 68%)' }}
            animate={{ rotate: 360 }} transition={{ duration: 16, repeat: Infinity, ease: 'linear' }} />
        )}
        <motion.img src={ART[G.art]} alt="" draggable={false} className="pointer-events-none relative select-none" style={{ height: u(205), width: 'auto' }}
          initial={{ scale: 0.5, opacity: 0, y: 20 }} animate={{ scale: [0.5, 1.15, 0.96, 1], opacity: 1, y: 0 }} transition={{ delay: 0.05, duration: 0.45, times: [0, 0.45, 0.75, 1] }} />
      </div>
      <motion.h2 className="whitespace-pre-line" initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: [0.6, 1.1, 1] }} transition={{ delay: 0.18, duration: 0.3 }}
        style={{ marginTop: u(14), fontSize: u(30), lineHeight: 1.22, ...outlined(TITLE[G.art], 6.5) }}>
        {val(G.title, data)}
      </motion.h2>
      <motion.p className="hv-body whitespace-pre-line break-keep" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }}
        style={{ marginTop: u(12), fontSize: u(15), lineHeight: 1.55, color: SUB }}>
        {val(G.sub, data)}
      </motion.p>
    </div>
  )
}
export const guideCta = (g) => GUIDES[g].cta

const keyBold = (text, word) => {
  if (!/^[a-zA-Z' -]+$/.test(word)) {
    const k = text.indexOf(word)
    return k < 0 ? text : <>{text.slice(0, k)}<b style={{ color: 'var(--c-C9663F,#C9663F)' }}>{word}</b>{text.slice(k + word.length)}</>
  }
  const i = text.toLowerCase().indexOf(word.toLowerCase().slice(0, Math.max(4, word.length - 2)))
  if (i < 0) return text
  let j = i
  while (j < text.length && /[a-zA-Z]/.test(text[j])) j++
  return <>{text.slice(0, i)}<b style={{ color: 'var(--c-C9663F,#C9663F)' }}>{text.slice(i, j)}</b>{text.slice(j)}</>
}

/** 새 단어 정보 — 단어 · 발음 · 품사/뜻 · 예문(영/한, 스피커). 나타나면 발음을 한 번 들려준다 */
export function InfoSlide({ w, onSpeak }) {
  useEffect(() => { const t = setTimeout(() => onSpeak(w), 450); return () => clearTimeout(t) }, [w, onSpeak])
  return (
    <div className="flex w-full flex-col">
      {/* 등장은 슬라이드(오른쪽→왼쪽)만 — 카드가 따로 아래에서 올라오면 대각선으로 움직여 보였다 */}
      <motion.div className="relative w-full"
        style={{ borderRadius: u(20), background: CARD, border: `${u(2)} solid ${LINE}`, boxShadow: `0 ${u(4)} 0 ${SHADE}`, padding: `${u(26)} ${u(18)} ${u(18)} ${u(20)}` }}>
        {/* 새 단어 리본 */}
        <span className="absolute flex items-center hv-body" style={{ left: u(16), top: u(-12), height: u(24), padding: `0 ${u(11)}`, borderRadius: `${u(9)} ${u(9)} ${u(9)} ${u(3)}`, background: 'var(--c-7FC8A9,#7FC8A9)', boxShadow: `0 ${u(2)} 0 rgba(60,110,90,.25)`, fontSize: u(12.5), color: '#fff', fontWeight: 700 }}>새 단어</span>

        <div className="flex items-center" style={{ gap: u(10) }}>
          <div className="min-w-0 flex-1">
            {w.language === 'ja' && w.reading && w.reading !== w.word && <p className="hv-body" style={{ marginBottom: u(2), fontSize: u(14), color: SUB }}>{w.reading}</p>}
            <p className="font-hv truncate" style={{ fontSize: u(w.word.length > 11 ? 30 : 36), lineHeight: 1.1, color: INK }}>{w.word}</p>
            {w.ipa && w.language !== 'ja' && <p className="hv-body" style={{ marginTop: u(6), fontSize: u(14), color: SUB }}>{w.ipa}</p>}
          </div>
          <RoundBtn label="발음 듣기" size={46} onPress={() => onSpeak(w)}><img src={icSpeaker} alt="" style={{ width: u(26) }} /></RoundBtn>
        </div>

        <div className="flex items-start" style={{ marginTop: u(16), gap: u(8) }}>
          <span className="hv-body shrink-0" style={{ marginTop: u(2), padding: `${u(2)} ${u(8)}`, borderRadius: u(7), background: 'var(--c-F3E6D2,#F3E6D2)', border: `${u(1.2)} solid var(--c-E6D5BC,#E6D5BC)`, fontSize: u(12.5), color: 'var(--c-7A6253,#7A6253)' }}>{w.pos || '뜻'}</span>
          <p className="font-hv break-keep" style={{ fontSize: u(21), lineHeight: 1.35, color: INK }}>{w.meaning}</p>
        </div>

        {w.ex && (
          <>
            <div aria-hidden style={{ margin: `${u(16)} 0 ${u(12)}`, borderTop: `${u(1.5)} dashed var(--c-E3D3BC,#E3D3BC)` }} />
            <p className="hv-body" style={{ fontSize: u(12.5), color: SUB, marginBottom: u(6) }}>예문</p>
            <div className="flex items-center" style={{ gap: u(8) }}>
              <p className="font-hv min-w-0 flex-1" style={{ fontSize: u(17), lineHeight: 1.45, color: INK }}>{keyBold(w.ex.en, w.word)}</p>
              <RoundBtn label="예문 듣기" size={34} onPress={() => onSpeak(w.ex.en, w.language)}><img src={icSpeaker} alt="" style={{ width: u(20) }} /></RoundBtn>
            </div>
            <p className="hv-body break-keep" style={{ marginTop: u(4), paddingRight: u(42), fontSize: u(15), lineHeight: 1.5, color: 'var(--c-6E5345,#6E5345)' }}>{w.ex.ko}</p>
          </>
        )}
      </motion.div>
    </div>
  )
}
