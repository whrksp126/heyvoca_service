import os
from flask import Flask, request, g
from config import DevelopmentConfig, ProductionConfig, LocalConfig, FRONT_END_URL
from flask_sqlalchemy import SQLAlchemy
from flask_login import LoginManager
from sqlalchemy.ext.declarative import declarative_base
from contextlib import contextmanager
from sqlalchemy.orm import sessionmaker
from sqlalchemy import create_engine, text
from flask_cors import CORS
from flask_caching import Cache
try:
    from flask_limiter import Limiter
    from flask_limiter.util import get_remote_address
    _limiter_available = True
except ImportError:
    _limiter_available = False
import json
import re

from app.login_manager import load_user, unauthorized_callback
from werkzeug.middleware.proxy_fix import ProxyFix

# Sentry 초기화 (prod 환경에서 SENTRY_DSN 환경변수가 있을 때만 활성화)
# sentry-sdk가 아직 미설치인 환경에서도 앱 기동이 실패하지 않도록 try-except 처리
try:
    import sentry_sdk
    from sentry_sdk.integrations.flask import FlaskIntegration as _FlaskIntegration
    _sentry_dsn = os.getenv('SENTRY_DSN')
    _flask_config_env = os.getenv('FLASK_CONFIG', '')
    if _sentry_dsn and _flask_config_env in ('production', 'staging'):
        sentry_sdk.init(
            dsn=_sentry_dsn,
            environment=_flask_config_env,
            integrations=[_FlaskIntegration()],
            traces_sample_rate=0.1,
            send_default_pii=False,
        )
except ImportError:
    pass

# 로컬 테스트 전용
env_file = os.environ.get('FLASK_ENV_FILE')
if env_file == 'local':
  os.environ['OAUTHLIB_INSECURE_TRANSPORT'] = '1'


from flask_sqlalchemy import SignallingSession as _SignallingSession
from sqlalchemy import orm as _orm


# ── 사전 언어 라우팅 (INTEGRATION_SPEC 3절) ─────────────────────────────
# dict 엔진(heyvoca_dict)과 풀을 공유하는 "schema 번역" 엔진을 엔진 객체별로 캐시.
# execution_options() 는 OptionEngine 을 만들어 같은 pool 을 쓰므로 커넥션이 늘지 않는다.
_JA_DICT_ENGINES = {}


def _ja_dict_engine(dict_engine, schema_ja):
    key = (dict_engine, schema_ja)
    eng = _JA_DICT_ENGINES.get(key)
    if eng is None:
        eng = dict_engine.execution_options(schema_translate_map={None: schema_ja})
        _JA_DICT_ENGINES[key] = eng
    return eng


class RoutingSession(_SignallingSession):
    """dict bind 쿼리를 g.dict_lang 에 따라 heyvoca_dict / heyvoca_dict_ja 로 보낸다.

    mapper 가 없는 원시 text() 는 기존처럼 기본(사용자 DB) 엔진 — schema 는
    app.utils.dict_lang.dict_schema() 로 명시할 것.
    """

    def get_bind(self, mapper=None, clause=None, **kw):
        # SA 1.4 scoped_session 프록시는 bind=/_sa_skip_events= 등을 더 넘긴다 —
        # 부모(Flask-SQLAlchemy 2.5.1)는 (mapper, clause)만 받으므로 흡수한다.
        bind = super().get_bind(mapper, clause)
        # mapper 경로(ORM)든 mapper 없는 Core 문(select(Table.__table__), union 등 —
        # 부모가 clause 의 테이블로 binds 를 찾아 dict 엔진을 돌려줌)이든,
        # 결과가 dict 엔진이면 ja 일 때 번역 엔진으로 치환한다.
        try:
            from flask_sqlalchemy import get_state
            dict_engine = get_state(self.app).db.get_engine(self.app, bind='dict')
        except Exception:
            return bind
        if bind is not dict_engine:
            return bind
        from app.utils.dict_lang import get_dict_lang
        if get_dict_lang() != 'ja':
            return bind
        schema_ja = self.app.config.get('DICT_SCHEMA_JA', 'heyvoca_dict_ja')
        return _ja_dict_engine(bind, schema_ja)


class RoutingSQLAlchemy(SQLAlchemy):
    def create_session(self, options):
        options = dict(options)
        options.pop('class_', None)
        options.pop('db', None)
        return _orm.sessionmaker(class_=RoutingSession, db=self, **options)


db = RoutingSQLAlchemy()
login_manager = LoginManager()
cache = Cache()


