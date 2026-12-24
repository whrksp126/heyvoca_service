"""연속 학습 화면의 '7일 농작물' + 3·5·7일째 선물 + 수확 상자.

- 주기 = 사용자마다 다르다. 연속 학습이 시작된 날(단, 새 앱에 처음 들어온 날 week_anchor 이후)이 1일째이고 거기서부터 7일씩 끊는다(월~일 고정이 아님).
  연속으로 인정된 날(하루 정답 5단어 = streak_qualified)과 보호권으로 지킨 날이 이어지면 농작물이 하루에 한 단계 자란다(0~7).
- 하루라도 비면 그 주기는 끝난다. 다음에 학습하는 날이 새 1일째가 된다(화면에는 오늘부터 7칸).
  나중에 보호권으로 빈 날을 되살리면 다시 이어 센다 — 늘 출석 기록에서 새로 계산하기 때문이다.
- 7일을 다 채우면 당근 하나를 수확해 상자에 넣는다.
- 선물: 3·5·7일째 칸. 그날을 지켰으면 열 수 있고, 바로 앞 주기의 못 연 선물도 late 로 열 수 있다.
  3·5일째는 보석 1~3개, 7일째는 보석 5~10개 또는 연속 학습 보호권 1개 — 정해진 범위 안에서 무작위.

⚠ 연 선물 기록은 아직 DB 칸이 없어 Redis 에 둔다(prefs.py 와 같은 사정). 날짜별로 적어 두어 주기가 다시 계산돼도
  같은 날 선물을 두 번 주지 않는다. 보석·보호권 지급 자체는 원장(gem_log·user_farm_item_log)에 남는다.
"""
import datetime as dt
import random
import uuid

from app import cache, db
from app.models.models import CheckIn, FarmItem, FarmItemReason, GemReason, User

GIFT_DAYS = (2, 4, 6)          # 0=1일째 기준 3·5·7일째
CYCLE = 7
HARVEST_MAX = 60               # 수확 상자 목록에 담아 보낼 최대 개수(전체 개수는 harvest_total)
SMALL = [(1, 50), (2, 35), (3, 15)]                       # 3·5일째 보석
BIG = [('gem', 5, 40), ('gem', 7, 20), ('gem', 10, 10), ('shield', 1, 30)]  # 7일째


class WeekGiftError(Exception):
    def __init__(self, code, message, status=400):
        super().__init__(message)
        self.code, self.message, self.status = code, message, status


def _today():
    from app.services.study_day import logical_today
    return logical_today(dt.datetime.utcnow())


def _gift_key(user_id):
    return 'v2:gifts:%s' % user_id


def _opened(user_id, dates):
    """연 선물 {날짜: 보상}. DB(user_week_gift)가 정본이고, 옮기기 전 Redis 기록(v2:gifts, 예전 월~일 주 단위)도 같이 본다."""
    from app.models.models import UserWeekGift
    out = {}
    if dates:
        lo = min(dates) - dt.timedelta(days=CYCLE * 2)
        for r in UserWeekGift.query.filter(UserWeekGift.user_id == user_id, UserWeekGift.gift_date >= lo).all():
            out[r.gift_date.isoformat()] = {'kind': r.kind, 'amount': r.amount}
    for k, v in (cache.get(_gift_key(user_id)) or {}).items():
        out.setdefault(k, v)
    for mon in {d - dt.timedelta(days=d.weekday()) for d in dates}:
        old = cache.get('v2:wkgift:%s:%s' % (user_id, mon.isoformat())) or {}
        for k, v in old.items():
            out.setdefault((mon + dt.timedelta(days=int(k))).isoformat(), v)
    return out


def _marked_days(user_id):
    """연속으로 인정된 날·보호한 날 전체 — 화면의 'N일 연속' 숫자와 같은 기준이다.
    (한 단어만 풀어도 켜지는 today_study_complete 를 섞으면 작물이 연속 숫자보다 먼저 자란다.)
    주기는 연속이 시작된 날에서 세므로 기간을 자르지 않는다."""
    rows = db.session.query(CheckIn.attendence_date, CheckIn.streak_qualified, CheckIn.streak_protected).filter(
        CheckIn.user_id == user_id).all()
    studied = {r[0] for r in rows if r[1]}
    protected = {r[0] for r in rows if r[2]} - studied
    return studied, protected


