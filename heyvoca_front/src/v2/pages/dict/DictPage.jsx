import { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import usePress from '../../components/usePress'
import { useOverlay } from '../../overlay'
import { useDictHome, suggestWords, useDictWord, addToMyBook, useMyBooks, useMe } from '../../api'
import BookWordsPage from '../books/BookWordsPage'
import OcrPage from './OcrPage'
import SpeechSheet from './SpeechSheet'
import ShopPage from '../shop/ShopPage'
import { requestDictWordApi } from '../../../api/report'
import { useBackHandler } from '../../lib/back'
import { coverSrc } from '../books/covers'
import { MOCK_ON } from '../../api/mock'
import { speakWord } from '../../lib/tts'
import Backdrop from '../home/Backdrop'
import { INK, Slab, outlined } from '../home/HomeParts'
import { u, UNIT_STYLE } from '../home/scale'
import { RoundBtn, IcBack } from '../common/TopBar'
import heyHello from '../../assets/hv/dict/hey_hello@2x.webp'
import heyLook from '../../assets/hv/dict/hey_look@2x.webp'
import heyHuh from '../../assets/hv/dict/hey_huh@2x.webp'
import icSearch from '../../assets/hv/dict/ic_search@2x.webp'
import icCamera from '../../assets/hv/dict/ic_camera@2x.webp'
import icMic from '../../assets/hv/dict/ic_mic@2x.webp'
import icSpeaker from '../../assets/hv/dict/ic_speaker@2x.webp'
import icStore from '../../assets/hv/dict/ic_store@2x.webp'
import icNotebook from '../../assets/hv/profile/ic_notebook@2x.webp'

const EDGE = 'var(--c-CDB89C,#CDB89C)'
const BASE = 'var(--c-EEDDC2,#EEDDC2)'
const SUB = 'var(--c-8C7466,#8C7466)'
const LINE = 'var(--c-E6DCC9,#E6DCC9)'
const RECENT_KEY = 'hv2.dict.recent'

const Img = ({ src, w, style, className = '' }) => (
  <img src={src} alt="" draggable={false} className={`pointer-events-none select-none object-contain ${className}`} style={{ width: u(w), ...style }} />
)

function Panel({ children, face = 'var(--c-FFFBF0,#FFFBF0)', edge = EDGE, base = BASE, style }) {
  return (
    <div className="relative" style={{ paddingBottom: u(4), ...style }}>
      <div aria-hidden className="absolute inset-x-0 bottom-0" style={{ top: u(4), borderRadius: u(16), background: base, border: `${u(2)} solid ${edge}` }} />
      <div className="relative overflow-hidden" style={{ borderRadius: u(16), background: face, border: `${u(2)} solid ${edge}` }}>{children}</div>
    </div>
  )
}

/** 눌리는 알약(최근·추천 검색어) */
function Pill({ children, onPress, style }) {
  const { pressed, handlers } = usePress(onPress, { minMs: 70 })
  return (
    <button type="button" {...handlers} className="hv-body flex select-none touch-manipulation items-center rounded-full transition-transform duration-[80ms]"
      style={{ height: u(30), padding: `0 ${u(11)}`, gap: u(5), fontSize: u(14), color: 'var(--c-4E3A30,#4E3A30)', background: 'var(--c-FFFDF8,#FFFDF8)', border: `${u(1.5)} solid var(--c-E2CFB2,#E2CFB2)`, boxShadow: `0 ${u(2)} 0 var(--c-EADBC3,#EADBC3)`, transform: pressed ? `translateY(${u(1.5)})` : 'none', ...style }}>
      <span className="hv-body flex items-center" style={{ gap: u(5) }}>{children}</span>
    </button>
  )
}

const XDot = ({ size = 15 }) => (
  <svg viewBox="0 0 16 16" aria-hidden style={{ width: u(size), height: u(size) }}>
    <circle cx="8" cy="8" r="8" fill="var(--c-CDBFAF,#CDBFAF)" /><path d="M5.3 5.3 L10.7 10.7 M10.7 5.3 L5.3 10.7" stroke="var(--c-FFFFFF,#FFFFFF)" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
)
const Chevron = () => (
  <svg viewBox="0 0 10 16" aria-hidden style={{ width: u(7), height: u(11) }}><path d="M2 2 L8 8 L2 14" stroke="var(--c-A8968A,#A8968A)" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
)
const Plus = ({ color = '#fff' }) => (
  <svg viewBox="0 0 12 12" aria-hidden style={{ width: u(12), height: u(12) }}><path d="M6 1.5 V10.5 M1.5 6 H10.5" stroke={color} strokeWidth="2.4" strokeLinecap="round" /></svg>
)

/** 말풍선(꼬리 왼쪽 아래) */
function Bubble({ children, style }) {
  return (
    <div className="absolute" style={style}>
      <div className="hv-body relative text-center" style={{ padding: `${u(8)} ${u(12)}`, borderRadius: u(14), background: 'var(--c-FFFFFF,#FFFFFF)', border: `${u(1.5)} solid var(--c-E2CFB2,#E2CFB2)`, fontSize: u(12.5), lineHeight: 1.4, color: 'var(--c-4E3A30,#4E3A30)', boxShadow: `0 ${u(2)} 0 var(--c-EADBC3,#EADBC3)` }}>
        {children}
        <span aria-hidden className="absolute rotate-45" style={{ left: u(18), bottom: u(-6), width: u(10), height: u(10), background: 'var(--c-FFFFFF,#FFFFFF)', borderRight: `${u(1.5)} solid var(--c-E2CFB2,#E2CFB2)`, borderBottom: `${u(1.5)} solid var(--c-E2CFB2,#E2CFB2)` }} />
      </div>
    </div>
  )
}

function useRecent(seed) {
  const [list, setList] = useState(() => {
    try { return JSON.parse(localStorage.getItem(RECENT_KEY)) } catch { return null }
  })
  useEffect(() => { if (list === null && seed) setList(seed) }, [seed, list])
  const save = (next) => { setList(next); try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)) } catch { /* 무시 */ } }
  return {
    list: list || [],
    push: (w) => save([w, ...(list || []).filter((x) => x !== w)].slice(0, 10)),
    remove: (w) => save((list || []).filter((x) => x !== w)),
    clear: () => save([]),
  }
}