if _limiter_available:
    def _rate_limit_key():
        """인증된 사용자면 user_id, 아니면 IP 기반으로 rate limit 키 결정.

        Cloudflare → nginx → backend 체인이라 request.remote_addr은 매번 다른
        Cloudflare edge IP가 됨. CF-Connecting-IP/X-Forwarded-For 첫 항목이
        진짜 클라이언트 IP.
        """
        user_id = getattr(g, 'user_id', None)
        if user_id:
            return f'user:{user_id}'
        cf_ip = request.headers.get('CF-Connecting-IP')
        if cf_ip:
            return cf_ip
        xff = request.headers.get('X-Forwarded-For', '').strip()
        if xff:
            return xff.split(',')[0].strip()
        return get_remote_address()

    limiter = Limiter(
        key_func=_rate_limit_key,
        default_limits=['60 per minute'],
        # storage_uri는 create_app()에서 app.config['RATELIMIT_STORAGE_URL']로 설정
    )
else:
    # Flask-Limiter 미설치 시 no-op 더미 객체
    class _NoopLimiter:
        def init_app(self, app):
            pass
        def limit(self, *args, **kwargs):
            def decorator(f):
                return f
            return decorator
        def exempt(self, f):
            return f
    limiter = _NoopLimiter()

def create_app():
  app = Flask(__name__, static_folder='static', static_url_path='')

  flask_config = os.environ.get('FLASK_CONFIG', 'development')

  # CORS origins 리스트 구성
  cors_origins = [
      "https://heyvoca-front.ghmate.com",
      "https://dev-heyvoca-front.ghmate.com",
      "https://heyvoca.ghmate.com",
      "http://localhost:3000",
      "http://10.0.2.2:3000",
      "http://localhost:4321",
  ]

  # local / dev 환경에서만 localhost 임의 포트 허용. 광역 사설망 대역(192.168/8, 10/8)은
  # 제거 — 특정 LAN IP는 아래 FRONT_END_URL(local-setup이 현재 IP로 설정)로 정확히 커버됨.
  if flask_config in ('local', 'development'):
      cors_origins += [
          re.compile(r"^http://localhost:\d+$"),
          re.compile(r"^http://127\.0\.0\.1:\d+$"),
      ]

  # .env의 FRONT_END_URL이 있으면 추가
  if FRONT_END_URL:
      cors_origins.append(FRONT_END_URL)

  CORS(app, origins=cors_origins, supports_credentials=True)

  
  config_class = os.environ.get('FLASK_CONFIG') or 'development'
  if config_class == 'production':
    app.config.from_object(ProductionConfig)
  elif config_class == 'local':
    app.config.from_object(LocalConfig)
  elif config_class == 'staging':
    # stg 환경 폐지(2026-09-22). StagingConfig는 제거됐고, 어딘가 남은 레거시
    # FLASK_CONFIG=staging 값이 기동을 막지 않도록 안전한 쪽(운영과 동일한 보수
    # 설정)으로 fallback한다. DevelopmentConfig(DEBUG=True)로 새면 더 위험하다.
    app.config.from_object(ProductionConfig)
  else:
    app.config.from_object(DevelopmentConfig)

  # 시크릿 fail-fast — prod/staging에서 JWT 시크릿이 비어 있으면 위조 가능한 약한 키로
  # 기동되는 것을 막기 위해 즉시 중단. 전 환경 .env에 키 존재 확인됨(정상 배포엔 무영향).
  # local/dev는 개발 편의상 검사 제외.
  if config_class in ('production', 'staging'):
    _missing_secrets = [k for k in ('SECRET_KEY', 'ACCESS_SECRET', 'REFRESH_SECRET')
                        if not app.config.get(k)]
    if _missing_secrets:
      raise RuntimeError(
          f"필수 시크릿 환경변수 누락: {_missing_secrets} — '{config_class}' 기동 중단. "
          f".env에 해당 키를 설정하세요."
      )

  app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1)

  app.config['JSON_AS_ASCII'] = False

  # 요청 본문 크기 백스톱 — 거대 페이로드를 프레임워크 레벨에서 차단(413).
  # 단어장 업로드(≤5MB)·OCR JSON 등 실사용보다 충분히 큰 32MB. nginx(300m)보다 타이트.
  app.config['MAX_CONTENT_LENGTH'] = 32 * 1024 * 1024

  # Redis 캐시 설정
  _redis_host = os.getenv('REDIS_HOST', 'redis')
  _redis_port = int(os.getenv('REDIS_PORT', 6379))
  app.config['CACHE_TYPE'] = 'redis'
  app.config['CACHE_REDIS_HOST'] = _redis_host
  app.config['CACHE_REDIS_PORT'] = _redis_port
  app.config['CACHE_REDIS_DB'] = 0

  # Rate limiter — Redis DB 1 사용 (캐시 DB 0과 분리)
  # Flask-Limiter 3.x config key는 RATELIMIT_STORAGE_URL (URI 아님)
  app.config['RATELIMIT_STORAGE_URL'] = f'redis://{_redis_host}:{_redis_port}/1'

  # 추가적인 초기화 코드 (블루프린트 등록 등)
  db.init_app(app)
  from flask_migrate import Migrate as _Migrate
  _Migrate(app, db)
  login_manager.init_app(app)
  cache.init_app(app)
  limiter.init_app(app)
  # 운영 알림(CodingPT) — 처리 안 된 예외 알림 + 일별 5xx 카운터. CODINGPT_WEBHOOK_URL 없으면 전송 생략.
  from app.services.codingpt_notify import init_app as _init_codingpt_notify
  _init_codingpt_notify(app)
  # login_manager.login_view = "main_login.html"

  # 사전 언어 기본값 — 비인증은 ?lang= / X-Dict-Lang, Bearer 가 유효하면 user.learning_lang.
  # 인증 라우트는 jwt_required 가 다시 확정한다(app/utils/dict_lang.py).
  from app.utils.dict_lang import init_request_dict_lang
  app.before_request(init_request_dict_lang)
  # 1.2.0 새 보석 경제를 쓰는 요청인지(새 앱·/v2·출시 스위치) — services/economy.py
  from app.services.economy import mark_request as _mark_economy
  app.before_request(_mark_economy)
  # 일별 접속 기록(어드민 유저 관리 통계) — 사전 언어 훅 뒤에 둬서 그 훅이 푼 user_id 를 재사용한다.
  from app.utils.activity import record_user_activity
  app.before_request(record_user_activity)

  login_manager.user_loader(load_user)
  login_manager.unauthorized_handler(unauthorized_callback)

  # # 모든 모델 클래스들을 한번에 import
  from app.models import models
  from app.routes.health import health_bp
  from app.routes.auth import auth_bp
  from app.routes.search import search_bp
  from app.routes.tts import tts_bp
  from app.routes.fcm import fcm_bp
  from app.routes.drive import drive_bp
  from app.routes.mainpage import mainpage_bp
  from app.routes.version import version_bp
  from app.routes.ota import ota_bp
  from app.routes.user_voca_book import user_voca_book_bp
  from app.routes.purchase import purchase_bp
  from app.routes.ocr import ocr_bp
  from app.routes.voca_indexs import voca_indexs_bp
  from app.routes.voca_books import voca_books_bp
  from app.routes.study import study_bp
  from app.routes.lab import lab_bp
  from app.routes.study_insights import insights_bp
  from app.routes.game import game_bp
  from app.routes.farm import farm_bp
  from app.routes.farm_lab import farm_lab_bp
  from app.routes.script import script_bp
  from app.routes.admin import admin_bp
  from app.routes.admin_voca_books import admin_voca_books_bp
  from app.routes import admin_dashboard  # noqa: F401  (admin_bp에 라우트 등록 — Blueprint 별도 없음. `import app.routes...`는 함수 내 지역변수 app(Flask)을 모듈로 가려 register_blueprint 깨짐)
  from app.routes import dict_admin  # noqa: F401  (사전 동기화 — admin_bp에 /dict/* 라우트 등록)
  from app.routes import admin_daily_report  # noqa: F401  (일별 실사용자 리포트 — admin_bp에 /report/* 라우트 등록)
  from app.routes import admin_user_stats  # noqa: F401  (admin_bp에 /user-stats/* 등록 — 어드민 유저 관리)
  from app.routes import admin_support  # noqa: F401  (고객 문의 — admin_bp에 /support/* 등록)
  from app.routes.onboarding_legacy import onboarding_legacy_bp  # 예전 웹용 /onboarding 대체 응답
  from app.routes.content_report import report_bp  # 오류 신고 — /report + admin_bp에 /reports/* 등록

  app.register_blueprint(health_bp)
  app.register_blueprint(auth_bp)
  app.register_blueprint(search_bp)
  app.register_blueprint(tts_bp)
  app.register_blueprint(fcm_bp)
  app.register_blueprint(drive_bp)
  app.register_blueprint(mainpage_bp)
  app.register_blueprint(version_bp)
  app.register_blueprint(ota_bp)
  app.register_blueprint(user_voca_book_bp)
  app.register_blueprint(purchase_bp)
  app.register_blueprint(ocr_bp)
  app.register_blueprint(voca_indexs_bp)
  app.register_blueprint(voca_books_bp)
  app.register_blueprint(study_bp)
  app.register_blueprint(lab_bp)
  app.register_blueprint(insights_bp)
  app.register_blueprint(game_bp)
  app.register_blueprint(farm_bp)
  app.register_blueprint(farm_lab_bp)
  app.register_blueprint(script_bp)
  app.register_blueprint(report_bp)
  app.register_blueprint(onboarding_legacy_bp)
  app.register_blueprint(admin_bp)
  app.register_blueprint(admin_voca_books_bp)
  from app.routes.v2 import v2_bp
  app.register_blueprint(v2_bp)

  # FCM 스케줄러 시작
  if os.environ.get('DISABLE_SCHEDULER') != '1':
    from app.routes.fcm import create_scheduler
    create_scheduler(app)

  return app
