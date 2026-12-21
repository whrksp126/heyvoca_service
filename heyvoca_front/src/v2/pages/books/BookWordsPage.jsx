import { useState } from 'react'
import usePress from '../../components/usePress'
import { useOverlay } from '../../overlay'
import { useShopBook, useBookWords } from '../../api'
import { renameBook, deleteBook } from '../../api/books'
import { SheetFrame } from '../common/Sheet'
import icSettings from '../../assets/hv/icons/settings@2x.webp'
import Backdrop from '../home/Backdrop'
import { INK, Slab, outlined } from '../home/HomeParts'
import { u, UNIT_STYLE } from '../home/scale'
import { RoundBtn, IcBack } from '../common/TopBar'
import BuySheet from '../shop/BuySheet'
import { coverSrc } from './covers'
import gem from '../../assets/hv/profile/ic_gem@2x.webp'
import { useBackHandler } from '../../lib/back'

const CAT_COVER = { daily: 'bk_daily', exam: 'bk_exam', biz: 'bk_biz', theme: 'bk_theme' }

const EDGE = 'var(--c-CDB89C,#CDB89C)'
const BASE = 'var(--c-EEDDC2,#EEDDC2)'
const SUB = 'var(--c-8C7466,#8C7466)'
const LINE = 'var(--c-EFE5D6,#EFE5D6)'

const Img = ({ src, w, style, className = '' }) => (
  <img src={src} alt="" draggable={false} className={`pointer-events-none select-none object-contain ${className}`} style={{ width: u(w), ...style }} />
)

function Panel({ children, style }) {
  return (
    <div className="relative" style={{ paddingBottom: u(4), ...style }}>
      <div aria-hidden className="absolute inset-x-0 bottom-0" style={{ top: u(4), borderRadius: u(18), background: BASE, border: `${u(2)} solid ${EDGE}` }} />
      <div className="relative overflow-hidden" style={{ borderRadius: u(18), background: 'var(--c-FFFBF0,#FFFBF0)', border: `${u(2)} solid ${EDGE}` }}>{children}</div>
    </div>
  )
}

function Chip({ active, children, onPress }) {
  const { pressed, handlers } = usePress(onPress, { minMs: 60 })
  return (
    <button type="button" {...handlers} className="shrink-0 select-none touch-manipulation rounded-full transition-transform duration-[80ms]"
      style={{ height: u(30), padding: `0 ${u(12)}`, background: active ? 'var(--c-7A5240,#7A5240)' : 'var(--c-FFFDF8,#FFFDF8)', border: `${u(1.5)} solid ${active ? 'var(--c-7A5240,#7A5240)' : 'var(--c-E2CFB2,#E2CFB2)'}`, transform: pressed ? 'scale(.94)' : 'none' }}>
      <span className="hv-body" style={{ fontSize: u(13), fontWeight: active ? 700 : 500, color: active ? '#fff' : 'var(--c-5B4338,#5B4338)' }}>{children}</span>
    </button>
  )
}

function Tag({ tone, children, icon }) {
  return (
    <span className="hv-body inline-flex shrink-0 items-center rounded-full" style={{ height: u(22), padding: `0 ${u(8)}`, gap: u(3), fontSize: u(11.5), fontWeight: 600, background: tone[0], border: `${u(1.2)} solid ${tone[1]}`, color: tone[2] }}>
      {icon && <Img src={icon} w={12} />}{children}
    </span>
  )
}

const OWNED = ['var(--c-E9F5E4,#E9F5E4)', 'var(--c-B9DAAE,#B9DAAE)', 'var(--c-4E8A3E,#4E8A3E)']

function WordRow({ w, last, right, dim }) {
  return (
    <div className="relative flex items-center" style={{ minHeight: u(50), padding: `${u(7)} ${u(14)} ${u(7)} ${u(16)}`, gap: u(10) }}>
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate" style={{ fontSize: u(16.5), lineHeight: 1.2, color: dim ? 'var(--c-9C8A7C,#9C8A7C)' : INK }}>{w.word}</span>
        <span className="hv-body truncate" style={{ marginTop: u(2), fontSize: u(12.5), color: dim ? 'var(--c-B3A497,#B3A497)' : 'var(--c-6E5A4E,#6E5A4E)' }}>{w.meaning}</span>
      </div>
      {right}
      {!last && <span aria-hidden className="absolute bottom-0" style={{ left: u(16), right: u(14), height: u(1.2), background: LINE }} />}
    </div>
  )
}

