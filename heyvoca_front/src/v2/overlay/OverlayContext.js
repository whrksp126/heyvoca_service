import { createContext, useContext } from 'react'

export const OverlayContext = createContext(null)

/**
 * 오버레이 훅 — 모달·바텀시트·풀시트·토스트를 하나의 스택으로 연다.
 *
 *  const ov = useOverlay()
 *  ov.openModal(<p>내용</p>, { title: '제목' })
 *  ov.openSheet(({ close }) => <Body onDone={close} />, { title: '설정' })
 *  ov.openFullSheet(<Page />, { title: '리포트', from: 'right' | 'bottom' })
 *  ov.toast('저장했어요')
 *  ov.close(id) / ov.closeTop() / ov.closeAll()
 *
 * content 는 노드이거나 ({ close }) => 노드 함수. 열린 항목은 뒤로가기(history)로 닫힌다.
 */
export function useOverlay() {
  const ctx = useContext(OverlayContext)
  if (!ctx) throw new Error('useOverlay 는 OverlayProvider 안에서만 쓸 수 있어요')
  return ctx
}
