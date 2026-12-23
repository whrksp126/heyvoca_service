// src/App.jsx

import React, { useContext, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import Index from './pages/Index';
import Login from './pages/Login';
import Class from './pages/Class';
import TakeTest from './pages/TakeTest';
import StudyResult from './components/takeTest/StudyResult';
import Study from './pages/Study';
import TabShell from './components/TabShell';

// import { BottomSheetProvider } from './context/BottomSheetContext';
// import { FullSheetProvider } from './context/FullSheetContext';
import { NewFullSheetProvider as NewFullSheetContextProvider, NewFullSheetContext, NewFullSheetActionsContext } from './context/NewFullSheetContext';
import { NewFullSheetProvider } from './components/newfullsheet/NewFullSheetProvider';

import { NewBottomSheetProvider as NewBottomSheetContextProvider, NewBottomSheetContext, NewBottomSheetActionsContext } from './context/NewBottomSheetContext';
import { NewBottomSheetProvider } from './components/newBottomSheet/NewBottomSheetProvider';
import Layout from './components/Layout';
import { VocabularyProvider } from './context/VocabularyContext';
import { UserProvider } from './context/UserContext';
import { OverlayContextProvider, OverlayStateContext, OverlayActionsContext } from './context/OverlayContext';
import { OverlayProvider } from './components/overlay/OverlayProvider';
import { GemAnimationProvider } from './context/GemAnimationContext';
import { ThemeProvider } from './context/ThemeContext';
import { ExampleSettingsProvider } from './context/ExampleSettingsContext';
import { KeyboardProvider } from './context/KeyboardContext';
import { AttendanceCalendarProvider } from './context/AttendanceCalendarContext';
import { StatsProvider } from './context/StatsContext';
import WebStorageMigration from './context/WebStorageMigration';
import AnalyticsTracker from './components/AnalyticsTracker';
import WebGate from './components/WebGate';

const AppLayout = () => {
  return (
    <>
      {/*
        탭 셸(components/TabShell.jsx) — 바텀 네비 5탭(농장·단어장·찾기·상점·마이)을
        모두 마운트해 두고 탭 이동은 "보이는 것만 바꾸는" 방식으로 처리한다(탭을 오갈 때마다
        API 재호출·등장 애니메이션 재생·스크롤 초기화가 일어나던 문제를 잡기 위함).
        <Routes>와 형제로 항상 마운트해 둔다 — 학습 화면 등 탭이 아닌 라우트에 있는 동안에도
        마운트는 유지한 채 전부 숨겨서, 학습을 마치고 탭으로 돌아올 때도 즉시 뜨게 한다.
        아래 <Routes>의 탭 경로들은 라우트 매칭·리다이렉트 목적만 남기고 실제 화면은
        비워둔다(element={null}) — TabShell이 그린다.
      */}
      <TabShell />
      <Routes>
        <Route path="/" element={<Index />} />
        <Route path="/login" element={<Login />} />

        <Route path="/home" element={null} />
        {/* /farm(농장 상세 · 단계별 작물 목록)은 시안에 없는 화면이라 제거했다.
            홈 시안 §10 화면 구조는 히어로·보석 칩·주 CTA·연속 학습·성과 카드·바텀 네비뿐이고,
            §11 의 첫 탭 "농장"은 홈 그 자체다. 단계별 목록은 단어장 시안 4절(단어장 안)이,
            황금 당근은 마이페이지 시안 4절(창고 · 황금 온실)이 이미 맡고 있다.
            다만 이 앱에는 catch-all 라우트가 없어서 지우기만 하면 /farm 이 빈 화면이 된다
            (앱 WebView 히스토리·북마크에 남아 있을 수 있다) → 홈으로 넘긴다. */}
        <Route path="/farm" element={<Navigate to="/home" replace />} />
        <Route path="/vocabulary-sheets" element={null} />
        <Route path="/vocabulary-sheets/:id" element={null} />
        <Route path="/dictionary" element={null} />
        <Route path="/book-store" element={null} />
        <Route path="/class" element={<Class />} />
        <Route path="/take-test" element={<TakeTest />} />
        <Route path="/take-test/result" element={<StudyResult />} />
        <Route path="/study" element={<Study />} />
        {/* 글자(문자 학습)는 페이지 라우트가 아니라 학습장(/vocabulary-sheets)의 "글자" 탭으로
            연다(2026-09-29) — 페이지 라우트였을 때는 안드로이드 하드웨어 뒤로가기가
            히스토리 없이 그대로 앱을 종료시켰다. 옛 딥링크(/script)가 남아 있을 수 있어
            학습장으로 넘긴다(탭은 기본값 "단어장"으로 열린다 — 딥링크만으로 "글자" 탭을
            지정할 근거가 없어 무리하지 않는다). */}
        <Route path="/script" element={<Navigate to="/vocabulary-sheets" replace />} />
        <Route path="/script/session" element={<Navigate to="/vocabulary-sheets" replace />} />

        <Route path="/mypage" element={null} />

        {/* 제거한 화면의 옛 경로(앱 WebView 히스토리·북마크) — 스플래시에서 로그인 여부로 갈라 보낸다 */}
        <Route path="/onboarding" element={<Navigate to="/" replace />} />
        <Route path="/initial-profile" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
};

// NewFullSheetContext를 전역에 등록하기 위한 컴포넌트
function AppWithContexts() {
  const newFullSheetContext = useContext(NewFullSheetContext);
  const newFullSheetActions = useContext(NewFullSheetActionsContext);
  const newBottomSheetContext = useContext(NewBottomSheetContext);
  const newBottomSheetActions = useContext(NewBottomSheetActionsContext);
  const overlayContext = useContext(OverlayStateContext);
  const overlayActions = useContext(OverlayActionsContext);

  // NewFullSheetContext를 전역에 등록 (state와 actions를 합쳐서)
  window.newFullSheetContext = {
    ...newFullSheetContext,
    ...newFullSheetActions
  };
  window.newBottomSheetContext = {
    ...newBottomSheetContext,
    ...newBottomSheetActions
  };
  window.overlayContext = {
    ...overlayContext,
    ...overlayActions
  };

  return (
    <Layout>
      {/* <BottomSheetProvider> */}
      {/* <FullSheetProvider> */}
      <WebStorageMigration />
      <AnalyticsTracker />
      <AppLayout />
      <NewFullSheetProvider />
      <NewBottomSheetProvider />
      <OverlayProvider />
      {/* </FullSheetProvider> */}
      {/* </BottomSheetProvider> */}
    </Layout>
  );
}

/**
 * 일반 사용자 라우트. (어드민은 별도 heyvoca_admin 서비스로 분리됨)
 */
function AppRouter() {
  return (
    <UserProvider>
      <AttendanceCalendarProvider>
        <VocabularyProvider>
          <NewFullSheetContextProvider>
            <NewBottomSheetContextProvider>
              <OverlayContextProvider>
                <GemAnimationProvider>
                  <ThemeProvider>
                    <ExampleSettingsProvider>
                      <KeyboardProvider>
                        <StatsProvider>
                          <AppWithContexts />
                        </StatsProvider>
                      </KeyboardProvider>
                    </ExampleSettingsProvider>
                  </ThemeProvider>
                </GemAnimationProvider>
              </OverlayContextProvider>
            </NewBottomSheetContextProvider>
          </NewFullSheetContextProvider>
        </VocabularyProvider>
      </AttendanceCalendarProvider>
    </UserProvider>
  );
}

// v2(햄도쿠 스타일 새 앱) — /v2/* 는 기존 Provider 트리를 거치지 않고 별도 트리로 렌더한다.
const V2App = React.lazy(() => import('./v2/V2App'));

// 새 앱(v2)이 기본 — 새로 설치한 기기도 옛 홈이 아니라 /v2 로 가도록 플래그를 항상 켠다
try { localStorage.setItem('hv2', '1'); } catch { /* noop */ }
// 화면 테마는 웹 로딩·로그인 화면부터 적용 — 설정을 받기 전이라 지난번 고른 값을 쓴다
try { const t = localStorage.getItem('hv2_theme'); if (['blossom', 'mint', 'sky', 'night'].includes(t)) document.documentElement.dataset.hvTheme = t; } catch { /* noop */ }
// 옛 화면 경로(알림·딥링크·옛 북마크 등)로 들어와도 새 홈으로 보낸다
const OLD_APP_PATHS = /^\/(home|farm|mypage|dictionary|book-store|vocabulary-sheets|class|study|take-test|script|onboarding|initial-profile)(\/|$)/;

function AppRoot() {
  const { pathname, search } = useLocation();
  if (OLD_APP_PATHS.test(pathname)) return <Navigate to={'/v2' + search} replace />;
  if (pathname === '/v2' || pathname.startsWith('/v2/')) {
    return (
      // 새 화면 코드를 받는 동안에도 웹 로딩 스플래시와 같은 크림색 — 검은/흰 화면이 끼지 않게
      <Suspense fallback={<div style={{ position: 'fixed', inset: 0, background: '#FDF8EF' }} />}>
        <V2App />
      </Suspense>
    );
  }
  return <AppRouter />;
}

function App() {
  // 출시 뒤 웹은 앱 설치·업데이트 안내만 — 서버의 web_gate 가 켜지면 화면 전체를 바꾼다
  return (
    <WebGate>
      <BrowserRouter>
        <AppRoot />
      </BrowserRouter>
    </WebGate>
  );
}

export default App;
