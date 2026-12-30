"""어드민 '유저 관리' — 사용자 한 명의 학습 기록 상세.

원칙
- 읽기 전용. 쓰기가 섞인 API 단계(보호권 지급·부패 확정 등)를 빼고 읽기 함수만 호출한다.
- 민감 정보(토큰·refresh·apple_refresh_token 등)는 응답에 넣지 않는다.
- 1.2.0 기준: 프로필·단어현황·연속학습·학습기록만 반환. farm 상세·아이템·업적 제거.
"""

import datetime as dt
import json
from typing import Optional
from uuid import UUID

from sqlalchemy import case, func, or_

from app import db
from app.models.models import (CheckIn, FarmItem, User, UserFarmItemLog,
                               UserStreak, UserStudyLog, UserStudySession, UserVoca, UserVocaBook, UserVocaBookMap)

CALENDAR_DAYS_DEFAULT = 90
CALENDAR_DAYS_MAX = 366
_DAY = dt.timedelta(days=1)
KST = dt.timedelta(hours=9)


def _iso(v):
    return v.isoformat() if v else None


def _utc_iso(v):
    """naive UTC DateTime → 'Z' 붙은 ISO (프론트가 현지 시각으로 바꿔 그린다)."""
    return (v.isoformat() + 'Z') if v else None


# ──────────────────────────────────────────
# 프로필
# ──────────────────────────────────────────

def _profile(user: User, listing: Optional[dict]) -> dict:
    from app.services.game.farm_v2 import localday
    listing = listing or {}
    streak = db.session.query(UserStreak).filter(UserStreak.user_id == user.id).first()
    return {
        'id': str(user.id),
        'email': user.email,
        'name': user.name,
        'username': user.username,
        'login': 'apple' if user.apple_id else ('google' if user.google_id else 'other'),
        'created_at': _utc_iso(user.created_at),
        'last_logged_at': _utc_iso(user.last_logged_at),
        'last_active': _iso(listing.get('last_active')),
        'platform': listing.get('platform') or 'unknown',
        'app_version': listing.get('app_version'),
        'real': listing.get('real'),
        'activity_state': listing.get('activity_state'),
        'active_days': listing.get('active_days', 0),
        'study_days': listing.get('study_days', 0),
        'app_deleted': bool(listing.get('app_deleted')),
        'excluded': bool(listing.get('excluded')),
        'learning_lang': user.learning_lang or 'en',
        'multi_lang_enabled': bool(user.multi_lang_enabled),
        'daily_new_limit': user.daily_new_limit,
        'gem_cnt': int(user.gem_cnt or 0),
        'streak_current': int(streak.current_streak or 0) if streak else 0,
        'streak_best': int(streak.best_streak or 0) if streak else 0,
        'timezone': localday.get_timezone(user.id),
    }


# ──────────────────────────────────────────
# 단어 현황 — 오늘 복습·전체 단어 수·단어장 목록
# ──────────────────────────────────────────

def _langs(user: User) -> list:
    rows = (db.session.query(UserVoca.dict_lang).filter(UserVoca.user_id == user.id)
            .distinct().all())
    langs = {(r[0] or 'en') for r in rows} | {user.learning_lang or 'en'}
    first = user.learning_lang or 'en'
    return [first] + sorted(l for l in langs if l != first)


def _word_summary(user_id: UUID, now: dt.datetime, langs: list) -> dict:
    from app.services.game.farm_v2 import query
    by_lang = {}
    for lang in langs:
        ov = query.get_overview(user_id, now, refresh=False, lang=lang)
        counts = ov.get('counts') or {}
        total = sum(counts.values())
        today = ov.get('today') or {}
        by_lang[lang] = {
            'total': total,
            'care_due_cnt': int(today.get('care_due_cnt') or 0),
            'care_left_cnt': int(today.get('care_left_cnt') or 0),
        }

    books = (db.session.query(UserVocaBook).filter(UserVocaBook.user_id == user_id)
             .order_by(UserVocaBook.created_at.asc()).all())
    totals = {}
    if books:
        for bid, cnt in (db.session.query(UserVocaBookMap.user_voca_book_id, func.count(UserVocaBookMap.id))
                         .filter(UserVocaBookMap.user_voca_book_id.in_([b.id for b in books]))
                         .group_by(UserVocaBookMap.user_voca_book_id).all()):
            totals[bid] = int(cnt or 0)

    return {
        'by_lang': by_lang,
        'books': [{
            'id': str(b.id), 'name': b.name, 'language': b.language or 'en',
            'bookstore_id': b.bookstore_id, 'total': totals.get(b.id, 0),
        } for b in books],
    }


