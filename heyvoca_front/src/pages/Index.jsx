// src/pages/Index.jsx
// 앱 초기 진입 스플래시 — 전체 초기 데이터 로딩 완료 후 홈으로 진입
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useUser } from '../context/UserContext';
import { useVocabulary } from '../context/VocabularyContext';
import Splash from '../v2/pages/Splash';
import postMessageManager from '../utils/postMessageManager';
import { prefetchV2, prefetchV2Assets } from '../v2/api/prefetch';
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

  // 화면 코드·그림·글꼴은 로그인 확인과 동시에 받기 시작한다(데이터만 로그인 뒤에)
  useEffect(() => { if (isV2) prefetchV2Assets(); }, [isV2]);

  // 로그인 확인이 길어질 때 — 바가 멈춰 보이지 않게 조금씩 차오르고, 문구도 바꿔 기다리는 이유를 알려 준다
  const [checkMs, setCheckMs] = useState(0);
  useEffect(() => {
    if (isLoginChecked) return;
    const t0 = Date.now();
    const id = setInterval(() => setCheckMs(Date.now() - t0), 250);
    return () => clearInterval(id);
  }, [isLoginChecked]);

  // --- 로딩 steps 정의 (로그인 상태일 때만 의미 있음) ---
  const steps = [
    {
      done: !isUserProfileLoading && !!userProfile && !!userProfile.id,
      label: '사용자 정보를 불러오는 중',
    },
    {
      done: !isVocaBooksLoading,
      label: '단어장을 불러오는 중',
    },
    {
      done: !isUserDictionaryLoading,
      label: '내 사전을 불러오는 중',
    },
    {
      done: !isRecentStudyLoading,
      label: '최근 학습 기록을 불러오는 중',
    },
    {
      done: !isBookStoreLoading,
      label: '서점을 불러오는 중',
    },
    {
      done: !isAchievementCriteriaLoading,
      label: '업적을 불러오는 중',
    },
    {
      done: v2Ready,
      label: '화면을 준비하는 중',
    },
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

  // --- 프로그래스 계산 ---
  let progress;
  let message;
  // 단계 표시 — 1단계 로그인 확인 + 데이터 단계들
  const total = totalSteps + 1;
  let step;

  if (!isLoginChecked) {
    // 로그인 상태 확인 중 — 서버 응답을 기다리는 동안 1단계 몫(1/total) 안에서 천천히 차오른다
    const cap = 1 / total - 0.02;
    progress = 0.03 + (cap - 0.03) * (1 - Math.exp(-checkMs / 2500));
    message = checkMs < 1800 ? '로그인 상태를 확인하는 중' : checkMs < 5000 ? '내 계정을 안전하게 확인하는 중' : '서버와 연결하는 중이에요. 조금만 기다려 주세요';
    step = 1;
  } else if (!isLogin) {
    // 비로그인 → /login 이동 중이므로 바를 약간만 채워 둠
    progress = 0.06;
    message = '로그인 상태를 확인하는 중';
    step = 1;
  } else if (dataReady) {
    progress = 1;
    message = '준비 완료';
    step = total;
  } else {
    progress = (doneCount + 1) / total;
    const pendingIdx = steps.findIndex(s => !s.done);
    message = pendingIdx >= 0 ? steps[pendingIdx].label : '준비 완료';
    step = pendingIdx >= 0 ? pendingIdx + 2 : total;
  }

  // 웹 로딩 스플래시 — 로고 · 진행 바 · 지금 단계(그림 연출 없음)
  return <Splash progress={progress} message={message} step={step} total={total} />;
};

export default Index;
