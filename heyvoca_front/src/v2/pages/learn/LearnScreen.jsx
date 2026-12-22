import { saveSnap, clearSnap, peekSnap } from './learnSnap'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { useOverlay } from '../../overlay'
import { MOCK_ON } from '../../api/mock'
import { speakWord, speakText, wordSay, meaningSay, prefetchSay } from '../../lib/tts'
import { feel } from '../../lib/feel'
import Backdrop from '../home/Backdrop'
import { INK, Slab, outlined } from '../home/HomeParts'
import { u, UNIT_STYLE, padTop, padBot, COL } from '../home/scale'
import { RoundBtn, BROWN } from '../common/TopBar'
import { SheetFrame, CountChip } from '../common/Sheet'
import { playShieldFx, preloadShieldFx } from '../common/ShieldFx'
import gemIc from '../../assets/hv/profile/ic_gem@2x.webp'
import { newDirector, reviewDirector, sentenceDirector, rebuildFrom } from './session'
import { canSentence } from './build'
import { getItems, spendItem, forfeitCombo } from '../../api/items'
import { buyShop } from '../../api/shop'
import GemSheet from '../shop/GemSheet'
import { AFTER_BOOK_KEY } from '../shop/BuySheet'
import { QuizSheet } from '../settings/SettingSheets'
import { FeelToggles } from '../settings/SettingsPage'
import { GuideSlide, InfoSlide, guideCta } from './Slides'
import { McQuestion, MatchQuestion, SpellQuestion, SentenceQuestion, Keypad, KanaKeypad } from './Questions'
import { DUMMY_NEW, DUMMY_REVIEW } from './dummy'
import { completeStudy, getNewCandidates, recordAnswer, recordsFlushed, startStudy } from '../../api/study'
import { getHome } from '../../api/home'
import { invalidateQuery } from '../../api'
import { getSettings } from '../../api/settings'
import { useMe } from '../../api/me'
import { ComboWord, comboOf } from './fx'
import Result from './Result'

const SUB = 'var(--c-8C7466,#8C7466)'
import SpriteActor, { preloadSprites } from '../common/SpriteActor'
// 대기 화면 토끼 — 새 마스코트(탐험 모자) 화풍의 한 장짜리 그림
import heySearch from '../../assets/hv/dict/hey_look@2x.webp'
import heyWave from '../../assets/hv/entry/login_hero@2x.webp'
import heyPuzzled from '../../assets/hv/dict/hey_huh@2x.webp'
// 움직이는 토끼(스프라이트)는 정답·오답 피드백과 학습 결과에만 — 대기·빈 화면·그만두기는 겹치지 않는 그림 한 장
const STILL = { search: heySearch, wave: heyWave, puzzled: heyPuzzled }
import icUnknown from '../../assets/hv/learn/ic_unknown@2x.webp'
import icHint from '../../assets/hv/learn/ic_hint@2x.webp'
import icComboShield from '../../assets/hv/shop/it_combo@2x.webp'
import { useBackHandler } from '../../lib/back'
import { beginStudySession } from '../../../utils/studySessionGuard'

const Img = ({ src, w, style, className = '' }) => (
  <img src={src} alt="" draggable={false} className={`pointer-events-none select-none object-contain ${className}`} style={{ width: u(w), ...style }} />
)

const IcClose = () => (
  <svg viewBox="0 0 24 24" aria-hidden style={{ width: u(14), height: u(14) }}><path d="M6 6 L18 18 M18 6 L6 18" stroke={BROWN} strokeWidth="3.2" strokeLinecap="round" /></svg>
)
const IcMore = () => (
  <svg viewBox="0 0 24 24" aria-hidden style={{ width: u(18), height: u(18) }}>{[5, 12, 19].map((x) => <circle key={x} cx={x} cy="12" r="2.3" fill={BROWN} />)}</svg>
)

/** 발음 — 단어 객체({word, reading, language}) 또는 (문장, 언어). 더미 모드는 브라우저 음성 */
const speak = (x, lang = 'en') => {
  const t = typeof x === 'object' ? x : { word: x, language: lang }
  if (MOCK_ON && window.speechSynthesis) {
    window.speechSynthesis.cancel()
    const s = new SpeechSynthesisUtterance(t.word); s.lang = { ko: 'ko-KR', ja: 'ja-JP' }[t.language] || 'en-US'; window.speechSynthesis.speak(s)
  } else if (typeof x === 'object') speakWord(t)
  else speakText(x, lang)
}

/** 슬라이드가 나타날 때 읽을 것 — 보고 맞혀야 하는 쪽(단어 / 뜻 / 문장). 듣기 문제는 설정과 상관없이 읽는다 */
const showSay = (it, autoSpeak) => {
  if (!it || it.kind !== 'q') return null
  const qq = it.q
  if (qq.type === 'mc') return qq.dir === 'listen' || (autoSpeak && qq.dir !== 'm2w') ? wordSay(qq.word) : autoSpeak ? meaningSay(qq.word.meaning) : null
  if (qq.type === 'spell') return autoSpeak ? meaningSay(qq.word.meaning) : null
  if (qq.type === 'sentence') return autoSpeak ? (qq.blank === 'ko' ? [qq.en, qq.key.language || 'en'] : [qq.ko, 'ko']) : null
  return null
}
/** 미리 받아 둘 음성 — 보여 줄 때 읽을 것 + 누르면 읽는 단어(카드 맞추기·정보 슬라이드) */
const prefetchItem = (it, autoSpeak) => {
  if (!it || MOCK_ON) return
  prefetchSay(showSay(it, autoSpeak))
  if (it.kind === 'info') prefetchSay(wordSay(it.w))
  if (it.kind === 'q') {
    const ws = it.q.type === 'match' ? it.q.pairs : it.q.word ? [it.q.word] : []
    ws.forEach((w) => prefetchSay(wordSay(w)))
  }
}

/** 서버 기록용 문제 유형 */
const typeOf = (q) => (q.type === 'sentence' ? `sentence_${q.blank}` : q.type)

/** 채점 결과 → 토끼 표정 + 말풍선 */
function feedback(q, r) {
  if (!r) return null
  if (q.pretest) {
    return r.kind === 'correct'
      ? { good: true, text: ['이미 알고 있네요!', '이 단어는 건너뛰고 다음으로 갈게요.'] }
      : { good: false, text: ['아쉽지만 모르는 단어였어요', `괜찮아요! ${q.word.word}를 지금 배워 봐요.`] }
  }
  const w = q.type === 'match' ? null : q.type === 'sentence' ? q.key : q.word
  const short = w ? w.meaning.split(', ').slice(0, 2).join(', ') : ''
  switch (r.kind) {
    case 'correct':
      return { good: true, text: q.type === 'match' ? ['완벽해요!', '모든 짝을 한 번에 맞혔어요!'] : q.type === 'sentence' ? ['문장 완성!', '어순까지 정확해요!'] : q.type === 'spell' ? ['철자까지 완벽해요!', `${w.word}, 잘 기억하고 있네요!`] : ['우와, 정답이에요!', '단어와 뜻을 잘 알고 있네요!'] }
    case 'matchMiss':
      return { good: false, text: ['끝까지 잘 해냈어요!', `틀린 ${r.mistakes}개는 다시 만나게 될 거예요.`] }
    case 'wrong':
      return { good: false, text: ['아쉽지만 괜찮아요!', `${w.word}는 '${short}' 뜻이에요!`] }
    case 'wrongSentence':
      return { good: false, text: ['순서가 조금 달라요!', '정답 문장을 한 번 소리 내어 읽어 볼까요?'] }
    case 'wrongSpell':
      return { good: false, text: ['아깝다! 철자가 조금 달라요.', `정답은 ${w.word}예요. 다음엔 맞힐 수 있어요!`] }
    default:
      return { good: false, text: q.type === 'match' ? ['괜찮아요, 지금 알면 돼요!', '공개된 짝을 한 번 더 살펴보세요.'] : ['괜찮아요, 지금 알면 돼요!', `${w.word}는 '${short}' 뜻이에요.`] }
  }
}

const ok = (fb) => (fb.good ? ['var(--c-B9DAAE,#B9DAAE)', 'var(--c-D6EBCF,#D6EBCF)', 'var(--c-3F7F35,#3F7F35)'] : ['var(--c-EBCF8F,#EBCF8F)', 'var(--c-F3E3BE,#F3E3BE)', 'var(--c-A0631C,#A0631C)'])

