// src/components/home/homeCelebrationGate.js
//
// 홈 달성 연출의 "언제 시작해도 되나" 판정 — 이슈 #25 13차. '오늘 할 일' 카드가 쓴다.
//
//   반응형 조건   홈 탭이 보이고 · 바텀시트/풀시트/오버레이가 없을 때(useHomeScreenClear)
//   즉시 조건     보석 비행 · 막 열리려는 시트·오버레이 · 백그라운드(isHomeScreenBusy — 재시도 때 직접 다시 본다)
import { useLocation } from 'react-router-dom';
import { useNewBottomSheetContext } from '../../context/NewBottomSheetContext';
import { useNewFullSheetContext } from '../../context/NewFullSheetContext';
import { useOverlayState } from '../../context/OverlayContext';
import { isGemRewardPlaying } from '../../context/GemAnimationContext';

/** 조건이 갖춰진 뒤 잠깐 기다렸다 시작(시트 닫힘 애니메이션 · 뒤이어 열리는 시트가 자리 잡을 시간) */
export const START_SETTLE_MS = 500;
export const START_RETRY_MS = 300;

/** 홈만 보이는 상태인가(반응형) */
export const useHomeScreenClear = () => {
  const location = useLocation();
  const { stack: bottomStack } = useNewBottomSheetContext();
  const { stack: fullStack } = useNewFullSheetContext();
  const { current: overlayCurrent } = useOverlayState();
  const isHomeTab = location.pathname === '/home';
  return isHomeTab && bottomStack.length === 0
    && fullStack.length === 0 && !overlayCurrent;
};

/** 반응형이 아닌 '지금 바쁨' 신호 — 보석 비행, 막 열리려는 시트·오버레이, 백그라운드 */
export const isHomeScreenBusy = () => isGemRewardPlaying()
  || (window.newBottomSheetContext?.stack?.length || 0) > 0
  || !!window.overlayContext?.current
  || (typeof document !== 'undefined' && document.visibilityState === 'hidden');
