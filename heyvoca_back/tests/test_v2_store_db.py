"""v2 사용자 값 Redis → DB 이전: 프로필 값·콤보·선물 기록·헷갈린 단어.

리허설 DB(heyvoca_user_launch, 마이그레이션 a2c4e6f8b013 적용)에서 돌린다 — 공유 로컬 DB 에는 돌리지 않는다.
    docker exec -e DATABASE_URL=mysql+pymysql://voca:voca%21%4034@mysql:3306/heyvoca_user_launch \
        heyvoca_back_hv2 python3 -m pytest tests/test_v2_store_db.py -q
"""
import datetime as dt
import uuid

import pytest


@pytest.fixture(scope='module')
def app():
    try:
        from app import create_app, db
        from app.models.models import UserWeekGift
        _app = create_app()
        _app.config['TESTING'] = True
        with _app.app_context():
            db.session.query(UserWeekGift.id).first()
    except Exception as e:
        pytest.skip('리허설 DB 에 연결할 수 없거나 마이그레이션 미적용: {}'.format(e))
    return _app


@pytest.fixture()
def uid(app):
    from app import cache, db
    from app.models.models import User, UserV2Pref, UserComboLang, UserWeekGift, UserConfusedPair
    with app.app_context():
        code = uuid.uuid4().hex[:12]
        user = User(level_id=None, email='v2store-{}@test.local'.format(code), google_id=None,
                    username=None, name='v2store', phone=None, last_logged_at=None,
                    refresh_token=None, code=code, book_cnt=0, gem_cnt=0, set_goal_cnt=0)
        user.invite_code = 'VS' + code[:8].upper()
        db.session.add(user)
        db.session.commit()
        u = user.id
    yield u
    with app.app_context():
        for m in (UserV2Pref, UserComboLang, UserWeekGift, UserConfusedPair):
            db.session.query(m).filter(m.user_id == u).delete(synchronize_session=False)
        db.session.query(User).filter(User.id == u).delete()
        db.session.commit()
        for k in ('v2:pref:%s' % u, 'v2:combo:%s:en' % u, 'v2:confused:%s' % u, 'v2:gifts:%s' % u):
            cache.delete(k)


def test_prefs_db_and_redis_carryover(app, uid):
    from app import cache
    from app.models.models import UserV2Pref
    from app.services.v2 import prefs
    with app.app_context():
        cache.set('v2:pref:%s' % uid, {'avatar': 'sad', 'theme': 'mint'}, timeout=0)
        assert prefs.get(uid)['avatar'] == 'sad'            # 옮기기 전 Redis 값을 읽는다
        prefs.update(uid, motto='hi', bogus='x')
        row = UserV2Pref.query.get(uid)
        assert row.data == {'avatar': 'sad', 'theme': 'mint', 'motto': 'hi'}   # Redis 값을 이어받아 DB 에 적음
        cache.delete('v2:pref:%s' % uid)
        got = prefs.get(uid)
        assert (got['avatar'], got['motto'], got['frame']) == ('sad', 'hi', 'wood')   # Redis 없어도 유지
        assert prefs.push_recent(uid, 'apple')[:1] == ['apple']
        assert prefs.get(uid)['recent_search'][:1] == ['apple']


def test_combo_apply_restore_forfeit(app, uid):
    from app.services.v2 import combo
    with app.app_context():
        for _ in range(20):
            combo.apply(uid, True)
        s = combo.apply(uid, False)
        assert (s['current'], s['best'], s['at_risk'], s['status']) == (0, 20, 20, 'AT_RISK')
        assert combo.restore(uid) is True
        s = combo.state(uid)
        assert (s['current'], s['at_risk']) == (20, None)
        assert combo.restore(uid) is False
        combo.apply(uid, False)
        combo.forfeit(uid)
        assert combo.state(uid)['at_risk'] is None


def test_combo_seed_from_redis(app, uid):
    from app import cache
    from app.services.v2 import combo
    with app.app_context():
        cache.set('v2:combo:%s:en' % uid, {'current': 7, 'best': 33, 'at_risk': None}, timeout=0)
        s = combo.state(uid)
        assert (s['current'], s['best']) == (7, 33)
        cache.delete('v2:combo:%s:en' % uid)
        assert combo.state(uid)['best'] == 33   # DB 에 옮겨졌다


def test_week_gift_unique(app, uid):
    from sqlalchemy.exc import IntegrityError
    from app import db
    from app.models.models import UserWeekGift
    from app.services.v2.weekfarm import _opened
    with app.app_context():
        day = dt.date(2026, 12, 20)
        db.session.add(UserWeekGift(user_id=uid, gift_date=day, kind='gem', amount=2))
        db.session.commit()
        db.session.add(UserWeekGift(user_id=uid, gift_date=day, kind='gem', amount=1))
        with pytest.raises(IntegrityError):
            db.session.commit()
        db.session.rollback()
        assert _opened(uid, [day])[day.isoformat()] == {'kind': 'gem', 'amount': 2}


def test_confused_upsert_and_legacy_merge(app, uid):
    from app import cache
    from app.models.models import UserConfusedPair
    from app.services.v2.stats import add_confused, _confused_data
    with app.app_context():
        add_confused(uid, 10, 9)
        add_confused(uid, 9, 10)
        add_confused(uid, 5, 5)          # 같은 단어는 무시
        r = UserConfusedPair.query.filter_by(user_id=uid).all()
        assert [(x.uv_a, x.uv_b, x.count) for x in r] == [(9, 10, 2)]
        cache.set('v2:confused:%s' % uid, {'10|9': {'count': 3, 'last': '2026-12-01T00:00:00'}}, timeout=0)
        assert _confused_data(uid)['9|10']['count'] == 5    # 예전 문자열 정렬 키도 합친다
