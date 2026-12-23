from flask import render_template, redirect, url_for, request, session, jsonify, g, make_response
from functools import wraps
from app import db, limiter
from app.routes import auth_bp
from app.models.models import User, Bookstore, GoalType, UserGoals, Goals, InviteMap, GemReason, UserHasToken, CheckIn, UserRecentStudy, UserVocaBook, Purchase, GemLog, UserVoca, UserVocaBookMap, UserCombo, UserVocaGame, UserStudySession, UserStudyLog, UserQuestionTypeStat, UserOnboardingMission, UserStreak, UserComebackMission, UserFarmItem, UserFarmItemLog, UserFarmSetting, UserFarmMigration, FarmEventLog, UserScriptProgress, UserV2Pref, UserComboLang, UserWeekGift, UserConfusedPair, GemRewardClaim, RelaunchReward
from app.routes.mainpage import update_user_goal
from app.constants.user import DEFAULT_USERNAME
from app.utils.db_lock import begin_user_tx, retry_on_deadlock
from app.utils.gem import InsufficientGem, change_gem, lock_users_ordered, start_user_tx
from app.utils.signup_bonus import grant_signup_gems
from app.utils.jwt_utils import jwt_required, generate_access_token, generate_refresh_token, verify_refresh_token, get_refresh_token_version
from uuid import UUID
from sqlalchemy import or_
from sqlalchemy.exc import IntegrityError

from flask_login import current_user, login_required, logout_user
import requests

from werkzeug.security import generate_password_hash, check_password_hash

import io
import json
from google.oauth2.credentials import Credentials
from googleapiclient.discovery import build
from googleapiclient.http import MediaIoBaseUpload, MediaFileUpload, MediaIoBaseDownload
from google.oauth2 import id_token as google_id_token
from google.auth.transport import requests as google_requests

from urllib.parse import urlencode

from requests_oauthlib import OAuth2Session
from jwt import PyJWKClient
from config import GOOGLE_WEB_CLIENT_ID, ACCESS_SECRET, REFRESH_SECRET, OAUTH_CLIENT_SECRET, FRONT_END_URL

from dotenv import load_dotenv
import os, time, jwt
from datetime import datetime, timedelta, timezone

# 하루 새 단어 수 허용 범위 (학습 설정, PUT 사용자 정보)
DAILY_NEW_LIMIT_MIN = 4
DAILY_NEW_LIMIT_MAX = 200

# -------------------
# 환경 변수 & 기본값
# -------------------
# UTC+9 (Asia/Seoul) 기준 타임스탬프
KST = timezone(timedelta(hours=9))

# --------------------------------------------------------------------------------
# Sign in with Apple — client_secret(JWT) 생성 & authorizationCode 교환 / revoke
#
# 주의: APPLE_APP_STORE_CONNECT_*(config.py) 는 인앱결제(App Store Connect API)용 키라
#       Sign in with Apple과는 다른 키다. 여기서는 별도 env(APPLE_TEAM_ID/APPLE_SIGNIN_KEY_ID/
#       APPLE_SIGNIN_PRIVATE_KEY)를 사용한다. 미설정 시 관련 기능은 skip하고 로그만 남긴다.
# --------------------------------------------------------------------------------
APPLE_TEAM_ID = os.getenv('APPLE_TEAM_ID')
APPLE_SIGNIN_KEY_ID = os.getenv('APPLE_SIGNIN_KEY_ID')
APPLE_SIGNIN_PRIVATE_KEY = os.getenv('APPLE_SIGNIN_PRIVATE_KEY')
APPLE_SIGNIN_CLIENT_ID = os.getenv('APPLE_CLIENT_ID')  # Sign in with Apple의 client_id (=Bundle ID/Service ID)


def _generate_apple_signin_client_secret():
    """Sign in with Apple 전용 client_secret(JWT, ES256) 생성.

    필요 env: APPLE_TEAM_ID, APPLE_SIGNIN_KEY_ID, APPLE_SIGNIN_PRIVATE_KEY, APPLE_CLIENT_ID
    값이 하나라도 없으면 None 반환 → 호출부에서 해당 기능(code 교환/revoke)을 skip 처리.
    """
    if not (APPLE_TEAM_ID and APPLE_SIGNIN_KEY_ID and APPLE_SIGNIN_PRIVATE_KEY and APPLE_SIGNIN_CLIENT_ID):
        print('[Apple SignIn] client_secret 생성 스킵 - 필수 env 미설정 '
              '(APPLE_TEAM_ID/APPLE_SIGNIN_KEY_ID/APPLE_SIGNIN_PRIVATE_KEY/APPLE_CLIENT_ID)')
        return None

    try:
        # .p8 파일 내용을 그대로 넣거나, 개행이 '\n' 문자열로 이스케이프되어 들어온 경우 모두 대응
        private_key = APPLE_SIGNIN_PRIVATE_KEY.replace('\\n', '\n')
        now = datetime.utcnow()
        payload = {
            'iss': APPLE_TEAM_ID,
            'iat': now,
            'exp': now + timedelta(minutes=20),  # Apple 최대 6개월까지 허용, 호출 시점에 매번 생성하므로 짧게
            'aud': 'https://appleid.apple.com',
            'sub': APPLE_SIGNIN_CLIENT_ID,
        }
        headers = {'kid': APPLE_SIGNIN_KEY_ID, 'alg': 'ES256'}
        return jwt.encode(payload, private_key, algorithm='ES256', headers=headers)
    except Exception as e:
        print(f'[Apple SignIn] client_secret 생성 실패: {e}')
        return None


def _exchange_apple_authorization_code(authorization_code):
    """authorizationCode → apple refresh_token 교환 (authorizationCode는 최초 로그인 시에만 유효, 1회성)."""
    client_secret = _generate_apple_signin_client_secret()
    if not client_secret:
        return None
    try:
        resp = requests.post(
            'https://appleid.apple.com/auth/token',
            data={
                'client_id': APPLE_SIGNIN_CLIENT_ID,
                'client_secret': client_secret,
                'code': authorization_code,
                'grant_type': 'authorization_code',
            },
            headers={'Content-Type': 'application/x-www-form-urlencoded'},
            timeout=10,
        )
        if resp.status_code != 200:
            print(f'[Apple SignIn] authorizationCode 교환 실패: {resp.status_code} {resp.text}')
            return None
        return resp.json()  # {'access_token':..., 'refresh_token':..., 'id_token':..., ...}
    except Exception as e:
        print(f'[Apple SignIn] authorizationCode 교환 오류: {e}')
        return None


def _revoke_apple_refresh_token(refresh_token):
    """회원 탈퇴 시 Apple refresh_token revoke. 실패해도 예외를 삼켜 탈퇴 흐름을 막지 않는다."""
    if not refresh_token:
        print('[Apple SignIn] revoke 스킵 - 저장된 apple_refresh_token 없음')
        return
    client_secret = _generate_apple_signin_client_secret()
    if not client_secret:
        print('[Apple SignIn] revoke 스킵 - client_secret 생성 불가(env 미설정)')
        return
    try:
        resp = requests.post(
            'https://appleid.apple.com/auth/revoke',
            data={
                'client_id': APPLE_SIGNIN_CLIENT_ID,
                'client_secret': client_secret,
                'token': refresh_token,
                'token_type_hint': 'refresh_token',
            },
            headers={'Content-Type': 'application/x-www-form-urlencoded'},
            timeout=10,
        )
        if resp.status_code != 200:
            print(f'[Apple SignIn] revoke 실패: {resp.status_code} {resp.text}')
        else:
            print('[Apple SignIn] revoke 성공')
    except Exception as e:
        print(f'[Apple SignIn] revoke 요청 오류: {e}')


