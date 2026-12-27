"""당근 농장 V2 API.

계약(`docs` 트랙 공통 규격)의 `/farm/*` 엔드포인트 전부를 담는다.
V1 농장(`/game/farm*`)은 프론트가 아직 쓰고 있으므로 그대로 두고, 이 파일은 V2 만 맡는다.

이 파일에 규칙 하나만 둔다 — **판단은 서비스가 하고, 라우트는 옮기기만 한다.**
서비스 함수는 예외로 실패를 알리고(LookupError/ValueError/PermissionError),
여기서 HTTP 코드로 옮긴다. 그래야 같은 서비스 함수를 hook 이나 스크립트에서
불러도 HTTP 개념이 딸려오지 않는다.

서비스 import 를 전부 함수 안에서 하는 이유는 순환 참조 때문이다 —
`app/__init__.py` 가 이 모듈을 import 하는 시점에 서비스가 모델을 다시 import 한다.
"""

import datetime as dt
import logging
from uuid import UUID

from flask import Blueprint, jsonify, g, request

from app.utils.jwt_utils import jwt_required

farm_bp = Blueprint('farm', __name__, url_prefix='/farm')

_log = logging.getLogger(__name__)


# ──────────────────────────────────────────────────────────────
# 공용 헬퍼
# ──────────────────────────────────────────────────────────────

def _fail(where: str):
    """예상 못 한 예외를 로그로 남기고 500 을 만든다.

    한 곳에 모은 이유는 문구를 통일하기 위해서다. 사용자에게 내부 사정을 말하지
    않고(13.4 금지 문구), 원인은 서버 로그에만 남긴다.
    """
    _log.error('%s 오류', where, exc_info=True)
    return jsonify({'code': 500, 'message': '서버 오류가 발생했습니다.'}), 500


def _msg(exc, default: str) -> str:
    """서비스가 붙인 한국어 문구를 그대로 쓰되, 비어 있으면 기본 문구로 대체한다.

    서비스 쪽 문구가 더 구체적이라(어떤 아이템이 부족한지 등) 그대로 노출하는 편이
    사용자에게 유용하다. 다만 문구 없이 raise 된 경우를 대비해 기본값을 둔다.
    """
    text = str(exc or '').strip()
    return text or default


def _int_arg(name: str, default=None):
    """쿼리스트링 정수 파라미터. 값이 이상하면 기본값으로 되돌린다.

    잘못된 커서로 400 을 주지 않는 이유는, 커서는 사용자가 입력하는 값이 아니라
    앞 응답을 그대로 되돌려주는 값이라 오류로 다룰 실익이 없기 때문이다.
    """
    raw = request.args.get(name)
    if raw is None or raw == '':
        return default
    try:
        return int(raw)
    except (TypeError, ValueError):
        return default


def _id_list(body: dict):
    """본문의 user_voca_ids 를 정수 리스트로. 형식이 틀리면 ValueError.

    서비스도 같은 정규화를 하지만(_normalize_ids), 여기서 한 번 더 보는 이유는
    "형식 오류(400)"와 "상태 불일치(409)"를 구분하기 위해서다. 서비스는 둘 다
    ValueError 로 알린다.
    """
    raw = body.get('user_voca_ids')
    if not isinstance(raw, (list, tuple)) or not raw:
        raise ValueError('user_voca_ids는 1개 이상의 배열이어야 합니다.')
    try:
        return [int(v) for v in raw]
    except (TypeError, ValueError):
        raise ValueError('user_voca_ids는 정수 배열이어야 합니다.')


# ──────────────────────────────────────────────────────────────
# 조회
# ──────────────────────────────────────────────────────────────