/* ---------- 화면 상태별 ---------- */

function BookRow({ cover, title, sub, onPress, last, strong }) {
  const { pressed, handlers } = usePress(onPress, { minMs: 70 })
  return (
    <button type="button" {...handlers} className="relative flex w-full items-center text-left"
      style={{ height: u(52), padding: `0 ${u(14)} 0 ${u(12)}`, gap: u(10), background: pressed ? 'rgba(180,150,110,.12)' : strong ? 'var(--c-FFF6E6,#FFF6E6)' : 'transparent' }}>
      <span className="flex shrink-0 items-center justify-center" style={{ width: u(34) }}><Img src={coverSrc(cover)} w={30} /></span>
      <span className="min-w-0 flex-1 truncate" style={{ fontSize: u(15.5), color: INK }}>{title}</span>
      <span className="hv-body shrink-0" style={{ fontSize: u(13), color: SUB }}>{sub}</span>
      <Chevron />
      {!last && <span aria-hidden className="absolute bottom-0" style={{ left: u(12), right: u(14), height: u(1.2), background: LINE }} />}
    </button>
  )
}

function HomeView({ recent, books, onPick, onOpenBook, focused }) {
  const few = (books?.books?.length ?? 0) <= 4
  return (
    <div className="flex min-h-0 flex-1 flex-col" style={{ width: u(343) }}>
      <div className="flex items-center justify-between">
        <span style={{ fontSize: u(16) }}>최근 검색어</span>
        {recent.list.length > 0 && <button type="button" onClick={recent.clear} style={{ fontSize: u(12.5), color: SUB }}><span className="hv-body">전체 삭제</span></button>}
      </div>
      <div className="flex flex-wrap" style={{ marginTop: u(10), gap: u(7) }}>
        {recent.list.length === 0 && <span className="hv-body" style={{ fontSize: u(13), color: SUB }}>최근 검색한 단어가 없어요</span>}
        {recent.list.map((w) => (
          <Pill key={w} onPress={(e) => { if (e?.target?.closest?.('[data-x]')) recent.remove(w); else onPick(w) }}>
            {w}<span data-x className="flex">{<XDot />}</span>
          </Pill>
        ))}
      </div>

      {/* 검색창을 누르면(키보드가 올라오면) 최근 검색어만 — 단어장·마스코트는 숨긴다 */}
      {!focused && <>
      {/* 내 단어장 — 맨 위는 내 모든 단어, 그 아래 단어장(상점에서 산 것 포함) */}
      <div className="flex items-center justify-between" style={{ marginTop: u(22) }}>
        <span style={{ fontSize: u(16) }}>내 단어장</span>
        {books && <span className="hv-body" style={{ fontSize: u(12.5), color: SUB }}>{books.books.length}권</span>}
      </div>
      {/* 단어장이 많아져도 이 상자 안에서만 스크롤한다. '내 모든 단어'는 위에 고정 */}
      <div className="flex min-h-0 flex-col overflow-hidden" style={{ marginTop: u(10), maxHeight: '100%', borderRadius: u(16), background: 'var(--c-FFFDF8,#FFFDF8)', border: `${u(1.5)} solid var(--c-E6D8C2,#E6D8C2)` }}>
        <div className="relative shrink-0" style={{ borderBottom: `${u(1.2)} solid ${LINE}` }}>
          <BookRow cover={null} title="내 모든 단어" sub={`${books?.all_count ?? 0}개`} strong last onPress={() => onOpenBook('all')} />
        </div>
        <div className="min-h-0 overflow-y-auto overscroll-contain" style={{ scrollbarWidth: 'none' }}>
          {(books?.books || []).map((b, i) => (
            <BookRow key={b.id} cover={b.cover} title={b.title} sub={`${b.count}개`} last={i === books.books.length - 1} onPress={() => onOpenBook(b.id)} />
          ))}
        </div>
      </div>

      {/* 마스코트 — 단어장이 적어 자리가 남을 때만 */}
      {few && (
        <div className="flex flex-1 items-center justify-center" style={{ minHeight: u(190), paddingTop: u(12) }}>
          <div className="relative" style={{ width: u(300), height: u(176) }}>
            <Img src={heyHello} w={120} className="absolute" style={{ left: u(48), bottom: 0 }} />
            <Bubble style={{ left: u(160), top: u(6) }}><span className="whitespace-nowrap">궁금한 단어가</span><br /><span className="whitespace-nowrap">있나요?</span></Bubble>
          </div>
        </div>
      )}
      </>}
    </div>
  )
}

