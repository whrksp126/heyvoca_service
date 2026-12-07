import { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { Check, X, CheckCircle, XCircle, Lightbulb } from '@phosphor-icons/react';
import { FarmResultBar } from '../../../components/farm/FarmStatusBar';
import StudyTimingTag from '../../../components/farm/StudyTimingTag';
import LiftAboveBar from '../../../components/common/LiftAboveBar';
import WordInfoBubble from '../../../components/common/WordInfoBubble';
import ResultMark from '../../../components/common/ResultMark';
import { getWordInfoApi } from '../../../api/search';
import { feel, pickVariant, SPRING, ShineSweep } from '../../../lib/feel';
import { getTextSound, stripHtmlTags } from '../../../utils/common';
import { useStudyAdvanceGate } from '../../../hooks/useStudyAdvanceGate';
import { getMemoryStateKeyByStability } from '../../../components/common/MemoryStateChangeBadge';
import { useResumeReplayKey } from '../../../hooks/useResumeReplayKey';
import { useKoreanWordLookup } from '../../../hooks/useKoreanWordLookup';
import { tokenizeKoreanParts } from '../../../utils/koreanTokenize';
import { wordLang, isJa, readingSpeech } from '../../../utils/lang';
import { renderHighlightedText } from '../highlightMarker';
import { toKana } from 'wanakana';
import { gradeTypingAnswer } from './typoTolerance';
import SpeakerArt from '../../../components/common/SpeakerArt';
import GiveUpButton from '../../../components/common/GiveUpButton';
import CardSpeakerButton from '../../../components/common/CardSpeakerButton';
import { fitTextClass } from '../../../utils/fitText';

/*
  빈칸 예문(before/after) 탭 가능한 단어 토큰화 — en/ja 공통. fillInTheBlank의 tokenizeWords와
  달리 이 문제 유형은 reading_tokens(후리가나)가 payload에 없어 띄어쓰기 대신 유니코드 문자
  범주(letter/number)로 단어 조각을 묶는다 — 가나·한자도 그대로 한 토큰으로 잡혀 en/ja 모두
  별도 분기 없이 동작한다. 공백·구두점은 'text'로 그대로 보존해 원문 줄바꿈이 그대로다.
*/
/*
  비슷한 뜻 힌트에서 미리 채워 줄 앞 글자 수 — 짧으면 1글자, 길면 몇 글자 더(공백 제외 글자 수 기준).
*/
const synonymHintRevealCount = (chars) => {
  const n = chars.filter((c) => !/\s/.test(c)).length;
  if (n >= 10) return 3;
  if (n >= 7) return 2;
  return 1;
};
// 'employed', 'em' → 'em______' 형태 — 공백(구동사)은 그대로 두고 나머지 글자는 밑줄.
const synonymHintPattern = (answerText, prefix) => {
  const chars = Array.from(String(answerText ?? '').trim());
  const shown = Array.from(prefix ?? '').length;
  return chars.map((c, i) => (/\s/.test(c) ? ' ' : (i < shown ? c : '_'))).join('');
};

const WORD_RUN_RE = /[\p{L}\p{N}''']+/gu;
const tokenizeBlankWords = (text) => {
  if (!text) return [];
  const tokens = [];
  let last = 0;
  for (const m of text.matchAll(WORD_RUN_RE)) {
    if (m.index > last) tokens.push({ type: 'text', text: text.slice(last, m.index) });
    tokens.push({ type: 'word', text: m[0], clean: m[0] });
    last = m.index + m[0].length;
  }
  if (last < text.length) tokens.push({ type: 'text', text: text.slice(last) });
  return tokens;
};

/*
  빈칸 직접 입력(fillInTheBlankTyping) — 계약: SENTENCE_QUESTIONS_CONTRACT.md 3-2절.
  화면 규격은 기존 빈칸 채우기(fillInTheBlank)와 같다 — 위 한국어 카드, 아래 영어 빈칸 카드.
  다른 점은 선택지 4개 대신 빈칸 pill 자리가 직접 입력 칸이 되고, 확인 버튼으로 채점한다.

  blank_text는 fillInTheBlank(<strong>)와 달리 이미 태그 없는 평문 + "____"(밑줄 2개 이상)
  마커다 — 서버가 정답을 감추기 위해 미리 지운 자리라 별도 파싱이 필요 없다.
*/
const BLANK_MARKER_RE = /_{2,}/;
const splitAtBlankMarker = (text) => {
  if (!text) return { before: '', after: '' };
  const m = text.match(BLANK_MARKER_RE);
  if (!m) return { before: text, after: '' };
  return { before: text.slice(0, m.index), after: text.slice(m.index + m[0].length) };
};

const FillInTheBlankTypingQuestion = ({ question, onComplete, onCardMatched, farmByWordId }) => {
  const [value, setValue] = useState('');
  const [isAnswered, setIsAnswered] = useState(false);
  const [isCorrect, setIsCorrect] = useState(null);
  const [isPerfect, setIsPerfect] = useState(false); // 한 번에(오타 없이) 맞힘 → '완벽해요'
  const [gradeInfo, setGradeInfo] = useState(null); // { typo, variant, reason }
  /*
    비슷한 뜻 힌트(이슈 #25 9차) — 첫 시도에서 비슷한 뜻의 다른 단어(reason:'synonym')를 쓰면
    바로 오답 처리하지 않고 정답 앞 글자를 칸에 채워 한 번 더 풀게 한다. 두 번째에 맞히면
    정답이되 hintUsed:1 로 보내 서버가 FSRS 를 Hard(어렵게 맞힘)로 기록한다(spellingFill 과 같은 경로).
    두 번째도 틀리면 그때 오답. 이 문제 유형 한정 — 공용 채점(typoTolerance)은 그대로다.
  */
  const [synonymHint, setSynonymHint] = useState(null); // { prefix, length, tried } | null
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speakingTarget, setSpeakingTarget] = useState(null); // 'shown' | 'answer' | 'lookup' | null
  /*
    단어 말풍선(사전 조회) 상태 — fillInTheBlank와 동일 패턴. 아래 카드(영어/일본어 빈칸 예문)
    단어 탭 전용. 위 카드(한국어) 어절 탭은 useKoreanWordLookup(koLookup)이 별도로 맡는다.
  */
  const [lookup, setLookup] = useState(null);
  const lookupReqRef = useRef(0);
  const koLookup = useKoreanWordLookup();

  const inputRef = useRef(null);
  // 입력 칸 폭을 실제 입력 글자 폭에 맞추기 위한 숨김 미러 span 측정값(px).
  // size 속성(문자 수 기반 근사치)은 한글/볼드 폰트에서 실제 폭과 크게 어긋나
  // 칸이 글자보다 훨씬 넓어 보이는 문제가 있었다(2026-09-29).
  const measureRef = useRef(null);
  const [inputWidth, setInputWidth] = useState(null);
  const startTimeRef = useRef(Date.now());
  const resumeReplayKey = useResumeReplayKey();
  const reducedMotion = useReducedMotion();
  const advanceGate = useStudyAdvanceGate();
  const wordTtsActiveRef = useRef(false);
  const speakGenRef = useRef(0);
  const onCompleteRef = useRef(onComplete);
  useEffect(() => { onCompleteRef.current = onComplete; });
  // 채점 후 "다음" 버튼을 누를 때 진행할 콜백(2026-09-29) — 출력형 문제는 자동으로 안 넘어가고
  // 사용자가 직접 눌러야 진행한다.
  const nextRef = useRef(null);

  const prevStateKeyRef = useRef(
    getMemoryStateKeyByStability(question.fsrs?.stability ?? 0, question.fsrs?.state ?? null)
  );

  const typing = question.typing ?? {};
  const {
    blank_text: blankText = '',
    answer_text: answerText = '',
    answer_reading: answerReading = '',
    base_form: baseForm = '',
    ko = '',
    blocked_typos: blockedTypos = [],
    near_synonyms: nearSynonyms = [],
  } = typing;
  const blankLang = wordLang(question);
  const jaBlank = isJa(blankLang);
  // 일본어 + 읽기(히라가나)가 내려온 문제 — 히라가나로 쓰게 하고 읽기로 채점한다. 읽기가 없는 구 payload 는 기존 동작.
  const jaReading = jaBlank && typeof answerReading === 'string' && answerReading.trim().length > 0;
  // 로마자 → 히라가나 자동 변환 상태: IME 조합 중에는 건드리지 않고, 변환 뒤 커서 위치를 복원한다.
  const composingRef = useRef(false);
  const caretRef = useRef(null);
  const { before, after } = splitAtBlankMarker(blankText);
  const beforeTokens = tokenizeBlankWords(before);
  const afterTokens = tokenizeBlankWords(after);
  // 정답 칸(입력/결과 pill)도 채점 후에는 탭 가능하다 — 입력값을 그대로 조회 대상으로 쓴다.
  const answerClean = value.trim();

  const farm = isAnswered ? (farmByWordId?.[question.id] ?? null) : null;

  const speak = async (text, lang, target = null) => {
    if (!text) return;
    const gen = ++speakGenRef.current;
    if (wordTtsActiveRef.current) {
      wordTtsActiveRef.current = false;
      advanceGate.ttsEnd();
    }
    setIsSpeaking(true);
    setSpeakingTarget(target);
    if (target === 'answer') {
      wordTtsActiveRef.current = true;
      advanceGate.ttsBegin();
    }
    try {
      await getTextSound(text, lang);
    } finally {
      if (gen === speakGenRef.current) setIsSpeaking(false);
      if (target === 'answer' && gen === speakGenRef.current) {
        wordTtsActiveRef.current = false;
        advanceGate.ttsEnd();
      }
    }
  };

  const speakShown = () => speak(stripHtmlTags(ko), 'ko', 'shown');
  // 채점 후 농장 상태 바 옆 스피커 — 빈칸을 정답으로 채운 예문 전체(외국어). 전환 게이트는 'answer' 만 붙잡는다.
  const speakFull = () => speak(stripHtmlTags(`${before}${answerText}${after}`), blankLang, 'full');

  useEffect(() => {
    speakShown();
    // 입력 화면이 뜨자마자 키보드가 바로 올라오면 스크롤/레이아웃이 급변해 등장 애니메이션이
    // 튀어 보인다 — 다음 프레임에 포커스한다(FillInTheBlankTyping 전용, 다른 유형엔 없음).
    const t = setTimeout(() => inputRef.current?.focus(), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => () => {
    speakGenRef.current += 1;
  }, []);

  // 로마자 → 히라가나로 값이 바뀐 직후 커서를 원래 자리(변환 뒤 기준)로 되돌린다.
  useLayoutEffect(() => {
    const pos = caretRef.current;
    if (pos == null) return;
    caretRef.current = null;
    const el = inputRef.current;
    if (el && document.activeElement === el) {
      try { el.setSelectionRange(pos, pos); } catch (_) { /* noop */ }
    }
  }, [value]);

  const closeLookup = () => {
    lookupReqRef.current += 1;
    setLookup((prev) => (prev ? null : prev));
  };

  /*
    아래 카드(영어/일본어 빈칸 예문) 단어 탭 — fillInTheBlank의 handleWordTap과 동일 패턴.
    입력 칸(빈칸 자리)·문장부호는 tokenizeBlankWords가 애초에 'word' 토큰으로 만들지 않으므로
    여기서는 별도 제외 처리가 필요 없다. 채점 후에는 정답 pill(answer-*)도 같은 핸들러를 탄다.
  */
  const handleWordTap = (e, key, cleanWord) => {
    e.stopPropagation();
    if (!cleanWord) return;
    if (lookup?.key === key) {
      closeLookup();
      return;
    }
    const wordEl = e.currentTarget;
    if (!wordEl) return;
    const wordRect = wordEl.getBoundingClientRect();
    const anchor = {
      top: wordRect.top,
      left: wordRect.left,
      width: wordRect.width,
      height: wordRect.height,
    };

    feel('tap');
    speak(cleanWord, blankLang, 'lookup');

    const reqId = ++lookupReqRef.current;
    setLookup({ key, word: cleanWord, anchor, status: 'loading', info: null });
    getWordInfoApi(cleanWord)
      .then((info) => {
        if (reqId !== lookupReqRef.current) return;
        setLookup((prev) => (prev && prev.key === key
          ? { ...prev, status: info ? 'found' : 'notFound', info }
          : prev));
      })
      .catch(() => {
        if (reqId !== lookupReqRef.current) return;
        setLookup((prev) => (prev && prev.key === key ? { ...prev, status: 'error' } : prev));
      });
  };

  // 말풍선 닫기 — 바깥 탭·스크롤(fillInTheBlank와 동일 규칙).
  useEffect(() => {
    if (!lookup) return undefined;
    const onPointerDown = (e) => {
      const t = e.target;
      if (!(t instanceof Element)) { closeLookup(); return; }
      if (t.closest('[data-word-info-bubble]')) return;
      if (t.closest('[data-lookup-word]')) return;
      closeLookup();
    };
    const onScroll = () => closeLookup();
    document.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('scroll', onScroll, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lookup?.key]);

  /*
    탭 가능한 단어 토큰 렌더 — 공백/구두점은 평문, 단어는 인라인 버튼(fillInTheBlank와 동일 규격).
  */
  const renderWordTokens = (tokens, area) => tokens.map((tok, i) => {
    const key = `${area}-${i}`;
    if (tok.type !== 'word') return <span key={key}>{tok.text}</span>;
    const active = lookup?.key === key;
    return (
      <button
        key={key}
        type="button"
        data-lookup-word
        aria-label={`${tok.clean} 뜻 보기`}
        aria-expanded={active}
        className={`
          inline font-[inherit] text-[inherit] leading-[inherit] text-left align-baseline
          rounded-[4px] px-[1px]
          focus:outline-none
          transition-colors duration-150
          ${active
            ? 'underline decoration-dotted decoration-2 underline-offset-[6px] decoration-layout-gray-300 bg-primary-main-50 dark:bg-primary-main-dark'
            : ''}
        `}
        onClick={(e) => handleWordTap(e, key, tok.clean)}
      >
        {tok.text}
      </button>
    );
  });

  /*
    위 카드(한국어 예문) 어절 탭 렌더 — fillInTheBlank와 동일 패턴 + 정답 유출 방지 규칙 추가:
    강조된 목표 어절(tok.hl)은 **채점 전에는 탭 비활성**(정답을 알려주는 셈이 되므로) — 채점 후엔
    다른 어절과 동일하게 조회 가능해진다.
  */
  const shownKoTokens = tokenizeKoreanParts(renderHighlightedText(ko) ?? []);
  const renderShownKoreanTokens = () => shownKoTokens.map((tok, i) => {
    if (tok.type !== 'word' || (tok.hl && !isAnswered)) {
      return <span key={i} className={tok.hl ? 'text-primary-main-600 font-[700]' : undefined}>{tok.text}</span>;
    }
    const key = `ko-${i}`;
    const active = koLookup.lookup?.key === key;
    return (
      <span
        key={i}
        role="button"
        tabIndex={0}
        data-ko-lookup-word
        aria-label={`${tok.clean} 뜻 보기`}
        aria-expanded={active}
        className={`
          inline cursor-pointer rounded-[4px] px-[1px]
          transition-colors duration-150
          ${tok.hl ? 'text-primary-main-600 font-[700]' : ''}
          ${active ? 'underline decoration-dotted decoration-2 underline-offset-[6px] decoration-layout-gray-300 bg-layout-white/70 dark:bg-layout-black/25' : ''}
        `}
        onClick={(e) => koLookup.handleTap(e, key, tok.clean)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); koLookup.handleTap(e, key, tok.clean); }
        }}
      >
        {tok.text}
      </span>
    );
  });

  // 값이 바뀔 때마다(IME 조합 중 포함) 미러 span의 실제 렌더 폭을 읽어 입력 칸 폭에 반영.
  // 좌우 패딩 약 12px을 더한다 — 최소 폭은 아래 pill(min-w-[84px])이, 최대 폭은
  // input의 max-w-[calc(var(--app-w)*50/100)](앱 열 폭의 절반)이 각각 그대로 보장한다.
  useLayoutEffect(() => {
    if (measureRef.current) {
      setInputWidth(measureRef.current.offsetWidth + 12);
    }
  }, [value]);

  const handleCardClick = () => {
    feel('tap');
    speakShown();
  };

  // giveUp — '모르겠어요': 입력과 무관하게 즉시 오답(같은 채점 경로) + 정답 공개.
  const handleSubmit = (e, giveUp = false) => {
    e?.preventDefault?.();
    if (isAnswered || (!giveUp && !value.trim())) return;

    closeLookup(); // 채점 순간 말풍선은 닫힌다(O/X 와 겹치지 않게, fillInTheBlank와 동일 규칙)
    koLookup.closeLookup();

    // 일본어는 칸에 남은 로마자(끝의 n 등)를 마저 히라가나로 바꿔 채점한다.
    const submitted = jaReading ? toKana(value) : value;
    if (submitted !== value) setValue(submitted);
    const grade = giveUp
      ? { isCorrect: false, typo: false, variant: null, reason: 'giveUp' }
      : gradeTypingAnswer(submitted, { answerText, answerReading: jaReading ? answerReading : '', baseForm, blockedTypos, nearSynonyms: Array.isArray(nearSynonyms) ? nearSynonyms : [] });

    // 첫 시도의 비슷한 뜻 오답 → 힌트를 주고 한 번 더(채점·로그 없음).
    if (!giveUp && !jaReading && !synonymHint && grade.reason === 'synonym') {
      const answerChars = Array.from(String(answerText ?? '').trim());
      const prefix = answerChars.slice(0, synonymHintRevealCount(answerChars)).join('');
      feel('select');
      setSynonymHint({ prefix, length: answerChars.filter((c) => !/\s/.test(c)).length, tried: value.trim() });
      setValue(prefix);
      inputRef.current?.focus();
      return;
    }
    const hintUsed = synonymHint ? 1 : 0;
    const timeTakenMs = Date.now() - startTimeRef.current;

    // 소리·진동·시각(아래 setState)을 같은 틱에. 오타 허용·힌트 정답·재출제는 perfect 가 아니다.
    const perfect = grade.isCorrect && !grade.typo && !hintUsed && !question.isRetry;
    // 다른 유형과 같은 O/X 채점 + 정/오답 소리만 — '완벽해요' 배지·소리는 쓰지 않는다(이슈 #25 7차 QA).
    feel(grade.isCorrect ? 'correct' : 'wrong');
    setIsPerfect(perfect);

    question.isCorrect = grade.isCorrect;

    {
      const optimisticStability = grade.isCorrect ? 3.13 : 0.5;
      question.prevMemoryStateKey = question.prevMemoryStateKey ?? prevStateKeyRef.current;
      question.nextMemoryStateKey = getMemoryStateKeyByStability(optimisticStability, 'learning');
    }

    setIsCorrect(grade.isCorrect);
    setGradeInfo(grade);
    setIsAnswered(true);

    const result = {
      sheetId: question.vocabularySheetId,
      wordId: question.id,
      isCorrect: grade.isCorrect,
      timeTakenMs,
      updateData: { fsrs: question.fsrs, isCorrect: grade.isCorrect, updatedAt: new Date().toISOString() },
      // 계약 4절 — 오타 허용으로 정답 처리했으면 typo:true. processCardWord가 /study/log로 그대로 실어 보낸다.
      typo: !!grade.typo,
      // 비슷한 뜻 힌트 뒤 정답 — 서버가 정답+hint_used 를 FSRS Hard 로 처리한다(오답이면 Main 이 안 보낸다).
      ...(hintUsed ? { hintUsed } : {}),
    };
    const processedNow = typeof onCardMatched === 'function';
    if (processedNow) onCardMatched(result);

    speak(blankLang === 'ja' ? readingSpeech(answerText, answerReading) : answerText, blankLang, 'answer');

    // 자동으로 넘어가지 않는다(2026-09-29) — 결과를 보여준 채로 대기하다가 사용자가 "다음"을
    // 눌러야 진행한다. onCardMatched는 이미 채점 즉시 처리했다(로그 전송·재출제 타이밍 동일).
    nextRef.current = () => onCompleteRef.current?.([result], { processed: processedNow });
  };

  const handleNext = () => {
    feel('tap');
    nextRef.current?.();
  };

  const showSpeaking = isSpeaking && speakingTarget === 'shown';

  /*
    채점 결과 표현(2026-10-07 QA) — 오답은 어떤 갈래든 똑같이 "틀렸다"가 먼저 보인다.
    예전에는 유사 뜻 입력(reason:'synonym')만 중립 톤(흰 칸·회색 안내문, X 마크·흔들림 없음)으로
    처리해서, 효과음·진동은 오답인데 화면에는 틀렸다는 표시가 하나도 없었다. 큰 O/X(ResultMark)는
    0.8초 뒤 사라지므로, "다음"을 누를 때까지 남는 표시는 입력 칸(색 + 아이콘)과 아래 결과 줄이 맡는다.
    유사 뜻·형태 안내는 오답 표시를 대신하지 않고 그 아래 보조 설명으로만 붙는다.
  */
  const reason = isAnswered ? gradeInfo?.reason : null;
  const isTypoAccepted = isAnswered && isCorrect === true && reason === 'typo';
  const isVariantAccepted = isAnswered && isCorrect === true && reason === 'exact' && !!gradeInfo?.variant;

  const pillStyle = !isAnswered
    ? 'border-layout-gray-200 dark:border-[#444444] bg-layout-white dark:bg-layout-black'
    : isCorrect
      ? 'border-status-success-500 text-status-success-600 dark:text-status-success-300 bg-status-success-100 dark:bg-status-success-dark'
      : 'border-status-error-500 text-status-error-600 dark:text-status-error-300 bg-status-error-100 dark:bg-status-error-dark';

  // 결과 줄 — 제목(정답/오답) + 정답 낱말 + 보조 설명. 오타 허용 정답은 '정답이에요' + 정확한 철자
  // 한 줄만 보인다(이슈 #15 3차 QA — 예전엔 인정했어요·오타 허용 딱지·안내 문장이 같은 말을 반복했다).
  const submittedText = value.trim();
  const verdict = !isAnswered
    ? null
    : isCorrect
      ? {
        correct: true,
        title: '정답이에요',
        tag: null,
        answerLabel: isTypoAccepted
          ? '정확한 철자'
          : (isVariantAccepted || (jaReading && submittedText !== answerText) ? '정확한 표기' : null),
        note: synonymHint ? '힌트를 보고 맞혔어요' : null,
      }
      : {
        correct: false,
        title: '틀렸어요',
        tag: null,
        answerLabel: '정답',
        note: (reason === 'synonym' && !synonymHint)
          ? `${value.trim()} 도 비슷한 뜻이지만 이 문장엔 맞지 않아요`
          : reason === 'baseForm'
            ? '낱말은 맞지만 형태가 달라요'
            : null,
      };

  return (
    <div className="flex flex-col gap-[15px] h-full">
      {/* 위 카드 — 한국어 예문(강조). 카드 자체는 탭 동작 없음 — 오른쪽 스피커 아이콘을 눌러야
          읽는다(2026-09-29, 예전엔 카드 전체 탭 = TTS 였다). */}
      <motion.div
        className="
          relative overflow-hidden
          w-full px-[20px] py-[18px]
          rounded-[12px] text-left
          bg-primary-main-50 dark:bg-primary-main-dark
        "
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.2, ease: [0.4, 0, 0.2, 1] }}
        style={{ willChange: 'transform, opacity' }}
      >
        <div className="relative z-[1] flex items-start gap-[12px]">
          <p className={`flex-1 min-w-0 ${fitTextClass(ko, 'sentenceKo')} font-[600] leading-[1.6] text-layout-black dark:text-layout-white break-keep`}>
            {renderShownKoreanTokens()}
          </p>
          {/* 스피커 — 텍스트 오른쪽(듣기 문제 주 재생 스피커만 예외, 2026-10-28). 평소엔 회색, 읽는 동안 primary + 음파. */}
          <motion.button
            type="button"
            aria-label="예문 듣기"
            whileTap={{ scale: 0.9 }}
            transition={{ duration: 0.15 }}
            className="relative flex-shrink-0 mt-[3px]"
            onClick={handleCardClick}
          >
            <motion.span
              className={`relative z-[1] transition-colors duration-200 ${showSpeaking ? 'text-primary-main-600' : 'text-layout-gray-300'}`}
              animate={showSpeaking && !reducedMotion ? { scale: [1, 1.12, 1] } : { scale: 1 }}
              transition={showSpeaking && !reducedMotion ? { duration: 0.6, repeat: Infinity, ease: 'easeInOut' } : {}}
            >
              <SpeakerArt size={22} playing={showSpeaking} />
            </motion.span>
          </motion.button>
        </div>

        {/* 어절 사전 말풍선 — document.body 포털(WordInfoBubble)이라 카드가 짧아도 잘리지 않는다. */}
        <AnimatePresence>
          {koLookup.lookup && (
            <WordInfoBubble
              key={koLookup.lookup.key}
              anchor={koLookup.lookup.anchor}
              status={koLookup.lookup.status}
              results={koLookup.lookup.results}
              notFoundMessage="사전에서 찾지 못했어요"
            />
          )}
        </AnimatePresence>
      </motion.div>

      {/* 아래 카드 — 빈칸 예문 + 직접 입력 */}
      <motion.div
        data-lift-card=""
        className="
          relative
          flex flex-col flex-1 min-h-0
          w-full
          rounded-[12px] text-left
          bg-layout-gray-50 dark:bg-layout-gray-dark
          overflow-hidden
        "
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.2, ease: [0.4, 0, 0.2, 1] }}
        style={{ willChange: 'transform, opacity' }}
      >
        <StudyTimingTag
          answered={isAnswered}
          fsrs={question.fsrs}
          stage={question.farmStage}
          farm={farm}
          wasCorrect={isCorrect}
          isRetry={!!question.isRetry}
        />
        <div className="relative z-[1] flex items-center flex-1 min-h-0 px-[20px] py-[45px]">
          <LiftAboveBar active={!!farm} topReserve={28} className="w-full">
            <form onSubmit={handleSubmit} className="relative">
              {jaReading && !isAnswered && (
                <p className="mb-[10px] text-[13px] font-[700] text-layout-gray-400 dark:text-layout-gray-100">
                  히라가나로 써 주세요
                </p>
              )}
              <p lang={jaBlank ? 'ja' : undefined} className={`w-full ${fitTextClass(blankText, 'sentence')} font-[700] leading-[1.8] text-layout-black dark:text-layout-white ${jaBlank ? 'break-normal' : 'break-keep'}`}>
                {renderWordTokens(beforeTokens, 'b')}
                <motion.span
                  // 채점 순간: 정답은 통 튀고 빛줄기가 지나가며, 오답은 좌우로 흔들린다(채점 큐와 같은 틱).
                  animate={isAnswered
                    ? pickVariant(isCorrect ? 'correctPop' : 'shake', reducedMotion).animate
                    : undefined}
                  className={`
                    relative overflow-hidden
                    inline-flex items-center justify-center align-middle
                    gap-[4px] min-w-[84px] px-[10px] mx-[2px]
                    rounded-[8px] border-[1px]
                    h-[40px] text-[17px] font-[700]
                    transition-colors duration-150
                    ${pillStyle}
                  `}
                >
                  <ShineSweep play={isAnswered && isCorrect === true} />
                  {isAnswered && (isCorrect
                    ? <Check size={15} weight="bold" aria-hidden="true" className="flex-shrink-0" />
                    : <X size={15} weight="bold" aria-hidden="true" className="flex-shrink-0" />)}
                  {isAnswered ? (
                    // 채점 후 — 정답 자리도 탭하면 사전 말풍선이 뜬다(입력값을 그대로 조회한다).
                    <button
                      type="button"
                      data-lookup-word
                      aria-label={`${answerClean} 뜻 보기`}
                      aria-expanded={lookup?.key === 'answer'}
                      className={`
                        inline font-[inherit] text-[inherit] leading-[inherit]
                        focus:outline-none
                      `}
                      onClick={(e) => handleWordTap(e, 'answer', answerClean)}
                    >
                      {value}
                    </button>
                  ) : (
                    <>
                      {/* 실제 입력 글자 폭 측정용 숨김 미러 — input과 같은 폰트를 상속받는다. */}
                      <span
                        ref={measureRef}
                        aria-hidden="true"
                        className="absolute invisible whitespace-pre pointer-events-none"
                      >
                        {value}
                      </span>
                      <input
                        ref={inputRef}
                        type="text"
                        lang={jaBlank ? 'ja' : 'en'}
                        inputMode="text"
                        autoCapitalize="off"
                        autoCorrect="off"
                        autoComplete="off"
                        spellCheck={false}
                        enterKeyHint="done"
                        data-keep-chrome=""
                        data-no-autoscroll=""
                        value={value}
                        onCompositionStart={() => { composingRef.current = true; }}
                        onCompositionEnd={(e) => {
                          composingRef.current = false;
                          // 조합이 끝난 값 기준으로 한 번 더 변환(일본어 키보드면 이미 가나라 그대로다)
                          if (!jaReading) return;
                          const el = e.target;
                          const converted = toKana(el.value, { IMEMode: true });
                          if (converted !== el.value) {
                            caretRef.current = converted.length;
                            setValue(converted);
                          }
                        }}
                        onChange={(e) => {
                          const raw = e.target.value;
                          // 키 입력 — 글자 수가 달라질 때마다 가벼운 톡(IME 조합 중 같은 길이 갱신은 제외)
                          if (raw.length !== value.length) feel('tap');
                          if (jaReading && !composingRef.current && !e.nativeEvent?.isComposing) {
                            const caret = e.target.selectionStart ?? raw.length;
                            const converted = toKana(raw, { IMEMode: true });
                            if (converted !== raw) {
                              caretRef.current = toKana(raw.slice(0, caret), { IMEMode: true }).length;
                              setValue(converted);
                              return;
                            }
                          }
                          setValue(raw);
                        }}
                        style={inputWidth != null ? { width: `${inputWidth}px` } : undefined}
                        className="
                          bg-transparent outline-none text-center
                          text-layout-black dark:text-layout-white
                          max-w-[calc(var(--app-w)*50/100)]
                        "
                      />
                    </>
                  )}
                </motion.span>
                {renderWordTokens(afterTokens, 'a')}
              </p>
              {!isAnswered && synonymHint && (
                <motion.div
                  role="status"
                  aria-live="polite"
                  className="mt-[14px] flex flex-col gap-[6px]"
                  initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={reducedMotion ? { duration: 0.15 } : SPRING.soft}
                >
                  <div className="flex items-center gap-[6px]">
                    <Lightbulb size={20} weight="fill" aria-hidden="true" className="flex-shrink-0 text-primary-main-600" />
                    <span className="text-[15px] font-[800] text-primary-main-600 break-keep">
                      뜻은 비슷해요! 이 문장에 맞는 단어를 떠올려 보세요
                    </span>
                  </div>
                  <p className="text-[13px] font-[600] leading-[1.5] break-keep text-layout-gray-400 dark:text-layout-gray-100">
                    <span lang={jaBlank ? 'ja' : undefined} className="font-[800] tracking-[0.12em] text-layout-black dark:text-layout-white">
                      {synonymHintPattern(answerText, synonymHint.prefix)}
                    </span>
                    {` · ${synonymHint.length}글자`}
                  </p>
                </motion.div>
              )}
              {verdict && (
                <motion.div
                  role="status"
                  aria-live="polite"
                  className="mt-[14px] flex flex-col gap-[8px]"
                  initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={reducedMotion ? { duration: 0.15 } : SPRING.soft}
                >
                  <div className="flex items-center gap-[6px]">
                    {verdict.correct
                      ? <CheckCircle size={20} weight="fill" aria-hidden="true" className="flex-shrink-0 text-status-success-500" />
                      : <XCircle size={20} weight="fill" aria-hidden="true" className="flex-shrink-0 text-status-error-500" />}
                    <span className={`text-[15px] font-[800] ${verdict.correct
                      ? 'text-status-success-600 dark:text-status-success-400'
                      : 'text-status-error-600 dark:text-status-error-400'}`}
                    >
                      {verdict.title}
                    </span>
                    {verdict.tag && (
                      <span className="
                        px-[8px] py-[2px] rounded-[20px]
                        text-[12px] font-[700]
                        bg-layout-gray-100 dark:bg-layout-black
                        text-layout-gray-500 dark:text-layout-gray-100
                      "
                      >
                        {verdict.tag}
                      </span>
                    )}
                  </div>
                  {verdict.answerLabel && (
                    <div className="flex items-center gap-[8px]">
                      <span className="flex-shrink-0 text-[13px] font-[700] text-layout-gray-400 dark:text-layout-gray-100">
                        {verdict.answerLabel}
                      </span>
                      {/* 정답 낱말 — 채점 결과와 상관없이 초록(정답 색). 탭하면 사전 말풍선이 뜬다. */}
                      <button
                        type="button"
                        data-lookup-word
                        lang={jaBlank ? 'ja' : undefined}
                        aria-label={`정답 ${answerText}${jaReading ? ` (${answerReading})` : ''} 뜻 보기`}
                        aria-expanded={lookup?.key === 'correct'}
                        className="
                          inline-flex items-center gap-[4px]
                          min-h-[34px] px-[12px] rounded-[8px] border-[1px]
                          text-[18px] font-[800] leading-[1.2] text-left
                          border-status-success-500
                          text-status-success-600 dark:text-status-success-300
                          bg-status-success-100 dark:bg-status-success-dark
                          focus:outline-none
                        "
                        onClick={(e) => handleWordTap(e, 'correct', String(answerText).trim())}
                      >
                        <Check size={15} weight="bold" aria-hidden="true" className="flex-shrink-0" />
                        {answerText}
                        {jaReading && answerReading.trim() !== String(answerText).trim() && (
                          <span className="text-[14px] font-[700] opacity-80">({answerReading.trim()})</span>
                        )}
                      </button>
                    </div>
                  )}
                  {verdict.note && (
                    <p className="text-[13px] font-[600] leading-[1.5] break-keep text-layout-gray-400 dark:text-layout-gray-100">
                      {verdict.note}
                    </p>
                  )}
                </motion.div>
              )}
            </form>
          </LiftAboveBar>
        </div>

        {/* 단어 뜻 말풍선 — O/X(z-3) 위(z-4). 채점 시 닫히므로 실제로 겹치는 일은 거의 없다. */}
        <AnimatePresence>
          {lookup && (
            <WordInfoBubble
              key={lookup.key}
              anchor={lookup.anchor}
              status={lookup.status}
              info={lookup.info}
              lookupWord={lookup.word} lookupSource="fillInTheBlankTyping"
              speaking={isSpeaking && speakingTarget === 'lookup'}
              onReplay={() => {
                feel('tap');
                speak(lookup.word, blankLang, 'lookup');
              }}
            />
          )}
        </AnimatePresence>

        <ResultMark
          result={isCorrect}
          replayKey={resumeReplayKey}
          className="absolute inset-0 z-[3] flex items-center justify-center"
        />

        <GiveUpButton visible={!isAnswered} onClick={() => handleSubmit(null, true)} />

        <FarmResultBar
          farm={farm}
          replayKey={resumeReplayKey}
          onAnimStart={advanceGate.farmStarted}
          onSettled={advanceGate.farmSettled}
          trailing={
            <CardSpeakerButton
              playing={isSpeaking && speakingTarget === 'full'}
              onPress={speakFull}
            />
          }
        />
      </motion.div>

      {/* 확인/다음 — 서비스 공용 primary CTA 규칙(분홍 bg-primary-main-600 활성 / 회색 비활성).
          채점 후에는 자동으로 넘어가지 않고 "다음"으로 바뀐다(2026-09-29) — 사용자가 결과를
          직접 확인하고 눌러야 진행한다. */}
      <motion.button
        type="button"
        disabled={!isAnswered && !value.trim()}
        whileTap={isAnswered || value.trim() ? { scale: 0.97 } : undefined}
        // 입력이 생겨 비활성→활성으로 바뀌는 순간 색이 켜지며 살짝 튄다.
        animate={(!isAnswered && value.trim()) ? pickVariant('correctPop', reducedMotion).animate : undefined}
        transition={{ type: 'spring', stiffness: 400, damping: 17 }}
        onClick={isAnswered ? handleNext : handleSubmit}
        className={`
          flex-shrink-0
          h-[50px] rounded-[12px]
          text-[16px] font-[700]
          transition-colors duration-150
          ${!isAnswered && !value.trim()
            ? 'bg-layout-gray-200 dark:bg-[#2A2A2A] text-layout-gray-400 dark:text-layout-gray-300'
            : 'bg-primary-main-600 text-layout-white'}
        `}
      >
        {isAnswered ? '다음' : '확인'}
      </motion.button>
    </div>
  );
};

export default FillInTheBlankTypingQuestion;
