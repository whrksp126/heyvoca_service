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
    from app.services.v2.weekfarm import build_week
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
