import React, { useEffect, useRef, useState } from 'react';
import { trackEvent } from '../utils/analytics';
import Main from '../components/takeTest/Main';
import { CompleteCut, COMPLETE_CUT_MS } from '../components/takeTest/StudyInterlude';
import { prefetchSessionFarmSummary } from '../utils/sessionSummaryPrefetch';
import Header from '../components/takeTest/Header';
import { useLocation, useNavigate } from 'react-router-dom';
import { useVocabulary } from '../context/VocabularyContext';
import { getQuestionType, isFillInTheBlankType, isSingleWordPluginType, isSentenceQuestionType, isNoGradeQuestionType, isArrangeQuestionType } from '../plugins/questionTypes';
import { normalizePhaseNotices } from '../utils/studyProgress';
import { PRETEST_SPELL, PRETEST_MCQ, KNOWN, filterPlantTail } from '../utils/plantPretest';
import { canBuildSpelling } from '../plugins/questionTypes/spellingFill/spellingUtils';
import { mapRecommendItemToWord } from '../utils/studyRecommendMapping';
import { buildScriptTestQuestions } from '../utils/scriptQuestions';
import { isListeningSkipActive, mapSkippedQuestionType } from '../utils/listeningSkip';
import { useNewBottomSheetActions } from '../context/NewBottomSheetContext';
import { MEMORY_STATES } from '../utils/common';
import { ConfirmNewBottomSheet } from '../components/newBottomSheet/ConfirmNewBottomSheet';
import { AlertNewBottomSheet } from '../components/newBottomSheet/AlertNewBottomSheet';
import { AppHistory } from '../utils/appHistory';
import { getStudyRecommend, finishStudySession, predictReviews, logStudyQuestion } from '../api/study';
import { warmTts, collectTestTexts, collectTestFullTexts, prepareTtsWithProgress } from '../api/tts';
import ProgressSplash from '../components/common/ProgressSplash';
import { useUser } from '../context/UserContext';
import { useOnboardingUnlock } from '../context/OnboardingUnlockContext';
import { saveStudyConfig, loadStudyConfig } from '../utils/nextStudy';
import { getGuestTrial, clearGuestTrial, patchGuest } from '../utils/guestStorage';
import {
  loadSession as loadPlacementSession, saveSession as savePlacementSession, clearSession as clearPlacementSession,
  advance as advancePlacement, currentQuestion as currentPlacementQuestion, summarize as summarizePlacement,
  plannedProgressUnits, progressOf as placementProgressOf, gradeVirtualFarm, resultWords as resultWordsPlacement, fieldWords,
} from '../utils/onboardingPlacement';
import { getPendingReplantIds } from '../utils/replantPending';
import { beginStudySession } from '../utils/studySessionGuard';
import { wordsOverlap } from '../utils/meaningConcept';
import { attachStudyHistory } from '../utils/studyHistory';

// 발음(TTS) 준비 게이트 최대 대기(ms). 이 시간을 넘기면 준비가 덜 됐어도 학습에 진입한다
// (나머지는 백그라운드에서 계속 준비) — 준비 화면에서 무한 대기하는 것을 방지.
const PREPARE_MAX_WAIT_MS = 8000;
// 진입 게이트로 "대기"할 앞쪽 문제 수. 전체를 기다리면 너무 오래 걸리므로, 처음 몇 문제의
// 자동재생 단어만 확실히 준비되면 진입하고 나머지는 백그라운드로 이어서 캐싱한다.
const GATE_PRIORITY_QUESTIONS = 3;

// 설정 시트(navigate state.data)가 "AI 추천 유형"을 쓰는지, "직접 고른 유형"을 쓰는지 판정 —
// buildTestQuestions(로컬 유형 분배)와 setupTestQuestions(/study/recommend 요청 파라미터
// 구성) 양쪽에서 같은 기준을 써야 한다(계약 7절 — 안 그러면 서버는 추천 모드로 알고
// 응답했는데 프론트만 "직접 선택"으로 착각해 tier/questionPayload 해석이 어긋난다).
// useRecommendedTypes — quick(홈 물주기/빠른 복습) 전용 플래그. quick은 questionType에
// "폴백용 후보 배열"(QUICK_QUESTION_TYPES)을 넘기면서 동시에 백엔드 suggested_question_type을
// 우선 쓰길 원하므로, questionType 배열 자체에 'recommended' 문자열을 섞는(=유효하지 않은
// 타입으로 오염시키는) 대신 별도 플래그로 분리했다.
const isRecommendedModeData = (data) =>
  !!data?.useRecommendedTypes ||
  !data?.questionType ||
  data.questionType === 'recommended' ||
  (Array.isArray(data.questionType) && data.questionType.includes('recommended'));