# # ## 구글 로그인(앱) ##
# # # access, refresh 백엔드 처리
@auth_bp.route('/google/oauth/app', methods=['POST'])
def google_oauth_app():
    data = request.json
    id_token = data.get('id_token')
    google_id = data.get('google_id')
    email = data.get('email')
    name = data.get('name')

    try:
        try:
            # 1-2) 구글 토큰 검증
            req = google_requests.Request()

            # 3) 페이로드 추출
            payload = google_id_token.verify_oauth2_token(
                id_token, req, audience=GOOGLE_WEB_CLIENT_ID
            )
        except Exception as e:
            return jsonify({'code': 400, 'message': 'Google 토큰 검증 실패'}), 400

        # 4) 사용자 조회 또는 생성
        google_sub = payload.get("sub")         # Google 고유 ID
        email = payload.get("email")
        name = payload.get("name")

        if not email or not google_sub:
            return jsonify({'code': 400, 'message': 'Google 토큰에 email 또는 sub(google_id)가 없습니다.'}), 400

        # 4-1) 사용자 정보 확인
        user = User.query.filter_by(email=email).first()
        if user is None:
            # 사용자가 존재하지 않으면 회원가입 처리 (신규 생성)
            user = User(
                level_id=None,
                email = email,
                google_id = google_id,
                username = DEFAULT_USERNAME,
                name = name,
                phone = None,
                refresh_token = '',
                code = '',
                book_cnt = 3,
                gem_cnt = 0,
                set_goal_cnt = 3,
                daily_new_limit = 5,   # 새 단어 학습 기본 5개(2026-12-22)
                last_logged_at = None
            )
            db.session.add(user)
            try:
                db.session.commit()
                grant_signup_gems(user.id)  # dev 전용 가입 축하 보석
            except IntegrityError:
                # 같은 계정의 첫 로그인이 동시에 두 번 들어오면(연타·재시도) 둘 다 '없음'을 보고
                # INSERT 한다. DB 의 user.email 유니크가 한쪽을 막는다 — 진 쪽은 이긴 쪽이 만든
                # 계정으로 그대로 로그인시킨다(400 으로 떨어뜨리면 첫 로그인이 실패처럼 보인다).
                db.session.rollback()
                user = User.query.filter_by(email=email).first()
                if user is None:
                    return jsonify({'code': 400, 'message': '사용자 저장 중 에러'}), 400
            except Exception:
                db.session.rollback()
                return jsonify({'code': 400, 'message': '사용자 저장 중 에러'}), 400
        
        # 5) JWT 발급
        access_token = generate_access_token(user.id, user.email)
        refresh_token = generate_refresh_token(user.id, user.email, user.token_version)

        # 5) Refresh Token DB 저장 (UPDATE)
        user.refresh_token = refresh_token
        # user.last_logged_at = datetime.now(tz=KST)
        db.session.add(user)
        db.session.commit()

        # 6) 응답 생성 - accessToken은 JSON으로, refreshToken은 httponly 쿠키로
        response = make_response(jsonify({
            "code": 200,
            "status": "success",
            "accessToken": access_token,
            "user": {
                "id": user.id,
                "email": user.email,
                "name": getattr(user, "name", None),
            }
        }), 200)
        
        # refreshToken을 httponly 쿠키로 설정
        # local 환경만 HTTP, 나머지(development, staging, production)는 HTTPS
        is_local = os.getenv('FLASK_CONFIG') == 'local'
        response.set_cookie(
            'refresh_token',
            refresh_token,
            httponly=True,  # JavaScript에서 접근 불가 (보안 강화)
            secure=not is_local,  # local이 아니면 HTTPS 사용
            samesite='Lax',
            max_age=60*60*24*90  # 90일
        )
        
        return response


    except Exception as e:
        print('== login_google 에러 == ', e)
        return jsonify({'code': 400, 'message': '로그인 처리 오류'}), 400


# --------------------------------------------------------------------------------
# 개발자 로그인 (Local ONLY)
# --------------------------------------------------------------------------------
@auth_bp.route('/dev-login', methods=['POST'])
def dev_login():
    # 1. 환경 확인 (Local 환경에서만 동작)
    if os.getenv('FLASK_CONFIG') != 'local':
        return jsonify({'code': 403, 'message': 'For local environment only'}), 403

    data = request.json
    email = data.get('email')
    
    if not email:
        return jsonify({'code': 400, 'message': '이메일이 필요합니다.'}), 400

    try:
        # 2. 사용자 조회
        user = User.query.filter_by(email=email).first()
        
        if user is None:
            # 3. 신규 사용자 생성 (Developer)
            user = User(
                level_id=None,
                email=email,
                google_id=None,
                apple_id=None,
                username=DEFAULT_USERNAME,
                name='Developer',
                phone=None,
                refresh_token='',
                code='',
                book_cnt=3,
                gem_cnt=1000, # 개발 편의를 위해 보석 넉넉히 지급
                set_goal_cnt=3,
                daily_new_limit=5,
                last_logged_at=None
            )
            # 개발용 계정임을 표시하기 위한 로직이 필요하다면 추가 (현재는 별도 플래그 없음)
            
            db.session.add(user)
            try:
                db.session.commit()
                grant_signup_gems(user.id)  # dev 전용 가입 축하 보석
            except IntegrityError:
                db.session.rollback()   # 동시 생성 — email 유니크가 막은 쪽은 기존 계정으로
                user = User.query.filter_by(email=email).first()
                if user is None:
                    return jsonify({'code': 400, 'message': '사용자 생성 실패'}), 400
            except Exception as e:
                db.session.rollback()
                print(f"Dev User Creation Error: {e}")
                return jsonify({'code': 400, 'message': '사용자 생성 실패'}), 400

        # 4. 토큰 발급
        access_token = generate_access_token(user.id, user.email)
        refresh_token = generate_refresh_token(user.id, user.email, user.token_version)

        # 5. Refresh Token 저장
        user.refresh_token = refresh_token
        user.last_logged_at = datetime.now(tz=KST)
        db.session.add(user)
        db.session.commit()

        # 6. 응답 생성
        response = make_response(jsonify({
            "code": 200,
            "status": "success",
            "accessToken": access_token,
            "user": {
                "id": user.id,
                "email": user.email,
                "name": getattr(user, "name", "Developer"),
            }
        }), 200)

        # 쿠키 설정 (Local 환경이므로 secure=False)
        response.set_cookie(
            'refresh_token',
            refresh_token,
            httponly=True,
            secure=False, 
            samesite='Lax',
            max_age=60*60*24*90
        )

        return response

    except Exception as e:
        print('== dev_login 에러 == ', e)
        return jsonify({'code': 500, 'message': '서버 오류'}), 500



