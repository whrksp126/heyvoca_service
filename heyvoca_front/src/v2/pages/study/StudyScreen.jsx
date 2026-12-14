import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { Button, HvArt, HvEffect, Modal } from '../../components'
import { speakWord } from '../../lib/tts'
import useStudySession from './useStudySession'
import { BackButton, VineBar, Instruction, QuestionCard, MeetCard, ChoiceTile, ResultBand } from './parts'
import ResultView from './ResultView'
import StreakView from './StreakView'

function Notice({ pose = 'base', title, desc, children }) {
  return (
    <div className="mx-auto flex h-full w-full max-w-[600px] flex-col items-center justify-center px-8 text-center">
      <HvArt group="hey_b" name={pose} className="h-[160px] w-[160px] !bg-transparent" />
      <p className="mt-3 font-hv text-[24px] leading-snug text-hv-ink">{title}</p>
      {desc && <p className="mt-2 break-keep text-[16px] text-hv-ink-2">{desc}</p>}
      {children && <div className="mt-6 flex w-full max-w-[280px] flex-col gap-2.5">{children}</div>}
    </div>
  )
}

const ASK = { meet: '새 씨앗이에요. 뜻을 만나 보세요', multipleChoice: '알맞은 뜻을 골라 주세요', reverseMultipleChoice: '알맞은 단어를 골라 주세요' }

