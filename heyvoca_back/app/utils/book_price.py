"""서점 단어장 가격 — 단어 10개당 보석 10개(10 단위 내림, 최소 10).

2026-12-22 기획: 102개 → 100, 198개 → 190, 30개 → 30. 사전 DB 의 bookstore.gem 대신 이 값을 쓴다
(목록·상세 표시와 구매 차감이 같은 값을 쓰도록 한곳에서 계산).
"""


def bookstore_price(word_count, legacy_gem):
    """화면 표시·구매 차감 공통. 새 경제(새 앱·출시 스위치 후)는 단어 수 공식, 예전 앱은 사전의 bookstore.gem 그대로."""
    from app.services.economy import v2_economy
    if v2_economy():
        return book_gem_price(word_count)
    return int(legacy_gem if legacy_gem is not None else 10)


def book_gem_price(word_count):
    n = int(word_count or 0)
    return max(10, (n // 10) * 10)
