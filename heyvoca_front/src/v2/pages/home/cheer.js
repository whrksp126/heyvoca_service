// 응원 한 줄 — 헤이 말투, 짧게. 서버가 키(cleared|great|streak|welcome_back|default)와 params 를 준다.
const LINES = {
  cleared: ['오늘 할 일 끝! 푹 쉬어도 돼요', '다 해냈어요! 내일 또 만나요', '와, 오늘도 클리어!'],
  great: ['방금 아주 잘했어요!', '기억이 쑥쑥 자라고 있어요', '이대로만 가요!'],
  streak: ['{streak_days}일째 이어 가고 있어요!', '벌써 {streak_days}일 연속이에요', '{streak_days}일, 멋져요!'],
  welcome_back: ['어서 와요! 보고 싶었어요', '다시 만나서 반가워요', '천천히 다시 시작해요'],
  default: ['오늘도 한 걸음만 가요', '새싹에게 물 줄 시간이에요', '안녕! 같이 해 봐요'],
}

/** 키·params 로 문구 하나를 고른다(같은 날은 같은 문구). 채울 값이 없으면 default 로 돌린다. */
export function pickCheer(key = 'default', params = {}) {
  const pool = LINES[key] || LINES.default
  const day = new Date().getDate()
  let line = pool[day % pool.length]
  if ((line.match(/\{(\w+)\}/g) || []).some((t) => params?.[t.slice(1, -1)] == null)) line = LINES.default[day % LINES.default.length]
  return line.replace(/\{(\w+)\}/g, (_, k) => params?.[k] ?? '')
}
