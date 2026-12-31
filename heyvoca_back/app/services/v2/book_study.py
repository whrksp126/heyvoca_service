"""단어장 골라 학습 — 내 단어장 하나(또는 'all' = 내 모든 단어)에서만 단어를 낸다.

- 고른 범위(전체·배운·새·취약) 안에서 무작위로 낸다. 추천 순서(복습 예정일)는 쓰지 않는다.
- 답은 단어 학습과 똑같이 FSRS 에 기록한다(방금 본 단어를 또 맞혀도 안정성은 거의 오르지 않는다).
- 전부 정답 보석과 전역 콤보는 없다(반복으로 모을 수 있어서). 연속 학습은 인정한다.
"""
import random

MAX_WORDS = 100
SCOPES = ('all', 'learned', 'new', 'weak')


def in_scope(items, scope, weak):
    if scope == 'learned':
        return [it for it in items if it.bucket != 'new']
    if scope == 'new':
        return [it for it in items if it.bucket == 'new']
    if scope == 'weak':
        return [it for it in items if it.user_voca_id in weak]
    return list(items)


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
    cands = in_scope(items, scope, weak)
    return book_id, random.sample(cands, min(count, len(cands)))
