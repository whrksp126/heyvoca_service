"""가입 축하 보석.

- 새 경제(services/economy.v2_economy — 새 앱 또는 출시 스위치 이후): economy.SIGNUP_GEM(350).
- 그 밖(예전 앱, 스위치 전): 예전 규칙 그대로 — SIGNUP_BONUS_GEM 환경변수, 없으면 dev=350, 그 외=0.

같은 사람이 탈퇴 후 다시 가입해 반복해서 받지 못하게, 받은 로그인 신원(google_id·apple_id·email)의
sha256 을 signup_bonus_identity 에 남긴다(탈퇴해도 지우지 않는다, 원문 저장 없음).
원장(gem_log)에는 source_type='signup'. 실패해도 로그인은 막지 않는다.
"""
import os

from flask import current_app
from sqlalchemy.exc import IntegrityError

from app import db
from app.models.models import GemLog, GemReason, SignupBonusIdentity, User
from app.services.codingpt_notify import env_name
from app.services import economy
from app.utils.gem import change_gem


def signup_bonus_amount():
    if economy.v2_economy():
        return economy.SIGNUP_GEM
    raw = (os.getenv('SIGNUP_BONUS_GEM') or '').strip()
    if raw.isdigit():
        return int(raw)
    return 350 if env_name() == 'dev' else 0


def grant_signup_gems(user_id):
    amount = signup_bonus_amount()
    if amount <= 0:
        return 0
    try:
        if GemLog.query.filter_by(user_id=user_id, source_type='signup').first():
            return 0
        user = User.query.filter_by(id=user_id).with_for_update().first()
        hashes = economy.identity_hashes(user) if user else []
        if hashes and SignupBonusIdentity.query.filter(SignupBonusIdentity.identity_hash.in_(hashes)).first():
            db.session.rollback()
            return 0   # 예전에 이 신원으로 받은 적이 있다(탈퇴 후 재가입)
        for h in hashes:
            db.session.add(SignupBonusIdentity(identity_hash=h))
        db.session.flush()
        change_gem(user_id, amount, GemReason.ADMIN_ADJUST, '가입 축하 보석', source_type='signup', user=user)
        db.session.commit()
        return amount
    except IntegrityError:   # 같은 신원의 동시 가입 — 한쪽만 받는다
        db.session.rollback()
        return 0
    except Exception:  # noqa: BLE001 — 보너스 실패가 가입·로그인을 막으면 안 된다
        db.session.rollback()
        current_app.logger.exception('signup bonus failed user=%s', user_id)
        return 0
