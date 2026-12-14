"""v2 공통 응답 형식. 성공 {"ok":true,"data":...} / 실패 {"ok":false,"error":{"code","message"}}."""
from flask import jsonify


def ok(data=None, status=200):
    return jsonify({'ok': True, 'data': data}), status


def fail(code, message, status=400):
    return jsonify({'ok': False, 'error': {'code': code, 'message': message}}), status
