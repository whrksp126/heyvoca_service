// /v2/home 을 못 받았을 때 쓰는 목업값
export const MOCK_HOME = {
  today: { review_due: 6, review_done: 0, new_target: 5, new_done: 0, cleared: false },
  streak: { days: 5, best: 12, studied_today: true, week: [1, 1, 1, 1, 1, 0, 0] },
  level: { lv: 2, name: '첫 새싹', score: 0, next_threshold: 100, progress: 0.3 },
  last_session: null,
  cheer: 'default',
  cheer_params: {},
}
