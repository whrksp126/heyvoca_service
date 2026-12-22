import { useEffect, useRef, useState } from 'react'
import usePress from '../../components/usePress'
import { useOverlay } from '../../overlay'
import { useShop } from '../../api'
import Backdrop from '../home/Backdrop'
import { INK, Slab, outlined } from '../home/HomeParts'
import { u, UNIT_STYLE } from '../home/scale'
import { RoundBtn, IcBack } from '../common/TopBar'
import header from '../../assets/hv/shop/header@2x.webp'
import gem from '../../assets/hv/profile/ic_gem@2x.webp'
import shieldArt from '../../assets/hv/streak/shield@2x.webp'
import BuySheet, { AFTER_BOOK_KEY } from './BuySheet'
import GemSheet from './GemSheet'
import BookWordsPage from '../books/BookWordsPage'
import { feel } from '../../lib/feel'

const art = import.meta.glob('../../assets/hv/shop/*@2x.webp', { eager: true, query: '?url', import: 'default' })
const shopArt = (n) => art[`../../assets/hv/shop/${n}@2x.webp`]

const EDGE = 'var(--c-CDB89C,#CDB89C)'
const BASE = 'var(--c-EEDDC2,#EEDDC2)'
const SUB = 'var(--c-8C7466,#8C7466)'

// 아이템 카드 색 — 햄도쿠 상점 카드처럼 칸마다 연한 색 + 같은 계열 테두리
const TONE = {
  yellow: { face: 'var(--c-FFF6DE,#FFF6DE)', edge: 'var(--c-EBCB86,#EBCB86)', base: 'var(--c-F3DDA9,#F3DDA9)', tag: 'var(--c-F0A43A,#F0A43A)' },
  mint: { face: 'var(--c-E7F6EE,#E7F6EE)', edge: 'var(--c-A9D6BC,#A9D6BC)', base: 'var(--c-C7E7D4,#C7E7D4)', tag: 'var(--c-55B07F,#55B07F)' },
  peach: { face: 'var(--c-FDEEE3,#FDEEE3)', edge: 'var(--c-EDBF9E,#EDBF9E)', base: 'var(--c-F5D5BE,#F5D5BE)', tag: 'var(--c-E58A4E,#E58A4E)' },
  pink: { face: 'var(--c-FDEAEC,#FDEAEC)', edge: 'var(--c-EDB3BA,#EDB3BA)', base: 'var(--c-F5CDD2,#F5CDD2)', tag: 'var(--c-E26D7C,#E26D7C)' },
  lilac: { face: 'var(--c-F1ECFB,#F1ECFB)', edge: 'var(--c-C6B6E8,#C6B6E8)', base: 'var(--c-DCD1F2,#DCD1F2)', tag: 'var(--c-8E72D0,#8E72D0)' },
  cream: { face: 'var(--c-FFFBF0,#FFFBF0)', edge: EDGE, base: BASE, tag: 'var(--c-C99A5E,#C99A5E)' },
}

const Img = ({ src, w, style, className = '' }) => (
  <img src={src} alt="" draggable={false} className={`pointer-events-none select-none object-contain ${className}`} style={{ width: u(w), ...style }} />
)

/**
 * 색 카드 + 아래 두께 + 왼쪽 위 리본. 리본이 있든 없든 높이·간격이 같다(탭 바꿀 때 울렁임 방지).
 * onPress 가 있으면 카드 전체가 눌린다.
 */
