"""GET /v2/home 집계. 읽기 전용(보호권 정산 같은 쓰기는 하지 않는다 — 기존 홈이 /farm/overview 에서 하던 몫).

숫자 정본(기존 홈과 같은 값):
- review_due   : app.services.daily_progress.get_review_due (추천 풀 bucket overdue+today)
- review_done / new_done : daily_progress.get_today_new_done (오늘 로그, state_before new/없음=신규)
- new_target   : 하루 5개 고정(DAILY_NEW_GOAL)
- streak days/best : farm_v2.query._streak_state (current_streak 저장값 + 끊김·멈춤 보정)
- week         : 오늘 포함 최근 7일(오래된 날 -> 오늘), CheckIn 의 streak_qualified/daily_mission_complete/today_study_complete
                 중 하나라도 True 면 학습한 날. (보호권 날은 False — 보호권은 학습이 아니므로)
"""
import datetime as dt
import json

from sqlalchemy import func

from app import db
from app.models.models import User, UserStudyLog, CheckIn
from app.services.v2.level import compute_level

GREAT_MIN_TOTAL = 5      # 정답률 great 판정에 필요한 최소 문제 수(1~2문제짜리 세션 100% 방지)
GREAT_ACCURACY = 0.9
STREAK_CHEER_DAYS = 3
WELCOME_BACK_DAYS = 3
DAILY_TARGET = 10     # 데일리 챌린지: 오늘 학습한 단어 목표


from app.services.economy import DAILY_NEW_GOAL  # noqa: E402 — 홈 카드·보석 지급 공통(5)


def pick_cheer(cleared, last_session, streak_days, days_away):
    """응원 키. 우선순위: cleared > great > streak > welcome_back > default. 순수 함수."""
    if cleared:
        return 'cleared'
    if last_session and last_session['total'] >= GREAT_MIN_TOTAL \
            and last_session['correct'] / float(last_session['total']) >= GREAT_ACCURACY:
        return 'great'
    if streak_days >= STREAK_CHEER_DAYS:
        return 'streak'
    if days_away is not None and days_away >= WELCOME_BACK_DAYS:
        return 'welcome_back'
    return 'default'


def _is_new_state(raw):
    if not raw:
        return True
    try:
        st = json.loads(raw)
        return (not st) or st.get('state') in ('new', None)
    except Exception:
        return False


def last_session_summary(user_id):
    """직전 학습 세션. 세션 = user_study_log.session_id 가 같은 로그 묶음, 가장 최근 로그가 속한 session_id.
    correct/total = 그 묶음의 was_correct 합/건수, new_planted = state_before 가 new/없음이면서 정답인 서로 다른 단어 수.
    at = 그 세션 마지막 로그 시각(UTC ISO, Z). 로그가 없으면 None."""
    last = db.session.query(UserStudyLog.session_id).filter(
        UserStudyLog.user_id == user_id).order_by(UserStudyLog.created_at.desc()).first()
    if not last:
        return None
    rows = db.session.query(UserStudyLog.user_voca_id, UserStudyLog.was_correct,
                            UserStudyLog.state_before, UserStudyLog.created_at).filter(
        UserStudyLog.user_id == user_id, UserStudyLog.session_id == last[0]).all()
    if not rows:
        return None
    planted = set(r[0] for r in rows if r[1] and _is_new_state(r[2]))
    return {
        'at': max(r[3] for r in rows).isoformat() + 'Z',
        'correct': sum(1 for r in rows if r[1]),
        'total': len(rows),
        'new_planted': len(planted),
    }


def _week(user_id, today):
    days = [today - dt.timedelta(days=i) for i in range(6, -1, -1)]
    rows = db.session.query(CheckIn.attendence_date, CheckIn.streak_qualified,
                            CheckIn.daily_mission_complete, CheckIn.today_study_complete).filter(
        CheckIn.user_id == user_id, CheckIn.attendence_date.in_(days)).all()
    studied = {r[0] for r in rows if r[1] or r[2] or r[3]}
    return [d in studied for d in days]


def _today_word_studies(user_id):
    """데일리 챌린지 — 오늘 학습한 단어 수. 학습(세션)마다 단어를 따로 센다:
    같은 단어를 단어 학습과 신규 단어 학습에서 두 번 봤으면 2. 복습도 신규 학습도 모두 챌린지다."""
    from app.services.study_day import logical_day_start_utc
    rows = (db.session.query(UserStudyLog.session_id, UserStudyLog.user_voca_id)
            .filter(UserStudyLog.user_id == user_id,
                    UserStudyLog.created_at >= logical_day_start_utc(dt.datetime.utcnow())).distinct().all())
    return len(rows)


