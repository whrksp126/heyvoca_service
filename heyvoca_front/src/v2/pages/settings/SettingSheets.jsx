import { useRef } from 'react'
import { useOverlay } from '../../overlay'
import { useSettings, saveSettings } from '../../api'
import { registerDeviceToken } from '../../api/settings'
import { invalidateAll } from '../../api/query'
import { isAppVersionAtLeast } from '../../../utils/osFunction'
import postMessageManager from '../../../utils/postMessageManager'
import { INK, Slab } from '../home/HomeParts'
import { u } from '../home/scale'
import { SheetFrame, Toggle, Choice } from '../common/Sheet'
import { logout, withdraw } from '../../api/auth'

/*
 * 설정 항목별 바텀시트 — 고르는 즉시 저장(POST /v2/settings).
 * 화면은 useSettings 로 살아 있는 값을 다시 읽으므로 닫지 않아도 바로 반영된다.
 */

const SUB = '#8C7466'

function useSave() {
  const ov = useOverlay()
  return async (patch) => {
    try { await saveSettings(patch) } catch { ov.toast('저장하지 못했어요') }
  }
}

const Note = ({ children }) => <p className="hv-body text-center" style={{ marginTop: u(14), fontSize: u(12.5), lineHeight: 1.5, color: SUB }}>{children}</p>

/** 하루 학습량 — 새로 심는 단어 수 */
export function DailyNewSheet({ close }) {
  const st = useSettings().data
  const save = useSave()
  const cur = st?.daily_new ?? 20
  const opts = [[5, '가볍게'], [10, '산책하듯'], [15, '꾸준히'], [20, '추천'], [30, '부지런히'], [40, '몰아서']]
  return (
    <SheetFrame title="신규 학습 단어 개수" close={close}>
      <p className="hv-body text-center" style={{ fontSize: u(13.5), color: '#6E5A4E' }}>신규 단어 학습에서 하루에 새로 배울 단어 수를 골라 주세요</p>
      <div className="grid grid-cols-3" style={{ marginTop: u(14), gap: u(10) }}>
        {opts.map(([n, label]) => (
          <Choice key={n} selected={cur === n} onPress={() => save({ daily_new: n })} style={{ height: u(70), justifyContent: 'center' }}>
            <span className="flex w-full flex-col items-center">
              <span style={{ fontSize: u(22), lineHeight: 1.1, color: INK }}>{n}<span style={{ fontSize: u(13) }}>개</span></span>
              <span className="hv-body" style={{ marginTop: u(2), fontSize: u(11.5), color: n === 20 ? '#D9822B' : SUB, fontWeight: n === 20 ? 700 : 500 }}>{label}</span>
            </span>
          </Choice>
        ))}
      </div>
      <Note>단어 학습(복습)에 나오는 단어는 이 수와 상관없이 때가 되면 나와요</Note>
    </SheetFrame>
  )
}

/** 예문 보기 */
export function ExamplesSheet({ close }) {
  const st = useSettings().data
  const save = useSave()
  const on = st?.show_examples !== false
  const opt = (v, title, desc, preview) => (
    <Choice selected={on === v} onPress={() => save({ show_examples: v })} style={{ padding: `${u(12)} ${u(14)}`, alignItems: 'flex-start' }}>
      <span className="flex w-full flex-col">
        <span style={{ fontSize: u(17), color: INK }}>{title}</span>
        <span className="hv-body" style={{ marginTop: u(2), fontSize: u(12.5), color: SUB }}>{desc}</span>
        <span className="flex flex-col" style={{ marginTop: u(8), padding: `${u(8)} ${u(10)}`, borderRadius: u(10), background: '#F7EFE2' }}>
          <span style={{ fontSize: u(15), color: INK }}>essential <span className="hv-body" style={{ fontSize: u(12.5), color: '#6E5A4E' }}>필수적인</span></span>
          {preview && <span className="hv-body" style={{ marginTop: u(3), fontSize: u(12), color: '#6E5A4E' }}>Water is <b>essential</b> for life.</span>}
        </span>
      </span>
    </Choice>
  )
  return (
    <SheetFrame title="예문 보기" close={close}>
      <div className="flex flex-col" style={{ gap: u(12), paddingTop: u(4) }}>
        {opt(true, '켜짐', '문제와 카드에 예문을 같이 보여 줘요', true)}
        {opt(false, '꺼짐', '단어와 뜻만 간단하게 보여 줘요', false)}
      </div>
    </SheetFrame>
  )
}

