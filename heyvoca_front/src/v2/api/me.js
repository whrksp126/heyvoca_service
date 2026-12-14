import { v2Fetch } from './client'
import { useQuery } from './query'

/** GET /v2/me → { user{id,nickname,profile_image}, gem_cnt, level{lv,name,score,next_threshold,progress} } */
export const getMe = () => v2Fetch('/me')

export const useMe = () => useQuery(['v2', 'me'], getMe, { staleTime: 30000 })
