import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { u } from '../home/scale'
import bed from '../../assets/hv/streak/bed@2x.webp'
import sign from '../../assets/hv/streak/sign@2x.webp'
import crate from '../../assets/hv/streak/crate@2x.webp'
import bunnyWater from '../../assets/hv/streak/bunny_water@2x.webp'
import carrot from '../../assets/hv/streak/carrot@2x.webp'
import carrotGold from '../../assets/hv/streak/carrot_gold@2x.webp'
import c1 from '../../assets/hv/streak/crop1@2x.webp'
import c2 from '../../assets/hv/streak/crop2@2x.webp'
import c3 from '../../assets/hv/streak/crop3@2x.webp'
import c4 from '../../assets/hv/streak/crop4@2x.webp'
import c5 from '../../assets/hv/streak/crop5@2x.webp'
import c6 from '../../assets/hv/streak/crop6@2x.webp'
import c7 from '../../assets/hv/streak/crop7@2x.webp'
import canIdle from '../../assets/hv/streak/can_idle@2x.webp'
import canPour from '../../assets/hv/streak/can_pour@2x.webp'
import stream from '../../assets/hv/streak/stream@2x.webp'
import splash1 from '../../assets/hv/streak/splash1@2x.webp'
import splash2 from '../../assets/hv/streak/splash2@2x.webp'
import growBurst from '../../assets/hv/streak/grow_burst@2x.webp'

// 농작물 단계 그림 — 원본이 같은 배율로 잘려 있어(px) CROP_K 를 곱하면 단계끼리 크기가 맞는다
const CROPS = [null, [c1, 215, 92], [c2, 208, 119], [c3, 206, 146], [c4, 208, 177], [c5, 217, 225], [c6, 215, 261], [c7, 255, 283]]
const CROP_K = 0.3
const SIGN_INK = 'var(--c-6A4430,#6A4430)'

const Img = ({ src, style, className = '' }) => (
  <img src={src} alt="" draggable={false} className={`pointer-events-none absolute select-none ${className}`} style={style} />
)

/** 이번 주 농작물 한 포기(0단계는 빈 흙) — 바닥 가운데(x, soil)를 기준으로 선다 */
function Crop({ stage, x, soil, pop }) {
  const c = CROPS[Math.min(7, stage)]
  if (!c) return null
  const [src, w, h] = c
  return (
    <motion.img key={stage} src={src} alt="" draggable={false} className="pointer-events-none absolute select-none"
      style={{ left: u(x - (w * CROP_K) / 2), top: u(soil - h * CROP_K), width: u(w * CROP_K), transformOrigin: '50% 100%' }}
      initial={pop ? { scale: 0.4, opacity: 0 } : false} animate={{ scale: 1, opacity: 1 }}
      transition={{ type: 'spring', damping: 9, stiffness: 260 }} />
  )
}

/** 물 주기 — 물뿌리개 주둥이에서 농작물 쪽으로 물방울이 떨어진다 */
function Drops({ x, y }) {
  return Array.from({ length: 7 }).map((_, i) => (
    <motion.span key={i} aria-hidden className="absolute rounded-full"
      style={{ left: u(x - i * 3.2), top: u(y), width: u(5), height: u(7), background: 'var(--c-8CC8EE,#8CC8EE)', border: `${u(1)} solid var(--c-5E9BD6,#5E9BD6)` }}
      initial={{ opacity: 0, y: 0, x: 0 }}
      animate={{ opacity: [0, 1, 1, 0], y: [0, 18, 34], x: [0, -6, -10] }}
      transition={{ duration: 0.7, delay: i * 0.11, repeat: 2, ease: 'easeIn' }} />
  ))
}

/** 반짝이 — 다 자랐거나 방금 자란 순간 */
const Twinkle = ({ x, y, d = 0, s = 14 }) => (
  <motion.svg viewBox="0 0 20 20" aria-hidden className="pointer-events-none absolute" style={{ left: u(x), top: u(y), width: u(s), height: u(s) }}
    initial={{ scale: 0, opacity: 0 }} animate={{ scale: [0, 1.2, 1, 0], opacity: [0, 1, 1, 0], rotate: [0, 20, 40] }}
    transition={{ duration: 1.1, delay: d, repeat: Infinity, repeatDelay: 1.2 }}>
    <path d="M10 0 C11 7 13 9 20 10 C13 11 11 13 10 20 C9 13 7 11 0 10 C7 9 9 7 10 0 Z" fill="var(--c-FFD75E,#FFD75E)" stroke="var(--c-E0A93B,#E0A93B)" strokeWidth="1" />
  </motion.svg>
)

/**
 * 연속 학습 농장(390×215u) — 가운데 밭(이번 주 농작물 + 물 주는 토끼), 왼쪽 표지판, 오른쪽 수확 상자.
 * farm = /v2/home streak.farm { stage(0~7), harvest[{kind}] } · water: 물 주기 연출(from 단계 → stage 로 자람)
 */
