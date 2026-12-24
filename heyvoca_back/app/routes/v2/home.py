from uuid import UUID

from flask import g

from app.routes.v2 import v2_bp, auth_required
from app.services.v2.home import build_home
from app.services.v2.responses import ok


@v2_bp.route('/home', methods=['GET'])
@auth_required
def home():
    return ok(build_home(UUID(g.user_id)))


@v2_bp.route('/streak/week', methods=['GET'])
@auth_required
def streak_week():
    from app.services.v2.home import settle_streak
    from app.services.v2.weekfarm import build_week
    settle_streak(UUID(g.user_id))
    return ok(build_week(UUID(g.user_id)))


@v2_bp.route('/streak/gift', methods=['POST'])
@auth_required
def streak_gift():
    from flask import request
    from app.services.v2.responses import fail
    from app.services.v2.weekfarm import WeekGiftError, open_gift
    body = request.get_json(silent=True) or {}
    try:
        return ok(open_gift(UUID(g.user_id), body.get('day')))
    except WeekGiftError as e:
        return fail(e.code, e.message, e.status)


@v2_bp.route('/relaunch', methods=['GET'])
@auth_required
def relaunch_state():
    """기존 사용자 '새 단장 선물' — 받을 것이 있으면 show=True (services/relaunch.py)."""
    from app.services.relaunch import state
    return ok(state(UUID(g.user_id)))


@v2_bp.route('/relaunch/convert', methods=['POST'])
@auth_required
def relaunch_convert():
    from app.services.relaunch import claim_convert
    return ok(claim_convert(UUID(g.user_id)))


@v2_bp.route('/relaunch/claim', methods=['POST'])
@auth_required
def relaunch_claim():
    from app.services.relaunch import claim
    return ok(claim(UUID(g.user_id)))
