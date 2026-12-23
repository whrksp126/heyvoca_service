"""1.2.0 보석 경제: 새 경제 판정(새 앱·스위치), 한 번만 주는 보석, 가입 보석 재가입 방지,
새 단어·전부 정답 보석, 주간 보호권 폐지, 마일스톤 표, 선물 확률표.

리허설 DB(heyvoca_user_launch, b3d5f7a9c124 적용)에서만 돌린다.
    docker exec -e DATABASE_URL=mysql+pymysql://voca:voca%21%4034@mysql:3306/heyvoca_user_launch \
        heyvoca_back_hv2 python3 -m pytest tests/test_launch_economy.py -q
"""
import uuid
from collections import Counter

import pytest


@pytest.fixture(scope='module')
def app():
    try:
        from app import create_app, db
        from app.models.models import GemRewardClaim
        _app = create_app()
        _app.config['TESTING'] = True
        with _app.app_context():
            db.session.query(GemRewardClaim.id).first()
    except Exception as e:
        pytest.skip('리허설 DB 에 연결할 수 없거나 마이그레이션 미적용: {}'.format(e))
    return _app


def _mk_user(email=None, google_id=None):
    from app import db
    from app.models.models import User
    code = uuid.uuid4().hex[:12]
    u = User(level_id=None, email=email or 'eco-{}@test.local'.format(code), google_id=google_id,
             username=None, name='eco', phone=None, last_logged_at=None,
             refresh_token=None, code=code, book_cnt=0, gem_cnt=0, set_goal_cnt=0)
    u.invite_code = 'EC' + code[:8].upper()
    db.session.add(u)
    db.session.commit()
    return u.id


def _cleanup(uids, hashes=()):
    from app import db
    from app.models.models import (User, GemLog, GemRewardClaim, UserVoca, SignupBonusIdentity,
                                   UserFarmItem, UserFarmItemLog)
    for uid in uids:
        for m in (GemRewardClaim, GemLog, UserVoca, UserFarmItemLog, UserFarmItem):
            db.session.query(m).filter(m.user_id == uid).delete(synchronize_session=False)
        db.session.query(User).filter(User.id == uid).delete()
    if hashes:
        db.session.query(SignupBonusIdentity).filter(SignupBonusIdentity.identity_hash.in_(list(hashes))).delete(
            synchronize_session=False)
    db.session.commit()


@pytest.fixture()
def flag(app):
    """출시 스위치를 테스트 동안만 바꾼다(끝나면 행 삭제 = 꺼짐)."""
    from app import db
    from app.models.models import AppFlag
    from app.services import economy

    def set_(on):
        with app.app_context():
            row = AppFlag.query.get(economy.LAUNCH_FLAG)
            if on:
                if row is None:
                    db.session.add(AppFlag(key=economy.LAUNCH_FLAG, value='on'))
                else:
                    row.value = 'on'
            elif row is not None:
                db.session.delete(row)
            db.session.commit()
            economy.launch_live(fresh=True)
    yield set_
    set_(False)


def test_v2_economy_by_client_and_switch(app, flag):
    from app.services import economy
    flag(False)
    with app.test_request_context('/mainpage/x'):
        economy.mark_request()
        assert economy.v2_economy() is False                         # 예전 앱·브라우저
    with app.test_request_context('/mainpage/x', headers={'X-App-Version': '1.1.9'}):
        economy.mark_request()
        assert economy.v2_economy() is False
    with app.test_request_context('/mainpage/x', headers={'X-App-Version': '1.2.0'}):
        economy.mark_request()
        assert economy.v2_economy() is True                          # 새 앱(심사관 포함)
    with app.test_request_context('/v2/home'):
        economy.mark_request()
        assert economy.v2_economy() is True
    flag(True)
    with app.test_request_context('/mainpage/x'):
        economy.mark_request()
        assert economy.v2_economy() is True                          # 출시 뒤에는 모두


def test_claim_gem_once(app):
    from app import db
    from app.models.models import User, GemLog
    from app.services import economy
    with app.app_context():
        uid = _mk_user()
        try:
            assert economy.claim_gem(uid, 'perfect', 'sess-1', 1, 't') == 1
            db.session.commit()
            assert economy.claim_gem(uid, 'perfect', 'sess-1', 1, 't') is None   # 같은 ref 는 다시 안 줌
            db.session.commit()
            assert economy.claim_gem(uid, 'perfect', 'sess-2', 1, 't') == 2
            db.session.commit()
            assert User.query.get(uid).gem_cnt == 2
            assert GemLog.query.filter_by(user_id=uid, source_type='perfect').count() == 2
        finally:
            _cleanup([uid])


