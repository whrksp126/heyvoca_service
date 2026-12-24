"""v2 보카 통계 — 이번 주 학습 · 최근 기록 · 다시 볼 단어(취약/헷갈림). 정본은 user_study_log.

- 학습 1회 = session_id 하나. test_type 'plant' = 신규 단어 학습, 그 밖 = 단어 학습.
- 신규 단어 학습에서 'spellingFill' 로 남은 기록 = '이미 알아요'(아시나요? 확인에서 맞힘), 그 밖 = 새로 배움.
- 취약 단어 = 최근 90일에 한 번 이상 틀렸고 (마지막 답이 오답이거나 정답률 70% 미만)인 단어.
- 헷갈린 단어 = 사지선다·카드 맞추기에서 서로 바꿔 고른 짝. v2 학습부터 모은다(Redis, 아직 DB 칸 없음).
"""
import datetime as dt

from app.utils.dict_lang import get_dict_lang
import json
from collections import OrderedDict, defaultdict

from sqlalchemy import func

from app import db, cache
from app.models.models import UserStudyLog, UserVoca

WEAK_DAYS = 90
PAGE = 10


def _kst(t):
    return t + dt.timedelta(hours=9)


def _words(uv_ids):
    """{user_voca_id: {word, meaning(대표 뜻 2개), pos(한국어 품사), meaningPos(뜻별 품사)}}.

    사전에 연결된 뜻의 품사는 user_voca 에 저장하지 않으므로(meaning_pos 는 사용자가 적은 품사만) 사전에서 찾는다.
    pos 는 보여 주는 뜻들의 품사를 겹치지 않게 이은 값('명사·동사'), 모르면 ''.
    """
    from app.services.meaning_pos import load_dict_meaning_pos, attach_meaning_pos
    from app.services.v2.learn_words import meaning_text, pos_label
    rows = db.session.query(UserVoca.id, UserVoca.word, UserVoca.voca_meanings, UserVoca.meaning_pos,
                            UserVoca.voca_id, UserVoca.dict_lang).filter(UserVoca.id.in_(list(uv_ids) or [0])).all()
    # voca_id 는 언어별 사전에서 겹친다 — 지금 사전 언어의 단어만 사전 품사를 찾는다
    lang = get_dict_lang()
    lookup = load_dict_meaning_pos((r.voca_id for r in rows if r.dict_lang == lang), include_ja=True)
    out = {}
    for r in rows:
        try:
            ms = json.loads(r.voca_meanings or '[]')
        except ValueError:
            ms = []
        ms = [str(m) for m in ms or [] if m][:2]
        voca_id = r.voca_id if r.dict_lang == lang else None
        labels = [pos_label([p]) for p in attach_meaning_pos(voca_id, ms, lookup, r.meaning_pos)]
        out[r.id] = {'word': r.word, 'meaning': meaning_text(ms), 'meaningPos': labels,
                     'pos': '·'.join(dict.fromkeys(x for x in labels if x))}
    return out


# ── 이번 주 ──

def _week(user_id, today):
    from app.services.study_day import logical_date
    monday = today - dt.timedelta(days=today.weekday())
    start = dt.datetime.combine(monday - dt.timedelta(days=7), dt.time()) - dt.timedelta(hours=10)
    rows = db.session.query(UserStudyLog.created_at, UserStudyLog.user_voca_id, UserStudyLog.session_id,
                            UserStudyLog.time_taken_ms).filter(
        UserStudyLog.user_id == user_id, UserStudyLog.created_at >= start,
        UserStudyLog.dict_lang == get_dict_lang()).all()
    days = [{'ms': 0, 'words': set(), 'sessions': set()} for _ in range(7)]
    last = {'ms': 0, 'words': set(), 'sessions': set()}
    for at, uv, sid, ms in rows:
        d = logical_date(at)
        idx = (d - monday).days
        bucket = days[idx] if 0 <= idx < 7 else (last if -7 <= idx < 0 else None)
        if bucket is None:
            continue
        bucket['ms'] += int(ms or 0)
        bucket['words'].add(uv)
        bucket['sessions'].add(sid)

    def out(b):
        return {'min': int(round(b['ms'] / 60000.0)), 'words': len(b['words']), 'sessions': len(b['sessions'])}
    return {'days': [out(b) for b in days], 'last': out(last), 'today_idx': today.weekday()}


