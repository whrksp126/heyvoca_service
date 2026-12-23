"""가입 축하 보석.

- 새 경제(services/economy.v2_economy — 새 앱 또는 출시 스위치 이후): economy.SIGNUP_GEM(350).
- 그 밖(예전 앱, 스위치 전): SIGNUP_BONUS_GEM 환경변수, 없으면 dev=350, 그 외=20(예전 온보딩 보상과 같은 값).

계정당 1회(원장 gem_log source_type='signup'). 탈퇴 후 다시 가입하면 새 계정이라 다시 받는다(2026-12-23 결정).
실패해도 로그인은 막지 않는다.
"""
import os

from flask import current_app
from app import db
from app.models.models import GemLog, GemReason, User
from app.services.codingpt_notify import env_name
from app.services import economy
from app.utils.gem import change_gem


# 예전 웹 가입자는 온보딩(/onboarding/migrate)에서 20보석을 받았다. 그 API 가 없어졌으므로 가입 때 준다.
LEGACY_SIGNUP_GEM = 20


def signup_bonus_amount():
    if economy.v2_economy():
        return economy.SIGNUP_GEM
    raw = (os.getenv('SIGNUP_BONUS_GEM') or '').strip()
    if raw.isdigit():
        return int(raw)
    return 350 if env_name() == 'dev' else LEGACY_SIGNUP_GEM


def grant_signup_gems(user_id):
    amount = signup_bonus_amount()
    if amount <= 0:
        return 0
    try:
        if GemLog.query.filter_by(user_id=user_id, source_type='signup').first():
            return 0
        user = User.query.filter_by(id=user_id).with_for_update().first()
        change_gem(user_id, amount, GemReason.ADMIN_ADJUST, '가입 축하 보석', source_type='signup', user=user)
        db.session.commit()
        return amount
    except Exception:  # noqa: BLE001 — 보너스 실패가 가입·로그인을 막으면 안 된다
        db.session.rollback()
        current_app.logger.exception('signup bonus failed user=%s', user_id)
        return 0
