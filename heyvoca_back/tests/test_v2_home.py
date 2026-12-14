from app.services.v2.home import pick_cheer

GOOD = {'correct': 9, 'total': 10}
BAD = {'correct': 5, 'total': 10}


def test_priority_cleared_first():
    assert pick_cheer(True, GOOD, 10, 9) == 'cleared'


def test_great_over_streak():
    assert pick_cheer(False, GOOD, 10, 0) == 'great'


def test_great_needs_min_total():
    assert pick_cheer(False, {'correct': 2, 'total': 2}, 0, 0) == 'default'


def test_streak_over_welcome_back():
    assert pick_cheer(False, BAD, 3, 5) == 'streak'


def test_welcome_back():
    assert pick_cheer(False, BAD, 0, 3) == 'welcome_back'
    assert pick_cheer(False, None, 0, 2) == 'default'
    assert pick_cheer(False, None, 0, None) == 'default'