# ──────────────────────────────────────────
# 연속 학습 + 농장 방문 달력 (쓰기 없는 /farm/streak)
# ──────────────────────────────────────────

def _streak(user_id: UUID, now: dt.datetime, home_streak: dict, calendar_days: int) -> dict:
    from app.models.models import FarmItemReason
    from app.services.game.farm_v2 import inventory, localday, streak_v2

    tz = localday.get_timezone(user_id)
    today = localday.local_day(now, tz)
    since = today - dt.timedelta(days=calendar_days - 1)

    day_rows = (
        db.session.query(CheckIn.attendence_date, CheckIn.streak_qualified, CheckIn.streak_protected,
                         CheckIn.daily_mission_complete, CheckIn.correct_word_cnt,
                         CheckIn.today_study_complete)
        .filter(CheckIn.user_id == user_id, CheckIn.attendence_date >= since,
                CheckIn.attendence_date <= today)
        .all()
    )
    day_map = {d: (bool(q), bool(p), bool(m), int(c or 0), bool(s)) for d, q, p, m, c, s in day_rows}
    calendar = []
    cursor = since
    while cursor <= today:
        q, p, m, c, s = day_map.get(cursor, (False, False, False, 0, False))
        calendar.append({'date': cursor.isoformat(), 'qualified': q, 'protected': p,
                         'daily_mission_complete': m, 'correct_cnt': c, 'attended': s or q,
                         'status': streak_v2.day_status(q, p), 'is_today': cursor == today})
        cursor += _DAY

    st = db.session.query(UserStreak).filter(UserStreak.user_id == user_id).first()
    shield_cnt = inventory.get_qty(user_id, FarmItem.SHIELD)
    pause = earn_back = next_milestone = None
    if st is not None:
        pause = streak_v2._pause_view(st, user_id, today, now, have=shield_cnt)
        earn_back = streak_v2._earn_back_view(st, user_id, today)
        next_milestone = streak_v2._next_milestone(st)

    shield_logs = (
        db.session.query(UserFarmItemLog)
        .filter(UserFarmItemLog.user_id == user_id, UserFarmItemLog.item_type == FarmItem.SHIELD)
        .order_by(UserFarmItemLog.created_at.desc()).limit(50).all()
    )
    protected_days = [d.isoformat() for (d,) in (
        db.session.query(CheckIn.attendence_date)
        .filter(CheckIn.user_id == user_id, CheckIn.streak_protected.is_(True))
        .order_by(CheckIn.attendence_date.desc()).limit(100).all())]

    return {
        **home_streak,   # current/best/today_done/today_correct/required/paused/pause/earn_back — 홈 카드 값
        'shield_cnt': shield_cnt,
        'pause': pause if pause is not None else home_streak.get('pause'),
        'earn_back': earn_back if earn_back is not None else home_streak.get('earn_back'),
        'next_milestone': next_milestone,
        'last_qualified_day': _iso(st.last_qualified_day) if st else None,
        'protected_days_cnt': int(st.protected_days_cnt or 0) if st else 0,
        'protected_days': protected_days,
        'shield_logs': [{
            'amount': l.amount, 'reason': l.reason.value if isinstance(l.reason, FarmItemReason) else str(l.reason),
            'balance_after': l.balance_after, 'description': l.description, 'created_at': _utc_iso(l.created_at),
        } for l in shield_logs],
        'timezone': tz,
        'today': today.isoformat(),
        'calendar': calendar,
    }




# ──────────────────────────────────────────
# 공개 함수
# ──────────────────────────────────────────

