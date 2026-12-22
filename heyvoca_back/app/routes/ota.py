"""앱 화면 코드 즉시 업데이트(OTA) — 로그인 전에도 확인해야 하므로 /version 처럼 공개 엔드포인트다.

objectstore(버킷 heyvoca):
  ota/<채널>/<ios|android>/<앱 버전>.json  지금 내보내는 묶음 목록 {id, build, files:[{path, sha256, size}]}
  ota/files/<sha256>                        파일 본문(내용 주소라 바뀌지 않는다)
채널은 서버 환경이 정한다(dev 서버=dev, 운영=prod). 올리기는 heyvoca_app/scripts/ota.sh.
"""
import logging
import os
import re
import time

from flask import jsonify, redirect, request

from app import limiter
from app.routes import ota_bp
from app.services.tts.storage import TTSStorage

logger = logging.getLogger(__name__)
_store = None
_cache = {}   # key → (읽은 시각, 목록)
_TTL = 60


def _storage():
    global _store
    if _store is None:
        _store = TTSStorage(role='ro')
    return _store


def _channel():
    return {'local': 'dev', 'development': 'dev'}.get(os.getenv('FLASK_CONFIG', 'development'), 'prod')


def _manifest(platform, version):
    key = f'ota/{_channel()}/{platform}/{version}.json'
    hit = _cache.get(key)
    if hit and time.time() - hit[0] < _TTL:
        return hit[1]
    if len(_cache) > 200:   # 아무 버전이나 넣어 메모리를 불리지 못하게
        _cache.clear()
    data = _storage().get_json(key)
    _cache[key] = (time.time(), data)
    return data


@ota_bp.route('/check', methods=['GET'])
def check():
    platform = request.args.get('platform', '')
    version = request.args.get('version', '')
    build = request.args.get('build', type=int)
    current = request.args.get('id', '')
    if platform not in ('ios', 'android') or not re.fullmatch(r'\d{1,4}(\.\d{1,4}){1,3}', version) or build is None:
        return jsonify({'code': 400, 'message': '잘못된 요청입니다.'}), 400
    try:
        m = _manifest(platform, version)
    except Exception:
        logger.exception('[ota] 목록 읽기 실패')
        return jsonify({'code': 200, 'data': {'action': 'none'}}), 200
    # 묶음보다 나중에 만든 앱은 이미 더 새 화면을 품고 있다
    usable = bool(m) and m.get('id') != 'builtin' and build <= int(m.get('build') or 0)
    if not usable:
        data = {'action': 'reset' if current else 'none'}
    elif m['id'] == current:
        data = {'action': 'none'}
    else:
        data = {'action': 'update', 'manifest': m}
    resp = jsonify({'code': 200, 'data': data})
    resp.headers['Cache-Control'] = 'no-store'
    return resp, 200


@ota_bp.route('/file/<sha>', methods=['GET'])
@limiter.limit('900 per minute')   # 한 번 업데이트에 파일 수백 개를 받을 수 있다
def file(sha):
    if not re.fullmatch(r'[0-9a-f]{64}', sha):
        return jsonify({'code': 400, 'message': '잘못된 요청입니다.'}), 400
    return redirect(_storage().presigned_get(f'ota/files/{sha}', 600), code=302)
