// src/pages/Index.jsx
// 앱 초기 진입 스플래시 — 전체 초기 데이터 로딩 완료 후 홈으로 진입
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useUser } from '../context/UserContext';
import { useVocabulary } from '../context/VocabularyContext';
import Splash from '../v2/pages/Splash';
import postMessageManager from '../utils/postMessageManager';
import { loadStatus, prefetchV2, prefetchV2Assets } from '../v2/api/prefetch';
import { nativeAudioOn } from '../v2/lib/feel/nativeAudio';
import { preloadFeelNative } from '../v2/lib/feel/nativePreload';
import '../index.css';

const GRACE_DELAY = 420; // 바가 100% 찬 뒤 네비게이트 전 대기(ms)
const BROKEN_SESSION_DELAY = 1500; // 깨진 세션 감지 후 로그인 강제 이동(ms)
const MIN_SPLASH_DURATION = 800; // 로그인 사용자 최소 스플래시 노출시간(ms)

const Index = () => {
  "use memo"; // React Compiler가 이 컴포넌트를 자동으로 최적화

  const navigate = useNavigate();

  const {
    isLogin,
    isLoginChecked,
    userProfile,
    isUserProfileLoading,
    isAchievementCriteriaLoading,
    performLogout,
  } = useUser();

  const {
    isVocaBooksLoading,
    isUserDictionaryLoading,
    isRecentStudyLoading,
    isBookStoreLoading,
  } = useVocabulary();

  // 바가 100% 차 보이고 나서 실제 네비게이트
  const [graceDone, setGraceDone] = useState(false);
  // 깨진 세션 타이머 발동 여부
  const [brokenSessionTriggered, setBrokenSessionTriggered] = useState(false);
  // 최소 스플래시 노출시간 경과 여부 (로그인 사용자 전용)
  const [minTimeElapsed, setMinTimeElapsed] = useState(false);
  // --- 마운트 시 네이티브로 "웹 준비됨" 신호 전송 (1회, double rAF) ---
  // double rAF: 핑크 스플래시가 실제로 브라우저에 페인트된 뒤 신호를 보내
  // 네이티브 부트스플래시 해제 타이밍의 흰 화면 깜빡임을 방지한다.
  useEffect(() => {
    let raf1, raf2;
    raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        if (postMessageManager && typeof postMessageManager.sendMessageToReactNative === 'function') {
          postMessageManager.sendMessageToReactNative('webSplashReady', {});
        }
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, []);

  // --- 최소 스플래시 노출시간 타이머 (로그인 사용자 네비게이트 게이트용) ---
  useEffect(() => {
    const timer = setTimeout(() => setMinTimeElapsed(true), MIN_SPLASH_DURATION);
    return () => clearTimeout(timer);
  }, []);



  // --- 새 화면(v2) 데이터·화면 코드 미리 받기 — 홈에서 상점·통계 등을 눌러도 바로 보이게 ---
  const isV2 = typeof localStorage !== 'undefined' && localStorage.getItem('hv2') === '1';
  const [v2Ready, setV2Ready] = useState(!isV2);
  useEffect(() => {
    if (!isV2 || !isLoginChecked || !isLogin) return;
    let alive = true;
    const plat = /iPhone|iPad|iPod/i.test(navigator.userAgent) ? 'ios' : 'android';
    prefetchV2(plat).finally(() => { if (alive) setV2Ready(true); });
    return () => { alive = false; };
  }, [isV2, isLoginChecked, isLogin]);

  // 효과음·배경음을 앱(네이티브)에 넘겨 받아 두게 한다 — 홈에 들어가자마자 터치 없이 소리가 나게.
  // 예전 앱·브라우저는 바로 통과. 앱이 늦어도 6초 뒤엔 넘어간다(그때는 웹 재생).
  const [soundReady, setSoundReady] = useState(() => !(isV2 && nativeAudioOn()));
  useEffect(() => {
    if (soundReady) return undefined;
    const t = setTimeout(() => setSoundReady(true), 6000);
    preloadFeelNative().finally(() => setSoundReady(true));
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // 화면 코드·그림·글꼴은 로그인 확인과 동시에 받기 시작한다(데이터만 로그인 뒤에)
  useEffect(() => { if (isV2) prefetchV2Assets(); }, [isV2]);

  // 진행 상태 다시 읽기 — 0.25초마다(문구는 꾸미지 않고 지금 실제로 하는 일을 그대로 보여 준다)
  const [, setTick] = useState(0);
  useEffect(() => {
    try { clearInterval(window.__hvBootMsg); window.__hvBootObs?.disconnect(); } catch { /* noop */ }
    const id = setInterval(() => setTick((t) => t + 1), 250);
    return () => clearInterval(id);
  }, []);

  // 실제로 받은 파일 — 브라우저가 기록하는 내려받기 목록(PerformanceObserver)에서 마지막 파일 이름과 개수
  const [res, setRes] = useState({ n: 0, last: '' });
  useEffect(() => {
    if (typeof PerformanceObserver === 'undefined') return undefined;
    let n = 0;
    const name = (u) => { try { return decodeURIComponent(new URL(u).pathname.split('/').pop() || '').replace(/\?.*$/, ''); } catch { return ''; } };
    const obs = new PerformanceObserver((list) => {
      const es = list.getEntries();
      n += es.length;
      const last = name(es[es.length - 1]?.name || '');
      setRes({ n, last });
    });
    try { obs.observe({ type: 'resource', buffered: true }); } catch { return undefined; }
    return () => obs.disconnect();
  }, []);

  // --- 로딩 단계 — 실제로 기다리는 데이터 이름 ---
  const steps = [
    { done: !isUserProfileLoading && !!userProfile && !!userProfile.id, msg: '내 정보 받는 중' },
    { done: !isVocaBooksLoading, msg: '단어장 목록 받는 중' },
    { done: !isUserDictionaryLoading, msg: '내 단어 기록 받는 중' },
    { done: !isRecentStudyLoading, msg: '최근 학습 기록 받는 중' },
    { done: !isBookStoreLoading, msg: '서점 단어장 목록 받는 중' },
    { done: !isAchievementCriteriaLoading, msg: '업적 기준 받는 중' },
    { done: soundReady, msg: '소리 준비 중' },
    { done: v2Ready, msg: '' },
  ];

  const doneCount = steps.filter(s => s.done).length;
  const totalSteps = steps.length;

  // 비로그인이면 로그인 화면으로
  useEffect(() => {
    if (isLoginChecked && !isLogin) {
      navigate('/login', { replace: true });
    }
  }, [isLoginChecked, isLogin, navigate]);

  // 데이터 전체 완료 여부
  const dataReady = isLogin && isLoginChecked && doneCount === totalSteps;

  // 데이터 준비 완료 → grace 타이머 시작
  useEffect(() => {
    if (!dataReady) return;
    const timer = setTimeout(() => setGraceDone(true), GRACE_DELAY);
    return () => clearTimeout(timer);
  }, [dataReady]);

  // graceDone + 최소 노출시간 경과 후 실제 네비게이트
  // minTimeElapsed: 로그인 사용자의 스플래시가 최소 800ms는 보이도록 보장
  useEffect(() => {
    if (!dataReady || !graceDone || !minTimeElapsed) return;
    if (userProfile && userProfile.id) {
      // 개발 플래그 localStorage.hv2==='1' 이면 새 앱 v2 로 — 플래그가 없으면 기존 홈
      navigate(localStorage.getItem('hv2') === '1' ? '/v2' : '/home');
    } else {
      navigate('/login');
    }
  }, [dataReady, graceDone, minTimeElapsed, userProfile, navigate]);

  // 깨진 세션 가드: 로그인으로 표시됐으나 프로필 로드 완료 후 userProfile이 없는 경우
  useEffect(() => {
    if (
      isLogin &&
      isLoginChecked &&
      !isUserProfileLoading &&
      (!userProfile || !userProfile.id) &&
      !brokenSessionTriggered
    ) {
      setBrokenSessionTriggered(true);
      const timer = setTimeout(async () => {
        if (typeof performLogout === 'function') {
          await performLogout();
        }
        navigate('/login');
      }, BROKEN_SESSION_DELAY);
      return () => clearTimeout(timer);
    }
  }, [isLogin, isLoginChecked, isUserProfileLoading, userProfile, brokenSessionTriggered, performLogout, navigate]);

  // --- 지금 문구 — 실제 단계 이름 + 아래 줄에 지금 받는 것 ---
  const pendingIdx = steps.findIndex(s => !s.done);
  const st = loadStatus();
  const assetLine = () => {
    if (st.code === 'run') return '앱 화면 코드 받는 중';
    if (st.img.total && st.img.done < st.img.total) return `화면 그림 받는 중 ${st.img.done}/${st.img.total}`;
    if (st.font === 'run') return '글꼴 받는 중';
    return '';
  };
  let message;
  if (!isLoginChecked) message = '로그인 상태 확인 중';
  else if (!isLogin) message = '로그인 화면으로 가는 중';
  else if (dataReady) message = '준비 완료';
  else if (pendingIdx < steps.length - 1) message = steps[pendingIdx].msg;
  else message = st.labels.length ? `${st.labels[0]} 받는 중${st.labels.length > 1 ? ` (남은 ${st.labels.length}개)` : ''}` : assetLine() || '화면 준비 중';
  // 문구 하나 + 받은 파일 수만(파일 이름까지는 보이지 않는다) — 숫자가 오르는 것으로 진행을 느끼게
  if (!dataReady && res.n && !/\d/.test(message)) message = `${message} · ${res.n}개`;

  // 웹 로딩 스플래시 — 로고 · 진행 바 · 지금 단계(그림 연출 없음)
  return <Splash message={message} />;
};

export default Index;