@farm_bp.route('/overview', methods=['GET'])
@jwt_required
def get_overview():
    """홈 화면 한 번치 수치 (계약 GET /farm/overview).

    호출 순서가 중요하다:
      1. compute_rot_state  — 유예가 끝난 작물을 부패로 확정(6.2). 집계 전에 해야
         홈 숫자와 학습 가능 여부가 어긋나지 않는다.
      2. apply_emergency_water — 권장량 밖으로 밀린 CRITICAL 을 하루 미룬다(8.4).
         부패 확정 뒤에 해야 "오늘 밀린 것"이 정확하다.
      3. check_and_start — 30일 공백 뒤 첫 진입이면 복귀 미션 생성(7.4).
         집계 전에 해야 overview.comeback 이 이번 응답부터 실린다.
      4. settle_on_visit — 주간 보호권 지급 + 빈 날 정산(자동 소모/멈춤/종료).
         집계 전에 해야 overview.streak 의 current/paused 가 정산 결과를 반영한다.
      5. get_overview — 집계.

    1~4 는 쓰기다. 여기서 실패해도 홈은 열려야 하므로 각각 감싸서 삼킨다 —
    부패 재계산이 늦어지는 것과 홈 화면이 안 뜨는 것은 사용자에게 무게가 다르다.
    """
    from app import db
    from app.services.game.farm_v2 import comeback, query, streak_v2, watering

    user_id = UUID(g.user_id)
    now = dt.datetime.utcnow()

    refreshed = True
    for step, fn in (('부패 재계산', watering.compute_rot_state),
                     ('무료 긴급 급수', watering.apply_emergency_water),
                     ('복귀 미션 판정', comeback.check_and_start),
                     ('연속 학습 정산', streak_v2.settle_on_visit)):
        try:
            fn(user_id, now)
        except Exception:
            db.session.rollback()
            if fn is watering.compute_rot_state:
                refreshed = False
            _log.warning('농장 개요 사전 처리 실패 (%s)', step, exc_info=True)

    try:
        # 1번에서 이미 부패를 확정했다 — 집계가 같은 스캔을 한 번 더 돌지 않게 한다.
        # (1번이 실패했을 때만 집계 쪽에서 다시 시도한다.)
        data = query.get_overview(user_id, now, refresh=not refreshed)
        return jsonify({'code': 200, 'data': data}), 200
    except Exception:
        return _fail('농장 개요 조회')


@farm_bp.route('/hero-plants', methods=['GET'])
@jwt_required
def hero_plants():
    """홈 히어로 밭 경량 목록 (계약 GET /farm/hero-plants).

    응답 모양·`stage`/`health` 값 형식은 `/farm/plants` 항목과 같다(raw VisualStage/
    HealthState 문자열). 미학습(UNPLANTED_SEED) 제외, 부패 포함. 표본은 id 의 결정적
    해시 정렬 상위 `limit`개(기본·최대 96) — 매 호출 같은 표본, 새 단어가 늘어도
    기존 표본이 크게 안 흔들린다(`query.get_hero_plants` 문서 참고).
    """
    from app.services.game.farm_v2 import query

    user_id = UUID(g.user_id)
    try:
        data = query.get_hero_plants(user_id, dt.datetime.utcnow(), limit=_int_arg('limit', 96))
        return jsonify({'code': 200, 'data': data}), 200
    except Exception:
        return _fail('히어로 밭 조회')


@farm_bp.route('/today-tasks', methods=['GET'])
@jwt_required
def today_tasks():
    """홈 '오늘 할 일' 카드 + 1주 불꽃 달력 (계약 GET /farm/today-tasks).

    /farm/overview 와 같은 이유로 집계 전에 부패를 다시 계산한다 — 방금 유예가 끝난
    작물이 빠져 있으면 "썩기 전 N개" 문구와 실제 부패 개수가 어긋난다. 나머지 사전
    처리(무료 긴급 급수·복귀 미션·연속 정산)는 overview 가 이미 하므로 여기서 다시
    하지 않는다 — 홈이 두 요청을 같이 부르는 걸 전제로, 중복 쓰기를 늘리지 않는다.
    """
    from app import db
    from app.services.game.farm_v2 import query, watering

    user_id = UUID(g.user_id)
    now = dt.datetime.utcnow()

    refreshed = True
    try:
        watering.compute_rot_state(user_id, now)
    except Exception:
        db.session.rollback()
        refreshed = False
        _log.warning('오늘 할 일 사전 처리 실패 (부패 재계산)', exc_info=True)

    try:
        data = query.get_today_tasks(user_id, now, refresh=not refreshed)
        return jsonify({'code': 200, 'data': data}), 200
    except Exception:
        return _fail('오늘 할 일 조회')


