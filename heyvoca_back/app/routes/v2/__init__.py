from functools import wraps

from flask import Blueprint, jsonify
from werkzeug.exceptions import HTTPException

from app.services.v2.responses import fail
from app.utils.jwt_utils import jwt_required

v2_bp = Blueprint('v2', __name__, url_prefix='/v2')


def auth_required(f):
    """기존 jwt_required 를 감싸 401 도 v2 응답 형식으로 바꾼다. 성공 시 g.user_id 가 채워진다."""
    inner = jwt_required(f)

    @wraps(f)
    def wrapper(*args, **kwargs):
        resp = inner(*args, **kwargs)
        r, status = (resp if isinstance(resp, tuple) else (resp, None))
        if status == 401 and hasattr(r, 'get_json'):
            body = r.get_json(silent=True) or {}
            return fail('unauthorized', body.get('msg', 'unauthorized'), 401)
        return resp
    return wrapper


@v2_bp.errorhandler(HTTPException)
def _http_error(e):
    return fail((e.name or 'error').lower().replace(' ', '_'), e.description or e.name, e.code or 500)


@v2_bp.errorhandler(Exception)
def _unhandled(e):
    from app import db
    from flask import current_app
    try:
        db.session.rollback()
    except Exception:
        pass
    current_app.logger.exception('v2 unhandled error')
    return fail('internal_error', '서버 오류가 발생했어요.', 500)


from app.routes.v2 import me, home, study, account, catalog, stats, support  # noqa: E402,F401
