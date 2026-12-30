
from flask import request, g
from app import db
from app.routes import mainpage_bp
from app.utils.jwt_utils import jwt_required
from uuid import UUID
from app.models.models import User, UserGoals, CheckIn, Goals, GoalType, GemReason
from app.utils.db_lock import require_user_tx, retry_on_deadlock
from app.utils.gem import change_gem, start_user_tx
from app.services.study_day import logical_today
from app.services.daily_progress import get_today_new_done, get_review_due, get_card_review_remaining
from datetime import datetime, timedelta
from sqlalchemy import func


@mainpage_bp.route('/achievement_criteria', methods=['GET'])
def api_achievement_criteria():
    """업적 달성 기준 조회 API"""
    results = (
        db.session.query(
            GoalType.type.label('type_name'),
            Goals.level,
            Goals.goal,
            Goals.reward_count,
            Goals.goal_text,
            Goals.description
        )
        .join(Goals, GoalType.id == Goals.type_id)
        .order_by(GoalType.id, Goals.level)
        .all()
    )

    achievement_criteria = {}
    for r in results:
        if r.type_name not in achievement_criteria:
            achievement_criteria[r.type_name] = []

        achievement_criteria[r.type_name].append({
            'level': r.level,
            'goal': r.goal_text or f"{r.type_name} {r.level}단계 달성",
            'target_value': r.goal,
            'reward': r.reward_count
        })

    return {'code': 200, 'data': achievement_criteria}


def update_user_goal(goal_type_name: str, user_id: UUID = None):
    if user_id is None:
        user_id = UUID(g.user_id)  # 문자열을 UUID로 변환
    else:   # 초대왕용. 초대한 사람의 ID를 넘겨줄 경우
        user_id = UUID(user_id) if isinstance(user_id, str) else user_id

    # 호출부가 `begin_user_tx(user_id)` 로 연 트랜잭션 안에서만 부른다(아니면 RuntimeError).
    # 아래 목표 조회는 일반 SELECT 라, 잠금이 트랜잭션의 첫 문장이 아니면 앞선 잠금 보유자가 커밋한
    # 진행값을 못 보고 같은 목표를 두 번 +1 하거나 다음 레벨 행을 두 번 INSERT(1062)한다.
    # **커밋하지 않는다** — 호출부가 커밋한다.
    require_user_tx(user_id)

    # 현재 유저가 달성 중인 해당 업적 조회
    current_user_goal = db.session.query(UserGoals)\
                            .join(Goals, UserGoals.goal_id == Goals.id)\
                            .join(GoalType, Goals.type_id == GoalType.id)\
                            .filter(UserGoals.user_id == user_id)\
                            .filter(GoalType.type == goal_type_name)\
                            .filter(UserGoals.is_completed == False)\
                            .first()
    
    # 진행중 목표 없음 → 마지막 레벨까지 다 했는지 확인
    if not current_user_goal:
        # 이 타입의 최대 레벨 찾기
        max_level = (
            db.session.query(func.max(Goals.level))
            .join(GoalType, Goals.type_id == GoalType.id)
            .filter(GoalType.type == goal_type_name)
            .scalar()
        )

        # 유저가 그 max_level을 완료했는지 확인
        last_goal_done = (
            db.session.query(UserGoals)
            .join(Goals, UserGoals.goal_id == Goals.id)
            .join(GoalType, Goals.type_id == GoalType.id)
            .filter(UserGoals.user_id == user_id)
            .filter(GoalType.type == goal_type_name)
            .filter(Goals.level == max_level)
            .filter(UserGoals.is_completed == True)
            .first()
        )

        if last_goal_done:
            return None, None, None, None
        
        # 진행 중인 목표도 없고 마지막 레벨도 완료하지 않은 경우 → 첫 번째 레벨 목표 생성
        goal_type = db.session.query(GoalType).filter(GoalType.type == goal_type_name).first()
        if not goal_type:
            return None, None, None, None
        
        first_goal = db.session.query(Goals)\
                        .filter(Goals.type_id == goal_type.id)\
                        .filter(Goals.level == 1)\
                        .first()
        
        if not first_goal:
            return None, None, None, None
        
        # 첫 번째 레벨 목표를 UserGoals에 생성
        current_user_goal = UserGoals(
            user_id=user_id,
            goal_id=first_goal.id,
            current_value=0,
            is_completed=False,
            completed_at=None
        )
        db.session.add(current_user_goal)
        db.session.flush()  # ID를 얻기 위해 flush
    
    # Goal 조회
    goal = db.session.query(Goals)\
                .filter(Goals.id == current_user_goal.goal_id)\
                .first()

    # current_value 증가
    current_user_goal.current_value += 1

    # 목표 도달 시 완료 처리
    goal_complete = False
    if current_user_goal.current_value >= goal.goal:
        goal_complete = True
        current_user_goal.is_completed = True
        current_user_goal.completed_at = datetime.utcnow()

        # 다음 레벨 목표 존재 여부 확인
        current_goal = db.session.query(Goals).filter(Goals.id == current_user_goal.goal_id).first()
        next_goal = db.session.query(Goals)\
                        .filter(Goals.type_id == current_goal.type_id)\
                        .filter(Goals.level == current_goal.level + 1)\
                        .first()
        if next_goal:
            next_user_goal = UserGoals(
                user_id=user_id,
                goal_id=next_goal.id,
                current_value=0,
                is_completed=False,
                completed_at=None
            )
            db.session.add(next_user_goal)
        
        # 업적 완료 시 보석 지급 및 로그 기록
        if goal.reward_count > 0:
            change_gem(user_id, goal.reward_count, GemReason.ACHIEVEMENT,
                       f"업적 완료: {goal_type_name} 레벨 {current_goal.level}",
                       source_type="achievement")
        return current_user_goal, goal.reward_count, current_goal.badge_img, current_goal.level
    else:
        return None, None, None, None
    