function ToggleRow({ title, desc, on, onChange, last }) {
  return (
    <div className="relative flex items-center" style={{ minHeight: u(60), padding: `${u(8)} ${u(4)}`, gap: u(12) }}>
      <span className="flex min-w-0 flex-1 flex-col">
        <span style={{ fontSize: u(16.5), color: INK }}>{title}</span>
        <span className="hv-body" style={{ marginTop: u(2), fontSize: u(12.5), color: SUB }}>{desc}</span>
      </span>
      <Toggle on={on} onChange={onChange} label={title} />
      {!last && <span aria-hidden className="absolute inset-x-0 bottom-0" style={{ height: u(1.2), background: '#EFE5D6' }} />}
    </div>
  )
}

/**
 * 알림 설정 — 예전 기획 그대로 두 가지.
 *   학습 유도 알림(is_message_allowed): 오후 1시 · 저녁 9시에 오늘 남은 학습량
 *   혜택 · 이벤트(is_marketing_allowed)
 * 켤 때만 기기 알림 권한을 확인한다(앱). 거절하면 켜지 않고 휴대폰 설정으로 안내한다.
 */
const NOTIF_MIN_APP = '1.0.3'
const inApp = () => typeof window !== 'undefined' && !!window.ReactNativeWebView
function askPermission() {
  return new Promise((resolve) => {
    if (!inApp() || !isAppVersionAtLeast(NOTIF_MIN_APP)) { resolve({ granted: true, token: null }); return }
    const done = (d) => { postMessageManager.removeListener('notification_permission_result'); resolve({ granted: !!d?.granted, token: d?.token || null }) }
    postMessageManager.addListener('notification_permission_result', done)
    postMessageManager.sendMessageToReactNative('requestNotificationPermission', {})
    setTimeout(() => done({ granted: false, timeout: true }), 20000)
  })
}

export function NotifySheet({ close }) {
  const ov = useOverlay()
  const st = useSettings().data
  const save = useSave()
  const n = st?.notify || { study: true, marketing: false }
  const busy = useRef(false)
  const set = async (key, v) => {
    if (busy.current) return
    if (v) {
      busy.current = true
      const { granted, token } = await askPermission()
      busy.current = false
      if (!granted) {
        ov.toast('알림 권한이 꺼져 있어요. 휴대폰 설정에서 알림을 허용해 주세요.')
        if (inApp()) postMessageManager.sendMessageToReactNative('openAppSettings', {})
        return
      }
      if (token) { try { await registerDeviceToken(token) } catch { /* 저장은 계속 */ } }
    }
    save({ notify: { [key]: v } })
  }
  return (
    <SheetFrame title="알림 설정" close={close}>
      <ToggleRow title="학습 유도 알림" desc="오후 1시와 저녁 9시에 오늘의 남은 학습량을 알려 드려요" on={!!n.study} onChange={(v) => set('study', v)} />
      <ToggleRow title="혜택 · 이벤트" desc="이벤트와 보석 혜택 소식을 알려 드려요" on={!!n.marketing} onChange={(v) => set('marketing', v)} last />
      <Note>{n.has_device === false && !inApp() ? '알림은 헤이보카 앱에서 받을 수 있어요.' : '기기에서 알림을 꺼 두면 여기 설정과 관계없이 오지 않아요.'}</Note>
    </SheetFrame>
  )
}

