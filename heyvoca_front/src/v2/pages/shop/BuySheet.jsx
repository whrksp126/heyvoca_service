import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useOverlay } from '../../overlay'
import { useShop, buyShop } from '../../api'
import { INK, Slab, outlined } from '../home/HomeParts'
import { u } from '../home/scale'
import { SheetFrame } from '../common/Sheet'
import GemSheet from './GemSheet'
import gem from '../../assets/hv/profile/ic_gem@2x.webp'
import { feel } from '../../lib/feel'

/** 새 단어 학습에서 '배울 단어가 없어요' → 상점으로 왔을 때 표식. 단어장을 사면 바로 새 단어 학습으로 돌아간다 */
export const AFTER_BOOK_KEY = 'hv2_after_book'

const Img = ({ src, w }) => <img src={src} alt="" draggable={false} className="pointer-events-none select-none object-contain" style={{ width: u(w) }} />

/**
 * 구매 확인 바텀시트 — 상점·단어장 상세·연속 기록(보호권)에서 같이 쓴다.
 * item = { kind: 'book'|'item'|'empty_book', id, name, price, img(url) }
 */
export default function BuySheet({ item, close, onDone }) {
  const ov = useOverlay()
  const navigate = useNavigate()
  const gems = useShop().data?.gems
  const [busy, setBusy] = useState(false)
  const isEmpty = item.kind === 'empty_book'
  const [title, setTitle] = useState('내 단어장')
  const free = !item.price
  const lack = !free && gems != null && gems < item.price
  const charge = () => { close(); setTimeout(() => ov.openSheet(({ close: c }) => <GemSheet close={c} />, { title: '보석 충전', bare: true }), 260) }
  const buy = async () => {
    if (lack) { charge(); return }
    if (isEmpty && !title.trim()) { ov.toast('단어장 이름을 적어 주세요'); return }
    setBusy(true)
    try {
      await buyShop({ kind: item.kind, id: item.id, ...(isEmpty ? { title: title.trim() } : {}) })
      close(); feel.purchase()
      let resume = null
      if (item.kind === 'book') { try { resume = sessionStorage.getItem(AFTER_BOOK_KEY); sessionStorage.removeItem(AFTER_BOOK_KEY) } catch { /* noop */ } }
      if (resume) {
        // 새 단어 학습에서 넘어왔다 — 홈을 거치지 않고 바로 이어서 배운다
        ov.toast('내 단어장에 들어왔어요! 바로 배워 볼게요')
        // closeAll 은 history.go(-n) 이라 비동기로 뒤로 간다 — 그 popstate 가 끝난 뒤에 학습으로 가야 홈으로 되돌아가지 않는다
        const go = () => navigate(`/v2/study?mode=${resume}`, { state: { fromHome: true } })
        setTimeout(() => {
          if (!ov.depth()) { go(); return }
          let done = false
          const once = () => { if (done) return; done = true; window.removeEventListener('popstate', once); setTimeout(go, 30) }
          window.addEventListener('popstate', once)
          setTimeout(once, 900)
          ov.closeAll()
        }, 320)
        return
      }
      ov.toast(item.kind === 'book' ? '내 단어장에 들어왔어요!' : isEmpty ? '새 단어장을 만들었어요!' : '구매했어요!')
      onDone?.()
    } catch (e) {
      setBusy(false); feel.denied()
      ov.toast(e.code === 'not_enough_gems' || e.message === 'not_enough_gems' ? '보석이 부족해요' : e.message || '사지 못했어요')
    }
  }
  return (
    <SheetFrame close={close}
      footer={(
        <div className="flex justify-center" style={{ gap: u(10) }}>
          <Slab label="취소" face="var(--c-FFFDF8,#FFFDF8)" edge="var(--c-D6C2A4,#D6C2A4)" base="var(--c-E6D5BA,#E6D5BA)" depth={5} radius={16} onPress={close} style={{ width: u(130), height: u(52) }}>
            <span className="flex h-full items-center justify-center" style={{ fontSize: u(18), color: 'var(--c-7A6253,#7A6253)' }}>취소</span>
          </Slab>
          <Slab label={lack ? '보석 충전하기' : isEmpty ? '만들기' : '구매하기'} face="var(--c-FDB660,#FDB660)" edge="var(--c-D98C34,#D98C34)" base="var(--c-E9A04B,#E9A04B)" depth={5} radius={16} onPress={busy ? undefined : buy} style={{ width: u(180), height: u(52) }}>
            <span className="flex h-full items-center justify-center" style={{ fontSize: u(19), ...outlined('var(--c-C77B26,#C77B26)', 4.5) }}>{lack ? '보석 충전하기' : isEmpty ? '만들기' : '구매하기'}</span>
          </Slab>
        </div>
      )}>
      <div className="flex flex-col items-center" style={{ paddingTop: u(10) }}>
        <span className="flex items-center justify-center rounded-full" style={{ width: u(96), height: u(96), background: 'var(--c-F6ECDC,#F6ECDC)' }}>
          {item.img && <Img src={item.img} w={66} />}
        </span>
        <span className="text-center" style={{ marginTop: u(10), fontSize: u(19), color: INK }}>{item.name}</span>
        {free
          ? <span className="hv-body" style={{ marginTop: u(6), fontSize: u(14.5), color: 'var(--c-6E5A4E,#6E5A4E)' }}>무료로 만들어요</span>
          : (
            <span className="hv-body flex items-center" style={{ marginTop: u(6), gap: u(4), fontSize: u(14.5), color: 'var(--c-6E5A4E,#6E5A4E)' }}>
              <Img src={gem} w={17} />{item.price}개로 살까요?
            </span>
          )}
        {isEmpty && (
          <input value={title} onChange={(e) => setTitle(e.target.value.slice(0, 20))} aria-label="단어장 이름" placeholder="단어장 이름"
            className="hv-body w-full text-center outline-none"
            style={{ marginTop: u(12), height: u(46), borderRadius: u(14), background: 'var(--c-FFFDF8,#FFFDF8)', border: `${u(1.8)} solid var(--c-E3D3BC,#E3D3BC)`, fontSize: u(16), color: INK }} />
        )}
        {lack && <span className="hv-body" style={{ marginTop: u(4), fontSize: u(12.5), color: 'var(--c-D0584A,#D0584A)' }}>보석이 {item.price - gems}개 모자라요</span>}
      </div>
    </SheetFrame>
  )
}
