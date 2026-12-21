"""연속 학습 화면의 '이번 주 농작물' + 요일 선물 + 수확 상자.

- 주 = 월~일(학습일 기준 logical_today). 학습한 날(또는 보호권으로 지킨 날)마다 농작물이 한 단계 자란다(0~7).
  빠진 날은 자라지 않을 뿐 시들지 않는다 — 6일만 해도 큰 당근까지는 자란다.
- 주가 끝나면 그 주 농작물을 수확 상자에 넣는다: 7일 모두면 황금 당근, 1일 이상이면 당근.
- 선물: 수(2)·금(4)·일(6) 칸. 그날 학습했으면 열 수 있다(그 주 안이면 늦게 열어도 된다).
  수·금은 보석 1~3개, 일은 보석 5~10개 또는 연속 학습 보호권 1개 — 정해진 범위 안에서 무작위.

⚠ 연 선물 기록은 아직 DB 칸이 없어 Redis 에 둔다(prefs.py 와 같은 사정). 보석·보호권 지급 자체는 원장(gem_log·
  user_farm_item_log)에 남는다.
"""
import datetime as dt
import random
import uuid

from app import cache, db
from app.models.models import CheckIn, FarmItem, FarmItemReason, GemReason, User

GIFT_DAYS = (2, 4, 6)          # 월=0 기준 수·금·일
HARVEST_WEEKS = 26             # 수확 상자에 보여 줄 지난 주 수
SMALL = [(1, 50), (2, 35), (3, 15)]                       # 수·금 보석
BIG = [('gem', 5, 40), ('gem', 7, 20), ('gem', 10, 10), ('shield', 1, 30)]  # 일


class WeekGiftError(Exception):
    def __init__(self, code, message, status=400):
        super().__init__(message)
        self.code, self.message, self.status = code, message, status


def _today():
    from app.services.study_day import logical_today
    return logical_today(dt.datetime.utcnow())


def _monday(d):
    return d - dt.timedelta(days=d.weekday())


def _gift_key(user_id, monday):
    return 'v2:wkgift:%s:%s' % (user_id, monday.isoformat())


def _studied_days(user_id, start, end):
    """[start, end] 사이 학습(또는 보호)한 날짜 집합."""
    rows = db.session.query(CheckIn.attendence_date, CheckIn.streak_qualified, CheckIn.daily_mission_complete,
                            CheckIn.today_study_complete, CheckIn.streak_protected).filter(
        CheckIn.user_id == user_id, CheckIn.attendence_date >= start, CheckIn.attendence_date <= end).all()
    studied = {r[0] for r in rows if r[1] or r[2] or r[3]}
    protected = {r[0] for r in rows if r[4]} - studied
    return studied, protected


def build_week(user_id, studied_today=False):
    today = _today()
    mon = _monday(today)
    studied, protected = _studied_days(user_id, mon - dt.timedelta(weeks=HARVEST_WEEKS), today)
    if studied_today:
        studied.add(today)
    opened = cache.get(_gift_key(user_id, mon)) or {}

    days = []
    for i in range(7):
        d = mon + dt.timedelta(days=i)
        st = 'studied' if d in studied else 'protected' if d in protected else 'future' if d > today else 'missed'
        if d == today and st == 'missed':
            st = 'today'
        gift = None
        if i in GIFT_DAYS:
            got = opened.get(str(i))
            if got:
                gift = {'state': 'opened', 'reward': got}
            elif st == 'studied':
                gift = {'state': 'ready'}
            elif st in ('future', 'today'):
                gift = {'state': 'waiting'}
            else:
                gift = {'state': 'missed'}
            gift['big'] = i == 6
        days.append({'date': d.isoformat(), 'state': st, 'today': d == today, 'gift': gift})
    stage = sum(1 for x in days if x['state'] in ('studied', 'protected'))

    # 지난주들 수확 — 1일 이상 가꾼 주만, 최근 주부터
    harvest = []
    for k in range(1, HARVEST_WEEKS + 1):
        wk = mon - dt.timedelta(weeks=k)
        n = sum(1 for j in range(7) if (wk + dt.timedelta(days=j)) in studied
                or (wk + dt.timedelta(days=j)) in protected)
        if n:
            harvest.append({'week': wk.isoformat(), 'days': n, 'kind': 'gold' if n == 7 else 'carrot'})
    return {'week_start': mon.isoformat(), 'today_idx': today.weekday(), 'stage': stage, 'days': days,
            'harvest': harvest, 'gold': sum(1 for h in harvest if h['kind'] == 'gold')}


def _roll(idx):
    if idx == 6:
        kind, amount, _ = random.choices(BIG, weights=[w for *_, w in BIG])[0]
        return {'kind': kind, 'amount': amount}
    amount = random.choices([a for a, _ in SMALL], weights=[w for _, w in SMALL])[0]
    return {'kind': 'gem', 'amount': amount}


def open_gift(user_id, idx):
    """이번 주 idx 칸 선물을 연다. 같은 사용자 요청은 User 행 잠금으로 줄 세운다."""
    from app.services.game.farm_v2 import inventory
    from app.utils.gem import change_gem
    try:
        idx = int(idx)
    except (TypeError, ValueError):
        raise WeekGiftError('invalid_day', '선물 칸이 올바르지 않아요.')
    if idx not in GIFT_DAYS:
        raise WeekGiftError('invalid_day', '선물이 없는 날이에요.')

    today = _today()
    mon = _monday(today)
    day = mon + dt.timedelta(days=idx)
    try:
        user = User.query.filter_by(id=user_id).with_for_update().first()
        if user is None:
            raise WeekGiftError('user_not_found', '사용자를 찾을 수 없어요.', 404)
        key = _gift_key(user_id, mon)
        opened = cache.get(key) or {}
        if str(idx) in opened:
            db.session.rollback()
            return {'reward': opened[str(idx)], 'already': True}
        if day > today:
            raise WeekGiftError('not_yet', '그날 학습하면 열 수 있어요.')
        studied, _ = _studied_days(user_id, day, day)
        if day not in studied:
            raise WeekGiftError('not_studied', '그날 학습한 선물만 열 수 있어요.')

        reward = _roll(idx)
        label = '이번 주 %s요일 선물' % '월화수목금토일'[idx]
        if reward['kind'] == 'gem':
            change_gem(user_id, reward['amount'], GemReason.FARM_REWARD, label, source_type='week_gift',
                       source_id=uuid.uuid5(uuid.NAMESPACE_URL, 'week_gift:%s:%s' % (user_id, day.isoformat())),
                       user=user)
        else:
            inventory.grant(user_id, FarmItem.SHIELD, reward['amount'], FarmItemReason.EVENT, description=label)
        # 잠금을 쥔 채로 먼저 '열었음'을 적는다 — 다음 요청은 잠금이 풀린 뒤 이 기록을 본다
        opened[str(idx)] = reward
        cache.set(key, opened, timeout=60 * 60 * 24 * 21)
        try:
            db.session.commit()
        except Exception:
            opened.pop(str(idx), None)
            cache.set(key, opened, timeout=60 * 60 * 24 * 21)
            raise
    except Exception:
        db.session.rollback()
        raise
    from app.services.v2.account import shields
    return {'reward': reward, 'gems': int(User.query.filter_by(id=user_id).first().gem_cnt or 0),
            'shields': shields(user_id)}