/** 가운데 마스코트 + 한두 줄 — 입력 중·검색 중·결과 없음이 같이 쓴다 */
function Center({ img, w = 150, title, sub, children }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center" style={{ padding: `${u(8)} 0` }}>
      <Img src={img} w={w} />
      {title && <span style={{ marginTop: u(12), fontSize: u(20) }}>{title}</span>}
      {sub && <span className="hv-body text-center" style={{ marginTop: u(5), fontSize: u(13.5), lineHeight: 1.5, color: SUB }}>{sub}</span>}
      {children}
    </div>
  )
}

/** 입력 중 — 연관 검색어는 위에서 아래로 목록, 없으면 마스코트만 가운데 */
function SuggestView({ q, items, loading, onPick }) {
  const ql = q.trim().toLowerCase()
  if (!items.length) {
    return (
      <div className="flex flex-1 flex-col items-center" style={{ width: u(343) }}>
        <Center img={heyLook} title={loading ? '찾는 중…' : '검색해 볼까요?'} sub={loading ? '단어를 찾고 있어요!' : '다 적고 검색을 누르면 사전에서 찾아요'} />
      </div>
    )
  }
  return (
    <div className="flex flex-col" style={{ width: u(343) }}>
      <span className="hv-body" style={{ padding: `0 ${u(4)}`, fontSize: u(12.5), color: SUB }}>연관 검색어 {items.length}</span>
      <div className="overflow-hidden" style={{ marginTop: u(8), borderRadius: u(16), background: 'var(--c-FFFDF8,#FFFDF8)', border: `${u(1.5)} solid var(--c-E6D8C2,#E6D8C2)`, boxShadow: `0 ${u(2)} ${u(8)} rgba(150,110,70,.08)` }}>
        {items.map((it, i) => {
          const w = typeof it === 'string' ? { word: it } : it
          return <SuggestRow key={w.word} it={w} ql={ql} last={i === items.length - 1} onPress={() => onPick(w.word)} />
        })}
      </div>
    </div>
  )
}

function SuggestRow({ it, ql, last, onPress }) {
  const { pressed, handlers } = usePress(onPress, { minMs: 70 })
  const w = it.word
  const hit = w.startsWith(ql) ? ql.length : 0
  return (
    <button type="button" {...handlers} className="relative flex w-full items-center text-left"
      style={{ minHeight: u(54), padding: `${u(8)} ${u(14)} ${u(8)} ${u(16)}`, gap: u(10), background: pressed ? 'rgba(180,150,110,.12)' : 'transparent' }}>
      <span className="flex min-w-0 flex-1 flex-col">
        <span style={{ fontSize: u(17), lineHeight: 1.2, color: 'var(--c-9C8574,#9C8574)' }}><span style={{ color: INK }}>{w.slice(0, hit)}</span>{w.slice(hit)}</span>
        {it.meaning && (
          <span className="flex min-w-0 items-center" style={{ marginTop: u(3), gap: u(6) }}>
            {it.pos && <span className="hv-body shrink-0" style={{ fontSize: u(11), color: 'var(--c-A08A78,#A08A78)' }}>{it.pos}</span>}
            <span className="hv-body truncate" style={{ fontSize: u(13), color: 'var(--c-6E5A4E,#6E5A4E)' }}>{it.meaning}</span>
          </span>
        )}
      </span>
      <Chevron />
      {!last && <span aria-hidden className="absolute bottom-0" style={{ left: u(16), right: u(14), height: u(1.2), background: LINE }} />}
    </button>
  )
}