function Card({ tone = 'cream', tag, children, height, onPress, label }) {
  const T = TONE[tone]
  const { pressed, handlers } = usePress(onPress, { minMs: 80 })
  const d = 4 // 눌림은 윗면만 내려가게(바깥 크기 고정)
  const Box = onPress ? 'button' : 'div'
  return (
    <Box {...(onPress ? { type: 'button', 'aria-label': label, ...handlers } : {})}
      className={`relative block w-full text-left ${onPress ? 'select-none touch-manipulation' : ''}`}
      style={{ marginTop: u(10) }}>
      <span aria-hidden className="absolute inset-x-0 bottom-0" style={{ top: u(d), borderRadius: u(18), background: T.base, border: `${u(2)} solid ${T.edge}` }} />
      <span className="relative block overflow-hidden" style={{ height: u(height), marginBottom: u(d), borderRadius: u(18), background: T.face, border: `${u(2)} solid ${T.edge}`, transform: `translateY(${pressed ? u(3) : 0})`, transition: 'transform 80ms' }}>{children}</span>
      {tag && (
        <span className="absolute flex items-center" style={{ transform: `translateY(${pressed ? u(3) : 0})`, transition: 'transform 80ms', left: u(14), top: u(-10), height: u(22), padding: `0 ${u(10)}`, borderRadius: `${u(8)} ${u(8)} ${u(8)} ${u(3)}`, background: T.tag, boxShadow: `0 ${u(2)} 0 rgba(90,58,46,.18)`, fontSize: u(12.5) }}>
          <span style={{ color: '#fff' }}>{tag}</span>
        </span>
      )}
    </Box>
  )
}

