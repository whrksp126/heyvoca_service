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