function EmptyView({ onRegister }) {
  return (
    <div className="flex flex-1 flex-col items-center" style={{ width: u(343) }}>
      <Center img={heyHuh} w={160} title="검색 결과가 없어요" sub={<>찾으시는 단어가 없어요.<br />다른 단어로 다시 검색해 보세요.</>}>
        <div style={{ marginTop: u(18) }}>
          <Slab label="사전에 추가 요청" face="var(--c-FFFDF8,#FFFDF8)" edge="var(--c-D6C2A4,#D6C2A4)" base="var(--c-E9DBC4,#E9DBC4)" depth={4} radius={14} onPress={onRegister} style={{ width: u(170), height: u(42) }}>
            <span className="flex h-full items-center justify-center" style={{ gap: u(6), fontSize: u(15), color: INK }}><Plus color={INK} />사전에 추가 요청</span>
          </Slab>
        </div>
      </Center>
    </div>
  )
}

function Tag({ children, tone = 'beige' }) {
  const T = { green: ['var(--c-E4F3DA,#E4F3DA)', 'var(--c-B9D9A4,#B9D9A4)', 'var(--c-3F6A2E,#3F6A2E)'], beige: ['var(--c-F7EEDD,#F7EEDD)', 'var(--c-E2CFB2,#E2CFB2)', 'var(--c-5B4338,#5B4338)'] }[tone]
  return (
    <span className="hv-body inline-flex items-center self-start rounded-[8px]" style={{ height: u(26), padding: `0 ${u(9)}`, gap: u(5), fontSize: u(13), background: T[0], border: `${u(1.2)} solid ${T[1]}`, color: T[2] }}>
      {children}
    </span>
  )
}

const POS_TONE = {
  명사: ['var(--c-E3EEFB,#E3EEFB)', 'var(--c-A9C6EA,#A9C6EA)', 'var(--c-3E6B9E,#3E6B9E)'],
  동사: ['var(--c-E3F3E6,#E3F3E6)', 'var(--c-A8D3B2,#A8D3B2)', 'var(--c-3D7A4C,#3D7A4C)'],
  형용사: ['var(--c-FDEBD9,#FDEBD9)', 'var(--c-EDC196,#EDC196)', 'var(--c-A2602A,#A2602A)'],
  부사: ['var(--c-EFE7FA,#EFE7FA)', 'var(--c-C7B4E6,#C7B4E6)', 'var(--c-6B4FA0,#6B4FA0)'],
}
function PosChip({ pos }) {
  const T = POS_TONE[pos] || ['var(--c-F7EEDD,#F7EEDD)', 'var(--c-E2CFB2,#E2CFB2)', 'var(--c-6E5A4E,#6E5A4E)']
  return (
    <span className="hv-body inline-flex shrink-0 items-center justify-center rounded-[7px]"
      style={{ minWidth: u(46), height: u(23), padding: `0 ${u(6)}`, fontSize: u(12), background: T[0], border: `${u(1.2)} solid ${T[1]}`, color: T[2] }}>{pos}</span>
  )
}

/** 예문 한 줄 — 영어(표제어 굵게) + 오른쪽 스피커, 아래 한국어 */
function ExampleRow({ e, word, onSpeak, last }) {
  const i = e.en.toLowerCase().indexOf(word)
  return (
    <div className="relative flex items-start" style={{ padding: `${u(10)} 0`, gap: u(8) }}>
      <div className="min-w-0 flex-1">
        <div className="hv-body" style={{ fontSize: u(14.5), lineHeight: 1.45, color: 'var(--c-3E2E26,#3E2E26)' }}>
          {i >= 0 ? <>{e.en.slice(0, i)}<b style={{ color: 'var(--c-C4572F,#C4572F)' }}>{e.en.slice(i, i + word.length)}</b>{e.en.slice(i + word.length)}</> : e.en}
        </div>
        <div className="hv-body" style={{ marginTop: u(2), fontSize: u(12.5), lineHeight: 1.45, color: SUB }}>{e.ko}</div>
      </div>
      <RoundBtn label="예문 듣기" size={30} onPress={() => onSpeak(e.en)}><Img src={icSpeaker} w={15} /></RoundBtn>
      {!last && <span aria-hidden className="absolute inset-x-0 bottom-0" style={{ height: u(1.5), background: LINE }} />}
    </div>
  )
}