# --------------------------------------------------------------------------------
# Apple 로그인 (앱)
# --------------------------------------------------------------------------------
@auth_bp.route('/apple/oauth/app', methods=['POST'])
def apple_oauth_app():
    try:
        data = request.json
        identity_token = data.get('identityToken')
        full_name = data.get('fullName')  # 선택적 (최초 로그인 시에만 올 수 있음)
        # full_name 예: {'givenName': 'Gildong', 'familyName': 'Hong'}
        # email = data.get('email') # identityToken에서 추출하는 것이 더 안전함
        # authorizationCode: 최초 로그인 시에만 제공됨(1회성). apple refresh_token 교환 → 탈퇴 시 revoke에 사용.
        authorization_code = data.get('authorizationCode')

        if not identity_token:
            return jsonify({'code': 400, 'message': 'identityToken이 없습니다.'}), 400

        # 1. Apple Public Keys로 서명 검증 & 페이로드 디코딩
        #    audience는 앱의 Bundle ID임. 검증하려면 환경변수나 하드코딩 필요.
        #    여기서는 verify=True하되 audience는 옵션으로 처리 (환경변수 권장)
        apple_client_id = os.getenv('APPLE_CLIENT_ID') # Bundle ID
        
        jwks_client = PyJWKClient("https://appleid.apple.com/auth/keys")
        signing_key = jwks_client.get_signing_key_from_jwt(identity_token)
        
        decode_options = {"verify_exp": True}
        if apple_client_id:
            decode_options["verify_aud"] = True
            audience = apple_client_id
        else:
            decode_options["verify_aud"] = False # Client ID 미설정 시 Audience 검증 스킵
            audience = None

        payload = jwt.decode(
            identity_token,
            signing_key.key,
            algorithms=["RS256"],
            audience=audience,
            options=decode_options
        )

        # 2. 정보 추출
        apple_sub = payload.get('sub') # Apple 고유 User ID
        email = payload.get('email')
        
        if not apple_sub:
            return jsonify({'code': 400, 'message': '유효하지 않은 토큰(sub 누락)'}), 400

        # 3. 사용자 조회 (apple_id 우선, 없으면 email 체크)
        user = User.query.filter_by(apple_id=apple_sub).first()
        
        if user is None and email:
             # 기존에 같은 이메일로 가입된 유저가 있는지 확인 (Google 등)
             user = User.query.filter_by(email=email).first()
             if user:
                 # 기존 유저가 있으면 연동 (apple_id 업데이트)
                 user.apple_id = apple_sub
                 db.session.commit()

        if user is None:
            # 4. 신규 가입
            # 이름 처리: 클라이언트에서 받은 fullName 사용 또는 이메일 앞부분 등 사용
            name_str = "Apple User"
            if full_name:
                 # full_name이 dict인지 string인지 체크 (클라이언트 구현에 따라 다름)
                 # 보통 { givenName: ..., familyName: ... }
                 given = full_name.get('givenName', '')
                 family = full_name.get('familyName', '')
                 if given or family:
                    name_str = f"{family}{given}".strip()
            elif email:
                 name_str = email.split('@')[0]

            user = User(
                level_id=None,
                email = email if email else f"{apple_sub}@privaterelay.appleid.com", # 이메일 비공개 시 가짜 이메일 생성
                google_id = None, # Apple 로그인이므로 Null
                apple_id = apple_sub,
                username = DEFAULT_USERNAME,
                name = name_str,
                phone = None,
                refresh_token = '',
                code = '',
                book_cnt = 3,
                gem_cnt = 0,
                set_goal_cnt = 3,
                daily_new_limit = 5,   # 새 단어 학습 기본 5개(2026-12-22)
                last_logged_at = datetime.now(tz=KST)
            )
            db.session.add(user)
            try:
                db.session.commit()
                grant_signup_gems(user.id)  # dev 전용 가입 축하 보석
            except IntegrityError:
                # 동시 첫 로그인 — user.email 유니크가 한쪽을 막는다. 이긴 쪽 계정으로 로그인시킨다.
                db.session.rollback()
                user = (User.query.filter_by(apple_id=apple_sub).first()
                        or User.query.filter_by(
                            email=email if email else f"{apple_sub}@privaterelay.appleid.com").first())
                if user is None:
                    return jsonify({'code': 400, 'message': '사용자 생성 실패'}), 400
            except Exception as e:
                db.session.rollback()
                print(f"Apple User Creation Error: {e}")
                return jsonify({'code': 400, 'message': '사용자 생성 실패'}), 400

        # 4-1. authorizationCode → apple refresh_token 교환 (최초 로그인 시에만 제공됨, 1회성 code).
        #      회원 탈퇴 시 revoke에 사용. 실패해도 로그인 자체는 계속 진행(로그인 차단 금지).
        if authorization_code:
            apple_token_resp = _exchange_apple_authorization_code(authorization_code)
            if apple_token_resp and apple_token_resp.get('refresh_token'):
                user.apple_refresh_token = apple_token_resp['refresh_token']
            else:
                print('[Apple SignIn] apple_refresh_token 저장 실패 - authorizationCode 교환 실패 또는 응답에 refresh_token 없음')

        # 5. 토큰 발급
        access_token = generate_access_token(user.id, user.email)
        refresh_token = generate_refresh_token(user.id, user.email, user.token_version)

        user.refresh_token = refresh_token
        # user.last_logged_at = datetime.now(tz=KST)
        db.session.add(user)
        db.session.commit()

        # 6. 응답
        response = make_response(jsonify({
            "code": 200,
            "status": "success",
            "accessToken": access_token,
            "user": {
                "id": user.id,
                "email": user.email,
                "name": getattr(user, "name", None),
            }
        }), 200)

        is_local = os.getenv('FLASK_CONFIG') == 'local'
        response.set_cookie(
            'refresh_token',
            refresh_token,
            httponly=True,
            secure=not is_local,
            samesite='Lax',
            max_age=60*60*24*90
        )
        return response

    except jwt.ExpiredSignatureError:
        return jsonify({'code': 401, 'message': '토큰이 만료되었습니다.'}), 401
    except jwt.InvalidTokenError as e:
        print(f"Invalid Token: {e}")
        return jsonify({'code': 401, 'message': '유효하지 않은 토큰입니다.'}), 401
    except Exception as e:
        print(f"Apple Login Error: {e}")
        import traceback
        traceback.print_exc()
        return jsonify({'code': 500, 'message': '서버 오류'}), 500


# 로그인 라우트: 구글 OAuth2 인증 요청
@auth_bp.route('/google/oauth/web')
def google_oauth_web():
    print('/google')
    device_type = request.args.get('device_type', 'web')
    session['device_type'] = device_type
    # OAuth2Session 생성
    oauth = OAuth2Session(
        GOOGLE_WEB_CLIENT_ID, 
        scope=[
            'https://www.googleapis.com/auth/userinfo.profile', 
            'https://www.googleapis.com/auth/userinfo.email', 
            'openid',
        ],
        redirect_uri= request.host_url.rstrip('/') + '/auth/google/oauth/web/callback'
    )
    print('oauth:', oauth)


    # 인증 요청을 생성합니다.
    authorization_url, state = oauth.authorization_url(
        'https://accounts.google.com/o/oauth2/auth',
        access_type="offline",
        prompt="consent"
    )

    print('authorization_url:', authorization_url)

    # 상태(state)를 세션에 저장
    session['oauth_state'] = state

    print('state:', state)

    return redirect(authorization_url)


# 인증 콜백 라우트: OAuth2 인증 완료 후 실행
@auth_bp.route('/google/oauth/web/callback')
def google_oauth_web_callback():
    print('/google/web/callback')
    state = session.pop('oauth_state', None)
    authorization_response = request.url
    if state is None or state != request.args.get('state'):
        return 'Invalid OAuth state', 400

    oauth = OAuth2Session(
        GOOGLE_WEB_CLIENT_ID,
        redirect_uri= request.host_url.rstrip('/') + '/auth/google/oauth/web/callback',
        state=state,
        scope=[
            'https://www.googleapis.com/auth/userinfo.profile',
            'https://www.googleapis.com/auth/userinfo.email',
            'openid',
        ]
    )
    try:
        token = oauth.fetch_token(
            'https://accounts.google.com/o/oauth2/token',
            authorization_response=authorization_response,
            client_secret=OAUTH_CLIENT_SECRET
        )
        userinfo = oauth.get('https://www.googleapis.com/oauth2/v1/userinfo').json()
    except Exception as e:
        print(f"Error during token fetch or userinfo fetch: {str(e)}")
        return "서버 오류가 발생했습니다.", 500

    print('token:', token)
    print('userinfo:', userinfo)

    # 사용자 정보를 프론트엔드로 전달 (쿼리스트링)
    front_end_url = f'{FRONT_END_URL}/login'  # 프론트에서 이 경로에서 처리하도록 맞춰야 함
    query_params = {
        'googleId': userinfo.get('id'),
        'email': userinfo.get('email'),
        'name': userinfo.get('name', ''),
        'type': 'web',
        'status': 200
    }
    redirect_url = f"{front_end_url}?{urlencode(query_params)}"
    return redirect(redirect_url)