def _today_review_done(user_id, now):
    """오늘 '단어 학습'(test_type=quick 세션)에서 푼 단어 수 — 같은 단어를 다른 회차에서 또 풀어도 센다.

    추천 알고리즘이 그 단어를 다시 낸 것이라 공부한 양이다. 한 회차 안에서 다시 푼 것(틀린 단어 복습)은
    기록이 한 번만 남으므로 (회차, 단어) 쌍으로 센다."""
    from app.services.study_day import logical_day_start_utc
    from app.utils.dict_lang import get_dict_lang
    rows = (db.session.query(UserStudyLog.session_id, UserStudyLog.user_voca_id)
            .filter(UserStudyLog.user_id == user_id,
                    UserStudyLog.dict_lang == get_dict_lang(),
                    UserStudyLog.created_at >= logical_day_start_utc(now),
                    UserStudyLog.test_type == 'quick',
                    # 단어장 골라 학습에서 처음 배운 단어는 '새 단어'로만 센다(두 줄에 겹치지 않게)
                    UserStudyLog.state_before.isnot(None),
                    ~UserStudyLog.state_before.like('%"state": "new"%')).distinct().all())
    return len(rows)


def _today_review_target(user_id, now, fresh):
    from app import cache
    from app.services.study_day import logical_today
    from app.utils.dict_lang import get_dict_lang
    key = 'v2:review_target:%s:%s:%s' % (user_id, get_dict_lang(), logical_today(now).isoformat())
    got = cache.get(key)
    if got is None:
        got = int(fresh)
        cache.set(key, got, timeout=60 * 60 * 30)
    return int(got)


def settle_streak(user_id, now=None):
    """빈 날 정산(보호권 자동 소모·멈춤·끊김)을 화면을 열 때 먼저 한다 — 예전 /farm 개요와 같은 순서.
    안 하면 하루 빠진 사용자가 보호권이 있어도 다음 학습 전까지 '0일'로 보인다. 실패해도 홈은 연다."""
    import logging
    from app.services.game.farm_v2 import streak_v2
    try:
        streak_v2.settle_on_visit(user_id, now)
    except Exception:
        db.session.rollback()
        logging.getLogger(__name__).warning('연속 학습 정산 실패', exc_info=True)


def build_home(user_id):
    from app.services.daily_progress import get_review_due, get_today_new_done
    from app.services.game.farm_v2.query import _streak_state
    from app.services.study_day import logical_today, logical_date

    now = dt.datetime.utcnow()
    settle_streak(user_id, now)
    user = db.session.query(User.daily_new_limit, User.created_at).filter(User.id == user_id).first()
    limit = int(user.daily_new_limit) if user and user.daily_new_limit is not None else 20

    new_done, _ = get_today_new_done(user_id)
    review_done = _today_review_done(user_id, now)
    review_left = get_review_due(user_id)
    # 오늘 해야 할 단어 학습 수 — 그날 처음 계산한 '한 것 + 남은 복습 예정(망각곡선 overdue+today)'으로 고정.
    # 그 뒤에 더 공부해도 목표는 늘지 않는다(n 이 m 을 넘을 수 있음, 신규 10/5 처럼).
    review_due = _today_review_target(user_id, now, review_done + review_left)
    # 오늘 새 단어 목표 — 하루 5개로 고정(2026-12-22). 더 배워도 목표는 늘지 않는다(n 이 m 을 넘을 수 있음).
    new_target = DAILY_NEW_GOAL
    cleared = bool(new_target > 0 and new_done >= new_target and review_left == 0)

    st = _streak_state(user_id, now)
    today = logical_today(now)
    studied_today = (new_done + review_done) > 0 or bool(st.get('today_done'))
    streak = {'days': int(st['current']), 'best': int(st['best']), 'studied_today': studied_today,
              'week': _week(user_id, today), 'week_end': today.isoformat()}

    last_at = db.session.query(func.max(UserStudyLog.created_at)).filter(
        UserStudyLog.user_id == user_id).scalar()
    days_away = (today - logical_date(last_at)).days if last_at else None
    last_session = last_session_summary(user_id)

    cheer = pick_cheer(cleared, last_session, streak['days'], days_away)
    acc = None
    if last_session and last_session['total']:
        acc = round(last_session['correct'] * 100.0 / last_session['total'])
    from app.services.v2.account import shields
    from app.services.v2.stats import weak_count
    streak['shields'] = shields(user_id)
    streak['gifts'] = [None] * 7
    from app.services.v2.weekfarm import build_week
    streak['farm'] = build_week(user_id)
    # 단어 학습(복습)은 한 번이라도 배운 단어가 있어야 열린다 — 없으면 신규 단어 학습부터
    from app.models.models import UserStudyLog as _L
    learned_any = db.session.query(_L.id).filter(_L.user_id == user_id).first() is not None
    return {
        'daily': {'done': _today_word_studies(user_id), 'target': DAILY_TARGET},
        'stats': {'weak_count': weak_count(user_id)},
        'gift': None,
        'review_ready': bool(learned_any or review_left),
        'today': {'review_due': review_due, 'review_done': review_done,
                  'new_target': new_target, 'new_done': new_done, 'cleared': cleared},
        'streak': streak,
        'level': compute_level(user_id)['level'],
        'last_session': last_session,
        'cheer': cheer,
        'cheer_params': {'accuracy_pct': acc, 'streak_days': streak['days'], 'days_away': days_away,
                         'new_done': new_done, 'review_due': review_left},
    }