const Stars = ({ n }) => (
  <span className="flex" style={{ gap: u(1.5) }} aria-label={`난이도 ${n}`}>
    {[1, 2, 3, 4, 5].map((i) => (
      <svg key={i} viewBox="0 0 24 24" aria-hidden style={{ width: u(13), height: u(13) }}>
        <path d="M12 2.8 L14.7 8.6 L21 9.3 L16.3 13.6 L17.6 19.9 L12 16.7 L6.4 19.9 L7.7 13.6 L3 9.3 L9.3 8.6 Z" fill={i <= n ? 'var(--c-F2A33A,#F2A33A)' : 'none'} stroke={i <= n ? 'var(--c-D98A26,#D98A26)' : 'var(--c-D9C9B5,#D9C9B5)'} strokeWidth="1.8" strokeLinejoin="round" />
      </svg>
    ))}
  </span>
)

function SheetRow({ label, sub, onPress, danger }) {
  const { pressed, handlers } = usePress(onPress, { minMs: 60 })
  return (
    <button type="button" {...handlers} className="flex w-full select-none items-center text-left"
      style={{ minHeight: u(58), padding: `0 ${u(6)}`, borderBottom: `${u(1.2)} solid ${LINE}`, background: pressed ? 'rgba(180,150,110,.1)' : 'transparent' }}>
      <span className="flex flex-1 flex-col">
        <span style={{ fontSize: u(16.5), color: danger ? 'var(--c-C4503F,#C4503F)' : INK }}>{label}</span>
        {sub && <span className="hv-body" style={{ marginTop: u(2), fontSize: u(12.5), color: SUB }}>{sub}</span>}
      </span>
    </button>
  )
}

/** 단어장 설정 — 이름 바꾸기 · 삭제 */
function BookSettingsSheet({ book, close, onDeleted }) {
  const ov = useOverlay()
  const [step, setStep] = useState('menu') // menu | rename | delete
  const [name, setName] = useState(book.title || '')
  const [busy, setBusy] = useState(false)
  useBackHandler(() => setStep('menu'), step !== 'menu') // 이름 바꾸기·지우기 → 메뉴로 한 단계
  const t = name.trim()
  const run = async (fn, msg) => {
    if (busy) return
    setBusy(true)
    try { await fn(); ov.toast(msg); close(); return true } catch (e) { ov.toast(e?.message || '처리하지 못했어요'); setBusy(false); return false }
  }
  const btn = (label, on, onPress, tone = 'orange') => {
    const T = !on ? ['var(--c-EAE1D5,#EAE1D5)', 'var(--c-D3C5B3,#D3C5B3)', 'var(--c-DDD0BF,#DDD0BF)', null] : tone === 'red' ? ['var(--c-F08A7E,#F08A7E)', 'var(--c-C95E52,#C95E52)', 'var(--c-DB7266,#DB7266)', 'var(--c-B9554A,#B9554A)'] : ['var(--c-FD9F76,#FD9F76)', 'var(--c-D17552,#D17552)', 'var(--c-E98660,#E98660)', 'var(--c-C9663F,#C9663F)']
    return (
      <Slab label={label} face={T[0]} edge={T[1]} base={T[2]} depth={on ? 5 : 3} radius={16} onPress={on ? onPress : undefined} style={{ flex: 1, height: u(52) }}>
        <span className="flex h-full items-center justify-center" style={{ fontSize: u(19), ...(on ? outlined(T[3], 4) : { color: 'var(--c-B3A497,#B3A497)' }) }}>{label}</span>
      </Slab>
    )
  }
  const cancel = (
    <Slab label="취소" face="var(--c-FFFDF8,#FFFDF8)" edge="var(--c-D6C2A4,#D6C2A4)" base="var(--c-E6D5BA,#E6D5BA)" depth={5} radius={16} onPress={() => setStep('menu')} style={{ width: u(110), height: u(52) }}>
      <span className="flex h-full items-center justify-center" style={{ fontSize: u(18), color: 'var(--c-7A6253,#7A6253)' }}>취소</span>
    </Slab>
  )
  if (step === 'rename') {
    const ok = t.length > 0 && t !== book.title
    return (
      <SheetFrame title="이름 바꾸기" close={close} footer={<div className="flex" style={{ gap: u(10) }}>{cancel}{btn('바꾸기', ok, () => run(() => renameBook(book.id, t), '이름을 바꿨어요'))}</div>}>
        <label className="flex items-center" style={{ marginTop: u(4), height: u(52), padding: `0 ${u(14)}`, borderRadius: u(14), background: 'var(--c-FFFFFF,#FFFFFF)', border: `${u(2)} solid var(--c-F2B866,#F2B866)` }}>
          <input autoFocus value={name} maxLength={36} onChange={(e) => setName(e.target.value)} aria-label="단어장 이름"
            className="min-w-0 flex-1 bg-transparent font-hv outline-none" style={{ fontSize: u(18), color: INK }} />
          <span className="hv-body shrink-0" style={{ fontSize: u(12.5), color: SUB }}>{t.length} / 36</span>
        </label>
      </SheetFrame>
    )
  }
  if (step === 'delete') {
    return (
      <SheetFrame title="단어장을 지울까요?" close={close}
        footer={<div className="flex" style={{ gap: u(10) }}>{cancel}{btn('지우기', true, async () => { if (await run(() => deleteBook(book.id), '단어장을 지웠어요')) onDeleted() }, 'red')}</div>}>
        <div className="flex flex-col items-center text-center" style={{ padding: `${u(6)} 0 ${u(4)}` }}>
          <Img src={coverSrc(book.cover)} w={64} />
          <p style={{ marginTop: u(10), fontSize: u(18) }}>{book.title}</p>
          <p className="hv-body break-keep" style={{ marginTop: u(8), fontSize: u(13.5), lineHeight: 1.55, color: SUB }}>
            다른 단어장에 없는 단어는 학습 기록도 함께 지워져요.<br />지운 단어장은 되돌릴 수 없어요.
          </p>
        </div>
      </SheetFrame>
    )
  }
  return (
    <SheetFrame title="단어장 설정" close={close}>
      <SheetRow label="이름 바꾸기" sub={book.title} onPress={() => setStep('rename')} />
      <SheetRow label="단어장 지우기" sub={book.store ? '상점에서 산 단어장은 다시 사야 담을 수 있어요' : '담아 둔 단어도 함께 정리돼요'} danger onPress={() => setStep('delete')} />
    </SheetFrame>
  )
}