# # 토큰 갱신 함수
# def refresh_access_token(user):
#     token_url = "https://accounts.google.com/o/oauth2/token"
#     data = {
#         'client_id': OAUTH_CLIENT_ID,
#         'client_secret': OAUTH_CLIENT_SECRET,
#         'refresh_token': user.refresh_token,
#         'grant_type': 'refresh_token'
#     }
#     response = requests.post(token_url, data=data)
#     if response.ok:
#         new_access_token = response.json().get('access_token')
#         session['access_token'] = new_access_token
#         return new_access_token
#     return None


@auth_bp.route("/logout", methods=['POST'])
@jwt_required
def logout():
    print('logout')
    try:
        
        if not g.user_id:
            return jsonify({
                'code': 400,
                'message': '사용자 ID가 없습니다.',
                'status': 'error'
            }), 400
        
        user_id = UUID(g.user_id)

        # token_version 원자 증가(UPDATE ... SET token_version = token_version + 1) —
        # 동시 로그아웃/리프레시가 겹쳐도 잃어버린 갱신 없이 정확히 1씩 오른다.
        # 이 값이 올라가면 이 시점 이전에 발급된 모든 refresh 토큰이 /auth/refresh 에서
        # tv 불일치로 거부된다(강제 로그아웃).
        db.session.query(User).filter(User.id == user_id).update(
            {User.refresh_token: '', User.token_version: User.token_version + 1},
            synchronize_session=False
        )
        db.session.commit()
        response = make_response(jsonify({
            'code': 200,
            'message': '로그아웃이 성공적으로 완료되었습니다.',
            'status': 'success'
        }), 200)
        
        is_local = os.getenv('FLASK_CONFIG') == 'local'
        response.set_cookie(
            'refresh_token',
            '',
            httponly=True,
            secure=not is_local,
            samesite='Lax',
            max_age=0  # 즉시 만료
        )
        
        return response
        
    except Exception as e:
        import traceback
        db.session.rollback()
        return jsonify({
            'code': 500,
            'message': '로그아웃 처리 중 오류가 발생했습니다.',
            'status': 'error'
        }), 500

@auth_bp.route('/get_user_info', methods=['GET'])
@jwt_required
def get_user_info():
    user_id = UUID(g.user_id)  # 문자열을 UUID로 변환
    user = db.session.query(User).filter(User.id == user_id).first()

    if not user:
        return jsonify({'code': 404, 'message': '사용자 정보를 찾을 수 없습니다.'}), 404

    user_item = {
        'id' : user.id,
        'level_id' : user.level_id,
        'username' : user.username,
        'email' : user.email,
        'code' : user.code,
        'book_cnt' : user.book_cnt,
        'gem_cnt' : user.gem_cnt,
        'set_goal_cnt' : user.set_goal_cnt,
        'invite_code' : user.invite_code,
        'daily_new_limit' : user.daily_new_limit,
        # 온보딩은 폐지 — 구 프론트가 '1' 이 아니면 온보딩 화면으로 보내므로 누구에게나 '1'(완료)을 내린다.
        'onboarding_ver' : '1',
        'source_channel' : user.source_channel,
        'learning_goal' : user.learning_goal,
        # 현재 학습 언어('en'|'ja') — 사전·단어장·학습·통계 조회 기준
        'learning_lang' : user.learning_lang or 'en',
        # 가입일(KST 'YYYY-MM-DD') — 홈 인사말이 가입 당일엔 작별 인사 대신 환영 문구를 쓰는 데 쓴다(이슈 #25).
        # created_at 은 datetime.utcnow 로 저장된 naive UTC 다.
        'created_date': (
            user.created_at.replace(tzinfo=timezone.utc).astimezone(KST).strftime('%Y-%m-%d')
            if user.created_at else None
        ),
    }
    return jsonify({'code':200, 'data': user_item})


@auth_bp.route('/update_user_info', methods=['PATCH'])
@jwt_required
def update_user_info():
    data = request.json
    
    if not data:
        return jsonify({'code': 400, 'message': '요청 데이터가 없습니다.'}), 400

    user_id = UUID(g.user_id)  # 문자열을 UUID로 변환
    user_item = db.session.query(User).filter(User.id == user_id).first()

    if not user_item:
        return jsonify({'code': 404, 'message': '사용자 정보를 찾을 수 없습니다.'}), 404

    # 변경할 필드만 업데이트
    if 'level_id' in data:
        user_item.level_id = data['level_id']
    if 'username' in data:
        user_item.username = data['username']
    if 'daily_new_limit' in data:
        # 하루 신규 단어 수 — 4~200 정수(이슈 #25 2차 QA 21, 프론트 학습 설정과 같은 범위).
        # 예전 '무제한'(0)은 더 이상 새로 저장하지 않는다(기존 저장값은 그대로 둔다).
        try:
            v = int(data['daily_new_limit'])
        except (TypeError, ValueError):
            return jsonify({'code': 400, 'message': '하루 새 단어 수가 올바르지 않습니다.'}), 400
        if v < DAILY_NEW_LIMIT_MIN or v > DAILY_NEW_LIMIT_MAX:
            return jsonify({'code': 400, 'message': f'하루 새 단어는 {DAILY_NEW_LIMIT_MIN}~{DAILY_NEW_LIMIT_MAX}개로 정할 수 있어요.'}), 400
        user_item.daily_new_limit = v
    if 'learning_lang' in data:
        # 학습 언어 전환 — 지원 언어(config.SUPPORTED_LEARNING_LANGS)만 허용
        from app.utils.dict_lang import normalize_lang
        lang = normalize_lang(data.get('learning_lang'))
        if lang is None:
            return jsonify({'code': 400, 'message': '지원하지 않는 학습 언어입니다.'}), 400
        user_item.learning_lang = lang

    try:
        db.session.commit()
        return jsonify({'code': 200, 'status': 'success', 'learning_lang': user_item.learning_lang or 'en'})
    except Exception as e:
        db.session.rollback()
        return jsonify({'code': 500, 'message': '서버 오류가 발생했습니다.'}), 500


@auth_bp.route('/deduct_gem', methods=['POST'])
@jwt_required
def deduct_gem():

    data = request.json
    print('data:', data)
    if not data:
        return jsonify({'code': 400, 'message': '요청 데이터가 없습니다.'}), 400

    # 차감할 보석 개수 확인
    deduct_amount = data.get('gem_cnt')
    if deduct_amount is None:
        return jsonify({'code': 400, 'message': '차감할 보석 개수가 필요합니다.'}), 400
    
    if not isinstance(deduct_amount, int) or deduct_amount <= 0:
        return jsonify({'code': 400, 'message': '차감할 보석 개수는 양의 정수여야 합니다.'}), 400

    user_id = UUID(g.user_id)

    # bookstore_id가 제공된 경우 Bookstore 정보 조회 (사전 DB 읽기 — 잠금 전에 끝낸다)
    bookstore_id = data.get('bookstore_id')
    description = f'보석 차감: {deduct_amount}개'
    if bookstore_id:
        bookstore_item = db.session.query(Bookstore).filter(Bookstore.id == bookstore_id).first()
        if bookstore_item:
            description = f'단어장 구매: {bookstore_item.name}'

    try:
        result = _deduct_gem_tx(user_id, deduct_amount, description)
    except Exception as e:
        db.session.rollback()
        print(f"###error in deduct_gem: {e}")
        return jsonify({'code': 500, 'message': '서버 오류가 발생했습니다.'}), 500

    if result == 'no_user':
        return jsonify({'code': 404, 'message': '사용자 정보를 찾을 수 없습니다.'}), 404
    if isinstance(result, InsufficientGem):
        return jsonify({
            'code': 400,
            'message': f'보석이 부족합니다. 현재 보유 보석: {result.balance}개, 필요 보석: {deduct_amount}개'
        }), 400

    return jsonify({
        'code': 200,
        'message': f'{deduct_amount}개의 보석이 차감되었습니다.',
        'data': {
            'remaining_gem_cnt': result,
            'deducted_gem_cnt': deduct_amount
        }
    }), 200


