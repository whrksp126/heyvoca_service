import { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { useOverlay } from '../../overlay'
import { useQuery, invalidateQuery } from '../../api/query'
import { v2Fetch } from '../../api/client'
import { INK, Slab, outlined } from '../home/HomeParts'
import { u } from '../home/scale'
import { SheetFrame } from '../common/Sheet'
import postMessageManager from '../../../utils/postMessageManager'
import { getNativeEnv, nativeUnavailableReason, describeBridgeError } from '../../../utils/nativeBridge'
import gem from '../../assets/hv/profile/ic_gem@2x.webp'

const SUB = 'var(--c-8C7466,#8C7466)'
const ACK_MS = 15000 // 앱이 '결제 시작' 신호를 줄 때까지
const RESULT_MS = 5 * 60 * 1000 // 시작은 했는데 결과가 안 올 때 — 결제를 취소하지 않고 화면만 풀어 준다

const Img = ({ src, w, style }) => <img src={src} alt="" draggable={false} className="pointer-events-none select-none object-contain" style={{ width: u(w), ...style }} />
const won = (n) => `${(Number(n) || 0).toLocaleString('ko-KR')}원`

/** 보석 더미 — 많을수록 여러 개 겹쳐 그린다 */
function GemPile({ n }) {
  const k = n >= 100 ? 3 : n >= 30 ? 2 : 1
  return (
    <span className="relative flex items-center justify-center" style={{ width: u(56), height: u(48) }}>
      {Array.from({ length: k }, (_, i) => (
        <Img key={i} src={gem} w={34 - i * 3} style={{ position: 'absolute', left: u(11 + (i - (k - 1) / 2) * 14), top: u(8 + (i % 2) * 6), transform: `rotate(${(i - 1) * 12}deg)` }} />
      ))}
    </span>
  )
}

/**
 * 보석 충전 — 기존 인앱 결제 그대로(상품: /v2/shop/gems → /mainpage/products, 결제: 네이티브 iapPurchase,
 * 지급: 앱이 /purchase/verify 로 검증한 뒤 결과를 postMessage 로 돌려준다).
 */
export default function GemSheet({ close, reason, onCharged }) {
  const ov = useOverlay()
  const env = getNativeEnv()
  const platform = env.platform === 'ios' ? 'ios' : 'android'
  const { data } = useQuery(['v2', 'shop-gems', platform], () => v2Fetch('/shop/gems', 'GET', { platform }), { staleTime: 300000 })
  const products = data?.products || []
  const [st, setSt] = useState({ phase: 'list' }) // list | paying | done | error
  const timers = useRef([])
  const clear = () => { timers.current.forEach(clearTimeout); timers.current = [] }

  useEffect(() => {
    postMessageManager.setupIAPPurchaseSuccess((d) => {
      clear()
      const r = d?.data?.data
      if (r?.verified) {
        setSt({ phase: 'done', added: Number(r.gem_added) || 0, total: Number(r.total_gems) || 0 })
        invalidateQuery(['v2', 'shop']); invalidateQuery(['v2', 'me']); invalidateQuery(['v2', 'home'])
      } else setSt({ phase: 'error', msg: '결제 확인을 받지 못했어요. 보석이 안 들어왔으면 고객지원으로 알려 주세요.' })
    })
    postMessageManager.setupIAPPurchaseError((d) => {
      clear()
      const m = typeof d?.data === 'string' ? d.data : d?.data?.message
      const cancelled = /cancel/i.test(String(d?.data?.error || d?.data?.code || ''))
      setSt({ phase: 'error', msg: !cancelled && m ? m : '스토어에서 결제가 취소됐어요.' })
    })
    return () => { clear(); postMessageManager.removeIAPPurchaseSuccess(); postMessageManager.removeIAPPurchaseError() }
  }, [])

  const pay = (p) => {
    const blocked = nativeUnavailableReason('iapPurchase')
    if (blocked) { ov.toast(env.isApp ? describeBridgeError(blocked) : '보석 충전은 헤이보카 앱에서 할 수 있어요'); return }
    clear()
    setSt({ phase: 'paying', p })
    let acked = false
    const off = postMessageManager.waitFor('iap_purchase_started', () => { acked = true })
    timers.current.push(setTimeout(() => { if (!acked) { off(); setSt({ phase: 'error', msg: '앱이 응답하지 않아요. 앱을 최신 버전으로 업데이트해 주세요.', p }) } }, ACK_MS))
    timers.current.push(setTimeout(() => setSt((s) => (s.phase === 'paying' ? { phase: 'error', msg: '결제가 오래 걸리고 있어요. 완료되면 보석이 자동으로 들어와요.', p } : s)), RESULT_MS))
    window.ReactNativeWebView?.postMessage(JSON.stringify({ type: 'iapPurchase', props: { itemId: p.product_id } }))
  }

  const btn = (label, onPress, main) => (
    <Slab label={label} face={main ? 'var(--c-FD9F76,#FD9F76)' : 'var(--c-FFFDF8,#FFFDF8)'} edge={main ? 'var(--c-D17552,#D17552)' : 'var(--c-D6C2A4,#D6C2A4)'} base={main ? 'var(--c-E98660,#E98660)' : 'var(--c-E6D5BA,#E6D5BA)'} depth={5} radius={16} onPress={onPress} style={{ width: u(main ? 180 : 130), height: u(52) }}>
      <span className="flex h-full items-center justify-center" style={{ fontSize: u(main ? 19 : 18), ...(main ? outlined('var(--c-C9663F,#C9663F)', 4) : { color: 'var(--c-7A6253,#7A6253)' }) }}>{label}</span>
    </Slab>
  )

  if (st.phase === 'done') {
    return (
      <SheetFrame title="충전 완료" close={close} footer={<div className="flex justify-center">{btn(onCharged ? '이어서 하기' : '좋아요', () => { close(); onCharged?.(st.total) }, true)}</div>}>
        <div className="flex flex-col items-center" style={{ paddingTop: u(6) }}>
          <motion.span initial={{ scale: 0.4, rotate: -10 }} animate={{ scale: [0.4, 1.2, 1], rotate: [-10, 6, 0] }} transition={{ duration: 0.45 }}><GemPile n={st.added} /></motion.span>
          <span style={{ marginTop: u(8), fontSize: u(26), ...outlined('var(--c-4E8FD0,#4E8FD0)', 5) }}>+{st.added}</span>
          <span className="hv-body" style={{ marginTop: u(6), fontSize: u(14.5), color: SUB }}>지금 보석 {st.total.toLocaleString('ko-KR')}개</span>
        </div>
      </SheetFrame>
    )
  }
  if (st.phase === 'paying' || st.phase === 'error') {
    const paying = st.phase === 'paying'
    return (
      <SheetFrame title={paying ? '결제 중' : '결제하지 못했어요'} close={paying ? undefined : close}
        footer={paying ? null : <div className="flex justify-center" style={{ gap: u(10) }}>{btn('닫기', close)}{st.p && btn('다시 시도', () => pay(st.p), true)}</div>}>
        <div className="flex flex-col items-center text-center" style={{ padding: `${u(6)} 0 ${u(4)}` }}>
          <motion.span animate={paying ? { y: [0, -6, 0] } : {}} transition={{ repeat: Infinity, duration: 0.8 }}><GemPile n={st.p?.gems || 10} /></motion.span>
          <p className="hv-body whitespace-pre-line break-keep" style={{ marginTop: u(12), fontSize: u(14.5), lineHeight: 1.55, color: paying ? SUB : 'var(--c-B4483A,#B4483A)' }}>
            {paying ? '스토어 결제 창에서 진행해 주세요.\n완료되면 보석이 바로 들어와요.' : st.msg}
          </p>
        </div>
      </SheetFrame>
    )
  }
  return (
    <SheetFrame title="보석 충전" close={close}>
      {reason && <p className="hv-body text-center break-keep" style={{ marginBottom: u(12), fontSize: u(14.5), lineHeight: 1.5, color: 'var(--c-B4552A,#B4552A)', fontWeight: 700 }}>{reason}</p>}
      <div className="flex flex-col" style={{ gap: u(10), paddingTop: u(2) }}>
        {!products.length && <p className="hv-body text-center" style={{ padding: `${u(20)} 0`, fontSize: u(14), color: SUB }}>상품을 불러오는 중…</p>}
        {products.map((p, i) => (
          <Slab key={p.product_id} label={`${p.name} ${won(p.price)}`} face="var(--c-FFFDF8,#FFFDF8)" edge="var(--c-D6C2A4,#D6C2A4)" base="var(--c-E6D5BA,#E6D5BA)" depth={4} radius={16} onPress={() => pay(p)} style={{ width: '100%', height: u(70) }}>
            <span className="flex h-full items-center" style={{ padding: `0 ${u(14)} 0 ${u(8)}`, gap: u(8) }}>
              <GemPile n={p.gems} />
              <span className="flex min-w-0 flex-1 flex-col">
                <span style={{ fontSize: u(18), color: INK }}>보석 {p.gems}개</span>
                {i === products.length - 1 && products.length > 1 && <span className="hv-body" style={{ fontSize: u(12), color: 'var(--c-C26B3F,#C26B3F)', fontWeight: 700 }}>가장 넉넉해요</span>}
              </span>
              <span className="flex items-center justify-center" style={{ height: u(38), padding: `0 ${u(14)}`, borderRadius: u(12), background: 'var(--c-FFEDE0,#FFEDE0)', border: `${u(1.6)} solid var(--c-F4B98F,#F4B98F)`, fontSize: u(16), color: 'var(--c-B4552A,#B4552A)' }}>{won(p.price)}</span>
            </span>
          </Slab>
        ))}
      </div>
      <p className="hv-body text-center break-keep" style={{ marginTop: u(14), fontSize: u(12), lineHeight: 1.5, color: 'var(--c-A8927F,#A8927F)' }}>
        {env.isApp ? '결제는 스토어 계정으로 진행돼요.' : '보석 충전은 헤이보카 앱에서 할 수 있어요.'}
      </p>
    </SheetFrame>
  )
}
