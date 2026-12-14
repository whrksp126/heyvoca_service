"""v2 학습 세션 (/v2/study/*). 계약: design_refs/hamdoku/docs/v2_study_api.md

- 단어 선정·FSRS 기록·출석/업적/미션·농장 반영은 기존 라우트 본문을 그대로 쓴다(legacy_bridge).
- 세션 진행 상태(문제·정답·답안)는 Redis(TTL 24h). DB 스키마 추가 없음.
- FSRS 기록은 단어당 1회: review 는 첫 시도, plant 는 그 단어의 채점 문제를 모두 맞힌 순간.
  DB 쪽 (session_id, user_voca_id) 멱등 가드가 2차 방어선이다.
"""
import datetime as dt
import logging
import random
from contextlib import contextmanager
from uuid import UUID

from app import db, cache
from app.models.models import User
from app.services.v2 import study_questions as Q
from app.services.v2.legacy_bridge import call_view
from app.services.v2.level import compute_level

_log = logging.getLogger(__name__)

TTL = 24 * 3600
MODES = {
    # mode: (기존 test_type, 기본 단어 수, 최대)
    'review': ('quick', 10, 30),     # quick = 콤보·암기왕·care_farm 퀘스트 대상
    'plant': ('plant', 5, 20),
}


class StudyError(Exception):
    def __init__(self, code, message, status=400):
        super().__init__(message)
        self.code, self.message, self.status = code, message, status


# ── 저장소 ──

def _key(sid):
    return 'v2:study:%s' % sid


def _cur_key(user_id, mode):
    return 'v2:study:cur:%s:%s' % (user_id, mode)


def _save(state):
    cache.set(_key(state['session_id']), state, timeout=TTL)


def _load(user_id, sid):
    state = cache.get(_key(sid))
    if not state or state.get('user_id') != str(user_id):
        raise StudyError('session_not_found', '학습 세션을 찾을 수 없어요. 다시 시작해 주세요.', 404)
    return state


@contextmanager
def _locked(sid):
    """같은 세션의 동시 제출 직렬화."""
    key = 'v2:study:lock:%s' % sid
    if not cache.add(key, 1, timeout=30):
        raise StudyError('busy', '처리 중이에요. 잠시 후 다시 시도해 주세요.', 409)
    try:
        yield
    finally:
        cache.delete(key)


def _fresh_level(user_id):
    cache.delete('v2:level:%s' % user_id)
    return compute_level(user_id)


def _gem(user_id):
    db.session.rollback()   # 읽기 스냅샷 갱신(직전에 커밋된 지급분을 본다)
    return int(db.session.query(User.gem_cnt).filter(User.id == user_id).scalar() or 0)


def _bridge(view, **kw):
    status, body = call_view(view, **kw)
    if status >= 300:
        raise StudyError('study_failed', body.get('message') or '학습 처리에 실패했어요.', status)
    return body.get('data') or {}


# ── 응답 모양 ──

def _gradable(q):
    return q['type'] != Q.MEET


def _done(state, q):
    attempts = state['attempts'].get(q['id']) or []
    if not attempts:
        return False
    # plant 는 맞혀야 끝, review 는 한 번 풀면 끝(재출제는 선택)
    return True if state['mode'] == 'review' else any(a['correct'] for a in attempts)


def _progress(state):
    qs = [q for q in state['questions'] if _gradable(q)]
    done = sum(1 for q in qs if _done(state, q))
    return {'done': done, 'total': len(qs), 'finished': done == len(qs)}


def public_session(state):
    questions = []
    for q in state['questions']:
        attempts = state['attempts'].get(q['id']) or []
        out = {k: q[k] for k in ('id', 'type', 'user_voca_id', 'prompt', 'choices')}
        out['attempts'] = len(attempts)
        out['solved'] = any(a['correct'] for a in attempts)
        questions.append(out)
    return {'session_id': state['session_id'], 'mode': state['mode'], 'questions': questions,
            'word_count': len(state['words']), 'progress': _progress(state),
            'completed': state.get('result') is not None}


# ── 복습 대상 ──

def _next_review(item):
    return str((item.fsrs_state or {}).get('next_review') or '')


def _review_item(item, lang, ja_info):
    """후보 풀 단어 → study_questions 가 읽는 item. 유형은 영한/한영 중 무작위(tier 는 기록하지 않는다)."""
    from app.services.ja_fields import word_fields
    return {
        'user_voca_id': item.user_voca_id,
        'user_voca_book_id': str(item.user_voca_book_id) if item.user_voca_book_id else None,
        'word': item.word, 'meanings': item.meanings, 'concept_ids': item.concept_ids,
        'meaning_pos': item.meaning_pos or [],
        'suggested_question_type': random.choice((Q.EN_KO, Q.KO_EN)),
        **word_fields(lang, item.voca_id, ja_info),
    }


