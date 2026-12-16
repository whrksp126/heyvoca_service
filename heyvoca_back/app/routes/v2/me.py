from uuid import UUID

from flask import g

from app.models.models import User
from app.routes.v2 import v2_bp, auth_required
from app.services.v2.level import compute_level
from app.services.v2.responses import ok, fail


@v2_bp.route('/me', methods=['GET'])
@auth_required
def me():
    from app.services.v2.account import build_me, AccountError
    try:
        return ok(build_me(UUID(g.user_id)))
    except AccountError as e:
        return fail(e.code, e.message, e.status)