# ── 최근 기록 ──

def sessions(user_id, limit=20, offset=0):
    from app.services.study_day import logical_today, logical_date
    today = logical_today(dt.datetime.utcnow())
    recent = (db.session.query(UserStudyLog.session_id, func.max(UserStudyLog.created_at).label('last'))
              .filter(UserStudyLog.user_id == user_id, UserStudyLog.dict_lang == get_dict_lang())
              .group_by(UserStudyLog.session_id)
              .order_by(func.max(UserStudyLog.created_at).desc())
              .offset(offset).limit(limit).all())
    sids = [r[0] for r in recent]
    if not sids:
        return {'items': [], 'more': False}
    logs = (db.session.query(UserStudyLog.session_id, UserStudyLog.user_voca_id, UserStudyLog.was_correct,
                             UserStudyLog.test_type, UserStudyLog.question_type, UserStudyLog.created_at,
                             UserStudyLog.time_taken_ms)
            .filter(UserStudyLog.user_id == user_id, UserStudyLog.session_id.in_(sids))
            .order_by(UserStudyLog.created_at.asc()).all())
    by_sid = defaultdict(list)
    for row in logs:
        by_sid[row[0]].append(row)
    words = _words({r[1] for r in logs})
    items = []
    for sid, last in recent:
        rows = by_sid.get(sid) or []
        if not rows:
            continue
        is_new = rows[0][3] == 'plant'
        first_at = rows[0][5]
        sec = max(int((last - first_at).total_seconds()), int(sum(int(r[6] or 0) for r in rows) / 1000))
        per = OrderedDict()
        for _, uv, ok, _tt, qt, _at, _ms in rows:
            e = per.setdefault(uv, {'tries': 0, 'ok': True, 'qt': qt})
            e['tries'] += 1
            e['ok'] = e['ok'] and bool(ok)
        wl = []
        for uv, e in per.items():
            w = dict(words.get(uv) or {'word': '?', 'meaning': '', 'pos': ''})
            if is_new:
                w['badge'] = 'known' if e['qt'] == 'spellingFill' else 'learned'
            else:
                w['ok'] = e['ok']
                w['badge'] = 'weak' if not e['ok'] else ('master' if e['tries'] >= 2 else None)
            wl.append(w)
        item = {'id': str(sid), 'type': 'new' if is_new else 'review',
                'ago': (today - logical_date(last)).days, 'time': _kst(last).strftime('%H:%M'), 'sec': sec,
                'words': wl}
        if is_new:
            item['known'] = sum(1 for w in wl if w['badge'] == 'known')
            item['learned'] = len(wl) - item['known']
        else:
            item['questions'] = len(rows)
            item['correct'] = sum(1 for r in rows if r[2])
        items.append(item)
    return {'items': items, 'more': len(recent) == limit}


# ── 다시 볼 단어 ──

def weak_ids(user_id):
    """취약 단어 id 전부(자주 틀린 순) — '취약 단어 복습하기' 세션용."""
    return weak(user_id, ids_only=True)


