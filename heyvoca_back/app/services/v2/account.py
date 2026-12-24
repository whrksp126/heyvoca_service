"""v2 내 정보·프로필·설정·실험실·학습 언어. 계약: design_refs/hamdoku/docs/front_data_needs.md"""
import datetime as dt
from uuid import UUID

from sqlalchemy import func

from app import db
from app.models.models import (
    User, UserStudyLog, UserGoals, Goals, GoalType, UserHasToken, UserFarmItem, FarmItem,
)
from app.services.v2 import prefs
from app.services.v2.level import compute_level

AVATARS = {'happy', 'smile', 'wink', 'love', 'shy', 'wow', 'sleepy', 'fight', 'laugh', 'tear', 'cool', 'think',
           'safari', 'chef', 'crown', 'artist'}

# 업적 6종 — 기존 이름 그대로, 화면 순서·메달 색
ACHIEVEMENTS = [
    ('초대왕', 'invite', 'blue'), ('출석왕', 'attend', 'purple'), ('노력왕', 'effort', 'orange'),
    ('끈기왕', 'grit', 'green'), ('독서왕', 'reader', 'yellow'), ('암기왕', 'memory', 'red'),
]
LAB_FEATURES = {'recall_first': 'recall_first_enabled', 'multi_lang': 'multi_lang_enabled'}


class AccountError(Exception):
    def __init__(self, code, message, status=400):
        super().__init__(message)
        self.code, self.message, self.status = code, message, status


def _user(user_id):
    u = User.query.filter_by(id=user_id).first()
    if u is None:
        raise AccountError('user_not_found', '사용자를 찾을 수 없어요.', 404)
    return u


def shields(user_id):
    qty = db.session.query(UserFarmItem.qty).filter(
        UserFarmItem.user_id == user_id, UserFarmItem.item_type == FarmItem.SHIELD).scalar()
    return int(qty or 0)


def build_me(user_id):
    u = _user(user_id)
    p = prefs.get(user_id)
    lv = compute_level(u.id)
    return {
        'user': {'id': str(u.id), 'nickname': u.username or u.name, 'profile_image': None,
                 'avatar': p['avatar'], 'frame': p['frame'], 'costume': p.get('costume') or ''},
        'gem_cnt': int(u.gem_cnt or 0),
        'level': lv['level'],
        'score_breakdown': lv['score_breakdown'],
        'learning_lang': u.learning_lang or 'en',
        'lab': lab_features(u),
    }


def lab_features(u):
    return {k: bool(getattr(u, col, False)) for k, col in LAB_FEATURES.items()}


# ── 프로필 ──

def _week_start(today):
    return today - dt.timedelta(days=today.weekday())


def _profile_stats(user_id):
    from app.services.game.farm_v2.query import _streak_state
    from app.services.study_day import logical_today, logical_day_start_utc

    now = dt.datetime.utcnow()
    from app.services.v2 import combo as v2combo
    from app.utils.dict_lang import get_dict_lang
    lang = get_dict_lang()
    cs = v2combo.state(user_id)  # 학습 언어별
    st = _streak_state(user_id, now)
    today = logical_today(now)
    week_from = logical_day_start_utc(now) - dt.timedelta(days=(today - _week_start(today)).days)
    weekly = db.session.query(func.count(func.distinct(UserStudyLog.user_voca_id))).filter(
        UserStudyLog.user_id == user_id, UserStudyLog.created_at >= week_from,
        UserStudyLog.dict_lang == lang).scalar() or 0
    learned = db.session.query(func.count(func.distinct(UserStudyLog.user_voca_id))).filter(
        UserStudyLog.user_id == user_id, UserStudyLog.dict_lang == lang).scalar() or 0
    # 퍼펙트 = 5문제 이상 푼 학습 회차 중 모두 맞힌 회차
    sub = (db.session.query(UserStudyLog.session_id,
                            func.count(UserStudyLog.id).label('n'),
                            func.min(UserStudyLog.was_correct).label('all_ok'))
           .filter(UserStudyLog.user_id == user_id, UserStudyLog.dict_lang == lang)
           .group_by(UserStudyLog.session_id).subquery())
    perfect = db.session.query(func.count()).select_from(sub).filter(sub.c.n >= 5, sub.c.all_ok == 1).scalar() or 0
    return {
        'best_combo': {'now': int(cs['current']), 'best': int(cs['best'])},
        'weekly_words': int(weekly),
        'streak_days': {'now': int(st['current']), 'best': int(st['best'])},
        'learned_words': int(learned),
        'perfect_count': int(perfect),
        'tbd': None,
    }


