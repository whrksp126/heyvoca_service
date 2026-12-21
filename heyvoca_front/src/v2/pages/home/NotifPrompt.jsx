import { useEffect } from 'react'
import { useOverlay } from '../../overlay'
import { saveSettings } from '../../api'
import { registerDeviceToken } from '../../api/settings'
import { checkNotificationPermissionGranted } from '../../../utils/osFunction'
import { askPermission } from '../settings/SettingSheets'
import { SheetFrame } from '../common/Sheet'
import heyHello from '../../assets/hv/dict/hey_hello@2x.webp'
import { Slab, outlined, INK } from './HomeParts'
import { u } from './scale'

const KEY = 'hv2_notif_prompted'
const SUB = 'var(--c-8C7466,#8C7466)'

/** 알림 권장 시트 — 앱을 처음 쓸 때 한 번. '알림 받기' → 기기 알림 권한 요청 → 학습 유도 알림 켜기 */
function NotifPromptSheet({ close }) {
  const ov = useOverlay()
  const allow = async () => {
    close()
    const { granted, token } = await askPermission()
    if (!granted) { ov.toast('휴대폰 설정에서 언제든 알림을 켤 수 있어요'); return }
    if (token) { try { await registerDeviceToken(token) } catch { /* 저장은 계속 */ } }
    try { await saveSettings({ notify: { study: true } }) } catch { /* noop */ }
    ov.toast('복습 시간에 알려 드릴게요!')
  }
  return (
    <SheetFrame
      footer={(
        <div className="flex flex-col items-center" style={{ gap: u(6) }}>
          <Slab label="알림 받기" face="var(--c-FD9F76,#FD9F76)" edge="var(--c-D17552,#D17552)" base="var(--c-E98660,#E98660)" depth={5} radius={18} onPress={allow} style={{ width: '100%', height: u(56) }}>
            <span className="flex h-full items-center justify-center" style={{ fontSize: u(21), ...outlined('var(--c-C9663F,#C9663F)', 4) }}>알림 받기</span>
          </Slab>
          <button type="button" onClick={close} className="hv-body" style={{ padding: `${u(8)} ${u(16)}`, fontSize: u(14), color: SUB, fontWeight: 600 }}>나중에 할게요</button>
        </div>
      )}>
      <div className="flex flex-col items-center text-center" style={{ paddingTop: u(14) }}>
        <img src={heyHello} alt="" draggable={false} className="pointer-events-none select-none object-contain" style={{ height: u(146), width: 'auto' }} />
        <h2 style={{ marginTop: u(12), fontSize: u(23), lineHeight: 1.3, color: INK }}>복습 시간을<br />알려 드릴까요?</h2>
        <p className="hv-body break-keep" style={{ marginTop: u(8), fontSize: u(14.5), lineHeight: 1.55, color: SUB }}>
          오후 1시와 저녁 9시에 오늘 남은 학습량을<br />살짝 알려 드려요. 잊기 전에 다시 보면 오래 기억나요!
        </p>
      </div>
    </SheetFrame>
  )
}

/**
 * 홈 첫 진입 — 아직 알림을 허용하지 않은 앱 사용자에게 한 번만 권한다(기기마다 한 번).
 * 이미 허용했으면 띄우지 않고 표시만 남긴다. 다른 화면을 열고 들어온 경우(?open=)는 다음 기회로.
 */
export function useNotifPrompt(skip) {
  const ov = useOverlay()
  useEffect(() => {
    const dev = import.meta.env.DEV && new URLSearchParams(window.location.search).get('notif') === '1'
    if (skip && !dev) return
    if (!dev) {
      if (!window.ReactNativeWebView) return
      try { if (localStorage.getItem(KEY)) return } catch { return }
    }
    let alive = true; let t = null
    checkNotificationPermissionGranted().then((granted) => {
      if (!alive) return
      try { localStorage.setItem(KEY, '1') } catch { /* noop */ }
      if (granted === true && !dev) return
      t = setTimeout(() => { if (alive) ov.openSheet(({ close }) => <NotifPromptSheet close={close} />, { title: '알림', bare: true }) }, 1100)
    })
    return () => { alive = false; if (t) clearTimeout(t) }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
}