@farm_bp.route('/plants', methods=['GET'])
@jwt_required
def list_plants():
    """작물 목록 (계약 GET /farm/plants). group/health 필터 + 커서 페이지네이션."""
    from app.services.game.farm_v2 import query

    user_id = UUID(g.user_id)
    try:
        data = query.list_plants(
            user_id,
            now=dt.datetime.utcnow(),
            group=request.args.get('group'),
            health=request.args.get('health'),
            limit=_int_arg('limit', 50),
            cursor=_int_arg('cursor'),
        )
        return jsonify({'code': 200, 'data': data}), 200
    except ValueError as e:
        # 필터 값이 틀린 것은 상태 충돌이 아니라 잘못된 요청이다.
        return jsonify({'code': 400, 'message': _msg(e, '요청 값이 올바르지 않습니다.')}), 400
    except Exception:
        return _fail('작물 목록 조회')


@farm_bp.route('/home-feed', methods=['GET'])
@jwt_required
def home_feed():
    """홈 아래쪽 "지금 볼 만한 단어" 묶음 (care / rotten / seeds / recent).

    무엇을 그릴지는 화면이 상태를 보고 고른다. 네 묶음을 한 응답에 담는 이유는
    따로 부르면 홈 첫 진입에 왕복이 네 번 늘기 때문이다.
    """
    from app.services.game.farm_v2 import query

    user_id = UUID(g.user_id)
    try:
        data = query.home_feed(user_id, now=dt.datetime.utcnow(),
                               limit=_int_arg('limit', 5))
        return jsonify({'code': 200, 'data': data}), 200
    except Exception:
        return _fail('홈 목록 조회')


# ──────────────────────────────────────────────────────────────
# 부패 후 처리 (기획 7)
# ──────────────────────────────────────────────────────────────

@farm_bp.route('/rotten', methods=['GET'])
@jwt_required
def list_rotten():
    """썩은 작물 보관소 목록 (계약 GET /farm/rotten).

    목록 조회 전에 부패를 다시 계산한다. 이 화면은 "무엇을 되살릴까"를 고르는
    자리라, 방금 유예가 끝난 작물이 빠져 있으면 사용자가 두 번 들어와야 한다.
    """
    from app import db
    from app.services.game.farm_v2 import restore, watering

    user_id = UUID(g.user_id)
    try:
        watering.compute_rot_state(user_id, dt.datetime.utcnow())
    except Exception:
        db.session.rollback()
        _log.warning('부패 목록 사전 재계산 실패', exc_info=True)

    try:
        data = restore.list_rotten(user_id, limit=_int_arg('limit', 50),
                                   cursor=_int_arg('cursor'))
        return jsonify({'code': 200, 'data': data}), 200
    except Exception:
        return _fail('부패 목록 조회')


@farm_bp.route('/replant', methods=['POST'])
@jwt_required
def replant():
    """삽으로 다시 심기 예약 (계약 POST /farm/replant).

    응답의 cancel_until 이 10초 취소 창이다. 확정은 진단 정답 시점에
    학습 hook 이 restore.complete_diagnosis 로 마무리한다.
    """
    from app.services.game.farm_v2 import restore

    user_id = UUID(g.user_id)
    body = request.get_json(silent=True) or {}
    try:
        ids = _id_list(body)
    except ValueError as e:
        return jsonify({'code': 400, 'message': str(e)}), 400

    try:
        return jsonify({'code': 200, 'data': restore.reserve_replant(user_id, ids)}), 200
    except LookupError as e:
        return jsonify({'code': 404, 'message': _msg(e, '농장 정보를 찾을 수 없어요.')}), 404
    except ValueError as e:
        return jsonify({'code': 409, 'message': _msg(e, '지금은 다시 심을 수 없는 작물이에요.')}), 409
    except PermissionError as e:
        return jsonify({'code': 400, 'message': _msg(e, '삽이 부족해요.')}), 400
    except Exception:
        return _fail('다시 심기 예약')


