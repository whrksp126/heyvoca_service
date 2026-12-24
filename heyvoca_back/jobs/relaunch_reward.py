"""기존 사용자 '새 단장 선물' 도구 (services/relaunch.py).

  python3 -m jobs.relaunch_reward plan --cutoff 2026-12-31T15:00:00          # 요약만(지급·쓰기 없음)
  python3 -m jobs.relaunch_reward plan --cutoff 2026-12-31T15:00:00 --write  # pending 행 생성(승인 후)
  python3 -m jobs.relaunch_reward status                                     # pending/converted/claimed 집계
  python3 -m jobs.relaunch_reward revert --user <uuid> | --all-claimed       # 되돌리기
  python3 -m jobs.relaunch_reward switch on|off|status                       # 출시 스위치(app_flag launch_120)
  python3 -m jobs.relaunch_reward derot [--write --backup /app/db/derot.json] # 썩은 단어 → 정상 복습
  python3 -m jobs.relaunch_reward derot --undo /app/db/derot.json             # derot 되돌리기

cutoff 는 UTC(서버 DB created_at 기준). 출력에 이메일·이름은 없다.
"""
import argparse
import datetime as dt
import json
from uuid import UUID


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest='cmd', required=True)
    p = sub.add_parser('plan')
    p.add_argument('--cutoff', required=True)
    p.add_argument('--write', action='store_true')
    sub.add_parser('status')
    r = sub.add_parser('revert')
    r.add_argument('--user')
    r.add_argument('--all-claimed', action='store_true')
    sw = sub.add_parser('switch')
    sw.add_argument('value', choices=['on', 'off', 'status'])
    d = sub.add_parser('derot')
    d.add_argument('--write', action='store_true')
    d.add_argument('--backup')
    d.add_argument('--undo')
    a = ap.parse_args()

    from app import create_app, db
    from app.models.models import RelaunchReward
    from app.services import relaunch
    app = create_app()
    with app.app_context():
        if a.cmd == 'plan':
            out = relaunch.plan(dt.datetime.fromisoformat(a.cutoff), write=a.write)
        elif a.cmd == 'status':
            from sqlalchemy import func
            out = {s: c for s, c in db.session.query(RelaunchReward.status, func.count()).group_by(
                RelaunchReward.status).all()}
        elif a.cmd == 'switch':
            from app.models.models import AppFlag
            from app.services import economy
            row = AppFlag.query.get(economy.LAUNCH_FLAG)
            if a.value != 'status':
                if row is None:
                    db.session.add(AppFlag(key=economy.LAUNCH_FLAG, value=a.value))
                else:
                    row.value = a.value
                db.session.commit()
            out = {'launch_120': economy.launch_live(fresh=True), 'note': '워커마다 최대 15초 뒤 반영'}
        elif a.cmd == 'derot':
            out = relaunch.derot_undo(a.undo) if a.undo else relaunch.derot(write=a.write, backup_path=a.backup)
        else:
            ids = [UUID(a.user)] if a.user else [x[0] for x in db.session.query(RelaunchReward.user_id).filter(
                RelaunchReward.status.in_(('converted', 'claimed'))).all()] if a.all_claimed else []
            out = {'targets': len(ids), 'results': [relaunch.revert(i) for i in ids]}
        print(json.dumps(out, ensure_ascii=False, indent=1, default=str))


if __name__ == '__main__':
    main()