/** 예문 전체 보기 바텀시트 */
function ExamplesSheet({ d, onSpeak, close }) {
  return (
    <div className="font-hv" style={{ ...UNIT_STYLE, color: INK }}>
      <div className="mx-auto flex flex-col overflow-hidden" style={{ maxWidth: u(560), maxHeight: '78dvh', background: 'var(--c-FFFBF0,#FFFBF0)', border: `${u(2)} solid ${EDGE}`, borderBottom: 'none', borderRadius: `${u(24)} ${u(24)} 0 0` }}>
        <div className="mx-auto shrink-0 rounded-full" style={{ marginTop: u(8), width: u(44), height: u(5), background: 'var(--c-E2D4BE,#E2D4BE)' }} />
        <div className="relative flex shrink-0 items-center justify-center" style={{ height: u(46) }}>
          <h2 style={{ fontSize: u(19) }}>{d.word} 예문 <span className="hv-body" style={{ fontSize: u(14), color: SUB }}>{d.examples.length}</span></h2>
          <span className="absolute" style={{ right: u(16) }}>
            <RoundBtn label="닫기" size={30} onPress={close}>
              <svg viewBox="0 0 24 24" aria-hidden style={{ width: u(13), height: u(13) }}><path d="M6 6 L18 18 M18 6 L6 18" stroke="var(--c-8A5A3C,#8A5A3C)" strokeWidth="3.2" strokeLinecap="round" /></svg>
            </RoundBtn>
          </span>
        </div>
        <div className="min-h-0 overflow-y-auto" style={{ padding: `0 ${u(20)} calc(env(safe-area-inset-bottom) + ${u(20)})` }}>
          {d.examples.map((e, k) => <ExampleRow key={k} e={e} word={d.word} onSpeak={onSpeak} last={k === d.examples.length - 1} />)}
        </div>
      </div>
    </div>
  )
}

const SHOW_EX = 2

