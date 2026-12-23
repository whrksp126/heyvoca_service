"""옛 웹(스토어 옛 웹뷰 앱) + 새 백엔드: 출시 스위치 전에는 예전 가격·상품·가입 보석, /onboarding 대체 응답."""
import pytest


@pytest.fixture(scope='module')
def app():
    try:
        from app import create_app
        _app = create_app()
        _app.config['TESTING'] = True
    except Exception as e:
        pytest.skip(str(e))
    return _app


def _ctx(app, monkeypatch, path, live=False):
    from app.services import economy
    monkeypatch.setattr(economy, 'launch_live', lambda fresh=False: live)
    c = app.test_request_context(path)
    c.push()
    economy.mark_request()
    return c


@pytest.mark.parametrize('path,live,shield,skus', [
    ('/farm/shop', False, 10, {'shovel_5', 'shield_1'}),
    ('/v2/shop', False, 200, {'shield_1', 'combo_1', 'hint_1'}),
    ('/farm/shop', True, 200, {'shield_1', 'combo_1', 'hint_1'}),
])
def test_shop_and_shield_price(app, monkeypatch, path, live, shield, skus):
    from app.services.game.farm_v2 import shop, streak_v2
    c = _ctx(app, monkeypatch, path, live)
    try:
        packs = {p['sku']: p for p in shop.list_packs()}
        assert skus <= set(packs)
        if path == '/farm/shop' and not live:
            assert 'combo_1' not in packs and 'hint_1' not in packs
            with pytest.raises(LookupError):
                shop.find_pack('combo_1')
        assert packs['shield_1']['gem_price'] == shield
        assert streak_v2._shield_unit_price() == shield
    finally:
        c.pop()


def test_book_price(app, monkeypatch):
    from app.utils.book_price import bookstore_price
    c = _ctx(app, monkeypatch, '/search/bookstore')
    try:
        assert bookstore_price(213, 10) == 10
    finally:
        c.pop()
    c = _ctx(app, monkeypatch, '/v2/books')
    try:
        assert bookstore_price(213, 10) == 210
    finally:
        c.pop()


def test_signup_legacy_default(app, monkeypatch):
    from app.utils import signup_bonus
    monkeypatch.delenv('SIGNUP_BONUS_GEM', raising=False)
    monkeypatch.setattr(signup_bonus, 'env_name', lambda: 'prod')
    c = _ctx(app, monkeypatch, '/auth/login')
    try:
        assert signup_bonus.signup_bonus_amount() == 20
    finally:
        c.pop()
    c = _ctx(app, monkeypatch, '/v2/me')
    try:
        assert signup_bonus.signup_bonus_amount() == 350
    finally:
        c.pop()


def test_onboarding_stub_routes(app):
    rules = {r.rule: r.methods for r in app.url_map.iter_rules()}
    assert 'GET' in rules['/onboarding/unlock-status'] and 'POST' in rules['/onboarding/migrate']
    r = app.test_client().get('/onboarding/unlock-status')
    assert r.status_code in (401, 403)          # 로그인 필요
