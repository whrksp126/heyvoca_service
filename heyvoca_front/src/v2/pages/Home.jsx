import { useEffect } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import HomeScreen from './home/HomeScreen'
import { useHome, useMe } from '../api'

/** /v2 — 홈. /v2/home·/v2/me 를 받아 HomeScreen 에 넘긴다(실패하면 목업값). */
export default function Home() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const { data: home, error: homeError } = useHome()
  const { data: me, error: meError } = useMe()

  // 로그인 안 됨 → 기존 로그인으로
  useEffect(() => {
    if (homeError?.status === 401 || meError?.status === 401) navigate('/login', { replace: true })
  }, [homeError, meError, navigate])

  return <HomeScreen home={home} me={me} openSettingsOnMount={params.get('open') === 'settings'} openOnMount={params.get('open')} />
}
