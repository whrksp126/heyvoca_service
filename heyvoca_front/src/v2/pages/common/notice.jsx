import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { AnimatePresence, motion } from 'framer-motion'
import { SheetFrame } from './Sheet'
import { Slab } from '../home/HomeParts'
import { u } from '../home/scale'
import { feel } from '../../lib/feel'
import '../../styles/tokens.css'

const SUB = 'var(--c-8C7466,#8C7466)'

/** 두툼한 버튼 — tone: main(주황) | sub(크림) */
function Btn({ label, tone = 'main', onPress, wide }) {
  const main = tone === 'main'
  return (
    <Slab label={label} face={main ? 'var(--c-FD9F76,#FD9F76)' : 'var(--c-FFFDF8,#FFFDF8)'} edge={main ? 'var(--c-D17552,#D17552)' : 'var(--c-D6C2A4,#D6C2A4)'} base={main ? 'var(--c-E98660,#E98660)' : 'var(--c-E6D5BA,#E6D5BA)'} depth={5} radius={16}
      onPress={onPress} style={{ width: wide ? u(320) : main ? u(180) : u(130), height: u(52) }}>
      <span className="flex h-full items-center justify-center" style={{ fontSize: u(main ? 19 : 18), color: main ? '#fff' : 'var(--c-7A6253,#7A6253)', textShadow: main ? `0 ${u(1.5)} 0 var(--c-C9663F,#C9663F)` : 'none' }}>{label}</span>
    </Slab>
  )
}

function Notice({ title, body, ok = '확인', cancel, dismissible = true, onDone }) {
  const [open, setOpen] = useState(true)
  const [result, setResult] = useState(undefined)
  const done = (v) => { if (!open) return; setResult(v); setOpen(false) }
  useEffect(() => { feel.modalOpen() }, [])
  // 하드웨어 뒤로가기 — 열린 알림 시트를 먼저 닫는다(뒤 화면이 같이 뒤로 가지 않게). onBackPressed 가 맨 위 것을 부른다.
  useEffect(() => {
    if (!open) return undefined
    const stack = (window.__hvNotices = window.__hvNotices || [])
    const back = () => { if (dismissible) done(false) }
    stack.push(back)
    return () => { const i = stack.indexOf(back); if (i >= 0) stack.splice(i, 1) }
  })
  const footer = (
    <div className="flex justify-center" style={{ gap: u(10) }}>
      {cancel && <Btn label={cancel} tone="sub" onPress={() => done(false)} />}
      <Btn label={ok} wide={!cancel} onPress={() => done(true)} />
    </div>
  )
  return (
    <AnimatePresence onExitComplete={() => onDone(result ?? false)}>
      {open && (
        <motion.div key="n" className="fixed inset-0 z-[2147483000] flex flex-col justify-end hv-root">
          <motion.div className="absolute inset-0" style={{ background: 'rgba(60,40,25,.42)' }}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}
            onClick={() => dismissible && done(false)} />
          <motion.div className="relative" initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 420, damping: 38 }}>
            <SheetFrame title={title} close={dismissible ? () => done(false) : undefined} footer={footer}>
              {body && <p className="hv-body break-keep text-center" style={{ padding: `${u(6)} 0 ${u(8)}`, fontSize: u(14.5), lineHeight: 1.55, color: SUB, whiteSpace: 'pre-line' }}>{body}</p>}
            </SheetFrame>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

/**
 * v2 앱 밖(로그인 화면·전역 업데이트 안내 등)에서도 쓰는 새 스타일 알림 시트.
 * @returns Promise<boolean> — 확인 true, 취소·바깥 누름 false
 */
export function showNotice(opts) {
  return new Promise((resolve) => {
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    const onDone = (v) => { resolve(v); setTimeout(() => { root.unmount(); host.remove() }, 0) }
    root.render(<Notice {...opts} onDone={onDone} />)
  })
}
