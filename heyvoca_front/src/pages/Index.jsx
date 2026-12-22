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

  // 문구 돌리기 — 1.1초마다 다음 문구(단계가 바뀌면 그 단계의 첫 문구부터)
  const [tick, setTick] = useState(0);
  useEffect(() => {
    try { clearInterval(window.__hvBootMsg); } catch { /* noop */ }
    const id = setInterval(() => setTick((t) => t + 1), 1100);
    return () => clearInterval(id);
  }, []);

  // --- 로딩 단계 — 단계마다 짧은 문구 몇 개를 돌려 가며 보여 준다(무엇을 하는지 보이게, 멈춘 것처럼 보이지 않게) ---
  const steps = [
    { done: !isUserProfileLoading && !!userProfile && !!userProfile.id, msgs: ['내 정보를 불러오는 중', '프로필을 꺼내는 중', '보석 주머니를 세는 중'] },
    { done: !isVocaBooksLoading, msgs: ['단어장을 펼치는 중', '책갈피를 찾는 중'] },
    { done: !isUserDictionaryLoading, msgs: ['내 사전을 정리하는 중', '외운 단어를 세는 중'] },
    { done: !isRecentStudyLoading, msgs: ['최근 학습 기록을 살피는 중', '어제 공부한 단어를 떠올리는 중'] },
    { done: !isBookStoreLoading, msgs: ['상점 문을 여는 중', '새 단어장을 진열하는 중'] },
    { done: !isAchievementCriteriaLoading, msgs: ['업적 배지를 닦는 중', '연속 기록을 확인하는 중'] },
    { done: v2Ready, msgs: ['화면을 준비하는 중', '그림과 글꼴을 챙기는 중', '토끼가 신발 끈을 묶는 중', '버튼을 반짝반짝 닦는 중', '소리를 조율하는 중', '거의 다 됐어요'] },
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

  // --- 지금 문구 ---
  const LOGIN_MSGS = ['로그인 상태를 확인하는 중', '내 계정을 안전하게 확인하는 중', '서버와 인사하는 중'];
  const pendingIdx = steps.findIndex(s => !s.done);
  const phase = !isLoginChecked || !isLogin ? -1 : dataReady ? 99 : pendingIdx;
  const [phaseAt, setPhaseAt] = useState({ phase, tick: 0 });
  if (phaseAt.phase !== phase) setPhaseAt({ phase, tick });
  const pool = phase === -1 ? LOGIN_MSGS : phase === 99 ? ['준비 완료'] : steps[phase]?.msgs || ['준비하는 중'];
  const message = pool[(tick - phaseAt.tick) % pool.length];

  // 웹 로딩 스플래시 — 로고 · 진행 바 · 지금 단계(그림 연출 없음)
  return <Splash message={message} />;
};

export default Index;