def weak(user_id, page=0, ids_only=False):
    from app.services.study_day import logical_today, logical_date
    today = logical_today(dt.datetime.utcnow())
    since = dt.datetime.utcnow() - dt.timedelta(days=WEAK_DAYS)
    rows = (db.session.query(UserStudyLog.user_voca_id, UserStudyLog.was_correct, UserStudyLog.created_at)
            .filter(UserStudyLog.user_id == user_id, UserStudyLog.created_at >= since,
                    UserStudyLog.dict_lang == get_dict_lang())
            .order_by(UserStudyLog.created_at.asc()).all())
    per = {}
    for uv, ok, at in rows:
        e = per.setdefault(uv, {'seen': 0, 'wrong': 0, 'last_ok': True, 'wrong_days': []})
        e['seen'] += 1
        e['last_ok'] = bool(ok)
        if not ok:
            e['wrong'] += 1
            d = (today - logical_date(at)).days
            if d not in e['wrong_days']:
                e['wrong_days'].append(d)
    weak_ids = [uv for uv, e in per.items()
                if e['wrong'] and (not e['last_ok'] or (e['seen'] - e['wrong']) / float(e['seen']) < 0.7)]
    # 지운 단어(단어장에서 뺀 단어)는 세지 않는다 — 개수만 있고 목록이 비는 일이 없게
    alive = {r[0] for r in db.session.query(UserVoca.id).filter(UserVoca.id.in_(weak_ids or [0])).all()}
    weak_ids = [uv for uv in weak_ids if uv in alive]
    weak_ids.sort(key=lambda uv: (-per[uv]['wrong'], min(per[uv]['wrong_days'] or [999])))
    if ids_only:
        return weak_ids
    total = len(weak_ids)
    chunk = weak_ids[page * PAGE:(page + 1) * PAGE]
    words = _words(chunk)
    items = []
    for uv in chunk:
        e = per[uv]
        w = words.get(uv)
        if not w:
            continue
        days = sorted(e['wrong_days'])
        items.append(dict(w, id=uv, wrong=e['wrong'], seen=e['seen'], lastAgo=days[0] if days else 0,
                          history=days[:6]))
    return {'total': total, 'items': items, 'page': page, 'more': (page + 1) * PAGE < total}


def mastered(user_id, page=0):
    """잘 외운 단어 — 최근 90일에 3번 이상 만났고 마지막 3번을 연속으로 맞힌 단어. 많이 맞힌 순."""
    from app.services.study_day import logical_today, logical_date
    today = logical_today(dt.datetime.utcnow())
    since = dt.datetime.utcnow() - dt.timedelta(days=WEAK_DAYS)
    rows = (db.session.query(UserStudyLog.user_voca_id, UserStudyLog.was_correct, UserStudyLog.created_at)
            .filter(UserStudyLog.user_id == user_id, UserStudyLog.created_at >= since,
                    UserStudyLog.dict_lang == get_dict_lang())
            .order_by(UserStudyLog.created_at.asc()).all())
    per = {}
    for uv, ok, at in rows:
        e = per.setdefault(uv, {'seen': 0, 'right': 0, 'run': 0, 'last': at})
        e['seen'] += 1
        e['right'] += 1 if ok else 0
        e['run'] = e['run'] + 1 if ok else 0
        e['last'] = at
    ids = [uv for uv, e in per.items() if e['seen'] >= 3 and e['run'] >= 3]
    alive = {r[0] for r in db.session.query(UserVoca.id).filter(UserVoca.id.in_(ids or [0])).all()}
    ids = [uv for uv in ids if uv in alive]
    ids.sort(key=lambda uv: (-per[uv]['run'], -per[uv]['right'], -per[uv]['last'].timestamp()))
    total = len(ids)
    chunk = ids[page * PAGE:(page + 1) * PAGE]
    words = _words(chunk)
    items = []
    for uv in chunk:
        e = per[uv]
        w = words.get(uv)
        if w:
            items.append(dict(w, id=uv, seen=e['seen'], right=e['right'], run=e['run'],
                              lastAgo=(today - logical_date(e['last'])).days))
    return {'total': total, 'items': items, 'page': page, 'more': (page + 1) * PAGE < total}