/**
 * 단어장 단어 목록 풀시트.
 *   source='shop' — 상점 단어장 상세: 보유/새 단어 구분 + 아래 구매하기(구매 확인 시트로)
 *   source='mine' — 내 단어장(id='all' 이면 내 모든 단어): 단어별 키우는 단계
 */
export default function BookWordsPage({ source, id, close }) {
  const ov = useOverlay()
  const shopQ = useShopBook(source === 'shop' ? id : null)
  const mineQ = useBookWords(source === 'mine' ? id : null)
  const d = source === 'shop' ? shopQ.data : mineQ.data
  const [filter, setFilter] = useState('all')

  const words = d?.words || []
  let chips
  let shown
  let more = 0
  let activeKey = filter
  if (source === 'shop') {
    const c = d?.counts || { all: words.length, new: 0, owned: 0 }
    chips = [['all', `전체 ${c.all}`], ['new', `새 단어 ${c.new}`], ['owned', `보유 ${c.owned}`]]
    // 구매 직후처럼 고른 칸이 0개가 되면 전체로 본다
    const f = filter !== 'all' && c[filter] === 0 ? 'all' : filter
    shown = words.filter((w) => f === 'all' || (f === 'owned' ? w.owned : !w.owned))
    more = Math.max(0, c[f] - shown.length)
    activeKey = f
  } else {
    chips = []
    shown = words
  }

  const cover = source === 'shop' ? (d?.cover || CAT_COVER[d?.category] || 'bk_theme') : d?.cover
  const openSettings = () => ov.openSheet(({ close: c }) => <BookSettingsSheet book={{ ...d, id }} close={c} onDeleted={close} />, { title: '단어장 설정', bare: true })
  const buy = () => ov.openSheet(({ close: c }) => (
    <BuySheet item={{ kind: 'book', id: d.id, name: d.title, price: d.price, img: coverSrc(cover) }} close={c} />
  ), { title: '구매', bare: true })

  return (
    <div className="relative flex h-[100dvh] w-full flex-col overflow-hidden font-hv" style={{ ...UNIT_STYLE, background: 'var(--hv-page)', color: INK }}>
      <Backdrop />
      {/* 머리글 */}
      <div className="relative mx-auto w-full shrink-0" style={{ maxWidth: u(560), padding: `calc(env(safe-area-inset-top) + ${u(56)}) ${u(23)} 0` }}>
        <div className="relative flex items-center">
          <RoundBtn label="뒤로" onPress={close}><IcBack /></RoundBtn>
          <h1 className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap" style={{ fontSize: u(21), color: INK }}>{source === 'shop' ? '단어장 살펴보기' : '내 단어장'}</h1>
          {source === 'mine' && id !== 'all' && d && (
            <span className="ml-auto"><RoundBtn label="단어장 설정" onPress={openSettings}><Img src={icSettings} w={22} /></RoundBtn></span>
          )}
        </div>
      </div>

      <div className="relative min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex flex-col" style={{ width: u(343), padding: `${u(18)} 0 ${u(20)}` }}>
          {/* 단어장 정보 */}
          <Panel>
            <div className="flex items-center" style={{ padding: `${u(14)} ${u(14)} ${u(14)} ${u(12)}`, gap: u(12) }}>
              <span className="flex shrink-0 items-center justify-center" style={{ width: u(62), height: u(62) }}>{d && <Img src={coverSrc(cover)} w={58} />}</span>
              <div className="flex min-w-0 flex-1 flex-col">
                <span style={{ fontSize: u(18), lineHeight: 1.25 }}>{d?.title || ' '}</span>
                {source === 'shop' && d && (
                  <>
                    <span className="hv-body" style={{ marginTop: u(4), fontSize: u(12), color: SUB }}>총 {d.total}단어</span>
                    <span className="flex items-center" style={{ marginTop: u(6), gap: u(8) }}>
                      <Stars n={d.level} />
                      <span className="flex items-center" style={{ gap: u(3), fontSize: u(16) }}><Img src={gem} w={17} />{d.price}</span>
                    </span>
                  </>
                )}
                {source === 'mine' && d && <span className="hv-body" style={{ marginTop: u(4), fontSize: u(12.5), color: SUB }}>단어 {words.length}개</span>}
              </div>
            </div>
          </Panel>

          {/* 걸러 보기 */}
          {chips.length > 0 && <div className="flex overflow-x-auto" style={{ scrollbarWidth: 'none', marginTop: u(14), gap: u(6) }}>
            {chips.map(([k, label]) => <Chip key={k} active={activeKey === k} onPress={() => setFilter(k)}>{label}</Chip>)}
          </div>}

          {/* 단어 목록 */}
          <div className="overflow-hidden" style={{ marginTop: u(10), borderRadius: u(16), background: 'var(--c-FFFDF8,#FFFDF8)', border: `${u(1.5)} solid var(--c-E6D8C2,#E6D8C2)` }}>
            {!d && <div className="hv-body text-center" style={{ padding: u(24), fontSize: u(13.5), color: SUB }}>불러오는 중…</div>}
            {d && shown.length === 0 && <div className="hv-body text-center" style={{ padding: u(24), fontSize: u(13.5), color: SUB }}>{source === 'mine' && words.length === 0 ? '아직 담은 단어가 없어요. 사전에서 단어를 담아 보세요!' : '해당하는 단어가 없어요'}</div>}
            {shown.map((w, i) => (
              <WordRow key={w.word} w={w} last={i === shown.length - 1} dim={source === 'shop' && w.owned}
                right={source === 'shop' && w.owned ? <Tag tone={OWNED}>보유</Tag> : null} />
            ))}
          </div>
          {source === 'shop' && more > 0 && (
            <span className="hv-body text-center" style={{ marginTop: u(10), fontSize: u(12.5), color: SUB }}>외 {more}개 단어가 더 들어 있어요</span>
          )}
        </div>
      </div>

      {/* 아래 고정 — 구매 */}
      {source === 'shop' && d && (
        <div className="relative flex shrink-0 justify-center" style={{ padding: `${u(10)} 0 calc(env(safe-area-inset-bottom) + ${u(18)})`, background: 'linear-gradient(to bottom, rgba(var(--hv-page-rgb),0), var(--hv-page) 30%)' }}>
          {d.bought ? (
            <div className="flex items-center justify-center" style={{ width: u(343), height: u(56), borderRadius: u(18), background: 'var(--c-E6EFE9,#E6EFE9)', border: `${u(2)} solid var(--c-C6DACD,#C6DACD)`, fontSize: u(18), color: 'var(--c-7C9A88,#7C9A88)' }}>내 단어장에 있어요</div>
          ) : (
            <Slab label="구매하기" face="var(--c-FDB660,#FDB660)" edge="var(--c-D98C34,#D98C34)" base="var(--c-E9A04B,#E9A04B)" depth={6} radius={18} onPress={buy} style={{ width: u(343), height: u(60) }}>
              <span className="flex h-full items-center justify-center" style={{ gap: u(8), fontSize: u(21), ...outlined('var(--c-C77B26,#C77B26)', 5) }}>
                <span className="flex items-center" style={{ gap: u(3) }}><Img src={gem} w={22} /><span>{d.price}</span></span>구매하기
              </span>
            </Slab>
          )}
        </div>
      )}
    </div>
  )
}
