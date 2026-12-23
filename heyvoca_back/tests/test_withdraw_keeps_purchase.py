"""탈퇴해도 결제 기록은 남는다(계정 연결만 해제) · 같은 영수증은 재가입 계정에 지급되지 않는다.

리허설 DB(heyvoca_user_launch)에서 돌린다. 스토어 호출은 가짜로 바꾼다.
    docker exec -e DATABASE_URL=mysql+pymysql://voca:voca%21%4034@mysql:3306/heyvoca_user_launch \
        heyvoca_back_hv2 python3 -m pytest tests/test_withdraw_keeps_purchase.py -q
"""
import uuid

import pytest


@pytest.fixture(scope='module')
def app():
    try:
        from app import create_app
        from app.models.models import GemLog, Product, Purchase
        _app = create_app()
        _app.config['TESTING'] = True
        _app.config['RATELIMIT_ENABLED'] = False
        with _app.app_context():
            assert Product.query.filter_by(platform='android', is_active=True).first() is not None
            Purchase.query.filter(Purchase.withdrawn_user_id.isnot(None)).first()
            GemLog.query.filter(GemLog.withdrawn_user_id.isnot(None)).first()
    except Exception as e:
        pytest.skip('리허설 DB 에 연결할 수 없음: {}'.format(e))
    return _app


@pytest.fixture()
def users(app):
    from app import db
    from app.models.models import GemLog, Purchase, User, UserLifecycleEvent
    from app.utils.jwt_utils import generate_access_token
    made = []

    def make():
        with app.app_context():
            code = uuid.uuid4().hex[:12]
            u = User(level_id=None, email='wd-{}@test.local'.format(code), google_id=None, username=None,
                     name='wd', phone=None, last_logged_at=None, refresh_token=None, code=code,
                     book_cnt=0, gem_cnt=0, set_goal_cnt=0)
            u.invite_code = 'WD' + code[:8].upper()
            db.session.add(u)
            db.session.commit()
            made.append(u.id)
            return u.id, {'Authorization': 'Bearer {}'.format(generate_access_token(u.id))}

    yield make
    with app.app_context():
        for model in (Purchase, GemLog):
            db.session.query(model).filter(
                model.user_id.in_(made) | model.withdrawn_user_id.in_(made)).delete(synchronize_session=False)
        db.session.query(UserLifecycleEvent).filter(
            UserLifecycleEvent.user_id.in_(made)).delete(synchronize_session=False)
        db.session.query(User).filter(User.id.in_(made)).delete(synchronize_session=False)
        db.session.commit()


def test_withdraw_keeps_purchase_and_blocks_receipt_reuse(app, users, monkeypatch):
    from app import db
    from app.models.models import GemLog, GemReason, Product, Purchase, User
    from app.routes import purchase as P
    from app.utils.gem import change_gem
    monkeypatch.setattr(P, 'verify_android_receipt', lambda data: {'success': True, 'data': {}})
    uid, headers = users()
    with app.app_context():
        pid = Product.query.filter_by(platform='android', is_active=True).first().product_id
    body = {'productId': pid, 'transactionId': 'GPA.test-' + uuid.uuid4().hex, 'platform': 'android',
            'purchaseToken': 'x', 'packageName': 'x', 'orderId': 'x'}
    client = app.test_client()
    r = client.post('/purchase/verify', headers=headers, json=body)
    assert r.status_code == 200, r.get_data(as_text=True)
    with app.app_context():
        change_gem(uid, 1, GemReason.ACHIEVEMENT, '출석 보상')
        db.session.commit()

    r = client.delete('/auth/withdraw', headers=headers)
    assert r.status_code == 200, r.get_data(as_text=True)

    with app.app_context():
        assert User.query.filter(User.id == uid).first() is None
        p = Purchase.query.filter_by(transaction_id=body['transactionId']).one()
        assert p.user_id is None and p.withdrawn_user_id == uid
        assert GemLog.query.filter(GemLog.user_id == uid).count() == 0
        kept = GemLog.query.filter(GemLog.withdrawn_user_id == uid).all()
        assert [(g.reason, g.user_id, g.source_id) for g in kept] == [(GemReason.IAP_PURCHASE, None, p.id)]

    # 재가입 계정이 같은 영수증을 내도 지급 0
    again, again_headers = users()
    r = client.post('/purchase/verify', headers=again_headers, json=body)
    assert r.status_code == 400, r.get_data(as_text=True)
    with app.app_context():
        assert User.query.filter(User.id == again).one().gem_cnt == 0
        assert Purchase.query.filter_by(transaction_id=body['transactionId']).count() == 1
        assert GemLog.query.filter(GemLog.user_id == again, GemLog.reason == GemReason.IAP_PURCHASE).count() == 0