def _achievements(user_id):
    rows = (db.session.query(GoalType.type, Goals.level, Goals.goal_text, Goals.goal)
            .join(Goals, GoalType.id == Goals.type_id).order_by(GoalType.id, Goals.level).all())
    criteria = {}
    for t, lv, text, goal in rows:
        criteria.setdefault(t, []).append((lv, text or '%s %d단계' % (t, lv)))
    done_rows = (db.session.query(GoalType.type, func.max(Goals.level))
                 .select_from(UserGoals).join(Goals, UserGoals.goal_id == Goals.id)
                 .join(GoalType, Goals.type_id == GoalType.id)
                 .filter(UserGoals.user_id == user_id, UserGoals.completed_at.isnot(None))
                 .group_by(GoalType.type).all())
    done = {t: int(lv or 0) for t, lv in done_rows}
    items, total, achieved = [], 0, 0
    for name, key, badge in ACHIEVEMENTS:
        levels = criteria.get(name, [])
        lv = done.get(name, 0)
        nxt = next((txt for l, txt in levels if l == lv + 1), None)
        if nxt:
            nxt = nxt.replace(' 달성', '')
        items.append({'key': key, 'name': name, 'lv': lv, 'max': len(levels) or 10,
                      'next_goal': nxt, 'badge': badge})
        total += len(levels) or 10
        achieved += lv
    return {'done': achieved, 'total': total, 'items': items}


def build_profile(user_id):
    u = _user(user_id)
    out = build_me(user_id)
    out.update({
        'started_at': (u.created_at or dt.datetime.utcnow()).date().isoformat(),
        'motto': prefs.get(user_id)['motto'],
        'stats': _profile_stats(user_id),
        'achievements': _achievements(user_id),
    })
    return out


def save_avatar(user_id, body):
    patch = {}
    if body.get('avatar') is not None:
        if body['avatar'] not in AVATARS:
            raise AccountError('invalid_avatar', '없는 아바타예요.')
        patch['avatar'] = body['avatar']
    if body.get('costume') is not None:
        if body['costume'] not in prefs.COSTUMES:
            raise AccountError('invalid_costume', '없는 코스튬이에요.')
        patch['costume'] = body['costume']
    if body.get('frame') is not None:
        if body['frame'] not in prefs.FRAMES:
            raise AccountError('invalid_frame', '없는 액자예요.')
        patch['frame'] = body['frame']
    prefs.update(user_id, **patch)
    return build_me(user_id)


def save_motto(user_id, motto):
    motto = str(motto or '').strip()[:30]
    prefs.update(user_id, motto=motto)
    return {'motto': motto}


def save_nickname(user_id, nickname):
    nickname = str(nickname or '').strip()
    if not (1 <= len(nickname) <= 12):
        raise AccountError('invalid_nickname', '닉네임은 1~12자로 지어 주세요.')
    u = _user(user_id)
    u.username = nickname
    db.session.commit()
    return build_me(user_id)


# ── 설정 ──

def _mask(email):
    if not email or '@' not in email:
        return None
    name, dom = email.split('@', 1)
    return (name[:2] + '***@' + dom) if len(name) > 2 else (name[:1] + '***@' + dom)


def _notify(user_id):
    rows = db.session.query(UserHasToken.is_message_allowed, UserHasToken.is_marketing_allowed).filter(
        UserHasToken.user_id == user_id).all()
    if not rows:
        return {'study': True, 'marketing': False, 'has_device': False}
    return {'study': any(r[0] for r in rows), 'marketing': any(r[1] for r in rows), 'has_device': True}