/** /v2/study?mode=review|plant — 풀스크린 학습 */
export default function StudyScreen() {
  const navigate = useNavigate()
  const location = useLocation()
  const [params] = useSearchParams()
  const mode = params.get('mode') === 'plant' ? 'plant' : 'review'
  const onUnauthorized = useCallback(() => navigate('/login', { replace: true }), [navigate])
  const s = useStudySession(mode, { onUnauthorized })
  const [asking, setAsking] = useState(false)

  const leaving = useRef(false)
  const fromHome = !!location.state?.fromHome
  const leave = useCallback(() => {
    leaving.current = true
    if (fromHome) window.history.go(-2) // [홈][/v2/study][뒤로가기 감시용] → 홈
    else navigate('/v2', { replace: true })
  }, [fromHome, navigate])

  // 진행 중(문제를 풀고 있을 때)에만 확인을 받는다. 나간 뒤에도 답한 단어의 기록은 남아 있다.
  const inPlay = s.phase === 'play'
  const tryLeave = useCallback(() => { if (inPlay) setAsking(true); else leave() }, [inPlay, leave])

  // 기기 뒤로가기 → 같은 확인
  const onBack = useRef(tryLeave)
  onBack.current = asking ? () => setAsking(false) : tryLeave
  useEffect(() => {
    const arm = () => window.history.pushState({ ...window.history.state, hvStudy: true }, '')
    if (!window.history.state?.hvStudy) arm()
    const onPop = () => {
      if (leaving.current || window.history.state?.hvStudy) return
      arm()
      onBack.current()
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  if (s.phase === 'result') {
    return <ResultView result={s.result} onContinue={() => (s.result.streak.show_screen ? s.setPhase('streak') : leave())} />
  }
  if (s.phase === 'streak') return <StreakView streak={s.result.streak} onContinue={leave} />
  if (s.phase === 'loading' || s.phase === 'completing') {
    return <Notice title={s.phase === 'loading' ? '씨앗을 챙기는 중…' : '결과를 정리하는 중…'} />
  }
  if (s.phase === 'error') {
    return (
      <Notice pose="pout" title="잠시 문제가 생겼어요" desc={s.error.message}>
        <Button block onClick={s.error.retry}>다시 시도</Button>
        <Button block variant="secondary" onClick={leave}>홈으로</Button>
      </Notice>
    )
  }
  if (s.phase === 'empty') {
    const limit = mode === 'plant' && s.emptyReason === 'daily_limit_or_no_words'
    const title = limit ? '오늘 심을 씨앗은 다 심었어요' : mode === 'plant' ? '심을 단어가 없어요' : '복습할 단어가 없어요'
    const desc = limit ? '원하면 조금 더 심을 수 있어요.' : mode === 'plant' ? '단어장에 새 단어를 담아 주세요.' : '먼저 새 단어를 심어 주세요.'
    return (
      <Notice pose="watering" title={title} desc={desc}>
        {limit && <Button block onClick={() => s.startFresh({ force: true })}>더 심기</Button>}
        <Button block variant={limit ? 'secondary' : 'primary'} onClick={leave}>홈으로</Button>
      </Notice>
    )
  }
  if (s.phase === 'resume') {
    return (
      <Notice pose="wave" title="하던 학습이 있어요" desc={`${s.progress.done}/${s.progress.total}까지 풀었어요.`}>
        <Button block onClick={s.resume}>이어서 하기</Button>
        <Button block variant="secondary" onClick={() => s.startFresh()}>처음부터 하기</Button>
      </Notice>
    )
  }

  const { current, answer, progress, queue } = s
  const q = current.q
  const res = answer?.res
  const isMeet = q.type === 'meet'
  const meets = s.session.questions.filter((x) => x.type === 'meet')
  const label = isMeet ? `만나기 ${meets.findIndex((x) => x.id === q.id) + 1}/${meets.length}` : `${progress.done}/${progress.total}`
  const wide = q.choices.some((c) => c.text.length > 11)
  const last = queue.length === 1 && res?.correct

  const tileState = (id) => {
    if (res) return id === res.correct_choice_id ? 'correct' : id === answer.choiceId ? 'wrong' : 'dim'
    return answer && id === answer.choiceId ? 'picked' : 'idle'
  }

  return (
    <div className="mx-auto flex h-full w-full max-w-[600px] flex-col pt-[max(1rem,env(safe-area-inset-top))]">
      <header className="flex items-end gap-3 px-4">
        <BackButton onClick={tryLeave} />
        <VineBar done={progress.done} total={progress.total} label={label} />
      </header>

      {/* 지시문 자리(높이 고정) — 3연속부터는 콤보 글자가 대신 앉아 문제를 가리지 않는다 */}
      <div className="mt-4 flex h-10 items-center justify-center px-4">
        {res?.correct && res.run >= 3
          ? <HvEffect name="combo" run={res.run} />
          : <Instruction icon={isMeet ? 'seed' : 'sprout'}>{current.attempt > 1 ? '다시 한 번 도전!' : ASK[q.type]}</Instruction>}
      </div>

      <main key={s.turn} className="flex min-h-0 flex-1 flex-col overflow-y-auto px-5">
        <div className="relative my-auto w-full py-4">
          {res?.effect && <HvEffect name={res.effect} className="top-5" />}
          {isMeet
            ? <MeetCard prompt={q.prompt} onSpeak={() => speakWord(q.prompt)} />
            : <QuestionCard prompt={q.prompt} onSpeak={() => speakWord(q.prompt)} />}
        </div>
        {!isMeet && (
          <div className={`grid shrink-0 gap-x-3.5 gap-y-4 pb-4 ${wide ? 'grid-cols-1' : 'grid-cols-2'}`}>
            {q.choices.map((c, i) => (
              <ChoiceTile key={c.id} index={i} text={c.text} state={tileState(c.id)} locked={!!answer} onPick={() => s.choose(c.id)} />
            ))}
          </div>
        )}
      </main>

      {res?.correct && res.run % 8 === 0 && res.run > 0 && <HvEffect key={`cf${s.turn}`} name="confetti" />}

      {res ? (
        <ResultBand result={res} nextLabel={last ? '결과 보기' : '다음 문제'} onNext={s.next} />
      ) : (
        <footer className="px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-1">
          {isMeet && <Button size="lg" block onClick={s.meetNext}>기억했어요</Button>}
          {!isMeet && answer?.failed && (
            <>
              <p className="mb-2 text-center text-[14px] text-hv-ink-2" role="alert">연결이 불안정해요. 답은 아직 저장되지 않았어요.</p>
              <Button block onClick={s.resend}>다시 보내기</Button>
            </>
          )}
          {!isMeet && !answer?.failed && (
            <div className="flex justify-center">
              <Button variant="secondary" disabled={!!answer} onClick={() => s.choose(null)} className="w-[60%]">모르겠어요</Button>
            </div>
          )}
        </footer>
      )}

      <Modal open={asking} onClose={() => setAsking(false)} title="그만할까요?"
        footer={(
          <>
            <Button block onClick={() => setAsking(false)}>계속 풀기</Button>
            <Button block variant="secondary" onClick={leave}>그만하기</Button>
          </>
        )}>
        <p className="text-center">지금까지 푼 기록은 저장돼요.<br />나중에 이어서 할 수 있어요.</p>
      </Modal>
    </div>
  )
}