@retry_on_deadlock
def _deduct_gem_tx(user_id, deduct_amount, description):
    """보석 차감 — User 잠금 안에서 잔액 검사 + 차감 + 원장, 커밋 한 번.

    반환: 차감 후 잔액(int) / 'no_user' / InsufficientGem(잔액 부족, 아무것도 안 바꿈).
    """
    user = start_user_tx(user_id)
    if user is None:
        db.session.rollback()
        return 'no_user'
    try:
        _, balance = change_gem(user_id, -deduct_amount, GemReason.BOOK_PURCHASE, description,
                                source_type='bookstore', user=user)
    except InsufficientGem as e:
        db.session.rollback()
        return e
    db.session.commit()
    return balance

        
# 초대 코드 유효성 검사
@auth_bp.route('/validate_invite_code', methods=['POST'])
@jwt_required
def validate_invite_code():
    data = request.json
    invite_code = data.get('invite_code')
    user_id = UUID(g.user_id)
    
    if not invite_code:
        return jsonify({'code': 400, 'message': '초대 코드를 입력해주세요.'}), 400

    invite_user = db.session.query(User).filter(User.invite_code == invite_code).first()
    if invite_user is None:
        return jsonify({'code': 404, 'message': '존재하지 않는 초대 코드입니다.'}), 404
    
    if str(user_id) == str(invite_user.id):
        return jsonify({'code': 400, 'message': '자기 자신은 초대할 수 없습니다.'}), 400
        
    return jsonify({'code': 200, 'status': 'success', 'message': '유효한 코드입니다.'})

# 초대자 코드 저장 및 보상 지급
@auth_bp.route('/save_invite_code', methods=['POST'])
@jwt_required
def save_invite_code():
    data = request.json
    invite_code = data.get('invite_code')
    user_id = UUID(g.user_id)
    if not invite_code:
        return jsonify({'code': 400, 'message': '초대 코드를 입력해주세요.'}), 400

    try:
        result = _save_invite_tx(user_id, invite_code)
    except Exception as e:
        db.session.rollback()
        print(f"Error in save_invite_code: {e}")
        return jsonify({'code': 500, 'message': '보상 처리 중 서버 오류가 발생했습니다.'}), 500

    if isinstance(result, tuple):
        code, message = result
        return jsonify({'code': code, 'message': message}), code
    return jsonify({
        'code': 200,
        'status': 'success',
        'data': {
            'my_gem_cnt': result
        }
    })


INVITE_REWARD_GEM = 10


@retry_on_deadlock
def _save_invite_tx(user_id, invite_code):
    """초대 코드 저장 + 양쪽 보석 지급 + 초대왕 업적을 한 트랜잭션으로. 커밋 한 번.

    두 사용자의 User 행을 **id 오름차순**으로 잠근다. A 가 B 의 코드를, B 가 A 의 코드를
    동시에 입력하면 두 트랜잭션이 같은 두 행을 반대 순서로 잡아 교착이 났다. 순서를 고정하면
    한쪽이 기다릴 뿐이다. 중복 입력 검사(invited_by)도 잠금 안에서 한다.

    반환: 본인 잔액(int) 또는 (http 코드, 메시지).
    """
    inviter_id = db.session.query(User.id).filter(User.invite_code == invite_code).scalar()
    if inviter_id is None:
        return 404, '초대한 사용자 정보를 찾을 수 없습니다.'
    if inviter_id == user_id:
        return 400, '자기 자신을 초대할 수 없습니다.'

    # 두 사용자를 잠그는 것이 **새 트랜잭션의 첫 문장**이어야 한다(`db_lock.begin_user_tx`).
    # 위의 초대 코드 조회가 잡은 스냅샷을 그대로 두면, 같은 초대자에게 동시에 들어온 다른 초대의
    # 초대왕 진행을 못 보고 같은 값을 +1 하거나(유실) 다음 레벨 행을 두 번 INSERT(1062)한다.
    begin_user_tx(user_id, inviter_id)
    locked = lock_users_ordered(user_id, inviter_id)
    user, invite_user = locked.get(user_id), locked.get(inviter_id)
    if user is None:
        db.session.rollback()
        return 404, '사용자 정보를 찾을 수 없습니다.'
    if invite_user is None or invite_user.invite_code != invite_code:
        db.session.rollback()
        return 404, '초대한 사용자 정보를 찾을 수 없습니다.'

    # 중복 초대 방지 체크 (이미 초대를 받았는지) — 잠근 뒤의 값으로 판정
    if user.invited_by:
        db.session.rollback()
        return 400, '이미 초대 코드를 입력하셨습니다.'

    user.invited_by = invite_user.id
    db.session.add(InviteMap(inviter_id=invite_user.id, invitee_id=user.id))

    # 1. 초대받은 사람(본인) 보석 지급
    _, my_balance = change_gem(user.id, INVITE_REWARD_GEM, GemReason.REFERRAL, "초대 코드 입력 보상",
                               source_type="referral", user=user)
    # 2. 초대한 사람 보석 지급
    change_gem(invite_user.id, INVITE_REWARD_GEM, GemReason.REFERRAL,
               f"초대 성공 보상 ({user.username or user.name})",
               source_type="referral", source_id=user.id, user=invite_user)

    # 초대왕 업적 업데이트 (초대한 사람의 업적) — 초대한 사람 User 는 이미 잠겨 있다
    update_user_goal('초대왕', user_id=invite_user.id)

    db.session.commit()
    return my_balance


@auth_bp.route('/invites', methods=['GET'])
@jwt_required
def get_invites():
    """내가 초대한 사용자 목록 + 보상 지급 이력 (마이페이지 초대하기 탭).

    응답:
      {
        "code": 200,
        "data": {
          "invite_code": "ABC12",
          "total": 2,
          "invites": [
            {"username": "...", "joined_at": "...", "reward": 10},
            ...
          ]
        }
      }
    """
    user_id = UUID(g.user_id)
    user = db.session.query(User).filter(User.id == user_id).first()
    if not user:
        return jsonify({'code': 404, 'message': '사용자 정보를 찾을 수 없습니다.'}), 404

    rows = (
        db.session.query(InviteMap, User)
        .join(User, User.id == InviteMap.invitee_id)
        .filter(InviteMap.inviter_id == user_id)
        .order_by(InviteMap.created_at.desc())
        .all()
    )

    # 초대 성공 보상 이력 (source_id = 피초대자 id)
    reward_by_invitee = {}
    reward_logs = (
        db.session.query(GemLog)
        .filter(
            GemLog.user_id == user_id,
            GemLog.reason == GemReason.REFERRAL,
            GemLog.source_id.isnot(None),
        )
        .all()
    )
    for log in reward_logs:
        reward_by_invitee[log.source_id] = reward_by_invitee.get(log.source_id, 0) + log.amount

    invites = []
    for invite_map, invitee in rows:
        invites.append({
            'username': invitee.username or invitee.name or '알 수 없음',
            'joined_at': invite_map.created_at.isoformat() if invite_map.created_at else None,
            'reward': reward_by_invitee.get(invitee.id, 0),
        })

    return jsonify({
        'code': 200,
        'data': {
            'invite_code': user.invite_code,
            'total': len(invites),
            'invites': invites,
        },
    })


