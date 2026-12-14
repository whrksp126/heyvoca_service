from uuid import UUID

from flask import g

from app.models.models import User
from app.routes.v2 import v2_bp, auth_required
from app.services.v2.level import compute_level
from app.services.v2.responses import ok, fail


@v2_bp.route('/me', methods=['GET'])
@auth_required
def me():
    user = User.query.filter_by(id=UUID(g.user_id)).first()
    if user is None:
        return fail('user_not_found', '사용자를 찾을 수 없어요.', 404)
    lv = compute_level(user.id)
    return ok({
        'user': {'id': str(user.id), 'nickname': user.username or user.name, 'profile_image': None},
        'gem_cnt': user.gem_cnt,
        'level': lv['level'],
        'score_breakdown': lv['score_breakdown'],
    })
