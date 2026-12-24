"""기존 사용자 '새 단장 선물': 계산(plan) → 받기(claim, 한 번만) → 되돌리기(revert).

리허설 DB(heyvoca_user_launch)에서만.
    docker exec -e DATABASE_URL=mysql+pymysql://voca:voca%21%4034@mysql:3306/heyvoca_user_launch \
        heyvoca_back_hv2 python3 -m pytest tests/test_relaunch_reward.py -q
"""
import datetime as dt
import threading
import uuid

import pytest


@pytest.fixture(scope='module')
def app():
    try:
        from app import create_app, db
        from app.models.models import RelaunchReward
        _app = create_app()
        _app.config['TESTING'] = True
        with _app.app_context():
            db.session.query(RelaunchReward.user_id).first()
    except Exception as e:
        pytest.skip('리허설 DB 미준비: {}'.format(e))
    return _app


@pytest.fixture()
def uid(app):
    from app import db
    from app.models.models import (User, UserFarmItem, UserFarmItemLog, GemLog, RelaunchReward, FarmItem)
    with app.app_context():
        code = uuid.uuid4().hex[:12]
        u = User(level_id=None, email='rl-{}@test.local'.format(code), google_id=None, username=None, name='rl',
                 phone=None, last_logged_at=None, refresh_token=None, code=code, book_cnt=0, gem_cnt=40,
                 set_goal_cnt=0)
        u.invite_code = 'RL' + code[:8].upper()
        u.created_at = dt.datetime(2026, 1, 1)
        db.session.add(u)
        db.session.flush()
        db.session.add(UserFarmItem(user_id=u.id, item_type=FarmItem.SHOVEL, qty=20))
        db.session.add(UserFarmItem(user_id=u.id, item_type=FarmItem.NUTRIENT, qty=7))
        db.session.commit()
        x = u.id
    yield x
    with app.app_context():
        for m in (RelaunchReward, UserFarmItemLog, UserFarmItem, GemLog):
            db.session.query(m).filter(m.user_id == x).delete(synchronize_session=False)
        db.session.query(User).filter(User.id == x).delete()
        db.session.commit()


def test_plan_claim_once_revert(app, uid):
    from app import db
    from app.models.models import RelaunchReward, User, FarmItem, GemLog
    from app.services import relaunch
    with app.app_context():
        cutoff = dt.datetime(2026, 1, 2)
        dry = relaunch.plan(cutoff)                      # 쓰기 없음
        assert RelaunchReward.query.get(uid) is None
        assert dry['users'] >= 1
        relaunch.plan(cutoff, write=True)
        relaunch.plan(cutoff, write=True)                # 다시 돌려도 1행
        row = RelaunchReward.query.get(uid)
        assert (row.status, row.gift_gem, row.convert_gem) == ('pending', 350, 20 + 14)

        st = relaunch.state(uid)
        assert st['show'] and st['total'] == 384 and st['gems'] == 40

        out = relaunch.claim(uid)
        assert out['gems'] == 40 + 384
        assert relaunch._qty(uid, FarmItem.SHOVEL) == 0 and relaunch._qty(uid, FarmItem.NUTRIENT) == 0
        again = relaunch.claim(uid)                      # 두 번째: 지급 없음
        assert again['gems'] == 424
        assert GemLog.query.filter_by(user_id=uid, source_type='relaunch').count() == 1
        assert relaunch.state(uid)['show'] is False

        rv = relaunch.revert(uid)
        assert rv['reverted'] and rv['gem_taken'] == 384
        db.session.expire_all()
        assert User.query.get(uid).gem_cnt == 40
        assert relaunch._qty(uid, FarmItem.SHOVEL) == 20 and relaunch._qty(uid, FarmItem.NUTRIENT) == 7
        assert RelaunchReward.query.get(uid).status == 'pending'


def test_claim_concurrent_pays_once(app, uid):
    from app import db
    from app.models.models import GemLog, User
    from app.services import relaunch
    with app.app_context():
        relaunch.plan(dt.datetime(2026, 1, 2), write=True)
    res = []

    def go():
        with app.app_context():
            try:
                res.append(relaunch.claim(uid)['gems'])
            except Exception as e:  # noqa: BLE001
                res.append(repr(e))
            finally:
                db.session.remove()
    ts = [threading.Thread(target=go) for _ in range(4)]
    [t.start() for t in ts]
    [t.join() for t in ts]
    with app.app_context():
        assert GemLog.query.filter_by(user_id=uid, source_type='relaunch').count() == 1
        assert User.query.get(uid).gem_cnt == 424


def test_two_step_convert_then_gift(app, uid):
    """새 앱 순서: 아이템 바꾸기(환산만) → 홈 선물 상자(기념 보석만). 각 단계 한 번만."""
    from app import db
    from app.models.models import RelaunchReward, User, FarmItem, GemLog
    from app.services import relaunch
    with app.app_context():
        relaunch.plan(dt.datetime(2026, 1, 2), write=True)
        st = relaunch.state(uid)
        assert st['step'] == 'convert' and st['convert_gem'] == 34 and st['gift_gem'] == 350

        c = relaunch.claim_convert(uid)
        assert c['gems'] == 40 + 34 and c['convert_gem'] == 34
        assert relaunch._qty(uid, FarmItem.SHOVEL) == 0 and relaunch._qty(uid, FarmItem.NUTRIENT) == 0
        assert relaunch.claim_convert(uid)['convert_gem'] == 0          # 두 번째: 지급 없음
        assert RelaunchReward.query.get(uid).status == 'converted'
        st = relaunch.state(uid)
        assert st['show'] and st['step'] == 'gift' and st['total'] == 350

        g = relaunch.claim(uid)
        assert g['gems'] == 424 and g['convert_gem'] == 0
        assert relaunch.claim(uid)['gems'] == 424                       # 두 번째: 지급 없음
        assert GemLog.query.filter_by(user_id=uid, source_type='relaunch_convert').count() == 1
        assert GemLog.query.filter_by(user_id=uid, source_type='relaunch').count() == 1
        assert relaunch.state(uid)['show'] is False

        rv = relaunch.revert(uid)
        assert rv['reverted'] and rv['gem_taken'] == 384
        db.session.expire_all()
        assert User.query.get(uid).gem_cnt == 40 and relaunch._qty(uid, FarmItem.SHOVEL) == 20


def test_revert_after_convert_only(app, uid):
    from app import db
    from app.models.models import RelaunchReward, User, FarmItem
    from app.services import relaunch
    with app.app_context():
        relaunch.plan(dt.datetime(2026, 1, 2), write=True)
        relaunch.claim_convert(uid)
        rv = relaunch.revert(uid)
        assert rv['reverted'] and rv['gem_taken'] == 34
        db.session.expire_all()
        assert User.query.get(uid).gem_cnt == 40 and relaunch._qty(uid, FarmItem.NUTRIENT) == 7
        assert RelaunchReward.query.get(uid).status == 'pending'


def test_convert_concurrent_pays_once(app, uid):
    from app import db
    from app.models.models import GemLog, User
    from app.services import relaunch
    with app.app_context():
        relaunch.plan(dt.datetime(2026, 1, 2), write=True)

    def go():
        with app.app_context():
            try:
                relaunch.claim_convert(uid)
            except Exception:  # noqa: BLE001
                pass
            finally:
                db.session.remove()
    ts = [threading.Thread(target=go) for _ in range(4)]
    [t.start() for t in ts]
    [t.join() for t in ts]
    with app.app_context():
        assert GemLog.query.filter_by(user_id=uid, source_type='relaunch_convert').count() == 1
        assert User.query.get(uid).gem_cnt == 74
