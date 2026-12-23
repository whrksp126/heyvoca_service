"""POST /report — 새 앱 학습 화면 신고: 저장, 연달아 보내면 1건, 인증. (로컬 MySQL + 마이그레이션 적용 필요)

    docker exec heyvoca_back_hv2 python3 -m pytest tests/test_content_report.py -q
"""
import uuid

import pytest


@pytest.fixture(scope='module')
def app():
    try:
        from app import create_app, db
        from app.models.models import ContentReport
        _app = create_app()
        _app.config['TESTING'] = True
        _app.config['RATELIMIT_ENABLED'] = False
        with _app.app_context():
            db.session.query(ContentReport.id).first()
    except Exception as e:
        pytest.skip('로컬 DB 에 연결할 수 없거나 마이그레이션 미적용: {}'.format(e))
    return _app


@pytest.fixture()
def auth(app):
    from app import db
    from app.models.models import ContentReport, User
    from app.utils.jwt_utils import generate_access_token
    with app.app_context():
        code = uuid.uuid4().hex[:12]
        user = User(level_id=None, email='report-test-{}@test.local'.format(code), google_id=None,
                    username=None, name='reporttest', phone=None, last_logged_at=None,
                    refresh_token=None, code=code, book_cnt=0, gem_cnt=0, set_goal_cnt=0)
        user.invite_code = 'RP' + code[:8].upper()
        db.session.add(user)
        db.session.commit()
        uid = user.id
        token = generate_access_token(uid)
    yield {'Authorization': 'Bearer {}'.format(token)}
    with app.app_context():
        ContentReport.query.filter_by(user_id=uid).delete()
        User.query.filter_by(id=uid).delete()
        db.session.commit()


BODY = {
    'reason': 'meaning', 'word': 'apple', 'dict_lang': 'en', 'question_type': 'mc_w2m',
    'test_type': 'v2_review', 'platform': 'ios', 'app_version': '1.2.0',
    'snapshot': {'source': 'app_v2', 'origin': 'apple'},
}


def test_report_saved_once(app, auth):
    from app.models.models import ContentReport
    c = app.test_client()
    first = c.post('/report', json=BODY, headers=auth).get_json()['data']
    again = c.post('/report', json=BODY, headers=auth).get_json()['data']
    assert first['duplicate'] is False
    assert again == {'id': first['id'], 'duplicate': True}
    with app.app_context():
        row = ContentReport.query.get(first['id'])
        assert (row.test_type, row.status, row.snapshot['source']) == ('v2_review', 'open', 'app_v2')


def test_report_requires_token(app):
    assert app.test_client().post('/report', json=BODY).status_code == 401
