import { v1Get, v2Fetch } from './client'
import { useQuery } from './query'

/**
 * GET /v2/home → { today{review_due,review_done,new_target,new_done,cleared},
 *   streak{days,best,studied_today,week[7]}, level{lv,name,score,next_threshold,progress},
 *   last_session, cheer, cheer_params }
 */
export const getHome = () => v2Fetch('/home')

export const useHome = () => useQuery(['v2', 'home'], getHome, { staleTime: 15000 })

/** 아직 안 심은 단어 수(seeds_left) — /v2/home 에는 없어 기존 /farm/today-tasks 에서 읽는다. */
export const useSeedsLeft = (enabled) => useQuery(['v2', 'seeds-left'], () => v1Get('/farm/today-tasks'), { staleTime: 15000, enabled })

/** 이번 주 선물 열기 — day: 월=0 기준 2(수)·4(금)·6(일) → { reward{kind:'gem'|'shield', amount}, gems?, shields } */
export const openWeekGift = (day) => v2Fetch('/streak/gift', 'POST', { day })
