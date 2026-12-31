"""단어장 골라 학습 — 내 단어장 하나(또는 'all' = 내 모든 단어)에서만 단어를 낸다.

- 같은 단어장을 하루에 여러 번 돌릴 수 있으므로, 복습할 때가 된 단어·새 단어만 FSRS 에 기록하고
  나머지는 연습으로만 푼다(practice — 기억 상태·복습 예정일을 바꾸지 않는다).
- 전부 정답 보석과 전역 콤보는 없다(반복으로 모을 수 있어서). 연속 학습은 인정한다.
- 큰 단어장도 차례로 다 돌게, 이 학습에서 덜 본 단어부터 낸다(본 횟수는 Redis 30일).
"""
import random

from app import cache

MAX_WORDS = 100
SCOPES = ('all', 'learned', 'new', 'weak')
DUE = ('overdue', 'today')
_SEEN_TTL = 30 * 24 * 3600


def _seen_key(user_id, book_id):
    return 'v2:book_seen:%s:%s' % (user_id, book_id)


def is_practice(bucket):
    return bucket != 'new' and bucket not in DUE


def in_scope(items, scope, weak):
    if scope == 'learned':
        return [it for it in items if it.bucket != 'new']
    if scope == 'new':
        return [it for it in items if it.bucket == 'new']
    if scope == 'weak':
        return [it for it in items if it.user_voca_id in weak]
    return list(items)


def choose(items, count, seen, rng=random):
    """덜 본 단어 → 복습할 때가 된 단어 → 나머지(무작위) 순으로 count 개."""
    items = list(items)
    rng.shuffle(items)
    items.sort(key=lambda it: (seen.get(it.user_voca_id, 0), 0 if it.bucket in DUE else 1))
    return items[:count]


def pool_of(user_id, book_id):
    """이 단어장의 학습할 수 있는 단어(뜻이 있는 것, 단어당 한 번). 남의 단어장이면 CatalogError."""
    from app.services.recommend.pool import build_candidate_pool
    from app.services.v2.catalog import _my_book
    if book_id != 'all':
        book_id = str(_my_book(user_id, book_id).id)
    uniq = {}
    for it in build_candidate_pool(user_id, None if book_id == 'all' else [book_id]):
        if it.word and it.meanings:
            uniq.setdefault(it.user_voca_id, it)
    return book_id, list(uniq.values())


def options(user_id, book_id):
    """설정 시트용 — 범위별 단어 수."""
    from app.services.v2.stats import weak_ids
    _, items = pool_of(user_id, book_id)
    weak = set(weak_ids(user_id))
    return {'max': MAX_WORDS, 'counts': {s: len(in_scope(items, s, weak)) for s in SCOPES}}


def pick(user_id, book_id, scope, count, ids=None):
    """(정리된 book_id, 고른 후보들). ids 를 주면 그 단어 그대로('한 번 더')."""
    from app.services.v2.stats import weak_ids
    book_id, items = pool_of(user_id, book_id)
    if ids:
        by_id = {it.user_voca_id: it for it in items}
        chosen = [by_id[i] for i in dict.fromkeys(ids) if i in by_id][:MAX_WORDS]
        random.shuffle(chosen)
        return book_id, chosen
    weak = set(weak_ids(user_id)) if scope == 'weak' else set()
    return book_id, choose(in_scope(items, scope, weak), count, cache.get(_seen_key(user_id, book_id)) or {})


def mark_seen(user_id, book_id, ids):
    key = _seen_key(user_id, book_id)
    seen = cache.get(key) or {}
    for i in ids:
        seen[int(i)] = seen.get(int(i), 0) + 1
    cache.set(key, seen, timeout=_SEEN_TTL)
