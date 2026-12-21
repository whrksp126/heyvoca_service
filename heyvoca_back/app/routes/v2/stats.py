from uuid import UUID

from flask import g, request

from app.routes.v2 import v2_bp, auth_required
from app.services.v2 import stats as svc
from app.services.v2.responses import ok


def _page():
    try:
        return max(0, int(request.args.get('page', 0)))
    except ValueError:
        return 0


@v2_bp.route('/stats', methods=['GET'])
@auth_required
def stats():
    return ok(svc.build_stats(UUID(g.user_id)))


@v2_bp.route('/stats/sessions', methods=['GET'])
@auth_required
def stats_sessions():
    return ok(svc.sessions(UUID(g.user_id), limit=20, offset=_page() * 20))


@v2_bp.route('/stats/weak', methods=['GET'])
@auth_required
def stats_weak():
    return ok(svc.weak(UUID(g.user_id), _page()))


@v2_bp.route('/stats/mastered', methods=['GET'])
@auth_required
def stats_mastered():
    return ok(svc.mastered(UUID(g.user_id), _page()))


@v2_bp.route('/stats/studied', methods=['GET'])
@auth_required
def stats_studied():
    return ok(svc.studied(UUID(g.user_id), _page()))


@v2_bp.route('/stats/confused', methods=['GET'])
@auth_required
def stats_confused():
    return ok(svc.confused(UUID(g.user_id), _page()))