def test_signup_bonus_once_per_identity(app):
    from app.models.models import User
    from app.services import economy
    from app.utils.signup_bonus import grant_signup_gems
    email = 'eco-signup-{}@test.local'.format(uuid.uuid4().hex[:8])
    with app.test_request_context('/google/oauth/app', headers={'X-App-Version': '1.2.0'}):
        economy.mark_request()
        a = _mk_user(email=email)
        hashes = economy.identity_hashes(User.query.get(a))
        b = None
        try:
            assert grant_signup_gems(a) == economy.SIGNUP_GEM
            assert grant_signup_gems(a) == 0                         # 같은 계정 두 번째
            _cleanup([a])                                            # 탈퇴(신원 해시는 남는다)
            b = _mk_user(email=email)                                # 같은 이메일로 재가입
            assert grant_signup_gems(b) == 0
            assert User.query.get(b).gem_cnt == 0
        finally:
            _cleanup([x for x in (a, b) if x], hashes)


def test_signup_bonus_legacy_unchanged(app, flag):
    from app.services import economy
    from app.utils import signup_bonus
    flag(False)
    with app.test_request_context('/google/oauth/app'):
        economy.mark_request()
        legacy = 350 if signup_bonus.env_name() == 'dev' else 0
        assert signup_bonus.signup_bonus_amount() in (legacy, int(__import__('os').getenv('SIGNUP_BONUS_GEM') or -1))


def test_new_word_gem_once_per_dict_word_and_skips_custom(app):
    from app import db
    from app.models.models import UserVoca
    from app.services import economy
    from app.services.v2.study import _new_word_gem
    with app.test_request_context('/v2/study'):
        economy.mark_request()
        uid = _mk_user()
        try:
            uv1 = UserVoca(user_id=uid, voca_id=987654, word='eco')
            custom = UserVoca(user_id=uid, voca_id=None, word='mine')
            db.session.add_all([uv1, custom])
            db.session.commit()
            assert _new_word_gem(uid, uv1.id)['amount'] == 1
            assert _new_word_gem(uid, custom.id) is None             # 직접 만든 단어
            db.session.delete(uv1)                                   # 지우고 다시 넣어도
            db.session.commit()
            uv2 = UserVoca(user_id=uid, voca_id=987654, word='eco')
            db.session.add(uv2)
            db.session.commit()
            assert _new_word_gem(uid, uv2.id) is None                # 다시 안 준다
        finally:
            _cleanup([uid])


def test_perfect_gem_conditions(app):
    from app.services import economy
    from app.services.v2.study import _perfect_gem

    def st(results, mode='review', sid=None):
        return {'mode': mode, 'session_id': sid or uuid.uuid4().hex, 'learn_words': [],
                'records': [{'user_voca_id': i, 'correct': ok} for i, ok in enumerate(results)]}
    with app.test_request_context('/v2/study'):
        economy.mark_request()
        uid = _mk_user()
        try:
            assert _perfect_gem(uid, st([True] * 4)) is None                     # 최소 단어 수 미달
            assert _perfect_gem(uid, st([True] * 4 + [False])) is None           # 하나 틀림
            assert _perfect_gem(uid, st([True] * 5, mode='plant')) is None       # 새 단어 학습은 해당 없음
            s = st([True] * 6)
            assert _perfect_gem(uid, s)['amount'] == 1
            assert _perfect_gem(uid, s) is None                                  # 같은 세션 두 번
            assert _perfect_gem(uid, st([True] * 5))['amount'] == 1              # 다른 세션은 또(상한 없음)
        finally:
            _cleanup([uid])


def test_weekly_shield_off_and_milestones_switch(app, flag):
    import datetime as dt
    from app.services import economy
    from app.services.game.farm_v2 import streak_v2
    from app.services.game.farm_v2 import constants as C

    class St:
        shield_granted_week = None
    flag(False)
    with app.test_request_context('/v2/home'):
        economy.mark_request()
        assert streak_v2._grant_weekly_shield(St(), uuid.uuid4(), dt.date(2026, 12, 23)) == 0
        assert streak_v2._milestones() is economy.STREAK_MILESTONES
        kinds = {k for _, k, _ in economy.STREAK_MILESTONES}
        assert not kinds & {'SHOVEL', 'NUTRIENT'}
    with app.test_request_context('/farm/x'):
        economy.mark_request()
        assert streak_v2._milestones() is C.STREAK_MILESTONES        # 예전 앱은 그대로


def test_gift_table_distribution(app):
    from app.services import economy
    from app.services.v2.weekfarm import _roll
    with app.test_request_context('/v2/home'):
        economy.mark_request()
        small = Counter((r['kind'], r['amount']) for r in (_roll(2) for _ in range(4000)))
        big = Counter((r['kind'], r['amount']) for r in (_roll(6) for _ in range(4000)))
    assert set(small) <= {('gem', 1), ('gem', 2), ('hint', 1)}
    assert set(big) <= {('gem', 3), ('gem', 5), ('combo', 1), ('shield', 1)}
    assert 0.15 < big[('shield', 1)] / 4000 < 0.25                  # 7일째 보호권 20%
    assert 0.08 < small[('hint', 1)] / 4000 < 0.16                  # 3·5일째 힌트 12%
