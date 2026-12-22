import { useEffect, useRef } from 'react';
import postMessageManager from '../utils/postMessageManager';
import { showNotice } from '../v2/pages/common/notice';

export const OAUTH_ERROR_TITLE = {
  cancelled: '로그인을 취소했어요',
  failed: '로그인하지 못했어요. 다시 시도해 주세요.',
};

/**
 * 앱 OAuth 취소·실패(앱 → 웹 'oauthError') 를 헤이보카 바텀시트로 알린다(이슈 #25 7차).
 * onError 는 시트를 띄우기 전에 불린다 — 화면이 로그인 처리 중 스플래시·로딩을 풀 자리.
 * 반환하는 showOAuthError(code) 는 웹 쪽 로그인 처리 실패에도 같은 시트를 쓰려고 내보낸다.
 */
export const useAppOAuthError = (onError) => {
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const showOAuthError = (code) => {
    // 로그인 화면은 새 디자인(v2) — 알림도 새 스타일 시트로
    showNotice(code === 'cancelled'
      ? { title: OAUTH_ERROR_TITLE.cancelled, body: '언제든 다시 로그인할 수 있어요.' }
      : { title: '로그인하지 못했어요', body: '잠시 뒤 다시 시도해 주세요.' });
  };
  const showRef = useRef(showOAuthError);
  showRef.current = showOAuthError;

  useEffect(() => {
    postMessageManager.setupAppOAuthError(({ code }) => {
      window.__hvOAuthErrAt = Date.now(); // 로그인 창을 닫은 뒤로가기가 로그인 화면까지 넘기지 않게(osFunction onBackPressed)
      try { onErrorRef.current?.(code); } catch (e) { /* 화면 상태 해제 실패는 무시 */ }
      showRef.current(code);
    });
    return () => postMessageManager.removeAppOAuthError();
  }, []);

  return showOAuthError;
};