### (회원가입 시) 단어장 선택 레벨링
@auth_bp.route('/level_book_list', methods=['GET'])
def level_voca_list():
    level = request.args.get('level')
    
    if not level:
        return jsonify({'code': 400, 'message': '요청 데이터가 없습니다.'}), 400
    
    # 레벨 매핑 (클라이언트 레벨 -> 서버 폴더명 & AdminVocaBook ID)
    # level=1(초등), 2(중등), 3(고등), 4(대학생)
    LEVEL_MAP = {
        "1": {"folder": "elementary", "id": 10},
        "2": {"folder": "middle", "id": 11},
        "3": {"folder": "high", "id": 12},
        "4": {"folder": "university", "id": 13}
    }
    
    mapping = LEVEL_MAP.get(str(level))
    if not mapping:
        return jsonify({'code': 404, 'message': '해당 레벨의 데이터를 찾을 수 없습니다.'}), 404
    
    try:
        from app.models.models import AdminVocaBook, AdminVocaBookMap, Voca
        from app.utils.dict_lang import use_dict_lang
        from app.services.admin_book_refs import load_admin_book_texts

        # 레벨 단어장(온보딩 소스)은 영어 고정 — 학습 언어가 ja 인 사용자/게스트 ?lang=ja 여도 영어 사전.
        # 뜻/예문 조회(load_admin_book_texts)는 heyvoca_dict(en) 전용이라 반드시 이 블록 안에서 실행.
        with use_dict_lang('en'):
            # AdminVocaBook 정보 조회
            admin_book = AdminVocaBook.query.get(mapping['id'])
            if not admin_book:
                return jsonify({'code': 404, 'message': '해당 레벨의 단어장 정보를 찾을 수 없습니다.'}), 404

            # 해당 단어장에 연결된 단어 리스트 조회
            admin_maps = db.session.query(AdminVocaBookMap, Voca)\
                .join(Voca, AdminVocaBookMap.voca_id == Voca.id)\
                .filter(AdminVocaBookMap.book_id == mapping['id'])\
                .order_by(AdminVocaBookMap.id.asc())\
                .all()

            texts_by_map = load_admin_book_texts([amap.id for amap, _ in admin_maps])

        voca_list = []
        for amap, voca in admin_maps:
            texts = texts_by_map.get(amap.id, {'meanings': [], 'examples': []})
            voca_list.append({
                "origin": voca.word,
                "meanings": texts['meanings'],
                "examples": texts['examples'],
                "voca_id": voca.id
            })
            
        # 프론트엔드 기대 형식에 맞게 데이터 구성
        data = {
            "id": admin_book.id,
            "language": "en",
            "title": admin_book.book_nm,
            "color": {
                "main": "var(--primary-main-500)",
                "sub": "var(--primary-main-200)",
                "background": "var(--primary-main-100)"
            },
            "vocaList": voca_list
        }
        
        return jsonify({
            'code': 200, 
            'data': [data]
        })
        
    except Exception as e:
        print(f"Error in level_voca_list (Full DB): {e}")
        return jsonify({'code': 500, 'message': '서버 오류가 발생했습니다.'}), 500


@auth_bp.route('/login', methods=['POST'])
@limiter.limit("10 per minute")
def login():
    data = request.json
    google_id = data.get('google_id')
    email = data.get('email')
    name = data.get('name')
    if not google_id or not email:
        return jsonify({'msg': 'Missing user info'}), 400

    # DB에서 사용자 조회 또는 생성
    user = User.query.filter_by(google_id=google_id).first()
    if user is None:
        user = User(
            level_id=None,
            email=email,
            google_id=google_id,
            username=DEFAULT_USERNAME,
            name=name or '',
            phone=None,
            last_logged_at=None,
            refresh_token='',
            code='',
            book_cnt=3,
            gem_cnt=0,
            set_goal_cnt=3,
            daily_new_limit=5
        )
        db.session.add(user)
        try:
            db.session.commit()
            grant_signup_gems(user.id)  # dev 전용 가입 축하 보석
        except IntegrityError:
            db.session.rollback()   # 동시 첫 로그인 — google_id/email 유니크가 막은 쪽은 기존 계정으로
            user = (User.query.filter_by(google_id=google_id).first()
                    or User.query.filter_by(email=email).first())
            if user is None:
                return jsonify({'msg': 'User save failed'}), 400

    # JWT 발급
    access_token = generate_access_token(user.id)
    refresh_token = generate_refresh_token(user.id, user.email, user.token_version)

    # 응답 및 refresh_token을 HttpOnly 쿠키로 설정 (보안 강화)
    response = make_response(jsonify({
        'access_token': access_token
    }))
    is_local = os.getenv('FLASK_CONFIG') == 'local'
    response.set_cookie(
        'refresh_token',
        refresh_token,
        httponly=True,  # JavaScript에서 접근 불가 (보안 강화)
        secure=not is_local,  # local이 아니면 HTTPS 사용
        samesite='Lax',
        max_age=60*60*24*90
    )
    return response

# 리프레시 토큰 재발급 엔드포인트
@auth_bp.route('/refresh', methods=['POST'])
@limiter.limit("10 per minute")
def refresh():
    print("=== 토큰 갱신 요청 시작 ===")
    
    # 쿠키에서 refresh_token 가져오기
    refresh_token = request.cookies.get('refresh_token')
    print(f"쿠키에서 가져온 refresh_token: {refresh_token[:20] if refresh_token else None}...")
    
    if not refresh_token:
        print("❌ Refresh token이 쿠키에 없음")
        return jsonify({
            'code': 401,
            'message': 'Refresh token is missing'
        }), 401
    
    # 리프레시 토큰 검증
    user_id = verify_refresh_token(refresh_token)
    print(f"검증된 user_id: {user_id}")

    if not user_id:
        print("❌ Refresh token 검증 실패")
        return jsonify({
            'code': 401,
            'message': 'Invalid or expired refresh token'
        }), 401

    # 사용자 존재 확인 + 토큰 버전 대조 — 로그아웃(/auth/logout) 시 User.token_version 이
    # 증가하므로, 여기서 불일치하면 옛(로그아웃된) refresh 토큰으로 판단해 401 을 낸다.
    # 'tv' 클레임이 없는 옛 토큰(이 컬럼 도입 이전 발급분)은 0으로 간주 — 배포 전 발급된
    # 토큰을 강제 로그아웃시키지 않기 위함.
    try:
        user = db.session.query(User).filter(User.id == UUID(str(user_id))).first()
    except (ValueError, AttributeError):
        user = None

    if user is None:
        print("❌ Refresh token의 사용자를 찾을 수 없음(탈퇴됨)")
        return jsonify({
            'code': 401,
            'message': 'Invalid or expired refresh token'
        }), 401

    token_tv = get_refresh_token_version(refresh_token) or 0
    if token_tv != (user.token_version or 0):
        print(f"❌ Refresh token 폐기됨(token_version 불일치): token_tv={token_tv}, user_tv={user.token_version}")
        return jsonify({
            'code': 401,
            'message': 'Invalid or expired refresh token'
        }), 401

    # 새로운 액세스 토큰 발급
    new_access_token = generate_access_token(user_id)
    print(f"✅ 새로운 액세스 토큰 발급 성공: {new_access_token[:20]}...")

    # 슬라이딩 만료(회전): refresh token도 새로 발급하고 쿠키 만료를 갱신한다.
    # → 활성 사용자는 refresh가 일어날 때마다 90일 윈도우가 갱신되어 사실상 무한 유지,
    #   90일 이상 미접속(=refresh 미발생)한 사용자만 자연 만료되어 재로그인.
    new_refresh_token = generate_refresh_token(user_id, token_version=user.token_version)
    is_local = os.getenv('FLASK_CONFIG') == 'local'
    response = jsonify({
        'code': 200,
        'access_token': new_access_token
    })
    response.set_cookie(
        'refresh_token',
        new_refresh_token,
        httponly=True,
        secure=not is_local,
        samesite='Lax',
        max_age=60*60*24*90  # 90일
    )
    return response, 200