/** 화면 테마 — 지금은 기본 크림만, 나머지는 곧 */
export function ThemeSheet({ close }) {
  const ov = useOverlay()
  const st = useSettings().data
  const save = useSave()
  const cur = st?.theme || 'cream'
  const themes = [
    { id: 'cream', name: '기본 크림', bg: '#FDF8EF', dot: '#E9DCCB', card: '#FFFBF0', accent: '#FD9F76' },
    { id: 'blossom', name: '봄 벚꽃', bg: '#FDF0F2', dot: '#F4CFD6', card: '#FFF8F9', accent: '#F38BA0', soon: true },
    { id: 'night', name: '밤 농장', bg: '#2F3550', dot: '#454D6E', card: '#3C4363', accent: '#F6C770', soon: true },
  ]
  return (
    <SheetFrame title="화면 테마" close={close}>
      <div className="grid grid-cols-3" style={{ gap: u(10), paddingTop: u(4) }}>
        {themes.map((t) => (
          <Choice key={t.id} selected={cur === t.id} onPress={() => (t.soon ? ov.toast(`${t.name} 테마는 곧 나와요`) : save({ theme: t.id }))} style={{ padding: u(8), flexDirection: 'column', opacity: t.soon ? 0.7 : 1 }}>
            <span className="relative block w-full overflow-hidden" style={{ height: u(92), borderRadius: u(10), background: t.bg }}>
              {[[14, 12], [52, 22], [30, 48], [70, 60], [10, 74]].map(([x, y], i) => (
                <span key={i} aria-hidden className="absolute rounded-full" style={{ left: `${x}%`, top: `${y}%`, width: u(6), height: u(8), background: t.dot }} />
              ))}
              <span aria-hidden className="absolute rounded-[6px]" style={{ left: '12%', right: '12%', top: '30%', height: u(22), background: t.card }} />
              <span aria-hidden className="absolute rounded-[8px]" style={{ left: '18%', right: '18%', bottom: '12%', height: u(16), background: t.accent }} />
            </span>
            <span style={{ marginTop: u(6), fontSize: u(14), color: INK }}>{t.name}</span>
            {t.soon && <span className="hv-body" style={{ fontSize: u(11), color: SUB }}>곧 나와요</span>}
          </Choice>
        ))}
      </div>
    </SheetFrame>
  )
}

const GoogleG = () => (
  <svg viewBox="0 0 48 48" aria-hidden style={{ width: u(22), height: u(22) }}>
    <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z" />
    <path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.7l7.9-6.1z" />
    <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.8-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.4 2.3-6.3 0-11.6-4.1-13.5-9.9l-7.9 6.1C6.6 42.6 14.6 48 24 48z" />
  </svg>
)

const AppleA = () => (
  <svg viewBox="0 0 24 24" aria-hidden style={{ width: u(22), height: u(22) }}>
    <path fill="#1F1F1F" d="M16.4 12.6c0-2.4 2-3.5 2-3.6-1.1-1.6-2.8-1.8-3.4-1.8-1.4-.1-2.8.9-3.5.9-.7 0-1.8-.8-3-.8-1.5 0-3 .9-3.8 2.3-1.6 2.8-.4 7 1.2 9.3.8 1.1 1.7 2.4 2.9 2.3 1.2 0 1.6-.7 3-.7s1.8.7 3 .7c1.3 0 2.1-1.1 2.8-2.3.9-1.3 1.3-2.6 1.3-2.6s-2.5-1-2.5-3.7zM14.1 5.5c.6-.8 1.1-1.9 1-3-1 0-2.1.7-2.8 1.5-.6.7-1.2 1.8-1 2.9 1 .1 2.1-.6 2.8-1.4z" />
  </svg>
)