@farm_bp.route('/replant/cancel', methods=['POST'])
@jwt_required
def cancel_replant():
    """다시 심기 예약 취소 (계약 POST /farm/replant/cancel). 삽을 돌려준다."""
    from app.services.game.farm_v2 import restore

    user_id = UUID(g.user_id)
    body = request.get_json(silent=True) or {}
    try:
        ids = _id_list(body)
    except ValueError as e:
        return jsonify({'code': 400, 'message': str(e)}), 400

    try:
        return jsonify({'code': 200, 'data': restore.cancel_replant(user_id, ids)}), 200
    except LookupError as e:
        return jsonify({'code': 404, 'message': _msg(e, '취소할 예약이 없어요.')}), 404
    except ValueError as e:
        return jsonify({'code': 409, 'message': _msg(e, '지금은 취소할 수 없어요.')}), 409
    except Exception:
        return _fail('다시 심기 취소')


@farm_bp.route('/recover', methods=['POST'])
@jwt_required
def recover():
    """영양 회복제로 회복 (계약 POST /farm/recover). 아이템은 즉시 소비된다."""
    from app.services.game.farm_v2 import restore

    user_id = UUID(g.user_id)
    body = request.get_json(silent=True) or {}
    try:
        ids = _id_list(body)
    except ValueError as e:
        return jsonify({'code': 400, 'message': str(e)}), 400

    try:
        return jsonify({'code': 200, 'data': restore.recover_with_nutrient(user_id, ids)}), 200
    except LookupError as e:
        return jsonify({'code': 404, 'message': _msg(e, '농장 정보를 찾을 수 없어요.')}), 404
    except ValueError as e:
        return jsonify({'code': 409, 'message': _msg(e, '지금은 회복할 수 없는 작물이에요.')}), 409
    except PermissionError as e:
        return jsonify({'code': 400, 'message': _msg(e, '영양 회복제가 부족해요.')}), 400
    except Exception:
        return _fail('회복 처리')


# ──────────────────────────────────────────────────────────────
# 아이템 / 상점 (기획 8.2)
# ──────────────────────────────────────────────────────────────

@farm_bp.route('/items', methods=['GET'])
@jwt_required
def get_items():
    """보유 아이템 + 보석 (계약 GET /farm/items)."""
    from app.services.game.farm_v2 import shop

    user_id = UUID(g.user_id)
    try:
        return jsonify({'code': 200, 'data': shop.get_wallet(user_id)}), 200
    except LookupError as e:
        return jsonify({'code': 404, 'message': _msg(e, '사용자 정보를 찾을 수 없어요.')}), 404
    except Exception:
        return _fail('아이템 조회')


@farm_bp.route('/shop', methods=['GET'])
@jwt_required
def get_shop():
    """상점 진열 (계약 GET /farm/shop). 가격은 서버 상수가 정본이다."""
    from app.services.game.farm_v2 import shop

    try:
        return jsonify({'code': 200, 'data': {'packs': shop.list_packs()}}), 200
    except Exception:
        return _fail('상점 조회')


@farm_bp.route('/shop/purchase', methods=['POST'])
@jwt_required
def purchase_pack():
    """보석으로 아이템 구매 (계약 POST /farm/shop/purchase).

    가격을 본문에서 받지 않는다 — sku 만 받고 서버가 되찾는다. 클라이언트가 보낸
    가격을 믿으면 그 값이 곧 결제 금액이 된다.
    """
    from app.services.game.farm_v2 import shop

    user_id = UUID(g.user_id)
    body = request.get_json(silent=True) or {}
    sku = body.get('sku')
    if not sku:
        return jsonify({'code': 400, 'message': 'sku는 필수입니다.'}), 400

    try:
        data = shop.purchase(user_id, str(sku), body.get('qty', 1))
        return jsonify({'code': 200, 'data': data}), 200
    except LookupError as e:
        return jsonify({'code': 404, 'message': _msg(e, '없는 상품이에요.')}), 404
    except ValueError as e:
        # 수량 범위 오류다. 상태 충돌(409)이 아니라 잘못된 요청이라 400 으로 준다.
        return jsonify({'code': 400, 'message': _msg(e, '수량이 올바르지 않아요.')}), 400
    except PermissionError as e:
        return jsonify({'code': 400, 'message': _msg(e, '보석이 부족해요.')}), 400
    except Exception:
        return _fail('아이템 구매')


