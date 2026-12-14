// 학습 세션 진행 — 서버가 채점·기록한다. 프론트는 문제 순서(queue)와 재출제(attempt)만 관리한다.
import { useCallback, useEffect, useRef, useState } from 'react'
import { startStudy, getCurrentStudy, getStudy, submitAnswer, completeStudy, invalidateStudyData } from '../../api/study'
import { feel } from '../../lib/feel'
import { speakWord, stopSpeak } from '../../lib/tts'

const buildQueue = (s) => s.questions
  .filter((q) => (q.type === 'meet' || s.mode === 'review' ? q.attempts === 0 : !q.solved))
  .map((q) => ({ q, attempt: q.attempts + 1 }))

/**
 * phase: loading | resume | play | empty | error | completing | result | streak
 */
export default function useStudySession(mode, { onUnauthorized }) {
  const [phase, setPhase] = useState('loading')
  const [error, setError] = useState(null)
  const [emptyReason, setEmptyReason] = useState(null)
  const [session, setSession] = useState(null)
  const [queue, setQueue] = useState([])
  const [progress, setProgress] = useState({ done: 0, total: 0 })
  const [answer, setAnswer] = useState(null) // { choiceId, res, failed }
  const [result, setResult] = useState(null)
  const [turn, setTurn] = useState(0) // 문제가 바뀔 때마다 +1
  const started = useRef(false)
  const busy = useRef(false)
  const shownAt = useRef(0)
  const payload = useRef(null)

  const current = queue[0] || null

  const fail = useCallback((e, retry) => {
    if (e.status === 401) { onUnauthorized(); return }
    setError({ message: e.code === 'network' ? '인터넷 연결을 확인해 주세요.' : e.message, retry })
    setPhase('error')
  }, [onUnauthorized])

  const finish = useCallback(async function finishFn(sid) {
    setPhase('completing')
    try {
      const r = await completeStudy(sid)
      setResult(r)
      setPhase('result')
    } catch (e) {
      if (e.code === 'not_finished') {
        // 서버에 아직 안 풀린 문제가 있다 — 다시 받아 이어 간다
        try {
          const s = await getStudy(sid)
          const q = buildQueue(s)
          if (q.length) { setSession(s); setQueue(q); setProgress(s.progress); setAnswer(null); setTurn((t) => t + 1); setPhase('play'); return }
        } catch (e2) { fail(e2, () => finishFn(sid)); return }
      }
      fail(e, () => finishFn(sid))
    }
  }, [fail])

  const enter = useCallback((s) => {
    const q = buildQueue(s)
    setSession(s)
    setProgress(s.progress)
    setAnswer(null)
    setQueue(q)
    setTurn((t) => t + 1)
    if (q.length) setPhase('play')
    else finish(s.session_id)
  }, [finish])

  const startFresh = useCallback(async function startFn(opts) {
    setPhase('loading')
    try {
      const s = await startStudy(mode, opts)
      if (!s.session_id) { setEmptyReason(s.empty_reason); setPhase('empty'); return }
      enter(s)
    } catch (e) { fail(e, () => startFn(opts)) }
  }, [mode, enter, fail])

  const boot = useCallback(async function bootFn() {
    setPhase('loading')
    try {
      const { session: prev } = await getCurrentStudy(mode)
      if (prev && !prev.completed) {
        setSession(prev)
        setProgress(prev.progress)
        setPhase('resume')
        return
      }
    } catch (e) { fail(e, bootFn); return }
    startFresh()
  }, [mode, startFresh, fail])

  useEffect(() => {
    if (started.current) return
    started.current = true
    boot()
  }, [boot])

  // 새 문제: 시간 재기 + 단어가 보이면 발음
  useEffect(() => {
    if (phase !== 'play' || !current) return
    shownAt.current = Date.now()
    if (current.q.prompt.word) speakWord(current.q.prompt)
  }, [turn, phase]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => { stopSpeak(); invalidateStudyData() }, [])

  const send = useCallback(async () => {
    const body = payload.current
    if (!body) return
    busy.current = true
    setAnswer((a) => ({ ...a, failed: false }))
    try {
      const res = await submitAnswer(session.session_id, body)
      setAnswer({ choiceId: body.choice_id, res })
      setProgress(res.progress)
      const q = queue[0].q
      if (res.correct) feel.correct(); else feel.wrong()
      if (res.correct && res.run >= 3) setTimeout(() => feel.combo(res.run), 250)
      if (!q.prompt.word) speakWord({ word: res.word })
    } catch (e) {
      if (e.status === 401) onUnauthorized()
      else if (e.code === 'network' || e.code === 'busy' || e.status >= 500) setAnswer((a) => ({ ...a, failed: true }))
      else if (e.code === 'session_completed') finish(session.session_id)
      else if (e.code === 'invalid_attempt') {
        try { enter(await getStudy(session.session_id)) } catch (e2) { fail(e2, boot) }
      } else fail(e, () => startFresh())
    } finally { busy.current = false }
  }, [session, queue, onUnauthorized, finish, enter, fail, boot, startFresh])

  /** choiceId=null 은 '모르겠어요' */
  const choose = useCallback((choiceId) => {
    if (busy.current || answer || !current) return
    payload.current = {
      question_id: current.q.id, choice_id: choiceId, attempt: current.attempt,
      time_taken_ms: Date.now() - shownAt.current,
    }
    setAnswer({ choiceId })
    send()
  }, [answer, current, send])

  const advance = useCallback((rest) => {
    stopSpeak()
    payload.current = null
    setAnswer(null)
    if (rest.length) { setQueue(rest); setTurn((t) => t + 1) }
    else finish(session.session_id)
  }, [session, finish])

  /** 결과 띠의 [다음 문제] — 오답은 뒤에 다시 낸다 */
  const next = useCallback(() => {
    if (!answer?.res) return
    const [head, ...rest] = queue
    advance(answer.res.correct ? rest : [...rest, { q: head.q, attempt: head.attempt + 1 }])
  }, [answer, queue, advance])

  const meetNext = useCallback(() => {
    if (busy.current || !current) return
    // 진행 복원용 기록 — 실패해도 학습에는 영향 없음
    submitAnswer(session.session_id, { question_id: current.q.id }).catch(() => {})
    advance(queue.slice(1))
  }, [session, current, queue, advance])

  return {
    phase, setPhase, error, emptyReason, session, queue, current, progress, answer, result, turn,
    startFresh, resume: () => enter(session), choose, resend: send, next, meetNext,
  }
}
