import pytest

from app.services.v2.level import level_for_score, total_score


@pytest.mark.parametrize('score,lv', [
    (0, 1), (29, 1), (30, 2), (89, 2), (90, 3), (199, 3), (200, 4), (379, 4), (380, 5),
    (649, 5), (650, 6), (999, 6), (1000, 7), (1499, 7), (1500, 8), (2199, 8), (2200, 9),
    (2999, 9), (3000, 10), (99999, 10), (-5, 1),
])
def test_thresholds(score, lv):
    assert level_for_score(score)['lv'] == lv


def test_progress():
    r = level_for_score(60)
    assert r['next_threshold'] == 90 and r['progress'] == 0.5
    assert level_for_score(3000)['next_threshold'] is None
    assert level_for_score(3000)['progress'] == 1.0


def test_total():
    assert total_score(2, 3, 4, 1) == 10 + 6 + 4 + 20