export default function FarmScene({ farm, water = false, from = null, signText }) {
  const stage = farm?.stage ?? 0
  const [shown, setShown] = useState(water && from != null ? from : stage)
  const [pouring, setPouring] = useState(water)
  useEffect(() => {
    if (!water) { setShown(stage); return undefined }
    setPouring(true)
    const t1 = setTimeout(() => setShown(stage), 1250)
    const t2 = setTimeout(() => setPouring(false), 2300)
    return () => { clearTimeout(t1); clearTimeout(t2) }
  }, [water, stage])

  const harvest = (farm?.harvest || []).slice(0, 5)
  const BED = { l: 70, t: 70, w: 250 }
  const soil = BED.t + 36
  const cropX = BED.l + 108
  const line1 = signText?.[0] ?? '연속 학습 당근'
  const line2 = signText?.[1] ?? (shown >= 7 ? '수확 준비 완료!' : shown ? `${shown}일째 자라는 중` : '씨앗을 심어요')

  return (
    <div className="relative mx-auto" style={{ width: u(390), height: u(215) }}>
      {/* 밭 */}
      <Img src={bed} style={{ left: u(BED.l), top: u(BED.t), width: u(BED.w) }} />
      {shown === 0 && (
        <span aria-hidden className="absolute" style={{ left: u(cropX - 22), top: u(soil - 10), width: u(44), height: u(14), borderRadius: '50%', border: `${u(2)} dashed rgba(106,68,48,.35)` }} />
      )}
      <Crop stage={shown} x={cropX} soil={soil} pop={water && shown === stage} />
      {shown >= 7 && <><Twinkle x={cropX - 52} y={soil - 80} /><Twinkle x={cropX + 34} y={soil - 64} d={0.5} s={11} /></>}
      {water && shown === stage && stage > (from ?? 0) && (
        <>
          <Twinkle x={cropX - 40} y={soil - 70} s={16} />
          <Twinkle x={cropX + 26} y={soil - 52} d={0.25} s={12} />
        </>
      )}

      {/* 물 주는 토끼 — 물 줄 때는 몸을 살짝 기울인다 */}
      <motion.img src={bunnyWater} alt="" draggable={false} className="pointer-events-none absolute select-none"
        style={{ left: u(BED.l + 150), top: u(soil - 72), width: u(76), transformOrigin: '20% 80%' }}
        animate={pouring ? { rotate: [0, -10, -10, -10, 0], y: [0, -2, -2, -2, 0] } : { rotate: 0, y: [0, -2, 0] }}
        transition={pouring ? { duration: 2.2, times: [0, 0.15, 0.5, 0.85, 1] } : { duration: 2.6, repeat: Infinity }} />
      <AnimatePresence>{pouring && <Drops x={BED.l + 156} y={soil - 36} />}</AnimatePresence>

      {/* 표지판 */}
      <Img src={sign} style={{ left: u(6), top: u(120), width: u(122) }} />
      <span className="absolute flex flex-col items-center justify-center text-center font-hv" style={{ left: u(38), width: u(82), top: u(133), height: u(28), fontSize: u(10), lineHeight: 1.2, color: SIGN_INK }}>
        <span>{line1}</span><span style={{ fontSize: u(11) }}>{line2}</span>
      </span>

      {/* 수확 상자 — 당근은 상자 안(앞판 뒤)에 꽂혀 있다 */}
      <div className="absolute" style={{ left: u(292), top: u(124), width: u(92), height: u(84) }}>
        <Img src={crate} style={{ left: 0, top: 0, width: u(92) }} />
        {harvest.map((h, i) => (
          <Img key={i} src={h.kind === 'gold' ? carrotGold : carrot}
            style={{ left: u(14 + i * 12), top: u(10 + (i % 2) * 4), width: u(26), transform: `rotate(${-28 + i * 14}deg)` }} />
        ))}
        <Img src={crate} style={{ left: 0, top: 0, width: u(92), clipPath: 'inset(39% 0 0 0)' }} />
      </div>
    </div>
  )
}

export { CROPS }

/* ---------------- 학습 뒤 물 주기 장면 — 밭 하나 + 물뿌리개(스프라이트) ---------------- */

/** 프레임을 일정 간격으로 바꿔 보여 주는 스프라이트(같은 자리, 바닥 가운데 기준) */
function Flip({ frames, ms = 140, style }) {
  const [i, setI] = useState(0)
  useEffect(() => { const t = setInterval(() => setI((v) => (v + 1) % frames.length), ms); return () => clearInterval(t) }, [frames.length, ms])
  return frames.map((f, k) => (
    <img key={k} src={f.src} alt="" draggable={false} className="pointer-events-none absolute select-none"
      style={{ ...style, width: u(f.w), left: `calc(50% - ${u(f.w / 2)})`, bottom: 0, opacity: k === i ? 1 : 0 }} />
  ))
}