def _review_items(items):
    from app.services.ja_fields import load_ja_word_info
    from app.utils.dict_lang import get_dict_lang
    lang = get_dict_lang()
    ja_info = load_ja_word_info([it.voca_id for it in items]) if lang == 'ja' else {}
    return [_review_item(it, lang, ja_info) for it in items]


def _pick_review(user_id, count):
    """(session_id, items). 썩은 단어도 일반 복습 단어다.

    복습 대상이 있으면 /v2/home review_due 와 같은 집합(후보 풀의 overdue+today)만 오래 밀린 순으로 낸다.
    기존 추천(/study/recommend)은 썩은 단어를 빼므로 이 경로에서는 쓰지 않는다. 대상이 0이면 기존 추천의
    '다음 차례' 채우기를 쓰고, 모자라면 아직 예정일 전인 썩은 단어로 더 채운다.
    """
    from app.routes.study import create_session, get_recommend
    from app.services.game.farm_v2.query import rotten_user_voca_ids
    from app.services.recommend.pool import build_candidate_pool

    pool = build_candidate_pool(user_id, None)
    due = sorted((it for it in pool if it.bucket in ('overdue', 'today')), key=_next_review)[:count]
    if due:
        random.shuffle(due)
        data = _bridge(create_session, path='/study/sessions', json={'test_type': 'quick', 'book_ids': ['all']})
        return data['session_id'], _review_items(due)

    data = _bridge(get_recommend, method='GET', path='/study/recommend',
                   query={'mode': 'review', 'type': 'quick', 'count': str(count)})
    items = data.get('items') or []
    if len(items) < count:
        chosen = {it['user_voca_id'] for it in items}
        rest = [it for it in pool if it.bucket != 'new' and it.user_voca_id not in chosen]
        rotten = rotten_user_voca_ids(user_id, [it.user_voca_id for it in rest])
        extra = sorted((it for it in rest if it.user_voca_id in rotten), key=_next_review)
        items = items + _review_items(extra[:count - len(items)])
    return data['session_id'], items


# ── 시작 / 복원 ──

def start_session(user_id: UUID, mode, count=None, force=False):
    if mode not in MODES:
        raise StudyError('invalid_mode', 'mode 는 review 또는 plant 여야 해요.')
    test_type, default, maximum = MODES[mode]
    try:
        count = max(1, min(int(count), maximum)) if count is not None else default
    except (TypeError, ValueError):
        raise StudyError('invalid_count', 'count 는 숫자여야 해요.')

    level_before = _fresh_level(user_id)
    gem_before = _gem(user_id)

    if mode == 'review':
        session_id, items = _pick_review(user_id, count)
    else:
        from app.routes.study import get_recommend
        query = {'mode': mode, 'type': test_type, 'count': str(count)}
        if force:
            query['force'] = '1'
        data = _bridge(get_recommend, method='GET', path='/study/recommend', query=query)
        session_id, items = data['session_id'], data.get('items') or []

    questions, words = Q.build_questions(user_id, mode, items)
    if not questions:
        reason = 'no_words'
        if mode == 'plant' and not force and not items:
            reason = 'daily_limit_or_no_words'
        return {'session_id': None, 'mode': mode, 'questions': [], 'word_count': 0,
                'progress': {'done': 0, 'total': 0, 'finished': False}, 'completed': False,
                'empty_reason': reason}

    state = {
        'session_id': session_id, 'user_id': str(user_id), 'mode': mode,
        'questions': questions, 'words': words, 'attempts': {}, 'logged': [],
        'combo_run': 0, 'best_run': 0, 'level_before': level_before, 'gem_before': gem_before,
        'streak_qualified_now': False, 'milestone': None, 'rewards': [], 'result': None,
    }
    _save(state)
    cache.set(_cur_key(user_id, mode), session_id, timeout=TTL)
    return public_session(state)


def get_session(user_id, sid):
    return public_session(_load(user_id, sid))


def current_session(user_id, mode):
    """이어서 풀 세션. 없으면 None."""
    if mode not in MODES:
        raise StudyError('invalid_mode', 'mode 는 review 또는 plant 여야 해요.')
    sid = cache.get(_cur_key(user_id, mode))
    state = cache.get(_key(sid)) if sid else None
    if not state or state.get('result') is not None or not state['attempts']:
        return None
    return public_session(state)


# ── 답안 ──