/** 로그아웃 · 계정 삭제 확인 — 학습 그만하기 시트와 같은 두 버튼 */
function ConfirmAccount({ close, danger }) {
  const ov = useOverlay()
  const busy = useRef(false)
  const run = async () => {
    if (busy.current) return
    busy.current = true
    try { await (danger ? withdraw() : logout()) } catch (e) { busy.current = false; ov.toast(e?.message || '처리하지 못했어요') }
  }
  return (
    <SheetFrame title={danger ? '정말 계정을 삭제할까요?' : '로그아웃할까요?'} close={close}
      footer={(
        <div className="flex justify-center" style={{ gap: u(10) }}>
          <Slab label="취소" face="#FFFDF8" edge="#D6C2A4" base="#E6D5BA" depth={5} radius={16} onPress={close} style={{ width: u(130), height: u(52) }}>
            <span className="flex h-full items-center justify-center" style={{ fontSize: u(18), color: '#7A6253' }}>취소</span>
          </Slab>
          <Slab label={danger ? '삭제하기' : '로그아웃'} face={danger ? '#E8705F' : '#FD9F76'} edge={danger ? '#B9493B' : '#D17552'} base={danger ? '#D25C4C' : '#E98660'} depth={5} radius={16} onPress={run} style={{ width: u(180), height: u(52) }}>
            <span className="flex h-full items-center justify-center" style={{ fontSize: u(19), color: '#fff', textShadow: `0 ${u(1.5)} 0 ${danger ? '#A63E31' : '#C9663F'}` }}>{danger ? '삭제하기' : '로그아웃'}</span>
          </Slab>
        </div>
      )}>
      <p className="hv-body break-keep text-center" style={{ padding: `${u(6)} 0 ${u(8)}`, fontSize: u(14.5), lineHeight: 1.55, color: SUB }}>
        {danger ? <>학습 기록·단어장·보석이 모두 지워지고<br />되돌릴 수 없어요.</> : <>같은 계정으로 다시 로그인하면<br />학습 기록을 그대로 이어 갈 수 있어요.</>}
      </p>
    </SheetFrame>
  )
}

/** 계정 — 연결된 계정 · 로그아웃 · 계정 삭제 */
export function AccountSheet({ close }) {
  const ov = useOverlay()
  const acc = useSettings().data?.account || {}
  const ask = (danger) => ov.openSheet(({ close: c }) => <ConfirmAccount close={c} danger={danger} />, { title: danger ? '계정 삭제' : '로그아웃', bare: true })
  return (
    <SheetFrame title="계정" close={close}
      footer={(
        <div className="flex flex-col items-center">
          <Slab label="로그아웃" face="#FFFDF8" edge="#D6C2A4" base="#E6D5BA" depth={5} radius={16} onPress={() => ask(false)} style={{ width: u(320), height: u(52) }}>
            <span className="flex h-full items-center justify-center" style={{ fontSize: u(18), color: '#7A6253' }}>로그아웃</span>
          </Slab>
          <button type="button" onClick={() => ask(true)} style={{ marginTop: u(14) }}>
            <span className="hv-body" style={{ fontSize: u(13), color: '#C0574A', textDecoration: 'underline', textUnderlineOffset: u(3) }}>계정 삭제</span>
          </button>
        </div>
      )}>
      <div className="flex items-center" style={{ marginTop: u(4), padding: `${u(14)} ${u(14)}`, gap: u(12), borderRadius: u(16), background: '#FFFDF8', border: `${u(1.5)} solid #E6D8C2` }}>
        <span className="flex shrink-0 items-center justify-center rounded-full" style={{ width: u(44), height: u(44), background: '#fff', border: `${u(1.5)} solid #EADFCC` }}>{acc.provider === 'apple' ? <AppleA /> : <GoogleG />}</span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span style={{ fontSize: u(16.5), color: INK }}>{acc.linked ? `${acc.provider === 'apple' ? 'Apple' : 'Google'} 계정으로 저장 중` : '연결된 계정이 없어요'}</span>
          {acc.email && <span className="hv-body" style={{ marginTop: u(2), fontSize: u(13), color: SUB }}>{acc.email}</span>}
        </span>
      </div>
      <Note>학습 기록과 단어장은 이 계정에 자동으로 저장돼요.<br />다른 기기에서도 같은 계정으로 이어서 키울 수 있어요.</Note>
    </SheetFrame>
  )
}

/**
 * 실험실 — 먼저 떠올려 보기 · 다른 언어 학습하기(베타). 예전 /lab/settings 와 같은 두 가지.
 * 다른 언어 학습하기를 끄면 서버가 학습 언어를 영어로 되돌린다.
 */
