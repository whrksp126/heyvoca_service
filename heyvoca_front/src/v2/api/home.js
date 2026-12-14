import { v2Fetch } from './client'
import { useQuery } from './query'

/**
 * GET /v2/home → { today{review_due,review_done,new_target,new_done,cleared},
 *   streak{days,best,studied_today,week[7]}, level{lv,name,score,next_threshold,progress},
 *   last_session, cheer, cheer_params }
 */
export const getHome = () => v2Fetch('/home')

export const useHome = () => useQuery(['v2', 'home'], getHome, { staleTime: 15000 })