def _record(state, q, correct, time_ms):
    """단어 1개의 FSRS 기록(+게임 레이어). 기존 /study/log 본문."""
    from app.routes.study import post_study_log
    word = state['words'][q['user_voca_id']]
    body = {
        'session_id': state['session_id'], 'user_voca_id': q['user_voca_id'],
        'user_voca_book_id': word['user_voca_book_id'], 'question_type': q['type'],
        'was_correct': correct, 'time_taken_ms': time_ms,
    }
    if state['mode'] == 'review' and word['suggested'] == q['type']:
        body['tier_target'], body['tier_shown'] = word['tier_target'], word['tier_shown']
    try:
        return _bridge(post_study_log, path='/study/log', json=body)
    except StudyError as e:
        if e.status != 403:
            raise
        # 세션 도중 단어가 삭제됨 — 기록 없이 넘어간다(막히면 완료할 수 없다)
        _log.warning('study/log 403, 단어 건너뜀 user_voca_id=%s', q['user_voca_id'])
        return {}


def _effect(correct, mode, farm):
    """정답 마이크로 연출 키: plant(새싹 돋음) | grow(단계 상승) | water(물방울) | None(오답)."""
    if not correct:
        return None
    if farm and farm.get('grew'):
        return 'plant' if farm.get('stage_from') == 'UNPLANTED_SEED' else 'grow'
    return 'water' if mode == 'review' else None


def _answer_response(state, q, attempt, extra=None):
    res = state['attempts'][q['id']][attempt - 1]
    out = dict(res)
    out.update({'question_id': q['id'], 'attempt': attempt, 'correct_choice_id': q['answer'],
                'progress': _progress(state)})
    if extra:
        out.update(extra)
    return out


def submit_answer(user_id, sid, question_id, choice_id=None, attempt=1, time_taken_ms=0):
    try:
        attempt = int(attempt or 1)
        time_ms = max(0, min(int(time_taken_ms or 0), 600000))
    except (TypeError, ValueError):
        raise StudyError('invalid_request', 'attempt / time_taken_ms 는 숫자여야 해요.')

    with _locked(sid):
        state = _load(user_id, sid)
        q = next((x for x in state['questions'] if x['id'] == question_id), None)
        if q is None:
            raise StudyError('question_not_found', '문제를 찾을 수 없어요.', 404)
        attempts = state['attempts'].setdefault(q['id'], [])

        # 중복·재전송: 이미 처리한 회차거나 이미 맞힌 문제는 저장된 결과를 그대로
        solved_at = next((i + 1 for i, a in enumerate(attempts) if a['correct']), None)
        if 1 <= attempt <= len(attempts):
            return _answer_response(state, q, attempt, {'duplicate': True})
        if solved_at:
            return _answer_response(state, q, solved_at, {'duplicate': True})
        if attempt != len(attempts) + 1:
            raise StudyError('invalid_attempt', '시도 순서가 맞지 않아요.', 409)
        if state.get('result') is not None:
            raise StudyError('session_completed', '이미 끝난 학습이에요.', 409)

        if q['type'] == Q.MEET:
            attempts.append({'correct': True, 'word_recorded': False})
            _save(state)
            return _answer_response(state, q, attempt, {'duplicate': False})

        if choice_id is not None and choice_id not in [c['id'] for c in q['choices']]:
            raise StudyError('invalid_choice', '보기를 찾을 수 없어요.')
        correct = choice_id == q['answer']   # choice_id=None → '모르겠어요'

        uv = q['user_voca_id']
        res = {'correct': correct, 'time_ms': time_ms, 'word_recorded': False, 'effect': None,
               'farm': None, 'streak': None, 'combo': None, 'fsrs_next_review': None}
        log = None
        if state['mode'] == 'review':
            if uv not in state['logged']:
                log = _record(state, q, correct, time_ms)
                res['word_recorded'] = True
            elif correct:
                # 재출제 정답: FSRS 는 건드리지 않고 씨앗 심기 + 최근 오답 해제만(기존 /farm/retry-correct)
                from app.routes.farm import retry_correct
                _bridge(retry_correct, path='/farm/retry-correct',
                        json={'user_voca_id': uv, 'session_id': sid, 'question_type': q['type']})
        elif correct and uv not in state['logged']:
            others = [x for x in state['questions']
                      if x['user_voca_id'] == uv and _gradable(x) and x['id'] != q['id']]
            if all(any(a['correct'] for a in state['attempts'].get(x['id'], [])) for x in others):
                spent = time_ms + sum(a.get('time_ms', 0) for x in others
                                      for a in state['attempts'].get(x['id'], []))
                log = _record(state, q, True, min(spent, 600000))
                res['word_recorded'] = True

        if res['word_recorded']:
            state['logged'].append(uv)
        if log:
            res['farm'], res['combo'], res['streak'] = log.get('farm'), log.get('combo'), log.get('streak')
            res['fsrs_next_review'] = (log.get('fsrs') or {}).get('next_review')
            streak = log.get('streak') or {}
            if streak.get('qualified_now'):
                state['streak_qualified_now'] = True
            if streak.get('milestone'):
                state['milestone'] = streak['milestone']
            state['rewards'].extend((log.get('farm') or {}).get('rewards') or [])
        res['effect'] = _effect(correct, state['mode'], res['farm'])

        state['combo_run'] = state['combo_run'] + 1 if correct else 0
        state['best_run'] = max(state['best_run'], state['combo_run'])
        res['run'] = state['combo_run']   # 이 세션의 연속 정답 수(콤보 연출용)
        word = state['words'][uv]
        res['word'], res['meaning'] = word['word'], word['meaning']
        attempts.append(res)
        _save(state)
        return _answer_response(state, q, attempt, {'duplicate': False})


