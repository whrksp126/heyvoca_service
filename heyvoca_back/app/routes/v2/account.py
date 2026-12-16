from uuid import UUID

from flask import g, request

from app.routes.v2 import v2_bp, auth_required
from app.services.v2 import account as svc
from app.services.v2.responses import ok, fail


def _run(fn):
    try:
        return ok(fn(UUID(g.user_id)))
    except svc.AccountError as e:
        return fail(e.code, e.message, e.status)


def _body():
    data = request.get_json(silent=True)
    return data if isinstance(data, dict) else {}


@v2_bp.route('/profile', methods=['GET'])
@auth_required
def profile():
    return _run(svc.build_profile)


@v2_bp.route('/me/avatar', methods=['POST'])
@auth_required
def me_avatar():
    b = _body()
    return _run(lambda uid: svc.save_avatar(uid, b))


@v2_bp.route('/me/motto', methods=['POST'])
@auth_required
def me_motto():
    b = _body()
    return _run(lambda uid: svc.save_motto(uid, b.get('motto')))


@v2_bp.route('/me/nickname', methods=['POST'])
@auth_required
def me_nickname():
    b = _body()
    return _run(lambda uid: svc.save_nickname(uid, b.get('nickname')))


@v2_bp.route('/settings', methods=['GET'])
@auth_required
def settings_get():
    return _run(svc.build_settings)


@v2_bp.route('/settings', methods=['POST'])
@auth_required
def settings_post():
    b = _body()
    return _run(lambda uid: svc.save_settings(uid, b))


@v2_bp.route('/settings/device-token', methods=['POST'])
@auth_required
def settings_token():
    b = _body()
    return _run(lambda uid: svc.register_token(uid, b.get('token')))
