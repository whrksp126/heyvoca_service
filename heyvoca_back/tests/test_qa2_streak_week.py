"""사용자 QA 2차(2026-12-24): 학습 1회 완료로 연속 인정, 선물 주기는 새 앱에 처음 들어온 날부터.

리허설 DB 에서만 돌린다(test_launch_economy.py 머리말과 같은 명령).
"""
import datetime as dt
import uuid

import pytest


@pytest.fixture(scope='module')
def app():
    try:
        from app import create_app, db
        from app.models.models import UserV2Pref
        _app = create_app()
        _app.config['TESTING'] = True
        with _app.app_context():
            db.session.query(UserV2Pref.user_id).first()
    except Exception as e:
        pytest.skip('리허설 DB 에 연결할 수 없거나 마이그레이션 미적용: {}'.format(e))
    return _app


@pytest.fixture()
def uid(app):
    from app import db
    from app.models.models import (CheckIn, FarmEventLog, GemLog, GemRewardClaim, User, UserFarmItem,
                                   UserFarmItemLog, UserStreak, UserV2Pref, UserWeekGift)
    with app.app_context():
        code = uuid.uuid4().hex[:12]
        u = User(level_id=None, email='qa2-{}@test.local'.format(code), google_id=None, username=None,
                 name='qa2', phone=None, last_logged_at=None, refresh_token=None, code=code,
                 book_cnt=0, gem_cnt=0, set_goal_cnt=0)
        u.invite_code = 'Q2' + code[:8].upper()
        db.session.add(u)
        db.session.commit()
        user_id = u.id
    yield user_id
    with app.app_context():
        db.session.rollback()
        for m in (CheckIn, UserStreak, UserV2Pref, UserWeekGift, GemRewardClaim, GemLog,
                  UserFarmItemLog, UserFarmItem, FarmEventLog):
            db.session.query(m).filter(m.user_id == user_id).delete(synchronize_session=False)
        db.session.query(User).filter(User.id == user_id).delete()
        db.session.commit()


def _today(uid):
    from app.services.game.farm_v2 import localday
    return localday.local_day(dt.datetime.utcnow(), localday.get_timezone(uid))


def _mark(uid, days, today):
    from app import db
    from app.models.models import CheckIn
    for n in days:
        row = CheckIn(user_id=uid, attendence_date=today - dt.timedelta(days=n), today_study_complete=True)
        row.streak_qualified, row.correct_word_cnt = True, 5
        db.session.add(row)
    db.session.commit()


def test_session_complete_qualifies_today_once(app, uid):
    from app.models.models import CheckIn
    from app.services.game.farm_v2 import streak_v2
    with app.app_context():
        r1 = streak_v2.record_session_complete(uid)
        assert r1['qualified_now'] is True and r1['streak'] == 1
        r2 = streak_v2.record_session_complete(uid)
        assert r2['qualified_now'] is False and r2['streak'] == 1
        row = CheckIn.query.filter_by(user_id=uid, attendence_date=_today(uid)).one()
        assert row.streak_qualified is True


def test_session_complete_continues_old_streak(app, uid):
    from app.services.game.farm_v2 import streak_v2
    with app.app_context():
        _mark(uid, range(1, 11), _today(uid))     # 어제까지 10일
        assert streak_v2.record_session_complete(uid)['streak'] == 11


def test_week_starts_from_first_new_app_day(app, uid):
    """예전 앱에서 40일 이어 온 사용자 — 새 앱 첫날 주기는 1일째, 선물은 하나도 열 수 없다."""
    from app.services.v2 import prefs
    from app.services.v2.weekfarm import build_week
    with app.app_context():
        today = _today(uid)
        _mark(uid, range(0, 40), today)
        w = build_week(uid)
        assert w['week_start'] == today.isoformat() and w['today_idx'] == 0 and w['stage'] == 1
        assert not any(d['gift'] and d['gift']['state'] == 'ready' for d in w['days'])
        assert w['late_gift'] is None
        assert prefs.get(uid)['week_anchor'] == today.isoformat()
        assert w['harvest_total'] == 5            # 수확 상자는 예전 기록까지(40일 → 7일 5번)


def test_week_anchor_in_past_counts_from_anchor(app, uid):
    from app.services.v2 import prefs
    from app.services.v2.weekfarm import build_week
    with app.app_context():
        today = _today(uid)
        _mark(uid, range(0, 20), today)
        prefs.update(uid, week_anchor=(today - dt.timedelta(days=2)).isoformat())
        w = build_week(uid)
        assert w['today_idx'] == 2 and w['stage'] == 3
        ready = [i for i, d in enumerate(w['days']) if d['gift'] and d['gift']['state'] == 'ready']
        assert ready == [2]


def test_open_gift_respects_anchor(app, uid):
    from app.services.v2 import weekfarm
    with app.app_context():
        today = _today(uid)
        _mark(uid, range(0, 30), today)
        weekfarm.build_week(uid)                   # 기준일 = 오늘
        with pytest.raises(weekfarm.WeekGiftError):
            weekfarm.open_gift(uid, (today - dt.timedelta(days=2)).isoformat())
