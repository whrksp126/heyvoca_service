"""
tests/test_recommend_ranking.py — ranking 함수 유닛 테스트.

DB 의존성 없음.
"""

import datetime as dt

from app.services.recommend.pool import CandidateItem
from app.services.recommend.ranking import rank_new


def _make_item(
    uid: int,
    bucket: str,
    stability: float = 5.0,
    retrievability: float = 0.8,
    next_review: str = None,
) -> CandidateItem:
    fsrs = {
        "state": "review" if bucket != "new" else "new",
        "stability": stability,
        "retrievability": retrievability,
        "next_review": next_review,
    }
    return CandidateItem(
        user_voca_id=uid,
        user_voca_book_id=None,
        word=f"word{uid}",
        meanings=[],
        examples=[],
        fsrs_state=fsrs,
        bucket=bucket,
        word_length=5,
    )


NOW = dt.datetime(2026, 5, 8, 12, 0, 0)


class TestRankNew:
    def test_returns_all_items(self):
        """new: 셔플 후 모든 아이템 포함."""
        items = [_make_item(i, "new", stability=0.0, retrievability=0.0) for i in range(15)]
        result = rank_new(items)
        assert len(result) == 15
        assert set(it.user_voca_id for it in result) == set(range(15))

    def test_callable_no_exception(self):
        items = [_make_item(1, "new")]
        assert isinstance(rank_new(items), list)


