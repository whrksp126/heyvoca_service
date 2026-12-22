"""가입 축하 보석 — dev 환경에서만 새 회원에게 보석을 기본 지급한다(prod·local 은 지급 없음).

지급량은 SIGNUP_BONUS_GEM 환경변수로 바꿀 수 있고(없으면 dev=350, 그 외=0), 원장(gem_log)에
source_type='signup' 으로 남겨 같은 사람에게 두 번 주지 않는다. 실패해도 로그인은 막지 않는다.
"""
import os

from flask import current_app

from app import db
from app.models.models import GemLog, GemReason
from app.services.codingpt_notify import env_name
from app.utils.gem import change_gem


def signup_bonus_amount():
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
        change_gem(user_id, amount, GemReason.ADMIN_ADJUST, '가입 축하 보석', source_type='signup')
        db.session.commit()
        return amount
    except Exception:  # noqa: BLE001 — 보너스 실패가 가입·로그인을 막으면 안 된다
        db.session.rollback()
        current_app.logger.exception('signup bonus failed user=%s', user_id)
        return 0
