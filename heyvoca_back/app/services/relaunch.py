"""기존 사용자 '새 단장 선물' + 남은 삽·영양 회복제 → 보석 환산 (1.2.0 출시).

흐름
  1) 출시일, 지급 없이 계산만:   python3 -m jobs.relaunch_reward plan --cutoff 2026-12-31T15:00:00 [--write]
       --write 없으면 요약만 출력. --write 면 대상자마다 relaunch_reward 행(status=pending)을 만든다.
       한 사람 1행(PK user_id) — 다시 돌려도 이미 있는 사람은 건너뛴다(중간에 끊겨도 이어짐).
  2) 새 앱 홈: 안내 → claim_convert(): 그 순간의 삽·회복제를 0 으로(아이템 원장) + 환산 보석, status=converted
     → 홈 선물 상자 → claim(): 기념 보석, status=claimed. 각 지급은 change_gem 한 번, 행 잠금으로 두 번 지급 없음.
     (claim 을 pending 에서 바로 부르면 환산까지 한 번에 — 예전 빌드 호환)
  3) 되돌리기(문제 시):            python3 -m jobs.relaunch_reward revert --user <id> | --all-claimed
       지급 보석을 회수(잔액이 모자라면 0 까지)하고 아이템을 지급 전 값으로 되돌린 뒤 pending 으로.

숫자는 services/economy.py RELAUNCH_* (선물 350, 삽 1개=1, 회복제 1개=2, 상한 없음).
"""
import datetime as dt
import uuid

from app import db
from app.models.models import FarmItem, GemReason, RelaunchReward, User, UserFarmItem
from app.services import economy


def _qty(user_id, item):
    row = db.session.query(UserFarmItem.qty).filter(
        UserFarmItem.user_id == user_id, UserFarmItem.item_type == item).first()
    return int(row[0] or 0) if row else 0


def convert_gem(shovel, nutrient):
    return shovel * economy.RELAUNCH_SHOVEL_GEM + nutrient * economy.RELAUNCH_NUTRIENT_GEM


# ── 1) 계산 ──

def plan(cutoff, write=False, batch=200):
    """출시 시각(cutoff, UTC naive) 전 가입자 대상 요약. write=True 면 pending 행 생성."""
    from sqlalchemy import func
    users = db.session.query(User.id, User.gem_cnt).filter(User.created_at < cutoff).all()
    have = {r[0] for r in db.session.query(RelaunchReward.user_id).all()}
    items = {}
    for uid, it, q in db.session.query(UserFarmItem.user_id, UserFarmItem.item_type, UserFarmItem.qty).filter(
            UserFarmItem.item_type.in_([FarmItem.SHOVEL, FarmItem.NUTRIENT])).all():
        items[(uid, it)] = int(q or 0)
    rows, made = [], 0
    for uid, gem in users:
        s, n = items.get((uid, FarmItem.SHOVEL), 0), items.get((uid, FarmItem.NUTRIENT), 0)
        conv = convert_gem(s, n)
        rows.append({'user_id': uid, 'gem_before': int(gem or 0), 'shovel': s, 'nutrient': n,
                     'gift': economy.RELAUNCH_GIFT_GEM, 'convert': conv,
                     'total': economy.RELAUNCH_GIFT_GEM + conv, 'exists': uid in have})
        if write and uid not in have:
            db.session.add(RelaunchReward(user_id=uid, gem_before=int(gem or 0), shovel_before=s,
                                          nutrient_before=n, gift_gem=economy.RELAUNCH_GIFT_GEM,
                                          convert_gem=conv, status='pending'))
            made += 1
            if made % batch == 0:
                db.session.commit()
    if write:
        db.session.commit()
    rows.sort(key=lambda r: -r['total'])
    return {
        'users': len(rows), 'new_rows': made, 'already': sum(1 for r in rows if r['exists']),
        'total_gem': sum(r['total'] for r in rows), 'gift_total': sum(r['gift'] for r in rows),
        'convert_total': sum(r['convert'] for r in rows),
        'with_items': sum(1 for r in rows if r['shovel'] or r['nutrient']),
        'max': rows[0]['total'] if rows else 0,
        'top': [{k: r[k] for k in ('gem_before', 'shovel', 'nutrient', 'convert', 'total')} for r in rows[:10]],
        '_db_now': str(db.session.query(func.now()).scalar()),
    }


