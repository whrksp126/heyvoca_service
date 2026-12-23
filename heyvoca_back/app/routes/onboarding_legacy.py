"""예전 웹(스토어의 옛 웹뷰 앱)용 /onboarding 대체 응답 — 1.2.0 에서 온보딩 API 를 지웠다.

옛 홈은 GET /onboarding/unlock-status 가 404 면 단어장 0개일 때 빈 카드를 계속 그린다.
'legacy'(예전 가입자) 응답을 주면 퀘스트를 숨기고 잠금도 없는 상태로 열린다.
POST /onboarding/migrate(가입 전 체험 이관)는 더 하지 않는다 → 409 (옛 웹은 그대로 진행한다).
가입 보석은 utils/signup_bonus 가 준다.
"""
from uuid import UUID

from flask import Blueprint, g, jsonify

from app import db
from app.models.models import User
from app.utils.jwt_utils import jwt_required

onboarding_legacy_bp = Blueprint('onboarding_legacy', __name__, url_prefix='/onboarding')

_THRESHOLDS = {'vocabook': 1, 'store': 2, 'dict': 3, 'listen': 4, 'custom': 5}


@onboarding_legacy_bp.route('/unlock-status', methods=['GET'])
@jwt_required
def unlock_status():
    gem = db.session.query(User.gem_cnt).filter(User.id == UUID(str(g.user_id))).scalar()
    return jsonify({'code': 200, 'data': {
        'legacy': True, 'completed_sessions': 0, 'thresholds': _THRESHOLDS,
        'unlocked': {k: True for k in _THRESHOLDS}, 'missions': [], 'current_mission': None,
        'gem_cnt': int(gem or 0), 'required_done': True, 'quest_hidden': True,
    }}), 200


@onboarding_legacy_bp.route('/migrate', methods=['POST'])
@jwt_required
def migrate():
    return jsonify({'code': 409, 'message': '이미 처리됐어요.'}), 409
