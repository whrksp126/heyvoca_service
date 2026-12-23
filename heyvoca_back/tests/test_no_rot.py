"""1.2.0 새 경제: 부패 없음(가장 나쁜 상태는 CRITICAL), 예전 앱은 그대로. derot 건수 확인(쓰기 없음)."""
import datetime as dt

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


def _h(**kw):
    from app.services.game.farm_v2.health import compute_health
    now = dt.datetime(2026, 12, 23)
    base = dict(due_at=now - dt.timedelta(days=400), interval_days=3, now=now, visual_stage='SPROUT')
    base.update(kw)
    return compute_health(**base)


def test_new_economy_never_rots(app):
    from app.models.models import HealthState
    from app.services import economy
    from app.services.game.farm_v2.health import is_studiable
    with app.test_request_context('/v2/home'):
        economy.mark_request()
        assert _h()['state'] == HealthState.CRITICAL
        assert _h(already_rotten=True)['state'] == HealthState.CRITICAL
        assert is_studiable(HealthState.ROTTEN) is True


def test_legacy_still_rots(app, monkeypatch):
    from app.models.models import HealthState
    from app.services import economy
    monkeypatch.setattr(economy, 'launch_live', lambda fresh=False: False)
    with app.test_request_context('/farm/x'):
        economy.mark_request()
        assert _h()['state'] == HealthState.ROTTEN
        assert _h(already_rotten=True)['state'] == HealthState.ROTTEN


def test_derot_dry_run_counts_only(app):
    from app import db
    from app.models.models import HealthState, UserVocaGame
    from app.services.relaunch import derot
    with app.app_context():
        before = db.session.query(UserVocaGame).filter(UserVocaGame.health_state == HealthState.ROTTEN).count()
        out = derot(write=False)
        assert out['rotten_rows'] == before and out['written'] is False
        assert db.session.query(UserVocaGame).filter(UserVocaGame.health_state == HealthState.ROTTEN).count() == before
