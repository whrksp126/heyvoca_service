// 화면 단위(--u)가 쓰는 높이를 고정한다 — 휴대폰 키보드가 올라와 화면 높이가 줄어도
// 글자·카드 크기가 같이 줄지 않게. 키보드 때문이 아닌 변화(회전·창 크기)에만 다시 잰다.
let installed = false
export function installStableViewport() {
  if (installed || typeof window === 'undefined') return
  installed = true
  const root = document.documentElement
  let w = window.innerWidth
  let h = window.innerHeight
  const typing = () => {
    const a = document.activeElement
    return !!a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable)
  }
  const set = () => root.style.setProperty('--hv-vh', `${h}px`)
  set()
  window.addEventListener('resize', () => {
    const nw = window.innerWidth, nh = window.innerHeight
    if (nw !== w) { w = nw; h = nh; set(); return } // 회전·창 크기
    if (nh > h || !typing()) { h = nh; set() } // 키보드가 내려갔거나, 입력 중이 아닐 때만
  })
}