def _anchor(user_id, today, write=True):
    """선물 주기를 세기 시작한 날. 처음 계산할 때(= 새 앱에 처음 들어온 날) 오늘로 정해 둔다.
    예전 앱에서 이어 온 긴 연속 기록 때문에 새 앱 첫날 3·5일째 선물이 한꺼번에 열리지 않게 한다.
    연속 일수 숫자(N일 연속)는 그대로 전체 기록으로 센다."""
    from app.services.v2 import prefs
    raw = prefs.get(user_id).get('week_anchor')
    try:
        return dt.date.fromisoformat(raw) if raw else _set_anchor(user_id, today, write)
    except (TypeError, ValueError):
        return _set_anchor(user_id, today, write)


def _set_anchor(user_id, today, write):
    if write:
        from app.services.v2 import prefs
        prefs.update(user_id, week_anchor=today.isoformat())
    return today


def _cycle_kept(user_id, studied, protected, today, write=True):
    """주기·선물 계산에 쓰는 날 = 기준일 이후에 지킨 날."""
    anchor = _anchor(user_id, today, write)
    return {d for d in studied | protected if anchor <= d <= today}


def cycle_start(kept, today):
    """이번 7일 주기의 1일째 → (주기 시작일, 연속 시작일). 이어지는 연속이 없으면 둘 다 오늘."""
    one = dt.timedelta(days=1)
    last = today if today in kept else today - one
    if last not in kept:
        return today, today
    run = last
    while run - one in kept:
        run -= one
    n = (last - run).days + 1                       # 지금까지 이어 온 날 수
    full = (n - 1) // CYCLE if today in kept else n // CYCLE   # 7일을 채운 다음 날부터 새 주기
    return run + dt.timedelta(days=full * CYCLE), run


def previous_cycle(kept, start, today):
    """바로 앞 주기의 시작일(끝난 지 7일 안). 못 연 선물을 늦게라도 열 수 있게 한다. 없으면 None."""
    past = [d for d in kept if d < start]
    if not past or (today - max(past)).days > CYCLE:
        return None
    last = max(past)
    return cycle_start(set(past), last)[0]


def harvests(kept):
    """7일을 다 채운 주기들의 시작일 — 최근 것부터."""
    out, one = [], dt.timedelta(days=1)
    n, prev = 0, None
    for d in sorted(kept):
        n = n + 1 if prev is not None and d - prev == one else 1
        prev = d
        if n % CYCLE == 0:
            out.append(d - dt.timedelta(days=CYCLE - 1))
    return out[::-1]


def build_week(user_id):
    today = _today()
    studied, protected = _marked_days(user_id)
    kept = _cycle_kept(user_id, studied, protected, today)
    start, _ = cycle_start(kept, today)
    prev = previous_cycle(kept, start, today)
    dates = [start + dt.timedelta(days=i) for i in range(CYCLE)]
    before = [prev + dt.timedelta(days=i) for i in range(CYCLE)] if prev else []
    opened = _opened(user_id, dates + before)

    days = []
    for i, d in enumerate(dates):
        st = 'studied' if d in studied else 'protected' if d in protected else 'today' if d == today else 'future'
        gift = None
        if i in GIFT_DAYS:
            got = opened.get(d.isoformat())
            if got:
                gift = {'state': 'opened', 'reward': got}
            else:
                gift = {'state': 'ready' if d in kept else 'waiting'}
            gift['big'] = i == CYCLE - 1
        days.append({'date': d.isoformat(), 'state': st, 'today': d == today, 'gift': gift})

    late = next(({'idx': i, 'date': before[i].isoformat()} for i in GIFT_DAYS
                 if before and before[i] in kept and before[i] < start and before[i].isoformat() not in opened), None)
    done = harvests({d for d in studied | protected if d <= today})   # 수확 상자는 예전 기록까지
    return {'week_start': start.isoformat(), 'today_idx': (today - start).days,
            'stage': sum(1 for d in dates if d in kept), 'days': days, 'late_gift': late,
            'harvest': [{'week': d.isoformat(), 'days': CYCLE, 'kind': 'carrot'} for d in done[:HARVEST_MAX]],
            'harvest_total': len(done), 'gold': 0}


