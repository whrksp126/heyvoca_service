"""햄도쿠 개편 레벨 계산 (REDESIGN_PLAN §4). DB 쓰기·마이그레이션 없음 — 기존 학습 기록에서 매번 계산.

점수 = 학습한 날 x5 + 새 씨앗 심기 x2 + 물 주기(복습 정답) x1 + 수확 x20. 모두 누적이라 하락하지 않는다
(수확은 '로그에 stability>=60 이 한 번이라도 찍힌 단어' 기준이라 이후 lapse 로 stability 가 내려가도 유지).
"""
import datetime as dt
import json

import pytz
from sqlalchemy import func, distinct, text, or_

from app import db, cache
from app.models.models import UserStudyLog, UserVocaGame, UserVoca

W_STUDY_DAY = 5
W_PLANTED = 2
W_WATERED = 1
W_HARVEST = 20
HARVEST_STABILITY = 60.0  # app/services/fsrs/thresholds.py STABILITY_MEDIUM 과 같은 값

# (Lv, 문턱, 별칭) 오름차순
LEVELS = [
    (1, 0, '씨앗 줍기'),
    (2, 30, '첫 새싹'),
    (3, 90, '물뿌리개 견습'),
    (4, 200, '꾸준 물주기'),
    (5, 380, '밭 지킴이'),
    (6, 650, '새싹 농부'),
    (7, 1000, '단골 농부'),
    (8, 1500, '첫 수확꾼'),
    (9, 2200, '당근 장인'),
    (10, 3000, '전설의 농부'),
]

_CACHE_TTL = 60


def level_for_score(score):
    """점수 -> {lv,name,score,next_threshold,progress}. 순수 함수. 만렙이면 next_threshold=None, progress=1.0."""
    score = max(int(score), 0)
    cur = LEVELS[0]
    for item in LEVELS:
        if score >= item[1]:
            cur = item
    idx = LEVELS.index(cur)
    if idx == len(LEVELS) - 1:
        return {'lv': cur[0], 'name': cur[2], 'score': score, 'next_threshold': None, 'progress': 1.0}
    nxt = LEVELS[idx + 1][1]
    progress = (score - cur[1]) / float(nxt - cur[1])
    return {'lv': cur[0], 'name': cur[2], 'score': score, 'next_threshold': nxt,
            'progress': round(min(max(progress, 0.0), 1.0), 4)}


def total_score(study_days, planted, watered, harvested):
    return (study_days * W_STUDY_DAY + planted * W_PLANTED
            + watered * W_WATERED + harvested * W_HARVEST)


def _day_offset_hours():
    """app/services/study_day.py 의 하루 경계(APP_TZ + 컷오프)를 SQL 시각 보정용 정수 시간으로."""
    from app.services.study_day import _get_tz, _get_cutoff_hour
    off = _get_tz().localize(dt.datetime.utcnow()).utcoffset()
    return int(off.total_seconds() // 3600) - _get_cutoff_hour()


def count_study_days(user_id):
    """학습한 날: user_study_log.created_at(UTC)을 학습일(KST+컷오프)로 바꿔 DISTINCT 날짜 수.
    (check_in.today_study_complete 도 같은 값이지만 보호권·미션 갱신이 섞여 로그를 정본으로 한다.)"""
    shifted = func.date(func.date_add(UserStudyLog.created_at, text('INTERVAL %d HOUR' % _day_offset_hours())))
    return db.session.query(func.count(distinct(shifted))).filter(
        UserStudyLog.user_id == user_id).scalar() or 0


def count_planted(user_id):
    """새 씨앗 심기: user_voca_game.first_planted_at(첫 독립 정답 시각) 이 NOT NULL 인 행 수."""
    return db.session.query(func.count(UserVocaGame.user_voca_id)).filter(
        UserVocaGame.user_id == user_id,
        UserVocaGame.first_planted_at.isnot(None)).scalar() or 0


def count_watered(user_id):
    """물 주기(복습 정답): user_study_log 중 was_correct=1 이면서 해당 단어의 first_planted_at 이후 기록 수.
    (심은 순간의 정답 자체는 '심기'로만 세고 복습으로 중복 계산하지 않는다.)"""
    return db.session.query(func.count(UserStudyLog.id)).join(
        UserVocaGame, UserVocaGame.user_voca_id == UserStudyLog.user_voca_id).filter(
        UserStudyLog.user_id == user_id,
        UserStudyLog.was_correct.is_(True),
        UserVocaGame.first_planted_at.isnot(None),
        UserStudyLog.created_at > UserVocaGame.first_planted_at).scalar() or 0


def count_harvested(user_id):
    """수확: stability>=60 에 한 번이라도 도달한 서로 다른 단어 수.
    user_study_log.state_after(JSON)의 stability 가 60 이상인 user_voca_id 와, user_voca.data(JSON)의
    현재 fsrs.stability 가 60 이상인 id 의 합집합 (로그가 없는 이전 데이터 보완)."""
    ids = set(r[0] for r in db.session.query(distinct(UserStudyLog.user_voca_id)).filter(
        UserStudyLog.user_id == user_id,
        UserStudyLog.state_after.isnot(None),
        func.json_extract(UserStudyLog.state_after, '$.stability') >= HARVEST_STABILITY).all())
    for uid, raw in db.session.query(UserVoca.id, UserVoca.data).filter(
            UserVoca.user_id == user_id,
            func.json_extract(UserVoca.data, '$.fsrs.stability') >= HARVEST_STABILITY).all():
        ids.add(uid)
    return len(ids)


def compute_level(user_id):
    """사용자 1명의 레벨 + 항목별 내역. 60초 Redis 캐시(캐시 오류는 무시하고 직접 계산)."""
    key = 'v2:level:%s' % user_id
    try:
        hit = cache.get(key)
        if hit:
            return hit
    except Exception:
        pass
    bd = {
        'study_days': count_study_days(user_id),
        'planted': count_planted(user_id),
        'watered': count_watered(user_id),
        'harvested': count_harvested(user_id),
    }
    result = {'level': level_for_score(total_score(bd['study_days'], bd['planted'],
                                                   bd['watered'], bd['harvested'])),
              'score_breakdown': bd}
    try:
        cache.set(key, result, timeout=_CACHE_TTL)
    except Exception:
        pass
    return result