/**
 * 물 주기 — 물뿌리개가 위에서 날아와 기울어 물을 주고(물줄기·물튀김 프레임), 그동안 농작물이
 * from 단계 → stage 단계로 자라며(성장 테 터짐), 물뿌리개는 다시 날아간다. 약 2.6초.
 */
export function WaterScene({ from = 0, stage = 0 }) {
  // 0 등장 → 1 붓기 → 2 자람 → 3 퇴장
  const [step, setStep] = useState(0)
  const [shown, setShown] = useState(from)
  useEffect(() => {
    const ts = [setTimeout(() => setStep(1), 520), setTimeout(() => { setShown(stage); setStep(2) }, 1350), setTimeout(() => setStep(3), 2150)]
    return () => ts.forEach(clearTimeout)
  }, [stage])
  const W = 330, BED_W = 250, bedL = (W - BED_W) / 2, BED_T = 136
  const soil = BED_T + 36
  const cropX = bedL + 108
  const pouring = step === 1 || step === 2
  const grewNow = step >= 2 && stage > from
  return (
    <div className="relative mx-auto" style={{ width: u(W), height: u(236) }}>
      <Img src={bed} style={{ left: u(bedL), top: u(BED_T), width: u(BED_W) }} />
      <AnimatePresence>
        {grewNow && (
          <motion.img key="burst" src={growBurst} alt="" draggable={false} className="pointer-events-none absolute select-none"
            style={{ left: u(cropX - 60), top: u(soil - 98), width: u(120) }}
            initial={{ scale: 0.3, opacity: 0, rotate: -20 }} animate={{ scale: [0.3, 1.15, 1.3], opacity: [0, 1, 0], rotate: 15 }}
            transition={{ duration: 0.9, ease: 'easeOut' }} />
        )}
      </AnimatePresence>
      {shown > 0 && (
        <motion.div key={shown} className="absolute" style={{ left: 0, top: 0, width: '100%', height: '100%', transformOrigin: `${u(cropX)} ${u(soil)}` }}
          initial={shown !== from ? { scaleY: 0.55, scaleX: 1.25 } : false} animate={{ scaleY: [null, 1.18, 0.94, 1], scaleX: [null, 0.88, 1.04, 1] }}
          transition={{ duration: 0.55, ease: 'easeOut' }}>
          <Crop stage={shown} x={cropX} soil={soil} />
        </motion.div>
      )}
      {stage >= 7 && step >= 2 && <><Twinkle x={cropX - 52} y={soil - 80} /><Twinkle x={cropX + 34} y={soil - 64} d={0.5} s={11} /></>}
      {/* 물튀김 — 붓는 동안 흙 위에서 두 프레임을 번갈아 */}
      {pouring && (
        <div className="absolute" style={{ left: u(cropX - 40), top: u(soil - 26), width: u(80), height: u(30) }}>
          <Flip frames={[{ src: splash1, w: 46 }, { src: splash2, w: 62 }]} ms={150} />
        </div>
      )}
      {/* 물줄기 — 주둥이 아래로 떨어지는 물방울(두 장을 겹쳐 아래로 흘려 끊김 없이) */}
      <AnimatePresence>
        {pouring && (
          <motion.div key="stream" className="absolute overflow-hidden" style={{ left: u(cropX - 26), top: u(soil - 96), width: u(52), height: u(72) }}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.2 } }}>
            {[0, 1].map((k) => (
              <motion.img key={k} src={stream} alt="" draggable={false} className="pointer-events-none absolute left-0 select-none" style={{ width: u(52) }}
                initial={{ y: u(-62 + k * 62) }} animate={{ y: [u(-62 + k * 62), u(k * 62)] }} transition={{ duration: 0.45, ease: 'linear', repeat: Infinity }} />
            ))}
          </motion.div>
        )}
      </AnimatePresence>
      {/* 물뿌리개 — 오른쪽 위에서 날아와 주둥이를 농작물 위로 */}
      <motion.div className="absolute" style={{ left: u(cropX - 28), top: u(soil - 150), width: u(104), height: u(84) }}
        initial={{ x: u(140), y: u(-90), rotate: 18, opacity: 0 }}
        animate={step === 3 ? { x: u(150), y: u(-100), rotate: 20, opacity: 0 } : { x: 0, y: step === 0 ? 0 : [0, -2, 0], rotate: 0, opacity: 1 }}
        transition={step === 3 ? { duration: 0.45, ease: 'easeIn' } : step === 0 ? { type: 'spring', damping: 14, stiffness: 160 } : { duration: 0.6, repeat: Infinity }}>
        <img src={pouring ? canPour : canIdle} alt="" draggable={false} className="pointer-events-none absolute left-0 top-0 select-none" style={{ width: u(pouring ? 108 : 100) }} />
      </motion.div>
    </div>
  )
}