function DetailView({ d, onAdd, onSpeak, onAllExamples, onStore }) {
  const mine = d.mine || {}
  const status = mine.status || (mine.in_book ? (mine.stage ? 'learning' : 'unlearned') : 'none')
  const exs = d.examples || []
  return (
    <div className="flex flex-col" style={{ width: u(343), gap: u(12) }}>
      {/* 단어 카드 — 단어가 맨 위, 그 아래 품사별 뜻 */}
      <Panel face="var(--c-FDEDE8,#FDEDE8)" edge="var(--c-E5B9AE,#E5B9AE)" base="var(--c-F2CFC6,#F2CFC6)">
        <div style={{ padding: `${u(14)} ${u(14)} ${u(12)} ${u(16)}` }}>
          <div className="flex items-start" style={{ gap: u(10) }}>
            <div className="min-w-0 flex-1">
              <div className="break-words" style={{ fontSize: u(30), lineHeight: 1.1, color: INK }}>{d.word}</div>
              <div className="hv-body" style={{ marginTop: u(5), fontSize: u(13.5), color: 'var(--c-7A5F52,#7A5F52)' }}>{d.ipa}</div>
            </div>
            <RoundBtn label="발음 듣기" size={38} onPress={() => onSpeak({ word: d.word, reading: d.reading, language: d.language })}><Img src={icSpeaker} w={20} /></RoundBtn>
          </div>
          <div aria-hidden style={{ margin: `${u(12)} 0 ${u(4)}`, height: u(1.5), background: 'var(--c-EBCFC6,#EBCFC6)' }} />
          {(d.senses || []).map((g) => (
            <div key={g.pos} className="flex items-start" style={{ padding: `${u(7)} 0`, gap: u(10) }}>
              <PosChip pos={g.pos} />
              <span style={{ fontSize: u(17), lineHeight: 1.35, color: INK }}>{g.meanings.join(', ')}</span>
            </div>
          ))}
        </div>
      </Panel>

      {/* 예문 — 앞 2개 + 전체 보기 */}
      {exs.length > 0 && (
        <Panel>
          <div style={{ padding: `${u(12)} ${u(14)} ${u(4)} ${u(16)}` }}>
            <div className="flex items-center justify-between">
              <span style={{ fontSize: u(16) }}>예문 <span className="hv-body" style={{ fontSize: u(13), color: SUB }}>{exs.length}</span></span>
              {exs.length > SHOW_EX && (
                <button type="button" onClick={onAllExamples} className="flex items-center" style={{ gap: u(4) }}>
                  <span className="hv-body" style={{ fontSize: u(13.5), color: 'var(--c-7A6253,#7A6253)' }}>전체 보기</span><Chevron />
                </button>
              )}
            </div>
            {exs.slice(0, SHOW_EX).map((e, k) => <ExampleRow key={k} e={e} word={d.word} onSpeak={onSpeak} last={k === Math.min(SHOW_EX, exs.length) - 1} />)}
          </div>
        </Panel>
      )}

      {/* 내 학습 상태 */}
      <Panel>
        <div className="flex flex-col" style={{ padding: `${u(13)} ${u(14)} ${u(14)}`, gap: u(8) }}>
          <span style={{ fontSize: u(16) }}>내 학습 상태</span>
          <div className="flex flex-wrap" style={{ gap: u(6) }}>
            {mine.in_book ? <Tag tone="green">보유</Tag> : <Tag>미보유</Tag>}
            {mine.in_book && (status === 'learning' ? <Tag tone="green">학습 중</Tag> : <Tag>미학습</Tag>)}
          </div>
          {mine.books?.map((b) => <Tag key={b}><Img src={icNotebook} w={13} />{b}</Tag>)}
          {mine.store_books?.map((b) => (
            <button key={b} type="button" onClick={onStore} className="hv-body flex items-center rounded-[10px] text-left"
              style={{ height: u(34), padding: `0 ${u(10)}`, gap: u(6), fontSize: u(13), background: 'var(--c-FBF4E8,#FBF4E8)', border: `${u(1.2)} solid var(--c-E7D7BF,#E7D7BF)`, color: 'var(--c-5B4338,#5B4338)' }}>
              <Img src={icStore} w={17} /><span className="flex-1">서점 ‘{b}’ 팩에 포함됨</span><Chevron />
            </button>
          ))}
          <span className="hv-body" style={{ fontSize: u(12), color: SUB }}>{!mine.in_book ? '단어장에 추가하면 복습 일정에 맞춰 다시 보여 드려요' : status === 'learning' ? '복습 일정에 맞춰 다시 보여 드려요' : '신규 단어 학습에서 처음 만나게 돼요'}</span>
          <div style={{ marginTop: u(2) }}>
            {mine.in_book ? (
              <div className="flex items-center justify-center" style={{ width: u(311), height: u(48), borderRadius: u(16), background: 'var(--c-E6EFE9,#E6EFE9)', border: `${u(2)} solid var(--c-C6DACD,#C6DACD)`, fontSize: u(17), color: 'var(--c-7C9A88,#7C9A88)' }}>내 단어장에 있어요</div>
            ) : (
              <Slab label="내 단어장에 추가" face="var(--c-A4E7DC,#A4E7DC)" edge="var(--c-86C5BA,#86C5BA)" base="var(--c-8FD3C7,#8FD3C7)" depth={5} radius={16} onPress={onAdd} style={{ width: u(311), height: u(52) }}>
                <span className="flex h-full items-center justify-center" style={{ gap: u(6), fontSize: u(18), ...outlined('var(--c-6AAEA3,#6AAEA3)', 4.5) }}>
                  <span style={{ display: 'inline-flex', filter: 'drop-shadow(0 0 1px var(--c-6AAEA3,#6AAEA3))' }}><Plus /></span>내 단어장에 추가
                </span>
              </Slab>
            )}
          </div>
        </div>
      </Panel>
    </div>
  )
}

/** 작은 둥근 입력 도구 버튼(사진·말) */
function ToolBtn({ label, src, w, bg, edge, onPress }) {
  const { pressed, handlers } = usePress(onPress, { minMs: 70 })
  return (
    <button type="button" aria-label={label} {...handlers} className="flex shrink-0 items-center justify-center rounded-full select-none touch-manipulation transition-transform duration-[80ms]"
      style={{ width: u(34), height: u(34), background: bg, border: `${u(1.5)} solid ${edge}`, transform: pressed ? 'scale(.88)' : 'none' }}>
      <Img src={src} w={w} />
    </button>
  )
}

/**
 * 아래 검색창 — 한 번에 필요한 것만 보인다.
 *   비었을 때: [돋보기 · 안내 문구 | 사진 · 말]  (다른 방법으로 찾기)
 *   적는 중:  [돋보기 · 글자 · 지우기] [검색]
 */
