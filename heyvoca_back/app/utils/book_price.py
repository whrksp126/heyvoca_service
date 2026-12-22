"""서점 단어장 가격 — 단어 10개당 보석 10개(10 단위 내림, 최소 10).

2026-12-22 기획: 102개 → 100, 198개 → 190, 30개 → 30. 사전 DB 의 bookstore.gem 대신 이 값을 쓴다
(목록·상세 표시와 구매 차감이 같은 값을 쓰도록 한곳에서 계산).
"""


def book_gem_price(word_count):
    n = int(word_count or 0)
    return max(10, (n // 10) * 10)