# ──────────────────────────────────────────────────────────────
# 연속 학습일 (기획 11)
# ──────────────────────────────────────────────────────────────

@farm_bp.route('/streak', methods=['GET'])
@jwt_required
def get_streak():
    """연속 학습일 상태 + 최근 35일 캘린더 (계약 GET /farm/streak).

    GET 이지만 서비스가 주간 보호권 지급과 놓친 날 정산을 함께 처리해 **쓰기가 있다**.
    "그 주 첫 접속"은 사용자가 화면을 여는 순간에만 판정할 수 있어서다(11.3).
    """
    from app.services.game.farm_v2 import streak_v2

    user_id = UUID(g.user_id)
    try:
        return jsonify({'code': 200, 'data': streak_v2.get_state(user_id)}), 200
    except Exception:
        return _fail('연속 학습일 조회')


@farm_bp.route('/streak/recover', methods=['POST'])
@jwt_required
def recover_streak():
    """보유 보호권으로 멈춘 연속 잇기 (하위호환 — POST /farm/streak/recover).

    새 클라이언트는 부족분 구매까지 한 번에 하는 `/streak/protect` 를 쓴다.
    """
    from app.services.game.farm_v2 import streak_v2

    user_id = UUID(g.user_id)
    try:
        return jsonify({'code': 200, 'data': streak_v2.recover_streak(user_id)}), 200
    except ValueError as e:
        return jsonify({'code': 409, 'message': _msg(e, '지금은 복구할 수 없어요.')}), 409
    except PermissionError as e:
        return jsonify({'code': 400, 'message': _msg(e, '연속 보호권이 부족해요.')}), 400
    except Exception:
        return _fail('연속 기록 복구')


@farm_bp.route('/streak/protect', methods=['POST'])
@jwt_required
def protect_streak():
    """멈춘 연속 지키기 — 부족분 보호권 구매 + 즉시 적용 (계약 POST /farm/streak/protect).

    본문 없음. 필요한 개수는 서버가 계산한다. 구매·소모·연속 재계산은 한 트랜잭션.
    """
    from app.services.game.farm_v2 import shop, streak_v2

    user_id = UUID(g.user_id)
    try:
        return jsonify({'code': 200, 'data': streak_v2.protect_streak(user_id)}), 200
    except shop.GemShortage as e:
        return jsonify({'code': 400,
                        'message': '보석이 {}개 모자라요'.format(e.shortage),
                        'data': {'shortage': e.shortage}}), 400
    except ValueError as e:
        return jsonify({'code': 409, 'message': _msg(e, '지금은 지킬 연속 기록이 없어요.')}), 409
    except PermissionError as e:
        return jsonify({'code': 400, 'message': _msg(e, '연속 보호권이 부족해요.')}), 400
    except Exception:
        return _fail('연속 기록 지키기')


@farm_bp.route('/streak/earn-back/start', methods=['POST'])
@jwt_required
def start_earn_back():
    """다시 잇기 도전 시작 (계약 POST /farm/streak/earn-back/start). 응답 = GET /farm/streak."""
    from app.services.game.farm_v2 import streak_v2

    user_id = UUID(g.user_id)
    try:
        return jsonify({'code': 200, 'data': streak_v2.start_earn_back(user_id)}), 200
    except ValueError as e:
        return jsonify({'code': 409, 'message': _msg(e, '지금은 시작할 수 있는 도전이 없어요.')}), 409
    except Exception:
        return _fail('다시 잇기 도전 시작')


@farm_bp.route('/streak/notice/ack', methods=['POST'])
@jwt_required
def ack_streak_notice():
    """정산 결과 안내를 봤음으로 표시 (계약 POST /farm/streak/notice/ack, body {id})."""
    from app.services.game.farm_v2 import streak_v2

    user_id = UUID(g.user_id)
    body = request.get_json(silent=True) or {}
    notice_id = body.get('id')
    if not notice_id:
        return jsonify({'code': 400, 'message': 'id는 필수입니다.'}), 400
    try:
        streak_v2.ack_notice(user_id, str(notice_id))
        return jsonify({'code': 200}), 200
    except Exception:
        return _fail('연속 학습 안내 확인')


