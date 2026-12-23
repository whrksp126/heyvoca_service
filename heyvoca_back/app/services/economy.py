"""1.2.0 보석 경제 — 숫자와 '새 경제를 쓰는가' 판정을 이 파일 하나에 모은다.

새 경제를 쓰는 요청(v2_economy() == True):
  - 새 앱(X-App-Version/UA 1.2.0 이상) 또는 /v2 경로 요청
  - 출시 스위치(app_flag 'launch_120' == 'on')가 켜진 뒤의 모든 요청
그 밖(스위치 전 예전 웹뷰 앱·브라우저)은 예전 보상·가격을 그대로 쓴다.

판정은 요청마다 before_request 에서 한 번 계산해 g 에 둔다. v2 가 예전 뷰를 안쪽에서 부를 때
(legacy_bridge.call_view → test_request_context) 헤더가 사라져도 같은 앱 컨텍스트의 g 를 그대로 읽는다.

결정 기록: heyvoca_app/docs/launch/LAUNCH.md '결정' (2026-12-23).
"""
import hashlib
import uuid

from flask import g, has_app_context, has_request_context, request
from sqlalchemy.exc import IntegrityError

from app import db

LAUNCH_FLAG = 'launch_120'
NEW_CLIENT_VERSION = '1.2.0'

# ── 지급 ──
SIGNUP_GEM = 350            # 가입 축하(로그인 신원당 평생 1회)
NEW_WORD_GEM = 1            # 새 단어를 밭에 심은 순간(사전 단어당 평생 1회, 직접 만든 단어 제외, 상한 없음)
PERFECT_GEM = 1             # 단어 학습(review) 전부 정답(세션당 1회, 횟수 상한 없음)
PERFECT_MIN_WORDS = 5       # 전부 정답으로 인정할 최소 단어 수
ATTEND_GEM = 1              # 출석(하루 1회) — routes/mainpage.py
DAILY_MISSION_GEM = 1       # 오늘 할 일 완료(하루 1회) — routes/mainpage.py
DAILY_NEW_GOAL = 5          # 오늘 할 일의 새 단어 목표(홈 카드·보석 지급 공통)

# 연속 학습 3·5·7일째 선물 — (종류, 수량, 가중치). gem 외 종류는 FarmItem 아이템.
GIFT_SMALL = [('gem', 1, 55), ('gem', 2, 33), ('hint', 1, 12)]
GIFT_BIG = [('gem', 3, 45), ('gem', 5, 20), ('combo', 1, 15), ('shield', 1, 20)]

# 연속 기록 마일스톤 — 새 경제(삽·회복제 대신 쓸 수 있는 아이템). (연속일, 종류, 수량)
STREAK_MILESTONES = [
    (3, 'GEM', 1),
    (7, 'GEM', 3),
    (14, 'COMBO_SHIELD', 1),
    (30, 'SHIELD', 1),
    (50, 'GEM', 10),
    (100, 'SHIELD', 1),
    (365, 'GEM', 50),
]

# ── 기존 사용자 보상(scripts/relaunch_reward.py) ──
RELAUNCH_GIFT_GEM = 350     # '새 단장 선물' — 출시 시각 전 가입자 전원
RELAUNCH_SHOVEL_GEM = 1     # 남은 삽 1개당
RELAUNCH_NUTRIENT_GEM = 2   # 남은 영양 회복제 1개당 (상한 없음)


_FLAG_TTL = 15   # 초 — 스위치를 바꾸면 워커마다 최대 이만큼 뒤에 반영된다
_flag_cache = {'at': 0.0, 'on': False}


def launch_live(fresh=False):
    import time
    now = time.monotonic()
    if fresh or now - _flag_cache['at'] > _FLAG_TTL:
        from app.models.models import AppFlag
        row = db.session.query(AppFlag.value).filter(AppFlag.key == LAUNCH_FLAG).first()
        _flag_cache.update(at=now, on=bool(row and row[0] == 'on'))
    return _flag_cache['on']


def _new_client():
    if not has_request_context():
        return False
    if (request.path or '').startswith('/v2/') or request.blueprint == 'v2':
        return True
    from app.utils.app_version import is_app_version_at_least
    try:
        return bool(is_app_version_at_least(NEW_CLIENT_VERSION))
    except Exception:  # noqa: BLE001 — 버전을 못 읽으면 예전 앱으로 본다
        return False


def mark_request():
    """app.before_request — 이 요청이 새 경제를 쓰는지 한 번 계산해 g 에 둔다."""
    try:
        g.v2_economy = _new_client() or launch_live()
    except Exception:  # noqa: BLE001 — 판정 실패가 요청을 막으면 안 된다(DB 가 안 되면 어차피 실패)
        db.session.rollback()
        g.v2_economy = False


def v2_economy():
    if not has_app_context():
        return False
    if 'v2_economy' not in g:
        mark_request()
    return bool(g.v2_economy)


def _source_uuid(user_id, kind, ref):
    return uuid.uuid5(uuid.NAMESPACE_URL, 'gem_reward:%s:%s:%s' % (user_id, kind, ref))


def claim_gem(user_id, kind, ref, amount, description, user=None):
    """한 번만 주는 보석. 이미 받았으면 None, 지급했으면 지급 후 잔액. **커밋하지 않는다.**

    수령 기록(gem_reward_claim, 유니크)을 SAVEPOINT 안에서 먼저 넣어 동시 요청도 한쪽만 통과한다.
    """
    from app.models.models import GemReason, GemRewardClaim
    from app.utils.gem import change_gem
    if amount <= 0:
        return None
    ref = str(ref)[:64]
    sp = db.session.begin_nested()
    try:
        db.session.add(GemRewardClaim(user_id=user_id, kind=kind, ref=ref, amount=amount))
        db.session.flush()
    except IntegrityError:
        sp.rollback()
        return None
    sp.commit()
    _, bal = change_gem(user_id, amount, GemReason.FARM_REWARD, description,
                        source_type=kind, source_id=_source_uuid(user_id, kind, ref), user=user)
    return bal


# ── 가입 축하 보석: 로그인 신원 해시 ──

def identity_hashes(user):
    out = []
    for kind in ('google_id', 'apple_id', 'email'):
        v = (getattr(user, kind, None) or '').strip().lower()
        if v:
            out.append(hashlib.sha256(('%s:%s' % (kind, v)).encode('utf-8')).hexdigest())
    return out
