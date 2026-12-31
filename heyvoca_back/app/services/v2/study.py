"""v2 학습 세션 (/v2/study/*). 계약: docs/V2_STUDY_API.md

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
from app.models.models import User, UserVoca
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
    from app.routes.study import get_recommend
    from app.services.game.farm_v2.query import rotten_user_voca_ids
    from app.services.recommend.pool import build_candidate_pool

    pool = build_candidate_pool(user_id, None)
    # 1) 복습 예정일이 지난·오늘인 단어(망각곡선 기준 가장 오래 밀린 순) 먼저
    due = sorted((it for it in pool if it.bucket in ('overdue', 'today')), key=_next_review)[:count]
    due_ids = {it.user_voca_id for it in due}
    # 2) 모자라면 기존 앱(prod)과 같은 추천(/study/recommend review — FSRS '다음 차례' 우선)으로 채운다
    data = _bridge(get_recommend, method='GET', path='/study/recommend',
                   query={'mode': 'review', 'type': 'quick', 'count': str(count)})
    fill = [it for it in (data.get('items') or []) if it['user_voca_id'] not in due_ids]
    items = _review_items(due) + fill[:count - len(due)]
    # 3) 그래도 모자라면 예정일 전인 썩은 단어로
    if len(items) < count:
        chosen = {it['user_voca_id'] for it in items}
        rest = [it for it in pool if it.bucket != 'new' and it.user_voca_id not in chosen]
        rotten = rotten_user_voca_ids(user_id, [it.user_voca_id for it in rest])
        extra = sorted((it for it in rest if it.user_voca_id in rotten), key=_next_review)
        items = items + _review_items(extra[:count - len(items)])
    random.shuffle(items)
    return data['session_id'], items


# ── 새 단어 직접 고르기 ──

def new_candidates(user_id, limit=60):
    """아직 안 심은 단어 목록(담은 순) — 설정 '매번 직접 고르기'의 고르는 화면용."""
    from app.services.recommend.pool import build_candidate_pool
    from app.services.v2.learn_words import meaning_text
    from app.services.v2.word_level import levels
    pool = sorted((it for it in build_candidate_pool(user_id, None) if it.bucket == 'new'), key=lambda it: it.user_voca_id)
    total = len(pool)
    pool = pool[:limit]
    lv = levels([it.voca_id for it in pool])
    return {'total': total, 'words': [
        {'id': it.user_voca_id, 'word': it.word, 'meaning': meaning_text(it.meanings),
         'level': (lv.get(it.voca_id) or (None, None))[1]} for it in pool]}


# ── 시작 / 복원 ──

def _pick_focus(user_id, ids, count):
    """정해진 단어만 복습(통계 '취약 단어 복습하기'·한 단어 복습). 풀에 없는(지운) 단어는 뺀다."""
    from app.routes.study import create_session
    from app.services.recommend.pool import build_candidate_pool
    want = list(dict.fromkeys(ids))[:count]
    by_id = {it.user_voca_id: it for it in build_candidate_pool(user_id, None) if it.bucket != 'new'}
    items = _review_items([by_id[i] for i in want if i in by_id])
    if not items:
        return None, []
    data = _bridge(create_session, path='/study/sessions', json={'test_type': 'quick'})
    random.shuffle(items)
    return data['session_id'], items


def _pick_book(user_id, book_id, scope, count, ids):
    """단어장 골라 학습 — (session_id, items, 상태에 더할 값). 단어가 없으면 session_id 는 None."""
    from app.routes.study import create_session
    from app.services.v2 import book_study
    from app.services.v2.catalog import CatalogError
    if scope not in book_study.SCOPES:
        raise StudyError('invalid_scope', '어떤 단어를 학습할지 알 수 없어요.')
    try:
        book_id, cands = book_study.pick(user_id, str(book_id), scope, count, ids)
    except CatalogError as e:
        raise StudyError(e.code, e.message, e.status)
    if not cands:
        return None, [], {}
    data = _bridge(create_session, path='/study/sessions', json={'test_type': 'quick', 'book_ids': [book_id]})
    return data['session_id'], _review_items(cands), {
        'book': book_id,
        'practice': [it.user_voca_id for it in cands if book_study.is_practice(it.bucket)],
        'new_ids': [it.user_voca_id for it in cands if it.bucket == 'new'],
    }


def book_options(user_id, book_id):
    from app.services.v2 import book_study
    from app.services.v2.catalog import CatalogError
    try:
        return book_study.options(user_id, str(book_id or 'all'))
    except CatalogError as e:
        raise StudyError(e.code, e.message, e.status)


def start_session(user_id: UUID, mode, count=None, force=False, ids=None, focus=None, book_id=None, scope=None):
    if mode not in MODES:
        raise StudyError('invalid_mode', 'mode 는 review 또는 plant 여야 해요.')
    test_type, default, maximum = MODES[mode]
    book = {}
    if book_id:
        from app.services.v2.book_study import MAX_WORDS
        if mode != 'review':
            raise StudyError('invalid_mode', '단어장 학습은 review 만 돼요.')
        maximum = MAX_WORDS
    try:
        count = max(1, min(int(count), maximum)) if count is not None else default
    except (TypeError, ValueError):
        raise StudyError('invalid_count', 'count 는 숫자여야 해요.')

    level_before = _fresh_level(user_id)
    gem_before = _gem(user_id)

    if book_id:
        ids = [int(x) for x in (ids or []) if str(x).isdigit()]
        session_id, items, book = _pick_book(user_id, book_id, scope or 'all', count, ids)
    elif mode == 'review' and (focus == 'weak' or ids):
        if focus == 'weak':
            from app.services.v2.stats import weak_ids
            ids = weak_ids(user_id)
        ids = [int(x) for x in (ids or []) if str(x).isdigit()]
        session_id, items = _pick_focus(user_id, ids, count)
    elif mode == 'review':
        session_id, items = _pick_review(user_id, count)
    else:
        from app.routes.study import get_recommend
        from app.services.v2 import prefs
        order = prefs.get(user_id).get('new_order') or 'random'
        query = {'mode': mode, 'type': test_type, 'count': str(count)}
        ids = [int(x) for x in (ids or []) if str(x).isdigit()][:maximum]
        if ids:
            query['order'], query['ids'] = 'pick', ','.join(map(str, ids))
        elif order in ('added', 'level'):
            query['order'] = order
        if force or ids:
            query['force'] = '1'
        data = _bridge(get_recommend, method='GET', path='/study/recommend', query=query)
        session_id, items = data['session_id'], data.get('items') or []

    questions, words = Q.build_questions(user_id, mode, items)
    from app.services.v2.learn_words import build_words
    learn_words = build_words(user_id, items, easy=(mode == 'plant')) if questions else []
    if book:
        new_ids = set(book['new_ids'])
        for w in learn_words:
            w['is_new'] = w['id'] in new_ids   # 처음 보는 단어는 문제 앞에 단어 카드를 먼저 보여 준다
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
        'learn_words': learn_words, 'records': [], **book,
    }
    _save(state)
    if not book:
        cache.set(_cur_key(user_id, mode), session_id, timeout=TTL)
    out = public_session(state)
    out['words'] = learn_words
    return out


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
        if state.get('records') is not None and 'learn_words' in state:
            if not state['records']:
                raise StudyError('not_finished', '아직 푼 문제가 없어요.', 409)
        elif not _progress(state)['finished']:
            raise StudyError('not_finished', '아직 풀지 않은 문제가 있어요.', 409)

        from app.routes.study import finish_session
        from app.routes.mainpage import api_user_study_history
        from app.routes.farm import session_summary

        if 'finish' not in state:
            state['finish'] = _bridge(finish_session, path='/study/sessions/x/finish', session_id=sid)
            _save(state)

        if 'learn_words' in state:
            graded = [r for r in state['records'] if r.get('graded', True)]
        else:
            graded = [a for q in state['questions'] if _gradable(q) for a in state['attempts'].get(q['id'], [])]
        if 'history' not in state:
            # 기존 결과 화면과 같이 재출제를 포함한 문제 시도 수를 보낸다(XP = 정답x5 + 오답x2)
            from flask import g
            g.effort_session = sid   # 노력왕은 세션 완료에서 부를 때만 센다(routes/mainpage.py)
            h = _bridge(api_user_study_history, path='/mainpage/user_study_history',
                        json={'correct_cnt': sum(1 for a in graded if a['correct']),
                              'incorrect_cnt': sum(1 for a in graded if not a['correct'])})
            state['history'] = {
                'attend': h.get('attend'), 'daily_mission_complete': h.get('daily_mission_complete'),
                'exp': h.get('exp'), 'daily_progress': h.get('daily_progress'),
                'goals': [{k: g.get(k) for k in ('name', 'level', 'badge_img')} for g in h.get('goals') or []],
            }
            _save(state)   # XP·출석은 멱등이 아니므로 곧바로 남긴다

        if 'perfect' not in state:
            state['perfect'] = _perfect_gem(user_id, state)
            if state['perfect']:
                state['rewards'].append(state['perfect'])
            _save(state)

        if 'streak_done' not in state:
            # 학습 1회 완료 = 오늘 연속 학습 인정(정답 수와 무관). 실패해도 결과 화면은 막지 않는다.
            try:
                from app.services.game.farm_v2 import streak_v2
                streak_v2.record_session_complete(user_id)
                state['streak_done'] = True
                _save(state)
            except Exception:  # noqa: BLE001
                db.session.rollback()
                _log.warning('세션 완료 연속 인정 실패', exc_info=True)

        try:
            farm = _bridge(session_summary, method='GET', path='/farm/session-summary',
                           query={'session_id': sid})
        except Exception:
            db.session.rollback()
            _log.warning('세션 요약 실패 (학습 저장은 정상)', exc_info=True)
            farm = {}

        state['result'] = _build_result(user_id, state, farm)
        _save(state)
        if state.get('book'):
            from app.services.v2.book_study import mark_seen
            mark_seen(user_id, state['book'], {r['user_voca_id'] for r in state['records']})
        else:
            cache.delete(_cur_key(user_id, state['mode']))
        return state['result']


def _new_word_gem(user_id, user_voca_id):
    """새 단어를 밭에 심은 순간 보석(1.2.0). 사전 단어당 평생 1회 — 지웠다 다시 넣어도 다시 안 준다.
    직접 만든 단어(voca_id 없음)는 주지 않는다. 지급 실패가 학습 기록을 막지 않는다."""
    from app.services import economy
    if not economy.v2_economy():
        return None
    row = db.session.query(UserVoca.voca_id, UserVoca.dict_lang).filter(
        UserVoca.id == user_voca_id, UserVoca.user_id == user_id).first()
    if not row or not row[0] or (row[1] or 'en') not in ('en', 'ja'):
        return None   # 직접 만든 단어·글자(가나) 학습은 제외
    try:
        bal = economy.claim_gem(user_id, 'new_word', '%s:%s' % (row[1] or 'en', row[0]),
                                economy.NEW_WORD_GEM, '새 단어 심기 보상')
        db.session.commit()
    except Exception:  # noqa: BLE001
        db.session.rollback()
        _log.warning('새 단어 보석 실패 user_voca_id=%s', user_voca_id, exc_info=True)
        return None
    if bal is None:
        return None
    return {'kind': 'GEM', 'amount': economy.NEW_WORD_GEM, 'balance': bal, 'why': 'NEW_WORD'}


def _first_tries(state):
    """단어별 첫 채점 결과 목록(결과 화면 summary 와 같은 기준)."""
    first = []
    if 'learn_words' in state:
        seen = {}
        for r in state['records']:
            if r.get('graded', True):
                seen.setdefault(r['user_voca_id'], r['correct'])
        return list(seen.values())
    for uv in state['words']:
        tries = [state['attempts'][q['id']][0]['correct'] for q in state['questions']
                 if q['user_voca_id'] == uv and _gradable(q) and state['attempts'].get(q['id'])]
        if tries:
            first.append(all(tries))
    return first


def _perfect_gem(user_id, state):
    """단어 학습(review)을 전부 첫 시도에 맞혔을 때 보석(1.2.0). 세션당 1회, 최소 단어 수 조건."""
    from app.services import economy
    if state.get('mode') != 'review' or state.get('book') or not economy.v2_economy():
        return None
    first = _first_tries(state)
    if len(first) < economy.PERFECT_MIN_WORDS or not all(first):
        return None
    try:
        bal = economy.claim_gem(user_id, 'perfect', state['session_id'], economy.PERFECT_GEM,
                                '단어 학습 전부 정답 보상')
        db.session.commit()
    except Exception:  # noqa: BLE001
        db.session.rollback()
        _log.warning('전부 정답 보석 실패 session=%s', state.get('session_id'), exc_info=True)
        return None
    if bal is None:
        return None
    return {'kind': 'GEM', 'amount': economy.PERFECT_GEM, 'balance': bal, 'why': 'PERFECT'}


def _build_result(user_id, state, farm):
    from app.services.game.farm_v2.query import _streak_state
    from app.services.study_day import logical_today
    from app.services.v2.home import _week

    after = _fresh_level(user_id)
    before = state['level_before']
    bd_b, bd_a = before['score_breakdown'], after['score_breakdown']
    delta = {k: max(0, bd_a[k] - bd_b[k]) for k in bd_a}

    first = _first_tries(state)   # 단어별 첫 시도 결과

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
    }


# ── v2 학습 화면(단어 묶음 흐름) 답안 기록 ──
# 프론트가 단어 묶음(words)으로 문제를 만들고 채점한다. 서버는 결과만 받아 기록한다.
#  - record=True : 이 단어의 FSRS 기록(단어당 1회, 서버가 중복을 막는다)
#    review 는 그 단어의 첫 채점 문제, plant 는 '이미 알아요' 확인 또는 익히기를 다 마친 순간에 보낸다.
#  - retry=True  : 복습(틀린 단어 다시) 정답 — 기존 /farm/retry-correct(씨앗 심기 + 최근 오답 해제)
#  - graded=False: 기록 없이 화면 흐름만(신규 단어 '아시나요?' 확인에서 모름 등) — 정답률·콤보에서 뺀다
RECORD_TYPES = {
    'mc': 'multipleChoice', 'match': 'cardMatch', 'spell': 'spellingFill',
    'sentence_en': 'sentenceArrange', 'sentence_ko': 'sentenceTranslate',
}


def record_answer(user_id, sid, body):
    try:
        uv = int(body.get('user_voca_id'))
        time_ms = max(0, min(int(body.get('time_taken_ms') or 0), 600000))
        hint_used = max(0, int(body.get('hint_used') or 0))
    except (TypeError, ValueError):
        raise StudyError('invalid_request', 'user_voca_id / time_taken_ms 는 숫자여야 해요.')
    qtype = RECORD_TYPES.get(body.get('type'))
    if not qtype:
        raise StudyError('invalid_type', '문제 유형을 알 수 없어요.')
    correct = bool(body.get('correct'))
    graded = body.get('graded', True) is not False

    with _locked(sid):
        state = _load(user_id, sid)
        if 'learn_words' not in state:
            raise StudyError('invalid_session', '이 세션은 이 방식으로 기록할 수 없어요.', 409)
        if state.get('result') is not None:
            raise StudyError('session_completed', '이미 끝난 학습이에요.', 409)
        word = state['words'].get(uv) or state['words'].get(str(uv))
        if word is None:
            raise StudyError('word_not_found', '이 학습의 단어가 아니에요.', 404)
        key = uv if uv in state['words'] else str(uv)

        res = {'correct': correct, 'word_recorded': False, 'farm': None, 'combo': None, 'streak': None}
        practice = int(key) in (state.get('practice') or ())   # 단어장 학습의 연습 단어 — 기억 상태를 바꾸지 않는다
        if practice:
            pass
        elif body.get('record') and key not in state['logged']:
            q = {'user_voca_id': key, 'type': qtype}
            log = _record_typed(state, q, correct, time_ms, hint_used)
            state['logged'].append(key)
            res['word_recorded'] = True
            if state['mode'] == 'plant' or int(key) in (state.get('new_ids') or ()):
                gem = _new_word_gem(user_id, int(key))
                if gem:
                    state['rewards'].append(gem)
                    res['gem'] = gem
            if log:
                res['farm'], res['combo'], res['streak'] = log.get('farm'), log.get('combo'), log.get('streak')
                streak = log.get('streak') or {}
                if streak.get('qualified_now'):
                    state['streak_qualified_now'] = True
                if streak.get('milestone'):
                    state['milestone'] = streak['milestone']
                state['rewards'].extend((log.get('farm') or {}).get('rewards') or [])
        elif body.get('retry') and correct and key in state['logged']:
            from app.routes.farm import retry_correct
            try:
                _bridge(retry_correct, path='/farm/retry-correct',
                        json={'user_voca_id': key, 'session_id': sid, 'question_type': qtype})
            except StudyError:
                _log.warning('retry-correct 실패 user_voca_id=%s', key)

        picked = body.get('picked_id')
        if picked and not correct:
            try:
                from app.services.v2.stats import add_confused
                add_confused(user_id, key, int(picked))
            except (TypeError, ValueError):
                pass
        # 언어별 전역 콤보 — 단어 학습(review)의 단어별 첫 풀이만
        if state['mode'] == 'review' and not state.get('book') and res['word_recorded']:
            from app.services.v2 import combo
            res['global_combo'] = combo.apply(user_id, correct)
        if graded:
            state['combo_run'] = state['combo_run'] + 1 if correct else 0
            state['best_run'] = max(state['best_run'], state['combo_run'])
        state['records'].append({'user_voca_id': key, 'type': body.get('type'), 'correct': correct,
                                 'graded': graded, 'hint_used': hint_used, 'time_ms': time_ms})
        res['run'] = state['combo_run']
        _save(state)
        return res


def _record_typed(state, q, correct, time_ms, hint_used):
    from app.routes.study import post_study_log
    word = state['words'][q['user_voca_id']]
    body = {
        'session_id': state['session_id'], 'user_voca_id': q['user_voca_id'],
        'user_voca_book_id': word['user_voca_book_id'], 'question_type': q['type'],
        'was_correct': correct, 'time_taken_ms': time_ms,
    }
    if hint_used:
        body['hint_used'] = hint_used
    try:
        return _bridge(post_study_log, path='/study/log', json=body)
    except StudyError as e:
        if e.status not in (400, 403):
            raise
        _log.warning('study/log %s, 단어 건너뜀 user_voca_id=%s (%s)', e.status, q['user_voca_id'], e.message)
        return {}
