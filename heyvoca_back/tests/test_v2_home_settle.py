"""새 홈·주간 화면은 열 때 빈 날 정산(보호권 자동 소모)을 먼저 한다 — 예전 /farm 개요와 같다.
정산이 실패해도 홈은 열린다."""
import uuid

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


def test_settle_called_and_failure_swallowed(app, monkeypatch):
    from app.services.game.farm_v2 import streak_v2
    from app.services.v2 import home
    calls = []
    monkeypatch.setattr(streak_v2, 'settle_on_visit', lambda uid, now=None: calls.append(uid))
    uid = uuid.uuid4()
    with app.app_context():
        home.settle_streak(uid)
        assert calls == [uid]

        def boom(uid, now=None):
            raise RuntimeError('x')
        monkeypatch.setattr(streak_v2, 'settle_on_visit', boom)
        home.settle_streak(uid)          # 예외가 밖으로 나오지 않는다


def test_build_home_settles_first(app, monkeypatch):
    from app.services.v2 import home
    order = []
    monkeypatch.setattr(home, 'settle_streak', lambda uid, now=None: order.append('settle'))
    import app.services.game.farm_v2.query as q
    real = q._streak_state
    monkeypatch.setattr(q, '_streak_state', lambda *a, **k: (order.append('state'), real(*a, **k))[1])
    with app.test_request_context('/v2/home'):
        try:
            home.build_home(uuid.uuid4())
        except Exception:
            pass
    assert order[:2] == ['settle', 'state']