# ── 완료 ──

def complete_session(user_id: UUID, sid):
    with _locked(sid):
        state = _load(user_id, sid)
        if state.get('result') is not None:
            return state['result']
        if not _progress(state)['finished']:
            raise StudyError('not_finished', '아직 풀지 않은 문제가 있어요.', 409)

        from app.routes.study import finish_session
        from app.routes.mainpage import api_user_study_history
        from app.routes.farm import session_summary

        if 'finish' not in state:
            state['finish'] = _bridge(finish_session, path='/study/sessions/x/finish', session_id=sid)
            _save(state)

        graded = [a for q in state['questions'] if _gradable(q) for a in state['attempts'].get(q['id'], [])]
        if 'history' not in state:
            # 기존 결과 화면과 같이 재출제를 포함한 문제 시도 수를 보낸다(XP = 정답x5 + 오답x2)
            h = _bridge(api_user_study_history, path='/mainpage/user_study_history',
                        json={'correct_cnt': sum(1 for a in graded if a['correct']),
                              'incorrect_cnt': sum(1 for a in graded if not a['correct'])})
            state['history'] = {
                'attend': h.get('attend'), 'daily_mission_complete': h.get('daily_mission_complete'),
                'exp': h.get('exp'), 'daily_progress': h.get('daily_progress'),
                'goals': [{k: g.get(k) for k in ('name', 'level', 'badge_img')} for g in h.get('goals') or []],
            }
            _save(state)   # XP·출석은 멱등이 아니므로 곧바로 남긴다

        try:
            farm = _bridge(session_summary, method='GET', path='/farm/session-summary',
                           query={'session_id': sid})
        except Exception:
            db.session.rollback()
            _log.warning('세션 요약 실패 (학습 저장은 정상)', exc_info=True)
            farm = {}

        state['result'] = _build_result(user_id, state, farm)
        _save(state)
        cache.delete(_cur_key(user_id, state['mode']))
        return state['result']


def _build_result(user_id, state, farm):
    from app.services.game.farm_v2.query import _streak_state
    from app.services.study_day import logical_today
    from app.services.v2.home import _week

    after = _fresh_level(user_id)
    before = state['level_before']
    bd_b, bd_a = before['score_breakdown'], after['score_breakdown']
    delta = {k: max(0, bd_a[k] - bd_b[k]) for k in bd_a}

    first = []   # 단어별 첫 시도 결과
    for uv in state['words']:
        tries = [state['attempts'][q['id']][0]['correct'] for q in state['questions']
                 if q['user_voca_id'] == uv and _gradable(q) and state['attempts'].get(q['id'])]
        if tries:
            first.append(all(tries))

    now = dt.datetime.utcnow()
    st = _streak_state(user_id, now)
    today = logical_today(now)
    history = state.get('history') or {}
    gem_after = _gem(user_id)
    lv_b, lv_a = before['level'], after['level']
    return {
        'session_id': state['session_id'],
        'mode': state['mode'],
        'summary': {
            'word_count': len(first),
            'correct_count': sum(1 for ok in first if ok),   # 첫 시도에 맞힌 단어
            'best_run': state['best_run'],
            'planted': len(farm.get('planted') or []),
            'watered': delta['watered'],
            'harvested': delta['harvested'],
            'grown': farm.get('grown') or [],
        },
        'level': {'before': lv_b, 'after': lv_a, 'score_gained': max(0, lv_a['score'] - lv_b['score']),
                  'leveled_up': lv_a['lv'] > lv_b['lv'], 'breakdown_delta': delta},
        'streak': {
            'days': int(st['current']), 'best': int(st['best']),
            'week': _week(user_id, today), 'week_end': today.isoformat(),
            'qualified_now': state['streak_qualified_now'],
            'show_screen': state['streak_qualified_now'] and int(st['current']) > 0,
            'milestone': state['milestone'],
        },
        'first_study_today': bool(history.get('attend')),
        'daily_mission_complete': bool(history.get('daily_mission_complete')),
        'daily_progress': history.get('daily_progress'),
        'gem': {'before': state['gem_before'], 'after': gem_after},
        'rewards': state['rewards'],
        'achievements': history.get('goals') or [],
        'quest': (state.get('finish') or {}).get('onboarding_mission'),
    }