# ──────────────────────────────────────────────────────────────
# 세션 결과 (기획 12.3)
# ──────────────────────────────────────────────────────────────

@farm_bp.route('/session-summary', methods=['GET'])
@jwt_required
def session_summary():
    """세션 종료 요약 (계약 GET /farm/session-summary).

    세션 종료 시점에 복귀 미션의 하루 진행도를 반영한다(7.4). 학습이 끝난 직후가
    "오늘 5개를 채웠는가"를 판정할 수 있는 가장 늦고 확실한 지점이라, 답안마다
    세는 대신 여기서 한 번만 본다.
    """
    from app import db
    from app.services.game.farm_v2 import comeback, query

    user_id = UUID(g.user_id)
    raw = request.args.get('session_id')
    if not raw:
        return jsonify({'code': 400, 'message': 'session_id는 필수입니다.'}), 400
    try:
        session_uuid = UUID(raw)
    except (TypeError, ValueError):
        return jsonify({'code': 400, 'message': '유효하지 않은 session_id 형식입니다.'}), 400

    try:
        comeback.record_day(user_id)
    except Exception:
        db.session.rollback()
        _log.warning('복귀 미션 진행 반영 실패', exc_info=True)

    try:
        data = query.get_session_summary(user_id, session_uuid)
        return jsonify({'code': 200, 'data': data}), 200
    except LookupError as e:
        return jsonify({'code': 404, 'message': _msg(e, '학습 세션을 찾을 수 없어요.')}), 404
    except Exception:
        return _fail('세션 요약 조회')


@farm_bp.route('/retry-correct', methods=['POST'])
@jwt_required
def retry_correct():
    """세션 내 오답 재출제 정답 반영 — 씨앗 심기만(POST /farm/retry-correct).

    프론트(`components/takeTest/Main.jsx` logIfFirstAttempt)는 같은 세션에서 재출제된
    답은 `/study/log` 로 보내지 않는다(FSRS는 첫 시도만 반영 — 이 원칙은 유지). 그 결과
    미학습 씨앗은 "첫 독립 정답"을 다음 세션까지 못 찾아 심기지 않는 문제가 있었다.
    이 엔드포인트는 그 틈만 메운다 — 이미 심긴 단어는 성장/FSRS 모두 그대로 둔다.

    요청 본문: {"user_voca_id": int, "session_id": "<uuid>", "question_type": str}
    (question_type은 계약상 받지만 현재 로직은 로그를 쓰지 않으므로 사용하지 않는다.)

    이 단어를 그 세션에서 재출제해 정답을 맞혔다는 뜻이므로, `study.py`의
    recent_lapse_voca_ids(최근 48시간 오답 재추천 버킷)에서도 빼줘야 계속 같은 단어만
    최우선으로 재추천되는 걸 막을 수 있다. UserStudyLog 에는 이 재출제 정답을 안전하게
    (다른 집계를 부풀리지 않고) 남길 방법이 없어(구분용 컬럼 없음, models.py 변경 불가),
    대신 Redis 에 `study:retry_ok:{user_id}:{user_voca_id}` 플래그(TTL 48시간)만 남긴다.
    `study.py`는 이 플래그 시각이 그 단어의 가장 최근 로그보다 나중이면 lapse 에서 뺀다
    (그 뒤 다시 틀리면 새 로그가 더 최신이라 다시 lapse 로 돌아온다).
    """
    from app.services.game.farm_v2.answer import plant_via_retry

    user_id = UUID(g.user_id)
    body = request.get_json(silent=True) or {}

    user_voca_id = body.get('user_voca_id')
    session_id_raw = body.get('session_id')
    if user_voca_id is None or not session_id_raw:
        return jsonify({'code': 400, 'message': 'user_voca_id, session_id는 필수입니다.'}), 400
    try:
        user_voca_id = int(user_voca_id)
    except (TypeError, ValueError):
        return jsonify({'code': 400, 'message': 'user_voca_id는 정수여야 합니다.'}), 400
    try:
        session_uuid = UUID(str(session_id_raw))
    except (ValueError, AttributeError):
        return jsonify({'code': 400, 'message': '유효하지 않은 session_id 형식입니다.'}), 400

    try:
        result = plant_via_retry(user_id, user_voca_id, session_uuid)
    except LookupError as e:
        return jsonify({'code': 404, 'message': _msg(e, '단어를 찾을 수 없어요.')}), 404
    except Exception:
        return _fail('재출제 정답 반영')

    lapse_cleared = False
    try:
        from app import cache

        flag_key = f'study:retry_ok:{user_id}:{user_voca_id}'
        now_utc = dt.datetime.utcnow().replace(tzinfo=dt.timezone.utc)
        cache.set(flag_key, str(now_utc.timestamp()), timeout=48 * 3600)
        lapse_cleared = True
    except Exception:
        _log.warning('재출제 정답 lapse 플래그 저장 실패 (씨앗 심기는 정상)', exc_info=True)

    return jsonify({'code': 200, 'data': {
        'planted': result['planted'],
        'stage': result['stage'],
        'lapse_cleared': lapse_cleared,
    }}), 200