export function LabSheet({ close }) {
  const st = useSettings().data
  const save = useSave()
  const lab = st?.lab || {}
  const set = async (k, v) => {
    await save({ lab: { [k]: v } })
    if (k === 'multi_lang' && !v) invalidateAll()
  }
  return (
    <SheetFrame title="실험실" close={close}>
      <ToggleRow title="먼저 떠올려 보기" desc="보기를 보기 전에 답을 먼저 떠올려 봐요" on={!!lab.recall_first} onChange={(v) => set('recall_first', v)} />
      <ToggleRow title="다른 언어 학습하기 (베타)" desc="일본어도 공부할 수 있어요" on={!!lab.multi_lang} onChange={(v) => set('multi_lang', v)} last />
      <Note>실험 중인 기능이에요. 언제든 끌 수 있어요.</Note>
    </SheetFrame>
  )
}

export const LANGS = [
  { id: 'en', name: '영어', sub: 'English' },
  { id: 'ja', name: '일본어', sub: '日本語' },
]

/** 국기 — 둥근 모서리 + 갈색 테두리(아이콘들과 같은 선) */
export function Flag({ id, w = 30 }) {
  const h = w * 0.7
  const box = { width: u(w), height: u(h), borderRadius: u(w * 0.16), border: `${u(Math.max(1.4, w * 0.055))} solid #6A4430`, overflow: 'hidden', display: 'inline-block', flexShrink: 0, background: '#fff' }
  if (id === 'ja') {
    return (
      <span aria-label="일본 국기" style={box}>
        <svg viewBox="0 0 30 21" style={{ width: '100%', height: '100%', display: 'block' }}><rect width="30" height="21" fill="#FFFDF8" /><circle cx="15" cy="10.5" r="5.6" fill="#E5484D" /></svg>
      </span>
    )
  }
  return (
    <span aria-label="미국 국기" style={box}>
      <svg viewBox="0 0 30 21" style={{ width: '100%', height: '100%', display: 'block' }}>
        <rect width="30" height="21" fill="#FFFDF8" />
        {[0, 2, 4, 6, 8, 10, 12].map((i) => <rect key={i} y={i * 1.62} width="30" height="1.62" fill="#E5484D" />)}
        <rect width="13" height="11.3" fill="#3F5FA8" />
        {[[2.6, 2.4], [6.5, 2.4], [10.4, 2.4], [4.5, 5.6], [8.5, 5.6], [2.6, 8.8], [6.5, 8.8], [10.4, 8.8]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="0.9" fill="#fff" />)}
      </svg>
    </span>
  )
}

/** 학습 언어 — 바꾸면 단어장·사전·상점·학습이 그 언어로 바뀐다 */
export function LangSheet({ close }) {
  const ov = useOverlay()
  const st = useSettings().data
  const cur = st?.learning_lang || 'en'
  const pick = async (id) => {
    if (id === cur) return
    try {
      await saveSettings({ learning_lang: id })
      invalidateAll()
      ov.toast(`${LANGS.find((l) => l.id === id).name} 학습으로 바꿨어요`)
      close()
    } catch (e) { ov.toast(e?.message || '바꾸지 못했어요') }
  }
  return (
    <SheetFrame title="학습 언어" close={close}>
      <div className="grid grid-cols-2" style={{ gap: u(10), paddingTop: u(4) }}>
        {LANGS.map((l) => (
          <Choice key={l.id} selected={cur === l.id} onPress={() => pick(l.id)} style={{ height: u(124), flexDirection: 'column', justifyContent: 'center' }}>
            <Flag id={l.id} w={46} />
            <span style={{ marginTop: u(8), fontSize: u(18), color: INK }}>{l.name}</span>
            <span className="hv-body" style={{ marginTop: u(1), fontSize: u(12.5), color: SUB }}>{l.sub}</span>
          </Choice>
        ))}
      </div>
      <Note>단어장 · 사전 · 상점 · 학습이 고른 언어로 바뀌어요.<br />언어마다 학습 기록은 따로 쌓여요.</Note>
    </SheetFrame>
  )
}