# 테스트용 엔드포인트 - 토큰 상태 확인
@auth_bp.route('/test/token-status', methods=['GET'])
@jwt_required
def test_token_status():
    """현재 액세스 토큰의 상태를 확인하는 테스트 엔드포인트"""
    import jwt
    from datetime import datetime
    
    # Authorization 헤더에서 토큰 추출
    auth_header = request.headers.get('Authorization')
    token = auth_header.split(" ")[1] if auth_header else None
    
    if not token:
        return jsonify({'error': 'No token provided'}), 400
    
    try:
        # 토큰 디코딩 (검증 없이)
        decoded = jwt.decode(token, options={"verify_signature": False})
        exp_timestamp = decoded.get('exp')
        exp_datetime = datetime.fromtimestamp(exp_timestamp) if exp_timestamp else None
        current_time = datetime.utcnow()
        
        is_expired = exp_datetime < current_time if exp_datetime else True
        
        return jsonify({
            'token': token[:20] + '...',  # 토큰의 일부만 표시
            'user_id': decoded.get('user_id'),
            'expires_at': exp_datetime.isoformat() if exp_datetime else None,
            'current_time': current_time.isoformat(),
            'is_expired': is_expired,
            'time_remaining_seconds': (exp_datetime - current_time).total_seconds() if exp_datetime and not is_expired else 0
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 400


# -------------------
# 회원 탈퇴
# -------------------
@auth_bp.route('/withdraw', methods=['DELETE'])
@jwt_required
# 횟수 제한 없음(2026-12-21) — 본인 토큰으로만 자기 계정을 지우므로 막을 이유가 없고, 삭제·재가입 반복 테스트를 막았다
def withdraw():
    """회원 탈퇴 API - 사용자 관련 데이터 삭제. 결제 기록만 계정 연결을 끊고 보관한다."""
    try:
        if not g.user_id:
            return jsonify({
                'code': 400,
                'message': '사용자 ID가 없습니다.',
                'status': 'error'
            }), 400
        
        user_id = UUID(g.user_id)

        def _delete_all():
            """DB 쪽 탈퇴 전부 — 커밋 한 번. 교착(1213)이면 통째로 다시 돈다(외부 호출 없음).

            잠금: 이 사용자 + 이 사용자가 초대한 사용자들(invited_by 를 NULL 로 바꿀 행)을 **id 순서로,
            트랜잭션 첫 문장으로** 잡는다(`db_lock.begin_user_tx`). 예전에는 자식 행부터 지우고 User 를
            맨 끝에 잠가, User 를 먼저 잡고 자식 행을 기다리는 게임 트랜잭션(정답 반영 등)과 엇갈리거나
            그 사이 새로 생긴 자식 행 때문에 User 삭제가 FK(1451)로 실패했다.
            """
            for _ in range(3):
                invitee_ids = [r[0] for r in db.session.query(User.id)
                               .filter(User.invited_by == user_id).all()]
                begin_user_tx(user_id, *invitee_ids)
                # 잠금 뒤 다시 본다 — 새 초대는 이 사용자의 User 잠금이 있어야 커밋되므로, 여기서 본
                # 집합은 이 트랜잭션이 끝날 때까지 늘지 않는다. 사이에 늘었으면 다시 잡는다.
                latest = {r[0] for r in db.session.query(User.id)
                          .filter(User.invited_by == user_id).all()}
                if latest <= set(invitee_ids):
                    break
            else:
                raise RuntimeError('초대 관계가 계속 바뀌어 탈퇴 잠금을 잡지 못했습니다.')

            # 사용자 존재 확인 (잠근 뒤의 값)
            user = db.session.query(User).filter(User.id == user_id).populate_existing().first()
            if not user:
                db.session.rollback()
                return None

            # Apple revoke에 필요한 값은 User row 삭제 전에 미리 확보해둔다.
            apple_info = (user.apple_id, user.apple_refresh_token)

            # 0. 탈퇴 이벤트 기록(어드민 유저 관리 — 일별 탈퇴 수). 이메일은 원문 대신 해시만 남긴다
            #    (통계 제외 목록과 대조용). 일별 접속 기록은 개인 이력이라 함께 지운다.
            from app.routes.admin_user_stats import record_withdraw_event
            record_withdraw_event(user)

            # 1. UserHasToken 삭제 (FCM 토큰)
            db.session.query(UserHasToken).filter(UserHasToken.user_id == user_id).delete()

            # 2. InviteMap 삭제 (초대 관련 - inviter_id 또는 invitee_id가 해당 user_id인 경우)
            # BinaryUUID 타입을 사용하므로 UUID 객체를 그대로 전달 가능
            db.session.query(InviteMap).filter(
                (InviteMap.inviter_id == user_id) | (InviteMap.invitee_id == user_id)
            ).delete()

            # 2-1. User.invited_by 자기참조 FK 정리 — 이 유저가 초대한 다른 유저들의
            #      invited_by를 NULL로 갱신(관계 해제)한 뒤 유저를 삭제해야 FK 위반이 안 남.
            db.session.query(User).filter(User.invited_by == user_id).update(
                {User.invited_by: None}, synchronize_session=False
            )

            # 2-2. UserCombo 삭제 (콤보 게임 레이어, PK=user_id)
            db.session.query(UserCombo).filter(UserCombo.user_id == user_id).delete()
            # 2-2-1. v2 화면 값(프로필·콤보·선물·헷갈린 단어) — 모두 user.id FK
            db.session.query(UserV2Pref).filter(UserV2Pref.user_id == user_id).delete()
            db.session.query(UserComboLang).filter(UserComboLang.user_id == user_id).delete()
            db.session.query(UserWeekGift).filter(UserWeekGift.user_id == user_id).delete()
            db.session.query(UserConfusedPair).filter(UserConfusedPair.user_id == user_id).delete()
            # 2-2-2. 1.2.0 보상 수령 기록·새 단장 선물(가입 보석 신원 해시는 재가입 방지용으로 남긴다)
            db.session.query(GemRewardClaim).filter(GemRewardClaim.user_id == user_id).delete()
            db.session.query(RelaunchReward).filter(RelaunchReward.user_id == user_id).delete()

            # 2-3. UserVocaGame 삭제 (당근 농장 게임 레이어)
            #      user_voca_id → user_voca.id FK를 가지므로 UserVoca를 삭제하기 전에 먼저 삭제되어야 함
            db.session.query(UserVocaGame).filter(UserVocaGame.user_id == user_id).delete()

            # 3-1. UserVocaBookMap 삭제 (사용자 단어장 내 단어 매핑)
            # UserVocaBook이 삭제되기 전에 먼저 삭제되어야 함 (CASCADE 설정이 없을 수 있으므로 명시적 삭제)
            # UserVocaBookMap은 user_voca_book_id를 외래키로 가짐
            # 따라서 UserVocaBook을 먼저 조회해서 ID 목록을 가져오거나, join delete를 수행해야 함

            # 먼저 사용자의 모든 단어장 ID 조회
            user_voca_book_ids = db.session.query(UserVocaBook.id).filter(UserVocaBook.user_id == user_id).all()
            user_voca_book_ids = [row[0] for row in user_voca_book_ids]

            if user_voca_book_ids:
                # 해당 단어장들에 속한 맵핑 삭제
                db.session.query(UserVocaBookMap).filter(UserVocaBookMap.user_voca_book_id.in_(user_voca_book_ids)).delete(synchronize_session=False)

            # 3-2. UserVoca 삭제 (사용자 단어)
            # UserVoca는 user_id를 외래키로 가짐
            # UserVocaBookMap / UserVocaGame에서 user_voca_id를 참조할 수 있으므로, 위에서 먼저 삭제 후 처리해야 안전
            db.session.query(UserVoca).filter(UserVoca.user_id == user_id).delete()

            # 3-3. UserVocaBook 삭제 (사용자 단어장)
            db.session.query(UserVocaBook).filter(UserVocaBook.user_id == user_id).delete()

            # 4. CheckIn 삭제 (출석 체크)
            db.session.query(CheckIn).filter(CheckIn.user_id == user_id).delete()

            # 5. UserRecentStudy 삭제 (최근 학습)
            db.session.query(UserRecentStudy).filter(UserRecentStudy.user_id == user_id).delete()

            # 6. UserGoals 삭제 (사용자 목표)
            db.session.query(UserGoals).filter(UserGoals.user_id == user_id).delete()

            # 7. Purchase 는 지우지 않는다 — 결제 기록 5년 보관(전자상거래법·개인정보처리방침).
            #    계정 연결만 끊는다. 남는 행의 (transaction_id, platform) 덕분에 같은 영수증을 다른
            #    계정(재가입 포함)이 다시 써도 '이미 처리된 구매'로 막힌다.
            db.session.query(Purchase).filter(Purchase.user_id == user_id).update(
                {Purchase.user_id: None, Purchase.withdrawn_user_id: user_id},
                synchronize_session=False)

            # 8. GemLog — 결제로 생긴 행(지급·환불 회수)은 같은 방식으로 보관, 나머지는 삭제
            db.session.query(GemLog).filter(
                GemLog.user_id == user_id,
                or_(GemLog.reason.in_([GemReason.IAP_PURCHASE, GemReason.REFUND]),
                    GemLog.source_type == 'purchase'),
            ).update({GemLog.user_id: None, GemLog.withdrawn_user_id: user_id},
                     synchronize_session=False)
            db.session.query(GemLog).filter(GemLog.user_id == user_id).delete()

            # 8-1. UserStudyLog / UserStudySession 삭제 (학습 이력)
            #      UserStudySession.user_id는 실제 FK라 삭제 안 하면 500 유발.
            #      UserStudyLog는 파티션 테이블이라 FK는 없지만(session_id 등), 개인정보 정리 차원에서 함께 삭제.
            db.session.query(UserStudyLog).filter(UserStudyLog.user_id == user_id).delete()
            from app.models.models import UserExampleSeen
            db.session.query(UserExampleSeen).filter(UserExampleSeen.user_id == user_id).delete()
            # 학습 중 오류 신고(FK 없음) — 메모가 자유 입력이라 개인정보가 섞일 수 있어 익명화 대신 삭제한다.
            from app.models.models import ContentReport
            db.session.query(ContentReport).filter(ContentReport.user_id == user_id).delete()
            # 고객 문의(FK 없음) — 내용·답변이 자유 입력이라 오류 신고와 똑같이 삭제한다.
            from app.models.models import SupportInquiry
            db.session.query(SupportInquiry).filter(SupportInquiry.user_id == user_id).delete()
            db.session.query(UserStudySession).filter(UserStudySession.user_id == user_id).delete()

            # 8-2. UserQuestionTypeStat 삭제 (문제 유형별 정답률 집계, 실제 FK)
            db.session.query(UserQuestionTypeStat).filter(UserQuestionTypeStat.user_id == user_id).delete()
            # 사용자 수준(θ, FK 없음 — 이슈 #16)
            from app.models.models import UserSkillProfile
            db.session.query(UserSkillProfile).filter(UserSkillProfile.user_id == user_id).delete()

            # 8-3. UserOnboardingMission 삭제 (온보딩 미션 완료 기록, user.id 참조 FK)
            #      이걸 안 지우면 User 삭제 시 FK 제약 위반(1451)으로 탈퇴가 실패한다.
            db.session.query(UserOnboardingMission).filter(UserOnboardingMission.user_id == user_id).delete()

            # 8-3-1. UserScriptProgress 삭제 (글자 밭 문자 숙달, user.id 참조 실제 FK)
            db.session.query(UserScriptProgress).filter(UserScriptProgress.user_id == user_id).delete()

            # 8-4. 당근 농장 / 스트릭 레이어 삭제.
            #      전부 user.id를 참조하는 실제 FK라 하나라도 남으면 User 삭제가 1451로 실패한다.
            #      (기능이 나중에 추가되면서 이 블록이 누락돼 실제로 탈퇴가 500 나던 구간)
            #      UserFarmItemLog는 지급/차감 이력이라 UserFarmItem보다 먼저 지운다.
            db.session.query(UserFarmItemLog).filter(UserFarmItemLog.user_id == user_id).delete()
            db.session.query(UserFarmItem).filter(UserFarmItem.user_id == user_id).delete()
            db.session.query(FarmEventLog).filter(FarmEventLog.user_id == user_id).delete()
            db.session.query(UserFarmSetting).filter(UserFarmSetting.user_id == user_id).delete()
            db.session.query(UserFarmMigration).filter(UserFarmMigration.user_id == user_id).delete()
            db.session.query(UserComebackMission).filter(UserComebackMission.user_id == user_id).delete()
            db.session.query(UserStreak).filter(UserStreak.user_id == user_id).delete()
            # 실험실 농장 꾸미기(2026-11) 테이블 — 빠져 있어 실험실을 열어 본 계정은 user 삭제가 FK(1451)로 막혔다
            from app.models.models import UserFarmLayout, UserFarmInventory
            db.session.query(UserFarmLayout).filter(UserFarmLayout.user_id == user_id).delete()
            db.session.query(UserFarmInventory).filter(UserFarmInventory.user_id == user_id).delete()
            # 안전망 — 위 목록에 없는(나중에 추가될) user.id 외래키 테이블도 남은 행을 지운다
            for _t in reversed(db.Model.metadata.sorted_tables):  # 자식 테이블부터
                if _t.name == 'user':
                    continue
                for _fk in _t.foreign_keys:
                    if _fk.column.table.name == 'user' and _fk.column.name == 'id':
                        db.session.execute(_t.delete().where(_fk.parent == user_id))

            # 9. User 삭제 (사용자 자체)
            db.session.delete(user)

            # 모든 변경사항 커밋
            db.session.commit()
            return apple_info

        # 트랜잭션 시작 - 모든 삭제 작업을 하나의 트랜잭션으로 처리
        try:
            apple_info = retry_on_deadlock(_delete_all)()
            if apple_info is None:
                return jsonify({
                    'code': 404,
                    'message': '사용자를 찾을 수 없습니다.',
                    'status': 'error'
                }), 404
            apple_id, apple_refresh_token = apple_info

            # 10. Apple Sign In revoke — DB 트랜잭션과 분리된 외부 API 호출.
            #     이미 회원 탈퇴(커밋)는 완료된 상태이므로 revoke 실패가 탈퇴 자체를 막지 않는다.
            if apple_id:
                try:
                    _revoke_apple_refresh_token(apple_refresh_token)
                except Exception as revoke_err:
                    print(f"[Apple SignIn] 탈퇴 후 revoke 처리 중 예외(무시): {revoke_err}")

            # 응답 생성 및 refresh_token 쿠키 제거
            response = make_response(jsonify({
                'code': 200,
                'message': '회원 탈퇴가 성공적으로 완료되었습니다.',
                'status': 'success'
            }), 200)

            # refresh_token 쿠키 제거
            is_local = os.getenv('FLASK_CONFIG') == 'local'
            response.set_cookie(
                'refresh_token',
                '',
                httponly=True,
                secure=not is_local,
                samesite='Lax',
                max_age=0  # 즉시 만료
            )

            return response

        except Exception as e:
            # 에러 발생 시 롤백
            db.session.rollback()
            print(f"회원 탈퇴 처리 중 오류 발생: {e}")
            import traceback
            traceback.print_exc()
            return jsonify({
                'code': 500,
                'message': '회원 탈퇴 처리 중 오류가 발생했습니다.',
                'status': 'error'
            }), 500
        
    except Exception as e:
        db.session.rollback()
        import traceback
        traceback.print_exc()
        return jsonify({
            'code': 500,
            'message': '회원 탈퇴 처리 중 오류가 발생했습니다.',
            'status': 'error'
        }), 500


