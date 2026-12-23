"""결제 위조 차단: 클라이언트가 보낸 quantity 로 배수 지급하지 않는다 · 서명 없는 iOS 영수증 거부.

리허설 DB(heyvoca_user_launch)에서 돌린다. 스토어 호출은 가짜로 바꾼다.
    docker exec -e DATABASE_URL=mysql+pymysql://voca:voca%21%4034@mysql:3306/heyvoca_user_launch \
        heyvoca_back_hv2 python3 -m pytest tests/test_purchase_forgery.py -q
"""
import base64
import json
import uuid

import pytest


@pytest.fixture(scope='module')
def app():
    try:
        from app import create_app, db
        from app.models.models import Product
        _app = create_app()
        _app.config['TESTING'] = True
        _app.config['RATELIMIT_ENABLED'] = False
        with _app.app_context():
            p = Product.query.filter_by(platform='android', is_active=True).first()
            assert p is not None
    except Exception as e:
        pytest.skip('리허설 DB 에 연결할 수 없음: {}'.format(e))
    return _app


@pytest.fixture()
def user(app):
    from app import db
    from app.models.models import User, GemLog, Purchase
    from app.utils.jwt_utils import generate_access_token
    with app.app_context():
        code = uuid.uuid4().hex[:12]
        u = User(level_id=None, email='buy-{}@test.local'.format(code), google_id=None, username=None,
                 name='buy', phone=None, last_logged_at=None, refresh_token=None, code=code,
                 book_cnt=0, gem_cnt=0, set_goal_cnt=0)
        u.invite_code = 'BY' + code[:8].upper()
        db.session.add(u)
        db.session.commit()
        uid = u.id
        token = generate_access_token(uid)
    yield uid, {'Authorization': 'Bearer {}'.format(token)}
    with app.app_context():
        db.session.query(Purchase).filter(Purchase.user_id == uid).delete()
        db.session.query(GemLog).filter(GemLog.user_id == uid).delete()
        db.session.query(User).filter(User.id == uid).delete()
        db.session.commit()


def test_android_client_quantity_ignored(app, user, monkeypatch):
    from app.models.models import Product, User
    from app.routes import purchase as P
    uid, headers = user
    monkeypatch.setattr(P, 'verify_android_receipt', lambda data: {'success': True, 'data': {}})  # Google: quantity 생략
    with app.app_context():
        prod = Product.query.filter_by(platform='android', is_active=True).first()
        pid, gems = prod.product_id, prod.gem_amount
    r = app.test_client().post('/purchase/verify', headers=headers, json={
        'productId': pid, 'transactionId': 'GPA.test-' + uuid.uuid4().hex, 'platform': 'android',
        'purchaseToken': 'x', 'packageName': 'x', 'orderId': 'x', 'quantity': 50})
    assert r.status_code == 200, r.get_data(as_text=True)
    with app.app_context():
        assert User.query.get(uid).gem_cnt == gems          # 50배가 아니라 1개분


def test_ios_unsigned_receipt_rejected(app, user):
    from app.models.models import User
    uid, headers = user
    payload = {'transactionId': '2000', 'originalTransactionId': '2000', 'bundleId': 'com.ghmate.heyvoca',
               'productId': 'com.heyvoca.gems_10', 'quantity': 99, 'type': 'Consumable'}
    enc = lambda d: base64.urlsafe_b64encode(json.dumps(d).encode()).decode().rstrip('=')  # noqa: E731
    forged = '.'.join([enc({'alg': 'ES256'}), enc(payload), 'c2ln'])
    r = app.test_client().post('/purchase/verify', headers=headers, json={
        'productId': 'com.heyvoca.gems_10', 'transactionId': '2000', 'originalTransactionId': '2000',
        'platform': 'ios', 'transactionReceipt': forged, 'bundleId': 'com.ghmate.heyvoca'})
    assert r.status_code == 400
    with app.app_context():
        assert User.query.get(uid).gem_cnt == 0


def test_bookstore_charged_without_flag_for_new_client(app, user):
    """새 앱(1.2.0)이 chargeGem 없이 /vocaBooks 를 직접 불러도 서버가 차감한다 → 보석 0 이면 거절."""
    from app.models.models import Bookstore, UserVocaBook
    uid, headers = user
    with app.app_context():
        bs = Bookstore.query.filter(Bookstore.hide != 'Y').first()
        if bs is None:
            pytest.skip('서점 단어장 없음')
        bid, name = bs.id, bs.name
    h = dict(headers, **{'X-App-Version': '1.2.0'})
    r = app.test_client().post('/vocaBooks', headers=h, json={'title': name, 'bookstoreId': bid, 'vocaList': []})
    assert r.status_code == 400 and (r.get_json() or {}).get('reason') == 'gem_short', r.get_data(as_text=True)
    r = app.test_client().post('/user_voca_book/create', headers=h, json={'title': name, 'color': {'main': '#000'}, 'bookstore_id': bid})
    assert r.status_code in (400, 404)
    with app.app_context():
        assert UserVocaBook.query.filter_by(user_id=uid).count() == 0
