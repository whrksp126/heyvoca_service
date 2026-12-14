import { useEffect } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import HomeMock from './HomeMock'
import SettingsSheet from './SettingsSheet'
import { useMe } from '../api'
import { useOverlay } from '../overlay'

/** /v2 — 홈. P2 단계에서는 HomeMock 을 실제 레이아웃에 얹고 헤더 프로필·레벨만 /v2/me 로 채운다. */
export default function Home() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const ov = useOverlay()
  const { data: me, error } = useMe()

  // 로그인 안 됨 → 기존 로그인으로
  useEffect(() => {
    if (error?.status === 401) navigate('/login', { replace: true })
  }, [error, navigate])

  const openSettings = () => ov.openSheet(<SettingsSheet />, { title: '설정' })

  // 개발용: /v2?open=settings 로 들어오면 설정 시트를 바로 연다(캡처·확인용)
  useEffect(() => {
    if (params.get('open') === 'settings') openSettings()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <HomeMock
      frame={false}
      me={me || undefined}
      onProfile={() => ov.toast('프로필은 곧 열려요')}
      onShop={() => ov.toast('상점은 곧 열려요')}
      onDict={() => ov.toast('사전은 곧 열려요')}
      onSettings={openSettings}
    />
  )
}