def _roll(idx):
    from app.services import economy
    if economy.v2_economy():
        table = economy.GIFT_BIG if idx == 6 else economy.GIFT_SMALL
        kind, amount, _ = random.choices(table, weights=[w for *_, w in table])[0]
        return {'kind': kind, 'amount': amount}
    if idx == 6:
        kind, amount, _ = random.choices(BIG, weights=[w for *_, w in BIG])[0]
        return {'kind': kind, 'amount': amount}
    amount = random.choices([a for a, _ in SMALL], weights=[w for _, w in SMALL])[0]
    return {'kind': 'gem', 'amount': amount}


_GIFT_ITEM = {'shield': FarmItem.SHIELD, 'combo': FarmItem.COMBO, 'hint': FarmItem.HINT}


def open_gift(user_id, day):
    """선물을 연다. day = 이번 주기 칸 번호(0~6) 또는 날짜(YYYY-MM-DD, 앞 주기의 못 연 선물 포함).
    같은 사용자 요청은 User 행 잠금으로 줄 세운다."""
    from app.services.game.farm_v2 import inventory
    from app.utils.gem import change_gem
    bad = WeekGiftError('invalid_day', '선물 칸이 올바르지 않아요.')
    today = _today()
    try:
        user = User.query.filter_by(id=user_id).with_for_update().first()
        if user is None:
            raise WeekGiftError('user_not_found', '사용자를 찾을 수 없어요.', 404)
        studied, protected = _marked_days(user_id)
        kept = _cycle_kept(user_id, studied, protected, today, write=False)   # 잠금 중 — 기준일은 화면 계산 때 정해진다
        start, _ = cycle_start(kept, today)
        try:
            day = dt.date.fromisoformat(day) if isinstance(day, str) and '-' in day else start + dt.timedelta(days=int(day))
        except (TypeError, ValueError, OverflowError):
            raise bad
        idx = (day - start).days
        if idx < 0:
            prev = previous_cycle(kept, start, today)
            idx = (day - prev).days if prev else -1
        if idx not in GIFT_DAYS:
            raise bad
        opened = _opened(user_id, [day])
        if day.isoformat() in opened:
            db.session.rollback()
            return {'reward': opened[day.isoformat()], 'already': True}
        if day > today:
            raise WeekGiftError('not_yet', '그날 학습하면 열 수 있어요.')
        if day not in kept:
            raise WeekGiftError('not_studied', '그날 학습한 선물만 열 수 있어요.')

        reward = _roll(idx)
        label = '연속 학습 %d일째 선물' % (idx + 1)
        if reward['kind'] == 'gem':
            change_gem(user_id, reward['amount'], GemReason.FARM_REWARD, label, source_type='week_gift',
                       source_id=uuid.uuid5(uuid.NAMESPACE_URL, 'week_gift:%s:%s' % (user_id, day.isoformat())),
                       user=user)
        else:
            inventory.grant(user_id, _GIFT_ITEM[reward['kind']], reward['amount'], FarmItemReason.EVENT,
                            description=label)
        # 같은 트랜잭션에 '열었음'을 적는다 — (user_id, gift_date) 유니크가 두 번 받기를 막는 마지막 벽이다
        from app.models.models import UserWeekGift
        from sqlalchemy.exc import IntegrityError
        db.session.add(UserWeekGift(user_id=user_id, gift_date=day, kind=reward['kind'], amount=reward['amount']))
        try:
            db.session.commit()
        except IntegrityError:
            db.session.rollback()
            again = _opened(user_id, [day]).get(day.isoformat())
            return {'reward': again or reward, 'already': True}
    except Exception:
        db.session.rollback()
        raise
    from app.services.v2.account import shields
    return {'reward': reward, 'gems': int(User.query.filter_by(id=user_id).first().gem_cnt or 0),
            'shields': shields(user_id)}
