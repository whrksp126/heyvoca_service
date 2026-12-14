"""서점(영어) 단어장 난이도 — 서점 '추천' 탭이 쓴다.

english 사전(g.dict_lang='en') 아래에서만 부른다. 계산 결과는 Redis 에 캐시한다
(사전 교체 반영 지연 6시간 허용).
"""

import json
import logging
from statistics import median

from app import db, cache
from app.services import skill_level as SL

log = logging.getLogger(__name__)

_CACHE_KEY = 'bookstore:book_levels:v1'
_CACHE_TTL = 6 * 3600


def book_levels() -> list:
    """숨김을 뺀 서점 단어장별 난이도 — [{bookstore_id, score}]. 단어 CEFR 대표 점수(RANK_CENTER)의 중앙값."""
    try:
        raw = cache.get(_CACHE_KEY)
        if raw:
            return json.loads(raw)
    except Exception:
        pass

    from app.models.models import Bookstore, AdminVocaBookMap, Voca, VocaLabel

    books = (
        db.session.query(Bookstore)
        .filter(Bookstore.hide != 'Y', Bookstore.admin_voca_book_id.isnot(None))
        .all()
    )
    admin_ids = [b.admin_voca_book_id for b in books]
    if not admin_ids:
        return []
    rows = (
        db.session.query(AdminVocaBookMap.book_id, VocaLabel.cefr)
        .join(Voca, Voca.id == AdminVocaBookMap.voca_id)
        .outerjoin(VocaLabel, VocaLabel.voca_id == Voca.id)
        .filter(AdminVocaBookMap.book_id.in_(admin_ids))
        .all()
    )
    per_book = {}
    for book_id, cefr in rows:
        d = per_book.setdefault(book_id, {'scores': [], 'count': 0})
        d['count'] += 1
        if cefr in SL.CEFR_NAMES:
            d['scores'].append(SL.RANK_CENTER[SL.CEFR_NAMES.index(cefr) + 1])

    out = []
    for b in books:
        d = per_book.get(b.admin_voca_book_id)
        if not d or not d['scores'] or d['count'] < 10:
            continue
        out.append({'bookstore_id': b.id, 'score': round(float(median(d['scores'])), 1)})
    try:
        cache.set(_CACHE_KEY, json.dumps(out), timeout=_CACHE_TTL)
    except Exception:
        log.warning('단어장 난이도 캐시 저장 실패(무해)', exc_info=True)
    return out
