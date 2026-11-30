import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion } from 'framer-motion';
import { useVocabulary } from '../../context/VocabularyContext';
import { useNewBottomSheetActions } from '../../context/NewBottomSheetContext';
import { backendUrl, fetchDataAsync, getTextSound, stripHtmlTags } from '../../utils/common';
import { CaretDown, Plus, Pencil, Trash } from '@phosphor-icons/react';
import SetWordExampleNewBottomSheet from './SetWordExampleNewBottomSheet';
import { vibrate, showToast } from '../../utils/osFunction';
import { ConfirmNewBottomSheet } from './ConfirmNewBottomSheet';
import { useUser } from '../../context/UserContext';
import FuriganaText from '../common/FuriganaText';
import { wordLang, isJa, getActiveLearningLang, wordSpeech } from '../../utils/lang';
import { getReading, shouldShowReading } from '../../utils/jaWord';
import { getWordPicksApi } from '../../api/search';
import { pickDefaultWordContent, resolveWordPicks } from '../../utils/wordPicks';

// 검색 결과(사전 단어)의 사전 id — 응답 필드명이 섞여 있어 모두 본다.
const dictIdOf = (w) => w?.vocaId ?? w?.voca_id ?? w?.dictionaryId ?? w?.id ?? null;

const AddWordNewBottomSheet = ({
  vocabularyId = null,
  dictionaryId = null,
  id = null,
  origin: initOriginProp = '',
  meanings: initMeaningsProp = [],
  examples: initExamplesProp = [],
}) => {
  "use memo"; // React Compiler가 이 컴포넌트를 자동으로 최적화

  const { addWord, updateWord, getWord, deleteWord, vocabularySheets, userDictionary } = useVocabulary();
  const { learningLang: ctxLearningLang } = useUser();
  // 현재 학습 언어 — UserContext 에 아직 없으면 lang.js 모듈 값으로 폴백
  const learningLang = ctxLearningLang ?? getActiveLearningLang();
  const jaMode = isJa(learningLang);
  // Actions만 구독하므로 state 변경 시 리렌더링 안 됨
  const { popNewBottomSheet, pushAwaitNewBottomSheet, clearStack } = useNewBottomSheetActions();

  // 편집 가능한 단어장만 노출(구매 단어장은 백엔드가 단어 추가 403). vocaBookStoreId가 없는 것만.
  const editableSheets = vocabularySheets.filter(s => !s.vocaBookStoreId);

  // 모든 상태를 추적하기 위한 ref (한 번에 초기화)
  const initialCurrentState = (() => {
    let mode = 'add';
    let initOrigin = initOriginProp || '';
    let initMeanings = initMeaningsProp || [];
    let initExamples = initExamplesProp || [];
    let initVocabularyId = vocabularyId ?? null;
    let initDictionaryId = dictionaryId ?? null;
    let initReading = '';
    if (id && vocabularyId) {
      const word = getWord(vocabularyId, id);
      if (word) {
        mode = 'edit';
        initOrigin = word.origin || '';
        initMeanings = word.meanings || [];
        initExamples = word.examples || [];
        initDictionaryId = word.dictionaryId ?? initDictionaryId;
        initReading = word.reading || '';
      }
    }
    // 추가 모드에서 vocabularyId가 비었거나 구매 단어장이면, 첫 편집 가능 단어장으로 자동 선택
    if (mode === 'add') {
      const isInvalid = !initVocabularyId
        || !editableSheets.some(s => String(s.id) === String(initVocabularyId));
      if (isInvalid && editableSheets.length > 0) {
        initVocabularyId = editableSheets[0].id;
      }
    }
    return {
      mode,
      id,
      vocabularyId: initVocabularyId,
      dictionaryId: initDictionaryId,
      reading: initReading,
      origin: initOrigin,
      meanings: initMeanings,
      examples: initExamples
    };
  })();
  const currentStateRef = useRef(initialCurrentState);
  const originWordRef = useRef(id && vocabularyId ? (getWord(vocabularyId, id) || null) : null);

  // select 표시값 동기화 — currentStateRef는 리렌더 트리거 안 되므로 별도 state로 관리
  const [selectedVocaBookId, setSelectedVocaBookId] = useState(initialCurrentState.vocabularyId || '');


  // bottom sheet 닫기 함수
  const handleClose = () => {
    popNewBottomSheet();
    currentStateRef.current = {
      mode: 'add',
      vocabularyId: null,
      dictionaryId: null,
      reading: '',
      origin: "",
      meanings: [],
      examples: [],
    };
  };

  // 단어 추가 함수
  const handleAdd = useCallback(async () => {
    try {
      const { vocabularyId: currentVocaId, origin, meanings, examples, dictionaryId, reading } = currentStateRef.current;
      if (!currentVocaId) {
        showToast('단어장을 선택해주세요.');
        return;
      }
      if (!origin || !origin.trim()) {
        showToast('단어를 입력해주세요.');
        return;
      }
      const newWord = {
        dictionaryId, origin, meanings, examples,
        // 일본어 연동 — vocaId(=dictionaryId)·읽기·언어(INTEGRATION_SPEC 5절)
        ...(dictionaryId != null ? { vocaId: dictionaryId } : {}),
        ...(jaMode && reading && reading.trim() ? { reading: reading.trim() } : {}),
        language: learningLang,
      };

      const allWords = Object.values(userDictionary);
      const existingWord =
        (dictionaryId != null
          ? allWords.find(w => {
            const wId = w?.vocaId ?? w?.dictionaryId ?? null;
            return wId != null && String(wId) === String(dictionaryId);
          })
          : undefined)
        ?? allWords.find(w => w.origin === origin && wordLang(w, learningLang) === learningLang);
      if (existingWord) {
        const inCurrentBook = existingWord.vocaBooks?.some(
          vb => String(vb.vocaBookId) === String(currentVocaId)
        );

        if (inCurrentBook) {
          showToast('이미 해당 단어장에 등록된 단어입니다.');
          return;
        }

        const confirmed = await pushAwaitNewBottomSheet(ConfirmNewBottomSheet, {
          title: '이미 학습 중인 단어 입니다.\n추가하시겠습니까?',
          subTitle: '동일한 암기 상태를 공유합니다.',
          btns: { cancel: '취소', confirm: '추가' },
        }, { hideUnderlying: true });
        if (!confirmed) return;
      }

      await addWord(currentVocaId, newWord);
      handleClose();
    } catch (error) {
      console.error('단어 추가 실패:', error);
      showToast('단어 추가에 실패했습니다.');
    }
  }, [handleClose, addWord, userDictionary, pushAwaitNewBottomSheet, jaMode, learningLang]);

  // 단어 수정 함수
  const handleEdit = useCallback(async () => {
    try {
      const originalWord = originWordRef.current;
      if (originalWord && vocabularyId !== currentStateRef.current.vocabularyId) {
        await addWord(currentStateRef.current.vocabularyId, originalWord, 'move');
        await deleteWord(vocabularyId, currentStateRef.current.id);
      } else {
        const updates = {
          origin: currentStateRef.current.origin,
          meanings: currentStateRef.current.meanings,
          examples: currentStateRef.current.examples,
          ...(jaMode ? { reading: (currentStateRef.current.reading || '').trim() } : {}),
        }
        await updateWord(currentStateRef.current.vocabularyId, currentStateRef.current.id, updates);
      }
      clearStack();
    } catch (error) {
      console.error('단어장 수정 실패:', error);
    }
  }, [handleClose, updateWord, originWordRef, currentStateRef]);



  // const [wordData, setWordData] = useState({
  //   id: id,
  //   vocabularyId: currentStateRef.current.vocabularyId,
  //   dictionaryId: currentStateRef.current.dictionaryId,
  //   origin: currentStateRef.current.origin || '',
  //   meanings: currentStateRef.current.meanings || '',
  //   examples: currentStateRef.current.examples || [],
  // });
  // const [exampleSetType, setExampleSetType] = useState({
  //   isExampleSet: false,  
  //   setType: "add",
  //   exampleIndex: 1,
  // });

  const wordInputRef = useRef(currentStateRef.current.origin || '');
  const [wordSearchResults, setWordSearchResults] = useState(null);
  const [isWordSearching, setIsWordSearching] = useState(false);
  const meaningsInputRef = useRef(currentStateRef.current.meanings.join(', ') || '');
  const readingInputRef = useRef(null);
  // 자동완성으로 고른 표제어 — 사용자가 단어를 다시 고치면 사전 연결(dictionaryId)을 끊는다
  const selectedOriginRef = useRef(currentStateRef.current.dictionaryId != null ? currentStateRef.current.origin : null);
  const [examplesState, setExamplesState] = useState(currentStateRef.current.examples || []);
  // const exampleOriginInputRef = useRef(wordData.examples[exampleSetType.exampleIndex - 1]?.origin || '');
  // const exampleMeaningInputRef = useRef(wordData.examples[exampleSetType.exampleIndex - 1]?.meaning || '');

  // 단어 검색 함수
  const searchWord = async (word) => {
    // ja 는 한 글자 단어가 많아 최소 1자
    if (!word.trim() || word.trim().length < (jaMode ? 1 : 2)) {
      setWordSearchResults(null);
      return;
    }

    setIsWordSearching(true);
    try {
      const response = await fetchDataAsync(
        // 표제어 자동완성 — ja 모드에서도 같은 엔드포인트가 현재 학습 언어 사전(표기·읽기)을 찾는다.
        // 백엔드는 로그인 사용자의 learning_lang 으로 라우팅하고, lang 은 비인증 폴백용.
        `${backendUrl}/search/partial/en`,
        'GET',
        { word: word, lang: learningLang },
        false,
        null
      );
      if (response.code != 200) return alert('단어 검색 실패');
      setWordSearchResults(response.data);
    } catch (error) {
      console.error('단어 검색 실패:', error);
      setWordSearchResults(null);
    } finally {
      setIsWordSearching(false);
    }
  };

  // 검색 결과를 고르면 사전 뜻·예문을 통째로 채우지 않고 기본 2개씩만 채운다(QA #19).
  // 먼저 앞쪽 2개로 바로 채우고, 서버 추천(수준 맞춤 예문)이 오면 그 사이 사용자가 손대지 않은 경우에만 바꾼다.
  const handleWordSelect = (item) => {
    const { word } = item;
    const { meanings, examples } = pickDefaultWordContent(item);
    getTextSound(wordSpeech(item, learningLang), wordLang(item, learningLang));
    setWordSearchResults(null);
    const reading = item.reading || '';
    const pickedDictId = dictIdOf(item);
    if (pickedDictId != null) {
      getWordPicksApi(pickedDictId).then((picks) => {
        if (!picks) return;
        const cur = currentStateRef.current;
        const untouched = cur.origin === word
          && cur.examples === examples
          && meaningsInputRef.current?.value === meanings.join(', ');
        if (!untouched) return;
        const next = resolveWordPicks(picks, item);
        currentStateRef.current = { ...cur, meanings: next.meanings, examples: next.examples };
        if (meaningsInputRef.current) meaningsInputRef.current.value = next.meanings.join(', ');
        setExamplesState(next.examples);
      });
    }
    currentStateRef.current = {
      ...currentStateRef.current,
      origin: word,
      meanings: meanings,
      examples: examples,
      dictionaryId: dictIdOf(item) ?? currentStateRef.current.dictionaryId,
      reading,
    };
    selectedOriginRef.current = word;
    wordInputRef.current.value = word;
    if (readingInputRef.current) readingInputRef.current.value = reading;
    meaningsInputRef.current.value = meanings.join(', ');

    // document.querySelector('input[placeholder="단어를 입력하세요"]').value = word;
    // document.querySelector('input[placeholder="의미를 입력하세요"]').value = meanings.join(', ');
    setExamplesState(examples);
  };

  return (
    <div className="relative flex flex-col max-h-[85vh]">
      <div className="shrink-0">
        <div className="left"></div>
        <div className="
          flex items-center justify-center
          p-[20px] pb-[0px]
          ">
          <h1 className="text-[18px] font-[700] text-layout-black dark:text-layout-white">단어 {id ? "수정" : "추가"}</h1>
        </div>
        <div className="right"></div>
      </div>
      <div className="
        flex flex-col gap-[15px]
        flex-1 min-h-0
        p-[20px]
        overflow-y-auto
      ">
        <div
          className="
            flex justify-between flex-col gap-[8px]
          "
        >
          <h3
            className="
              text-[14px] font-[700] text-layout-black dark:text-layout-white 
            dark:text-layout-white
            "
          >
            단어장
          </h3>
          <div>
            <div className="relative">
              <select
                disabled={editableSheets.length === 0}
                value={selectedVocaBookId || ''}
                onChange={(e) => {
                  const newId = e.target.value;
                  setSelectedVocaBookId(newId);
                  currentStateRef.current = {
                    ...currentStateRef.current,
                    vocabularyId: newId
                  };
                }}
                className={`
                  w-full h-[45px]
                  px-[15px]
                  border-[1px] rounded-[8px]
                  font-[400] text-[14px]
                  outline-none
                  transition-colors
                  appearance-none
                  ${editableSheets.length === 0
                    ? 'border-layout-gray-200 bg-layout-gray-50 dark:bg-layout-gray-dark text-[#999999]'
                    : 'border-layout-gray-200 bg-layout-white dark:bg-layout-black text-layout-black dark:text-layout-white focus:border--primary-main-600'}
                `}
                style={{ WebkitAppearance: 'none', appearance: 'none' }}
              >
                {editableSheets.length === 0 ? (
                  <option value="">내 단어장을 먼저 만들어주세요</option>
                ) : (
                  editableSheets.map((vocabulary) => (
                    <option value={vocabulary.id} key={vocabulary.id}>
                      {vocabulary.title}
                    </option>
                  ))
                )}
              </select>
              <div className="absolute right-[15px] top-1/2 -translate-y-1/2 pointer-events-none text-layout-gray-200 text-[18px]">
                <CaretDown />
              </div>
            </div>
          </div>
        </div>
        <div
          className="
            flex justify-between flex-col gap-[8px]
          "
        >
          <h3
            className="
              text-[14px] font-[700] text-layout-black dark:text-layout-white 
            dark:text-layout-white
            "
          >
            단어<strong className="text-primary-main-600">*</strong>
          </h3>
          <div className="relative">
            <input
              ref={wordInputRef}
              defaultValue={currentStateRef.current.origin || ''}
              onChange={(e) => {
                wordInputRef.current.value = e.target.value;
                const unlink = currentStateRef.current.mode === 'add'
                  && selectedOriginRef.current != null
                  && e.target.value !== selectedOriginRef.current;
                if (unlink) selectedOriginRef.current = null;
                currentStateRef.current = {
                  ...currentStateRef.current,
                  origin: e.target.value,
                  ...(unlink ? { dictionaryId: null } : {}),
                };
                searchWord(e.target.value);
              }}
              type="text"
              placeholder="단어를 입력하세요"
              className="bg-layout-white dark:bg-layout-black 
                w-full h-[45px]
                px-[15px]
                border-[1px] border-layout-gray-200 rounded-[8px]
                font-[400] text-[14px] text-layout-black dark:text-layout-white
                outline-none
                focus:border--primary-main-600
                transition-colors
              "
            />
            {isWordSearching && (
              <div className="absolute right-[15px] top-1/2 -translate-y-1/2">
                <div className="animate-spin rounded-full h-5 w-5 border-b-2 border--primary-main-600"></div>
              </div>
            )}
          </div>
          {wordSearchResults && wordSearchResults.length > 0 && (
            <ul className="scrollbar-pink flex flex-col gap-[10px] max-h-[200px] p-[20px] rounded-[10px] bg-primary-main-100 dark:bg-layout-gray-dark overflow-y-auto">
              {wordSearchResults.map((item, index) => { const { word, meanings = [] } = item; return (
                <li
                  key={index}
                  className="flex gap-[10px] pb-[10px] last:pb-0 last:border-b-0 border-b-[1px] border-[#DDDDDD] cursor-pointer"
                  onClick={() => {
                    vibrate({ duration: 5 });
                    handleWordSelect(item);
                  }}
                >
                  <span className="text-[14px] font-[700] text-layout-black dark:text-layout-white">
                    {word.split('').map((char, i) => {
                      const searchWord = wordInputRef.current.value.toLowerCase();
                      const currentWord = word.toLowerCase();
                      const startIndex = currentWord.indexOf(searchWord);
                      const isHighlighted = startIndex !== -1 &&
                        i >= startIndex &&
                        i < startIndex + searchWord.length;
                      return (
                        <span
                          key={i}
                          className={isHighlighted
                            ? 'text-primary-main-600 dark:text-primary-main-400'
                            : 'text-layout-black dark:text-layout-white'}
                        >
                          {char}
                        </span>
                      );
                    })}
                  </span>
                  {item.reading && shouldShowReading({ ...item, origin: word }, 'ja') && (
                    <span lang="ja" className="text-[11px] font-[500] text-layout-gray-300 self-center shrink-0">{getReading(item)}</span>
                  )}
                  <p className="text-[11px] font-[400] text-layout-black dark:text-layout-white self-center">{meanings.join(', ')}</p>
                </li>
              ); })}
            </ul>
          )}
        </div>
        {jaMode && (
          <div className="flex justify-between flex-col gap-[8px]">
            <h3 className="text-[14px] font-[700] text-layout-black dark:text-layout-white">
              읽기
            </h3>
            <input
              ref={readingInputRef}
              lang="ja"
              defaultValue={currentStateRef.current.reading || ''}
              onChange={(e) => {
                currentStateRef.current = {
                  ...currentStateRef.current,
                  reading: e.target.value,
                };
              }}
              type="text"
              placeholder="히라가나 읽기 (예: たべる)"
              className="bg-layout-white dark:bg-layout-black
                w-full h-[45px]
                px-[15px]
                border-[1px] border-layout-gray-200 rounded-[8px]
                font-[400] text-[14px] text-layout-black dark:text-layout-white
                outline-none
                focus:border--primary-main-600
                transition-colors
              "
            />
          </div>
        )}
        <div
          className="
            flex justify-between flex-col gap-[8px]
          "
        >
          <h3
            className="
              text-[14px] font-[700] text-layout-black dark:text-layout-white 
            dark:text-layout-white
            "
          >
            의미<strong className="text-primary-main-600">*</strong>
          </h3>
          <div>
            <input
              ref={meaningsInputRef}
              defaultValue={currentStateRef.current.meanings.join(', ') || ''}
              onChange={e => {
                meaningsInputRef.current.value = e.target.value;
                currentStateRef.current = {
                  ...currentStateRef.current,
                  meanings: e.target.value.split(',').map(meaning => meaning.trim())
                };
                // setWordData({
                //   ...wordData,
                //   meanings: e.target.value.split(',').map(meaning => meaning.trim())
                // });
              }}
              type="text"
              placeholder="의미를 입력하세요"
              className="bg-layout-white dark:bg-layout-black
                w-full h-[45px]
                px-[15px]
                border-[1px] border-layout-gray-200 rounded-[8px]
                font-[400] text-[14px] text-layout-black dark:text-layout-white
                outline-none
                focus:border--primary-main-600
                transition-colors
              "
            />
          </div>
        </div>
        <div
          className="
            flex justify-between flex-col gap-[8px]
          "
        >
          <div className="flex justify-between items-center">
            <h3
              className="
                text-[14px] font-[700] text-layout-black dark:text-layout-white 
              dark:text-layout-white
              "
            >
              예문
            </h3>
            <button
              className="text-[18px] text-primary-main-600"
              onClick={async () => {
                vibrate({ duration: 5 });
                currentStateRef.current = {
                  ...currentStateRef.current,
                  origin: wordInputRef.current.value,
                  meanings: meaningsInputRef.current.value.split(',').map(meaning => meaning.trim()),
                  examples: examplesState
                };
                // setWordData({
                //   ...wordData,
                //   origin : wordInputRef.current.value,
                //   meanings : meaningsInputRef.current.value.split(',').map(meaning => meaning.trim()),
                //   examples : examplesState
                // })
                const exampleResult = await pushAwaitNewBottomSheet(SetWordExampleNewBottomSheet, {
                  examples: examplesState,
                  setType: "add",
                  exampleIndex: examplesState.length + 1,
                }, {
                  hideUnderlying: true,
                });
                console.log(`exampleResult: ${JSON.stringify(exampleResult)}`);
                if (!exampleResult || exampleResult.cancelled) return;
                setExamplesState([...examplesState, exampleResult.example]);

                // setExampleSetType({
                //   isExampleSet: true,
                //   setType: "add",
                //   exampleIndex: examplesState.length + 1,
                // })}


              }}
            >
              <Plus />
            </button>
          </div>
          <ul className="flex flex-col gap-[8px]">
            {examplesState.map(({ id, origin, meaning, reading_tokens }, index) => (
              <li key={index}
                className="
                flex flex-col gap-[5px] 
                p-[15px] 
                rounded-[8px]
                bg-primary-main-100 dark:bg-layout-gray-dark
              "
              >
                <div className="flex items-center justify-between">
                  <h2 className="text-[14px] font-[600] text-layout-black dark:text-layout-white">
                    {index + 1}
                  </h2>
                  <div className="
                  flex items-center gap-[8px]
                  text-[18px]
                ">
                    <button className="text-primary-main-600" onClick={async () => {
                      vibrate({ duration: 5 });
                      currentStateRef.current = {
                        ...currentStateRef.current,
                        origin: wordInputRef.current.value,
                        meanings: meaningsInputRef.current.value.split(',').map(meaning => meaning.trim()),
                        examples: examplesState
                      };
                      // setWordData({
                      //   ...wordData,
                      //   origin : wordInputRef.current.value,
                      //   meanings : meaningsInputRef.current.value.split(',').map(meaning => meaning.trim()),
                      //   examples : examplesState
                      // })
                      const exampleResult = await pushAwaitNewBottomSheet(SetWordExampleNewBottomSheet, {
                        examples: examplesState,
                        setType: "edit",
                        exampleIndex: index + 1,
                      }, {
                        hideUnderlying: true,
                      });
                      console.log(`exampleResult: ${JSON.stringify(exampleResult)}`);
                      if (!exampleResult || exampleResult.cancelled) return;
                      setExamplesState(examplesState.map((ex, exIdx) =>
                        exIdx === (exampleResult.exampleIndex - 1) ? exampleResult.example : ex
                      ));

                      // setExampleSetType({
                      //   isExampleSet: true,
                      //   setType: "edit",
                      //   exampleIndex: index + 1,
                      // })}
                    }}
                    >
                      <Pencil />
                    </button>
                    <button className="text-[red]" onClick={() => {
                      vibrate({ duration: 5 });
                      setExamplesState(examplesState.filter(example => example.id !== id));
                    }}>
                      <Trash />
                    </button>
                  </div>
                </div>
                <div>
                  <p className="text-[14px] font-[400] text-layout-black dark:text-layout-white">
                    <span
                      className="cursor-pointer"
                      onClick={() => getTextSound(stripHtmlTags(origin), learningLang)}
                    >
                      <FuriganaText
                        html={origin}
                        readingTokens={jaMode ? reading_tokens : undefined}
                        lang={jaMode ? 'ja' : undefined}
                      />
                    </span>
                    <br />
                    <span
                      className="cursor-pointer"
                      onClick={() => getTextSound(stripHtmlTags(meaning), "ko")}
                      dangerouslySetInnerHTML={{ __html: meaning }}
                    />
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className="
        shrink-0
        flex items-center justify-between gap-[15px]
        p-[20px]
        bg-layout-white dark:bg-layout-black
      ">
        <motion.button
          className="
            flex-1
            h-[52px]
            rounded-[12px]
            text-[16px] font-[700] tracking-[-0.03em]
            border-[2px] border-border dark:border-border-dark bg-layout-white dark:bg-layout-black text-layout-gray-400 dark:text-layout-gray-100"
          onClick={() => {
            vibrate({ duration: 5 });
            handleClose();
          }}
          whileTap={{ scale: 0.95 }}
          transition={{
            type: "spring",
            stiffness: 500,
            damping: 15
          }}
        >취소</motion.button>
        <motion.button
          className="
            flex-1
            h-[52px]
            rounded-[12px]
            bg-primary-main-600
            text-layout-white dark:text-layout-black text-[16px] font-[700] tracking-[-0.03em]
          "
          onClick={() => {
            vibrate({ duration: 5 });
            currentStateRef.current.mode === "add"
              ? handleAdd()
              : handleEdit()
          }
          }
          whileTap={{ scale: 0.95 }}
          transition={{
            type: "spring",
            stiffness: 500,
            damping: 15
          }}
        >{id ? "수정" : "추가"}</motion.button>
      </div>
    </div>
  )

  // return (
  //   !exampleSetType.isExampleSet ? (
  //   <div className="relative h-full">
  //     <div>
  //       <div className="left"></div>
  //       <div className="
  //         flex items-center justify-center
  //         p-[20px] pb-[0px]
  //         ">
  //         <h1 className="text-[18px] font-[700]">단어 {id ? "수정" : "추가"}</h1>
  //       </div>
  //       <div className="right"></div>
  //     </div>
  //     <div className="
  //       flex flex-col gap-[15px]
  //       max-h-[calc(90vh-47px)] h-full
  //       p-[20px] pb-[105px]
  //       overflow-y-auto
  //     ">
  //       <div 
  //         className="
  //           flex justify-between flex-col gap-[8px]
  //         "
  //       >
  //         <h3 
  //           className="
  //             text-[14px] font-[700] text-layout-black dark:text-layout-white 
  //           dark:text-layout-white
  //           "
  //         >
  //           단어장
  //         </h3>
  //         <div>
  //           <div className="relative">
  //             <select 
  //               disabled={id ? false : true}
  //               value={wordData.vocabularyId || ''}
  //               onChange={(e) => {
  //                 console.log("e.target.value: ", e.target.value);
  //                 setWordData({
  //                   ...wordData,
  //                   vocabularyId: e.target.value
  //                 });
  //               }}
  //               className={`
  //                 w-full h-[45px]
  //                 px-[15px]
  //                 border-[1px] rounded-[8px]
  //                 font-[400] text-[14px]
  //                 outline-none
  //                 transition-colors
  //                 appearance-none
  //                 ${id ? false : true ? 
  //                   'border-[#CCCCCC] bg-layout-gray-50 text-[#999999]' : 
  //                   'border-layout-gray-200 text-layout-black dark:text-layout-white focus:border--primary-main-600'
  //                 }
  //               `}
  //             >
  //               {vocabularySheets.map((vocabulary) => (
  //                 <option 
  //                   value={vocabulary.id} 
  //                   key={vocabulary.id}
  //                 >
  //                   {vocabulary.title}
  //                 </option>
  //               ))}
  //             </select>
  //             <div className="absolute right-[15px] top-1/2 -translate-y-1/2 pointer-events-none text-layout-gray-200 text-[18px]">
  //               <CaretDown />
  //             </div>
  //           </div>
  //         </div>
  //       </div>
  //       <div 
  //         className="
  //           flex justify-between flex-col gap-[8px]
  //         "
  //       >
  //         <h3 
  //           className="
  //             text-[14px] font-[700] text-layout-black dark:text-layout-white 
  //           dark:text-layout-white
  //           "
  //         >
  //           단어<strong className="text-primary-main-600">*</strong>
  //         </h3>
  //         <div className="relative">
  //           <input 
  //             ref={wordInputRef}
  //             defaultValue={wordData.origin || ''}
  //             onChange={(e) => {
  //               wordInputRef.current.value = e.target.value;
  //               searchWord(e.target.value);
  //             }}
  //             type="text" 
  //             placeholder="단어를 입력하세요"
  //             className="
  //               w-full h-[45px]
  //               px-[15px]
  //               border-[1px] border-layout-gray-200 rounded-[8px]
  //               font-[400] text-[14px] text-layout-black dark:text-layout-white
  //               outline-none
  //               focus:border--primary-main-600
  //               transition-colors
  //             "
  //           />
  //           {isWordSearching && (
  //             <div className="absolute right-[15px] top-1/2 -translate-y-1/2">
  //               <div className="animate-spin rounded-full h-5 w-5 border-b-2 border--primary-main-600"></div>
  //             </div>
  //           )}
  //         </div>
  //         {wordSearchResults && wordSearchResults.length > 0 && (
  //           <ul className="scrollbar-pink flex flex-col gap-[10px] max-h-[200px] p-[20px] rounded-[10px] bg-primary-main-100 overflow-y-auto">
  //             {wordSearchResults.map(({word, meanings, examples}, index) => (
  //               <li
  //                 key={index}
  //                 className="flex gap-[10px] pb-[10px] last:pb-0 last:border-b-0 border-b-[1px] border-[#DDDDDD] cursor-pointer"
  //                 onClick={() => handleWordSelect({ word, meanings, examples })}
  //               >
  //                 <span className="text-[14px] font-[700] text-layout-black dark:text-layout-white">
  //                   {word.split('').map((char, i) => {
  //                     const searchWord = wordInputRef.current.value.toLowerCase();
  //                     const currentWord = word.toLowerCase();
  //                     const startIndex = currentWord.indexOf(searchWord);
  //                     const isHighlighted = startIndex !== -1 && 
  //                       i >= startIndex && 
  //                       i < startIndex + searchWord.length;
  //                     return (
  //                       <span key={i} style={{ color: isHighlighted ? '#FF70D4' : 'var(--layout-black)' }}>{char}</span>
  //                     );
  //                   })}
  //                 </span>
  //                 <p className="text-[11px] font-[400] text-layout-black dark:text-layout-white">{meanings.join(', ')}</p>
  //               </li>
  //             ))}
  //           </ul>
  //         )}
  //       </div>
  //       <div 
  //         className="
  //           flex justify-between flex-col gap-[8px]
  //         "
  //       >
  //         <h3 
  //           className="
  //             text-[14px] font-[700] text-layout-black dark:text-layout-white 
  //           dark:text-layout-white
  //           "
  //         >
  //           의미<strong className="text-primary-main-600">*</strong>
  //         </h3>
  //         <div>
  //           <input 
  //             ref={meaningsInputRef}
  //             defaultValue={wordData.meanings.join(', ') || ''}
  //             onChange={e => {
  //               meaningsInputRef.current.value = e.target.value;
  //               setWordData({
  //                 ...wordData,
  //                 meanings: e.target.value.split(',').map(meaning => meaning.trim())
  //               });
  //             }}
  //             type="text" 
  //             placeholder="의미를 입력하세요"
  //             className="
  //               w-full h-[45px]
  //               px-[15px]
  //               border-[1px] border-layout-gray-200 rounded-[8px]
  //               font-[400] text-[14px] text-layout-black dark:text-layout-white
  //               outline-none
  //               focus:border--primary-main-600
  //               transition-colors
  //             "
  //           />
  //         </div>
  //       </div>
  //       <div 
  //         className="
  //           flex justify-between flex-col gap-[8px]
  //         "
  //       >
  //         <div className="flex justify-between items-center">
  //           <h3 
  //             className="
  //               text-[14px] font-[700] text-layout-black dark:text-layout-white 
  //             dark:text-layout-white
  //             "
  //           >
  //             예문
  //           </h3>
  //           <button 
  //             className="text-[18px] text-primary-main-600"
  //             onClick={()=>{
  //               setWordData({
  //                 ...wordData,
  //                 origin : wordInputRef.current.value,
  //                 meanings : meaningsInputRef.current.value.split(',').map(meaning => meaning.trim()),
  //                 examples : examplesState
  //               })
  //               pushAwaitNewBottomSheet(SetWordExampleNewBottomSheet, {
  //                 examples: examplesState,
  //                 isExampleSet: true,
  //                 setType: "add",
  //                 exampleIndex: examplesState.length + 1,
  //               });
  //               // setExampleSetType({
  //               //   isExampleSet: true,
  //               //   setType: "add",
  //               //   exampleIndex: examplesState.length + 1,
  //               // })}
  //             }}
  //           >
  //             <Plus />
  //           </button>
  //         </div>
  //         <ul className="flex flex-col gap-[8px]">
  //           {examplesState.map(({id, origin, meaning}, index) => (
  //           <li key={index} 
  //             className="
  //               flex flex-col gap-[5px] 
  //               p-[15px] 
  //               rounded-[8px]
  //               bg-primary-main-100
  //             "
  //           >
  //             <div className="flex items-center justify-between">
  //               <h2 className="text-[14px] font-[600] text-[#000] dark:text-layout-white">
  //                 {index + 1}
  //               </h2>
  //               <div className="
  //                 flex items-center gap-[8px]
  //                 text-[18px]
  //               ">
  //                 <button className="text-primary-main-600" onClick={() => {
  //                   setWordData({
  //                     ...wordData,
  //                     origin : wordInputRef.current.value,
  //                     meanings : meaningsInputRef.current.value.split(',').map(meaning => meaning.trim()),
  //                     examples : examplesState
  //                   })
  //                   pushAwaitNewBottomSheet(SetWordExampleNewBottomSheet, {
  //                     examples: examplesState,
  //                     isExampleSet: true,
  //                     setType: "edit",
  //                     exampleIndex: index + 1,
  //                   });
  //                   // setExampleSetType({
  //                   //   isExampleSet: true,
  //                   //   setType: "edit",
  //                   //   exampleIndex: index + 1,
  //                   // })}
  //                 }}
  //                 >
  //                   <Pencil />
  //                 </button>
  //                 <button className="text-[red]" onClick={() => {
  //                   setExamplesState(examplesState.filter(example => example.id !== id));
  //                 }}>
  //                   <Trash />
  //                 </button>
  //               </div>
  //             </div>
  //             <div>
  //               <p className="text-[14px] font-[400] text-layout-black dark:text-layout-white">
  //                 <span>
  //                 {origin && wordInputRef.current ? 
  //                   origin.split(wordInputRef.current).map((part, i, arr) => (
  //                     i < arr.length - 1 ? (
  //                       <React.Fragment key={i}>
  //                         {part}<strong>{wordInputRef.current}</strong>
  //                       </React.Fragment>
  //                     ) : part
  //                   )) : origin}
  //                 </span>
  //                 <br />
  //                 <span>
  //                 {meaning}
  //                 </span>
  //               </p>
  //             </div>
  //           </li>
  //           ))}
  //         </ul>
  //       </div>
  //     </div>
  //     <div className="
  //       absolute bottom-0 left-0 right-0
  //       flex items-center justify-between gap-[15px] 
  //       p-[20px]
  //     ">
  //       <motion.button 
  //         className="
  //           flex-1
  //           h-[52px]
  //           rounded-[12px]
  //
  //           text-[16px] font-[700] tracking-[-0.03em]
  //
            // border-[2px] border-border dark:border-border-dark bg-layout-white dark:bg-layout-black text-layout-gray-400 dark:text-layout-gray-100"
  //         onClick={handleClose}
  //         whileTap={{ scale: 0.95 }}
  //         transition={{ 
  //           type: "spring", 
  //           stiffness: 500, 
  //           damping: 15
  //         }}
  //       >취소</motion.button>
  //       <motion.button 
  //         className="
  //           flex-1
  //           h-[52px]
  //           rounded-[12px]
  //           bg-primary-main-600
  //           text-layout-white text-[16px] font-[700] tracking-[-0.03em]
  //         "
  //         onClick={() =>  currentStateRef.current.mode === "add" 
  //           ? 
  //           handleAdd({
  //             id, 
  //             vocabularyId : wordData.vocabularyId,
  //             dictionaryId,
  //             origin: wordInputRef.current.value,
  //             meanings: meaningsInputRef.current.value.split(',').map(meaning => meaning.trim()),
  //             examples: examplesState.map(example => ({
  //               origin: example.origin,
  //               meaning: example.meaning
  //             }))
  //           }) 
  //           : 
  //           handleEdit({
  //             id, 
  //             vocabularyId : wordData.vocabularyId,
  //             dictionaryId,
  //             origin: wordInputRef.current.value,
  //             meanings: meaningsInputRef.current.value.split(',').map(meaning => meaning.trim()),
  //             examples: examplesState.map(example => ({
  //               origin: example.origin,
  //               meaning: example.meaning
  //             }))
  //           })
  //         }
  //         whileTap={{ scale: 0.95 }}
  //         transition={{ 
  //           type: "spring", 
  //           stiffness: 500, 
  //           damping: 15
  //         }}
  //       >{id ? "수정" : "추가"}</motion.button>
  //     </div>
  //   </div>
  //   ) : (
  //   <div className="relative h-full">
  //     <div>
  //       <div className="left"></div>
  //       <div className="
  //         flex items-center justify-center
  //         p-[20px] pb-[0px]
  //         ">
  //         <h1 className="text-[18px] font-[700]">예문 {exampleSetType.setType === "add" ? "추가" : "수정"}</h1>
  //       </div>
  //       <div className="right"></div>
  //     </div>
  //     <div className="
  //       flex flex-col gap-[15px]
  //       max-h-[calc(90vh-47px)] h-full
  //       p-[20px] pb-[105px]
  //       overflow-y-auto
  //     ">
  //       <div 
  //         className="
  //           flex justify-between flex-col gap-[8px]
  //         "
  //       >
  //         <h3 
  //           className="
  //             text-[14px] font-[700] text-layout-black dark:text-layout-white 
  //           dark:text-layout-white
  //           "
  //         >
  //           {exampleSetType.exampleIndex}.
  //         </h3>
  //         <div>
  //           <textarea 
  //             ref={exampleOriginInputRef}
  //             defaultValue={exampleSetType.setType === "add" ? '' : examplesState[exampleSetType.exampleIndex - 1]?.origin}
  //             onChange={e => {
  //               e.target.style.height = '45px';
  //               e.target.style.height = `${Math.max(45, e.target.scrollHeight)}px`;
  //               exampleOriginInputRef.current.value = e.target.value;
  //             }}
  //             placeholder="예문을 입력하세요"
  //             className="
  //               w-full h-[45px] min-h-[45px] max-h-[135px]
  //               px-[15px] py-[10px]
  //               border-[1px] border-layout-gray-200 rounded-[8px]
  //               font-[400] text-[16px] text-layout-black dark:text-layout-white
  //               outline-none
  //               focus:border--primary-main-600
  //               transition-colors
  //               resize-none overflow-hidden
  //             "
  //           />
  //           <textarea 
  //             ref={exampleMeaningInputRef}
  //             defaultValue={exampleSetType.setType === "add" ? '' : examplesState[exampleSetType.exampleIndex - 1]?.meaning}
  //             onChange={e => {
  //               e.target.style.height = '45px';
  //               e.target.style.height = `${Math.max(45, e.target.scrollHeight)}px`;
  //               exampleMeaningInputRef.current.value = e.target.value;
  //             }}
  //             placeholder="의미를 입력하세요"
  //             className="
  //               w-full h-[45px] min-h-[45px] max-h-[135px]
  //               px-[15px] py-[10px]
  //               border-[1px] border-layout-gray-200 rounded-[8px]
  //               font-[400] text-[16px] text-layout-black dark:text-layout-white
  //               outline-none
  //               focus:border--primary-main-600
  //               transition-colors
  //               resize-none overflow-hidden
  //             "
  //           />

  //         </div>
  //       </div>
  //     </div>
  //     <div className="
  //       absolute bottom-0 left-0 right-0
  //       flex items-center justify-between gap-[15px] 
  //       p-[20px]
  //     ">
  //       <motion.button 
  //         className="
  //           flex-1
  //           h-[52px]
  //           rounded-[12px]
  //
  //           text-[16px] font-[700] tracking-[-0.03em]
  //
            // border-[2px] border-border dark:border-border-dark bg-layout-white dark:bg-layout-black text-layout-gray-400 dark:text-layout-gray-100"
  //         onClick={() => setExampleSetType({
  //           isExampleSet: false,
  //           setType: "add",
  //           exampleIndex: examplesState.length,
  //         })}
  //         whileTap={{ scale: 0.95 }}
  //         transition={{ 
  //           type: "spring", 
  //           stiffness: 500, 
  //           damping: 15
  //         }}
  //       >취소</motion.button>
  //       <motion.button 
  //         className="
  //           flex-1
  //           h-[52px]
  //           rounded-[12px]
  //           bg-primary-main-600
  //           text-layout-white text-[16px] font-[700] tracking-[-0.03em]
  //         "
  //         onClick={() => {
  //           if(exampleSetType.setType === "add") {
  //             setExamplesState([...examplesState, { 
  //               origin: exampleOriginInputRef.current.value,
  //               meaning: exampleMeaningInputRef.current.value
  //             }]);
  //           } else {
  //             setExamplesState(examplesState.map((example, index) => 
  //               index === exampleSetType.exampleIndex - 1 ? {
  //                 ...example,
  //                 origin: exampleOriginInputRef.current.value,
  //                 meaning: exampleMeaningInputRef.current.value
  //               } : example
  //             ));
  //           }
  //           setExampleSetType({
  //             isExampleSet: false,
  //             setType: "add",
  //             exampleIndex: examplesState.length,
  //           });
  //         }}
  //         whileTap={{ scale: 0.95 }}
  //         transition={{ 
  //           type: "spring", 
  //           stiffness: 500, 
  //           damping: 15
  //         }}
  //       >{exampleSetType.setType === "add" ? "추가" : "수정"}</motion.button>
  //     </div>
  //   </div>
  //   )
  // );
};

export default AddWordNewBottomSheet;


