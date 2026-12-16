// /v2/home 을 받기 전(불러오는 중) 쓰는 빈 값 — 가짜 숫자가 잠깐 보이지 않게 0 으로 둔다.
export const MOCK_HOME = {
  today: { review_due: 0, review_done: 0, new_target: 0, new_done: 0, cleared: false },
  streak: { days: 0, best: 0, studied_today: false, week: [0, 0, 0, 0, 0, 0, 0], shields: 0 },
  level: { lv: 1, name: '', score: 0, next_threshold: 30, progress: 0 },
  daily: { done: 0, target: 10 },
  stats: { weak_count: 0 },
  gift: null,
  last_session: null,
  cheer: 'default',
  cheer_params: {},
}