def studied(user_id, page=0):
    """학습한 단어 전부(지금 학습 언어) — 최근에 본 순. 지운 단어는 뺀다."""
    from app.services.study_day import logical_today, logical_date
    today = logical_today(dt.datetime.utcnow())
    q = (db.session.query(UserStudyLog.user_voca_id, func.count().label('seen'),
                          func.sum(UserStudyLog.was_correct).label('right'),
                          func.max(UserStudyLog.created_at).label('last'))
         .join(UserVoca, UserVoca.id == UserStudyLog.user_voca_id)
         .filter(UserStudyLog.user_id == user_id, UserStudyLog.dict_lang == get_dict_lang())
         .group_by(UserStudyLog.user_voca_id))
    total = q.count()
    rows = q.order_by(func.max(UserStudyLog.created_at).desc()).offset(page * PAGE).limit(PAGE).all()
    words = _words([r[0] for r in rows])
    items = []
    for uv, seen, right, last in rows:
        w = words.get(uv)
        if w:
            items.append(dict(w, id=uv, seen=int(seen), right=int(right or 0),
                              lastAgo=(today - logical_date(last)).days))
    return {'total': total, 'items': items, 'page': page, 'more': (page + 1) * PAGE < total}


def _confused_key(user_id):
    return 'v2:confused:%s' % user_id


def add_confused(user_id, a, b):
    """사지선다·카드 맞추기에서 a(정답 단어) 자리에 b(다른 단어)를 고른 기록. 원자적 upsert 후 commit."""
    if not a or not b or a == b:
        return
    lo, hi = sorted([int(a), int(b)])
    from sqlalchemy.dialects.mysql import insert
    from app.models.models import UserConfusedPair
    now = dt.datetime.utcnow()
    stmt = insert(UserConfusedPair.__table__).values(user_id=user_id, uv_a=lo, uv_b=hi, count=1, last_at=now)
    stmt = stmt.on_duplicate_key_update(count=UserConfusedPair.__table__.c.count + 1, last_at=now)
    db.session.execute(stmt)
    db.session.commit()


def _confused_data(user_id):
    """{'a|b': {'count', 'last'}} — DB 가 정본, 옮기기 전 Redis 기록(v2:confused)은 합친다."""
    from app.models.models import UserConfusedPair
    data = {}
    for k, e in (cache.get(_confused_key(user_id)) or {}).items():
        try:   # 예전 키는 문자열 정렬('10|9')이었다 — 숫자 정렬로 맞춘다
            k = '%d|%d' % tuple(sorted(int(x) for x in k.split('|')))
        except ValueError:
            continue
        data[k] = {'count': int(e.get('count') or 0), 'last': e.get('last')}
    for r in UserConfusedPair.query.filter_by(user_id=user_id).all():
        k = '%d|%d' % (r.uv_a, r.uv_b)
        old = data.get(k) or {'count': 0, 'last': None}
        last = r.last_at.isoformat()
        data[k] = {'count': old['count'] + r.count, 'last': max(last, old['last'] or '')}
    return data


def confused(user_id, page=0):
    from app.services.study_day import logical_today, logical_date
    data = _confused_data(user_id)
    today = logical_today(dt.datetime.utcnow())
    pairs = sorted(data.items(), key=lambda kv: (-kv[1]['count'], kv[1]['last'] or ''), reverse=False)
    ids = {int(x) for k, _ in pairs for x in k.split('|') if x.isdigit()}
    words = _words(ids)
    items = []
    for k, e in pairs:
        a, b = [int(x) for x in k.split('|')]
        if a not in words or b not in words:
            continue
        last = dt.datetime.fromisoformat(e['last']) if e.get('last') else dt.datetime.utcnow()
        items.append({'a': words[a], 'b': words[b], 'count': e['count'], 'lastAgo': (today - logical_date(last)).days})
    total = len(items)
    return {'total': total, 'items': items[page * PAGE:(page + 1) * PAGE], 'page': page,
            'more': (page + 1) * PAGE < total}


def build_stats(user_id):
    from app.services.study_day import logical_today
    today = logical_today(dt.datetime.utcnow())
    return {
        'week': _week(user_id, today),
        'sessions': sessions(user_id, limit=20)['items'],
        'weak': weak(user_id),
        'mastered': mastered(user_id),
        'studied': studied(user_id),
    }


def weak_count(user_id):
    return weak(user_id)['total']