@farm_bp.route('/migration/seen', methods=['POST'])
@jwt_required
def migration_seen():
    """전환 안내를 확인했다고 표시.

    화면 저장소에만 닫힘을 기록하면 기기를 바꿨을 때 이미 본 안내가 다시 뜬다.
    """
    from app.services.game.farm_v2 import query

    user_id = UUID(g.user_id)
    try:
        return jsonify({'code': 200, 'data': query.mark_migration_seen(user_id)}), 200
    except Exception:
        return _fail('전환 안내 확인 표시')


# ──────────────────────────────────────────────────────────────
# 2026-11-26 서비스 장애 사과 보상 (보호권 1개, 1인 1회)
# ──────────────────────────────────────────────────────────────

# KST 2026-11-26 19:00 ~ 2026-11-27 00:00 = UTC 10:00 ~ 15:00 (컨테이너 TZ 와 무관하게 UTC 로 비교)
_OUTAGE_REWARD_START_UTC = dt.datetime(2026, 11, 26, 10, 0, 0)
_OUTAGE_REWARD_END_UTC = dt.datetime(2026, 11, 26, 15, 0, 0)
# 1인 1회 마커이자 사용자 화면용 원장 문구
_OUTAGE_REWARD_DESC = '서비스 장애 보상 (11/26)'
# 전체 공개 스위치(값 '1' 이면 공개). 꺼져 있으면 아래 테스트 계정만 지급.
_OUTAGE_REWARD_OPEN_KEY = 'heyvoca:event:outage_20261126:open'
_OUTAGE_REWARD_TEST_EMAILS = {'whrksp126@gmail.com'}


@farm_bp.route('/event/outage-reward', methods=['POST'])
@jwt_required
def outage_reward():
    """장애 사과 보상 보호권 1개를 1회 지급한다. 실패해도 홈을 막지 않도록 200 으로 답한다."""
    from app import cache, db
    from app.models.models import FarmItem, FarmItemReason, User, UserFarmItemLog
    from app.services.game.farm_v2 import inventory
    from app.utils.db_lock import lock_user

    def _no(reason):
        return jsonify({'code': 200, 'data': {'granted': False, 'reason': reason}}), 200

    try:
        now = dt.datetime.utcnow()
        if not (_OUTAGE_REWARD_START_UTC <= now < _OUTAGE_REWARD_END_UTC):
            return _no('closed')

        user_id = UUID(g.user_id)

        try:
            is_open = str(cache.get(_OUTAGE_REWARD_OPEN_KEY)) == '1'
        except Exception:
            _log.warning('장애 보상 스위치 조회 실패 - 닫힘으로 간주', exc_info=True)
            is_open = False
        if not is_open:
            email = db.session.query(User.email).filter(User.id == user_id).scalar()
            if (email or '').strip().lower() not in _OUTAGE_REWARD_TEST_EMAILS:
                db.session.rollback()
                return _no('pending')

        if not lock_user(user_id):
            db.session.rollback()
            return _no('error')

        done = (db.session.query(UserFarmItemLog.id)
                .filter(UserFarmItemLog.user_id == user_id,
                        UserFarmItemLog.reason == FarmItemReason.EVENT,
                        UserFarmItemLog.description == _OUTAGE_REWARD_DESC)
                .first())
        if done:
            db.session.rollback()
            return _no('already')

        qty_after = inventory.grant(user_id, FarmItem.SHIELD, 1, FarmItemReason.EVENT,
                                    description=_OUTAGE_REWARD_DESC)
        db.session.commit()
        return jsonify({'code': 200, 'data': {
            'granted': True, 'item': 'SHIELD', 'amount': 1, 'qty_after': qty_after,
        }}), 200
    except Exception:
        db.session.rollback()
        _log.error('장애 보상 지급 오류', exc_info=True)
        return _no('error')