/** 보석 가격 버튼 */
function PriceBtn({ price, onPress, done, doneLabel = '보유 중', w = 86, soon }) {
  if (soon && price) {
    // 가격은 정해졌지만 아직 쓸 수 없는 아이템 — 가격을 흐리게 보여 주고 '준비 중'
    return (
      <span className="hv-body flex flex-col items-center justify-center" style={{ width: u(w), height: u(40), borderRadius: u(12), background: 'var(--c-EFE8DD,#EFE8DD)', border: `${u(1.5)} solid var(--c-DCCFBE,#DCCFBE)`, color: 'var(--c-9C8A7C,#9C8A7C)', lineHeight: 1.1 }}>
        <span className="flex items-center" style={{ gap: u(3), fontSize: u(14), opacity: 0.75 }}><Img src={gem} w={14} />{price}</span>
        <span style={{ fontSize: u(10.5) }}>준비 중</span>
      </span>
    )
  }
  if (soon) done = true
  if (soon) doneLabel = '준비 중'
  if (done) {
    return <span className="hv-body flex items-center justify-center" style={{ width: u(w), height: u(36), borderRadius: u(12), background: 'var(--c-EFE8DD,#EFE8DD)', border: `${u(1.5)} solid var(--c-DCCFBE,#DCCFBE)`, fontSize: u(13), color: 'var(--c-9C8A7C,#9C8A7C)' }}>{doneLabel}</span>
  }
  return (
    <Slab label={`보석 ${price}개로 사기`} face="var(--c-FFFDF8,#FFFDF8)" edge="var(--c-D6C2A4,#D6C2A4)" base="var(--c-E6D5BA,#E6D5BA)" depth={4} radius={12} onPress={onPress} style={{ width: u(w), height: u(40) }}>
      <span className="flex h-full items-center justify-center" style={{ gap: u(4), fontSize: u(17), color: INK }}>
        {price ? <><Img src={gem} w={18} />{price}</> : <span style={{ fontSize: u(16), color: 'var(--c-3E8F6C,#3E8F6C)' }}>무료</span>}
      </span>
    </Slab>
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

function Chip({ active, children, onPress }) {
  const { pressed, handlers } = usePress(onPress, { minMs: 60 })
  return (
    <button type="button" {...handlers} className="shrink-0 select-none touch-manipulation rounded-full transition-transform duration-[80ms]"
      style={{ height: u(32), padding: `0 ${u(13)}`, background: active ? 'var(--c-7A5240,#7A5240)' : 'var(--c-FFFDF8,#FFFDF8)', border: `${u(1.5)} solid ${active ? 'var(--c-7A5240,#7A5240)' : 'var(--c-E2CFB2,#E2CFB2)'}`, boxShadow: active ? 'none' : `0 ${u(2)} 0 var(--c-EADBC3,#EADBC3)`, transform: pressed ? 'scale(.94)' : 'none' }}>
      <span className="hv-body" style={{ fontSize: u(13.5), fontWeight: active ? 700 : 500, color: active ? 'var(--hv-on-dark)' : 'var(--c-5B4338,#5B4338)' }}>{children}</span>
    </button>
  )
}

/** 처마 바로 아래 두 갈래 탭 — 고른 탭은 처마 색(분홍)으로 도드라진다 */
function Tabs({ tab, onChange }) {
  return (
    <div className="flex" style={{ width: u(343), padding: u(4), gap: u(4), borderRadius: u(18), background: 'var(--c-F3E7D4,#F3E7D4)', border: `${u(2)} solid ${EDGE}` }}>
      {[['books', '단어장 스토어'], ['items', '학습 아이템']].map(([k, label]) => {
        const on = tab === k
        return (
          <button key={k} type="button" onClick={() => { feel.tab(); onChange(k) }} className="relative flex-1 select-none touch-manipulation"
            style={{ height: u(42), borderRadius: u(14), background: on ? 'var(--c-F59A8E,#F59A8E)' : 'transparent', boxShadow: on ? `inset 0 ${u(-3)} 0 var(--c-DE7C70,#DE7C70)` : 'none', transition: 'background .15s' }}>
            <span style={{ fontSize: u(17), ...(on ? outlined('var(--c-D36D61,#D36D61)', 4) : { color: 'var(--c-A48D7C,#A48D7C)' }) }}>{label}</span>
          </button>
        )
      })}
    </div>
  )
}

const CAT_ART = { daily: 'bk_daily', exam: 'bk_exam', biz: 'bk_biz', theme: 'bk_theme' }

const Chevron = () => (
  <svg viewBox="0 0 10 16" aria-hidden style={{ width: u(7), height: u(11) }}><path d="M2 2 L8 8 L2 14" stroke="var(--c-A8968A,#A8968A)" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
)

function BookStore({ shop, onBuy, onOpenBook }) {
  const [cat, setCat] = useState('all')
  const all = (shop.books || []).filter((b) => cat === 'all' || b.category === cat)
  // 단어장이 수백 권이라 한 번에 그리면 상점이 열리는 동안 버벅인다 — 처음엔 화면에 보일 만큼만,
  // 나머지는 열림 움직임이 끝난 뒤·아래로 내릴 때 이어서 그린다
  const [limit, setLimit] = useState(8)
  const more = useRef(null)
  useEffect(() => { setLimit(8) }, [cat])
  useEffect(() => {
    if (limit >= all.length) return undefined
    const el = more.current
    if (!el) return undefined
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) setLimit((n) => n + 16) }, { rootMargin: '600px 0px' })
    const t = setTimeout(() => io.observe(el), 380)
    return () => { clearTimeout(t); io.disconnect() }
  }, [limit, all.length])
  const books = all.slice(0, limit)
  return (
    <div className="flex flex-col" style={{ width: u(343) }}>
      <div className="flex overflow-x-auto" style={{ scrollbarWidth: 'none', gap: u(7), margin: `0 ${u(-23)}`, padding: `${u(2)} ${u(23)} ${u(4)}` }}>
        {(shop.categories || []).map((c) => <Chip key={c.key} active={cat === c.key} onPress={() => setCat(c.key)}>{c.label}</Chip>)}
      </div>

      {/* 나만의 빈 단어장 */}
      <div style={{ marginTop: u(4) }}>
        <Card tone="mint" tag="직접 만들기" height={124}>
          <span className="flex h-full items-center" style={{ padding: `${u(8)} ${u(14)} 0 ${u(12)}`, gap: u(12) }}>
            <span className="flex shrink-0 items-center justify-center rounded-full" style={{ width: u(80), height: u(80), background: 'rgba(var(--hv-glass-rgb),.7)' }}>
              <Img src={shopArt('it_emptybook')} w={58} />
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span style={{ fontSize: u(18), lineHeight: 1.2 }}>나만의 빈 단어장</span>
              <span className="hv-body" style={{ marginTop: u(3), fontSize: u(12), lineHeight: 1.4, color: 'var(--c-5E7566,#5E7566)' }}>내 단어를 직접 모아 키우는 단어장이에요</span>
              <span className="flex justify-end" style={{ marginTop: u(6) }}><PriceBtn price={shop.empty_book?.price ?? 0} onPress={() => onBuy({ kind: 'empty_book', id: 'empty', name: '나만의 빈 단어장', price: shop.empty_book?.price ?? 0, img: shopArt('it_emptybook') })} /></span>
            </span>
          </span>
        </Card>
      </div>

      <span style={{ marginTop: u(20), padding: `0 ${u(4)}`, fontSize: u(17) }}>추천 & 인기 단어장</span>
      <div className="flex flex-col" style={{ gap: u(2) }}>
        {books.map((b) => (
          <Card key={b.id} tag={b.badge} height={98} onPress={() => onOpenBook(b.id)} label={b.title}>
            <span className="flex h-full items-center" style={{ padding: `${u(6)} ${u(12)} 0 ${u(12)}`, gap: u(10) }}>
              <span className="flex shrink-0 items-center justify-center" style={{ width: u(56), height: u(60) }}>
                <Img src={shopArt(b.cover || CAT_ART[b.category] || 'bk_theme')} w={50} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate" style={{ fontSize: u(15.5), lineHeight: 1.25 }}>{b.title}</span>
                <span className="hv-body truncate" style={{ marginTop: u(3), fontSize: u(11.5), color: SUB }}>총 {b.total}단어 · 새 단어 +{b.new_words}개 (보유 {b.owned_words}개)</span>
                <span className="flex items-center justify-between" style={{ marginTop: u(7) }}>
                  <Stars n={b.level} />
                  {b.bought
                    ? <span className="hv-body" style={{ fontSize: u(12.5), color: 'var(--c-7C9A88,#7C9A88)' }}>내 단어장에 있어요</span>
                    : <span className="flex items-center" style={{ gap: u(3), fontSize: u(16), color: INK }}><Img src={gem} w={17} />{b.price}</span>}
                </span>
              </span>
              <Chevron />
            </span>
          </Card>
        ))}
        {books.length === 0 && <span className="hv-body text-center" style={{ padding: u(24), fontSize: u(13.5), color: SUB }}>이 분류의 단어장은 곧 들어와요</span>}
        {limit < all.length && <div ref={more} aria-hidden style={{ height: u(98 * Math.min(4, all.length - limit)) }} />}
      </div>
    </div>
  )
}