/** 문항 하나 — 제목 · 설명이 있는 고르는 칸(세로 목록) */
function OptRow({ selected, onPress, title, desc }) {
  return (
    <Choice selected={selected} onPress={onPress} style={{ padding: `${u(11)} ${u(14)}`, alignItems: 'flex-start' }}>
      <span className="flex w-full flex-col">
        <span style={{ fontSize: u(16.5), color: INK }}>{title}</span>
        {desc && <span className="hv-body" style={{ marginTop: u(2), fontSize: u(12.5), lineHeight: 1.45, color: SUB }}>{desc}</span>}
      </span>
    </Choice>
  )
}

export const NEW_ORDERS = [
  { id: 'random', short: '골고루', name: '골고루 섞어서', desc: '담아 둔 단어 중에서 골고루 골라요' },
  { id: 'added', short: '담은 순서', name: '단어장에 담은 순서', desc: '먼저 담은 단어부터 차례대로 배워요' },
  { id: 'level', short: '쉬운 단어부터', name: '쉬운 단어부터', desc: '난이도(영어 CEFR · 일본어 JLPT)가 낮은 단어부터 배워요' },
  { id: 'pick', short: '직접 고르기', name: '매번 직접 고르기', desc: '신규 단어 학습을 시작할 때 배울 단어를 직접 골라요' },
]

/** 새 단어 고르는 순서 */
export function NewOrderSheet({ close }) {
  const st = useSettings().data
  const save = useSave()
  const cur = st?.study?.new_order || 'random'
  return (
    <SheetFrame title="새 단어 고르는 순서" close={close}>
      <div className="flex flex-col" style={{ gap: u(10), paddingTop: u(4) }}>
        {NEW_ORDERS.map((o) => <OptRow key={o.id} selected={cur === o.id} onPress={() => save({ study: { new_order: o.id } })} title={o.name} desc={o.desc} />)}
      </div>
      <Note>신규 단어 학습에 나올 단어를 고르는 기준이에요</Note>
    </SheetFrame>
  )
}

export const QUIZ_DIRS = [
  { id: 'mix', short: '섞어서', name: '섞어서', desc: '단어 → 뜻, 뜻 → 단어를 번갈아 풀어요' },
  { id: 'w2m', short: '단어 → 뜻', name: '단어 보고 뜻 맞히기', desc: '영어 단어 · 문장을 보고 뜻을 골라요' },
  { id: 'm2w', short: '뜻 → 단어', name: '뜻 보고 단어 맞히기', desc: '뜻 · 한글 문장을 보고 영어를 골라요' },
]

/** 문제 유형 — 방향 · 듣기 문제 · 문제 자동 읽기 */
export function QuizSheet({ close, onChange }) {
  const st = useSettings().data
  const save0 = useSave()
  // 학습 화면에서 열면 onChange 로 지금 슬라이드부터 바로 적용한다
  const save = (patch) => { onChange?.(patch.study); return save0(patch) }
  const q = st?.study || {}
  const cur = q.quiz_dir || 'mix'
  return (
    <SheetFrame title="문제 유형" close={close}>
      <p className="hv-body" style={{ fontSize: u(13), color: SUB, margin: `${u(2)} 0 ${u(8)}` }}>문제 방향 · 사지선다 · 카드 맞추기 · 실전 예문에 적용돼요</p>
      <div className="flex flex-col" style={{ gap: u(10) }}>
        {QUIZ_DIRS.map((o) => <OptRow key={o.id} selected={cur === o.id} onPress={() => save({ study: { quiz_dir: o.id } })} title={o.name} desc={o.desc} />)}
      </div>
      <div style={{ marginTop: u(12) }}>
        <ToggleRow title="듣기 문제" desc="소리만 듣고 뜻을 고르는 문제도 섞어 나와요" on={q.quiz_listen !== false} onChange={(v) => save({ study: { quiz_listen: v } })} />
        <ToggleRow title="문제 자동 읽기" desc="문제가 나오면 단어 · 뜻 · 문장을 바로 읽어 줘요" on={q.auto_speak !== false} onChange={(v) => save({ study: { auto_speak: v } })} last />
      </div>
    </SheetFrame>
  )
}