def get_detail(user_id: UUID, listing: Optional[dict] = None, calendar_days: int = CALENDAR_DAYS_DEFAULT) -> Optional[dict]:
    from app.services.game.farm_v2 import query
    user = db.session.query(User).filter(User.id == user_id).first()
    if user is None:
        return None
    now = dt.datetime.utcnow()
    calendar_days = max(7, min(int(calendar_days or CALENDAR_DAYS_DEFAULT), CALENDAR_DAYS_MAX))
    langs = _langs(user)
    home_streak = query._streak_state(user_id, now)
    sessions_total = int(db.session.query(func.count(UserStudySession.id))
                         .filter(UserStudySession.user_id == user_id).scalar() or 0)
    return {
        'profile': _profile(user, listing),
        'languages': langs,
        'words': _word_summary(user_id, now, langs),
        'streak': _streak(user_id, now, home_streak, calendar_days),
        'sessions_total': sessions_total,
        'generated_at': _utc_iso(now),
    }


def get_history(user_id: UUID, page: int = 1, per_page: int = 30, include_empty: bool = False) -> dict:
    """학습 세션 최근순 페이지.

    문제 수·정답·풀이 시간은 세션 행의 저장값이 아니라 **실제 답안 로그(UserStudyLog)** 로 센다 —
    중간에 닫은 세션은 question_count 가 0 으로 남아 있지만 푼 문제는 로그에 있다.
    기본은 답안이 하나도 없는 빈 세션(열었다 바로 닫음)을 뺀다(include_empty=1 이면 포함).
    """
    has_log = (db.session.query(UserStudyLog.id)
               .filter(UserStudyLog.session_id == UserStudySession.id).exists())
    q = db.session.query(UserStudySession).filter(UserStudySession.user_id == user_id)
    if not include_empty:
        q = q.filter(or_(UserStudySession.question_count > 0, has_log))
    q = q.order_by(UserStudySession.started_at.desc(), UserStudySession.id.desc())
    rows = q.offset((page - 1) * per_page).limit(per_page + 1).all()
    has_more = len(rows) > per_page
    rows = rows[:per_page]

    agg, qtypes = {}, {}
    if rows:
        for sid, n, correct, ms, first, last in (
                db.session.query(UserStudyLog.session_id, func.count(UserStudyLog.id),
                                 func.sum(case((UserStudyLog.was_correct.is_(True), 1), else_=0)),
                                 func.sum(UserStudyLog.time_taken_ms),
                                 func.min(UserStudyLog.created_at), func.max(UserStudyLog.created_at))
                .filter(UserStudyLog.session_id.in_([s.id for s in rows]))
                .group_by(UserStudyLog.session_id).all()):
            agg[sid.hex] = (int(n or 0), int(correct or 0), int(ms or 0), first, last)
        # 문제 유형별 문항 수·정답 수 — 어드민 학습 기록에 앱 문제 유형 그림으로 보여 준다
        for sid, qtype, n, correct in (
                db.session.query(UserStudyLog.session_id, UserStudyLog.question_type, func.count(UserStudyLog.id),
                                 func.sum(case((UserStudyLog.was_correct.is_(True), 1), else_=0)))
                .filter(UserStudyLog.session_id.in_([s.id for s in rows]))
                .group_by(UserStudyLog.session_id, UserStudyLog.question_type).all()):
            qtypes.setdefault(sid.hex, []).append(
                {'type': qtype, 'count': int(n or 0), 'correct': int(correct or 0)})

    items = []
    for s in rows:
        n, correct, ms, first, last = agg.get(s.id.hex, (0, 0, 0, None, None))
        qc = n or int(s.question_count or 0)
        cc = correct if n else int(s.correct_count or 0)
        end = s.finished_at or last
        dur = None
        if s.started_at and end and end >= s.started_at:
            dur = int((end - s.started_at).total_seconds())
        try:
            book_cnt = len(json.loads(s.book_ids)) if s.book_ids else 0
        except (TypeError, ValueError):
            book_cnt = 0
        items.append({
            'id': str(s.id), 'test_type': s.test_type,
            'question_count': qc, 'correct_count': cc,
            'accuracy': round(cc * 100.0 / qc, 1) if qc else None,
            'duration_sec': dur, 'answer_time_sec': round(ms / 1000) if ms else None,
            'finished': s.finished_at is not None, 'book_cnt': book_cnt,
            'question_types': sorted(qtypes.get(s.id.hex, []), key=lambda x: -x['count']),
            'started_at': _utc_iso(s.started_at), 'finished_at': _utc_iso(s.finished_at),
            'date_kst': (s.started_at + KST).date().isoformat() if s.started_at else None,
        })
    return {'items': items, 'page': page, 'per_page': per_page, 'has_more': has_more}