function SearchBar({ value, onChange, onSubmit, onClear, onCamera, onMic, inputRef, onFocusChange, placeholder = '영어 단어를 찾아보세요' }) {
  const typing = value.length > 0
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSubmit() }} className="flex items-center" style={{ width: u(343), gap: u(8) }}>
      <div className="relative min-w-0 flex-1" style={{ paddingBottom: u(4) }}>
        <div aria-hidden className="absolute inset-x-0 bottom-0" style={{ top: u(4), borderRadius: u(16), background: BASE, border: `${u(2)} solid ${EDGE}` }} />
        <div className="relative flex items-center" style={{ height: u(50), borderRadius: u(16), background: 'var(--c-FFFDF8,#FFFDF8)', border: `${u(2)} solid ${EDGE}`, padding: `0 ${u(8)} 0 ${u(12)}`, gap: u(8) }}>
          <Img src={icSearch} w={19} style={{ opacity: typing ? 1 : 0.75 }} />
          <input ref={inputRef} value={value} onChange={(e) => onChange(e.target.value)} onFocus={() => onFocusChange?.(true)} onBlur={() => onFocusChange?.(false)} enterKeyHint="search" autoCapitalize="off" autoCorrect="off" spellCheck={false}
            placeholder={placeholder} aria-label="단어 검색" className="hv-body min-w-0 flex-1 bg-transparent outline-none placeholder:text-[var(--c-B5A493,#B5A493)]"
            style={{ fontSize: u(16), color: 'var(--c-3E2E26,#3E2E26)' }} />
          {typing ? (
            <button type="button" aria-label="지우기" onClick={onClear} className="flex shrink-0 items-center justify-center" style={{ width: u(30), height: u(30) }}><XDot size={19} /></button>
          ) : (
            <span className="flex shrink-0 items-center" style={{ gap: u(6) }}>
              <span aria-hidden style={{ width: u(1.5), height: u(22), background: LINE, marginRight: u(2) }} />
              <ToolBtn label="사진으로 찾기" src={icCamera} w={21} bg="var(--c-E6F4EC,#E6F4EC)" edge="var(--c-BFDCCB,#BFDCCB)" onPress={onCamera} />
              <ToolBtn label="말로 찾기" src={icMic} w={15} bg="var(--c-FDE9E6,#FDE9E6)" edge="var(--c-F1C6BF,#F1C6BF)" onPress={onMic} />
            </span>
          )}
        </div>
      </div>
      {typing && (
        <Slab label="검색" face="var(--c-FDB660,#FDB660)" edge="var(--c-D98C34,#D98C34)" base="var(--c-E9A04B,#E9A04B)" depth={4} radius={16} onPress={onSubmit} style={{ width: u(64), height: u(54) }}>
          <span className="flex h-full items-center justify-center" style={{ fontSize: u(17), ...outlined('var(--c-C77B26,#C77B26)', 4) }}>검색</span>
        </Slab>
      )}
    </form>
  )
}

/**
 * 단어 사전 풀시트 — 홈 우측 상단 사전 버튼으로 오른쪽에서 들어온다.
 * 상태: 빈 검색창(최근·추천) / 입력 중(연관 검색어) / 결과 없음 / 단어 상세. 데이터는 /v2/dict/*(지금은 더미).
 */
