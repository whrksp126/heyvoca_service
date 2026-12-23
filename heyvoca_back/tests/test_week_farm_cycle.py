"""연속 학습 7일 주기 — 시작일·수확 계산(순수 함수)."""
import datetime as dt

from app.services.v2.weekfarm import cycle_start, harvests, previous_cycle

T = dt.date(2026, 12, 23)


def ago(*ns):
    return {T - dt.timedelta(days=n) for n in ns}


def start_ago(kept):
    return (T - cycle_start(kept, T)[0]).days


def test_no_record_starts_today():
    assert start_ago(set()) == 0


def test_first_day_studied_is_day_one():
    assert start_ago(ago(0)) == 0


def test_waiting_today_keeps_cycle():
    assert start_ago(ago(1, 2, 3)) == 3


def test_missed_day_restarts_from_today():
    assert start_ago(ago(2, 3, 4)) == 0
    assert start_ago(ago(0, 2, 3)) == 0


def test_seventh_day_stays_then_rolls_over():
    assert start_ago(ago(*range(0, 7))) == 6
    assert start_ago(ago(*range(1, 8))) == 0
    assert start_ago(ago(*range(0, 8))) == 0


def test_long_streak():
    assert start_ago(ago(*range(0, 200))) == 199 % 7


def test_revived_gap_joins_again():
    assert start_ago(ago(0, 1, 3, 4)) == 1
    assert start_ago(ago(0, 1, 2, 3, 4)) == 4


def test_harvest_only_full_cycles():
    assert harvests(ago(*range(0, 6))) == []
    assert harvests(ago(*range(0, 7))) == [T - dt.timedelta(days=6)]
    assert len(harvests(ago(*range(0, 15)) | ago(*range(20, 26)))) == 2


def test_previous_cycle_for_late_gift():
    kept = ago(*range(1, 8))
    assert previous_cycle(kept, T, T) == T - dt.timedelta(days=7)
    assert previous_cycle(ago(2, 3, 4), T, T) == T - dt.timedelta(days=4)
    assert previous_cycle(ago(9, 10), T, T) is None
    assert previous_cycle(ago(0, 1), T - dt.timedelta(days=1), T) is None