/** 채점 피드백 자리 — 문제와 버튼 사이에 늘 같은 높이로 비워 두고, 채점 뒤 말풍선만 뜬다 */
function FeedbackZone({ fb }) {
  return (
    <div className="relative mx-auto shrink-0" style={{ width: COL, height: u(104) }}>
      <AnimatePresence>
        {fb && (
          <motion.div key={fb.good ? 'g' : 'b'} className="absolute" style={{ left: u(112), right: 0, bottom: u(8), transformOrigin: '0% 100%' }}
            initial={{ opacity: 0, scale: 0.7, y: 10 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.1 } }}
            transition={{ delay: 0.16, type: 'spring', damping: 15, stiffness: 330 }}>
            <div className="relative hv-body" style={{ padding: `${u(10)} ${u(14)}`, borderRadius: u(16), background: 'var(--c-FFFDF8,#FFFDF8)', border: `${u(1.8)} solid ${ok(fb)[0]}`, boxShadow: `0 ${u(3)} 0 ${ok(fb)[1]}`, fontSize: u(13.5), lineHeight: 1.45, color: INK }}>
              {/* 꼬리 — 왼쪽 아래 토끼 쪽으로 */}
              <span aria-hidden className="absolute" style={{ left: u(-7), bottom: u(14), width: u(12), height: u(12), background: 'var(--c-FFFDF8,#FFFDF8)', borderLeft: `${u(1.8)} solid ${ok(fb)[0]}`, borderBottom: `${u(1.8)} solid ${ok(fb)[0]}`, transform: 'rotate(45deg)' }} />
              <p className="font-hv" style={{ fontSize: u(15), color: ok(fb)[2] }}>{fb.text[0]}</p>
              <p className="break-keep" style={{ marginTop: u(2) }}>{fb.text[1]}</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/**
 * 아래 왼쪽 자리 — 채점 전: 모르겠어요·힌트 / 채점 뒤: 버튼이 내려가고 토끼가 아래에서 올라온다.
 * 토끼는 버튼 줄 아래쪽을 기준으로 잘려서(overflow-hidden) 땅에서 솟는 것처럼 보인다.
 */
function LeftSlot({ fb, onUnknown, onHint, buttons = true, noHint = false, hintLeft, locked = false }) {
  return (
    <div className="relative shrink-0" style={{ width: u(118), height: u(54) }}>
      <AnimatePresence initial={false}>
        {!fb && buttons && (
          <motion.div key="btns" className="absolute inset-0 flex" style={{ gap: u(10), pointerEvents: locked ? 'none' : 'auto', filter: locked ? 'grayscale(1)' : 'none', transition: 'filter .2s' }} aria-disabled={locked}
            initial={{ opacity: 0, y: 12 }} animate={{ opacity: locked ? 0.45 : 1, y: 0 }} exit={{ opacity: 0, y: 30, transition: { duration: 0.14 } }}>
            <SquareBtn label="모르겠어요" icon={icUnknown} onPress={onUnknown} />
            {!noHint && <SquareBtn label="힌트" icon={icHint} onPress={onHint} badge={hintLeft} />}
          </motion.div>
        )}
      </AnimatePresence>
      {/* 땅에서 솟는 느낌 — 아래만 자르고 위는 넉넉하게(점프해도 머리가 잘리지 않게) */}
      <div className="pointer-events-none absolute overflow-hidden" style={{ left: u(-40), right: u(-36), bottom: u(-2), height: u(300) }}>
        <AnimatePresence>
          {fb && (
            <motion.div key={fb.good ? 'g' : 'b'} className="absolute flex justify-center" style={{ left: 0, right: 0, bottom: 0 }}
              initial={{ y: '105%' }} animate={{ y: 0 }} exit={{ y: '105%', transition: { duration: 0.15 } }}
              transition={{ delay: 0.06, type: 'spring', damping: 14, stiffness: 260 }}>
              <SpriteActor name={fb.good ? 'cheer' : 'comfort'} height={fb.good ? 149 : 145} />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}

/** 아래 왼쪽 작은 버튼(모르겠어요·힌트) */
function SquareBtn({ label, icon, onPress, badge }) {
  return (
    <span className="relative block">
      <Slab label={label} face="var(--c-FFFDF8,#FFFDF8)" edge="var(--c-D6C2A4,#D6C2A4)" base="var(--c-E6D5BA,#E6D5BA)" depth={4} radius={16} onPress={onPress} style={{ width: u(54), height: u(54) }}>
        <span className="flex h-full items-center justify-center"><Img src={icon} w={30} /></span>
      </Slab>
      {badge != null && (
        <span className="font-hv pointer-events-none absolute flex items-center justify-center" style={{ right: u(-5), top: u(-6), minWidth: u(20), height: u(20), padding: `0 ${u(5)}`, borderRadius: u(10), background: badge > 0 ? 'var(--c-F29A4A,#F29A4A)' : 'var(--c-C9B9A6,#C9B9A6)', border: `${u(1.6)} solid var(--c-FFFFFF,#FFFFFF)`, fontSize: u(11.5), color: '#fff' }}>{badge}</span>
      )}
    </span>
  )
}

/** 힌트를 다 썼을 때 — 힌트 돋보기 사기(보석 3개) */
function HintBuySheet({ close, gems, onBuy }) {
  const [busy, setBusy] = useState(false)
  return (
    <SheetFrame title="힌트를 다 썼어요" close={close}
      footer={(
        <div className="flex justify-center" style={{ gap: u(10) }}>
          <Slab label="닫기" face="var(--c-FFFDF8,#FFFDF8)" edge="var(--c-D6C2A4,#D6C2A4)" base="var(--c-E6D5BA,#E6D5BA)" depth={5} radius={16} onPress={close} style={{ width: u(120), height: u(52) }}>
            <span className="flex h-full items-center justify-center" style={{ fontSize: u(18), color: 'var(--c-7A6253,#7A6253)' }}>닫기</span>
          </Slab>
          <Slab label="보석 3개로 사기" face="var(--c-FD9F76,#FD9F76)" edge="var(--c-D17552,#D17552)" base="var(--c-E98660,#E98660)" depth={5} radius={16}
            onPress={async () => { if (busy) return; setBusy(true); try { await onBuy() } finally { setBusy(false) } }} style={{ width: u(190), height: u(52) }}>
            <span className="flex h-full items-center justify-center" style={{ fontSize: u(19), ...outlined('var(--c-C9663F,#C9663F)', 4) }}>보석 3개로 사기</span>
          </Slab>
        </div>
      )}>
      <div className="flex flex-col items-center text-center" style={{ padding: `${u(4)} 0 ${u(6)}` }}>
        <Img src={icHint} w={78} />
        <p className="hv-body break-keep" style={{ marginTop: u(10), fontSize: u(14.5), lineHeight: 1.55, color: SUB }}>
          오늘 무료 힌트 3번을 다 썼어요.<br />힌트 돋보기 1개로 힌트를 한 번 더 볼 수 있어요.
        </p>
        {gems != null && <p className="hv-body" style={{ marginTop: u(6), fontSize: u(13), color: 'var(--c-A08672,#A08672)' }}>내 보석 {gems}개</p>}
      </div>
    </SheetFrame>
  )
}

/** 20콤보 이상에서 틀렸을 때 — 콤보 방패로 지키기 · 그냥 끊기. 둘 중 하나로만 닫힌다(배경·뒤로가기로 안 닫힘) */
const COMBO_SAVE_MIN = 20
const COMBO_SHIELD_PRICE = 50

function ComboSaveSheet({ n, owned: initOwned, onSave, onGiveUp, openBuy, toast }) {
  const [busy, setBusy] = useState(false)
  const [owned, setOwned] = useState(initOwned)
  const has = owned > 0
  const run = (fn) => async () => { if (busy) return; setBusy(true); try { await fn() } finally { setBusy(false) } }
  const save = () => { if (!has) { feel.denied(); toast('콤보 방패를 먼저 채워 주세요'); return } run(onSave)() }
  return (
    <SheetFrame title={`${n} 콤보가 끊기려 해요!`}
      right={<CountChip icon={icComboShield} n={owned} label="콤보 방패 사기" onPress={() => openBuy((k) => setOwned((x) => k ?? x + 1))} />}
      footer={(
        <div className="flex justify-center" style={{ gap: u(10) }}>
          <Slab label="그냥 끊기" face="var(--c-FFFDF8,#FFFDF8)" edge="var(--c-D6C2A4,#D6C2A4)" base="var(--c-E6D5BA,#E6D5BA)" depth={5} radius={16} onPress={run(onGiveUp)} style={{ width: u(120), height: u(52) }}>
            <span className="flex h-full items-center justify-center" style={{ fontSize: u(18), color: 'var(--c-7A6253,#7A6253)' }}>그냥 끊기</span>
          </Slab>
          <MainSlab label="지키기" on={has} onPress={save} width={190} />
        </div>
      )}>
      <div className="flex justify-center" style={{ padding: `${u(6)} 0 ${u(10)}` }}>
        <Img src={icComboShield} w={96} />
      </div>
    </SheetFrame>
  )
}

/** 주황 주 버튼 — 꺼져 있어도 눌리면(onPress) 안내를 띄울 수 있게 늘 누를 수 있다 */
function MainSlab({ label, on, onPress, width }) {
  const T = on
    ? { face: 'var(--c-FD9F76,#FD9F76)', edge: 'var(--c-D17552,#D17552)', base: 'var(--c-E98660,#E98660)' }
    : { face: 'var(--c-EAE1D5,#EAE1D5)', edge: 'var(--c-D3C5B3,#D3C5B3)', base: 'var(--c-DDD0BF,#DDD0BF)' }
  return (
    <Slab label={label} face={T.face} edge={T.edge} base={T.base} depth={on ? 5 : 3} radius={16} onPress={onPress} style={{ width: u(width), height: u(52) }}>
      <span className="flex h-full items-center justify-center" style={{ fontSize: u(19), ...(on ? outlined('var(--c-C9663F,#C9663F)', 4) : { color: 'var(--c-B3A497,#B3A497)' }) }}>{label}</span>
    </Slab>
  )
}

/** 콤보 방패 사기 — 오른쪽 위 보석 칩(+ 누르면 보석 충전). 보석이 모자라면 구매하기가 꺼진다 */
function ItemBuySheet({ name, icon, price, gems: initGems, close, onCharge, onBought, toast }) {
  const [gems, setGems] = useState(initGems)
  const [busy, setBusy] = useState(false)
  const ok = gems == null || gems >= price
  const buy = async () => {
    if (!ok) { feel.denied(); toast('보석을 먼저 충전해 주세요'); return }
    if (busy) return
    setBusy(true)
    try { await onBought(); close() } catch (e) { setBusy(false); feel.denied(); toast(/not_enough_gems/.test(String(e?.message)) ? '보석을 먼저 충전해 주세요' : '사지 못했어요. 잠시 뒤 다시 해 주세요') }
  }
  return (
    <SheetFrame title={name} right={<CountChip icon={gemIc} n={gems} label="보석 충전" onPress={() => onCharge(setGems)} />}
      footer={(
        <div className="flex justify-center" style={{ gap: u(10) }}>
          <Slab label="취소" face="var(--c-FFFDF8,#FFFDF8)" edge="var(--c-D6C2A4,#D6C2A4)" base="var(--c-E6D5BA,#E6D5BA)" depth={5} radius={16} onPress={close} style={{ width: u(120), height: u(52) }}>
            <span className="flex h-full items-center justify-center" style={{ fontSize: u(18), color: 'var(--c-7A6253,#7A6253)' }}>취소</span>
          </Slab>
          <MainSlab label="구매하기" on={ok} onPress={buy} width={190} />
        </div>
      )}>
      <div className="flex flex-col items-center" style={{ padding: `${u(6)} 0 ${u(8)}` }}>
        <Img src={icon} w={88} />
        <span className="hv-body flex items-center" style={{ marginTop: u(8), gap: u(4), fontSize: u(16), color: 'var(--c-6E5A4E,#6E5A4E)' }}>
          <Img src={gemIc} w={18} />{price}
        </span>
      </div>
    </SheetFrame>
  )
}

/** 모르겠어요·힌트 — 잘못 눌렀을 수 있으니 한 번 더 묻는다 */
function AskSheet({ title, icon, text, yes, close, onYes }) {
  return (
    <SheetFrame title={title} close={close}
      footer={(
        <div className="flex justify-center" style={{ gap: u(10) }}>
          <Slab label="취소" face="var(--c-FFFDF8,#FFFDF8)" edge="var(--c-D6C2A4,#D6C2A4)" base="var(--c-E6D5BA,#E6D5BA)" depth={5} radius={16} onPress={close} style={{ width: u(120), height: u(52) }}>
            <span className="flex h-full items-center justify-center" style={{ fontSize: u(18), color: 'var(--c-7A6253,#7A6253)' }}>취소</span>
          </Slab>
          <Slab label={yes} face="var(--c-FD9F76,#FD9F76)" edge="var(--c-D17552,#D17552)" base="var(--c-E98660,#E98660)" depth={5} radius={16} onPress={onYes} style={{ width: u(180), height: u(52) }}>
            <span className="flex h-full items-center justify-center" style={{ fontSize: u(19), ...outlined('var(--c-C9663F,#C9663F)', 4) }}>{yes}</span>
          </Slab>
        </div>
      )}>
      <div className="flex flex-col items-center text-center" style={{ padding: `${u(4)} 0 ${u(6)}` }}>
        <Img src={icon} w={72} />
        <p className="hv-body whitespace-pre-line break-keep" style={{ marginTop: u(10), fontSize: u(14.5), lineHeight: 1.55, color: SUB }}>{text}</p>
      </div>
    </SheetFrame>
  )
}

/** 채점 / 다음 버튼 */
function MainBtn({ label, on, onPress, arrow }) {
  const T = on
    ? { face: 'var(--c-FD9F76,#FD9F76)', edge: 'var(--c-D17552,#D17552)', base: 'var(--c-E98660,#E98660)', stroke: 'var(--c-C9663F,#C9663F)' }
    : { face: 'var(--c-EAE1D5,#EAE1D5)', edge: 'var(--c-D3C5B3,#D3C5B3)', base: 'var(--c-DDD0BF,#DDD0BF)', stroke: null }
  return (
    <Slab label={label} face={T.face} edge={T.edge} base={T.base} depth={on ? 5 : 3} radius={18} onPress={on ? onPress : undefined}
      className="flex-1" style={{ height: u(54), cursor: on ? 'pointer' : 'default' }}>
      <span className="flex h-full items-center justify-center" style={{ gap: u(4) }}>
        <span style={{ fontSize: u(21), lineHeight: 1, ...(on ? outlined(T.stroke, 4.5) : { color: 'var(--c-B3A497,#B3A497)' }) }}>{label}</span>
        {arrow && on && (
          <svg viewBox="0 0 12 18" aria-hidden style={{ width: u(10), height: u(15) }}>
            <path d="M3 3 L9 9 L3 15" stroke={T.stroke} strokeWidth="5.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M3 3 L9 9 L3 15" stroke="var(--c-FFFFFF,#FFFFFF)" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </span>
    </Slab>
  )
}

function ConfirmLeave({ close, onLeave }) {
  return (
    <SheetFrame title="학습을 그만할까요?" close={close}
      footer={(
        <div className="flex justify-center" style={{ gap: u(10) }}>
          <Slab label="그만하기" face="var(--c-FFFDF8,#FFFDF8)" edge="var(--c-D6C2A4,#D6C2A4)" base="var(--c-E6D5BA,#E6D5BA)" depth={5} radius={16} onPress={onLeave} style={{ width: u(130), height: u(52) }}>
            <span className="flex h-full items-center justify-center" style={{ fontSize: u(18), color: 'var(--c-7A6253,#7A6253)' }}>그만하기</span>
          </Slab>
          <Slab label="계속하기" face="var(--c-FD9F76,#FD9F76)" edge="var(--c-D17552,#D17552)" base="var(--c-E98660,#E98660)" depth={5} radius={16} onPress={close} style={{ width: u(180), height: u(52) }}>
            <span className="flex h-full items-center justify-center" style={{ fontSize: u(20), ...outlined('var(--c-C9663F,#C9663F)', 4) }}>계속하기</span>
          </Slab>
        </div>
      )}>
      <div className="flex flex-col items-center text-center" style={{ padding: `${u(4)} 0 ${u(6)}` }}>
        <img src={heyPuzzled} alt="" draggable={false} className="pointer-events-none select-none object-contain" style={{ height: u(124), width: 'auto' }} />
      </div>
    </SheetFrame>
  )
}

function MoreRow({ label, sub, onPress, danger }) {
  return (
    <button type="button" onClick={onPress} className="flex w-full items-center text-left"
      style={{ minHeight: u(56), padding: `0 ${u(4)}`, borderBottom: `${u(1.2)} solid var(--c-EFE5D6,#EFE5D6)` }}>
      <span className="flex-1">
        <span className="block" style={{ fontSize: u(16), color: danger ? 'var(--c-C4503F,#C4503F)' : INK }}>{label}</span>
        {sub && <span className="hv-body block" style={{ fontSize: u(12.5), color: SUB }}>{sub}</span>}
      </span>
    </button>
  )
}

function MoreSheet({ close, onReport, onLeave, onQuiz }) {
  return (
    <SheetFrame title="더보기" close={close}>
      <FeelToggles style={{ margin: `${u(2)} 0 ${u(14)}` }} />
      <MoreRow label="문제 유형" sub="문제 방향 · 듣기 문제 · 자동 읽기 — 지금 문제부터 바로 바뀌어요" onPress={() => { close(); onQuiz() }} />
      <MoreRow label="이 문제 신고하기" sub="뜻이나 보기가 이상하면 알려 주세요" onPress={() => { close(); onReport() }} />
      <MoreRow label="학습 그만하기" danger onPress={() => { close(); onLeave() }} />
    </SheetFrame>
  )
}

/** 학습 준비 중 · 풀 단어 없음 · 오류 */
function Waiting({ phase, mode, reason, onHome, onRetry, onMore, onShop }) {
  const isNew = mode === 'new'
  const T = {
    loading: { title: isNew ? '새 단어를 고르는 중' : mode === 'sentence' ? '예문을 고르는 중' : '오늘 볼 단어를 고르는 중', sub: '잠깐만 기다려 주세요', art: 'search' },
    empty: reason === 'daily_limit_or_no_words'
      ? { title: '오늘 새 단어는 다 배웠어요', sub: '내일 또 새 단어를 준비해 둘게요.\n단어장에 단어를 더 담아도 좋아요.', art: 'wave' }
      : isNew
        ? { title: '배울 새 단어를 다 배웠어요', sub: '단어장의 단어를 모두 배웠어요!\n상점에서 새 단어장을 골라 볼까요?', art: 'wave' }
        : reason === 'no_sentence'
          ? { title: '예문이 있는 단어가 없어요', sub: '단어 학습을 조금 더 한 뒤\n실전 예문에 도전해 봐요.', art: 'puzzled' }
          : { title: '지금 복습할 단어가 없어요', sub: '신규 단어 학습으로\n새 단어부터 배워 볼까요?', art: 'wave' },
    error: { title: '학습을 불러오지 못했어요', sub: reason || '잠시 뒤 다시 시도해 주세요.', art: 'puzzled' },
  }[phase]
  return (
    <div className="relative flex h-[100dvh] w-full flex-col items-center justify-center overflow-hidden font-hv" style={{ ...UNIT_STYLE, background: 'var(--hv-page)', color: INK }}>
      <Backdrop />
      <motion.div className="relative flex flex-col items-center text-center" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
        <motion.div animate={phase === 'loading' ? { y: [0, -8, 0] } : {}} transition={{ repeat: Infinity, duration: 0.9 }}>
          <img src={STILL[T.art]} alt="" draggable={false} className="pointer-events-none select-none object-contain" style={{ height: u(160), width: 'auto' }} />
        </motion.div>
        <p style={{ marginTop: u(14), fontSize: u(22) }}>{T.title}</p>
        <p className="hv-body whitespace-pre-line" style={{ marginTop: u(8), fontSize: u(14.5), lineHeight: 1.5, color: SUB }}>{T.sub}</p>
      </motion.div>
      {phase !== 'loading' && (
        <div className="relative flex" style={{ marginTop: u(28), gap: u(10) }}>
          <Slab label="홈으로" face="var(--c-FFFDF8,#FFFDF8)" edge="var(--c-D6C2A4,#D6C2A4)" base="var(--c-E6D5BA,#E6D5BA)" depth={5} radius={16} onPress={onHome} style={{ width: u(130), height: u(52) }}>
            <span className="flex h-full items-center justify-center" style={{ fontSize: u(18), color: 'var(--c-7A6253,#7A6253)' }}>홈으로</span>
          </Slab>
          {phase === 'empty' && reason === 'daily_limit_or_no_words' && (
            <Slab label="더 배울래요" face="var(--c-7FD3C2,#7FD3C2)" edge="var(--c-4FA896,#4FA896)" base="var(--c-63BBA9,#63BBA9)" depth={5} radius={16} onPress={onMore} style={{ width: u(150), height: u(52) }}>
              <span className="flex h-full items-center justify-center" style={{ fontSize: u(19), ...outlined('var(--c-3E9483,#3E9483)', 4) }}>더 배울래요</span>
            </Slab>
          )}
          {phase === 'empty' && isNew && reason !== 'daily_limit_or_no_words' && (
            <Slab label="상점 가기" face="var(--c-FD9F76,#FD9F76)" edge="var(--c-D17552,#D17552)" base="var(--c-E98660,#E98660)" depth={5} radius={16} onPress={onShop} style={{ width: u(150), height: u(52) }}>
              <span className="flex h-full items-center justify-center" style={{ fontSize: u(19), ...outlined('var(--c-C9663F,#C9663F)', 4) }}>상점 가기</span>
            </Slab>
          )}
          {phase === 'error' && (
            <Slab label="다시 시도" face="var(--c-FD9F76,#FD9F76)" edge="var(--c-D17552,#D17552)" base="var(--c-E98660,#E98660)" depth={5} radius={16} onPress={onRetry} style={{ width: u(150), height: u(52) }}>
              <span className="flex h-full items-center justify-center" style={{ fontSize: u(19), ...outlined('var(--c-C9663F,#C9663F)', 4) }}>다시 시도</span>
            </Slab>
          )}
        </div>
      )}
    </div>
  )
}

const PICK_MAX = 10

/** 신규 단어 직접 고르기(설정 '매번 직접 고르기') — 아직 안 심은 단어 목록에서 배울 단어를 고른다 */
function PickWords({ data, onStart, onClose }) {
  const [sel, setSel] = useState([])
  const toggle = (id) => {
    feel.pick()
    setSel((x) => (x.includes(id) ? x.filter((y) => y !== id) : x.length >= PICK_MAX ? x : [...x, id]))
  }
  const words = data?.words || []
  return (
    <div className="relative flex h-[100dvh] w-full flex-col overflow-hidden font-hv" style={{ ...UNIT_STYLE, background: 'var(--hv-page)', color: INK }}>
      <Backdrop />
      <div className="relative mx-auto w-full shrink-0" style={{ maxWidth: u(560), padding: `${padTop(52)} ${u(23)} 0` }}>
        <div className="relative flex items-center justify-center">
          <span className="absolute left-0"><RoundBtn label="닫기" size={36} onPress={onClose}><IcClose /></RoundBtn></span>
          <h1 style={{ fontSize: u(22) }}>배울 단어 고르기</h1>
        </div>
        <p className="hv-body text-center" style={{ marginTop: u(8), fontSize: u(13.5), color: SUB }}>
          아직 배우지 않은 단어 {data?.total ?? words.length}개 · 최대 {PICK_MAX}개까지 골라요
        </p>
      </div>
      <div className="relative min-h-0 flex-1 overflow-y-auto" style={{ scrollbarWidth: 'none' }}>
        <div className="mx-auto flex flex-col" style={{ width: COL, gap: u(8), padding: `${u(14)} 0 ${u(16)}` }}>
          {words.map((w) => {
            const on = sel.includes(w.id)
            return (
              <button key={w.id} type="button" onClick={() => toggle(w.id)} className="flex w-full items-center text-left"
                style={{ minHeight: u(58), padding: `${u(8)} ${u(14)}`, gap: u(12), borderRadius: u(14), background: on ? 'var(--c-FFF4E2,#FFF4E2)' : 'var(--c-FFFDF8,#FFFDF8)', border: `${u(2)} solid ${on ? 'var(--c-F29A4A,#F29A4A)' : 'var(--c-E6D8C2,#E6D8C2)'}` }}>
                <span className="flex shrink-0 items-center justify-center" style={{ width: u(24), height: u(24), borderRadius: u(8), background: on ? 'var(--c-F29A4A,#F29A4A)' : 'var(--c-FFFFFF,#FFFFFF)', border: `${u(2)} solid ${on ? 'var(--c-F29A4A,#F29A4A)' : 'var(--c-D9C7AE,#D9C7AE)'}` }}>
                  {on && <svg viewBox="0 0 12 10" style={{ width: u(12), height: u(10) }}><path d="M1.5 5.2 L4.6 8 L10.5 1.6" stroke="var(--c-FFFFFF,#FFFFFF)" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>}
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="break-words" style={{ fontSize: u(18), lineHeight: 1.2 }}>{w.word}</span>
                  <span className="hv-body truncate" style={{ marginTop: u(2), fontSize: u(13), color: SUB }}>{w.meaning}</span>
                </span>
                {w.level && <span className="hv-body shrink-0" style={{ padding: `${u(2)} ${u(8)}`, borderRadius: u(8), background: 'var(--c-F3E6D2,#F3E6D2)', fontSize: u(12), color: 'var(--c-7A6253,#7A6253)', fontWeight: 700 }}>{w.level}</span>}
              </button>
            )
          })}
        </div>
      </div>
      <div className="relative mx-auto flex shrink-0" style={{ width: COL, padding: `${u(8)} 0 ${padBot(22)}` }}>
        <MainBtn label={sel.length ? `${sel.length}개 배우기` : '단어를 골라 주세요'} on={sel.length > 0} arrow onPress={() => onStart(sel)} />
      </div>
    </div>
  )
}

/** 진행 표시 — 단어 학습: 문제 번호 / 신규: 단어 번호 / 복습 중: '복습' */
/**
 * 문제가 남은 높이보다 크면 통째로 줄여(transform scale) 한 화면에 다 들어오게 한다 — 스크롤 없이.
 * 줄이는 비율은 슬라이드마다 처음 한 번 정하고, 내용이 커지면(조각을 놓아도 높이는 고정이라 드묾) 다시 잰다.
 */
function FitBox({ children }) {
  const outer = useRef(null)
  const inner = useRef(null)
  const [k, setK] = useState(1)
  const [h, setH] = useState(null)
  useLayoutEffect(() => {
    const o = outer.current
    const i = inner.current
    if (!o || !i) return undefined
    const fit = () => {
      const area = o.closest('[data-fit-area]')
      if (!area) return
      // 남은 높이 = 영역 높이 - 이 상자 위쪽까지 - 슬라이드 아래 여백(화면 크기에 따라 u 로 커지므로 실제 값을 읽는다)
      const top = o.getBoundingClientRect().top - area.getBoundingClientRect().top + area.scrollTop
      const padB = parseFloat(getComputedStyle(o.parentElement).paddingBottom) || 0
      const avail = area.clientHeight - top - padB - 2
      const need = i.offsetHeight
      const nk = need > avail && avail > 0 ? Math.max(0.5, avail / need) : 1
      setK(nk)
      setH(need * nk)
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(i)
    const area = o.closest('[data-fit-area]')
    if (area) ro.observe(area)
    return () => ro.disconnect()
  }, [])
  return (
    <div ref={outer} className="relative w-full" style={{ height: h ?? 'auto' }}>
      <div ref={inner} className="w-full" style={{ transform: k < 1 ? `scale(${k})` : 'none', transformOrigin: 'top center' }}>{children}</div>
    </div>
  )
}

/** 이 문제를 맞히면 진행 숫자(n)가 오르는지 — 단어마다 한 번. 신규 학습은 '알고 있음' 또는 익히기 마지막 문제·복습에서 */
const counts = (it) => it?.kind === 'q' && (it.role === 'main' || it.role === 'retry' || it.role === 'pretest' || (it.role === 'learn' && it.last))

/** 맞힌 보기에서 진행 숫자로 날아가는 빛 — 도착하면 숫자가 오른다 */
function FlyOrb({ from, to, onArrive }) {
  useEffect(() => { const t = setTimeout(onArrive, 520); return () => clearTimeout(t) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const mid = { x: (from.x + to.x) / 2 + (from.x < to.x ? -40 : 40), y: Math.min(from.y, to.y) + (from.y - to.y) * 0.35 }
  return (
    <motion.span aria-hidden className="pointer-events-none fixed z-[60]" style={{ left: 0, top: 0, width: 0, height: 0 }}
      initial={{ x: from.x, y: from.y }} animate={{ x: [from.x, mid.x, to.x], y: [from.y, mid.y, to.y] }} transition={{ duration: 0.52, times: [0, 0.45, 1], ease: 'easeIn' }}>
      <motion.span className="absolute rounded-full" style={{ left: -11, top: -11, width: 22, height: 22, background: 'radial-gradient(circle, var(--c-FFFBE0,#FFFBE0) 0%, var(--c-FFE071,#FFE071) 45%, rgba(255,200,60,0) 72%)', boxShadow: '0 0 14px 6px rgba(255,214,80,.55)' }}
        initial={{ scale: 0.4 }} animate={{ scale: [0.4, 1.35, 0.8] }} transition={{ duration: 0.52 }} />
      <svg viewBox="0 0 20 20" className="absolute" style={{ left: -7, top: -7, width: 14, height: 14 }}>
        <path d="M10 0 C11 7 13 9 20 10 C13 11 11 13 10 20 C9 13 7 11 0 10 C7 9 9 7 10 0 Z" fill="var(--c-FFFFFF,#FFFFFF)" />
      </svg>
    </motion.span>
  )
}

/**
 * /v2/study?mode=review|plant — 학습 화면(더미).
 * 슬라이드 줄(session.js)을 한 장씩 보여 준다: 문제 · 안내 · 새 단어 정보.
 * 위: 닫기 · 진행 · 더보기 / 가운데: 슬라이드 / 그 아래: 피드백 자리(항상 같은 높이) / 아래: 모르겠어요 · 힌트 · 채점→다음
 * 확인용: ?q=match|spell|sentence (단어 학습에서 그 유형부터 — sentence 는 실전 예문 단계부터)
 */
export default function LearnScreen() {
  const navigate = useNavigate()
  const location = useLocation()
  const [params] = useSearchParams()
  const ov = useOverlay()
  const mode = params.get('mode') === 'plant' ? 'new' : params.get('mode') === 'sentence' ? 'sentence' : 'review'
  const me = useMe()
  const recall = mode === 'review' && !!me.data?.lab?.recall_first // 먼저 떠올려 보기 — 단어 학습에만(새 단어·실전 예문 제외)

  const dirRef = useRef(null)
  const sidRef = useRef(null)
  const optsRef = useRef({}) // 학습 설정 — 문제 방향·듣기 문제·자동 읽기
  const wordsRef = useRef(null)
  const makeDir = (words) => (mode === 'new' ? newDirector(words, optsRef.current) : mode === 'sentence' ? sentenceDirector(words, optsRef.current) : reviewDirector(words, optsRef.current))
  const build = (words) => {
    wordsRef.current = words
    const dir = mode === 'new' ? newDirector(words, optsRef.current) : mode === 'sentence' ? sentenceDirector(words, optsRef.current) : reviewDirector(words, optsRef.current)
    dirRef.current = dir
    const want = params.get('q')
    let items = dir.initial()
    let at = 0
    if (want) at = Math.max(0, items.findIndex((x) => x.q?.type === want))
    return { queue: items, pos: at }
  }
  const [{ queue, pos }, setSlides] = useState({ queue: [], pos: 0 })
  const [ready, setReady] = useState(false)
  const [result, setResult] = useState(null)
  const [answers, setAnswers] = useState([]) // 문제별 채점 결과(결과 화면용)
  const hintUsed = useRef(false) // 이 문제에서 힌트를 썼는지(결과 화면 '힌트 도움' 표시용)
  const [run, setRun] = useState(0) // 이번 학습의 연속 정답 — Nice!·Awesome! 피드백
  const runRef = useRef(0)
  runRef.current = run
  const [comboFlash, setComboFlash] = useState(null) // { n, id } — 머리 진행 칸 옆에 잠깐 뜨는 Nice!·Awesome!
  const [streak, setStreak] = useState(0) // 전역 연속 정답(서버 user_combo) — 3부터 콤보 단어, 5·10·20… 안내 슬라이드
  const [phase, setPhase] = useState('loading') // loading | empty | error | play | done
  const [empty, setEmpty] = useState(null)
  const [reward, setReward] = useState(null) // 완료 응답(보석·업적)
  const [farm, setFarm] = useState(null) // 오늘 첫 학습이면 { before, after, days } — 결과 사이 물 주기 장면
  const homeBefore = useRef(null)
  const startAt0 = useRef(Date.now())
  const qAt = useRef(Date.now()) // 이 문제를 연 시각(풀이 시간 기록)
  const chainOk = useRef({}) // 신규 단어 익히기 줄 — 단어별로 모두 맞혔는지
  const [seconds, setSeconds] = useState(0)
  const qref = useRef(null)
  // 진행 n / m — m: 이번 학습 단어 수, n: 맞힌 단어 수(맞힐 때 보기에서 빛이 날아와 오른다)
  const [doneN, setDoneN] = useState(0)
  const doneIds = useRef(new Set()) // 날아가는 중인 것까지 포함 — 같은 단어를 두 번 세지 않는다
  const [orbs, setOrbs] = useState([])
  const [bump, setBump] = useState(0)
  const countRef = useRef(null)
  const slideRef = useRef(null)
  const flyFrom = (el, w) => {
    if (doneIds.current.has(w.id)) return
    doneIds.current.add(w.id)
    const t = countRef.current?.getBoundingClientRect()
    const f = el?.getBoundingClientRect()
    if (!t || !f) { setDoneN((x) => x + 1); return }
    const id = `${w.id}-${Date.now()}`
    setOrbs((o) => [...o, { id, from: { x: f.left + f.width / 2, y: f.top + f.height / 2 }, to: { x: t.left + t.width / 2, y: t.top + t.height / 2 } }])
  }
  const arrive = (id) => { setOrbs((o) => o.filter((x) => x.id !== id)); setDoneN((x) => x + 1); setBump((b) => b + 1); feel.orbArrive() }

  // 세션 시작 — 서버가 단어 묶음을 주고, 문제는 여기서 만든다. 더미 모드는 더미 단어.
  const [cands, setCands] = useState(null)
  const [items, setItems] = useState(null) // 학습 아이템 — { combo, hint, free_hint, gems }
  const itemsRef = useRef(null)
  itemsRef.current = items
  // 확인용(개발 서버만): ?combo=25 → 콤보 지키기 시트를 바로 연다
  useEffect(() => { if (!import.meta.env.DEV || !params.get('combo')) return undefined; const t = setTimeout(() => openComboSave(+params.get('combo')), 1800); return () => clearTimeout(t) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const focusUsed = useRef(false)
  const comboHit = useRef(0) // 이번 채점으로 넘어선 콤보 축하 기준(5·10·20…) — 다음 슬라이드 앞에 안내
  const firstIdRef = useRef(null)
  const start = useCallback(async (force = false, ids = null) => {
    setPhase('loading'); setReward(null); setAnswers([]); setStreak(0); setRun(0); runRef.current = 0; setComboFlash(null); setResult(null); setReady(false); setDoneN(0); setOrbs([]); doneIds.current = new Set()
    hintUsed.current = false; chainOk.current = {}; firstIdRef.current = null
    try {
      try { const st = await getSettings(); optsRef.current = { ...(st?.study || {}), recall: mode === 'review' && !!(st?.lab?.recall_first || recall) } } catch { optsRef.current = { recall } }
      if (import.meta.env.DEV && params.get('recall') === '1') optsRef.current.recall = true // 확인용: 먼저 떠올려 보기 켜기
      if (import.meta.env.DEV && params.get('listen') === 'all') optsRef.current._listenAll = true // 확인용: 모든 문제를 듣기로
      // 화면이 꺼진 사이 앱이 정리돼 다시 켜졌다면 — 하던 학습을 그 문제부터 이어 간다
      const snap = !force && !ids && !location.state?.focus && !location.state?.ids ? peekSnap(mode) : null
      if (snap && !(snap.uid && me.data?.id && snap.uid !== me.data.id)) {
        focusUsed.current = true
        optsRef.current = { ...optsRef.current, ...(snap.opts || {}) }
        wordsRef.current = snap.words
        const dir = makeDir(snap.words)
        dir.revive(snap.dir)
        dirRef.current = dir
        sidRef.current = snap.sid || null
        setAnswers(snap.answers || []); setRun(snap.run || 0); runRef.current = snap.run || 0
        setDoneN(snap.doneN || 0); doneIds.current = new Set(snap.doneIds || [])
        chainOk.current = snap.chain || {}
        getItems().then((it) => { setItems(it); if (mode !== 'new') setStreak(it?.streak?.status === 'AT_RISK' ? 0 : it?.streak?.current || 0) }).catch(() => {})
        setSlides({ queue: snap.queue, pos: Math.min(snap.pos || 0, snap.queue.length - 1) })
        startAt0.current = Date.now() - (snap.elapsed || 0); qAt.current = Date.now()
        setFarm(null); homeBefore.current = null
        getHome().then((h) => { homeBefore.current = h?.streak || null }).catch(() => {})
        setPhase('play')
        return
      }
      clearSnap()
      // 설정 '매번 직접 고르기' — 먼저 고르는 화면
      if (mode === 'new' && !ids && optsRef.current.new_order === 'pick') {
        const c = await getNewCandidates()
        if (!c?.words?.length) { setEmpty('no_words'); setPhase('empty'); return }
        setCands(c); setPhase('pick'); return
      }
      let words
      if (MOCK_ON) { words = mode === 'new' ? DUMMY_NEW : DUMMY_REVIEW; sidRef.current = null }
      else {
        // 통계에서 들어온 '취약 단어 복습하기'(focus=weak)·'이 단어 복습하기'(ids) 는 그 단어만
        // 처음 한 번만 — 결과의 '다음 학습'은 평소 단어 학습으로
        const first = !focusUsed.current
        focusUsed.current = true
        const focus = first && mode === 'review' && !ids ? location.state?.focus : null
        const fIds = first && mode === 'review' && !ids ? location.state?.ids : null
        const res = await startStudy(mode === 'new' ? 'plant' : 'review', { force: force === true, ids: ids || fIds, focus })
        sidRef.current = res?.session_id || null
        words = res?.words || []
        // 오늘 신규 학습 개수를 채웠어도 막지 않고 이어서 배운다(데일리 챌린지에 10/5 처럼 넘쳐 보임).
        // 배울 단어가 정말 없을 때만 빈 화면 → 상점으로
        if (!words.length && mode === 'new' && res?.empty_reason === 'daily_limit_or_no_words' && force !== true) {
          const more = await startStudy('plant', { force: true })
          sidRef.current = more?.session_id || null
          words = more?.words || []
          if (!words.length) { setEmpty('no_words'); setPhase('empty'); return }
        }
        if (!words.length) { setEmpty(res?.empty_reason || 'no_words'); setPhase('empty'); return }
      }
      if (mode === 'sentence' && !words.some(canSentence)) { setEmpty('no_sentence'); setPhase('empty'); return }
      getItems().then((it) => { setItems(it); if (mode !== 'new') setStreak(it?.streak?.status === 'AT_RISK' ? 0 : it?.streak?.current || 0) }).catch(() => {})
      setSlides(build(words))
      startAt0.current = Date.now(); qAt.current = Date.now()
      setFarm(null); homeBefore.current = null
      getHome().then((h) => { homeBefore.current = h?.streak || null }).catch(() => {})
      setPhase('play')
    } catch (e) {
      setEmpty(e?.message || '')
      setPhase('error')
    }
  }, [mode]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { start(false) }, [start])
  // 슬라이드가 바뀔 때마다 지금 상태를 보관(앱이 정리돼도 이어 하기)
  useEffect(() => {
    if (phase !== 'play' || !dirRef.current?.snap || !queue.length || !wordsRef.current) return
    saveSnap({
      v: 1, mode, uid: me.data?.id || null, sid: sidRef.current, words: wordsRef.current, opts: optsRef.current,
      dir: dirRef.current.snap(), queue, pos, answers, run: runRef.current, doneN, doneIds: [...doneIds.current],
      chain: chainOk.current, elapsed: Date.now() - startAt0.current,
    })
  }, [phase, queue, pos, answers]) // eslint-disable-line react-hooks/exhaustive-deps
  // 학습 중에는 새 빌드 감지 새로고침(buildVersion)을 미룬다 — 백그라운드에 다녀와도 학습이 이어지게
  useEffect(() => beginStudySession(), [])
  useEffect(() => { preloadSprites() }, [])

  const item = queue[pos] || { kind: 'none', id: 'none' }
  const q = item.kind === 'q' ? item.q : null
  const graded = !!result

  // 채점 결과를 서버에 남긴다(실패해도 학습은 계속). 단어당 FSRS 기록은 한 번 — 서버가 중복을 막는다.
  const report = (r) => {
    const sid = sidRef.current
    if (!sid || !r?.items) return
    const time = Date.now() - qAt.current
    const type = typeOf(q)
    r.items.forEach((x) => {
      const body = { user_voca_id: x.w.id, type, correct: !!x.ok, time_taken_ms: time, hint_used: hintUsed.current ? 1 : 0 }
      if (x.picked && !x.ok) body.picked_id = x.picked
      if (item.role === 'pretest') {
        // 알면 바로 기록(이미 아는 단어) / 모르면 흐름만 — 익히기를 마친 뒤 기록한다
        if (x.ok) { body.record = true; body.type = 'spell' } else body.graded = false
      } else if (item.role === 'main') body.record = true
      else if (item.role === 'learn') {
        if (!x.ok) chainOk.current[x.w.id] = false
        if (item.last) { body.record = true; body.correct = chainOk.current[x.w.id] !== false && !!x.ok }
      } else if (item.role === 'retry') body.retry = true
      recordAnswer(sid, body)
    })
  }

  const finish = async () => {
    clearSnap()
    setSeconds(Math.round((Date.now() - startAt0.current) / 1000))
    setPhase('done')
    let r = null
    if (sidRef.current) {
      try { r = await completeStudy(sidRef.current); setReward(r) } catch { /* 결과 화면은 그대로 보여 준다 */ }
    } else if (MOCK_ON) setReward({ gem: { before: 180, after: 185 }, achievements: [{ name: '노력왕', level: 2 }] }) // 더미: 보석·업적 장면 확인용
    // 연속 학습 — 이번 학습으로 오늘 연속 기록을 채웠으면 농장에 물 주기(더미 모드는 늘 보여 준다).
    // 서버 결과(streak.qualified_now)를 먼저 믿고, 없으면 시작 때 받아 둔 홈 상태(studied_today)로 판단한다.
    const b = homeBefore.current
    const qualified = MOCK_ON || r?.streak?.qualified_now || (r?.streak == null && b && !b.studied_today)
    if (qualified) {
      let after = null
      try { after = MOCK_ON ? null : (await getHome())?.streak } catch { /* 아래 추정값 */ }
      const bf = b?.farm || (after?.farm ? { ...after.farm, stage: Math.max(0, after.farm.stage - 1), days: after.farm.days.map((d, i) => (i === after.farm.today_idx ? { ...d, state: 'today' } : d)) } : null)
      if (bf) {
        const ti = bf.today_idx
        const est = { ...bf, stage: Math.min(7, bf.stage + 1), days: bf.days.map((d, i) => (i === ti ? { ...d, state: 'studied' } : d)) }
        const af = after?.farm && after.farm.stage > bf.stage ? after.farm : est
        const days = r?.streak?.days ?? after?.days ?? ((b?.days ?? 0) + 1)
        setFarm({ before: bf, after: af, days, prevDays: b?.days ?? Math.max(0, days - 1) })
      }
    }
    invalidateQuery(['v2', 'home'])
  }

  const leave = useCallback(() => {
    clearSnap()
    if (location.state?.fromHome) navigate(-1)
    else navigate('/v2', { replace: true })
  }, [location.state, navigate])

  const askLeave = () => ov.openSheet(({ close }) => <ConfirmLeave close={close} onLeave={() => { close(); setTimeout(leave, 0) }} />, { title: '학습 그만하기', bare: true })
  // 문제 유형 바꾸기 — 설정을 고치고, 채점 전이면 지금 문제부터 / 채점 뒤면 다음 문제부터 새 방향으로
  const changeQuiz = (patch) => {
    if (!patch) return
    Object.assign(optsRef.current, patch)
    if (!('quiz_dir' in patch) && !('quiz_listen' in patch)) { setSlides((x) => ({ ...x })); return }
    setSlides(({ queue: qs, pos: p }) => ({ queue: rebuildFrom(qs, result ? p + 1 : p, dirRef.current.words, optsRef.current), pos: p }))
    if (!result) { setReady(false); hintUsed.current = false }
  }
  const openQuiz = () => ov.openSheet(({ close }) => <QuizSheet close={close} onChange={changeQuiz} />, { title: '문제 유형', bare: true })
  const openMore = () => ov.openSheet(({ close }) => <MoreSheet close={close} onReport={() => ov.toast('신고를 보냈어요. 고마워요!')} onLeave={askLeave} onQuiz={openQuiz} />, { title: '더보기', bare: true })

  // 보석이 모자라면 학습을 그대로 둔 채 충전 시트를 올리고, 충전이 끝나면 then() 으로 하던 일을 이어 한다
  const gemShort = (e) => /not_enough_gems|보석이 부족/.test(String(e?.message || e || ''))
  const openCharge = (reason, then) => ov.openSheet(({ close }) => (
    <GemSheet close={close} reason={reason} onCharged={(total) => { setItems((x) => (x ? { ...x, gems: total } : x)); setTimeout(then, 320) }} />
  ), { title: '보석 충전', bare: true })

  // 콤보 방패 사기(보석 칩 + → 보석 충전) — 콤보 시트 위에 쌓이고, 사면 닫혀 콤보 시트로 돌아간다
  const openComboBuy = (onDone) => ov.openSheet(({ close }) => (
    <ItemBuySheet name="콤보 방패" icon={icComboShield} price={COMBO_SHIELD_PRICE} gems={itemsRef.current?.gems} close={close} toast={ov.toast}
      onCharge={(setGems) => openCharge(null, () => setGems(itemsRef.current?.gems))}
      onBought={async () => {
        if (MOCK_ON) { onDone(); feel.purchase(); return }
        await buyShop({ kind: 'item', id: 'combo', qty: 1 })
        feel.purchase()
        const it = await getItems().catch(() => null)
        if (it) setItems(it)
        onDone(it?.combo)
      }} />
  ), { title: '콤보 방패', bare: true })

  const openComboSave = (n) => { preloadShieldFx(); ov.openSheet(({ close }) => {
    const save = async () => {
      try {
        if (MOCK_ON) { setStreak(n); close(); feel.shield(); playShieldFx('combo', `${n} 콤보를 지켰어요!`); return }
        await recordsFlushed()
        // 방금 틀린 기록이 서버에 닿은 뒤 되살린다(AT_RISK 가 된 다음)
        let it
        for (let i = 0; i < 3; i += 1) {
          try { it = await spendItem('combo'); break } catch (e) { if (i === 2) throw e; await new Promise((res) => setTimeout(res, 400)) }
        }
        setItems(it)
        setStreak(it?.streak?.current ?? n)
        close(); feel.shield(); playShieldFx('combo', `${n} 콤보를 지켰어요!`)
      } catch (e) {
        ov.toast('콤보를 지키지 못했어요. 잠시 뒤 다시 해 주세요')
      }
    }
    return <ComboSaveSheet n={n} owned={itemsRef.current?.combo || 0} onSave={save} openBuy={openComboBuy} toast={ov.toast}
      onGiveUp={async () => { close(); if (!MOCK_ON) forfeitCombo().then(setItems).catch(() => {}) }} />
  }, { title: '콤보 지키기', bare: true, dismissible: false }) }

  // 채점 확정 — 소리·진동·콤보·기록을 한곳에서. '아는지 확인'은 기록·콤보에 넣지 않는다.
  const settle = (r) => {
    if (!r) return
    const ok = r.kind === 'correct'
    if (q.type !== 'match') { if (ok) feel.correct(); else feel.wrong() }
    if (!q.pretest) {
      // 전역 콤보 — 단어 학습·실전 예문의 첫 풀이(main)만 쌓인다(서버 user_combo 와 같은 규칙).
      // 신규 단어 학습은 콤보와 무관. 카드 맞추기는 단어마다(맞으면 +1, 틀리면 0).
      const list = r.items?.length ? r.items : [{ ok }]
      if (mode !== 'new' && q.type !== 'match') {
        // 이번 학습의 연속 정답(Nice!·Awesome! — 단어 10개 기준 3~10). 나중에 경험치 가중치에 쓴다.
        // 카드 맞추기는 짝을 맞출 때마다 따로 센다(onPair).
        let k = runRef.current
        list.forEach((x) => { k = x.ok ? k + 1 : 0 })
        runRef.current = k
        setRun(k)
        if (ok) showCombo(k)
      }
      // 언어별 전역 콤보 — 단어 학습·실전 예문의 첫 풀이(main)만(서버 v2 combo 와 같은 규칙).
      // 화면에는 안내 슬라이드(5, 그다음 10마다)와 20 이상에서 끊길 때 지키기 시트로만 드러난다.
      if (mode === 'review' && item.role === 'main') {
        const prev = streak
        let n = prev
        list.forEach((x) => { n = x.ok ? n + 1 : 0 })
        setStreak(n)
        let hit = 0
        for (let m = prev + 1; m <= n; m += 1) if (m === 5 || m % 10 === 0) hit = m
        comboHit.current = hit
        // 끊겼는지는 서버가 정한다(오늘 이미 기록한 단어는 콤보에 안 들어감) — 기록이 닿은 뒤 서버 상태로 확인
        if (n < prev && prev >= COMBO_SAVE_MIN && !MOCK_ON) {
          const t0 = Date.now()
          Promise.resolve(recordsFlushed()).then(() => getItems()).then((it) => {
            const risk = it?.streak?.at_risk
            if (risk) setTimeout(() => openComboSave(risk), Math.max(0, 650 - (Date.now() - t0)))
            else { setItems(it); setStreak(it?.streak?.current ?? 0) }
          }).catch(() => {})
        } else if (n < prev && prev >= COMBO_SAVE_MIN) setTimeout(() => openComboSave(prev), 650)
      }
      setAnswers((a) => [...a, { ...r, hint: hintUsed.current, role: item.role }])
    }
    report(r)
    setResult(r)
    // 맞힌 단어 → 진행 숫자로. 카드 맞추기는 짝을 맞힐 때마다 따로 날린다(onPairOk)
    if (q.type !== 'match' && counts(item)) {
      const ok1 = (r.items || []).filter((x) => x.ok)
      if (ok1.length) {
        setTimeout(() => {
          const root = slideRef.current
          const el = root?.querySelector('[data-fly="opt"]') || root?.querySelector('[data-fly="card"]') || root
          ok1.forEach((x) => flyFrom(el, x.w))
        }, 140)
      }
    }
  }
  // 이번 학습 연속 정답 피드백 — 3~10 에서 소리 + 글자
  const showCombo = (k) => {
    if (!(comboOf(k) && k <= 10)) return
    setComboFlash({ n: k, id: Date.now() })
    setTimeout(() => feel.combo(k, comboOf(k).t.replace('!', '').toLowerCase()), 120)
  }
  // 카드 맞추기 — 짝 하나마다 연속 정답을 올리거나 끊고, 맞으면 바로 Nice!·Awesome!
  const onPair = (ok) => {
    if (mode === 'new' || q.pretest) return
    const k = ok ? runRef.current + 1 : 0
    runRef.current = k
    setRun(k)
    if (ok) showCombo(k)
  }
  const onPairOk = (w, k) => { if (counts(item)) flyFrom(slideRef.current?.querySelector(`[data-match-w="${k}"]`), w) }
  const grade = () => settle(qref.current?.grade())
  const doUnknown = () => { if (!graded) settle(qref.current?.unknown() || { kind: 'unknown' }) }
  const unknown = () => {
    if (graded) return
    ov.openSheet(({ close }) => (
      <AskSheet title="모르겠어요로 넘길까요?" icon={icUnknown} yes="정답 보기" close={close}
        text={'정답을 보여 드리고,\n이 문제는 틀린 것으로 기록돼요.'}
        onYes={() => { close(); setTimeout(doUnknown, 220) }} />
    ), { title: '모르겠어요', bare: true })
  }
  // 힌트 — 하루 무료 3번, 그 뒤로는 힌트 돋보기 1개씩. 다 쓰면 사는 시트
  const hintLeft = items ? (items.free_hint || 0) + (items.hint || 0) : null
  const openHintBuy = () => ov.openSheet(({ close }) => (
    <HintBuySheet close={close} gems={itemsRef.current?.gems}
      onBuy={async () => {
        const buy = async () => {
          try {
            await buyShop({ kind: 'item', id: 'hint', qty: 1 })
            setItems(await getItems())
            close(); feel.purchase(); ov.toast('힌트 돋보기를 샀어요!')
          } catch (e) {
            if (gemShort(e)) openCharge('힌트 돋보기를 사려면 보석 3개가 필요해요', buy)
            else { feel.denied(); ov.toast('힌트 돋보기를 사지 못했어요') }
          }
        }
        await buy()
      }} />
  ), { title: '힌트', bare: true })
  const hint = () => {
    if (graded) return
    if (hintLeft != null && hintLeft <= 0) { openHintBuy(); return }
    const free = items?.free_hint || 0
    ov.openSheet(({ close }) => (
      <AskSheet title="힌트를 볼까요?" icon={icHint} yes="힌트 보기" close={close}
        text={items == null ? '힌트를 한 번 써요.' : free > 0 ? `오늘 무료 힌트가 ${free}번 남았어요.` : `힌트 돋보기 1개를 써요.\n남은 돋보기 ${items.hint || 0}개`}
        onYes={() => { close(); setTimeout(applyHint, 220) }} />
    ), { title: '힌트', bare: true })
  }
  const applyHint = () => {
    if (graded) return
    const msg = qref.current?.hint()
    if (msg) {
      feel.hint()
      hintUsed.current = true
      setItems((x) => (x ? (x.free_hint > 0 ? { ...x, free_hint: x.free_hint - 1 } : { ...x, hint: Math.max(0, x.hint - 1) }) : x))
      spendItem('hint').then(setItems).catch(() => {})
    }
    ov.toast(msg || '이 문제에서는 힌트를 더 쓸 수 없어요')
  }
  // 다음 — 연출가가 끼워 넣을 슬라이드(안내·정보·복습)를 받아 줄을 늘린 뒤 한 장 넘긴다
  const next = () => {
    const dir = dirRef.current
    let list = queue
    const ins = item.kind === 'q' && result ? dir.after(item, result, comboHit.current) : []
    comboHit.current = 0
    if (ins.length) list = [...list.slice(0, pos + 1), ...ins, ...list.slice(pos + 1)]
    if (pos + 1 >= list.length) {
      const tail = dir.end()
      if (!tail.length) { finish(); return }
      list = [...list, ...tail]
    }
    setSlides({ queue: list, pos: pos + 1 })
    setReady(false); setResult(null); setComboFlash(null); hintUsed.current = false; qAt.current = Date.now()
  }

  const onType = useCallback((ch) => qref.current?.type?.(ch), [])
  const onBack = useCallback(() => qref.current?.back?.(), [])
  const onReplace = useCallback((ch) => qref.current?.replace?.(ch), [])
  const getLast = useCallback(() => qref.current?.last?.() || '', [])

  const isQ = item.kind === 'q'
  const fb = isQ ? feedback(q, result) : null
  const autoSpeak = optsRef.current.auto_speak !== false

  // 슬라이드가 나타나면 문제를 읽어 주고, 다음 2장의 음성을 미리 받아 둔다(기존 앱과 같은 방식)
  useEffect(() => {
    if (phase !== 'play') return undefined
    for (let d = 1; d <= 2; d++) prefetchItem(queue[pos + d], autoSpeak)
    const say = showSay(item, autoSpeak)
    if (!say) return undefined
    const t = setTimeout(() => speak(say[0], say[1]), 300)
    return () => clearTimeout(t)
  }, [item.id, phase]) // eslint-disable-line react-hooks/exhaustive-deps

  // 철자 쓰기 키보드는 채점 뒤에도 그대로 두고 흐리게만 — 사라지며 버튼이 툭 내려앉는 끊김을 없앤다(다음 슬라이드에서 내려간다)
  const showKeys = isQ && q.type === 'spell'
  const keysOff = showKeys && graded
  const kana = showKeys && q.word.language === 'ja'
  // 카드 맞추기는 채점 버튼이 없다 — 모든 단어가 채점될 때까지 꺼진 '다음', 끝나면 켜진 '다음'
  const mainLabel = item.kind === 'guide' ? guideCta(item.g) : item.kind === 'info' ? '외웠어요' : graded || q?.type === 'match' ? '다음' : '채점'
  const mainOn = !isQ || graded || ready
  const mainPress = !isQ || graded ? next : grade

  // 키보드(웹) — Enter·Space: 채점/다음 · 숫자: 보기·짝·조각 고르기 · Backspace: 놓은 조각 되돌리기 · Esc: 카드 고르기 취소
  const keyRef = useRef(null)
  keyRef.current = (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    if ((document.documentElement.dataset.hvOverlay || '0') !== '0') return
    const tag = e.target?.tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA') return
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      if (!e.repeat && mainOn) { feel.tap(); mainPress() }
      return
    }
    if (!isQ || graded) return
    if (/^[1-9]$/.test(e.key) || e.key === 'Escape' || (e.key === 'Backspace' && q.type === 'sentence')) {
      e.preventDefault()
      qref.current?.key?.(e.key)
    }
  }
  useEffect(() => {
    if (phase !== 'play') return undefined
    const h = (e) => keyRef.current?.(e)
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [phase])

  // 뒤로가기 — 푸는 중이면 '학습을 그만할까요?' 시트, 결과·준비 화면이면 바로 나간다
  useBackHandler(() => { if (phase === 'play') askLeave(); else leave() })

  const common = { ref: qref, q, graded, result, onReady: setReady, onSpeak: speak, autoSpeak }
  const [covered, setCovered] = useState(false) // 먼저 떠올려 보기 — 보기를 가린 동안 모르겠어요·힌트 버튼 잠금
  // 개발 확인용 — 자동 풀이 스크립트가 지금 문제를 읽는다(빌드에는 들어가지 않음)
  if (import.meta.env.DEV && typeof window !== 'undefined') window.__hvLearn = { item, q, graded, phase }
  const totalWords = dirRef.current?.words?.length || 0

  useEffect(() => { window.scrollTo(0, 0) }, [phase])
  // 세션의 첫 슬라이드만 아래에서 살짝 커지며 등장(그 뒤는 옆으로 넘김)
  if (phase === 'play' && item && firstIdRef.current == null) firstIdRef.current = item.id
  const firstSlide = !!item && item.id === firstIdRef.current

  if (phase === 'pick') return <PickWords data={cands} onStart={(ids) => start(false, ids)} onClose={leave} />
  if (phase === 'loading' || phase === 'empty' || phase === 'error') {
    return <Waiting phase={phase} mode={mode} reason={empty} onHome={leave} onRetry={() => start(false)} onMore={() => start(true)}
      onShop={() => { if (mode === 'new') { try { sessionStorage.setItem(AFTER_BOOK_KEY, 'plant') } catch { /* noop */ } } navigate('/v2?open=shop', { replace: true }) }} />
  }

  return (
    <div className="relative flex h-[100dvh] w-full flex-col overflow-hidden font-hv" style={{ ...UNIT_STYLE, background: 'var(--hv-page)', color: INK }}>
      <Backdrop />

      {/* 위 고정 — 닫기 · 진행 · 더보기 */}
      <div className="relative mx-auto w-full shrink-0" style={{ maxWidth: u(560), padding: `${padTop(52)} ${u(23)} 0` }}>
        <motion.div className="relative flex items-center justify-between" initial={{ opacity: 0, y: -14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, ease: 'easeOut' }}>
          <RoundBtn label="닫기" size={36} onPress={askLeave}><IcClose /></RoundBtn>
          <div className="relative flex items-center" style={{ height: u(32), padding: `0 ${u(14)}`, gap: u(4), borderRadius: u(16), background: 'var(--c-F3E6D2,#F3E6D2)', border: `${u(1.5)} solid var(--c-E6D5BC,#E6D5BC)` }}>
            {comboFlash && mode !== 'new' && <ComboWord key={comboFlash.id} n={comboFlash.n} />}
            <motion.span ref={countRef} key={bump} style={{ display: 'inline-block', fontSize: u(16), color: INK }}
              initial={bump ? { scale: 1.6, color: 'var(--c-F08A00,#F08A00)' } : false} animate={{ scale: 1, color: INK }} transition={{ type: 'spring', damping: 10, stiffness: 400 }}>
              {String(doneN).padStart(2, '0')}
            </motion.span>
            <span className="hv-body" style={{ fontSize: u(14), color: SUB }}>/ {String(totalWords).padStart(2, '0')}</span>
          </div>
          <RoundBtn label="더보기" size={36} onPress={openMore}><IcMore /></RoundBtn>
        </motion.div>
      </div>

      {/* 슬라이드 — 문제 · 피드백 자리 · 아래 버튼 · 키패드를 한 덩어리로 묶어, 넘길 때 다 같이 빠지고 같이 들어온다
          (버튼·키보드만 따로 움직이면 다음 문제에서 버튼이 순간 이동하듯 보였다) */}
      <AnimatePresence mode="wait">
        <motion.div key={item.id} className="relative flex min-h-0 flex-1 flex-col"
          initial={firstSlide ? { opacity: 0, y: 40 } : { opacity: 0, x: 28 }}
          animate={{ opacity: 1, x: 0, y: 0 }} exit={{ opacity: 0, x: -28, transition: { duration: 0.2, ease: [0.4, 0, 1, 1] } }}
          transition={firstSlide ? { type: 'spring', damping: 20, stiffness: 200, delay: 0.3 } : { duration: 0.22, ease: [0, 0, 0.2, 1] }}>
          <div data-fit-area className="relative flex min-h-0 flex-1 flex-col overflow-y-auto" style={{ scrollbarWidth: 'none' }}>
            <motion.div ref={slideRef} className="mx-auto flex w-full flex-1 flex-col" style={{ width: COL, padding: `${u(30)} 0 ${u(8)}`, transformOrigin: '50% 30%' }}
              initial={firstSlide ? { scale: 0.84 } : false} animate={{ scale: 1 }}
              transition={{ type: 'spring', damping: 13, stiffness: 150, delay: 0.3 }}>
              {item.kind === 'guide' && <GuideSlide g={item.g} data={item.data} />}
              {item.kind === 'info' && <InfoSlide w={item.w} onSpeak={speak} />}
              {isQ && (
                <FitBox>
                  {q.type === 'mc' && <McQuestion key={item.id} {...common} recall={(recall || !!optsRef.current.recall) && !q.pretest} onCover={setCovered} onUnknownNow={doUnknown} />}
                  {q.type === 'match' && <MatchQuestion {...common} onDone={settle} onPairOk={onPairOk} onPair={onPair} />}
                  {q.type === 'spell' && <SpellQuestion {...common} />}
                  {q.type === 'sentence' && <SentenceQuestion {...common} />}
                </FitBox>
              )}
            </motion.div>
          </div>

          {/* 피드백 자리 — 문제와 버튼 사이에 늘 같은 높이 */}
          <FeedbackZone fb={fb} />

          {/* 아래 — (모르겠어요 · 힌트 | 토끼) · 채점/다음 */}
          <div className="relative z-[1] mx-auto flex shrink-0 items-end" style={{ width: COL, gap: u(10), padding: `${u(6)} 0 ${showKeys ? u(12) : `${padBot(22)}`}` }}>
            {isQ && <LeftSlot fb={fb} onUnknown={unknown} onHint={hint} buttons={isQ} noHint={!!q?.pretest} hintLeft={hintLeft} locked={covered && q?.type === 'mc' && !graded} />}
            <MainBtn label={mainLabel} on={mainOn} arrow={graded || item.kind === 'guide'} onPress={mainPress} />
          </div>

          {/* 철자 쓰기 키패드 — 슬라이드의 일부. 채점 뒤엔 그 자리에서 흐려진다(누를 수 없음) */}
          {showKeys && (
            <motion.div className="relative shrink-0" aria-disabled={keysOff} style={{ pointerEvents: keysOff ? 'none' : 'auto' }}
              initial={false} animate={{ opacity: keysOff ? 0.45 : 1 }} transition={{ duration: 0.25 }}>
              {kana ? <KanaKeypad onType={onType} onBack={onBack} onReplace={onReplace} getLast={getLast} /> : <Keypad onType={onType} onBack={onBack} />}
            </motion.div>
          )}
        </motion.div>
      </AnimatePresence>

      {orbs.map((o) => <FlyOrb key={o.id} from={o.from} to={o.to} onArrive={() => arrive(o.id)} />)}

      {/* 학습 종료 — 마지막 슬라이드 위에 축하 → 단어 목록 */}
      {phase === 'done' && (
        <Result mode={mode} answers={answers} seconds={seconds} onHome={leave} onNext={() => start(false)} reward={reward} farm={farm}
          known={mode === 'new' ? dirRef.current.known : null} learned={mode === 'new' ? dirRef.current.learned : null} />
      )}
    </div>
  )
}