export default function DictPage({ close, initialWord = '' }) {
  const ov = useOverlay()
  const ja = useMe().data?.learning_lang === 'ja'
  const home = useDictHome().data
  const myBooks = useMyBooks().data
  const recent = useRecent(home?.recent)
  const [q, setQ] = useState(initialWord)
  const [word, setWord] = useState(initialWord) // 확정 검색어
  const [sug, setSug] = useState({ q: '', items: [], loading: false })
  const inputRef = useRef(null)
  const [focused, setFocused] = useState(false)
  const detail = useDictWord(word)

  // 입력 중 연관 검색어 — 살짝 기다렸다 부른다
  useEffect(() => {
    if (word || !q.trim()) return undefined
    setSug((s) => ({ ...s, loading: true }))
    const t = setTimeout(async () => {
      try { const r = await suggestWords(q); setSug({ q, items: r.items || [], loading: false }) } catch { setSug({ q, items: [], loading: false }) }
    }, 220)
    return () => clearTimeout(t)
  }, [q, word])

  // 어디서 들어온 말이든(말로 찾기 'Apple', 사진 'apple,') 같은 모양으로 — 사전 결과와 글자가 달라 '찾는 중'에 멈추지 않게
  const norm = (w) => (w || '').trim().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '').toLowerCase()
  const pick = (raw) => { const w = norm(raw); if (!w) return; setQ(w); setWord(w); recent.push(w); inputRef.current?.blur() }
  const submit = () => pick(q)
  const change = (v) => { setQ(v); setWord('') }
  const clear = () => { setQ(''); setWord(''); inputRef.current?.focus() }
  // 뒤로가기 — 검색 중·검색 결과면 사전 첫 화면으로(다른 화면에서 단어를 들고 들어왔으면 바로 닫는다)
  useBackHandler(() => { setQ(''); setWord(''); inputRef.current?.blur() }, !!q.trim() && !(initialWord && word === initialWord))
  // 단어는 {word, reading, language}, 예문은 글자 — 언어는 글자로 알아본다(일본어면 ja)
  const speak = (x) => {
    const t = typeof x === 'object' ? x : { word: x }
    if (MOCK_ON && window.speechSynthesis) { window.speechSynthesis.cancel(); const s = new SpeechSynthesisUtterance(t.word); s.lang = /[぀-ヿ㐀-鿿]/.test(t.word) ? 'ja-JP' : 'en-US'; window.speechSynthesis.speak(s) } else speakWord(t)
  }
  const openBook = (id) => ov.openFullSheet(({ close: c }) => <BookWordsPage source="mine" id={id} close={c} />, { title: '내 단어장', bare: true })
  const openAllExamples = (d) => ov.openSheet(({ close: c }) => <ExamplesSheet d={d} onSpeak={speak} close={c} />, { title: '예문', bare: true })
  const openStore = () => ov.openFullSheet(({ close: c }) => <ShopPage close={c} initialTab="books" />, { title: '상점', bare: true })
  // 사전에 없는 단어 — 기존 앱과 같은 '사전 추가 요청'(POST /report/dict-missing)
  const requestWord = async () => {
    if (MOCK_ON) { ov.toast('사전에 추가해 달라고 요청했어요'); return }
    const lang = /[぀-ヿ㐀-鿿]/.test(word) ? 'ja' : 'en'
    const res = await requestDictWordApi({ word, lang, source: 'v2_dict', platform: window.ReactNativeWebView ? 'app' : 'web' })
    if (res?.code === 200) ov.toast(res.data?.duplicate ? '이미 요청한 단어예요. 곧 추가할게요!' : '사전에 추가해 달라고 요청했어요')
    else ov.toast('요청하지 못했어요')
  }
  const add = async () => { try { await addToMyBook(word); ov.toast('내 단어장에 추가했어요!') } catch { ov.toast('추가하지 못했어요') } }

  let body
  let key
  if (word) {
    const d = detail.data
    if (!d || d.word !== word) { key = 'loading'; body = <SuggestView q={word} items={[]} loading onPick={pick} /> }
    else if (!d.found) { key = 'empty'; body = <EmptyView onRegister={requestWord} /> }
    else { key = `w-${word}`; body = <DetailView d={d} onAdd={add} onSpeak={speak} onAllExamples={() => openAllExamples(d)} onStore={openStore} /> }
  } else if (q.trim()) {
    key = 'suggest'
    body = <SuggestView q={q} items={sug.q === q ? sug.items : sug.items.filter((w) => (w.word || w).startsWith(q.trim().toLowerCase()))} loading={sug.loading} onPick={pick} />
  } else {
    key = 'home'
    body = <HomeView recent={recent} books={myBooks} onPick={pick} onOpenBook={openBook} focused={focused} />
  }

  return (
    <div className="relative flex h-[100dvh] w-full flex-col overflow-hidden font-hv" style={{ ...UNIT_STYLE, background: 'var(--hv-page)', color: INK }}>
      <Backdrop />
      {/* 머리글 */}
      <div className="relative mx-auto w-full shrink-0" style={{ maxWidth: u(560), padding: `calc(env(safe-area-inset-top) + ${u(56)}) ${u(23)} 0` }}>
        <div className="relative flex items-center">
          <RoundBtn label="뒤로" onPress={close}><IcBack /></RoundBtn>
          <h1 className="absolute left-1/2 -translate-x-1/2" style={{ fontSize: u(22), color: INK }}>단어 사전</h1>
        </div>
      </div>

      {/* 본문 */}
      <div className={`relative flex min-h-0 flex-1 flex-col ${key === 'home' ? 'overflow-hidden' : 'overflow-y-auto'}`}>
        <motion.div key={key} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18 }}
          className="flex min-h-0 flex-1 flex-col items-center" style={{ padding: `${u(20)} 0 ${u(12)}` }}>
          {body}
        </motion.div>
      </div>

      {/* 검색창 */}
      <div className="relative flex shrink-0 justify-center" style={{ padding: `${u(8)} 0 calc(env(safe-area-inset-bottom) + ${u(18)})` }}>
        <SearchBar value={q} onChange={change} onSubmit={submit} onClear={clear} inputRef={inputRef} onFocusChange={(f) => setTimeout(() => setFocused(f), f ? 0 : 120)} placeholder={ja ? '일본어·한국어로 찾아보세요' : '영어·한국어로 찾아보세요'}
          onCamera={() => ov.openFullSheet(({ close: c }) => <OcrPage close={c} learning={ja ? 'ja' : 'en'} onPick={pick} />, { title: '사진으로 찾기', bare: true })}
          onMic={() => ov.openSheet(({ close: c }) => <SpeechSheet close={c} learning={ja ? 'ja' : 'en'} onPick={pick} />, { title: '말로 찾기', bare: true })} />
      </div>
    </div>
  )
}