# ── 2) 화면 ──

def state(user_id):
    """화면용. step: convert(아이템 바꾸기 먼저) → gift(홈 선물 상자) → 없음.
    pending 인데 바꿀 아이템이 없으면 바로 gift."""
    row = RelaunchReward.query.get(user_id)
    gems = int(db.session.query(User.gem_cnt).filter(User.id == user_id).scalar() or 0)
    if row is None or row.status not in ('pending', 'converted'):
        return {'show': False, 'step': None, 'gift_gem': 0, 'convert_gem': 0, 'shovel': 0, 'nutrient': 0,
                'total': 0, 'gems': gems}
    if row.status == 'converted':
        return {'show': True, 'step': 'gift', 'gift_gem': row.gift_gem, 'convert_gem': 0, 'shovel': 0,
                'nutrient': 0, 'total': row.gift_gem, 'gems': gems}
    s, n = _qty(user_id, FarmItem.SHOVEL), _qty(user_id, FarmItem.NUTRIENT)   # 받는 순간 값으로 보여 준다
    conv = convert_gem(s, n)
    return {'show': True, 'step': 'convert' if conv > 0 else 'gift', 'gift_gem': row.gift_gem,
            'convert_gem': conv, 'shovel': s, 'nutrient': n, 'total': row.gift_gem + conv, 'gems': gems}


def _lock(user_id):
    from app.utils.db_lock import begin_user_tx
    begin_user_tx(user_id)
    row = RelaunchReward.query.filter_by(user_id=user_id).with_for_update().first()
    return row, User.query.get(user_id)


def _convert_locked(row, user, user_id):
    """pending → converted: 그 순간의 삽·회복제를 0 으로(아이템 원장) + 환산 보석 지급. 호출 쪽이 commit."""
    from app.services.game.farm_v2 import inventory
    from app.utils.gem import change_gem
    s, n = _qty(user_id, FarmItem.SHOVEL), _qty(user_id, FarmItem.NUTRIENT)
    # 되돌리기용: 바꾸는 순간의 값을 적는다(plan 때 값과 다를 수 있다)
    row.gem_before, row.shovel_before, row.nutrient_before = int(user.gem_cnt or 0), s, n
    row.convert_gem = convert_gem(s, n)
    if s:
        inventory.spend(user_id, FarmItem.SHOVEL, s, description='새 단장: 보석으로 바꿈')
    if n:
        inventory.spend(user_id, FarmItem.NUTRIENT, n, description='새 단장: 보석으로 바꿈')
    bal = int(user.gem_cnt or 0)
    if row.convert_gem:
        _, bal = change_gem(user_id, row.convert_gem, GemReason.ADMIN_ADJUST,
                            '새 단장 아이템 환산 %d (삽 %d, 회복제 %d)' % (row.convert_gem, s, n),
                            source_type='relaunch_convert',
                            source_id=uuid.uuid5(uuid.NAMESPACE_URL, 'relaunch-convert:%s' % user_id), user=user)
    row.status, row.granted_at = 'converted', dt.datetime.utcnow()
    return int(bal)


def claim_convert(user_id):
    """1단계: 아이템 → 보석. 이미 바꿨거나 대상이 아니면 지급 없이 현재 보석만."""
    try:
        row, user = _lock(user_id)
        if row is None or row.status != 'pending':
            db.session.rollback()
            return {'gems': int(user.gem_cnt or 0) if user else 0, 'converted': row is not None, 'convert_gem': 0}
        bal = _convert_locked(row, user, user_id)
        conv = row.convert_gem
        db.session.commit()
        return {'gems': bal, 'converted': True, 'convert_gem': conv}
    except Exception:
        db.session.rollback()
        raise


