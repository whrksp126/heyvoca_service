"""v2 고객 문의 (/v2/support). 분류 코드는 어드민 API(routes/admin_support.py)도 같이 쓴다."""
import datetime as dt
import logging

from sqlalchemy import func

from app import db
from app.models.models import SupportInquiry
from app.utils.db_lock import begin_user_tx

CATEGORIES = {
    'payment': '결제·보석',
    'study': '학습·복습',
    'word': '단어·뜻·발음',
    'book': '단어장·상점',
    'account': '계정·로그인',
    'notify': '알림·위젯·소리',
    'bug': '오류·느려짐',
    'idea': '기능 제안',
    'etc': '기타',
}
STATUSES = ('open', 'answered', 'closed')
PLATFORMS = ('ios', 'android', 'web')
CONTENT_MIN, CONTENT_MAX = 5, 1000
DAILY_LIMIT = 20            # 사용자당 24시간
DUP_WINDOW_SEC = 600        # 같은 내용 재전송은 기존 건으로 돌려준다
LIST_MAX = 50


class SupportError(Exception):
    def __init__(self, code, message, status=400):
        super().__init__(message)
        self.code, self.message, self.status = code, message, status


def _s(value, max_len):
    if value is None:
        return None
    return str(value).strip()[:max_len] or None


def _utc(value):
    return value.isoformat() + 'Z' if value else None


def list_mine(user_id):
    rows = (SupportInquiry.query.filter(SupportInquiry.user_id == user_id)
            .order_by(SupportInquiry.created_at.desc(), SupportInquiry.id.desc()).limit(LIST_MAX).all())
    return {'inquiries': [{
        'id': r.id, 'category': r.category, 'category_label': CATEGORIES.get(r.category, r.category),
        'topic': r.topic, 'content': r.content, 'status': r.status, 'reply': r.reply,
        'created_at': _utc(r.created_at), 'replied_at': _utc(r.replied_at),
    } for r in rows]}


def create(user_id, body):
    category = body.get('category')
    if not isinstance(category, str) or category not in CATEGORIES:
        raise SupportError('invalid_category', '문의 분류를 골라 주세요.')
    content = body.get('content')
    content = content.strip() if isinstance(content, str) else ''
    if not CONTENT_MIN <= len(content) <= CONTENT_MAX:
        raise SupportError('invalid_content', '내용을 %d자 이상 %d자 이하로 적어 주세요.' % (CONTENT_MIN, CONTENT_MAX))
    platform = _s(body.get('platform'), 16)

    # 사용자 행을 잠근 뒤 확인·저장 — 동시에 두 번 눌러도 한 건만 생기고 하루 상한을 넘지 않는다
    begin_user_tx(user_id)
    now = dt.datetime.utcnow()
    dup = (SupportInquiry.query.filter(
        SupportInquiry.user_id == user_id,
        SupportInquiry.content == content,
        SupportInquiry.created_at >= now - dt.timedelta(seconds=DUP_WINDOW_SEC),
    ).order_by(SupportInquiry.id.desc()).first())
    if dup is not None:
        dup_id = dup.id
        db.session.rollback()
        return {'id': dup_id}
    count = db.session.query(func.count(SupportInquiry.id)).filter(
        SupportInquiry.user_id == user_id,
        SupportInquiry.created_at >= now - dt.timedelta(days=1),
    ).scalar() or 0
    if count >= DAILY_LIMIT:
        db.session.rollback()
        raise SupportError('daily_limit', '오늘은 문의를 더 보낼 수 없어요. 내일 다시 보내 주세요.', 429)
    row = SupportInquiry(
        user_id=user_id, category=category, topic=_s(body.get('topic'), 64), content=content,
        status='open', created_at=now,
        app_version=_s(body.get('app_version'), 32),
        platform=platform if platform in PLATFORMS else None,
        os_version=_s(body.get('os_version'), 32), device=_s(body.get('device'), 64),
    )
    db.session.add(row)
    db.session.commit()
    return {'id': row.id}


# ── 답변 알림 ──

def _push_tokens(user_id):
    from app.models.models import UserHasToken
    return [r[0] for r in db.session.query(UserHasToken.token).filter(
        UserHasToken.user_id == user_id, UserHasToken.is_message_allowed.is_(True)).all()]


def push_reply(user_id, inquiry_id):
    """답변이 왔다고 알린다 → {devices, sent}. 실패해도 답변 저장은 이미 끝났으므로 던지지 않는다.

    알림을 꺼 두었거나 기기가 없는 사람은 앱을 열 때 홈에서 답변이 바로 뜬다(앱 SupportReply.jsx).
    """
    from app.routes import fcm
    tokens = _push_tokens(user_id)
    sent = 0
    for token in tokens:
        try:
            fcm.send_push_notification('문의하신 내용에 답변이 왔어요', '눌러서 답변을 확인해 보세요.', token,
                                       data={'type': 'support_reply', 'inquiry_id': inquiry_id})
            sent += 1
        except (fcm.messaging.UnregisteredError, fcm.fb_exceptions.InvalidArgumentError):
            fcm._delete_token(token)
        except Exception:  # noqa: BLE001
            logging.getLogger(__name__).warning('문의 답변 알림 실패 inquiry=%s', inquiry_id, exc_info=True)
    return {'devices': len(tokens), 'sent': sent}
