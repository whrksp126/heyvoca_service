// 앱 열(column) 기하 — 폴더블 펼침 화면처럼 넓은 화면에서는 앱 전체가 가운데 최대
// APP_MAX_W 폭의 열 안에 그려진다(index.css 의 --app-max-w 와 같은 값, #root 가 이 폭으로 고정).
// position:fixed + 뷰포트 좌표로 직접 배치하는 요소(말풍선·날아가는 보석 등)는 화면 전체가
// 아니라 이 열을 기준으로 clamp/배치해야 열 바깥 여백으로 삐져나가지 않는다.

export const APP_MAX_W = 600;

// 현재 앱 열의 폭(px). 좁은 화면에서는 창 폭 그대로.
export const getAppWidth = () => {
  if (typeof window === 'undefined') return APP_MAX_W;
  return Math.min(window.innerWidth, APP_MAX_W);
};

// 앱 열의 뷰포트 기준 사각형. 열은 가로 가운데 정렬이고 세로는 화면 전체다.
export const getAppColumnRect = () => {
  if (typeof window === 'undefined') {
    return { left: 0, right: APP_MAX_W, width: APP_MAX_W, top: 0, bottom: 0, height: 0 };
  }
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = Math.min(vw, APP_MAX_W);
  const left = Math.max(0, (vw - width) / 2);
  return { left, right: left + width, width, top: 0, bottom: vh, height: vh };
};