const TakeTest = () => {
  "use memo"; // React Compiler가 이 컴포넌트를 자동으로 최적화

  const { state: rawState } = useLocation();
  const { isLogin } = useUser();
  // 기기 WebView에서 navigate state가 유실돼도 맛보기가 게스트로 뜨도록 localStorage에서 복원.
  const [pendingGuestTrial] = useState(() => getGuestTrial());
  // 온보딩 수준 맞춤 학습(이슈 #25) — 진행 상태는 utils/onboardingPlacement 세션(localStorage)이 정본이다.
  const [placementSession] = useState(() => (!isLogin ? loadPlacementSession() : null));
  const state = rawState || (
    placementSession && !placementSession.done
      ? { testType: 'today', guestMode: true, placement: true }
      : !isLogin && Array.isArray(pendingGuestTrial) && pendingGuestTrial.length > 0
        ? { testType: 'today', guestMode: true, guestQuestions: pendingGuestTrial }
        : rawState
  );
  const isPlacement = !!state?.guestMode && !!state?.placement;
  useEffect(() => {
    trackEvent('study_start', { test_type: state?.testType || 'unknown', is_guest: !!state?.guestMode, is_placement: isPlacement });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const placementRef = useRef(isPlacement ? (placementSession ?? loadPlacementSession()) : null);
  // 다음 문제 공급자 — 방금 끝난 문제의 결과로 θ 를 갱신하고 다음 문제를 만든다(Main.jsx questionSupplier).
  // 듣기 일시 중단(utils/listeningSkip) 중이면 공급자가 낸 듣기 문제도 일반 유형으로 — 공급자 세션은 문제를 답할 때마다
  // 하나씩 만들어 붙이므로, Main.jsx handleSkipListening 이 큐에 있던 문제만 바꿔서는 다음 문제·복습 문제가 계속 듣기로
  // 나왔다(작업 #31 신고). 지금 계획엔 듣기 유형이 없지만 구세션·복습 사본을 위해 남긴다.
  const skipListeningOf = (q) => {
    if (!q || !isListeningSkipActive()) return q;
    const t = mapSkippedQuestionType(q.questionType);
    return t === q.questionType ? q : { ...q, questionType: t };
  };
  const placementSupplier = (answered) => {
    const s = placementRef.current;
    if (!s) return null;
    const q = skipListeningOf(advancePlacement(s, answered));
    savePlacementSession(s);
    if (q) warmTts(collectTestTexts([q]));
    return q;
  };
  // 체험 밭 가상 농장(이슈 #25 4차) — 채점마다 그 단어 가상 작물을 바꾸고 상태 바 payload 를 돌려준다(Main.jsx virtualFarm).
  const placementVirtualFarm = (vocaId, correct, key) => {
    const s = placementRef.current;
    if (!s) return null;
    const payload = gradeVirtualFarm(s, vocaId, correct, key);
    savePlacementSession(s);
    return payload;
  };
  const { isRecentStudyLoading, isVocabularySheetsLoading, vocabularySheets, recentStudy, updateRecentStudy, updateVocabularySheetServer, updateRecentStudyServer, updateRecentStudyState, fetchVocabularySheets, userDictionary } = useVocabulary();
  const { pushAwaitNewBottomSheet } = useNewBottomSheetActions();
  const { completeMission } = useOnboardingUnlock();
  const [testQuestions, setTestQuestions] = useState([]);
  const [isTestQuestionsSetting, setIsTestQuestionsSetting] = useState(true);
  // TTS 사전 캐싱(발음 준비) 게이트 — 준비가 끝나기 전엔 학습 화면 대신 준비 스플래시를 보여준다.
  const [isPreparingTts, setIsPreparingTts] = useState(false);
  const [prepareProgress, setPrepareProgress] = useState(0);
  const [progressIndex, setProgressIndex] = useState(0);
  const navigate = useNavigate();
  // 업데이트해야 할 단어장 아이디를 저장할 Set (중복 방지)
  const [pendingUpdateSheetIds, setPendingUpdateSheetIds] = useState(new Set());
  // 업데이트해야 할 단어 아이디와 데이터를 저장할 Map (중복 방지, 마지막 상태 저장)
  const [pendingUpdateWords, setPendingUpdateWords] = useState(new Map());
  // 백엔드 세션 ID (추천 응답에서 받음)
  const studySessionRef = useRef(null);
  // 진행 중인 /study/log Promise 큐 — 결과 화면/홈 카운터 갱신 전에 모두 await
  const pendingLogPromisesRef = useRef([]);
  // plant(새 씨앗 심기) 전용 — 단어별 "세션 내 모든 첫 시도가 정답이었는지"(Main.jsx가
  // 문제마다 채워 넣는다. /study/log는 문제마다 보내지 않고, 세션이 끝날 때(아래
  // handleUpdateAndNavigate) 이 값을 읽어 단어당 1회씩 일괄 전송한다.
  const plantAttemptsRef = useRef(new Map());

  // ─── 재출제 시스템용 ref ───────────────────────────────────────────────────
  // 세션에서 /study/log를 이미 보낸 user_voca_id 집합 (첫 시도 1회만 로깅 보장)
  const loggedVocaIdsRef = useRef(new Set());
  // 단어별 재시도 횟수 Map (무한루프 방지 상한: 10회)
  const retryCountMapRef = useRef(new Map());
  // 세션에서 최소 1번 정답 처리된 고유 단어 ID 집합 (완료 판정 + 진행률용)
  const passedVocaIdsRef = useRef(new Set());
  // 세션의 고유 단어 수 (진행률 분모 — 초기화 시 확정)
  const totalUniqueVocaCountRef = useRef(0);
  // 카드매칭 오답 → 사지선다 변환 재출제가 이미 큐에 삽입된 단어 ID 집합
  // (카드 1장 즉시 콜백(onCardMatched)과 세트 완료 콜백(onComplete)이 같은 단어를 중복 처리하므로
  //  단어당 재출제를 정확히 1회만 큐잉하도록 방지)
  const cardRetryEnqueuedRef = useRef(new Set());

  // initializeTest가 이 마운트에서 이미 실제로 초기화(캐시 복원 또는 신규 생성)를 마쳤는지.
  // ── 왜 필요한가 ──
  // 학습 중 앱이 백그라운드로 가면 아래 handleVisibilityChange(hidden)가
  // updateVocabularySheetAndRecentStudyData → fetchVocabularySheets()를 호출하고, 이 함수는
  // VocabularyContext의 isVocabularySheetsLoading을 true→false로 토글한다. 그런데 이 fetch가
  // RN WebView가 백그라운드에서 네트워크/타이머를 멈추는 바람에 정지해있다가, 앱이 다시
  // 포그라운드로 돌아오는 순간에야 완료되는 경우가 많다 — 그 순간 isVocabularySheetsLoading이
  // false로 바뀌면서 아래 initializeTest useEffect(dep: [isRecentStudyLoading,
  // isVocabularySheetsLoading])가 재실행된다.
  // 재실행된 initializeTest는 "복원" 분기를 다시 타서 recentStudy[testType].study_data /
  // progress_index로 testQuestions·progressIndex를 덮어쓰는데, 이 recentStudy 스냅샷은
  // 카드매칭 같은 "세트 단위" 문제 진행 중엔 세트가 끝나기 전까지 갱신되지 않는다
  // (Main.jsx의 handleCardMatched는 카드 1장을 즉시 채점하지만 updateRecentStudyState는
  //  handlePluginComplete=세트 완료 시에만 호출한다). 그 결과 복귀 시 "같은 문제가 스플래시 없이
  // 다시 그려지고, 문제 화면(Main)이 통째로 재마운트되며 콤보 상태(Main의 combo useState +
  // 서버 재조회 useEffect)가 0부터 리셋됐다가 서버 최신값으로 점프해 콤보 배지가 다시
  // 팝업되는" 것처럼 보인다. 실제로는 reload가 아니라 이 effect의 불필요한 재실행이다.
  // 고치는 방법: initializeTest는 이 컴포넌트가 마운트된 동안 "한 번만" 실제로 초기화하도록
  // 가드한다. loading 플래그가 이후에 다시 토글돼도(백그라운드 복귀 포함) 이미 진행 중인
  // 세션 상태(testQuestions/progressIndex/각종 ref)는 절대 덮어쓰지 않는다.
  const hasInitializedTestRef = useRef(false);
  // plant·script 새 세션 진입 시 지난 세션의 로컬 recentStudy("end")가 남아 있으면, 새 문제를
  // 세우기 전까지 결과 화면 이동 이펙트가 그 옛 "end"에 반응하지 않도록 막는다(initializeTest의
  // isStaleLocalSession 주석). 새 세션 상태를 쓴 직후 false로 푼다.
  const ignoreStaleEndRef = useRef(null);
  // 학습 완료 컷('학습 완료' 1.1초) — 종료가 감지되면 시작 시각 기준으로 한 번만 만든다.
  // 결과 이동은 (데이터 준비 끝) 과 (컷 끝) 중 늦은 쪽에 한다. 컷을 탭하면 컷 쪽 대기만 앞당긴다.
  const completeCutRef = useRef(null);
  const getCompleteCut = () => {
    if (!completeCutRef.current) {
      let resolveFn = () => {};
      const promise = new Promise((resolve) => { resolveFn = resolve; });
      const timer = setTimeout(resolveFn, COMPLETE_CUT_MS);
      completeCutRef.current = { promise, skip: () => { clearTimeout(timer); resolveFn(); } };
    }
    return completeCutRef.current;
  };

  // 이 화면이 떠 있는 동안(게스트 맛보기 포함) "학습 세션 활성" 상태를 전역에 알린다.
  // buildVersion.js가 이 신호를 보고 백그라운드 복귀 시 페이지를 reload하지 않도록 막는다
  // (reload가 학습 도중 발생하면 진행 중이던 슬라이드가 초기화되고, 재출제 로깅 ref가 리셋되며
  //  /study/log가 중복 전송돼 암기 게이지가 과다 상승하는 문제로 이어졌다).
  useEffect(() => {
    const endSession = beginStudySession();
    return () => endSession();
  }, []);

  // Fisher-Yates 셔플 알고리즘 (더 정확한 랜덤 셔플)
  const shuffleArray = (array) => {
    const shuffled = [...array];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled;
  };



  // 오답 선택지 풀 구성용 (백엔드 추천 응답에는 단어 본문만 오므로 vocabularySheets에서 풀을 구성)
  const buildAllWordsPool = (vocabularySheetId) => {
    const hasMeanings = (w) => Array.isArray(w?.meanings) && w.meanings.length > 0;
    const dedupeByWordId = (entries) => {
      const byId = new Map();
      for (const w of entries) {
        const existing = byId.get(w.id);
        if (!existing) {
          byId.set(w.id, w);
          continue;
        }
        if (!hasMeanings(existing) && hasMeanings(w)) {
          byId.set(w.id, w);
        }
      }
      return Array.from(byId.values());
    };

    if (vocabularySheetId === "all") {
      return dedupeByWordId(
        vocabularySheets.flatMap(sheet =>
          sheet.words.map(word => ({ ...word, vocabularySheetId: sheet.id }))
        )
      );
    }
    if (Array.isArray(vocabularySheetId)) {
      const idSet = new Set(vocabularySheetId);
      return dedupeByWordId(
        vocabularySheets
          .filter(sheet => idSet.has(sheet.id))
          .flatMap(sheet =>
            sheet.words.map(word => ({ ...word, vocabularySheetId: sheet.id }))
          )
      );
    }
    const vocabularySheet = vocabularySheets.find(sheet => sheet.id === vocabularySheetId);
    return vocabularySheet ? vocabularySheet.words : [];
  };

  // ─── 문제 유형 분배 ───────────────────────────────────────────────────────
  const buildTestQuestions = (selectedWords, allWords, vocabularySheetId) => {
    // 레지스트리에서 사라진 유형(2026-10-30 삭제한 sentenceMeaning 등)은 저장된 설정·이어하기 데이터에
    // 남아 있어도 버린다 — 다 버려지면 사지선다.
    const rawQuestionTypes = (Array.isArray(state.data.questionType)
      ? state.data.questionType
      : [state.data.questionType]).filter((t) => !t || getQuestionType(t));
    const questionTypesArr = rawQuestionTypes.length > 0 ? rawQuestionTypes : ['multipleChoice'];

    // Phase 2.2: 사용자가 명시적으로 유형을 선택했는지 판단(판정 기준: 위 isRecommendedModeData).
    const isRecommendedMode = isRecommendedModeData(state.data);

    // "듣기 문제 건너뛰기"가 활성이면 듣기 유형을 일반 유형으로 변환해 출제
    const skipListening = isListeningSkipActive();
    const resolveType = (type) => (skipListening ? mapSkippedQuestionType(type) : type);

    // 백엔드가 이 단어에 제안한 suggested_question_type을 "지금 이 화면에서 실제로 쓸 수 있는지"
    // 검증한다.
    // 버그 수정(2026-09): 출제형 4종(sentenceArrange/sentenceArrangePartial/listenArrange/
    // fillInTheBlankTyping)은 서버가 word.suggestedQuestionType과 **정확히 같은** 유형에만
    // question_payload를 실어 준다(plugins/questionTypes/index.js buildArrangeQuestions·
    // buildTypingQuestions). 직접 유형 선택(추천 아님) 모드에서 이 값을 계속 무시하고
    // questionTypesArr 안에서 프론트가 따로 무작위로 유형을 고르면, 그 무작위 선택이
    // 서버가 실어 준 payload의 유형과 거의 항상 어긋나 setupQuestions가 매번 빈 배열을
    // 반환하고 매 단어가 (선택하지 않은) multipleChoice로 로컬 폴백됐다 — "문장 만들기+빈칸
    // 입력만 골랐는데 사지선다가 나온다" 버그의 원인. 직접 선택 모드에서도 백엔드가 준 제안을
    // 따르되(서버가 이미 question_types 파라미터로 이 단어가 실제로 쓸 수 있는 유형 중에서만
    // 배정했다 — SENTENCE_QUESTIONS_CONTRACT.md 7절), 방어적으로 questionTypesArr(사용자가
    // 고른 유형) 안에 있는 값인지 한 번 더 검증한다 — 아니면(백엔드 완전 폴백 등) 무시하고
    // null(호출부의 randomType/fallbackType 경로)로 넘긴다. 프론트 플러그인이 비활성
    // (enabled:false, 예: fillInTheBlank)이어도 마찬가지.
    const resolveSuggestedType = (word) => {
      const suggested = word?.suggestedQuestionType;
      if (!suggested) return null;
      const plugin = getQuestionType(suggested);
      // 레지스트리에 없는 유형(2026-10-30 삭제한 sentenceMeaning 등 — 구버전 서버가 내려줄 수 있다)은
      // 무시하고 호출부 폴백(사지선다)으로 넘긴다.
      if (!plugin) return null;
      if (plugin.enabled === false) return null;
      if (!isRecommendedMode && !questionTypesArr.includes(suggested)) return null;
      return suggested;
    };

    const wordsWithSheetId = selectedWords.map(word => ({
      ...word,
      vocabularySheetId: vocabularySheetId !== "all" ? vocabularySheetId : word.vocabularySheetId,
    }));

    // 역방향(뜻→단어) 오답 선택지용 — 두 단어의 뜻이 하나라도 겹치는지(concept_id 교집합
    // 우선, 없으면 정규화 뜻 문자열 교집합으로 폴백. 단일 소스: utils/meaningConcept.js).
    // 겹치는 단어를 오답으로 섞으면 정답이 사실상 2개가 되어 버린다.
    // 품사(pos)는 이 화면까지 내려오는 단어 데이터에 없어 "같은 품사 우선" 규칙은
    // 적용하지 못했다 — 뜻 비대칭만 걸러내고 부족분은 임의로 채운다.

    const createMultipleChoiceQuestion = (word, questionType = 'multipleChoice') => {
      const wordKey = (w) => w.id ?? w.vocaIndexId;
      const otherWords = allWords.filter(w => wordKey(w) !== wordKey(word));

      let randomOptions;
      if (questionType === 'reverseMultipleChoice') {
        const nonOverlapping = otherWords.filter(w => !wordsOverlap(word, w));
        randomOptions = nonOverlapping.sort(() => Math.random() - 0.5).slice(0, 3);
        if (randomOptions.length < 3) {
          // 뜻이 안 겹치는 단어만으로 3개를 못 채우면 나머지는 임의로 보충
          const usedKeys = new Set(randomOptions.map(wordKey));
          const fillers = otherWords
            .filter(w => !usedKeys.has(wordKey(w)))
            .sort(() => Math.random() - 0.5)
            .slice(0, 3 - randomOptions.length);
          randomOptions = [...randomOptions, ...fillers];
        }
      } else {
        // 정방향(단어→뜻) 오답 선택지도 동일하게 뜻이 겹치는 단어는 우선 배제한다.
        const nonOverlapping = otherWords.filter(w => !wordsOverlap(word, w));
        randomOptions = nonOverlapping.sort(() => Math.random() - 0.5).slice(0, 3);
        if (randomOptions.length < 3) {
          const usedKeys = new Set(randomOptions.map(wordKey));
          const fillers = otherWords
            .filter(w => !usedKeys.has(wordKey(w)))
            .sort(() => Math.random() - 0.5)
            .slice(0, 3 - randomOptions.length);
          randomOptions = [...randomOptions, ...fillers];
        }
      }

      const options = [word, ...randomOptions].sort(() => Math.random() - 0.5);
      const resultIndex = options.findIndex(w => wordKey(w) === wordKey(word));
      return {
        ...word,
        options,
        resultIndex,
        questionType,
        isCorrect: null,
      };
    };

    // Phase 2.2: 단일 단어에 대해 suggestedQuestionType을 시도하고 실패 시 폴백
    const buildSingleWordQuestion = (word, fallbackType) => {
      const suggestedType = resolveSuggestedType(word);
      const targetType = resolveType(suggestedType ?? fallbackType ?? 'multipleChoice');
      const plugin = getQuestionType(targetType);

      // plugin이 없거나 setupQuestions가 없는 유형 (multipleChoice 계열)
      if (!plugin || !plugin.setupQuestions) {
        return createMultipleChoiceQuestion(word, targetType);
      }

      // 단일 단어 플러그인(빈칸 채우기 + 출제형 4종): 단일 단어로 시도, 자격 예문/서버 payload가
      // 없으면 multipleChoice 폴백.
      // 주의: 폴백 시 questionType은 반드시 'multipleChoice'로 고정해야 한다.
      //       fallbackType이 이 플러그인 id 인 채로 createMultipleChoiceQuestion에
      //       넘기면 options가 word 객체 배열인 문제가 생성되어 렌더 오류가 발생한다.
      if (isSingleWordPluginType(targetType)) {
        // 서버 payload 기반 유형은 suggested 유형과 같을 때만 만들어지므로, plant 응답의
        // 유형별 payload(questionPayloads)로 그 단계용 단어를 만들어 넘긴다.
        const payload = word.questionPayloads?.[targetType];
        const stepWord = payload && Object.keys(payload).length > 0
          ? { ...word, suggestedQuestionType: targetType, questionPayload: payload }
          : word;
        const generated = plugin.setupQuestions([stepWord], allWords);
        if (generated.length > 0) return generated[0];
        // 폴백: 항상 multipleChoice (options가 word 객체 배열인 문제 생성 방지)
        return createMultipleChoiceQuestion(word, 'multipleChoice');
      }

      // cardMatch 계열은 단일 단어로 처리 불가 → multipleChoice 폴백
      return createMultipleChoiceQuestion(word, 'multipleChoice');
    };

    if (questionTypesArr.length === 1 && !isRecommendedMode) {
      const singleType = resolveType(questionTypesArr[0]);
      const plugin = getQuestionType(singleType);
      // 단일 단어 플러그인 단독 선택: 자격 예문/서버 payload가 없는 단어를 통째로 버리지 않고
      // 단어별로 사지선다 폴백
      if (isSingleWordPluginType(singleType)) {
        return wordsWithSheetId.map(word => buildSingleWordQuestion(word, singleType));
      }
      if (plugin?.setupQuestions) {
        return plugin.setupQuestions(wordsWithSheetId, allWords);
      }
      return wordsWithSheetId.map(word => createMultipleChoiceQuestion(word, singleType));
    }

    // 추천 모드이거나 복수 유형인 경우: 단어별 suggestedQuestionType 우선 처리
    // cardMatch/cardMatchListening 계열은 세트 단위로 묶어야 하므로 별도 처리
    // 자유 설정(직접 선택)은 서버가 '유형 균등·연속 중복 없음' 순서로 내려준다(2026-10-30, 이슈 #21) —
    // 다시 섞으면 그 배치가 깨지므로 응답 순서를 그대로 쓴다. AI 추천은 예전처럼 섞는다.
    const shuffledWords = isRecommendedMode ? shuffleArray([...wordsWithSheetId]) : [...wordsWithSheetId];
    const allQuestions = [];
    let wordIdx = 0;
    const consumed = new Set(); // 카드 맞추기 세트로 먼저 쓰인 뒤쪽 단어(직접 선택 모드)

    while (wordIdx < shuffledWords.length) {
      if (consumed.has(wordIdx)) { wordIdx++; continue; }
      const currentWord = shuffledWords[wordIdx];

      // Phase 2.2: 추천 모드일 때 suggestedQuestionType 우선
      const suggestedType = resolveSuggestedType(currentWord);
      const randomType = questionTypesArr[Math.floor(Math.random() * questionTypesArr.length)];
      const chosenType = resolveType(suggestedType ?? randomType);

      const plugin = getQuestionType(chosenType);

      if (plugin?.setupQuestions) {
        const remaining = shuffledWords.length - wordIdx;

        // cardMatch 계열: 세트 단위 처리 (최소 2개 필요)
        if ((chosenType === 'cardMatch' || chosenType === 'cardMatchListening') && !isRecommendedMode && suggestedType) {
          // 직접 선택 모드: 바로 뒤 단어들을 (각자 배정된 유형을 무시하고) 끌어오면 카드 맞추기가
          // 다른 유형 몫을 먹어 한쪽으로 쏠린다 — 서버가 같은 카드 유형으로 배정한 단어끼리만 최대 4개 묶는다.
          const idxs = [wordIdx];
          for (let j = wordIdx + 1; j < shuffledWords.length && idxs.length < 4; j++) {
            if (consumed.has(j)) continue;
            if (resolveType(resolveSuggestedType(shuffledWords[j]) ?? '') === chosenType) idxs.push(j);
          }
          const generated = idxs.length >= 2 ? plugin.setupQuestions(idxs.map(j => shuffledWords[j]), allWords) : [];
          if (generated.length > 0) {
            allQuestions.push(...generated);
            idxs.forEach(j => consumed.add(j));
          } else {
            allQuestions.push(buildSingleWordQuestion(currentWord, 'multipleChoice'));
          }
          wordIdx++;
        } else if (chosenType === 'cardMatch' || chosenType === 'cardMatchListening') {
          if (remaining >= 2) {
            const chunkSize = Math.min(4, remaining);
            const chunk = shuffledWords.slice(wordIdx, wordIdx + chunkSize);
            const generated = plugin.setupQuestions(chunk, allWords);
            if (generated.length > 0) {
              allQuestions.push(...generated);
              wordIdx += chunkSize;
            } else {
              allQuestions.push(buildSingleWordQuestion(currentWord, randomType));
              wordIdx++;
            }
          } else {
            // 단어 1개만 남았으면 multipleChoice 폴백
            allQuestions.push(buildSingleWordQuestion(currentWord, randomType));
            wordIdx++;
          }
        } else {
          // fillInTheBlank 등 단일 단어 처리 가능한 유형
          allQuestions.push(buildSingleWordQuestion(currentWord, randomType));
          wordIdx++;
        }
      } else {
        // setupQuestions 없는 유형 (multipleChoice 계열)
        allQuestions.push(buildSingleWordQuestion(currentWord, chosenType));
        wordIdx++;
      }
    }
    return allQuestions;
  };

  // ─── plant(새 씨앗 심기) 전용 문제 구성 ───────────────────────────────────────
  // 2026-10-02 QA — 매 단어가 같은 6단계(만나기→영한→한영→빈칸채우기→빈칸입력→문장만들기)로
  // 반복돼 "새로 배우는 느낌"이 없었다. 지금은 가볍고 덜 반복적으로:
  //   · 단어 순서는 한 번 섞고, 단어마다 ① 만나기(wordIntro, 채점 없음) 뒤에 영→한/한→영/
  //     빈칸 채우기/빈칸 입력 중 **임의 순서·임의 2~3개**만 낸다(그 단어가 못 만드는 유형 —
  //     예문·서버 payload 없음 — 은 후보에서 빠지고, 사지선다 2종은 항상 가능하다).
  //   · 문장 만들기는 단어별로 끼우지 않는다. 모든 단어가 끝난 맨 뒤에 안내 슬라이드
  //     ("실전 문장으로 학습해봐요") + 2~3문제만 낸다(서버가 sentenceArrange payload를 실어 준 단어
  //     중 무작위). 서버 payload는 단어당 1개(후보 목록 아님)라 쉬운 예문 정렬은 서버 몫이다.
  //   · 오답 재학습은 단어 블록 안이 아니라 맨 끝(Main.jsx enqueueRetry)에서 "틀린 문제를
  //     복습해봐요" 안내와 함께 나온다.
  // 사지선다 오답 선택지는 buildTestQuestions.createMultipleChoiceQuestion과 같은 규칙(뜻이 겹치는
  // 단어는 배제)이지만, 저 함수는 buildTestQuestions 내부 클로저라 재사용할 수 없어 여기 따로 둔다.
  
  const buildPlantMcq = (word, allWords, questionType) => {
    const wordKey = (w) => w.id ?? w.vocaIndexId;
    const otherWords = (allWords ?? []).filter(w => wordKey(w) !== wordKey(word));
    const nonOverlapping = otherWords.filter(w => !wordsOverlap(word, w));
    let randomOptions = shuffleArray(nonOverlapping).slice(0, 3);
    if (randomOptions.length < 3) {
      const usedKeys = new Set(randomOptions.map(wordKey));
      const fillers = shuffleArray(otherWords.filter(w => !usedKeys.has(wordKey(w))))
        .slice(0, 3 - randomOptions.length);
      randomOptions = [...randomOptions, ...fillers];
    }
    const options = shuffleArray([word, ...randomOptions]);
    const resultIndex = options.findIndex(o => wordKey(o) === wordKey(word));
    return { ...word, options, resultIndex, questionType, isCorrect: null, userResultIndex: null };
  };

  // ① 만나기 슬라이드 — 채점 없음(Main.jsx가 questionType==='wordIntro'일 때 별도
  // 완료 핸들러로 바꿔치기해 정오답/통과 집계를 전혀 타지 않게 한다).
  const buildPlantIntroQuestion = (word) => ({
    ...word,
    questionType: 'wordIntro',
    isCorrect: null,
    userResultIndex: null,
  });

  // 구간(실전 문장 등)의 첫 문제에 phaseStart 표식을 붙인다 — Main.jsx 가 그 문제 직전에 전체 화면
  // 구간 인터루드를 띄운다(안내 슬라이드는 없다). 새 배열을 돌려주고 원본은 건드리지 않는다.
  const markPhaseStart = (list, kind) => (
    list.length === 0 ? list : [{ ...list[0], phaseStart: kind }, ...list.slice(1)]
  );

  // 한 단어의 한 유형 문제 — 만들 수 없으면(예문/서버 payload 없음) null.
  const buildPlantStepQuestion = (word, allWords, type) => {
    if (type === 'multipleChoice' || type === 'reverseMultipleChoice' || type === 'multipleChoiceListening') {
      return buildPlantMcq(word, allWords, type);
    }
    const plugin = getQuestionType(type);
    if (!plugin?.setupQuestions) return null;
    // 서버 payload 기반 유형은 suggested 유형과 같을 때만 만들어지므로, plant 응답의
    // 유형별 payload(questionPayloads)로 그 단계용 단어를 만들어 넘긴다.
    const payload = word.questionPayloads?.[type];
    const stepWord = payload && Object.keys(payload).length > 0
      ? { ...word, suggestedQuestionType: type, questionPayload: payload }
      : word;
    const generated = plugin.setupQuestions([stepWord], allWords);
    return generated.length > 0 ? generated[0] : null;
  };

  // 2026-10-02 재구성 — 순서: ① 모든 단어의 만나기(wordIntro) 한 장씩 → ② 일반 학습 콘텐츠를
  // 단어들에 무작위 배분(사지선다·듣기·역방향·빈칸 채우기·빈칸 입력·단어 쓰기·카드 맞추기·듣기 카드 맞추기,
  // 단어당 2~3개) → ③ 안내 + 문장 만들기(서버 payload 있을 때만, 2~3문제) → ④ 오답 재학습(Main.jsx).
  // 카드 맞추기류는 세트(2~4단어)가 필요하므로 그 칸에 배정된 단어들을 모아 플러그인 setupQuestions로
  // 조립하고, 세트를 못 이루는 나머지 단어는 사지선다로 대체한다.
  // 4지선다 문장 뜻 고르기(sentenceMeaning)는 뺐다(QA 4차, 2026-10-25) — 자유 설정 테스트에서 직접 고를 때만 나온다.
  const PLANT_SINGLE_TYPES = ['multipleChoice', 'reverseMultipleChoice', 'multipleChoiceListening', 'fillInTheBlank', 'fillInTheBlankTyping', 'spellingFill'];
  // 문장 뜻 맞추기(sentenceTranslate)는 심기 단계에서 내지 않는다(QA 3차, 2026-10-25) — 처음 만난 단어에 문장 해석은 이르다.
  const PLANT_SET_TYPES = ['cardMatch', 'cardMatchListening'];
  const PLANT_SENTENCE_TYPES = ['sentenceArrangePartial', 'sentenceArrange'];

  const buildPlantTestQuestions = (selectedWords, allWords) => {
    const skipListening = isListeningSkipActive();
    const resolve = (t) => (skipListening ? mapSkippedQuestionType(t) : t);
    const order = shuffleArray(selectedWords); // 단어 순서는 한 번만 섞는다
    const out = order.map(buildPlantIntroQuestion);

    const content = [];
    const setBuckets = { cardMatch: [], cardMatchListening: [] };
    for (const word of order) {
      const singles = [];
      for (const t of PLANT_SINGLE_TYPES) {
        const type = resolve(t);
        const q = buildPlantStepQuestion(word, allWords, type);
        if (q) singles.push(q);
      }
      // 듣기 건너뛰기로 같은 유형이 겹치면 한 번만
      const seen = new Set();
      const uniqueSingles = singles.filter((q) => (seen.has(q.questionType) ? false : (seen.add(q.questionType), true)));
      const slots = [
        ...uniqueSingles.map((q) => ({ kind: 'single', q })),
        ...PLANT_SET_TYPES.map((t) => resolve(t)).filter((t, i, arr) => arr.indexOf(t) === i)
          .map((t) => ({ kind: 'set', type: t })),
      ];
      const take = Math.min(slots.length, 2 + Math.floor(Math.random() * 2)); // 2~3개
      for (const slot of shuffleArray(slots).slice(0, take)) {
        if (slot.kind === 'single') content.push(slot.q);
        else setBuckets[slot.type]?.push(word);
      }
    }
    // 카드 맞추기류는 세트(2~4단어)가 필요하다. 무작위 배분만으로는 칸마다 1~2단어뿐이라 세트가 거의
    // 안 만들어지고 사지선다로 대체돼 "카드 맞추기가 안 나온다"가 됐다(2026-10-02 QA 실측: 5단어 세션
    // 평균 0.6세트). 그래서 ① 두 세트 유형이 모두 비면 한쪽에 2~4단어를 배정하고(듣기 건너뛰기면
    // resolve가 일반 cardMatch 한 종류로 합친다), ② 단어가 1개뿐인 칸은 같은 세션의 다른 심기 단어를
    // 더해 최소 2단어로 채운다. 보강 단어는 어차피 이 세션의 심기 단어라 /study/log(plantAttemptsRef의
    // 첫 시도 AND 집계)에 정상적으로 한 단어당 1회로 접힌다 — 사전 풀의 외부 단어를 섞지 않는다.
    // (심기 단어가 1개뿐이면 세트를 만들 수 없어 사지선다로 대체한다.)
    const setTypes = PLANT_SET_TYPES.map((t) => resolve(t)).filter((t, i, arr) => arr.indexOf(t) === i);
    const wordId = (w) => w.id ?? w.vocaIndexId;
    if (order.length >= 2 && setTypes.every((t) => (setBuckets[t] ?? []).length === 0)) {
      const t = setTypes[Math.floor(Math.random() * setTypes.length)];
      setBuckets[t] = shuffleArray(order).slice(0, Math.min(order.length, 2 + Math.floor(Math.random() * 3)));
    }
    for (const type of setTypes) {
      let words = setBuckets[type] ?? [];
      if (words.length === 0) continue;
      if (words.length === 1 && order.length >= 2) {
        const have = new Set(words.map(wordId));
        const extra = shuffleArray(order.filter((w) => !have.has(wordId(w))))
          .slice(0, 1 + Math.floor(Math.random() * 2)); // 1~2단어 더 → 총 2~3단어
        words = [...words, ...extra];
      }
      const plugin = getQuestionType(type);
      const sets = words.length >= 2 && plugin?.setupQuestions ? plugin.setupQuestions(
        // 같은 심기 단어가 cardMatch·cardMatchListening 두 세트에 모두 들어갈 수 있다 — 세트 플러그인은
        // 단어 객체를 복제 없이 words[] 에 넣고 채점 시 w.isCorrect 를 제자리 변경하므로, 복제하지 않으면
        // 한 세트의 정답이 다른 세트(진행바 단위)에 미리 true 로 보인다. 세트별로 얕게 복제한다
        // (저장·복원은 JSON 이라 원래 분리돼 있다. 단어 id 로만 식별하므로 정체성 의존 코드 없음).
        words.map((w) => ({ ...w })), allWords) : [];
      content.push(...sets);
      // 세트에 들어가지 못한 단어(뜻이 겹쳐 짝을 못 이루는 등)는 사지선다로 대체
      const used = new Set(sets.flatMap((st) => (st.words ?? []).map(wordId)));
      for (const w of words) {
        if (!used.has(wordId(w))) content.push(buildPlantMcq(w, allWords, resolve('multipleChoice')));
      }
    }
    // 듣기 사지선다도 한 번은 보장 — 듣기 건너뛰기가 꺼져 있는데 무작위로 0개였다면 한 단어에 끼운다.
    if (!skipListening && !content.some((q) => q.questionType === 'multipleChoiceListening')) {
      content.push(buildPlantMcq(order[Math.floor(Math.random() * order.length)], allWords, 'multipleChoiceListening'));
    }
    // 직접 타이핑(빈칸 입력·단어 쓰기)은 만나기 바로 뒤에 나오면 당황스럽다(2026-10-24 QA #15) — 고르기 문제로
    // 단어를 한 바퀴 익힌 뒤(앞쪽 절반 이상, 최소 단어 수만큼)에만 나오게 뒤쪽에 섞는다.
    const isTyping = (q) => q.questionType === 'fillInTheBlankTyping' || q.questionType === 'spellingFill';
    // 단어 1개 + 듣기 건너뛰기면 입력형만 뽑힐 수 있다 — 고르기 한 문제는 앞에 보장한다.
    if (content.length > 0 && content.every(isTyping)) content.push(buildPlantMcq(order[0], allWords, resolve('multipleChoice')));
    const pickQs = shuffleArray(content.filter((q) => !isTyping(q)));
    const typingQs = content.filter(isTyping);
    const leadCount = Math.min(pickQs.length, Math.max(order.length, Math.ceil(content.length / 2)));
    out.push(...pickQs.slice(0, leadCount), ...shuffleArray([...pickQs.slice(leadCount), ...typingQs]));

    // 문장 만들기 — 안내 + 2~3문제(서버 payload가 있는 단어만, 부분 조립 우선·없으면 전체 조립)
    const sentenceQs = shuffleArray(order)
      .map((word) => {
        for (const t of PLANT_SENTENCE_TYPES) {
          const q = buildPlantStepQuestion(word, allWords, t);
          if (q) return q;
        }
        return null;
      })
      .filter(Boolean);
    const sentenceCount = Math.min(sentenceQs.length, 2 + Math.floor(Math.random() * 2));
    if (sentenceCount > 0) {
      // plantPhase — 사전 테스트 뒤 걸러 내기(utils/plantPretest.js)가 문장 구간 문제를 알아보는 표식
      out.push(...markPhaseStart(sentenceQs.slice(0, sentenceCount).map((q) => ({ ...q, plantPhase: 'sentence' })), 'sentence'));
    }
    return out;
  };

  // ─── plant 사전 테스트(이슈 #25 12차, utils/plantPretest.js) ─────────────────────
  // 단어마다 '뜻 보고 철자 쓰기'(spellingFill) 한 장 — 틀리면 Main.jsx 가 같은 단어 영→한 사지선다
  // (pretestMcq, 미리 만들어 둔다)를 바로 뒤에 끼운다. 철자를 만들 수 없는 단어는 사지선다로 시작한다.
  // 첫 문제에 phaseStart 'pretest' — 세션 시작 인터루드("이미 아는 단어는 건너뛸게요").
  const buildPlantPretestQuestions = (selectedWords, allWords) => {
    const spellPlugin = getQuestionType('spellingFill');
    const out = shuffleArray(selectedWords).map((word) => {
      const mcq = { ...buildPlantMcq(word, allWords, 'multipleChoice'), plantPretest: PRETEST_MCQ };
      const spell = canBuildSpelling(word) && spellPlugin?.setupQuestions
        ? (spellPlugin.setupQuestions([word], allWords)[0] ?? null)
        : null;
      if (!spell) return mcq;
      return { ...spell, plantPretest: PRETEST_SPELL, pretestMcq: { ...mcq, pretestFollowup: true } };
    });
    return markPhaseStart(out, 'pretest');
  };

  // 사전 테스트가 끝난 순간 Main.jsx 가 부른다 — 미리 짜 둔 학습 구간을 분류(아는/어느 정도/모르는)에 맞게 걸러 낸다.
  const QUESTION_ONLY_KEYS = ['questionType', 'isCorrect', 'userResultIndex', 'options', 'resultIndex',
    'phaseStart', 'plantPhase', 'words', 'shownText', 'blankText', 'blankFill', 'arrange', 'typing'];
  const filterPlantTailForSession = (tail, classOf) => {
    let pool = buildAllWordsPool('all');
    if (pool.length === 0) pool = state?.data?.words ?? [];
    const type = isListeningSkipActive() ? mapSkippedQuestionType('multipleChoice') : 'multipleChoice';
    const makeMcq = (w) => {
      const word = { ...w };
      QUESTION_ONLY_KEYS.forEach((k) => { delete word[k]; });
      return buildPlantMcq(word, pool, type);
    };
    return filterPlantTail(tail, classOf, makeMcq);
  };

  // ─── 일반 학습(AI 추천 등) — 문장 만들기 구간 구성 ─────────────────────────────
  // 2026-10-02 QA — 순서: 일반 문제 전부 → 안내("실전 문장으로 학습해봐요") → 문장 만들기
  // 3문제 고정 → (틀린 문제가 있으면 Main.jsx가 맨 끝에 "틀린 문제를 복습해봐요" 안내 + 재출제).
  // 문장 만들기(조립형 3종) 문제는 서버 payload가 있는 단어에만 만들 수 있어(프론트가 조립하지
  // 못한다), 서버가 그 유형을 배정해 준 문제를 앞에서 빼 맨 끝으로 모은다. 3개를 넘으면 무작위
  // 3개만 남기고 나머지는 사지선다로 되돌린다. 3개에 못 미치면 있는 만큼만 낸다(0개면 구간 없음).
  const SENTENCE_PHASE_COUNT = 3;
  // 2026-10-02 — 서버가 일부 item 에 별도 필드 sentence_arrange({question_type, question_payload})를
  // 내려주면(모든 item 의 suggested_question_type 은 일반 콘텐츠) 일반 문제는 그대로 두고, 그 item 들로
  // 만든 문장 만들기 문제만 맨 뒤 구간에 붙인다. 같은 단어가 두 구간에 나오지만 /study/log 는
  // loggedVocaIdsRef(단어당 1회)·오답 무페널티(Main.jsx)로, 진행률은 고유 id Set 으로 센다.
  // isSentenceExtra 표시가 붙은 문제는 Main 이 '통과 처리(진행률)'를 하지 않는다.
  const buildSentenceArrangeQuestions = (words) => {
    const out = [];
    for (const word of words ?? []) {
      const sa = word?.sentenceArrange;
      const type = sa?.question_type;
      const payload = sa?.question_payload;
      // 조립형(payload.arrange) + 예문 직접 입력(fillInTheBlankTyping, payload.typing) 모두 실전 구간 문제다.
      const isTyping = type === 'fillInTheBlankTyping';
      if (!type || !(isTyping ? payload?.typing : (isArrangeQuestionType(type) && payload?.arrange))) continue;
      const plugin = getQuestionType(type);
      if (!plugin?.setupQuestions) continue;
      const stepWord = { ...word, suggestedQuestionType: type, questionPayload: payload };
      const generated = plugin.setupQuestions([stepWord], []);
      if (generated.length > 0) out.push({ ...generated[0], isSentenceExtra: true });
    }
    return out;
  };

  // 실전 구간은 "일반 문제로 이미 배운 단어" 중 몇 개를 다시 내는 자리다(2026-11-30). 서버가 일반 item 의 유일한
  // 문제를 문장 뜻 맞추기(sentenceTranslate)·조립형으로 배정하면, 예전에는 그 문제를 구간으로 옮기기만 해서 그
  // 단어가 일반 학습 없이 실전에 처음 나왔다. 이제 일반 구간에 사지선다를 채우고 실전 문제는 추가 문제
  // (isSentenceExtra — 통과·학습 기록은 일반 구간에서)로 낸다. 실전 총량은 그대로다.
  const composeSentencePhase = (questions, allWords, selectedWords) => {
    const isTranslate = (q) => q.questionType === 'sentenceTranslate';
    const isSentence = (q) => isTranslate(q) || isArrangeQuestionType(q.questionType);
    const toGeneral = (q) => {
      const word = { ...q };
      ['arrange', 'questionType', 'isCorrect', 'userResultIndex', 'options', 'resultIndex'].forEach((k) => { delete word[k]; });
      return buildPlantMcq(word, allWords, isListeningSkipActive() ? mapSkippedQuestionType('multipleChoice') : 'multipleChoice');
    };
    const asExtra = (q) => ({ ...q, isSentenceExtra: true });
    const general = questions.map((q) => (isSentence(q) ? toGeneral(q) : q));
    const translate = questions.filter(isTranslate).map(asExtra);
    const arrangeCap = (cap) => Math.max(1, cap - translate.length);
    const extra = buildSentenceArrangeQuestions(selectedWords);
    const arrange = extra.length > 0
      ? extra
      : questions.filter((q) => isArrangeQuestionType(q.questionType)).map(asExtra);
    // 뜻 맞추기로 이미 나온 단어의 문장 만들기는 뒤로 미룬다(같은 단어 연속 회피).
    const translateIds = new Set(translate.map((q) => String(q.vocaIndexId ?? q.id)));
    const isTranslateWord = (q) => translateIds.has(String(q.vocaIndexId ?? q.id));
    const arranged = [...shuffleArray(arrange.filter((q) => !isTranslateWord(q))), ...shuffleArray(arrange.filter(isTranslateWord))];
    const cap = arrangeCap(extra.length > 0 ? 4 : SENTENCE_PHASE_COUNT);
    const phase = [...translate, ...arranged.slice(0, cap)];
    return phase.length > 0 ? [...general, ...markPhaseStart(phase, 'sentence')] : general;
  };

  // ─── setupTestQuestions ─────────────────────────────────────────────────────
  // 백엔드 /study/recommend로 단어 + 세션을 받아 문제 구성. 응답 형식 오류 시 예외 throw.
  // 반환: { testQuestions, sessionId, composition, compositionStrategy }
  const setupTestQuestions = async (targetMemoryState, vocabularySheetId, count, testType, taskBucket) => {
    // ── plant(새 씨앗 심기) ──────────────────────────────────────────────────
    // "만나기" 단계(usePlantSession → StudyMain)가 GET /study/recommend?mode=plant를
    // 이미 한 번 호출해 5단어 + session_id를 확보해 뒀다. 여기서 또 부르면(오늘 남은 새
    // 씨앗 한도를 두 번 쓰거나, 카드에서 본 단어와 다른 단어가 나올 위험) 두 단계가 서로
    // 다른 단어를 보게 된다 — 같은 단어 목록을 그대로 이어 쓴다.
    if (testType === 'plant' && Array.isArray(state.data?.words) && state.data.words.length > 0) {
      const selectedWords = state.data.words;
      attachStudyHistory(selectedWords, userDictionary);
      let allWords = buildAllWordsPool('all');
      if (allWords.length === 0) allWords = selectedWords;
      // 사전 테스트 → (모든 단어를 모르는 단어로 본) 학습 구간. 학습 구간은 사전 테스트가 끝나면
      // Main.jsx 가 filterPlantTailForSession 으로 걸러 낸다 — 처음 분모가 가장 크고 줄어들기만 한다.
      const pretest = buildPlantPretestQuestions(selectedWords, allWords);
      const learn = buildPlantTestQuestions(selectedWords, allWords);
      if (learn.length > 0 && !learn[0].phaseStart) learn[0] = { ...learn[0], phaseStart: 'plantLearn' };
      const testQuestions = [...pretest, ...learn];
      return {
        testQuestions,
        sessionId: state.data.sessionId ?? null,
        composition: null,
        compositionStrategy: null,
      };
    }

    // ── 글자(문자 학습) ──────────────────────────────────────────────────────
    // 학습장 "글자" 탭(components/script/ScriptFieldBody.jsx)이 GET /script/session으로
    // 이미 이번 줄/복습 대상 글자 + session_id를 받아 뒀다(plant와 같은 자리 — usePlantSession
    // 주석 참고). 여기서 또 부르지 않고 그대로 이어 쓴다. words는 utils/scriptData.js
    // mapScriptSessionItem으로 매핑된 "글자=단어" 모양이다.
    if (testType === 'script' && Array.isArray(state.data?.words) && state.data.words.length > 0) {
      const { script, mode } = state.data;
      // pool(오답 후보) — 칸 하나짜리 세션(글자 1개)을 위해 학습장이 스크립트 전체 목록을
      // 함께 실어 보낸다(components/script/ScriptFieldBody.jsx startSession). 없으면(구버전
      // 캐시 등) words 자신을 풀로 쓰는 기존 동작으로 자동 폴백한다.
      // wordBank/learnedChars — 글자 복습의 조합 단어 문제용(2026-10, 없으면 무의미 조합으로 채움).
      const testQuestions = buildScriptTestQuestions(script, state.data.words, mode, state.data.pool, {
        wordBank: state.data.wordBank,
        learnedChars: state.data.learnedChars,
      });
      return {
        testQuestions,
        sessionId: state.data.sessionId ?? null,
        composition: null,
        compositionStrategy: null,
      };
    }

    // bookIds 변환: "all" → null, 단일 id → [id], 배열 → 그대로
    let bookIds = null;
    if (vocabularySheetId && vocabularySheetId !== 'all') {
      bookIds = Array.isArray(vocabularySheetId) ? vocabularySheetId : [vocabularySheetId];
    }

    // targetMemoryState → targetStates: 백엔드 호환 값 변환
    // 테스트 설정 시트는 농장 작물 단계 키(unlearned/seed/sprout/leaf/carrot)를 보내고 백엔드도
    // 그 다섯 키를 그대로 받는다 — 여기서는 통과시킨다. 아래 레거시 키(shortTerm 등)는 다른
    // 호출부(예전 캐시·재시작 데이터)가 아직 4단계 값을 들고 있을 때를 위한 매핑이다.
    const memoryStateToBackend = {
      unlearned: 'unlearned',
      seed: 'seed',
      sprout: 'sprout',
      leaf: 'leaf',
      carrot: 'carrot',
      [MEMORY_STATES.SHORT_TERM]: 'short',
      [MEMORY_STATES.MEDIUM_TERM]: 'medium',
      [MEMORY_STATES.LONG_TERM]: 'long',
      [MEMORY_STATES.ALL]: 'all',
      all: 'all',
    };
    // targetMemoryState가 null/undefined면 "필터 없음"이므로 빈 배열로 둔다.
    // [null]처럼 원소가 falsy인 배열로 감싸면 join(',')이 ''가 돼 백엔드에 빈 값으로
    // 전송되고, 서버가 이를 "명시적 필터"로 오인해 AI 추천 모드가 꺼진다(보고 참조).
    const targetStatesArr = Array.isArray(targetMemoryState)
      ? targetMemoryState.filter(Boolean)
      : (targetMemoryState ? [targetMemoryState] : []);
    const backendTargetStates = targetStatesArr.map(s => memoryStateToBackend[s] ?? s);

    const selectionType = state.data?.selectionType ?? 'recommended';

    // 설정 시트로 유형을 직접 고른 테스트(AI 추천이 아닌 경우)만 question_types를 실어 보낸다
    // (계약 7절) — 자동 추천(tier) 경로는 절대 보내지 않는다. 보내면 서버가 tier 로직을
    // 완전히 건너뛰어 tier_target/tier_shown이 항상 null로 나오기 때문이다.
    const isRecommendedMode = isRecommendedModeData(state.data);
    const directQuestionTypes = isRecommendedMode
      ? null
      : (Array.isArray(state.data.questionType) ? state.data.questionType : [state.data.questionType])
        .filter((t) => t && getQuestionType(t)); // 삭제된 유형(sentenceMeaning)은 서버에 보내지 않는다

    // 새 단어 학습 분리(2026-09-29) — 이 함수를 부르는 모든 곳(quick·자유 설정 테스트·단어장
    // 상세 테스트)은 항상 복습 전용(mode=review, 심은 단어만)이다. 새 단어는 오직 'plant'
    // 세션(아래 buildPlantTestQuestions 분기)에서만 나온다 — mode 분기를 여기 한 곳에만 두면
    // useQuickReview.jsx/utils/nextStudy.js처럼 이 함수를 호출하는 쪼재는 따로 손댈 필요가 없다.
    const mode = testType === 'plant' ? 'plant' : 'review';

    const res = await getStudyRecommend({
      type: testType,
      count,
      bookIds,
      targetStates: backendTargetStates,
      selection: selectionType,
      taskBucket,
      questionTypes: directQuestionTypes,
      mode,
      force: !!state.data?.force,
    });

    if (res?.code !== 200 || !Array.isArray(res.data?.items)) {
      throw new Error('추천 API 응답 형식 오류');
    }

    const sessionId = res.data.session_id;
    const composition = res.data.composition;
    const compositionStrategy = res.data.composition_strategy ?? null;

    // allWords(오답 선택지용)는 로컬 vocabularySheets에서 구성
    let allWords = buildAllWordsPool(vocabularySheetId);

    // 부패 진단(학습 시안 §6) — 삽으로 다시 심기를 예약한 단어는 이번 학습에서 진단 문제로 만난다.
    // 서버 응답에 진단 표시가 없어(pending_action / pending_targets 미노출) 기기에 적어 둔
    // 예약 id 로 표시한다. 서버가 표시를 내려주면 아래 두 줄만 지우면 된다.
    const pendingReplant = getPendingReplantIds();

    const selectedWords = res.data.items.map(item => mapRecommendItemToWord(item, {
      // 서버가 표시를 내려주면 그쪽이 정본이다(mapRecommendItemToWord가 이미 pending_action도 본다)
      isDiagnosis: pendingReplant.has(String(item.user_voca_id)),
    }));

    // 추천 응답 fsrs 에는 last_review·reps 가 없다 — 사전에서 채워야 "N일 전 학습"이 맞게 나온다
    // (utils/studyHistory.js, 채우지 않으면 새싹 단어도 "첫 학습"으로 보였다).
    attachStudyHistory(selectedWords, userDictionary);

    if (allWords.length === 0) {
      allWords = selectedWords;
    }

    let testQuestions = buildTestQuestions(selectedWords, allWords, vocabularySheetId);
    // AI 추천(유형을 직접 고르지 않은) 학습만 문장 만들기를 맨 끝 구간으로 모은다 —
    // 설정 시트로 유형을 직접 고른 테스트는 사용자가 고른 구성을 그대로 둔다.
    if (isRecommendedMode) {
      testQuestions = composeSentencePhase(testQuestions, allWords, selectedWords);
    }

    return { testQuestions, sessionId, composition, compositionStrategy };
  };

  // 발음(TTS) 준비가 끝난 뒤에 학습 화면을 연다.
  //  - 게이트(대기) 대상: 테스트에서 "자동 재생"되는 단어(발음)만 — 이것만 기다리면 자동재생이 안 끊긴다.
  //  - 서버 배치 생성(prewarm)으로 없는 음성만 만들고, 클라이언트 blob prefetch로 즉시 재생 준비.
  //  - 최대 대기(PREPARE_MAX_WAIT_MS) 초과 시 준비가 덜 됐어도 진입(무한 대기 방지).
  //  - 진입 게이트 이후, 의미·예문 등 나머지 음성은 백그라운드로 계속 캐싱(결과·단어상세 TTS 대비).
  // 문제 수가 많은 테스트(최대 500)에서 음성을 한꺼번에 받지 않게 앞쪽만 데운다(뒤는 문제마다 미리받기).
  const WARM_MAX_QUESTIONS = 50;
  const prepareThenReveal = async (questions) => {
    // 게이트(대기) 대상: 앞쪽 몇 문제의 자동재생 단어만 — 진입을 빠르게 하고 첫 재생을 안정화.
    const gateTexts = collectTestTexts(questions.slice(0, GATE_PRIORITY_QUESTIONS));
    if (gateTexts.length === 0) {
      // 준비할 자동재생 음성이 없으면 곧바로 진입.
      setIsTestQuestionsSetting(false);
      warmTts(collectTestFullTexts(questions.slice(0, WARM_MAX_QUESTIONS))); // 나머지는 백그라운드
      return;
    }

    setPrepareProgress(0);
    setIsPreparingTts(true);
    setIsTestQuestionsSetting(false); // 준비 스플래시로 전환(빈 화면 대신)

    // 생성 청크 단위로 진행률을 세밀하게 올리며 준비.
    const prepare = prepareTtsWithProgress(gateTexts, setPrepareProgress);

    // 최대 대기 초과 시 진입(나머지는 백그라운드 계속 진행)
    await Promise.race([
      prepare.catch(() => {}),
      new Promise((resolve) => setTimeout(resolve, PREPARE_MAX_WAIT_MS)),
    ]);

    setPrepareProgress(1);
    setIsPreparingTts(false);

    // 진입 이후: 의미·예문까지 포함한 전체 음성을 백그라운드로 계속 데운다(결과/단어상세 대비).
    warmTts(collectTestFullTexts(questions.slice(0, WARM_MAX_QUESTIONS)));
    // 복습 예정일 예측(TTS와 별개) — 준비와 무관하게 백그라운드로 진행.
    warmSession(questions);
  };

  // 세션 시작 시 복습 예정일 예측 — 각 문제에 predictedReview 부착(백그라운드).
  // (TTS 사전 캐싱은 prepareThenReveal 게이트에서 처리하므로 여기선 예측만 담당.)
  const warmSession = (questions) => {
    if (!Array.isArray(questions) || questions.length === 0) return;

    // 복습 예정일 예측 — 각 문제(및 cardMatch 내부 단어)에 predictedReview 부착
    const ids = [];
    const pushId = (id) => { if (id != null) ids.push(id); };
    for (const q of questions) {
      pushId(q.vocaIndexId ?? q.id);
      if (Array.isArray(q.words)) q.words.forEach(w => pushId(w.id));
    }
    const uniqueIds = [...new Set(ids)];
    if (uniqueIds.length === 0) return;
    predictReviews(uniqueIds).then(res => {
      const map = res?.data;
      if (!map) return;
      const attach = (obj, id) => {
        const p = map[id] ?? map[String(id)];
        if (p) obj.predictedReview = p;
      };
      for (const q of questions) {
        attach(q, q.vocaIndexId ?? q.id);
        if (Array.isArray(q.words)) q.words.forEach(w => attach(w, w.id));
      }
      setTestQuestions(prev => [...prev]);
    }).catch(() => { /* 예측 실패 시 기존 낙관적 추정으로 폴백 */ });
  };

  // 게스트 맛보기 모드 — 로컬 문제 배열로 실제 UI 재사용 (추천/세션/로깅 없음)
  const isGuestMode = !!state?.guestMode;

  useEffect(() => {
    if (!isGuestMode) return;
    if (isPlacement) {
      // 세션이 없으면(저장소 비움 등) 온보딩 소개 화면으로 돌아가 다시 시작한다.
      const s = placementRef.current;
      const first = s ? skipListeningOf(currentPlacementQuestion(s)) : null;
      if (!first) {
        navigate('/onboarding', { state: { step: 'intro' }, replace: true });
        return;
      }
      savePlacementSession(s);
      setTestQuestions([first]);
      setProgressIndex(0);
      studySessionRef.current = null;
      loggedVocaIdsRef.current = new Set();
      retryCountMapRef.current = new Map();
      passedVocaIdsRef.current = new Set();
      cardRetryEnqueuedRef.current = new Set();
      totalUniqueVocaCountRef.current = plannedProgressUnits();
      setIsTestQuestionsSetting(false);
      // 풀 단어 발음을 미리 데운다(듣기 문제는 어느 단어가 나올지 답에 따라 정해진다).
      warmTts([
        ...collectTestTexts([first]),
        ...(s.pool || []).map((p) => ({ text: p.origin, language: 'en' })),
      ]);
      return;
    }
    const gq = Array.isArray(state.guestQuestions) ? state.guestQuestions : [];
    setTestQuestions(gq);
    setProgressIndex(0);
    studySessionRef.current = null;            // 세션 없음 → 로깅/finish 자동 스킵
    loggedVocaIdsRef.current = new Set();
    retryCountMapRef.current = new Map();
    passedVocaIdsRef.current = new Set();
    cardRetryEnqueuedRef.current = new Set();
    // 진행률 분모: 고유 단어 수 (카드매치 세트는 words 개별 단어를 카운트)
    {
      const uniqueIds = new Set();
      for (const q of gq) {
        if (Array.isArray(q.words)) {
          q.words.forEach((w) => { if (w.id != null) uniqueIds.add(w.id); });
        } else {
          const id = q.vocaIndexId ?? q.id;
          if (id != null) uniqueIds.add(id);
        }
      }
      totalUniqueVocaCountRef.current = uniqueIds.size || gq.length;
    }
    setIsTestQuestionsSetting(false);
    // 게스트 온보딩 TTS 사전 캐싱 — 로그인 경로(warmSession)와 동일하게 문제 단어들을 prefetch.
    // 캐시 미스 단어의 /tts/resolve가 404라 소리가 안 나는 이슈 대응 배선(백엔드가 게스트 온보딩
    // 단어 TTS 생성/허용을 지원해야 실제로 재생됨 — 미지원 시에도 prefetch 자체는 안전한 fire-and-forget).
    warmTts(collectTestTexts(gq));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isGuestMode]);

  useEffect(() => {
    if (isGuestMode) return; // 게스트는 위 전용 이펙트에서 처리
    // 마운트당 1회만 초기화 — 이미 초기화를 마쳤다면 loading 플래그가 다시 토글돼도
    // (백그라운드 복귀로 인한 재조회 포함) 진행 중인 세션 상태를 재조회 결과로 덮어쓰지 않는다.
    if (hasInitializedTestRef.current) return;
    const initializeTest = async () => {
      if (isRecentStudyLoading || isVocabularySheetsLoading) return;
      // 아직 로딩 중이 아니면 지금부터 실제 초기화를 진행한다 — 이 시점부터 "초기화 완료"로
      // 표시해 이후 이 effect가 다시 실행되더라도(아래 dep 배열 참고) 더는 아무 일도 하지 않는다.
      hasInitializedTestRef.current = true;
      // plant·script는 recentStudy를 서버에 쓰지 않고 로컬 상태로만 쓴다(아래 세션 생성 분기
      // 주석). 그래서 지난 세션의 "end"/"learning"이 앱을 끄기 전까지 그대로 남아, 같은 종류의
      // 새 세션을 열면 곧장 지난 결과 화면으로 가거나 지난 문제를 이어 풀었다(2026-09-30
      // 실기기: 글자 연습하기 두 번째 클릭 → 바로 결과 화면). 런처가 새로 받아 온 session_id와
      // 저장된 세션이 다르면 저장분을 무시하고 새로 만든다.
      const isLocalOnlyType = state.testType === 'plant' || state.testType === 'script';
      const isStaleLocalSession = isLocalOnlyType
        && Array.isArray(state.data?.words) && state.data.words.length > 0
        && (recentStudy?.[state.testType]?.session_id ?? null) !== (state.data?.sessionId ?? null);
      ignoreStaleEndRef.current = isStaleLocalSession;
      if (!isStaleLocalSession && recentStudy && recentStudy[state.testType] && recentStudy[state.testType].status === "end") {
        setIsTestQuestionsSetting(false);
        return;
      }
      if (!isStaleLocalSession && recentStudy && recentStudy[state.testType] && recentStudy[state.testType].status === "learning" && recentStudy[state.testType].study_data?.length > 0) {
        // 구세션에 남은 phaseNotice 슬라이드는 구간 첫 문제의 표식으로 바꾸고 progress_index 를 당긴다.
        const normalized = normalizePhaseNotices(recentStudy[state.testType].study_data, recentStudy[state.testType].progress_index);
        const studyData = normalized.questions;
        // cardMatch/cardMatchListening 질문에 words 배열이 없으면 잘못된 캐시 → 재생성.
        // 빈칸 채우기는 문자열 선택지 4개 + 빈칸 문장 + resultIndex 가 있어야 한다
        // (예전 스키마의 exampleText/targetWord 캐시는 여기서 걸러 재생성).
        // 제거된 역방향(fillInTheBlankReverse) 캐시는 플러그인이 없어 렌더할 수 없으므로 재생성.
        const isCacheValid = studyData.every(q => {
          if (q.questionType === 'fillInTheBlankReverse') return false;
          if (['cardMatch', 'cardMatchListening'].includes(q.questionType)) return Array.isArray(q.words);
          if (isFillInTheBlankType(q.questionType)) {
            return Array.isArray(q.options) && q.options.length === 4
              && typeof q.blankText === 'string' && typeof q.resultIndex === 'number';
          }
          // 출제형 4종(조립·타이핑) 캐시 — 조립형은 arrange.bank 배열, 타이핑은
          // typing.answer_text 문자열이 있어야 렌더 가능. 재출제(requeue-easier)로 받은
          // 문제는 이 모양을 그대로 갖고 있어야 새로고침/백그라운드 복귀 후에도 안전하다.
          if (isSentenceQuestionType(q.questionType)) {
            if (q.questionType === 'fillInTheBlankTyping') {
              return typeof q.typing?.answer_text === 'string' && q.typing.answer_text.length > 0;
            }
            if (q.questionType === 'sentenceTranslate') {
              return Array.isArray(q.meaning?.tiles) && q.meaning.tiles.length > 0 && Array.isArray(q.meaning?.accepted);
            }
            return Array.isArray(q.arrange?.bank) && q.arrange.bank.length > 0
              && Array.isArray(q.arrange?.accepted);
          }
          return true;
        });
        if (isCacheValid) {
          // 저장된 문제도 추천 응답 모양이라 학습 이력(last_review 등)이 비어 있다 — 사전에서 채운다.
          attachStudyHistory(studyData, userDictionary);
          setTestQuestions(studyData);
          setProgressIndex(normalized.progressIndex);
          // 재출제 ref 리셋 (복원 시 안전하게 클린 스타트)
          retryCountMapRef.current = new Map();
          cardRetryEnqueuedRef.current = new Set();
          // 고유 단어 수 재계산 + 이미 정답 처리된 고유 단어 복원
          // (버그 수정: 예전엔 passedVocaIdsRef를 무조건 빈 Set으로 리셋해서, 이어하기/
          //  백그라운드 복귀로 재마운트될 때마다 상단 진행 바가 0부터 다시 시작했다.
          //  study_data에 저장된 문제별 isCorrect를 기준으로 진행률 분자를 다시 채운다.)
          //
          // loggedVocaIdsRef도 같은 이유로 무조건 빈 Set으로 리셋하면 안 된다 — 이미 첫 시도가
          // 채점되어 /study/log를 보낸 단어(isCorrect가 true/false로 확정된 단어, null=미응답)까지
          // "안 보낸 것"으로 착각해서, 복원 직후 같은 단어가 다시 채점되는 경로를 타면 /study/log를
          // 중복 전송한다 → 백엔드가 FSRS review()를 두 번 적용해 암기 게이지가 실제보다 과다 상승한다
          // (heyvoca_back/app/routes/study.py: POST /study/log에 세션·단어 단위 멱등 가드가 없어
          //  중복 요청을 그대로 다 반영한다). isCorrect!==null(응답 완료, 정오답 무관)을 "이미 로깅됨"
          // 신호로 재시딩해서 막는다.
          {
            const uniqueIds = new Set();
            const passedIds = new Set();
            const loggedIds = new Set();
            for (const q of studyData) {
              if (Array.isArray(q.words)) {
                q.words.forEach(w => {
                  if (w.id == null) return;
                  uniqueIds.add(w.id);
                  if (w.isCorrect === true) passedIds.add(w.id);
                  if (w.isCorrect !== null && w.isCorrect !== undefined) loggedIds.add(w.id);
                });
              } else {
                const id = q.vocaIndexId ?? q.id;
                if (id == null) continue;
                uniqueIds.add(id);
                if (q.isCorrect === true) passedIds.add(id);
                if (!q.isRetry && q.isCorrect !== null && q.isCorrect !== undefined) loggedIds.add(id);
              }
            }
            totalUniqueVocaCountRef.current = uniqueIds.size || studyData.length;
            passedVocaIdsRef.current = passedIds;
            loggedVocaIdsRef.current = loggedIds;
          }
          // 발음(TTS) 준비 완료까지 준비 화면을 보여준 뒤 학습으로 진입.
          await prepareThenReveal(studyData);
          return;
        }
        // 잘못된 캐시 → else 블록으로 fall-through해서 재생성
      }
      {
        // 학습 기록이 없거나 잘못된 캐시이면 새로운 학습 데이터 생성 후 학습 시작
        try {
          const { testQuestions: tempTestQuestions, sessionId } = await setupTestQuestions(
            state.data.memoryState,
            state.data.vocabularySheetId,
            state.data.count,
            state.testType,
            state.data.taskBucket
          );

          // 재출제 시스템 ref 초기화 (새 세션마다 리셋)
          loggedVocaIdsRef.current = new Set();
          retryCountMapRef.current = new Map();
          passedVocaIdsRef.current = new Set();
          cardRetryEnqueuedRef.current = new Set();

          // 출제 가능한 문제가 0개이면 (예: 빈칸 채우기 단독 선택인데 강조 예문이 없는 경우) 알림 후 복귀
          if (!tempTestQuestions || tempTestQuestions.length === 0) {
            await pushAwaitNewBottomSheet(
              AlertNewBottomSheet,
              // 복습(quick)은 서버가 다음 차례 단어로 폴백하므로 0개면 심은 단어 자체가 없다(QA 3차)
              state.testType === 'quick'
                ? { title: '돌볼 단어가 아직 없어요', subTitle: '새 씨앗을 먼저 심어 보세요' }
                : { title: '출제 가능한 문제가 없어요', subTitle: '다른 유형을 함께 선택해주세요' },
              { isBackdropClickClosable: false, isDragToCloseEnabled: false }
            );
            setIsTestQuestionsSetting(false);
            if (AppHistory.canGoBack()) {
              navigate(-1);
            } else {
              navigate('/home');
            }
            return;
          }

          // 추천 응답의 session_id를 ref에 저장 (정식 세션 ID)
          studySessionRef.current = sessionId ?? null;
          // 결과 화면 "다음 학습"이 같은 설정으로 새 세션을 열 수 있게 적어 둔다
          // (이어하기로 들어온 세션은 navigate state 에 data 가 없다 — utils/nextStudy.js)
          saveStudyConfig(state.testType, state.data);

          // 재출제 시스템: 고유 단어 수 확정 (cardMatch는 words 배열 개별 단어 카운트)
          {
            const uniqueIds = new Set();
            for (const q of tempTestQuestions) {
              if (Array.isArray(q.words)) {
                q.words.forEach(w => { if (w.id != null) uniqueIds.add(w.id); });
              } else {
                const id = q.vocaIndexId ?? q.id;
                if (id != null) uniqueIds.add(id);
              }
            }
            totalUniqueVocaCountRef.current = uniqueIds.size || tempTestQuestions.length;
          }

          // plant(새 씨앗 심기)·script(글자 학습) — 백엔드 RecentStudyType enum에 이 값들이
          // 없어(TEST/EXAM/TODAY/QUICK만 존재) 서버에 그대로 보내면 500이 나 "최근 학습
          // 데이터를 추가하는데 실패했습니다" 네이티브 알림이 뜬다(버그 원인, plant에서 먼저
          // 발견됨). enum에 값을 추가하려면 DB 마이그레이션(ALTER TABLE … MODIFY type
          // ENUM(...))이 필요해 이 작업 범위를 넘어서므로, 둘 다 서버 왕복 없이 로컬 상태로만
          // 이 세션의 진행(단어/글자 단위 진행 판단·"세션 끝" 신호)을 추적한다 — 앱을 완전히
          // 종료하면 이어하기는 안 되고 새로 시작한다.
          if (state.testType === 'plant' || state.testType === 'script') {
            updateRecentStudyState({
              [state.testType]: {
                ...recentStudy[state.testType],
                progress_index: 0,
                status: "learning",
                type: state.testType,
                session_id: state.data?.sessionId ?? null,
                study_data: tempTestQuestions,
                updated_at: new Date().toISOString(),
                created_at: new Date().toISOString(),
              },
            });
            ignoreStaleEndRef.current = false;
          } else {
            await updateRecentStudy(state.testType, {
              ...recentStudy[state.testType],
              progress_index: 0,
              status: "learning",
              type: state.testType,
              study_data: tempTestQuestions,
              updated_at: new Date().toISOString(),
              created_at: new Date().toISOString(),
            });
          }

          setTestQuestions(tempTestQuestions);
          // 발음(TTS) 준비 완료까지 준비 화면을 보여준 뒤 학습으로 진입.
          await prepareThenReveal(tempTestQuestions);
        } catch (e) {
          console.error('[TakeTest] 학습 데이터 초기화 실패:', e);
          await pushAwaitNewBottomSheet(
            AlertNewBottomSheet,
            { title: '학습을 시작할 수 없어요', subTitle: '잠시 후 다시 시도해주세요' },
            { isBackdropClickClosable: false, isDragToCloseEnabled: false }
          );
          setIsTestQuestionsSetting(false);
          if (AppHistory.canGoBack()) {
            navigate(-1);
          } else {
            navigate('/home');
          }
        }
      }
    };

    initializeTest();
  }, [isRecentStudyLoading, isVocabularySheetsLoading]);

  // 학습 종료 확인 및 네비게이션 함수
  const handleStopLearning = async () => {
    // 게스트 첫 학습: 확인 바텀시트 없이 온보딩 소개 화면으로 복귀 —
    // 중간에 그만둔 것이므로 다시 시작할 수 있는 자리로 되돌린다
    if (isGuestMode) {
      clearGuestTrial();
      clearPlacementSession();
      // 수준 맞춤 학습(체험 밭)에서 그만두면 체험 밭 장면으로 — 처음 소개부터 다시 보지 않게
      navigate('/onboarding', { state: { step: 'intro', scene: isPlacement ? 'field' : undefined }, replace: true });
      return;
    }

    // 1. 이미 바텀시트가 열려있는지 확인 (중복 실행 방지)
    if (window.newBottomSheetContext && window.newBottomSheetContext.stack.length > 0) {
      window.newBottomSheetContext.popNewBottomSheet();
      return;
    }

    // 2. 학습 종료 확인 바텀시트 표시
    const ConfirmResult = await pushAwaitNewBottomSheet(
      ConfirmNewBottomSheet,
      {
        title: (
          <>
            학습할 단어가 남아있어요.<br />
            학습을 종료할까요?
          </>
        ),
        btns: {
          confirm: "종료",
          cancel: "취소",
        }
      },
      {
        isBackdropClickClosable: true,
        isDragToCloseEnabled: true
      }
    );

    // 3. 결과 처리
    if (ConfirmResult) {
      if (AppHistory.canGoBack()) {
        navigate(-1);
      } else {
        navigate('/home');
      }
    }
  };

  // 앱 종료 감지 (학습 중에만)
  useEffect(() => {
    let hasPageHideHandled = false;

    const handlePageHide = async () => {
      if (hasPageHideHandled) return;
      hasPageHideHandled = true;
      console.log('학습 중 페이지 숨김 감지');
      await updateVocabularySheetAndRecentStudyData();
      hasPageHideHandled = false;
    };

    const handleVisibilityChange = async () => {
      if (document.visibilityState === 'hidden') {
        if (hasPageHideHandled) return;
        hasPageHideHandled = true;
        console.log('학습 중 앱 백그라운드 전환 감지');
        await updateVocabularySheetAndRecentStudyData();
        hasPageHideHandled = false;
      }
    };

    const handleBeforeUnload = async (event) => {
      if (hasPageHideHandled) return;
      hasPageHideHandled = true;
      console.log('학습 중 앱 종료 감지');
      await updateVocabularySheetAndRecentStudyData();
      hasPageHideHandled = false;
    };


    // 뒤로가기 핸들러 재정의
    const originalOnBackPressed = window.onBackPressed;
    window.onBackPressed = handleStopLearning;

    // 이벤트 리스너 등록
    window.addEventListener('pagehide', handlePageHide);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('beforeunload', handleBeforeUnload);

    // 컴포넌트 언마운트 시 정리
    return () => {
      window.removeEventListener('pagehide', handlePageHide);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('beforeunload', handleBeforeUnload);

      // 원래 뒤로가기 핸들러 복구
      window.onBackPressed = originalOnBackPressed;
    };
  }, []);

  //
  useEffect(() => {
    const handleUpdateAndNavigate = async () => {
      if (ignoreStaleEndRef.current !== false && (state.testType === 'plant' || state.testType === 'script')
        && Array.isArray(state.data?.words) && state.data.words.length > 0
        && (recentStudy?.[state.testType]?.session_id ?? null) !== (state.data?.sessionId ?? null)) return;
      if (recentStudy && recentStudy[state.testType] && recentStudy[state.testType].status === "end") {
        const completeCut = getCompleteCut();
        // 게스트 맛보기 종료 → 서버 동기화 없이 답안만 챙겨 온보딩 보상으로
        if (isGuestMode && isPlacement) {
          // 수준 맞춤 학습 끝 — θ·답 기록(1·2부 첫 시도)을 게스트 데이터에 남기고 결과 화면으로.
          const sum = summarizePlacement(placementRef.current || {});
          // flow·placement 가 '학습 완료' 표시 — utils/guestStorage pendingGuestMigration 이 이걸로 v2 게스트를 알아본다.
          patchGuest({ flow: 'v2', answers: sum.answers, theta: sum.theta, placement: { asked: sum.asked, correct: sum.correct } });
          // 결과는 실제 학습 결과 화면(StudyResult)과 같은 슬라이드 흐름으로(이슈 #25 4차 후속) —
          // 목록은 1부에서 만난 단어마다 한 줄(첫 시도 정오답, 세션에서 만든다 — 새로고침해도 빠지지 않게),
          // 밭 성장 슬라이드·작물 그림은 체험 밭 가상 작물의 학습 전/후(field)로 그린다.
          const ses = placementRef.current || {};
          const p1 = resultWordsPlacement(ses);
          const field = { words: fieldWords(ses), start: fieldWords(ses, { start: true }) };
          clearPlacementSession();
          await completeCut.promise;
          navigate('/take-test/result', {
            state: {
              testQuestions: p1,
              testType: state.testType,
              guestMode: true,
              placement: { theta: sum.theta, asked: sum.asked, correct: sum.correct, field },
            },
            replace: true,
          });
          return;
        }
        if (isGuestMode) {
          /*
            단어별 **마지막** 정오답을 보낸다.

            예전에는 `if (q.isRetry) return;` 으로 재출제를 통째로 빼고 첫 시도만 보냈다.
            그러면 틀렸다가 맞힌 단어가 `correct: false` 로 가서 가입 시 심기지 않는데,
            정작 온보딩은 "맞힐 때까지 뒤에서 다시 물어봐요"라고 약속하고
            결과 화면은 "14개를 씨앗으로 심었어요"라고 센다 — 셋이 서로 어긋났다.
            맞힐 때까지 물어보는 화면이라면 맞힌 것으로 보내는 게 맞다.

            (정규 학습의 재출제는 여전히 성장으로 치지 않는다. 그쪽은 서버가 세션 로그로
             독립 회상 여부를 판정한다 — 기획 5.2. 여기는 로그가 없는 맛보기 구간이다.)
          */
          const byId = new Map();
          const putAns = (id, correct) => {
            if (id == null || correct == null) return;   // 아직 안 푼 문항은 덮지 않는다
            byId.set(id, !!correct);
          };
          testQuestions.forEach((q) => {
            if (Array.isArray(q.words)) {
              // 카드매치 세트 — 단어별 정오답
              q.words.forEach((w) => putAns(w.vocaIndexId ?? w.id, w.isCorrect));
            } else {
              putAns(q.vocaIndexId ?? q.id, q.isCorrect);
            }
          });
          const answers = [...byId].map(([voca_id, correct]) => ({ voca_id, correct }));
          patchGuest({ answers });   // 가입 후 migrate가 읽음
          clearGuestTrial();
          // 결과는 실제 StudyResult 화면을 그대로 재사용 (재출제 제외, 고유 단어 기준)
          const seenIds = new Set();
          const resultQuestions = testQuestions.filter((q) => {
            if (q.isRetry) return false;
            if (Array.isArray(q.words)) return true;
            const id = q.vocaIndexId ?? q.id;
            if (seenIds.has(id)) return false;
            seenIds.add(id);
            return true;
          });
          await completeCut.promise;
          navigate('/take-test/result', {
            state: { testQuestions: resultQuestions, testType: state.testType, guestMode: true },
            replace: true,
          });
          return;
        }
        // plant(새 씨앗 심기)·script(글자 학습) — 문제마다 /study/log를 보내지 않았다(Main.jsx isMultiStepMode). 세션이
        // 끝난 지금, 단어당 1회씩 일괄 전송한다. isCorrect = 그 단어가 세션 안 모든 문제를
        // 첫 시도에 맞혔는지(plantAttemptsRef가 Main.jsx에서 이미 AND로 접어 둔 값).
        // 중간 이탈(status !== 'end')이면 이 분기 자체를 안 타므로 아무것도 기록되지 않는다.
        if ((state.testType === 'plant' || state.testType === 'script') && studySessionRef?.current && plantAttemptsRef.current.size > 0) {
          // plant 는 단어의 1차 문제를 다 끝낸 순간 Main.jsx 가 이미 단어당 1회 전송했다(loggedVocaIdsRef 표시) —
          // 여기서는 아직 안 보낸 단어(전송 실패·복원 등)와 script 만 보낸다.
          const entries = [...plantAttemptsRef.current.entries()]
            .filter(([vocaId]) => !(state.testType === 'plant' && loggedVocaIdsRef.current.has(vocaId)));
          const results = await Promise.allSettled(entries.map(([vocaId, wasCorrect]) => {
            // wordIntro(①만나기)는 채점 없는 슬라이드라 questionType이 그 값이면 안 된다 —
            // 단어 블록의 첫 항목이 항상 wordIntro이므로, 이걸 빼지 않으면 find()가 그것부터
            // 찾아 서버에 잘못된 question_type을 보낸다.
            const q = testQuestions.find(qq => (qq.vocaIndexId ?? qq.id) === vocaId && !qq.isRetry && !isNoGradeQuestionType(qq.questionType));
            // 예문 hash(FRESH_SENTENCE_CONTRACT §4·5) — plant만, 이 단어 블록의 **마지막**
            // 문장 유형(fillInTheBlank 포함) 문제에 쓰인 예문을 보낸다(script는 해당 없음).
            const exampleHash = state.testType === 'plant'
              ? [...testQuestions].reverse().find(qq => (
                  (qq.vocaIndexId ?? qq.id) === vocaId
                  && !qq.isRetry
                  && (isFillInTheBlankType(qq.questionType) || isSentenceQuestionType(qq.questionType))
                  && qq.exampleHash
                ))?.exampleHash ?? null
              : null;
            return logStudyQuestion({
              session_id: studySessionRef.current,
              user_voca_id: vocaId,
              user_voca_book_id: q?.vocabularySheetId ?? null,
              question_type: q?.questionType ?? 'multipleChoice',
              was_correct: state.testType === 'plant' ? true : wasCorrect, // plant 는 서버가 항상 정답 처리
              // 글자는 1글자라 서버 기대 시간(1.5s+0.12s×글자수+0.2s×난이도, ratings.py)이 1.6~3.6s다.
              // 5s를 보내면 새 글자·배운 글자 모두 늘 Hard로 깎인다(2026-09-30 prod あ: rating 2,
              // 12XP) — 전부 첫 시도에 맞힌 글자는 Good 이상이 되도록 1.2s로 보낸다.
              time_taken_ms: state.testType === 'script' ? 1200 : 5000,
              client_now: new Date().toISOString(),
              ...(exampleHash ? { example_hash: exampleHash } : {}),
            }).then((logRes) => ({ vocaId, logRes }));
          }));
          for (const r of results) {
            if (r.status !== 'fulfilled') continue;
            const { vocaId, logRes } = r.value;
            const fsrs = logRes?.data?.fsrs;
            if (!fsrs) continue;
            // 결과 목록 "다음 복습 예정일"용 — 방금 받은 정본 fsrs로 채운다(고유 단어당
            // 첫 등장 문제 하나에만 적어도 결과 화면 dedup 로직이 그 항목을 쓴다). wordIntro는
            // 결과 화면에서 제외되는 슬라이드라 여기 붙이면 화면에 안 보이므로 제외한다.
            const idx = testQuestions.findIndex(qq => (qq.vocaIndexId ?? qq.id) === vocaId && !qq.isRetry && !isNoGradeQuestionType(qq.questionType));
            if (idx !== -1) testQuestions[idx].fsrs = fsrs;
          }
        }

        let finishStudyP = Promise.resolve();
        // 학습 세션 종료 (fire-and-forget)
        if (studySessionRef?.current) {
          finishStudyP = finishStudySession(studySessionRef.current)
            .catch(e => console.warn('[FSRS] finishStudySession 실패:', e));
        }
        // 입문 퀘스트(이슈 #25 2차) — 학습 화면의 프론트 신호는 focus_study(집중 반복 듣기)와
        // free_test(자유 설정 테스트: 단어장 고르기 'exam'·학습하기 화면 'test').
        // plant_seed(심기)·care_farm(복습)은 서버가 학습 저장 시점에 감지하고, 결과 화면을
        // 벗어날 때 OnboardingMissionRewardWatcher 가 refreshUnlock 으로 반영·보상 연출한다.
        // 게스트/맛보기(today)는 위에서 이미 return됨.
        if (state.testType === 'study') {
          completeMission('focus_study');
        } else if (state.testType === 'exam' || state.testType === 'test') {
          completeMission('free_test');
        }
        await updateVocabularySheetAndRecentStudyData();
        // 글자 "배우기"(learn·practice)는 결과 화면 없이 바로 마친다(2026-10-25 QA 4차) — 새 글자를
        // 반복해 익히는 세션이라 정오답 집계가 의미 없다. 기록(/study/log·세션 종료)은 위에서 이미 끝났고,
        // 돌아가는 곳은 결과 화면 '마치기'(StudyResult onClickEndStudy)와 같은 학습장 '글자' 탭. 복습은 결과 화면 유지.
        if (state.testType === 'script' && (state.data?.mode === 'learn' || state.data?.mode === 'practice')) {
          await completeCut.promise;
          navigate('/vocabulary-sheets', { state: { tab: 'script' }, replace: true });
          return;
        }
        // 결과 화면: 재출제 문제(isRetry=true)는 제외하고 고유 단어 기준 첫 시도만 전달
        // (재출제로 맞춘 걸 정답으로 뒤집지 않기 위해 첫 등장 순서 기준). plant의 ①만나기
        // (wordIntro)·글자 학습의 ①만나기(scriptIntro)는 채점이 없는 슬라이드라 먼저
        // 제외한다(NO_GRADE_QUESTION_TYPES) — 안 그러면 단어/글자당 첫 등장이 항상 그
        // 슬라이드라 seenIds에 먼저 찍히고, 실제 채점된 단계(사지선다 등)가 "이미 본 단어"로
        // 걸러져 결과 목록에서 통째로 빠진다. 글자는 같은 글자가 여러 유형(scriptSeePick/
        // scriptListenPick/scriptTrace)으로 반복 등장하므로 여기서도 첫 등장 하나만 남는다.
        const seenIds = new Set();
        const resultQuestions = testQuestions.filter(q => {
          if (q.isRetry) return false; // 재출제 문제 제외
          // 심기 사전 테스트 — 아는 단어로 바로 심은 철자 문제만 남긴다(그 단어의 유일한 문제)
          if (q.plantPretest && !(q.plantPretest === PRETEST_SPELL && q.pretestClass === KNOWN)) return false;
          if (isNoGradeQuestionType(q.questionType)) return false; // 채점 없는 슬라이드 제외
          // cardMatch 세트는 words 기준 중복 없으면 포함
          if (Array.isArray(q.words)) return true;
          const id = q.vocaIndexId ?? q.id;
          if (seenIds.has(id)) return false;
          seenIds.add(id);
          return true;
        });
        // 결과 화면이 곧 읽을 세션 요약을 컷 동안 미리 받아 둔다(세션 종료 처리 뒤 — 순서는 예전과 같다).
        // 컷을 기다리는 쪽(navigate)은 이 선조회를 기다리지 않는다.
        if (studySessionRef?.current) {
          const sid = studySessionRef.current;
          finishStudyP.then(() => prefetchSessionFarmSummary(sid));
        }
        await completeCut.promise;
        navigate("/take-test/result", {
          state: {
            testQuestions: resultQuestions,
            testType: state.testType,
            // 농장 세션 요약(/farm/session-summary) 조회에 필요 — 결과 화면이 이 값으로 조회한다
            sessionId: studySessionRef?.current ?? null,
            // "다음 학습"(같은 종류의 새 세션)을 만들 설정 — 이어하기 세션은 기기에 적어 둔 값
            studyConfig: state.data ?? loadStudyConfig(state.testType),
          },
          replace: true,
        });
      }
    };
    handleUpdateAndNavigate();
    // eslint-disable-next-line
  }, [recentStudy]);

  // React Compiler가 자동으로 useCallback 처리
  const updateVocabularySheetAndRecentStudyData = async () => {
    try {
      // 0. 진행 중인 /study/log 응답을 모두 기다림 — 서버 fsrs 가 반영되어야 다음 fetch 가 의미 있음
      if (pendingLogPromisesRef.current.length > 0) {
        await Promise.allSettled(pendingLogPromisesRef.current);
        pendingLogPromisesRef.current = [];
      }

      // 1. 단어장 메타데이터 업데이트
      if (pendingUpdateSheetIds.size > 0) {
        const sheetIds = Array.from(pendingUpdateSheetIds);
        pendingUpdateSheetIds.clear();
        await Promise.all(sheetIds.map(async sheetId => {
          await updateVocabularySheetServer(sheetId);
        }));
      }

      // 2. 학습 기록(RecentStudy) 업데이트 — plant(새 씨앗 심기)·script(글자 학습)는 서버에
      // 쓰지 않는다. 백엔드 RecentStudyType enum에 이 값들이 없어(TEST/EXAM/TODAY/QUICK만
      // 존재) 그대로 보내면 500이 나 "최근 학습 데이터를 추가하는데 실패했습니다" 네이티브
      // 알림이 뜬다(아래 세션 생성 시점의 같은 분기 주석 참고). 둘 다 recentStudy를 세션 중
      // 로컬 상태로만 쓰고(단어/글자 단위 진행 판단용) 서버에는 절대 쓰지 않는다 — 앱을
      // 완전히 종료하면 이어하기는 안 되고 새로 시작한다(기획 확인, 보고 참고).
      if (state.testType !== 'plant' && state.testType !== 'script') {
        await updateRecentStudyServer(state.testType);
      }

      // 3. 최신 단어장 데이터 다시 가져오기
      await fetchVocabularySheets();

    } catch (error) {
      console.error('Error updating study data:', error);
    }
  };

  if (isTestQuestionsSetting || isPreparingTts) {
    // 게스트 맛보기는 기존처럼 빈 화면으로 빠르게 진입(준비 스플래시 미사용).
    if (isGuestMode) return null;
    // 로그인 학습: 로그인 스플래시와 동일한 프로그래스 화면으로 준비 상태를 보여준다.
    // 상황에 무관한 범용 문구 사용(발음/데이터 등 단계 노출 안 함).
    const message = '학습을 준비하는 중';
    const prog = isPreparingTts ? prepareProgress : 0.06;
    return <ProgressSplash progress={prog} message={message} />;
  } else {
    if (recentStudy[state.testType]?.status === "end" && ignoreStaleEndRef.current !== true) {
      // 학습 종료 → 결과 페이지로 navigate 진행 중. 빈 화면 대신 '학습 완료' 한 컷(탭하면 건너뜀)을 보여준다.
      // 결과 데이터 준비는 이 컷 동안 병렬로 진행된다(handleUpdateAndNavigate).
      if (ignoreStaleEndRef.current !== false && (state?.testType === 'plant' || state?.testType === 'script')) return null;
      return (
        <CompleteCut
          label={state?.testType === 'plant' ? '심기 완료' : '학습 완료'}
          onDone={() => completeCutRef.current?.skip()}
        />
      );
    }

    return (
      <div>
        <div style={{ paddingTop: 'var(--status-bar-height)' }}></div>
        <Header
          testType={state?.testType ? state.testType : recentStudy[state.testType]?.type}
          onBackClick={handleStopLearning}
          /* 학습 시안 §6 — 부패 진단은 헤더가 "알맞은 뜻을 선택하세요"가 아니라
             "다시 심기 진단"이다. 이 화면이 일반 학습과 다르다는 첫 신호다. */
          questionType={
            testQuestions[progressIndex]?.isDiagnosis
              ? 'multipleChoiceDiagnosis'
              : testQuestions[progressIndex]?.questionType
          }
          reportQuestions={isGuestMode ? null : testQuestions}
          reportIndex={progressIndex}
        />
        <Main
          testQuestions={testQuestions}
          setTestQuestions={setTestQuestions}
          progressIndex={progressIndex}
          setProgressIndex={setProgressIndex}
          setPendingUpdateSheetIds={setPendingUpdateSheetIds}
          setPendingUpdateWords={setPendingUpdateWords}
          testType={state?.testType ? state.testType : recentStudy[state.testType]?.type}
          studySessionRef={studySessionRef}
          pendingLogPromisesRef={pendingLogPromisesRef}
          loggedVocaIdsRef={loggedVocaIdsRef}
          retryCountMapRef={retryCountMapRef}
          passedVocaIdsRef={passedVocaIdsRef}
          totalUniqueVocaCountRef={totalUniqueVocaCountRef}
          cardRetryEnqueuedRef={cardRetryEnqueuedRef}
          guestMode={isGuestMode}
          plantAttemptsRef={plantAttemptsRef}
          plantTailFilter={state?.testType === 'plant' ? filterPlantTailForSession : undefined}
          questionSupplier={isPlacement ? placementSupplier : undefined}
          virtualFarm={isPlacement ? placementVirtualFarm : undefined}
          progressOf={isPlacement ? (q) => placementProgressOf(placementRef.current, q) : undefined}
        />
      </div>
    );
  }

};

export default TakeTest; 