// 연속 학습 보호권은 연속 기록 화면의 방패 그림을 그대로 쓴다
const ITEM_ART = { shield: shieldArt, combo: shopArt('it_combo'), hint: shopArt('it_hint') }

function ItemShop({ shop, onBuy }) {
  return (
    <div className="flex flex-col" style={{ width: u(343), gap: u(4) }}>
      {(shop.items || []).map((it) => (
        <Card key={it.key} tone={it.tone} tag={it.badge} height={128}>
          <span className="flex h-full items-center" style={{ padding: `${u(8)} ${u(14)} 0 ${u(12)}`, gap: u(12) }}>
            <span className="flex shrink-0 items-center justify-center rounded-full" style={{ width: u(80), height: u(80), background: 'rgba(var(--hv-glass-rgb),.72)' }}>
              <Img src={ITEM_ART[it.key]} w={it.key === 'shield' ? 50 : 58} />
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span style={{ fontSize: u(17), lineHeight: 1.2 }}>{it.name}</span>
              <span className="hv-body" style={{ marginTop: u(3), fontSize: u(12), lineHeight: 1.4, color: 'var(--c-6E5A4E,#6E5A4E)', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', minHeight: u(34) }}>{it.desc}</span>
              <span className="flex items-center justify-between" style={{ marginTop: u(4) }}>
                <span className="hv-body" style={{ fontSize: u(12), color: SUB }}>{it.owned ? `보유 ${it.owned}개` : ''}</span>
                <PriceBtn price={it.price} soon={it.soon} onPress={() => onBuy({ kind: 'item', id: it.key, name: it.name, price: it.price, img: ITEM_ART[it.key] })} />
              </span>
            </span>
          </span>
        </Card>
      ))}
    </div>
  )
}

function GemChip({ n, onPlus }) {
  return (
    <span className="flex items-center rounded-full" style={{ height: u(32), padding: `0 ${u(4)} 0 ${u(8)}`, gap: u(4), background: 'var(--c-FFFDF8,#FFFDF8)', boxShadow: `0 ${u(2)} ${u(6)} rgba(120,90,60,.16)` }}>
      <Img src={gem} w={19} />
      <span style={{ minWidth: u(28), fontSize: u(16), color: INK }}>{n ?? '–'}</span>
      <button type="button" aria-label="보석 충전" onClick={onPlus} className="flex items-center justify-center rounded-full" style={{ width: u(24), height: u(24), background: 'var(--c-F59A8E,#F59A8E)' }}>
        <svg viewBox="0 0 12 12" aria-hidden style={{ width: u(11), height: u(11) }}><path d="M6 1.5 V10.5 M1.5 6 H10.5" stroke="var(--c-FFFFFF,#FFFFFF)" strokeWidth="2.4" strokeLinecap="round" /></svg>
      </button>
    </span>
  )
}

/**
 * 상점 풀시트 — 홈 우측 상단 상점 버튼으로 오른쪽에서 들어온다.
 * 처마(간판 + 토끼) 아래에 탭(단어장 스토어 / 학습 아이템). 데이터는 /v2/shop.
 */
export default function ShopPage({ close, initialTab = 'books' }) {
  // 상점을 그냥 닫으면 '단어장 사면 새 단어 학습으로' 표식도 지운다(나중 구매 때 갑자기 학습으로 가지 않게)
  useEffect(() => () => { try { sessionStorage.removeItem(AFTER_BOOK_KEY) } catch { /* noop */ } }, [])
  const ov = useOverlay()
  const shop = useShop().data
  const [tab, setTab] = useState(initialTab)

  const onBuy = (item) => ov.openSheet(({ close: c }) => <BuySheet item={item} close={c} />, { title: '구매', bare: true })
  const onOpenBook = (id) => ov.openFullSheet(({ close: c }) => <BookWordsPage source="shop" id={id} close={c} />, { title: '단어장', bare: true })

  return (
    <div className="relative flex h-[100dvh] w-full flex-col overflow-hidden font-hv" style={{ ...UNIT_STYLE, background: 'var(--hv-page)', color: INK }}>
      <Backdrop />
      {/* 고정 버튼 뒤 옅은 바탕 — 스크롤된 내용이 버튼과 겹쳐 보이지 않게 */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 z-[2]" style={{ height: `calc(env(safe-area-inset-top) + ${u(118)})`, background: 'linear-gradient(to bottom, var(--hv-page) 72%, rgba(var(--hv-page-rgb),0))' }} />
      {/* 뒤로 · 보석 — 고정, 아래 내용만 스크롤 */}
      <div className="absolute inset-x-0 z-[3] mx-auto flex items-center justify-between" style={{ top: `calc(env(safe-area-inset-top) + ${u(56)})`, maxWidth: u(560), padding: `0 ${u(23)}` }}>
        <RoundBtn label="뒤로" onPress={close}><IcBack /></RoundBtn>
        <GemChip n={shop?.gems} onPlus={() => ov.openSheet(({ close: c }) => <GemSheet close={c} />, { title: '보석 충전', bare: true })} />
      </div>
      <div className="absolute inset-0 overflow-y-auto overflow-x-hidden">
      <div className="relative mx-auto flex flex-col items-center"
        style={{ paddingTop: `calc(env(safe-area-inset-top) + ${u(52)})`, paddingBottom: `calc(env(safe-area-inset-bottom) + ${u(28)})` }}>

        {/* 처마 + 간판 */}
        <div className="relative" style={{ width: u(330), marginTop: u(22) }}>
          <Img src={header} w={330} className="block" />
          <span className="absolute inset-x-0 text-center" style={{ top: '61.5%', fontSize: u(30), lineHeight: 1, color: 'var(--hv-ink-fixed)', letterSpacing: '0.04em' }}>상점</span>
        </div>

        <div style={{ marginTop: u(6) }}><Tabs tab={tab} onChange={setTab} /></div>

        <div style={{ marginTop: u(10) }}>
          {!shop ? <span className="hv-body" style={{ fontSize: u(14), color: SUB }}>불러오는 중…</span>
            : tab === 'books' ? <BookStore shop={shop} onBuy={onBuy} onOpenBook={onOpenBook} /> : <ItemShop shop={shop} onBuy={onBuy} />}
        </div>
      </div>
      </div>
    </div>
  )
}
