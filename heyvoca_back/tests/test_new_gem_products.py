"""1.2.0 새 보석 상품: /v2 상점에는 새 3개만, 예전 목록 API 에는 예전 상품만, 새 상품 결제는 행의 gem_amount 대로 지급.

    docker exec -e DATABASE_URL=mysql+pymysql://voca:voca%21%4034@mysql:3306/heyvoca_user_launch \
        heyvoca_back_hv2 python3 -m pytest tests/test_new_gem_products.py -q
"""
import uuid

import pytest

from tests.test_purchase_forgery import app, user  # noqa: F401  (같은 준비 재사용)

NEW = {'com.heyvoca.gems_100': (100, 990), 'com.heyvoca.gems_550': (550, 4900),
       'com.heyvoca.gems_1100': (1100, 9900)}


def test_v2_shop_lists_only_new(app):
    from app.services.v2.catalog import gem_products
    with app.app_context():
        for platform in ('ios', 'android'):
            rows = gem_products(platform)['products']
            got = {r['product_id']: (r['gems'], r['price']) for r in rows}
            assert got == NEW, (platform, got)
            assert [r['gems'] for r in rows] == [100, 550, 1100]


@pytest.mark.parametrize('path', ['/mainpage/products?platform=ios', '/mainpage/products?platform=android',
                                  '/purchase/products?platform=ios', '/purchase/products?platform=android'])
def test_old_lists_exclude_new(app, path):
    r = app.test_client().get(path)
    assert r.status_code == 200, r.get_data(as_text=True)
    body = r.get_json()
    items = body.get('data') or body.get('products') or []
    if isinstance(items, dict):
        items = items.get('products', [])
    ids = {p['product_id'] for p in items}
    assert ids, body
    assert not ids & set(NEW), ids
    assert 'com.heyvoca.gems_10' in ids


def test_new_product_purchase_pays_row_amount(app, user, monkeypatch):  # noqa: F811
    from app.models.models import User
    from app.routes import purchase as P
    uid, headers = user
    monkeypatch.setattr(P, 'verify_android_receipt', lambda data: {'success': True, 'data': {}})
    tx = 'GPA.test-' + uuid.uuid4().hex
    body = {'productId': 'com.heyvoca.gems_550', 'transactionId': tx, 'platform': 'android',
            'purchaseToken': 'x', 'packageName': 'x', 'orderId': 'x', 'quantity': 3}
    c = app.test_client()
    assert c.post('/purchase/verify', headers=headers, json=body).status_code == 200
    again = c.post('/purchase/verify', headers=headers, json=body)          # 같은 거래 다시
    assert again.status_code != 200 or again.get_json().get('success') is False
    with app.app_context():
        assert User.query.get(uid).gem_cnt == 550