def build_settings(user_id):
    u = _user(user_id)
    p = prefs.get(user_id)
    provider = 'apple' if u.apple_id else ('google' if u.google_id else 'email')
    return {
        'daily_new': int(u.daily_new_limit if u.daily_new_limit is not None else 20),
        'show_examples': bool(p['show_examples']),
        'notify': _notify(user_id),
        'theme': p['theme'],
        'account': {'provider': provider, 'linked': provider != 'email', 'email': _mask(u.email)},
        'learning_lang': u.learning_lang or 'en',
        'lab': lab_features(u),
        'study': {'new_order': p['new_order'], 'quiz_dir': p['quiz_dir'],
                  'quiz_listen': bool(p['quiz_listen']), 'auto_speak': bool(p['auto_speak']),
                  'recall_apply': bool(p['recall_apply']),
                  'sentence': bool(p['sentence_study'])},
    }


def save_settings(user_id, body):
    u = _user(user_id)
    if 'daily_new' in body:
        try:
            v = int(body['daily_new'])
        except (TypeError, ValueError):
            raise AccountError('invalid_daily_new', '하루 학습량이 올바르지 않아요.')
        from app.routes.auth import DAILY_NEW_LIMIT_MIN, DAILY_NEW_LIMIT_MAX
        if not DAILY_NEW_LIMIT_MIN <= v <= DAILY_NEW_LIMIT_MAX:
            raise AccountError('invalid_daily_new', '하루 새 단어는 %d~%d개로 정할 수 있어요.' % (DAILY_NEW_LIMIT_MIN, DAILY_NEW_LIMIT_MAX))
        u.daily_new_limit = v
    if 'show_examples' in body:
        prefs.update(user_id, show_examples=bool(body['show_examples']))
    st = body.get('study')
    if isinstance(st, dict):
        patch = {}
        if st.get('new_order') in prefs.NEW_ORDERS:
            patch['new_order'] = st['new_order']
        if st.get('quiz_dir') in prefs.QUIZ_DIRS:
            patch['quiz_dir'] = st['quiz_dir']
        for k in ('quiz_listen', 'auto_speak', 'recall_apply'):
            if k in st:
                patch[k] = bool(st[k])
        if 'sentence' in st:
            patch['sentence_study'] = bool(st['sentence'])
        if patch:
            prefs.update(user_id, **patch)
    if 'theme' in body and body['theme'] in prefs.THEMES:
        prefs.update(user_id, theme=body['theme'])
    n = body.get('notify')
    if isinstance(n, dict):
        vals = {}
        if 'study' in n:
            vals[UserHasToken.is_message_allowed] = bool(n['study'])
        if 'marketing' in n:
            vals[UserHasToken.is_marketing_allowed] = bool(n['marketing'])
        if vals:
            db.session.query(UserHasToken).filter(UserHasToken.user_id == user_id).update(
                vals, synchronize_session=False)
    if isinstance(body.get('lab'), dict):
        for k, v in body['lab'].items():
            if k in LAB_FEATURES:
                setattr(u, LAB_FEATURES[k], bool(v))
                if k == 'multi_lang' and not v:
                    u.learning_lang = 'en'   # 다른 언어 학습을 끄면 영어로 돌린다(갇힘 방지)
    if 'learning_lang' in body:
        from app.utils.dict_lang import normalize_lang
        lang = normalize_lang(body['learning_lang'])
        if lang is None:
            raise AccountError('invalid_lang', '지원하지 않는 언어예요.')
        # 학습 언어는 2026-12-22 정식 기능 — 실험실 켜기 없이 영어·일본어 모두 고를 수 있다
        u.learning_lang = lang
    db.session.commit()
    return build_settings(user_id)


def register_token(user_id, token):
    """앱이 알려 준 기기 알림 토큰 등록(기존 /fcm/save_token 과 같은 동작)."""
    token = str(token or '').strip()
    if not token:
        return _notify(user_id)
    row = UserHasToken.query.filter_by(user_id=user_id, token=token).first()
    if row is None:
        db.session.add(UserHasToken(user_id=user_id, token=token))
        db.session.commit()
    return _notify(user_id)
