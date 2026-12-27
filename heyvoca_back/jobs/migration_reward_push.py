"""2026-12-27~29 홈서버 이전 사과 보상 푸시 — 학습 알림 허용 토큰 전원에게 1회 발송.

컨테이너 안에서:
  python3 -m jobs.migration_reward_push --dry-run   # 대상 수만 출력(기본)
  python3 -m jobs.migration_reward_push --send      # 실제 발송

발송 대상은 is_message_allowed 토큰(마케팅 허용이 아니다 — 기본값이 꺼져 있어 0명이 된다).
무효 토큰은 _send_with_token_cleanup 이 UserHasToken 에서 정리한다.
"""
import argparse
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

TITLE = '서버 이전으로 불편을 드려 죄송합니다'
BODY = '앱에 접속하시면 보호권 1개를 드려요. 29일까지 받아주세요!'


def main():
    p = argparse.ArgumentParser(description='홈서버 이전 사과 보상 푸시')
    g = p.add_mutually_exclusive_group()
    g.add_argument('--dry-run', action='store_true', help='발송하지 않고 대상 수만 출력(기본)')
    g.add_argument('--send', action='store_true', help='실제 발송')
    args = p.parse_args()

    from app import create_app
    from app.services.fcm_context import query_message_allowed_users
    from app.routes.fcm import _send_with_token_cleanup

    app = create_app()
    with app.app_context():
        user_data = query_message_allowed_users()
        total_tokens = sum(len(ctx.get('tokens') or []) for ctx in user_data.values())
        print(f'대상 사용자 {len(user_data)}명 · 토큰 {total_tokens}개')
        if not args.send:
            print('dry-run — 발송하지 않았습니다.')
            return
        sent = 0
        for user_id, ctx in user_data.items():
            for token in ctx.get('tokens') or []:
                _send_with_token_cleanup(TITLE, BODY, token)
                sent += 1
        print(f'발송 시도 {sent}개')


if __name__ == '__main__':
    main()