def claim(user_id):
    """2단계: 새단장 기념 보석. 아직 안 바꾼 아이템이 있으면 함께 바꾼다(예전 빌드 38 은 이것만 부른다).
    이미 받았거나 대상이 아니면 지급 없이 현재 보석만 돌려준다."""
    from app.utils.gem import change_gem
    try:
        row, user = _lock(user_id)
        if row is None or row.status not in ('pending', 'converted'):
            db.session.rollback()
            return {'gems': int(user.gem_cnt or 0) if user else 0, 'claimed': row is not None}
        conv = 0
        if row.status == 'pending':
            _convert_locked(row, user, user_id)
            conv = row.convert_gem
        _, bal = change_gem(user_id, row.gift_gem, GemReason.ADMIN_ADJUST, '새 단장 기념 선물 %d' % row.gift_gem,
                            source_type='relaunch', source_id=uuid.uuid5(uuid.NAMESPACE_URL, 'relaunch:%s' % user_id),
                            user=user)
        row.status, row.claimed_at = 'claimed', dt.datetime.utcnow()
        db.session.commit()
        return {'gems': int(bal), 'claimed': True, 'total': row.gift_gem + conv, 'gift_gem': row.gift_gem,
                'convert_gem': conv}
    except Exception:
        db.session.rollback()
        raise


# ── 3) 되돌리기 ──

def revert(user_id):
    from app.services.game.farm_v2 import inventory
    from app.models.models import FarmItemReason
    from app.utils.db_lock import begin_user_tx
    from app.utils.gem import change_gem
    try:
        begin_user_tx(user_id)
        row = RelaunchReward.query.filter_by(user_id=user_id).with_for_update().first()
        if row is None or row.status not in ('converted', 'claimed'):
            db.session.rollback()
            return {'reverted': False}
        user = User.query.get(user_id)
        paid = row.convert_gem + (row.gift_gem if row.status == 'claimed' else 0)
        take = min(paid, int(user.gem_cnt or 0))
        if take:
            change_gem(user_id, -take, GemReason.ADMIN_ADJUST, '새 단장 선물 되돌리기', source_type='relaunch_revert',
                       user=user)
        for item, q in ((FarmItem.SHOVEL, row.shovel_before), (FarmItem.NUTRIENT, row.nutrient_before)):
            if q:
                inventory.grant(user_id, item, q, FarmItemReason.EVENT, description='새 단장 되돌리기')
        row.status, row.claimed_at, row.granted_at = 'pending', None, None
        db.session.commit()
        return {'reverted': True, 'gem_taken': take}
    except Exception:
        db.session.rollback()
        raise


# ── 4) 썩은 단어 → 정상 복습 ──

def derot(write=False, backup_path=None):
    """health_state=ROTTEN 을 CRITICAL('많이 시들었어요')로 돌린다 — 복습 예정(FSRS)은 그대로라
    바로 복습 대상에 들어온다. FSRS 기억 기록(user_voca.data)은 건드리지 않는다.
    write=False 면 건수만. backup_path 에 (user_id, user_voca_id) 목록을 JSON 으로 남겨 되돌릴 수 있다."""
    import json
    from app.models.models import HealthState, UserVocaGame
    rows = db.session.query(UserVocaGame.user_id, UserVocaGame.user_voca_id).filter(
        UserVocaGame.health_state == HealthState.ROTTEN).all()
    out = {'rotten_rows': len(rows), 'rotten_users': len({r[0] for r in rows}), 'written': False}
    if not write or not rows:
        return out
    if backup_path:
        with open(backup_path, 'w') as f:
            json.dump([[str(u), v] for u, v in rows], f)
    now = dt.datetime.utcnow()
    ids = [r[1] for r in rows]
    for i in range(0, len(ids), 500):
        db.session.query(UserVocaGame).filter(
            UserVocaGame.user_voca_id.in_(ids[i:i + 500]), UserVocaGame.health_state == HealthState.ROTTEN
        ).update({UserVocaGame.health_state: HealthState.CRITICAL, UserVocaGame.health_changed_at: now},
                 synchronize_session=False)
    db.session.commit()
    out['written'] = True
    return out


def derot_undo(backup_path):
    """derot 되돌리기: 백업 목록의 단어를 다시 ROTTEN 으로(그 뒤 학습해 상태가 바뀐 단어는 CRITICAL 인 것만)."""
    import json
    from app.models.models import HealthState, UserVocaGame
    ids = [v for _, v in json.load(open(backup_path))]
    n = 0
    for i in range(0, len(ids), 500):
        n += db.session.query(UserVocaGame).filter(
            UserVocaGame.user_voca_id.in_(ids[i:i + 500]), UserVocaGame.health_state == HealthState.CRITICAL
        ).update({UserVocaGame.health_state: HealthState.ROTTEN}, synchronize_session=False)
    db.session.commit()
    return {'backup_rows': len(ids), 'restored': n}
