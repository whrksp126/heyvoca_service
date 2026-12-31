"""고객 문의 어드민 API (admin_bp, X-Admin-API-Key).

  GET   /admin/support          — 목록 (필터: status/category/q, page, per_page). 미답변 먼저, 그 안에서 최신순
  GET   /admin/support/summary  — 상태별·분류별 건수
  GET   /admin/support/<id>     — 상세(사용자 닉네임·이메일 포함)
  PATCH /admin/support/<id>     — {status?, reply?, replied_by?}. reply 를 저장하면 answered + replied_at,
                                  처음 답할 때만 사용자에게 알림(응답 push = {devices, sent})
"""
import datetime as dt

from flask import jsonify, request
from sqlalchemy import func

from app import db
from app.models.models import SupportInquiry, User
from app.routes import admin_bp
from app.routes.admin import admin_required
from app.services.v2.support import CATEGORIES, STATUSES, push_reply

REPLY_MAX = 2000


def _serialize(r):
    return {
        'id': r.id,
        'user_id': str(r.user_id) if r.user_id else None,
        'category': r.category,
        'category_label': CATEGORIES.get(r.category, r.category),
        'topic': r.topic,
        'content': r.content,
        'status': r.status,
        'reply': r.reply,
        'replied_by': r.replied_by,
        'app_version': r.app_version,
        'platform': r.platform,
        'os_version': r.os_version,
        'device': r.device,
        'created_at': r.created_at.isoformat() if r.created_at else None,
        'replied_at': r.replied_at.isoformat() if r.replied_at else None,
    }


def _filtered_query(skip_status=False):
    q = SupportInquiry.query
    status = request.args.get('status')
    if status in STATUSES and not skip_status:
        q = q.filter(SupportInquiry.status == status)
    category = request.args.get('category')
    if category in CATEGORIES:
        q = q.filter(SupportInquiry.category == category)
    kw = (request.args.get('q') or '').strip()
    if kw:
        q = q.filter(db.or_(SupportInquiry.content.contains(kw, autoescape=True),
                            SupportInquiry.topic.contains(kw, autoescape=True),
                            SupportInquiry.reply.contains(kw, autoescape=True)))
    return q


@admin_bp.route('/support', methods=['GET'])
@admin_required
def admin_list_support():
    try:
        page = max(1, int(request.args.get('page', 1)))
        per_page = max(1, min(int(request.args.get('per_page', 50)), 200))
    except (TypeError, ValueError):
        page, per_page = 1, 50
    q = _filtered_query()
    total = q.count()
    rows = (q.order_by(db.case((SupportInquiry.status == 'open', 0), else_=1),
                       SupportInquiry.created_at.desc(), SupportInquiry.id.desc())
            .offset((page - 1) * per_page).limit(per_page).all())
    return jsonify({'code': 200, 'data': {
        'items': [_serialize(r) for r in rows],
        'total': total, 'page': page, 'per_page': per_page,
        'has_more': page * per_page < total,
    }})


@admin_bp.route('/support/summary', methods=['GET'])
@admin_required
def admin_support_summary():
    # 상태별 건수는 상태 필터와 무관하게(다른 필터만 적용) — 탭 숫자처럼 쓴다
    by_status = dict(_filtered_query(skip_status=True)
                     .with_entities(SupportInquiry.status, func.count(SupportInquiry.id))
                     .group_by(SupportInquiry.status).all())
    by_category = dict(_filtered_query()
                       .with_entities(SupportInquiry.category, func.count(SupportInquiry.id))
                       .group_by(SupportInquiry.category).all())
    return jsonify({'code': 200, 'data': {
        'by_status': {s: by_status.get(s, 0) for s in STATUSES},
        'by_category': {k: by_category.get(k, 0) for k in CATEGORIES},
        'categories': CATEGORIES,
    }})


@admin_bp.route('/support/<int:inquiry_id>', methods=['GET'])
@admin_required
def admin_get_support(inquiry_id):
    r = SupportInquiry.query.get(inquiry_id)
    if r is None:
        return jsonify({'code': 404, 'message': '문의를 찾을 수 없습니다.'}), 404
    user = db.session.query(User.username, User.name, User.email).filter(User.id == r.user_id).first()
    data = _serialize(r)
    data['user'] = {'nickname': user.username or user.name, 'email': user.email} if user else None
    return jsonify({'code': 200, 'data': data})


@admin_bp.route('/support/<int:inquiry_id>', methods=['PATCH'])
@admin_required
def admin_update_support(inquiry_id):
    data = request.get_json(silent=True) or {}
    status, reply = data.get('status'), data.get('reply')
    if status is not None and status not in STATUSES:
        return jsonify({'code': 400, 'message': 'status 는 open|answered|closed'}), 400
    if reply is not None:
        reply = str(reply).strip()
        if not reply or len(reply) > REPLY_MAX:
            return jsonify({'code': 400, 'message': '답변은 1~%d자로 적어 주세요.' % REPLY_MAX}), 400
    if status is None and reply is None:
        return jsonify({'code': 400, 'message': 'status 또는 reply 가 필요합니다.'}), 400
    r = SupportInquiry.query.get(inquiry_id)
    if r is None:
        return jsonify({'code': 404, 'message': '문의를 찾을 수 없습니다.'}), 404
    first_reply = reply is not None and not r.reply
    if reply is not None:
        r.reply = reply
        r.status = 'answered'
        r.replied_at = dt.datetime.utcnow()
        r.replied_by = str(data.get('replied_by') or '').strip()[:64] or None
    if status is not None:
        r.status = status
    db.session.commit()
    out = _serialize(r)
    if first_reply:
        out['push'] = push_reply(r.user_id, r.id)
    return jsonify({'code': 200, 'data': out})