@mainpage_bp.route('/user_study_history', methods=['POST'])
@jwt_required
@retry_on_deadlock
def api_user_study_history():
    """학습 세션 집계 — 출석, 데일리 미션, 업적을 한 번에 처리한다.

    출석(attend):
      오늘(logical day) 첫 학습이면 attend_newly=True → 출석왕 진행 + 보석 +1.

    데일리 미션 완료(daily_mission_complete):
      오늘 신규 목표(daily_new_limit) 달성 AND 홈 카드 복습 줄(시듦·돌봄) 남은 것 == 0
      → mission_newly=True 이면 끈기왕 판정 + 보석 +1.

    암기왕: 이 엔드포인트에서는 더 이상 트리거하지 않음 (콤보 기준으로 전환, combo.py 처리).
    노력왕: total_cnt > 0 이면 진행 (기존과 동일).
    """
    data = request.json
    correct_cnt = int(data.get('correct_cnt') or 0)
    incorrect_cnt = int(data.get('incorrect_cnt') or 0)
    total_cnt = correct_cnt + incorrect_cnt
    user_id = UUID(g.user_id)

    # 1. 경험치 업데이트
    add_xp = correct_cnt * 5 + incorrect_cnt * 2
    # User 행을 먼저 잠근다(전역 잠금 순서 첫 번째). 이 트랜잭션은 경험치·보석·오늘 CheckIn·
    # 업적 행을 모두 바꾸는데, 잠그지 않고 읽은 잔액에 더하면 같은 사용자의 다른 요청(상점 구매,
    # 정답 기록의 마일스톤 보석 등)이 사이에 바꾼 값이 사라진다. 커밋은 맨 끝 한 번뿐이라
    # 교착(1213) 시 통째로 다시 돌려도 안전하다(@retry_on_deadlock).
    user = start_user_tx(user_id)
    user.xp += add_xp

    # 보석 스냅샷 (이 요청으로 지급하기 전 잔액 — 업적 보상 포함 전)
    gem_before = user.gem_cnt

    # ── (a) 출석 처리 ──────────────────────────────────────
    # 오늘(logical day) 첫 학습이면 attend_newly=True
    attend_newly = False
    today = logical_today()
    checkin = (
        db.session.query(CheckIn)
        .filter(CheckIn.user_id == user_id, CheckIn.attendence_date == today)
        .first()
    )

    if not checkin:
        checkin = CheckIn(
            user_id=user_id,
            attendence_date=today,
            today_study_complete=True,
            daily_mission_complete=False,
        )
        db.session.add(checkin)
    elif not checkin.today_study_complete:
        checkin.today_study_complete = True

    # 출석 보상은 **전용 플래그**로만 판정한다.
    # 예전에는 today_study_complete 가 False→True 로 바뀌는 순간을 출석으로 봤는데,
    # 당근 농장 연속 학습(streak_v2.on_answer_streak)이 답안마다 CheckIn 을 먼저 만들며
    # 그 값을 True 로 세워 둔 뒤로, 세션 끝에 오는 이 요청에서는 항상 '이미 출석함'이 되어
    # 출석 보석도 출석왕도 한 번도 나오지 않았다(농장 V2 이후 전 사용자).
    if not checkin.attend_rewarded:
        checkin.attend_rewarded = True
        attend_newly = True

    # 출석왕 업적 진행 + 보석 +1
    attendance_goal_complete, att_reward, att_badge, att_level = None, None, None, None
    if attend_newly:
        attendance_goal_complete, att_reward, att_badge, att_level = update_user_goal('출석왕')
        # 출석 보석 — 예전에는 원장 없이 잔액만 올려 GemLog 합계와 잔액이 어긋났다.
        change_gem(user_id, 1, GemReason.ACHIEVEMENT, '출석 보상',
                   source_type='attendance', user=user)

    # ── (c) 노력왕 (total_cnt > 0 이면 진행, 기존과 동일) ──
    effort_goal_complete, effort_goal_reward_count, effort_goal_badge_img, effort_goal_level = None, None, None, None
    # 1.2.0 새 경제: 학습 세션 완료(services/v2/study.complete_session, 세션당 1회)가 안쪽에서 부를 때만 센다.
    # 이 API 를 직접 반복 호출해 노력왕 보석(합 72)을 받던 구멍을 막는다.
    from app.services.economy import v2_economy
    effort_ok = (not v2_economy()) or bool(g.get('effort_session'))
    if total_cnt > 0 and effort_ok:
        effort_goal_complete, effort_goal_reward_count, effort_goal_badge_img, effort_goal_level = update_user_goal('노력왕')

    # ── (d) 데일리 미션 판정 ────────────────────────────────
    # /study/today-summary, /study/review-schedule 과 동일 기준의 공유 헬퍼 사용
    new_done, reviews_done = get_today_new_done(user_id)
    review_due = get_review_due(user_id)

    from app.services.economy import v2_economy, DAILY_NEW_GOAL
    if v2_economy():
        # 1.2.0: 새 앱 홈 '오늘 할 일' 카드(services/v2/home.py)와 같은 기준 하나로 —
        # 새 단어 DAILY_NEW_GOAL(5)개 + 복습 예정 0.
        daily_new_limit = DAILY_NEW_GOAL
        new_target = DAILY_NEW_GOAL
        new_met = new_done >= DAILY_NEW_GOAL
        review_met = (review_due == 0)
    else:
        daily_new_limit = user.daily_new_limit if user.daily_new_limit is not None else 20
        new_target = daily_new_limit if daily_new_limit > 0 else 0

        # 신규 충족: daily_new_limit > 0 → new_done >= limit, 0 → new_done > 0
        new_met = (new_done >= daily_new_limit) if daily_new_limit > 0 else (new_done > 0)
        # 복습 충족은 홈 '오늘 할 일' 카드(시듦·돌봄 줄)와 같은 정의로 본다. 예전에는 추천 풀의
        # overdue/today(4시 컷오프·글자밭/부패 혼재)를 써서, 카드는 전부 끝났는데 미션만
        # 미완료로 남아 1주 불꽃 달력 '오늘'이 진한 칸이 되지 않았다.
        review_met = (get_card_review_remaining(user_id) == 0)
    mission_met = new_met and review_met

    # 이번 세션에 처음으로 미션을 달성한 경우만 처리
    mission_newly = False
    if mission_met and not checkin.daily_mission_complete:
        mission_newly = True
        checkin.daily_mission_complete = True
        change_gem(user_id, 1, GemReason.ACHIEVEMENT, '데일리 미션 완료 보상',
                   source_type='daily_mission', user=user)

    # ── (e) 끈기왕 (mission_newly일 때만 판정) ──────────────
    perseverance_goal_complete, perseverance_goal_reward_count, perseverance_goal_badge_img, perseverance_goal_level = None, None, None, None
    if mission_newly:
        yesterday = today - timedelta(days=1)
        yesterday_checkin = (
            db.session.query(CheckIn)
            .filter(CheckIn.user_id == user_id, CheckIn.attendence_date == yesterday)
            .first()
        )

        # 어제도 데일리 미션을 달성했으면 연속 성공
        if yesterday_checkin and yesterday_checkin.daily_mission_complete:
            per_done, per_reward, per_badge, per_lv = update_user_goal('끈기왕')
            perseverance_goal_complete, perseverance_goal_reward_count, perseverance_goal_badge_img, perseverance_goal_level = per_done, per_reward, per_badge, per_lv
        else:
            # 연속 끊김 → 끈기왕 진행 상태를 오늘부터 다시 1일로 리셋
            reset_goal = (
                db.session.query(UserGoals)
                .join(Goals, UserGoals.goal_id == Goals.id)
                .join(GoalType, Goals.type_id == GoalType.id)
                .filter(UserGoals.user_id == user_id)
                .filter(GoalType.type == '끈기왕')
                .filter(UserGoals.is_completed == False)
                .first()
            )
            if reset_goal:
                reset_goal.current_value = 1
            else:
                # 레코드가 없는 경우(첫 시작·전 레벨 완료 등): update_user_goal로 생성 후 +1.
                # **반환값을 받아 둔다.** 끈기왕 1레벨 목표는 '연속 학습 1일'이라 이 첫 호출에서
                # 곧바로 완료되고 보석까지 지급되는데, 예전에는 결과를 버려서 화면에는
                # 아무 업적도 뜨지 않았다 — 가장 처음 학습한 사람이 유일하게 못 보는 업적이었다.
                per_done, per_reward, per_badge, per_lv = update_user_goal('끈기왕')
                perseverance_goal_complete, perseverance_goal_reward_count, perseverance_goal_badge_img, perseverance_goal_level = per_done, per_reward, per_badge, per_lv

    db.session.commit()

    # ── 응답 goals 목록 ─────────────────────────────────────
    goals = []
    if attendance_goal_complete:
        goals.append({
            'name': '출석왕',
            'type': '출석왕',
            'level': att_level,
            'badge_img': att_badge,
            'completed_at': attendance_goal_complete.completed_at + timedelta(hours=9),
        })
    if effort_goal_complete:
        goals.append({
            'name': '노력왕',
            'type': '노력왕',
            'level': effort_goal_level,
            'badge_img': effort_goal_badge_img,
            'completed_at': effort_goal_complete.completed_at + timedelta(hours=9),
        })
    if perseverance_goal_complete:
        goals.append({
            'name': '끈기왕',
            'type': '끈기왕',
            'level': perseverance_goal_level,
            'badge_img': perseverance_goal_badge_img,
            'completed_at': perseverance_goal_complete.completed_at + timedelta(hours=9),
        })

    return {
        'code': 200,
        'data': {
            'exp': {
                'before': user.xp - add_xp,
                'after': user.xp,
            },
            'gem': {
                'before': gem_before,
                'after': user.gem_cnt,
            },
            # 출석 관련
            'attend': attend_newly,
            'today_study_complete': attend_newly,        # 하위 호환 (= attend)
            # 데일리 미션 관련
            'daily_mission_complete': mission_newly,     # 이번 세션에 미션 완료됨
            'daily_progress': {
                'new_done': new_done,
                'new_target': new_target,
                'review_done': reviews_done,
                'review_due': review_due,
            },
            'goals': goals,
        },
    }


@mainpage_bp.route('/checkin', methods=['GET'])
@jwt_required
def checkin():
    """주간 출석 표시용 체크인 — 읽기 전용.

    출석(attend) 트리거 및 출석왕/보석 지급은
    POST /user_study_history 에서만 처리한다.
    이 라우트는 부작용 없이 현재 보석 수만 반환한다.
    """
    user_id = UUID(g.user_id)
    user = db.session.query(User).filter(User.id == user_id).first()
    gem_cnt = user.gem_cnt if user else 0

    return {
        'code': 200,
        'data': {
            'gem': {
                'before': gem_cnt,
                'after': gem_cnt,
            },
            'goals': [],
        },
    }