# ──────────────────────────────────────────────────────────────
# 2026-12-27~29 홈서버 이전 불편 사과 보상 (보호권 1개, 1인 1회)
# ──────────────────────────────────────────────────────────────

# KST 2026-12-27 00:00 ~ 2026-12-30 00:00 = UTC 2026-12-26 15:00 ~ 2026-12-29 15:00
_MIGRATION_REWARD_START_UTC = dt.datetime(2026, 12, 26, 15, 0, 0)
_MIGRATION_REWARD_END_UTC = dt.datetime(2026, 12, 29, 15, 0, 0)
# 1인 1회 마커이자 사용자 화면용 원장 문구
_MIGRATION_REWARD_DESC = '서버 이전 보상 (12/27~29)'
# 전체 공개 스위치(값 '1' 이면 공개). 꺼져 있으면 아래 테스트 계정만 지급.
_MIGRATION_REWARD_OPEN_KEY = 'heyvoca:event:migration_20261227:open'
_MIGRATION_REWARD_TEST_EMAILS = {'whrksp126@gmail.com'}


@farm_bp.route('/event/migration-reward', methods=['POST'])
@jwt_required
def migration_reward():
    """홈서버 이전 사과 보상 보호권 1개를 1회 지급한다. 실패해도 홈을 막지 않도록 200 으로 답한다."""
    from app import cache, db
    from app.models.models import FarmItem, FarmItemReason, User, UserFarmItemLog
    from app.services.game.farm_v2 import inventory
    from app.utils.db_lock import lock_user

    def _no(reason):
        return jsonify({'code': 200, 'data': {'granted': False, 'reason': reason}}), 200

    try:
        now = dt.datetime.utcnow()
        if not (_MIGRATION_REWARD_START_UTC <= now < _MIGRATION_REWARD_END_UTC):
            return _no('closed')

        user_id = UUID(g.user_id)

        try:
            is_open = str(cache.get(_MIGRATION_REWARD_OPEN_KEY)) == '1'
        except Exception:
            _log.warning('서버 이전 보상 스위치 조회 실패 - 닫힘으로 간주', exc_info=True)
            is_open = False
        if not is_open:
            email = db.session.query(User.email).filter(User.id == user_id).scalar()
            if (email or '').strip().lower() not in _MIGRATION_REWARD_TEST_EMAILS:
                db.session.rollback()
                return _no('pending')

        if not lock_user(user_id):
            db.session.rollback()
            return _no('error')

        done = (db.session.query(UserFarmItemLog.id)
                .filter(UserFarmItemLog.user_id == user_id,
                        UserFarmItemLog.reason == FarmItemReason.EVENT,
                        UserFarmItemLog.description == _MIGRATION_REWARD_DESC)
                .first())
        if done:
            db.session.rollback()
            return _no('already')

        qty_after = inventory.grant(user_id, FarmItem.SHIELD, 1, FarmItemReason.EVENT,
                                    description=_MIGRATION_REWARD_DESC)
        db.session.commit()
        return jsonify({'code': 200, 'data': {
            'granted': True, 'item': 'SHIELD', 'amount': 1, 'qty_after': qty_after,
        }}), 200
    except Exception:
        db.session.rollback()
        _log.error('서버 이전 보상 지급 오류', exc_info=True)
        return _no('error')
