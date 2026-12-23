from uuid import UUID

from flask import g, request

from app.routes.v2 import v2_bp, auth_required
from app.services.v2 import support as svc
from app.services.v2.responses import ok, fail


def _run(fn):
    try:
        return ok(fn(UUID(g.user_id)))
    except svc.SupportError as e:
        return fail(e.code, e.message, e.status)


def _body():
    data = request.get_json(silent=True)
    return data if isinstance(data, dict) else {}


@v2_bp.route('/support', methods=['GET'])
@auth_required
def support_list():
    return _run(svc.list_mine)


@v2_bp.route('/support', methods=['POST'])
@auth_required
def support_create():
    b = _body()
    return _run(lambda uid: svc.create(uid, b))
