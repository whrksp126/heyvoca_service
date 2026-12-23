from app import db

from sqlalchemy import ForeignKey, Enum, UniqueConstraint, Index, PrimaryKeyConstraint, CheckConstraint
from sqlalchemy.schema import Column
from sqlalchemy.types import String, Integer, Date, DateTime, Boolean, Text, BigInteger, Date, TEXT, Float, JSON

from sqlalchemy.dialects.mysql import BINARY, LONGTEXT, TINYINT, SMALLINT
from sqlalchemy.types import TypeDecorator
from sqlalchemy.orm import relationship, deferred

from uuid import uuid4, UUID
from datetime import datetime, timedelta
import enum


### enum ###
class RecentStudyType(enum.Enum):
    TEST = "test"      # 학습
    EXAM = "exam"      # 시험
    TODAY = "today"    # 오늘의 학습
    QUICK = "quick"    # 빠른 복습
### enum ###

class BinaryUUID(TypeDecorator):
    impl = BINARY(16)
    cache_ok = True  # 캐시 키 사용을 허용하여 경고 제거

    def process_bind_param(self, value, dialect=None):
        if not value:
            return None
        if isinstance(value, UUID):
            return value.bytes
        elif isinstance(value, bytes):
            if len(value) == 16:
                return value
            raise ValueError('bytes value must be exactly 16 bytes for UUID')
        else:
            raise ValueError('value {} is not a valid UUID or bytes'.format(value))

    def process_result_value(self, value, dialect=None):
        if not value:
            return None
        else:
            return UUID(bytes=value)


class Level(db.Model):
    __tablename__ = 'level'
    id = Column(Integer, primary_key=True, nullable=False)
    level = Column(Integer, nullable=False)
    level_name = Column(String(36), nullable=False)
    level_description = Column(String(256), nullable=False)
    
    def __init__(self, level, level_name, level_description):
        self.level = level
        self.level_name = level_name
        self.level_description = level_description


class User(db.Model):
    __tablename__ = 'user'
    __table_args__ = (
        # Apple 로그인은 apple_id 로 계정을 찾는다 — 같은 sub 계정이 둘이면 로그인 대상이 비결정적(NULL 은 여럿 허용).
        UniqueConstraint('apple_id', name='uq_user_apple_id'),
    )
    id = Column(BinaryUUID, primary_key=True, default=uuid4)
    level_id = Column(Integer, ForeignKey('level.id'), nullable=True)
    email = Column(String(128), nullable=False) 
    google_id = Column(String(128), nullable=True)
    apple_id = Column(String(128), nullable=True) # Apple 고유 ID 추가
    # Sign in with Apple refresh_token (authorizationCode 교환으로 최초 로그인 시에만 발급됨).
    # 회원 탈퇴 시 이 토큰으로 https://appleid.apple.com/auth/revoke 호출.
    apple_refresh_token = Column(String(512), nullable=True)
    name = Column(String(32), nullable=False)
    username = Column(String(36), nullable=True, default=None)
    phone = Column(String(16), nullable=True)
    code = Column(String(36), nullable=False)
    xp = Column(Integer, nullable=False, default=0)
    book_cnt = Column(Integer, nullable=False, default=3)
    gem_cnt = Column(Integer, nullable=False, default=0)
    set_goal_cnt = Column(Integer, nullable=False, default=3)
    refresh_token = Column(String(512), nullable=True)
    invite_code = Column(String(36), nullable=True, default=None)
    invited_by = Column(BinaryUUID, ForeignKey('user.id'), nullable=True, default=None)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    last_logged_at = Column(DateTime, nullable=True, default=None)
    # 사용자 TTS voice 설정. JSON 문자열 {언어: voice_short_name} 예: {"en":"en-GB-RyanNeural","ko":"ko-KR-InJoonNeural"}
    # 미설정(None)이면 언어별 기본 voice 사용. 빈 언어 키도 기본 fallback.
    tts_voices = Column(Text, nullable=True, default=None)
    # 하루에 새로 소개할 신규 단어 상한 (AI 추천 한정). 0 이하면 무제한. 기본 20.
    daily_new_limit = Column(Integer, nullable=False, default=20, server_default='20')
    # 당근 농장 부활템 보유 수 (죽은 단어 1개 부활 = 1개 소모). 보석 1개=5개 구매.
    revive_item_cnt = Column(Integer, nullable=False, default=0, server_default='0')
    # 온보딩 — 유입 경로 / 학습 목표 (맞춤 설정 수집값)
    source_channel = Column(String(50), nullable=True, default=None)
    learning_goal  = Column(String(50), nullable=True, default=None)
    # 온보딩 버전: NULL=기존 사용자(전 기능 해금), '1'=신규(세션 수 기반 점진 해금)
    onboarding_ver = Column(String(20), nullable=True, default=None)
    # 실험실 — '채팅으로 학습' 기능 ON/OFF. 알림 발송 대상 판정 + 채팅 진입 게이트.
    chat_study_enabled = Column(Boolean, nullable=False, default=False, server_default='0')
    # 현재 학습 언어('en'|'ja', config.SUPPORTED_LEARNING_LANGS). 인증 요청의 사전 라우팅 기준(g.dict_lang).
    learning_lang = Column(String(8), nullable=False, default='en', server_default='en')
    # 실험실 — '다른 언어 학습하기(베타)' 노출 게이트. 백엔드 라우팅은 이 값과 무관하게 learning_lang 을 따른다.
    multi_lang_enabled = Column(Boolean, nullable=False, default=False, server_default='0')
    # 실험실 — '먼저 떠올려 보기'(문제 보기 전 정답을 먼저 떠올리는 단계) 노출 게이트.
    recall_first_enabled = Column(Boolean, nullable=False, default=False, server_default='0')
    # 실험실 '내 농장 꾸미기' — 홈을 꾸밀 수 있는 농장으로 교체. 기본 off.
    farm_home_enabled = Column(Boolean, nullable=False, default=False, server_default='0')
    # refresh 토큰 폐기(강제 로그아웃) 버전. 로그아웃 시 +1. refresh 토큰의 'tv' 클레임과
    # 대조해 불일치면 401 — 로그아웃 뒤에도 옛 refresh 토큰으로 계속 갱신되는 것을 막는다.
    # tv 클레임이 없는 옛 토큰(이 컬럼 도입 이전 발급분)은 0으로 간주해 강제 로그아웃되지 않게 한다.
    token_version = Column(Integer, nullable=False, default=0, server_default='0')

    def __init__(self, level_id, email, google_id, username, name, phone,
                last_logged_at, refresh_token, code,
                 book_cnt, gem_cnt, set_goal_cnt, apple_id=None, daily_new_limit=None):
        self.level_id = level_id
        if daily_new_limit is not None:
            self.daily_new_limit = daily_new_limit
        self.email = email
        self.google_id = google_id
        self.apple_id = apple_id
        self.username = username
        self.name = name
        self.phone = phone
        self.refresh_token = refresh_token
        self.code = code
        self.book_cnt = book_cnt
        self.gem_cnt = gem_cnt
        self.set_goal_cnt = set_goal_cnt
        self.invite_code = uuid4().hex[:8].upper()
        self.last_logged_at = last_logged_at

    
    def is_active(self):
        return True
    
    def get_id(self):
        return self.id
    
    def is_authenticated(self):
        return True


class UserHasToken(db.Model):
    __tablename__ = 'user_has_token'
    user_id = Column(BinaryUUID, ForeignKey('user.id'), primary_key=True, nullable=False)
    token = Column(String(256), primary_key=True, nullable=False)
    is_message_allowed = Column(Boolean, nullable=False, default=True)
    is_marketing_allowed = Column(Boolean, nullable=False, default=False)

    def __init__(self, user_id, token, is_message_allowed=True, is_marketing_allowed=False):
        self.user_id = user_id
        self.token = token
        self.is_message_allowed = is_message_allowed
        self.is_marketing_allowed = is_marketing_allowed


class InviteMap(db.Model):
    __tablename__ = "invite_map"
    __table_args__ = (
        PrimaryKeyConstraint("inviter_id", "invitee_id", name="pk_invite_map"),
        # 한 사람은 한 번만 초대받는다(User.invited_by 와 같은 규칙).
        UniqueConstraint("invitee_id", name="uq_invite_map_invitee"),
    )

    inviter_id = Column(BinaryUUID, ForeignKey("user.id"), nullable=False, comment="초대한 사람 (추천인)")
    invitee_id = Column(BinaryUUID, ForeignKey("user.id"), nullable=False, comment="초대받은 사람 (피추천인)")
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)

    def __init__(self, inviter_id, invitee_id):
        self.inviter_id = inviter_id
        self.invitee_id = invitee_id


##############
# 기본 테이블 #
##############

# 단어장
class VocaBook(db.Model):
    __tablename__ = 'voca_book'
    __bind_key__ = 'dict'
    id = Column(Integer, primary_key=True)
    book_nm = Column(String(255), nullable=False)
    language = Column(String(50), nullable=False)
    source = Column(String(100), nullable=False)
    category = Column(String(100), nullable=True)
    username = Column(String(100), nullable=True)
    word_count = Column(Integer, nullable=True)
    updated_at = Column(DateTime, nullable=True)

    # 관계 정의
    voca_books = relationship("VocaBookMap", back_populates="voca_book")


# 단어 클래스 수정본
class Voca(db.Model):
    __tablename__ = 'voca'
    __bind_key__ = 'dict'
    id = Column(Integer, primary_key=True)
    word = Column(String(255), nullable=False, index=True)
    pronunciation = Column(String(100), nullable=True)
    verb_forms = Column(Text, nullable=True)
    # 운영 DB에 존재하던 컬럼 — 단어 난이도(0~10) + 활성 여부
    level = Column(String(50), nullable=True)
    is_active = Column(Boolean, nullable=True, default=True)

    # 관계 정의
    voca_books = relationship("VocaBookMap", back_populates="voca")
    voca_meanings = relationship("VocaMeaningMap", back_populates="voca")
    voca_examples = relationship("VocaExampleMap", back_populates="voca")
    label = relationship("VocaLabel", back_populates="voca", uselist=False,
                         cascade="all, delete-orphan")
    # 일한 확장(1:1). heyvoca_dict_ja 에만 테이블이 있으므로 g.dict_lang=='ja' 일 때만 접근할 것.
    ja = relationship("VocaJa", uselist=False, viewonly=True,
                      primaryjoin="Voca.id == foreign(VocaJa.voca_id)")

    def __init__(self, word, pronunciation=None):
        self.word = word
        self.pronunciation = pronunciation

    def __repr__(self):
        return f"<Voca(word='{self.word}', pronunciation='{self.pronunciation}')>"


# 단어 라벨 — 외부 표준 데이터로 산출한 난이도/빈도/품사 (scripts/label_voca.py가 채움)
#
# voca 본체를 비대하게 만들지 않으려고 1:1 별도 테이블로 분리했다.
# 소스는 전부 무료·상업 사용 가능:
#   CEFR-J(TUFS) + Octanove(CC BY-SA) / wordfreq / spaCy / WordNet
class VocaLabel(db.Model):
    __tablename__ = 'voca_label'
    __bind_key__ = 'dict'

    voca_id = Column(Integer, ForeignKey('voca.id', ondelete='CASCADE'), primary_key=True)

    # 난이도. cefr는 앱이 그대로 쓰는 최종값이고, 어디서 왔는지는 cefr_source로 구분한다.
    #   cefrj/octanove = 워드리스트 검증값(신뢰 높음)
    #   freq-est       = 워드리스트에 없어 빈도로 추정한 값
    # 워드리스트가 8,827개뿐이라 5만 단어를 다 못 덮는다(검증 매칭 26%).
    # 다만 CEFR 등급별 평균 빈도가 A1 5.01 → C2 2.81로 단조 감소해,
    # 빈도로 등급을 추정해도 난이도 순서가 유지된다.
    cefr = Column(String(2), nullable=True, index=True)          # A1~C2
    cefr_source = Column(String(16), nullable=True)              # cefrj|octanove|freq-est

    # 사용빈도 Zipf (약 1~7, 클수록 흔한 단어). 다단어 표현은 구성 단어 중 최솟값.
    freq_zipf = Column(Float, nullable=True, index=True)

    pos = Column(String(16), nullable=True)          # spaCy 주 품사 (NOUN/VERB/ADJ…)
    pos_wordnet = Column(String(16), nullable=True)  # WordNet 품사 — spaCy와 교차검증용
    lemma = Column(String(255), nullable=True, index=True)  # 원형. 활용형 중복 병합에 사용
    sense_count = Column(Integer, nullable=True)     # WordNet 뜻 개수(다의어일수록 큼)

    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow,
                        onupdate=datetime.utcnow)

    voca = relationship("Voca", back_populates="label")

    def __repr__(self):
        return f"<VocaLabel(voca_id={self.voca_id}, cefr='{self.cefr}', zipf={self.freq_zipf})>"
# 단어 뜻
class VocaMeaning(db.Model):
    __tablename__ = 'voca_meaning'
    __bind_key__ = 'dict'
    __table_args__ = (
        CheckConstraint(
            "pos IS NULL OR pos IN ('NOUN','VERB','ADJ','ADV','PRON','DET','ADP',"
            "'CCONJ','SCONJ','NUM','INTJ','PART','AUX','PROPN','X')",
            name='ck_voca_meaning_pos',
        ),
    )
    id = Column(Integer, primary_key=True)
    meaning = Column(String(255), nullable=False)
    pos = Column(String(16), nullable=True, index=True)  # 한국어 뜻풀이 기준 UD 품사

    # 관계 정의
    voca_meanings = relationship("VocaMeaningMap", back_populates="meaning")
    # 유사/동일 개념 그룹 매핑(N:M) — 뜻 하나가 여러 판정 그룹에 속할 수 있다.
    # 조회 전용(viewonly). 실제 로딩은 app/services/meaning_concept.py에서 배치 쿼리로 처리.
    concepts = relationship("VocaMeaningConcept", viewonly=True)
    # 일한 확장(1:1, ja 사전 전용)
    ja = relationship("VocaMeaningJa", uselist=False, viewonly=True,
                      primaryjoin="VocaMeaning.id == foreign(VocaMeaningJa.meaning_id)")


# 단어뜻-유사개념그룹 매핑. concept_id를 하나라도 공유하면 "뜻이 겹친다"로 판정한다
# (예: achieve '이루다' / attain '이루다' / accomplish '달성하다').
# 판정 단위 그룹을 그대로 저장 — 전이적 합치기로 인한 거대 그룹 생성을 막기 위해
# voca_meaning.concept_id(1:1) 대신 N:M 매핑 테이블로 관리한다.
class VocaMeaningConcept(db.Model):
    __tablename__ = 'voca_meaning_concept'
    __bind_key__ = 'dict'
    meaning_id = Column(Integer, ForeignKey('voca_meaning.id', ondelete='CASCADE', onupdate='NO ACTION'), primary_key=True)
    concept_id = Column(Integer, primary_key=True, index=True)


# 단어 예문
class VocaExample(db.Model):
    __tablename__ = 'voca_example'
    __bind_key__ = 'dict'
    id = Column(Integer, primary_key=True)
    exam_en = Column(Text, nullable=True)
    exam_ko = Column(Text, nullable=True)

    # 관계 정의
    voca_examples = relationship("VocaExampleMap", back_populates="example")
    # 일한 확장(1:1, ja 사전 전용) — reading_tokens(후리가나)
    ja = relationship("VocaExampleJa", uselist=False, viewonly=True,
                      primaryjoin="VocaExample.id == foreign(VocaExampleJa.example_id)")


# 예문 조각 조립 문제 데이터 (2026-09 "출제형 문제 1단계").
# sentenceArrangePartial/sentenceArrange/listenArrange/fillInTheBlankTyping 4종의 원재료.
# example_id는 voca_example.id를 가리키지만 같은 dict schema 안에서도 이 테이블은 데이터
# 생성 스크립트(scripts/import_example_puzzles.py)가 단독으로 채우는 파생 테이블이라 FK는
# 걸지 않는다(voca_example 행이 갱신 재생성돼도 이 테이블의 upsert 흐름을 막지 않기 위함).
# 정본: heyvoca_service/docs/SENTENCE_QUESTIONS_CONTRACT.md
class VocaExamplePuzzle(db.Model):
    __tablename__ = 'voca_example_puzzle'
    __bind_key__ = 'dict'

    example_id = Column(Integer, primary_key=True, autoincrement=False,
                        comment='voca_example.id 참조(FK 없음 — 파생 테이블, 규칙상 명시 FK 생략)')
    sentence_hash = Column(String(64), nullable=False, index=True,
                           comment='정규화(태그 제거·소문자·문장부호 제거·공백 1개)한 영어 평문의 sha256 — '
                                   '사용자 단어장에 복사된 예문을 문장 텍스트로 매칭하기 위함')
    tokens = Column(JSON, nullable=False, comment='문장부호를 뺀 조각 리스트, 원문 어순')
    target_idx = Column(JSON, nullable=False, comment='목표 단어에 해당하는 tokens 인덱스 리스트')
    first_form = Column(String(64), nullable=True,
                        comment='tokens[0]의 문장 중간 표기(소문자화 등) — 조각 뱅크 표시용')
    alt_orders = Column(JSON, nullable=True,
                        comment='허용 어순 리스트 — 각 원소는 tokens와 같은 길이의 재배열(조각 리스트)')
    distractors = Column(JSON, nullable=True, comment='의미 방해 조각 리스트 (sentenceArrange* 오답 보기용)')
    listen_distractors = Column(JSON, nullable=True, comment='소리 방해 조각 리스트 (listenArrange 오답 보기용)')
    skip_reason = Column(String(64), nullable=True,
                         comment='있으면 이 example은 조립형 4종 출제 후보에서 제외')
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)

    def __repr__(self):
        return f"<VocaExamplePuzzle(example_id={self.example_id}, skip_reason={self.skip_reason!r})>"


# 예문 메타(난이도/아는 단어 판정용) — "매번 새 문장" 계약(2026-09-30).
# voca_example_puzzle 처럼 FK 없는 파생 테이블(voca_example 행이 갱신 재생성돼도
# upsert 흐름을 막지 않기 위함). 채우는 스크립트: scripts/build_example_meta.py(기존
# 예문) / scripts/import_generated_examples.py(신규 생성 예문, level=생성 시 지정값).
# 정본: heyvoca_service/docs/FRESH_SENTENCE_CONTRACT.md §1
class VocaExampleMeta(db.Model):
    __tablename__ = 'voca_example_meta'
    __bind_key__ = 'dict'

    example_id = Column(Integer, primary_key=True, autoincrement=False,
                        comment='voca_example.id 참조(FK 없음 — 파생 테이블, 규칙상 명시 FK 생략)')
    level = Column(TINYINT, nullable=False, comment='1 초급 / 2 중급 / 3 상급')
    word_count = Column(SMALLINT, nullable=False, comment='태그 제거 영어 평문 단어 수')
    rare_count = Column(SMALLINT, nullable=False,
                        comment='목표 단어를 뺀 내용어 중 빈도 낮은(zipf < 3.5 또는 미상) 단어 수')
    words = Column(JSON, nullable=False,
                   comment='목표 단어 구간과 기능어를 뺀 내용어의 원형(소문자) 리스트 — "아는 단어" 비율 계산용')
    source = Column(String(32), nullable=False, comment="dict(기존) / gen20260930(이번 생성) 등 생성 배치 표식")
    # 라벨 v2(이슈 #16, 2026-10) — 채우는 job: jobs/label_examples_v2.py.
    # 정본: heyvoca_service/docs/LEVEL_AND_MEANING_CONTRACT.md §1. v2 이전 행은 NULL.
    sentence_hash = Column(String(64), nullable=True, index=True,
                           comment='sentence_puzzle.sentence_hash(exam_en) — /study/log example_hash 로 난이도 찾기')
    cefr = Column(TINYINT, nullable=True, comment='A1=1 … C2=6 (문장 맥락 난이도, 목표 단어 제외)')
    score = Column(SMALLINT, nullable=True, comment='세부 난이도 0~100 (A1 0–19/A2 20–34/B1 35–54/B2 55–74/C1 75–89/C2 90–100)')
    grammar = Column(JSON, nullable=True, comment='문법 태그 리스트')
    label_ver = Column(TINYINT, nullable=True, comment='라벨 규칙 버전(2)')

    def __repr__(self):
        return f"<VocaExampleMeta(example_id={self.example_id}, level={self.level}, source={self.source!r})>"


# ── 일한(heyvoca_dict_ja) 확장 테이블 ─────────────────────────────────────
# heyvoca_dict(영한)에는 없는 테이블이다. info['ja_only']=True 로 표시해
# migrations_dict autogenerate·scripts/verify_schema.py 가 제외한다.
# 스키마 정본: db/dict_ja/scripts/schema_dict_ja.sql (dump import 로 생성, alembic 비관리).
# ForeignKey 는 선언하지 않는다(영한 metadata 에 FK 가 섞이지 않도록) — relationship 은
# primaryjoin + foreign() 으로 연결.
def _ja_only():
    # Table.info 는 복사되지 않고 그대로 쓰이므로(Flask-SQLAlchemy 가 bind_key 를 써 넣음) 테이블마다 새 dict.
    return {'info': {'ja_only': True}}


class VocaJa(db.Model):
    __tablename__ = 'voca_ja'
    __bind_key__ = 'dict'
    __table_args__ = (
        CheckConstraint("jlpt IS NULL OR jlpt IN ('N1','N2','N3','N4','N5')", name='ck_voca_ja_jlpt'),
        _ja_only(),
    )
    voca_id = Column(Integer, primary_key=True, autoincrement=False)
    jmdict_id = Column(Integer, nullable=False, unique=True)
    reading = Column(String(100), nullable=True, index=True)     # 히라가나 읽기(가타카나어는 가타카나)
    romaji = Column(String(100), nullable=True)
    kanji_forms = Column(JSON, nullable=True)                    # [{text,tags,common}]
    kana_forms = Column(JSON, nullable=True)                     # [{text,tags,common,appliesToKanji}]
    jlpt = Column(String(2), nullable=True, index=True)          # N1~N5
    freq_rank = Column(Integer, nullable=True)
    accent = Column(String(50), nullable=True)                   # Kanjium 피치 액센트
    uk = Column(Boolean, nullable=False, default=False, server_default='0')
    common = Column(Boolean, nullable=False, default=False, server_default='0')
    flags = Column(JSON, nullable=True)

    def __repr__(self):
        return f"<VocaJa(voca_id={self.voca_id}, reading='{self.reading}', jlpt={self.jlpt})>"


class VocaMeaningJa(db.Model):
    __tablename__ = 'voca_meaning_ja'
    __bind_key__ = 'dict'
    __table_args__ = _ja_only()
    meaning_id = Column(Integer, primary_key=True, autoincrement=False)
    sense_no = Column(Integer, nullable=True, index=True)
    en_gloss = Column(Text, nullable=True)                       # 감사용, 앱 미노출
    jmdict_pos = Column(JSON, nullable=True)


class VocaExampleJa(db.Model):
    __tablename__ = 'voca_example_ja'
    __bind_key__ = 'dict'
    __table_args__ = (
        CheckConstraint("source IN ('tatoeba','generated')", name='ck_voca_example_ja_source'),
        _ja_only(),
    )
    example_id = Column(Integer, primary_key=True, autoincrement=False)
    sense_no = Column(Integer, nullable=True)
    reading_tokens = Column(JSON, nullable=True)                 # [[surface, reading|null(, okurigana)], ...]
    source = Column(String(20), nullable=False, index=True)      # tatoeba | generated
    tatoeba_ja_id = Column(Integer, nullable=True, index=True)
    tatoeba_en_id = Column(Integer, nullable=True)
    verified = Column(Boolean, nullable=False, default=False, server_default='0')
    span_method = Column(String(20), nullable=True)


# 일본어 예문 라벨(이슈 #16) — 영어 voca_example_meta 와 같은 역할. 채우는 job: jobs/label_examples_v2.py --lang ja.
# words 는 사전 표제어(voca.word) 원형 — "아는 단어" 비율 계산용.
class VocaExampleJaMeta(db.Model):
    __tablename__ = 'voca_example_ja_meta'
    __bind_key__ = 'dict'
    __table_args__ = _ja_only()
    example_id = Column(Integer, primary_key=True, autoincrement=False)
    sentence_hash = Column(String(64), nullable=True, index=True)
    cefr = Column(TINYINT, nullable=False)                       # JLPT 환산 A1=1 … C2=6
    score = Column(SMALLINT, nullable=False)                     # 0~100
    word_count = Column(SMALLINT, nullable=False)                # 문장부호 뺀 토큰 수
    rare_count = Column(SMALLINT, nullable=False, default=0)     # N1·JLPT 밖 내용어 수
    words = Column(JSON, nullable=False)
    grammar = Column(JSON, nullable=True)
    label_ver = Column(TINYINT, nullable=False, default=2)


# 서점
class Bookstore(db.Model):
    __tablename__ = 'bookstore'
    __bind_key__ = 'dict'
    id = Column(Integer, primary_key=True)
    name = Column(String(100), nullable=False)
    downloads = Column(Integer, nullable=False)
    category = Column(String(50), nullable=False)
    category_id = Column(Integer, ForeignKey('bookstore_category.id'), nullable=True)
    color = Column(String(255), nullable=True)
    gem = Column(Integer, nullable=False, default=10)
    hide = Column(String(1), nullable=False)
    # 실험실 농장 — 이 서점 단어장을 담으면 밭에 심기는 작물 종류. NULL 이면 carrot.
    # deferred: 일본어 사전(heyvoca_dict_ja)에는 이 컬럼이 없다(migrations_dict 는 heyvoca_dict 에만 적용).
    #  기본 SELECT 에서 빼야 일본어 서점 조회·구매가 깨지지 않는다. 읽을 때만 따로 불러온다.
    crop_type = deferred(Column(String(20), nullable=True))
    # 기존 단계별 서점 추천은 폐기됐다. 새 기준 확정 전까지 NULL로 유지한다.
    level_id = Column(Integer, nullable=True)
    book_id = Column(Integer, ForeignKey('voca_book.id'), nullable=True)
    admin_voca_book_id = Column(Integer, ForeignKey('admin_voca_book.id'), nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    updated_at = Column(DateTime, nullable=True, default=None, onupdate=datetime.utcnow)

    # 관계 정의
    voca_book = relationship("VocaBook")
    bookstore_category = relationship("BookstoreCategory")
    admin_voca_book = relationship("AdminVocaBook")


# 서점 카테고리 — 카테고리별 정렬 순서 관리 (admin이 DB에서 sort_order 변경)
class BookstoreCategory(db.Model):
    __tablename__ = 'bookstore_category'
    __bind_key__ = 'dict'
    id = Column(Integer, primary_key=True, nullable=False)
    category = Column(String(100), nullable=False)
    sort_order = Column(Integer, nullable=True, default=0)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)

    def __init__(self, category, sort_order=0):
        self.category = category
        self.sort_order = sort_order


##############
# 관계 테이블 #
##############

# 단어장-단어
class VocaBookMap(db.Model):
    __tablename__ = 'voca_book_map'
    __bind_key__ = 'dict'
    voca_id = Column(Integer, ForeignKey('voca.id', ondelete='CASCADE', onupdate='NO ACTION'), primary_key=True)
    book_id = Column(Integer, ForeignKey('voca_book.id', ondelete='CASCADE', onupdate='NO ACTION'), primary_key=True)

    # 관계 정의
    voca = relationship("Voca", back_populates="voca_books")
    voca_book = relationship("VocaBook", back_populates="voca_books")


# 단어뜻-단어
class VocaMeaningMap(db.Model):
    __tablename__ = 'voca_meaning_map'
    __bind_key__ = 'dict'
    voca_id = Column(Integer, ForeignKey('voca.id', ondelete='CASCADE', onupdate='NO ACTION'), primary_key=True)
    meaning_id = Column(Integer, ForeignKey('voca_meaning.id', ondelete='CASCADE', onupdate='NO ACTION'), primary_key=True)

    # 관계 정의
    voca = relationship("Voca", back_populates="voca_meanings")
    meaning = relationship("VocaMeaning", back_populates="voca_meanings")


# 단어예문-단어
class VocaExampleMap(db.Model):
    __tablename__ = 'voca_example_map'
    __bind_key__ = 'dict'
    voca_id = Column(Integer, ForeignKey('voca.id', ondelete='CASCADE', onupdate='NO ACTION'), primary_key=True)
    example_id = Column(Integer, ForeignKey('voca_example.id', ondelete='CASCADE', onupdate='NO ACTION'), primary_key=True)

    # 관계 정의
    voca = relationship("Voca", back_populates="voca_examples")
    example = relationship("VocaExample", back_populates="voca_examples")


class DailySentence(db.Model):
    __tablename__ = 'daily_sentence'
    __bind_key__ = 'dict'
    date = Column(Date, nullable=False, primary_key=True)
    sentence = Column(String(200), nullable=False, primary_key=True)
    meaning = Column(String(200), nullable=False)


class UserVocaBook(db.Model):
    __tablename__ = 'user_voca_book'
    id = Column(BinaryUUID, primary_key=True, nullable=False, default=uuid4)
    user_id = Column(BinaryUUID, ForeignKey('user.id'), nullable=False)
    # cross-schema FK 제거 (bookstore는 heyvoca_dict). 컬럼은 유지.
    bookstore_id = Column(Integer, nullable=True)
    color = Column(String(256), nullable=False)
    name = Column(String(36), nullable=False)
    total_word_cnt = Column(Integer, nullable=False, default=0)
    memorized_word_cnt = Column(Integer, nullable=False, default=0)
    voca_list = Column(TEXT, nullable=True, default=None)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    updated_at = Column(DateTime, nullable=True, default=None)
    # 단어장 언어('en'|'ja'). 새 단어장은 current_user.learning_lang 을 기록.
    language = Column(String(8), nullable=False, default='en', server_default='en', index=True)
    # 'normal'(일반 단어장) | 'script'(글자 밭 — 히라가나/가타카나/알파벳). 2026-09 추가.
    # 농장·추천·통계 등 '단어' 집계는 반드시 이 컬럼으로 script 단어장을 제외해야 한다
    # (app/utils/script_scope.py 참고). 기본값 'normal' — 기존 행은 이행 없이 그대로 정상 단어장.
    book_kind = Column(String(16), nullable=False, default='normal', server_default='normal', index=True)
    # book_kind='script' 일 때만 값이 있다 — 'hiragana'|'katakana'|'alphabet'.
    script_key = Column(String(16), nullable=True)
    # 실험실 농장 — 밭에 심는 작물 종류(farm_catalog.json crop 카테고리). NULL 이면 carrot.
    crop_type = Column(String(20), nullable=True)

    voca_maps = relationship("UserVocaBookMap", back_populates="user_voca_book", cascade="all, delete-orphan")


    def __init__(self, user_id, bookstore_id, color, name, total_word_cnt, memorized_word_cnt, voca_list, updated_at,
                 language=None, book_kind=None, script_key=None, crop_type=None):
        self.crop_type = crop_type
        if language is not None:
            self.language = language
        if book_kind is not None:
            self.book_kind = book_kind
        self.script_key = script_key
        self.user_id = user_id
        self.bookstore_id = bookstore_id
        self.color = color
        self.name = name
        self.total_word_cnt = total_word_cnt
        self.memorized_word_cnt = memorized_word_cnt
        self.voca_list = voca_list
        self.updated_at = updated_at


class UserFarmLayout(db.Model):
    """실험실 농장 배치. layout = [{uid,item_id,x,y,flip,book_id}] (격자 24x24)."""
    __tablename__ = 'user_farm_layout'
    user_id = Column(BinaryUUID, ForeignKey('user.id'), primary_key=True, nullable=False)
    layout = Column(JSON, nullable=False)
    version = Column(Integer, nullable=False, default=0, server_default='0')
    updated_at = Column(DateTime, nullable=True, default=datetime.utcnow, onupdate=datetime.utcnow)


class UserFarmInventory(db.Model):
    """실험실 농장 보유 아이템 수량(배치 수 <= qty)."""
    __tablename__ = 'user_farm_inventory'
    user_id = Column(BinaryUUID, ForeignKey('user.id'), primary_key=True, nullable=False)
    item_id = Column(String(40), primary_key=True, nullable=False)
    qty = Column(Integer, nullable=False, default=0, server_default='0')


class CheckIn(db.Model):
    __tablename__ = 'check_in'
    user_id = Column(BinaryUUID, ForeignKey('user.id'), primary_key=True, nullable=False, default=uuid4)
    attendence_date = Column(Date, primary_key=True, nullable=False)
    # 출석(오늘 학습함): 하루에 한 번이라도 학습 세션을 완료하면 True
    today_study_complete = Column(Boolean, nullable=False, default=False)
    # 데일리 미션 완료: 신규 목표 달성 AND 복습 잔여 0 둘 다 충족된 날만 True
    daily_mission_complete = Column(Boolean, nullable=False, default=False, server_default='0')
    # 출석 보상(보석 +1 · 출석왕 진행)을 오늘 이미 줬는가.
    # today_study_complete 로는 판정할 수 없다 — 당근 농장 연속 학습(streak_v2)이 **답안마다**
    # CheckIn 을 먼저 만들면서 그 값을 True 로 올려 두기 때문에, 세션 끝에 오는
    # /user_study_history 에서는 언제나 '이미 출석함'으로 보여 출석 보석도 출석왕도 나오지 않았다.
    # 지급 여부는 지급하는 쪽에서만 세운다.
    attend_rewarded = Column(Boolean, nullable=False, default=False, server_default='0')
    # ── 당근 농장 V2 연속 학습일 (기획 11.1) ──
    # 연속 학습일의 기준은 데일리 미션이 아니라 "그날 정답 완료한 서로 다른 단어 5개"다.
    # 미션을 다 못 채운 날도 5개를 했으면 연속은 이어진다 — 그래서 별도 컬럼이 필요하다.
    correct_word_cnt = Column(Integer, nullable=False, default=0, server_default='0')
    streak_qualified = Column(Boolean, nullable=False, default=False, server_default='0')
    # 학습하지 않았지만 보호권으로 연속을 이은 날. 캘린더에서 실제 학습일과 구분해 표시한다(11.3).
    streak_protected = Column(Boolean, nullable=False, default=False, server_default='0')

    def __init__(self, user_id, attendence_date, today_study_complete, daily_mission_complete=False):
        self.user_id = user_id
        self.attendence_date = attendence_date
        self.today_study_complete = today_study_complete
        self.daily_mission_complete = daily_mission_complete
        self.attend_rewarded = False
        self.correct_word_cnt = 0
        self.streak_qualified = False
        self.streak_protected = False


class UserRecentStudy(db.Model):
    __tablename__ = 'user_recent_study'
    __table_args__ = (UniqueConstraint('user_id', 'type'),)
    id = Column(BinaryUUID, primary_key=True, nullable=False, default=uuid4)
    user_id = Column(BinaryUUID, ForeignKey('user.id'), nullable=False)
    type = Column(Enum(RecentStudyType), nullable=False)
    study_data = Column(LONGTEXT, nullable=True)
    status = Column(String(36), nullable=True)
    progress_index = Column(Integer, nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    updated_at = Column(DateTime, nullable=True, default=None)

    def __init__(self, user_id, study_data, progress_index, status, type, updated_at):
        self.user_id = user_id
        self.study_data = study_data
        self.progress_index = progress_index
        self.status = status
        self.type = type
        self.updated_at = updated_at


class UserGoals(db.Model):
    __tablename__ = 'user_goals'
    user_id = Column(BinaryUUID, ForeignKey('user.id'), primary_key=True, nullable=False)
    goal_id = Column(Integer, ForeignKey('goals.id'), primary_key=True, nullable=False)
    current_value = Column(Integer, nullable=False)
    is_completed = Column(Boolean, nullable=False, default=False)
    completed_at = Column(DateTime, nullable=True)

    def __init__(self, user_id, goal_id, current_value, is_completed, completed_at):
        self.user_id = user_id
        self.goal_id = goal_id
        self.current_value = current_value
        self.is_completed = is_completed
        self.completed_at = completed_at


class GoalType(db.Model):
    __tablename__ = 'goal_type'
    id = Column(Integer, primary_key=True, nullable=False)
    type = Column(String(36), nullable=False)
    description = Column(String(36), nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)

    def __init__(self, type, description):
        self.type = type
        self.description = description


class Goals(db.Model):
    __tablename__ = 'goals'
    id = Column(Integer, primary_key=True, nullable=False)
    type_id = Column(Integer, ForeignKey('goal_type.id'), nullable=False)
    level = Column(Integer, nullable=False)
    goal = Column(Integer, nullable=False)
    reward_count = Column(Integer, nullable=False)
    goal_text = Column(String(255), nullable=True) # 추가: 업적 달성 기준 텍스트 (예: '친구 초대 1명 달성')
    description = Column(String(512), nullable=True)
    badge_img = Column(String(128), nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)

    def __init__(self, type_id, level, goal, reward_count, goal_text, description, badge_img):
        self.type_id = type_id
        self.level = level
        self.goal = goal
        self.reward_count = reward_count
        self.goal_text = goal_text
        self.description = description
        self.badge_img = badge_img


##############
# 구매 관련 테이블 #
##############


# 상품 정보
class Product(db.Model):
    __tablename__ = 'product'
    id = Column(Integer, primary_key=True, nullable=False)
    product_id = Column(String(100), nullable=False)  # 스토어 상품 ID
    name = Column(String(100), nullable=False)  # 상품명
    description = Column(String(500), nullable=True)  # 상품 설명
    gem_amount = Column(Integer, nullable=False)  # 지급할 보석 수량
    price = Column(Integer, nullable=False)  # 가격 (원)
    platform = Column(String(20), nullable=False)  # ios, android
    bonus = Column(Integer, nullable=True, default=0)  # 보너스 보석 수량
    image_url = Column(String(500), nullable=True)  # 상품 이미지 URL (S3 경로)
    is_active = Column(Boolean, nullable=False, default=True)  # 판매 여부
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    updated_at = Column(DateTime, nullable=True, default=None)

    def __init__(self, product_id, name, description, gem_amount, price, platform, bonus=0, image_url=None, is_active=True):
        self.product_id = product_id
        self.name = name
        self.description = description
        self.gem_amount = gem_amount
        self.price = price
        self.platform = platform
        self.bonus = bonus
        self.image_url = image_url
        self.is_active = is_active


# 구매 기록
class Purchase(db.Model):
    __tablename__ = 'purchase'
    __table_args__ = (
        # 같은 영수증(transaction_id, platform)이 서로 다른 계정으로 동시에 들어와도
        # DB 레벨에서 한 번만 남는다 — 사용자 단위 잠금으로는 막을 수 없는 계정 간 경합 방지.
        UniqueConstraint('transaction_id', 'platform', name='uq_purchase_transaction_platform'),
    )
    id = Column(BinaryUUID, primary_key=True, nullable=False, default=uuid4)
    user_id = Column(BinaryUUID, ForeignKey('user.id'), nullable=False)
    product_id = Column(String(100), nullable=False)  # 스토어 상품 ID
    transaction_id = Column(String(200), nullable=False)  # 스토어 거래 ID
    platform = Column(String(20), nullable=False)  # ios, android
    gem_amount = Column(Integer, nullable=False)  # 구매한 보석 수량
    price = Column(Integer, nullable=False)  # 구매 가격
    status = Column(String(20), nullable=False, default='completed')  # completed, refunded, failed
    receipt_data = Column(Text, nullable=True)  # 영수증 원본 데이터
    verified_at = Column(DateTime, nullable=False, default=datetime.utcnow)  # 검증 완료 시간
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    updated_at = Column(DateTime, nullable=True, default=None)

    def __init__(self, user_id, product_id, transaction_id, platform, gem_amount, price, 
                 status='completed', receipt_data=None):
        self.user_id = user_id
        self.product_id = product_id
        self.transaction_id = transaction_id
        self.platform = platform
        self.gem_amount = gem_amount
        self.price = price
        self.status = status
        self.receipt_data = receipt_data


### 보석 로그용 ###
class GemReason(enum.Enum):
    IAP_PURCHASE  = "IAP_PURCHASE"    # 유료 결제 충전
    BOOK_PURCHASE = "BOOK_PURCHASE"   # 단어장 구매
    ACHIEVEMENT   = "ACHIEVEMENT"     # 업적 보상
    ADMIN_ADJUST  = "ADMIN_ADJUST"    # 관리자 조정
    REFUND        = "REFUND"          # 환불(보석 회수)
    REFERRAL      = "REFERRAL"        # 초대 보상
    COMBO_PROTECT = "COMBO_PROTECT"   # 콤보 보호(보석 차감)
    ITEM_PURCHASE = "ITEM_PURCHASE"   # 게임 아이템 구매(부활템 등)
    FARM_REWARD   = "FARM_REWARD"     # 당근 농장 보상(2차 승급 등)
    ONBOARDING_MISSION = "ONBOARDING_MISSION"  # 온보딩 행동 기반 미션 완료 보상


class GemLog(db.Model):
    __tablename__ = 'gem_log'
    __table_args__ = (
        Index('ix_gemlog_src', 'user_id', 'source_type', 'source_id'),
    )

    id = Column(BinaryUUID, primary_key=True, nullable=False, default=uuid4)
    user_id = Column(BinaryUUID, ForeignKey('user.id'), nullable=False, index=True)
    amount = Column(Integer, nullable=False)  # ex) +20, -20
    reason = Column(Enum(GemReason), nullable=False)
    description = Column(String(255), nullable=True)    # 화면용
    # 관련 엔티티 조인용(필요 시만 세팅)
    source_type = Column(String(40), nullable=True)   # 'purchase','bookstore','goal' 등
    source_id   = Column(BinaryUUID, nullable=True)   # 해당 테이블의 PK(UUID)
    # 관련 엔티티 조인용(필요 시만 세팅)
    balance_after = Column(Integer, nullable=False)  # 이 로그 반영 직후의 보석 잔액
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)

    def __init__(self, user_id, amount, reason, description, source_type, source_id, balance_after):
        self.user_id = user_id
        self.amount = amount
        self.reason = reason
        self.description = description
        self.source_type = source_type
        self.source_id = source_id
        self.balance_after = balance_after

### 보석 로그용 ###


### 게임 레이어 (콤보) ###
class UserCombo(db.Model):
    """AI 추천 테스트 전역 연속 정답 콤보 (세션·날짜 경계 무관, 오답 시 리셋).

    status:
      ACTIVE  — 정상 적립 중
      AT_RISK — 오답 직후 보호 팝업 대기 (at_risk_combo에 위기 직전 값 보존)
    """
    __tablename__ = 'user_combo'

    user_id       = Column(BinaryUUID, ForeignKey('user.id'), primary_key=True, nullable=False)
    current_combo = Column(Integer, nullable=False, default=0)
    best_combo    = Column(Integer, nullable=False, default=0)
    status        = Column(String(8), nullable=False, default='ACTIVE')  # ACTIVE | AT_RISK
    at_risk_combo = Column(Integer, nullable=True)   # 위기 직전 콤보 (보호 성공 시 복원값)
    at_risk_at    = Column(DateTime, nullable=True)
    updated_at    = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)

    def __init__(self, user_id):
        self.user_id = user_id
        self.current_combo = 0
        self.best_combo = 0
        self.status = 'ACTIVE'


### v2 화면 사용자 값 (예전엔 Redis 에만 있었다 — 2026-12 출시 준비로 DB 로 옮김) ###

class UserV2Pref(db.Model):
    """프로필 꾸미기·학습 설정·최근 검색어. 키 목록과 기본값은 services/v2/prefs.py DEFAULTS."""
    __tablename__ = 'user_v2_pref'

    user_id    = Column(BinaryUUID, ForeignKey('user.id'), primary_key=True, nullable=False)
    data       = Column(JSON, nullable=False)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)


class UserComboLang(db.Model):
    """v2 전역 콤보 — 학습 언어마다 1행. 기존 user_combo 는 암기왕 업적용으로 그대로 둔다."""
    __tablename__ = 'user_combo_lang'

    user_id    = Column(BinaryUUID, ForeignKey('user.id'), primary_key=True, nullable=False)
    dict_lang  = Column(String(4), primary_key=True, nullable=False)
    current    = Column(Integer, nullable=False, default=0, server_default='0')
    best       = Column(Integer, nullable=False, default=0, server_default='0')
    at_risk    = Column(Integer, nullable=True)   # 20 이상에서 끊긴 직전 값(콤보 방패로 되살림)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)


class UserWeekGift(db.Model):
    """연속 학습 3·5·7일째 선물을 연 기록. (user_id, gift_date) 유니크가 두 번 받기를 막는다."""
    __tablename__ = 'user_week_gift'
    __table_args__ = (UniqueConstraint('user_id', 'gift_date', name='uq_user_week_gift_day'),)

    id         = Column(BigInteger, primary_key=True, autoincrement=True)
    user_id    = Column(BinaryUUID, ForeignKey('user.id'), nullable=False)
    gift_date  = Column(Date, nullable=False)          # 그 선물 칸의 논리 날짜
    kind       = Column(String(12), nullable=False)    # gem | shield | hint | combo
    amount     = Column(Integer, nullable=False)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)


class UserConfusedPair(db.Model):
    """사지선다·카드 맞추기에서 서로 헷갈린 단어 쌍(user_voca id, 작은 쪽이 uv_a)."""
    __tablename__ = 'user_confused_pair'

    user_id = Column(BinaryUUID, ForeignKey('user.id'), primary_key=True, nullable=False)
    uv_a    = Column(Integer, primary_key=True, nullable=False)
    uv_b    = Column(Integer, primary_key=True, nullable=False)
    count   = Column(Integer, nullable=False, default=0, server_default='0')
    last_at = Column(DateTime, nullable=False, default=datetime.utcnow)


### 1.2.0 출시: 스위치·보상 멱등·재가입 방지·기존 사용자 보상 ###

class AppFlag(db.Model):
    """운영 스위치(키-값). 'launch_120'=='on' 이면 모든 요청에 새 보석 경제를 쓴다(services/economy.py)."""
    __tablename__ = 'app_flag'

    key        = Column(String(40), primary_key=True)
    value      = Column(String(200), nullable=False)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)


class GemRewardClaim(db.Model):
    """한 번만 주는 보석 보상의 수령 기록. (user_id, kind, ref) 유니크가 중복 지급을 막는다.
    kind 예: new_word(ref='en:123' 사전 단어), perfect(ref=세션 id)."""
    __tablename__ = 'gem_reward_claim'
    __table_args__ = (UniqueConstraint('user_id', 'kind', 'ref', name='uq_gem_reward_claim'),)

    id         = Column(BigInteger, primary_key=True, autoincrement=True)
    user_id    = Column(BinaryUUID, ForeignKey('user.id'), nullable=False)
    kind       = Column(String(20), nullable=False)
    ref        = Column(String(64), nullable=False)
    amount     = Column(Integer, nullable=False)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)


class SignupBonusIdentity(db.Model):
    """가입 축하 보석을 받은 로그인 신원의 해시(sha256). 탈퇴해도 남겨 재가입 반복 수령을 막는다.
    원문(이메일·소셜 id)은 저장하지 않는다. user FK 없음(탈퇴 후에도 남아야 한다)."""
    __tablename__ = 'signup_bonus_identity'

    identity_hash = Column(String(64), primary_key=True)
    created_at    = Column(DateTime, nullable=False, default=datetime.utcnow)


class RelaunchReward(db.Model):
    """기존 사용자 '새 단장 선물'·아이템 환산 1인 1행(scripts/relaunch_reward.py 가 만든다).
    status: pending(계산만) → granted(지급) → claimed(화면에서 받기 누름). 지급 전 값을 남겨 되돌릴 수 있다."""
    __tablename__ = 'relaunch_reward'

    user_id         = Column(BinaryUUID, ForeignKey('user.id'), primary_key=True, nullable=False)
    gem_before      = Column(Integer, nullable=False)
    shovel_before   = Column(Integer, nullable=False, default=0)
    nutrient_before = Column(Integer, nullable=False, default=0)
    gift_gem        = Column(Integer, nullable=False, default=0)
    convert_gem     = Column(Integer, nullable=False, default=0)
    status          = Column(String(10), nullable=False, default='pending')
    created_at      = Column(DateTime, nullable=False, default=datetime.utcnow)
    granted_at      = Column(DateTime, nullable=True)
    claimed_at      = Column(DateTime, nullable=True)


### 당근 농장 V2 상수 ###

class VisualStage:
    """시각적 성장 단계. FSRS 분류에서 파생하되 **한 번 도달한 단계는 내려가지 않는다**(기획 5.2).

    UNPLANTED_SEED 와 PLANTED_SEED 는 FSRS 로 구분할 수 없다 —
    둘 다 unlearned/short 구간이고, 갈리는 건 '첫 독립 정답을 했는가'이기 때문이다.
    그래서 파생이 아니라 저장한다.
    """
    UNPLANTED_SEED = 'UNPLANTED_SEED'   # 보유 씨앗 — 아직 심지 않음. 썩지 않는다(6.4)
    PLANTED_SEED   = 'PLANTED_SEED'     # 심은 씨앗 — 첫 독립 정답 완료
    SPROUT         = 'SPROUT'           # 새싹 — 첫 예정 복습 이후 독립 정답
    LEAF           = 'LEAF'             # 잎 — 안정성 10일 이상
    CARROT         = 'CARROT'           # 당근 — 안정성 60일 이상
    GOLDEN         = 'GOLDEN'           # 황금 당근 — 부패 면역

    ORDER = [UNPLANTED_SEED, PLANTED_SEED, SPROUT, LEAF, CARROT, GOLDEN]

    @classmethod
    def rank(cls, stage):
        try:
            return cls.ORDER.index(stage)
        except ValueError:
            return 0


class HealthState:
    """건강 상태. 성장 단계와 **독립된 축**이다 — 썩은 당근이 존재한다(기획 6)."""
    FRESH    = 'FRESH'       # 촉촉함 — 예정일 전
    THIRSTY  = 'THIRSTY'     # 목마름 — 예정일 도달~초기 지연
    WILTED   = 'WILTED'      # 시듦
    CRITICAL = 'CRITICAL'    # 심한 시듦 — 부패 직전
    ROTTEN   = 'ROTTEN'      # 부패 — 다시 심기/회복 전까지 학습 불가
    GOLDEN   = 'GOLDEN'      # 황금 — 부패 면역


class FarmItem:
    """V2 에서 보유·구매 가능한 농장 아이템 3종(기획 8.1). 그 외는 이번 범위 밖이다."""
    SHOVEL   = 'SHOVEL'      # 새심기 삽 — 부패 작물을 심은 씨앗부터 다시
    NUTRIENT = 'NUTRIENT'    # 영양 회복제 — 부패 작물의 과거 단계 보존
    SHIELD   = 'SHIELD'      # 연속 학습 보호권 — 빈 날 하루당 1개(빈 날 7일 이하일 때 자동 사용)
    COMBO    = 'COMBO_SHIELD'  # v2 콤보 방패 — 학습 중 틀려도 콤보 유지(1회 1개)
    HINT     = 'HINT'          # v2 힌트 돋보기 — 학습 중 힌트 1번에 1개

    ALL = [SHOVEL, NUTRIENT, SHIELD, COMBO, HINT]


class FarmEvent:
    """기획 16.2 필수 이벤트. 문자열로 두는 이유는 Enum 이면 이벤트 하나 늘 때마다
    ALTER TABLE 이 필요해서다 — 운영 중 이벤트는 계속 늘어난다."""
    SEED_ACQUIRED   = 'SEED_ACQUIRED'
    SEED_PLANTED    = 'SEED_PLANTED'
    SPROUTED        = 'SPROUTED_AFTER_DELAYED_RECALL'
    REVIEW_WATERED  = 'REVIEW_WATERED'
    STAGE_UP        = 'STAGE_UP'
    WATERING_INCOMPLETE = 'WATERING_INCOMPLETE'
    WILT_STARTED    = 'WILT_STARTED'
    CRITICAL_STARTED = 'CRITICAL_STARTED'
    ROTTEN_CONFIRMED = 'ROTTEN_CONFIRMED'
    SHOVEL_EARNED    = 'RESHOVEL_EARNED'
    SHOVEL_PURCHASED = 'RESHOVEL_PURCHASED'
    SHOVEL_SPENT     = 'RESHOVEL_SPENT'
    REPLANTED        = 'REPLANTED_WITH_SHOVEL'
    RECOVERED        = 'RECOVERED_WITH_ITEM'
    PROTECTION_APPLIED = 'PROTECTION_APPLIED'   # 무료 긴급 급수(8.4)
    GOLDEN_ACHIEVED  = 'GOLDEN_ACHIEVED'
    GOLDEN_CHECKED   = 'GOLDEN_CHECKED'
    STREAK_PROTECTED = 'STREAK_PROTECTED'
    STREAK_EARN_BACK = 'STREAK_EARN_BACK'   # 다시 잇기 도전 성공


class UserVocaGame(db.Model):
    """당근 농장 게임 레이어 — UserVoca 1:1. FSRS 데이터(UserVoca.data)는 절대 건드리지 않음.

    V1 은 life(ALIVE/DEAD) 하나로 생사만 봤고 성장 단계는 전부 FSRS 파생이었다.
    V2 는 두 축을 분리한다 — **성장 단계**(visual_stage)와 **건강 상태**(health_state).
    성장은 오답으로 내려가지 않고, 건강은 방치로만 나빠진다.

    life 는 V1 호환을 위해 남겨 두고 마이그레이션이 visual_stage/health_state 로 옮긴다.
    """
    __tablename__ = 'user_voca_game'

    user_voca_id   = Column(Integer, ForeignKey('user_voca.id'), primary_key=True, nullable=False)
    user_id        = Column(BinaryUUID, ForeignKey('user.id'), nullable=False, index=True)
    life           = Column(String(8), nullable=False, default='ALIVE')  # V1 잔존 — ALIVE | DEAD
    died_at        = Column(DateTime, nullable=True)     # 죽음 확정 시각
    death_seen     = Column(Boolean, nullable=False, default=False)  # 죽음 연출 노출 여부
    deaths_cnt     = Column(Integer, nullable=False, default=0)  # 누적 죽은 횟수 (밸런싱 관찰용)
    revives_cnt    = Column(Integer, nullable=False, default=0)  # 누적 부활 횟수
    carrot_rewarded = Column(Boolean, nullable=False, default=False)  # 당근 첫 도달 보상 지급 여부

    # ── V2 성장 축 ──────────────────────────────────────────────
    visual_stage   = Column(String(16), nullable=False,
                            default=VisualStage.UNPLANTED_SEED, server_default='UNPLANTED_SEED')
    # 오답·부패로 visual_stage 가 내려가도 이 값은 보존한다(기획 5.2 "최고 도달 단계는 영구 보존")
    highest_stage  = Column(String(16), nullable=False,
                            default=VisualStage.UNPLANTED_SEED, server_default='UNPLANTED_SEED')
    first_planted_at = Column(DateTime, nullable=True)   # 첫 독립 정답 = 심기 완료 시각
    # 새싹 판정 조건 2 — "현재 현지 학습일 > 심은 현지 학습일". UTC 시각만으로는 못 따진다.
    planted_study_day = Column(Date, nullable=True)
    # 새싹 판정 조건 3 — 심은 직후 FSRS 가 잡은 첫 예정 복습 시각
    first_due_at   = Column(DateTime, nullable=True)
    first_sprouted_at = Column(DateTime, nullable=True)
    sprout_rewarded = Column(Boolean, nullable=False, default=False, server_default='0')
    leaf_rewarded   = Column(Boolean, nullable=False, default=False, server_default='0')

    # ── V2 건강 축 ──────────────────────────────────────────────
    # 조회 시 계산이 원칙이지만(6.3), 상태 '전이'를 감지해 이벤트를 남기려면 직전 값이 필요하다.
    health_state   = Column(String(10), nullable=False,
                            default=HealthState.FRESH, server_default='FRESH')
    health_changed_at   = Column(DateTime, nullable=True)
    last_health_seen_at = Column(DateTime, nullable=True)   # 사용자가 그 상태를 화면에서 본 시각
    # 부패 예정 시각(D+G). 무료 긴급 급수(8.4)로 하루씩 밀린다 — 밀린 결과를 여기 적는다.
    rot_due_at     = Column(DateTime, nullable=True)
    protection_days = Column(Integer, nullable=False, default=0, server_default='0')
    rotten_at      = Column(DateTime, nullable=True)

    # ── 부패 후 처리 ────────────────────────────────────────────
    recovery_count = Column(Integer, nullable=False, default=0, server_default='0')
    replant_count  = Column(Integer, nullable=False, default=0, server_default='0')
    # 삽/회복제를 예약했지만 진단을 못 끝낸 상태(7.2 "다시 심기 미완료").
    # 다음 진입에서 **추가 차감 없이** 진단을 이어가야 하므로 예약 사실을 남긴다.
    pending_action = Column(String(12), nullable=True)   # REPLANT | RECOVER
    pending_started_at = Column(DateTime, nullable=True)

    # ── 황금 당근 ───────────────────────────────────────────────
    golden_at      = Column(DateTime, nullable=True)
    golden_check_status = Column(String(12), nullable=True)   # PENDING | PASSED | FAILED

    # ── 정답 XP 바닥 보정(이슈 #25 11차) ─────────────────────────
    # 정답인데 stability 파생 XP 가 안 올랐으면 +1(같은 단어 같은 날 1회). 단계가 오르면 0 으로 돌린다.
    xp_bonus       = Column(Integer, nullable=False, default=0, server_default='0')
    xp_bonus_day   = Column(Date, nullable=True)   # 마지막으로 보정한 현지 학습일

    updated_at     = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)

    __table_args__ = (
        # 홈·단어장 화면이 "이 사용자의 단계별/상태별 개수"를 매번 센다
        Index('ix_uvg_user_stage', 'user_id', 'visual_stage'),
        Index('ix_uvg_user_health', 'user_id', 'health_state'),
        # 부패 임박 작물을 오늘 학습 상단에 올리려면 마감 시각으로 정렬해야 한다
        Index('ix_uvg_user_rotdue', 'user_id', 'rot_due_at'),
    )

    def __init__(self, user_voca_id, user_id):
        self.user_voca_id = user_voca_id
        self.user_id = user_id
        self.life = 'ALIVE'
        self.death_seen = False
        self.deaths_cnt = 0
        self.revives_cnt = 0
        self.carrot_rewarded = False
        self.visual_stage = VisualStage.UNPLANTED_SEED
        self.highest_stage = VisualStage.UNPLANTED_SEED
        self.health_state = HealthState.FRESH
        self.sprout_rewarded = False
        self.leaf_rewarded = False
        self.xp_bonus = 0
        self.recovery_count = 0
        self.replant_count = 0
        self.protection_days = 0


class UserFarmItem(db.Model):
    """농장 아이템 보유량 — (사용자, 아이템) 1행.

    User 에 컬럼을 늘리지 않고 테이블로 둔 이유는 아이템이 늘 때마다
    user 테이블에 ALTER 가 필요해지기 때문이다. 기획 8.5 의 후속 아이템
    (퇴비 조각·물탱크 등)이 언제든 들어올 수 있다.

    V1 의 User.revive_item_cnt 는 그대로 두고 마이그레이션이 NUTRIENT 로 옮긴다(15.3).
    """
    __tablename__ = 'user_farm_item'

    user_id   = Column(BinaryUUID, ForeignKey('user.id'), primary_key=True, nullable=False)
    item_type = Column(String(12), primary_key=True, nullable=False)   # FarmItem.*
    qty       = Column(Integer, nullable=False, default=0, server_default='0')
    # 밸런싱 관찰용 누적치 — qty 만 보면 "많이 벌어 많이 썼다"와 "안 벌고 안 썼다"가 같아 보인다
    total_earned = Column(Integer, nullable=False, default=0, server_default='0')
    total_spent  = Column(Integer, nullable=False, default=0, server_default='0')
    updated_at   = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)

    def __init__(self, user_id, item_type, qty=0):
        self.user_id = user_id
        self.item_type = item_type
        self.qty = qty
        self.total_earned = qty
        self.total_spent = 0


class FarmItemReason(enum.Enum):
    """아이템 증감 사유. GemReason 과 같은 자리의 개념이다."""
    STAGE_REWARD   = "STAGE_REWARD"     # 성장 단계 최초 도달 보상 (8.2)
    STREAK_REWARD  = "STREAK_REWARD"    # 연속 학습 마일스톤 (11.4)
    WEEKLY_GRANT   = "WEEKLY_GRANT"     # 보호권 주간 지급 (11.3)
    GEM_PURCHASE   = "GEM_PURCHASE"     # 보석으로 구매
    SPENT          = "SPENT"            # 사용 (다시 심기 / 회복 / 연속 보호)
    MIGRATION      = "MIGRATION"        # V2 전환 보상 (15.3)
    ADMIN_ADJUST   = "ADMIN_ADJUST"
    EVENT          = "EVENT"            # 운영 이벤트


class UserFarmItemLog(db.Model):
    """아이템 증감 원장. GemLog 와 같은 형태로 둔다 — 운영 도구와 정산 로직을 대칭으로 쓰기 위해서다.

    잔액(balance_after)을 함께 적는 이유도 GemLog 와 같다. 보유량이 어긋났을 때
    어느 시점부터 틀어졌는지 로그만으로 되짚을 수 있어야 한다.
    """
    __tablename__ = 'user_farm_item_log'
    __table_args__ = (
        Index('ix_ufil_user_created', 'user_id', 'created_at'),
    )

    id        = Column(BinaryUUID, primary_key=True, nullable=False, default=uuid4)
    # 단일 인덱스를 따로 두지 않는다 — ix_ufil_user_created 가 user_id 로 시작해 이미 커버한다
    user_id   = Column(BinaryUUID, ForeignKey('user.id'), nullable=False)
    item_type = Column(String(12), nullable=False)
    amount    = Column(Integer, nullable=False)          # +5, -1
    reason    = Column(Enum(FarmItemReason), nullable=False)
    balance_after = Column(Integer, nullable=False)
    description   = Column(String(255), nullable=True)   # 화면용
    # 관련 엔티티 (있을 때만) — 어떤 단어의 성장 보상인지, 어떤 결제로 산 것인지
    user_voca_id = Column(Integer, nullable=True)
    purchase_id  = Column(BinaryUUID, nullable=True)
    created_at   = Column(DateTime, nullable=False, default=datetime.utcnow)

    def __init__(self, user_id, item_type, amount, reason, balance_after,
                 description=None, user_voca_id=None, purchase_id=None):
        self.user_id = user_id
        self.item_type = item_type
        self.amount = amount
        self.reason = reason
        self.balance_after = balance_after
        self.description = description
        self.user_voca_id = user_voca_id
        self.purchase_id = purchase_id


class FarmEventLog(db.Model):
    """작물 상태 전이 로그 (기획 16.2).

    **매 학습마다 쌓는 로그가 아니다.** 정답/오답 자체는 이미 UserStudyLog 에 있고,
    여기에 또 적으면 같은 볼륨의 테이블이 하나 더 생긴다. 이 테이블에는
    **상태가 실제로 바뀐 순간**만 남긴다 — 심기, 발아, 단계 상승, 시듦 진입,
    부패 확정, 아이템 적용, 황금 판정.

    from_state/to_state 는 이벤트마다 의미가 다르다(성장 단계이거나 건강 상태).
    한 컬럼으로 합친 이유는 조회가 언제나 "이 단어가 어떻게 흘러왔는가" 단위라서다.
    """
    __tablename__ = 'farm_event_log'
    __table_args__ = (
        Index('ix_fel_user_created', 'user_id', 'created_at'),
        Index('ix_fel_voca_created', 'user_voca_id', 'created_at'),
        Index('ix_fel_event_created', 'event', 'created_at'),
    )

    id        = Column(BigInteger, primary_key=True, autoincrement=True)
    user_id   = Column(BinaryUUID, ForeignKey('user.id'), nullable=False)
    user_voca_id = Column(Integer, nullable=True)        # 단어와 무관한 이벤트(STREAK_PROTECTED)는 NULL
    event     = Column(String(40), nullable=False)       # FarmEvent.*
    from_state = Column(String(16), nullable=True)
    to_state   = Column(String(16), nullable=True)
    reason     = Column(String(40), nullable=True)       # 'CORRECT' / 'OVER_DAILY_LIMIT' / 'ITEM_NUTRIENT' 등
    session_id = Column(BinaryUUID, nullable=True)       # user_study_session.id
    purchase_id = Column(BinaryUUID, nullable=True)
    detail     = Column(String(255), nullable=True)      # 수치 등 부가 정보(JSON 문자열)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)

    def __init__(self, user_id, event, user_voca_id=None, from_state=None, to_state=None,
                 reason=None, session_id=None, purchase_id=None, detail=None):
        self.user_id = user_id
        self.event = event
        self.user_voca_id = user_voca_id
        self.from_state = from_state
        self.to_state = to_state
        self.reason = reason
        self.session_id = session_id
        self.purchase_id = purchase_id
        self.detail = detail


class UserFarmSetting(db.Model):
    """사용자별 농장 운영 기준값.

    시간대를 저장하는 이유는 연속 학습일과 부패 판정이 **사용자 현지 자정** 기준이기 때문이다
    (11.2). 지금 코드는 KST 를 상수로 박아 두었는데, 그대로 두면 해외 사용자의 하루가
    엉뚱하게 끊긴다.

    tz_changed_at 은 시간대 변경 24시간 쿨다운용이다(6.3) — 자정 직전에 시간대를 옮겨
    하루를 두 번 벌거나 부패를 무한정 미루는 걸 막는다.
    """
    __tablename__ = 'user_farm_setting'

    user_id     = Column(BinaryUUID, ForeignKey('user.id'), primary_key=True, nullable=False)
    timezone    = Column(String(40), nullable=False, default='Asia/Seoul', server_default='Asia/Seoul')
    tz_changed_at = Column(DateTime, nullable=True)
    # 하루 권장 복습 개수. 무료 긴급 급수(8.4)는 "이 값을 넘겨서 오늘 목록에 못 든" 작물에만 붙는다.
    daily_review_limit = Column(Integer, nullable=False, default=60, server_default='60')
    updated_at  = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)

    def __init__(self, user_id, timezone='Asia/Seoul'):
        self.user_id = user_id
        self.timezone = timezone


class UserStreak(db.Model):
    """연속 학습일 (기획 11).

    지금의 끈기왕은 CheckIn 을 매번 훑어 계산한다. V2 는 보호권 소모·48시간 복구 기한처럼
    **계산으로 복원할 수 없는 상태**가 붙으므로 별도로 들고 있어야 한다.

    current_streak 은 기존 끈기왕 숫자를 그대로 승계한다(마이그레이션에서).
    """
    __tablename__ = 'user_streak'

    user_id        = Column(BinaryUUID, ForeignKey('user.id'), primary_key=True, nullable=False)
    current_streak = Column(Integer, nullable=False, default=0, server_default='0')
    best_streak    = Column(Integer, nullable=False, default=0, server_default='0')
    # 마지막으로 "5개 정답"을 채운 현지 학습일. 오늘/어제와 비교해 연속 여부를 판정한다.
    last_qualified_day = Column(Date, nullable=True)
    # 마일스톤은 한 번만 준다(11.4). 최고 도달 값 하나면 충분하다 —
    # 기록이 끊겨 3일에 다시 도달해도 3 <= max 라 재지급되지 않는다.
    max_milestone_awarded = Column(Integer, nullable=False, default=0, server_default='0')
    # 보호권 주간 지급 — 지급한 주의 월요일(현지). 접속 안 한 주는 소급하지 않으므로
    # "이번 주 월요일 > 이 값" 하나로 판정된다.
    shield_granted_week = Column(Date, nullable=True)
    protected_days_cnt  = Column(Integer, nullable=False, default=0, server_default='0')
    # 연속 "멈춤(paused)" 기한 — 빈 날(1~7일)을 메울 보호권이 모자랄 때 연다.
    # 값 = 마지막 빈 날의 현지 자정 종료 + 48시간. NULL 이면 멈춤 아님. 지나면 기록 종료.
    # (컬럼 이름은 옛 '48시간 복구 창' 시절 그대로다 — 의미가 같은 자리라 재사용한다.)
    recovery_deadline   = Column(DateTime, nullable=True)
    recovery_from_streak = Column(Integer, nullable=True)   # 멈춤 직전(끊기기 전) 연속값 — 화면에 그대로 보인다
    # 멈춤 기준일 = 빈 날 직전의 마지막 연속 인정일. 멈춤 동안 last_qualified_day 도 이 값에
    # 고정된다. recovery_deadline 만 있고 이 값이 NULL 이면 옛 48시간 창(레거시)이다.
    pause_anchor_day    = Column(Date, nullable=True)
    # 다시 잇기 도전 (Earn Back). status: NULL | 'offered' | 'active'
    earn_back_status      = Column(String(10), nullable=True)
    earn_back_from_streak = Column(Integer, nullable=True)    # 되찾을 값(끊기기 직전 연속)
    earn_back_offered_on  = Column(Date, nullable=True)       # 제안일(현지) — +2일까지 시작 가능
    earn_back_start_day   = Column(Date, nullable=True)       # 도전 시작일(현지)
    earn_back_last_start_day = Column(Date, nullable=True)    # 30일 쿨다운 기준 — 도전이 끝나도 남긴다
    # 한 번만 보여 줄 정산 결과(JSON 문자열). ack 로 비운다. 새 결과가 생기면 덮어쓴다.
    pending_notice      = Column(Text, nullable=True)
    updated_at     = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)

    def __init__(self, user_id, current_streak=0, best_streak=0, last_qualified_day=None):
        self.user_id = user_id
        self.current_streak = current_streak
        self.best_streak = max(best_streak, current_streak)
        self.last_qualified_day = last_qualified_day
        self.max_milestone_awarded = 0
        self.protected_days_cnt = 0


class UserComebackMission(db.Model):
    """복귀 농장 회복 미션 (기획 7.4).

    30일 이상 비운 사용자에게 부패 수백 개를 그대로 보여주지 않기 위한 완충 장치다.
    복귀 후 연속 3일 매일 5개를 채우면 복귀 시점에 이미 썩어 있던 작물에
    영양 회복제와 같은 효능을 일괄 적용한다.

    사용자당 여러 번 복귀할 수 있으므로 1:1 이 아니라 이력이다.
    """
    __tablename__ = 'user_comeback_mission'
    __table_args__ = (
        Index('ix_ucm_user_status', 'user_id', 'status'),
    )

    id         = Column(BinaryUUID, primary_key=True, nullable=False, default=uuid4)
    # ix_ucm_user_status 가 user_id 로 시작하므로 단일 인덱스는 두지 않는다
    user_id    = Column(BinaryUUID, ForeignKey('user.id'), nullable=False)
    started_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    absent_days = Column(Integer, nullable=False)        # 판정 근거 — 며칠 비웠는가
    rotten_snapshot = Column(Integer, nullable=False, default=0, server_default='0')  # 복귀 시점 부패 수
    progress_days   = Column(Integer, nullable=False, default=0, server_default='0')  # 0~3
    last_progress_day = Column(Date, nullable=True)
    # ACTIVE | COMPLETED | EXPIRED — 하루 놓치면 progress_days 만 0 으로 돌리고 ACTIVE 를 유지한다.
    # 7일 창을 넘기면 EXPIRED.
    status      = Column(String(12), nullable=False, default='ACTIVE', server_default='ACTIVE')
    expires_at  = Column(DateTime, nullable=True)        # started_at + 7일
    rewarded_at = Column(DateTime, nullable=True)
    recovered_cnt = Column(Integer, nullable=False, default=0, server_default='0')

    def __init__(self, user_id, absent_days, rotten_snapshot=0, expires_at=None):
        self.user_id = user_id
        self.absent_days = absent_days
        self.rotten_snapshot = rotten_snapshot
        self.progress_days = 0
        self.status = 'ACTIVE'
        self.expires_at = expires_at


class UserFarmMigration(db.Model):
    """V2 전환 1회성 기록 (기획 15).

    이 테이블의 본 목적은 **중복 지급 방지**다. 전환은 첫 접속 때 한 번 도는데,
    그 사이 요청이 겹치거나 배포가 롤백됐다 다시 오르면 보상이 두 번 나갈 수 있다.
    user_id 를 PK 로 두어 두 번째 시도가 아예 들어가지 못하게 한다.

    지급 내역을 남기는 두 번째 이유는 첫 접속 결과 슬라이드에서 그대로 읽어 쓰기 위해서다.
    """
    __tablename__ = 'user_farm_migration'

    user_id      = Column(BinaryUUID, ForeignKey('user.id'), primary_key=True, nullable=False)
    migrated_at  = Column(DateTime, nullable=False, default=datetime.utcnow)
    words_total  = Column(Integer, nullable=False, default=0, server_default='0')
    # 지연·죽음 상태여서 '전환 전용 영양 회복'이 자동 적용된 개수(15.2)
    auto_recovered = Column(Integer, nullable=False, default=0, server_default='0')
    shovel_granted   = Column(Integer, nullable=False, default=0, server_default='0')
    nutrient_granted = Column(Integer, nullable=False, default=0, server_default='0')
    shield_granted   = Column(Integer, nullable=False, default=0, server_default='0')
    gem_granted      = Column(Integer, nullable=False, default=0, server_default='0')
    # 전환 후 30일간 추가 부패 보호(15.2) — 이 시각까지는 기존 단어를 썩히지 않는다
    protect_until = Column(DateTime, nullable=True)
    seen_at       = Column(DateTime, nullable=True)   # 결과 슬라이드를 실제로 본 시각

    def __init__(self, user_id, words_total=0, protect_until=None):
        self.user_id = user_id
        self.words_total = words_total
        self.protect_until = protect_until
### 게임 레이어 (콤보 / 농장) ###


### 재편성된 단어장 ###
class AdminVocaBook(db.Model):
    __tablename__ = 'admin_voca_book'
    __bind_key__ = 'dict'
    id = Column(Integer, primary_key=True)
    book_nm = Column(String(255), nullable=False)
    language = Column(String(50), nullable=False)
    source = Column(String(100), nullable=False)
    category = Column(String(100), nullable=True)
    username = Column(String(100), nullable=True)
    word_count = Column(Integer, nullable=True)
    updated_at = Column(DateTime, nullable=True)

    # 관계 정의
    voca_books = relationship("AdminVocaBookMap", back_populates="voca_book")


class AdminVocaBookMap(db.Model):
    __tablename__ = 'admin_voca_book_map'
    __bind_key__ = 'dict'
    __table_args__ = (
        UniqueConstraint('book_id', 'voca_id', name='uq_admin_voca_book_map_book_voca'),
    )
    id = Column(Integer, primary_key=True)
    voca_id = Column(Integer, ForeignKey('voca.id', ondelete='CASCADE'))
    book_id = Column(Integer, ForeignKey('admin_voca_book.id', ondelete='CASCADE'))
    level = Column(Integer, nullable=True)
    # 2026-09 구조 개편(migrate_admin_book_map_refs.py) 이후로는 더 이상 읽지 않는다(쓰기 API도
    # 비활성화됨). 롤백 대비로만 컬럼을 남겨 둔다 — 정본은 meaning_refs/example_refs.
    voca_meanings = Column(TEXT, nullable=True)
    voca_examples = Column(TEXT, nullable=True)

    # 관계 정의
    voca = relationship("Voca")
    voca_book = relationship("AdminVocaBook")
    # 정본(2026-09~): 사전 voca_meaning/voca_example 을 ID+순서로 참조.
    meaning_refs = relationship(
        "AdminVocaBookMapMeaning", back_populates="admin_voca_book_map",
        order_by="AdminVocaBookMapMeaning.ord", cascade="all, delete-orphan",
    )
    example_refs = relationship(
        "AdminVocaBookMapExample", back_populates="admin_voca_book_map",
        order_by="AdminVocaBookMapExample.ord", cascade="all, delete-orphan",
    )


# 서점 단어장(admin_voca_book_map)-단어뜻 참조. 텍스트 복사본이 아니라 사전 voca_meaning.id +
# 순서(ord)만 가진다 — 조회 시 VocaMeaning과 join 해 텍스트를 채운다(app/services/admin_book_refs.py).
# 2026-09 구조 개편(migrate_admin_book_map_refs.py, .claude/rules/db-migration.md 참고).
class AdminVocaBookMapMeaning(db.Model):
    __tablename__ = 'admin_voca_book_map_meaning'
    __bind_key__ = 'dict'
    map_id = Column(Integer, ForeignKey('admin_voca_book_map.id', ondelete='CASCADE'), primary_key=True)
    meaning_id = Column(Integer, ForeignKey('voca_meaning.id', ondelete='CASCADE'), primary_key=True)
    ord = Column(Integer, nullable=False, default=0)

    admin_voca_book_map = relationship("AdminVocaBookMap", back_populates="meaning_refs")
    meaning = relationship("VocaMeaning")


# 서점 단어장(admin_voca_book_map)-예문 참조. voca_example.id + 순서(ord)만 가진다.
class AdminVocaBookMapExample(db.Model):
    __tablename__ = 'admin_voca_book_map_example'
    __bind_key__ = 'dict'
    map_id = Column(Integer, ForeignKey('admin_voca_book_map.id', ondelete='CASCADE'), primary_key=True)
    example_id = Column(Integer, ForeignKey('voca_example.id', ondelete='CASCADE'), primary_key=True)
    ord = Column(Integer, nullable=False, default=0)

    admin_voca_book_map = relationship("AdminVocaBookMap", back_populates="example_refs")
    example = relationship("VocaExample")


class UserVocaBookMap(db.Model):
    __tablename__ = 'user_voca_book_map'
    id = Column(Integer, primary_key=True)
    user_voca_book_id = Column(BinaryUUID, ForeignKey('user_voca_book.id'))
    user_voca_id = Column(Integer, ForeignKey('user_voca.id'))
    level = Column(Integer, nullable=True)
    voca_meanings = Column(TEXT, nullable=True, comment='admin 사전의 voca일 경우 null')
    voca_examples = Column(TEXT, nullable=True, comment='admin 사전의 voca일 경우 null')
    memory_status = Column(TEXT, nullable=True)

    # 관계 정의
    user_voca_book = relationship("UserVocaBook", back_populates="voca_maps")
    user_voca = relationship("UserVoca", back_populates="book_maps")



class UserVoca(db.Model):
    __tablename__ = 'user_voca'
    id = Column(Integer, primary_key=True)
    user_id = Column(BinaryUUID, ForeignKey('user.id'), nullable=False)
    # cross-schema FK 제거 (voca는 heyvoca_dict). 컬럼은 유지.
    voca_id = Column(Integer, nullable=True)
    word = Column(String(255), nullable=True)
    voca_meanings = Column(TEXT, nullable=True)
    # 2026-11 뜻 품사: 사용자가 입력한 뜻에서 파싱한 명시 품사 {뜻 텍스트: UD 태그} JSON.
    # 사전 연결 뜻의 품사는 저장하지 않고 응답 때 사전에서 찾는다(app/services/meaning_pos.py).
    meaning_pos = Column(TEXT, nullable=True)
    voca_examples = Column(TEXT, nullable=True)
    data = Column(TEXT, nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    updated_at = Column(DateTime, nullable=True, default=None)
    # voca_id 가 어느 사전(heyvoca_dict / heyvoca_dict_ja)을 가리키는지. 중복 키 = (user_id, dict_lang, word)
    dict_lang = Column(String(8), nullable=False, default='en', server_default='en')

    # 2026-09 "출제형 문제 1단계" — 자동 출제(AI 추천) 난이도(tier) 진행 상태.
    # UserStudyLog.tier_target/tier_shown은 기록용(과거 이력)일 뿐이고, 다음 tier_target
    # 계산의 정본은 여기다 — FSRS 간격상 상급 단어는 복습 주기가 며칠~몇 주로 벌어져
    # 최근 로그 윈도우로는 "항상 처음 보는 단어"로 잘못 리셋되는 문제가 있었다
    # (app/services/recommend/composer.py::_compute_target_tier 참고).
    # /study/log가 매번 갱신하고, /study/recommend(pool.py)가 매번 읽는다.
    tier_target  = Column(Integer, nullable=True, comment='이 단어의 마지막 "정해진 난이도"(1~5)')
    tier_shown   = Column(Integer, nullable=True, comment='마지막으로 실제 보여준 난이도(1~5)')
    tier_correct = Column(Boolean, nullable=True, comment='마지막 tier 문제의 정답 여부')

    __table_args__ = (
        Index('ix_user_voca_user_dict_lang', 'user_id', 'dict_lang'),
    )

    # 관계 정의
    user = relationship("User")
    # cross-schema relationship: voca_id가 다른 schema(dict)의 voca를 가리킴.
    # FK 제약이 없으므로 primaryjoin + foreign() 명시.
    # uselist=False — many-to-one (한 UserVoca당 한 Voca).
    voca = relationship(
        "Voca",
        primaryjoin="UserVoca.voca_id == foreign(Voca.id)",
        uselist=False,
        viewonly=True,
    )
    book_maps = relationship("UserVocaBookMap", back_populates="user_voca", cascade="all, delete-orphan")

    def __init__(self, user_id=None, voca_id=None, word=None, voca_meanings=None, voca_examples=None, data=None,
                 dict_lang=None):
        if dict_lang is not None:
            self.dict_lang = dict_lang
        self.user_id = user_id
        self.voca_id = voca_id
        self.word = word
        self.voca_meanings = voca_meanings
        self.voca_examples = voca_examples
        self.data = data
        self.created_at = datetime.utcnow()
        self.updated_at = datetime.utcnow()

### 재편성된 단어장 ###


### 학습 로그 (FSRS Phase 1.1 — 영구 학습 이력 저장) ###

class UserStudySession(db.Model):
    """학습 세션 단위 집계. 여러 UserStudyLog를 묶는 컨테이너."""
    __tablename__ = 'user_study_session'

    id            = Column(BinaryUUID, primary_key=True, nullable=False, default=uuid4)
    user_id       = Column(BinaryUUID, ForeignKey('user.id'), nullable=False, index=True)
    test_type     = Column(String(16), nullable=False, comment='test|exam|today|quick')
    book_ids      = Column(TEXT, nullable=True, comment='JSON 배열: ["uuid",...]')
    question_count = Column(Integer, nullable=False, default=0)
    correct_count  = Column(Integer, nullable=False, default=0)
    started_at    = Column(DateTime, nullable=False, default=datetime.utcnow)
    finished_at   = Column(DateTime, nullable=True)
    # 온보딩 가입 직후(/onboarding/migrate)가 만든 맛보기 이전 세션 표식.
    # unlock_status의 완료 세션 카운트(정규 학습 횟수)에서 제외하기 위한 마커 — 정규 학습만 카운트.
    is_onboarding = Column(Boolean, nullable=False, default=False, server_default='0')

    # 관계 정의 (session_id에 FK가 없으므로 primaryjoin/foreign 명시)
    logs = relationship(
        'UserStudyLog',
        back_populates='session',
        cascade='all, delete-orphan',
        primaryjoin='UserStudySession.id == foreign(UserStudyLog.session_id)',
    )

    def __init__(self, user_id, test_type, book_ids=None, question_count=0, correct_count=0,
                 finished_at=None, is_onboarding=False):
        self.user_id        = user_id
        self.test_type      = test_type
        self.book_ids       = book_ids
        self.question_count = question_count
        self.correct_count  = correct_count
        self.finished_at    = finished_at
        self.is_onboarding   = is_onboarding


class UserExampleSeen(db.Model):
    """'본 예문' 가벼운 노출 기록 — FSRS·XP·콤보·통계에 영향 없음(2026-10).

    문장 만들기 오답 등 /study/log 를 안 보내는 경로에서도 "이 단어에서 이 문장을 봤다"를
    남겨 최근 본 문장 회피(example_select)가 동작하게 한다. POST /study/example-seen 이 쓰고
    pool.load_recent_example_hashes 가 user_study_log.example_hash 와 합쳐 읽는다.
    FK 없음(study_log 와 같은 방식) — 탈퇴 시 auth.py 에서 user_id 로 삭제.
    """
    __tablename__ = 'user_example_seen'
    __table_args__ = (
        Index('ix_ues_user_voca_seen', 'user_id', 'user_voca_id', 'seen_at'),
    )

    id           = Column(BigInteger, primary_key=True, autoincrement=True)
    user_id      = Column(BinaryUUID, nullable=False, comment='user.id 참조 (FK 없음)')
    user_voca_id = Column(Integer, nullable=False, comment='user_voca.id 참조 (FK 없음)')
    example_hash = Column(String(64), nullable=False, comment='본 예문의 sentence_hash')
    seen_at      = Column(DateTime, nullable=False, default=datetime.utcnow)


class ContentReport(db.Model):
    """학습 중 사용자가 보낸 데이터 오류 신고(뜻·예문·발음·채점 등, 2026-10).

    POST /report 가 쓰고 어드민 '오류 신고' 화면(/admin/reports)이 읽고 상태를 바꾼다.
    scripts/export_content_reports.py 가 open 건을 사전 원본과 묶어 AI 처리용으로 뽑는다.
    snapshot 은 신고 순간 화면에 보이던 문제(보기·사용자 답·정답·예문 등)를 그대로 담는다 —
    사전이 나중에 고쳐져도 "무엇을 보고 신고했는지"가 남게.
    FK 없음(study_log 와 같은 방식) — voca_id 는 dict_lang 에 따라 heyvoca_dict(_ja) 를 가리킨다.
    """
    __tablename__ = 'content_report'
    __table_args__ = (
        Index('ix_content_report_status_created', 'status', 'created_at'),
        Index('ix_content_report_voca', 'dict_lang', 'voca_id'),
        Index('ix_content_report_user_created', 'user_id', 'created_at'),
    )

    id            = Column(BigInteger, primary_key=True, autoincrement=True)
    user_id       = Column(BinaryUUID, nullable=False, comment='user.id 참조 (FK 없음)')
    voca_id       = Column(Integer, nullable=True, comment='사전 voca id (dict_lang 기준)')
    user_voca_id  = Column(Integer, nullable=True, comment='user_voca.id 참조 (FK 없음)')
    dict_lang     = Column(String(8), nullable=True, comment='en|ja|script|custom')
    target_key    = Column(String(191), nullable=True, comment='사전 id 가 없을 때 식별자(글자·단어 원문)')
    word          = Column(String(255), nullable=True, comment='신고 시점 단어 원문(목록 표시용)')
    question_type = Column(String(48), nullable=True)
    test_type     = Column(String(16), nullable=True)
    reason        = Column(String(32), nullable=False, comment='meaning|example|audio|grading|question|other')
    memo          = Column(String(500), nullable=True)
    snapshot      = Column(JSON, nullable=True, comment='신고 시점 화면 재현 데이터')
    app_version   = Column(String(32), nullable=True)
    web_version   = Column(String(64), nullable=True)
    platform      = Column(String(16), nullable=True, comment='ios|android|web')
    status        = Column(String(16), nullable=False, default='open', server_default='open',
                           comment='open|resolved|rejected')
    resolve_note  = Column(String(1000), nullable=True)
    resolved_by   = Column(String(64), nullable=True)
    created_at    = Column(DateTime, nullable=False, default=datetime.utcnow)
    resolved_at   = Column(DateTime, nullable=True)


class SupportInquiry(db.Model):
    """고객 문의(2026-12). 앱 /v2/support 가 쓰고 어드민 '고객 문의' 화면(/admin/support)이 답한다.

    FK 없음(content_report 와 같은 방식). 내용·답변이 자유 입력이라 탈퇴 때 행을 지운다.
    """
    __tablename__ = 'support_inquiry'
    __table_args__ = (
        Index('ix_support_inquiry_status_created', 'status', 'created_at'),
        Index('ix_support_inquiry_user_created', 'user_id', 'created_at'),
    )

    id          = Column(BigInteger, primary_key=True, autoincrement=True)
    user_id     = Column(BinaryUUID, nullable=False, comment='user.id 참조 (FK 없음)')
    category    = Column(String(24), nullable=False, comment='payment|study|word|book|account|notify|bug|idea|etc')
    topic       = Column(String(64), nullable=True)
    content     = Column(Text, nullable=False)
    status      = Column(String(16), nullable=False, default='open', server_default='open',
                         comment='open|answered|closed')
    reply       = Column(Text, nullable=True)
    replied_by  = Column(String(64), nullable=True)
    created_at  = Column(DateTime, nullable=False, default=datetime.utcnow)
    replied_at  = Column(DateTime, nullable=True)
    app_version = Column(String(32), nullable=True)
    platform    = Column(String(16), nullable=True, comment='ios|android|web')
    os_version  = Column(String(32), nullable=True)
    device      = Column(String(64), nullable=True)


class UserDailyActivity(db.Model):
    """사용자 일별 접속 기록(이슈 #25 12차, 2026-11) — 어드민 '유저 관리' 통계용.

    인증된 요청이 오면 그날(KST) 첫 요청에 한 행을 만들고 이후엔 last_at·req_cnt 만 올린다
    (app/utils/activity.py, Redis 로 하루 1~몇 번만 DB 에 쓴다). 이 테이블이 생기기 전 과거는
    check_in(학습한 날)으로 소급한다. FK 없음 — 탈퇴해도 집계 이력은 남지 않게 탈퇴 시 지운다.
    """
    __tablename__ = 'user_daily_activity'
    __table_args__ = (
        Index('ix_uda_date', 'activity_date'),
    )

    user_id       = Column(BinaryUUID, primary_key=True, nullable=False, comment='user.id 참조 (FK 없음)')
    activity_date = Column(Date, primary_key=True, nullable=False, comment='KST 날짜')
    platform      = Column(String(16), nullable=True, comment='ios|android|web')
    app_version   = Column(String(32), nullable=True)
    first_at      = Column(DateTime, nullable=False, default=datetime.utcnow)
    last_at       = Column(DateTime, nullable=False, default=datetime.utcnow)
    req_cnt       = Column(Integer, nullable=False, default=1, server_default='1')


class UserLifecycleEvent(db.Model):
    """계정 생애 이벤트 — 탈퇴(withdraw)·앱 삭제 추정(fcm_unregistered) (이슈 #25 12차).

    탈퇴하면 user 행이 지워지므로 일별 탈퇴 수·가입 후 생존 기간을 여기서만 볼 수 있다.
    fcm_unregistered 는 FCM 발송이 UnregisteredError/InvalidArgument 로 실패해 토큰을 지운 순간 —
    그 계정에 토큰이 하나도 안 남으면 '앱 삭제 추정'으로 센다.
    """
    __tablename__ = 'user_lifecycle_event'
    __table_args__ = (
        Index('ix_ule_event_created', 'event', 'created_at'),
        Index('ix_ule_user', 'user_id'),
    )

    id              = Column(BigInteger, primary_key=True, autoincrement=True)
    user_id         = Column(BinaryUUID, nullable=False, comment='user.id 참조 (FK 없음)')
    event           = Column(String(32), nullable=False, comment='withdraw|fcm_unregistered')
    email           = Column(String(128), nullable=True, comment='탈퇴자 관리자 제외 판정용')
    user_created_at = Column(DateTime, nullable=True, comment='가입 시각(탈퇴 시점 스냅샷)')
    platform        = Column(String(16), nullable=True)
    meta            = Column(JSON, nullable=True)
    created_at      = Column(DateTime, nullable=False, default=datetime.utcnow)


class AdminExcludedEmail(db.Model):
    """통계에서 뺄 관리자·테스트 계정 이메일 (어드민 '유저 관리'에서 등록/삭제)."""
    __tablename__ = 'admin_excluded_email'
    __table_args__ = (
        UniqueConstraint('email', name='uq_admin_excluded_email'),
    )

    id         = Column(Integer, primary_key=True, autoincrement=True)
    email      = Column(String(128), nullable=False)
    memo       = Column(String(255), nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)


class UserStudyLog(db.Model):
    """단어 1회 응답 로그. SM2 q_score + FSRS rating 병기 (Phase 1.2부터 rating 채움).

    파티셔닝 (c3e8a10b4d22):
      PARTITION BY RANGE (YEAR(created_at)) 적용.
      MySQL 파티션 테이블에 FK 불가 → user_id/user_voca_id/user_voca_book_id 모두 FK 없음.
      PK = (id, created_at) 복합키 — 파티션 컬럼이 PK에 포함돼야 하는 MySQL 제약.
    """
    __tablename__ = 'user_study_log'
    __table_args__ = (
        # 파티션 컬럼(created_at)이 PK에 포함돼야 MySQL PARTITION BY RANGE 사용 가능
        PrimaryKeyConstraint('id', 'created_at'),
        Index('ix_usl_user_created', 'user_id', 'created_at'),
        Index('ix_usl_user_voca',    'user_id', 'user_voca_id'),
        Index('ix_usl_session',      'session_id'),
        Index('ix_usl_user_dict_lang', 'user_id', 'dict_lang'),
        # "매번 새 문장"(2026-09-30) — 단어별 최근 본 문장 hash 조회용. 조합 순서는
        # 조회 패턴(user_id, user_voca_id in (...) 최근 30일)에 맞춘다.
        Index('ix_usl_user_voca_created', 'user_id', 'user_voca_id', 'created_at'),
    )

    # PrimaryKeyConstraint로 복합 PK 정의하므로 primary_key=True 제거,
    # autoincrement는 BigInteger + AUTO_INCREMENT DDL로 MySQL이 유지함.
    id               = Column(BigInteger, autoincrement=True, nullable=False)
    # FK 제거 — 파티션 테이블에 FK 불가 (cross-schema 패턴과 동일하게 처리)
    user_id          = Column(BinaryUUID, nullable=False,
                              comment='user.id 참조 (파티션 테이블 FK 불가)')
    user_voca_id     = Column(Integer, nullable=False,
                              comment='user_voca.id 참조 (파티션 테이블 FK 불가)')
    voca_id          = Column(Integer, nullable=True,  comment='사전 DB 단어 참조 (cross-schema, FK 없음)')
    user_voca_book_id = Column(BinaryUUID, nullable=True,
                               comment='user_voca_book.id 참조 (파티션 테이블 FK 불가)')
    session_id       = Column(BinaryUUID, nullable=False, comment='user_study_session.id 참조 (FK 없음)')
    test_type        = Column(String(16), nullable=False, comment='test|exam|today|quick')
    question_type    = Column(String(32), nullable=False, comment='multipleChoice|multipleChoiceListening|reverseMultipleChoice|fillInTheBlank|fillInTheBlankReverse|cardMatch|cardMatchListening|sentenceArrangePartial|sentenceArrange|listenArrange|fillInTheBlankTyping|multipleChoiceDiagnosis (단일 소스: app/constants/question_types.py ALLOWED_QUESTION_TYPES)')
    was_correct      = Column(Boolean, nullable=False)
    q_score          = Column(Integer,     nullable=False, comment='SM2 점수: 0/3/4/5')
    rating           = Column(Integer,     nullable=True,  comment='FSRS: 1=Again,2=Hard,3=Good,4=Easy (Phase 1.2부터 채움)')
    time_taken_ms    = Column(Integer, nullable=False)
    word_length      = Column(Integer,     nullable=True)
    state_before     = Column(TEXT, nullable=True, comment='FSRS state JSON (적용 전)')
    state_after      = Column(TEXT, nullable=True, comment='FSRS state JSON (적용 후)')
    created_at       = Column(DateTime, nullable=False, default=datetime.utcnow)
    dict_lang        = Column(String(8), nullable=False, default='en', server_default='en',
                              comment='voca_id 사전 언어 en|ja (통계 필터)')
    tier_target      = Column(Integer, nullable=True,
                              comment='이 단어의 "정해진 난이도"(1~5, 자동 출제 tier). '
                                      '단일 소스: app/constants/question_types.py QUESTION_TYPE_TIER. '
                                      '2026-09 추가, 그 이전 로그는 NULL(레거시).')
    tier_shown       = Column(Integer, nullable=True,
                              comment='실제로 보여준 문제의 난이도(1~5) — tier_target과 달라질 수 있음'
                                      '(30% 확률로 더 쉬운 tier를 섞어 보여줌). 2026-09 추가.')
    example_hash     = Column(String(64), nullable=True,
                              comment='이 문제에 쓰인 예문의 sentence_hash(app/services/sentence_puzzle.py). '
                                      '문장형 문제만 값이 있고, 없으면 NULL(구버전 앱/문장 없는 유형). '
                                      '2026-09-30 "매번 새 문장" 계약 — 최근 본 문장 회피 판정에 사용.')

    # 관계 정의 (session_id에 FK가 없으므로 primaryjoin/foreign 명시)
    session = relationship(
        'UserStudySession',
        back_populates='logs',
        primaryjoin='foreign(UserStudyLog.session_id) == UserStudySession.id',
    )

    def __init__(self, user_id, user_voca_id, session_id, test_type, question_type,
                 was_correct, q_score, time_taken_ms,
                 voca_id=None, user_voca_book_id=None,
                 rating=None, word_length=None,
                 state_before=None, state_after=None, dict_lang=None,
                 tier_target=None, tier_shown=None, example_hash=None):
        if dict_lang is not None:
            self.dict_lang = dict_lang
        self.tier_target       = tier_target
        self.tier_shown        = tier_shown
        self.example_hash      = example_hash
        self.user_id           = user_id
        self.user_voca_id      = user_voca_id
        self.voca_id           = voca_id
        self.user_voca_book_id = user_voca_book_id
        self.session_id        = session_id
        self.test_type         = test_type
        self.question_type     = question_type
        self.was_correct       = was_correct
        self.q_score           = q_score
        self.rating            = rating
        self.time_taken_ms     = time_taken_ms
        self.word_length       = word_length
        self.state_before      = state_before
        self.state_after       = state_after

### 학습 로그 ###


### 문제 유형별 사용자 정답률 집계 (Phase 2.1) ###

class UserQuestionTypeStat(db.Model):
    """문제 유형별 사용자 정답률 집계 (Phase 2.1)."""
    __tablename__ = 'user_question_type_stat'
    __table_args__ = (
        UniqueConstraint('user_id', 'question_type', name='uq_user_qtype'),
    )

    id               = Column(Integer, primary_key=True, autoincrement=True)
    user_id          = Column(BinaryUUID, ForeignKey('user.id'), nullable=False, index=True)
    question_type    = Column(String(32), nullable=False,
                              comment='multipleChoice|multipleChoiceListening|reverseMultipleChoice|fillInTheBlank|fillInTheBlankReverse|cardMatch|cardMatchListening|sentenceArrangePartial|sentenceArrange|listenArrange|fillInTheBlankTyping|multipleChoiceDiagnosis (단일 소스: app/constants/question_types.py ALLOWED_QUESTION_TYPES)')
    total_count      = Column(Integer, nullable=False, default=0)
    correct_count    = Column(Integer, nullable=False, default=0)
    avg_time_taken_ms = Column(Integer, nullable=False, default=0,
                               comment='EWMA: new_avg = 0.9*old + 0.1*new')
    last_30d_correct_rate = Column(Float, nullable=True,
                                   comment='배치(refresh_question_type_stats.py)로 갱신')
    updated_at       = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)

    def __init__(self, user_id, question_type, total_count=0, correct_count=0,
                 avg_time_taken_ms=0, last_30d_correct_rate=None):
        self.user_id               = user_id
        self.question_type         = question_type
        self.total_count           = total_count
        self.correct_count         = correct_count
        self.avg_time_taken_ms     = avg_time_taken_ms
        self.last_30d_correct_rate = last_30d_correct_rate

### 문제 유형별 사용자 정답률 집계 ###


### 사용자 수준(Elo/IRT θ) — 이슈 #16, LEVEL_AND_MEANING_CONTRACT.md §2 ###
class UserSkillProfile(db.Model):
    """학습 언어별 사용자 능력치. /study/log 가 갱신, example_select 가 목표 예문 난이도에 쓴다.
    FK 없음(study_log 와 같은 방식) — 탈퇴 시 auth.py 에서 user_id 로 삭제."""
    __tablename__ = 'user_skill_profile'

    user_id     = Column(BinaryUUID, primary_key=True, comment='user.id 참조 (FK 없음)')
    lang        = Column(String(8), primary_key=True, comment='en|ja')
    theta       = Column(Float, nullable=False, default=20.0, comment='0~100 능력치(예문 score 와 같은 척도)')
    answers     = Column(Integer, nullable=False, default=0)
    type_stats  = Column(JSON, nullable=True, comment='{questionType: {n, correct, ewma}}')
    error_stats = Column(JSON, nullable=True, comment='{typo, form, distractor, order, wrong_choice, timeout}')
    updated_at  = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)
### 사용자 수준 ###


### 온보딩 행동 기반 미션 완료 기록 (사용자 DB) ###
class UserOnboardingMission(db.Model):
    """온보딩 5단계 미션(ai_test/make_book/buy_book/search_word/focus_study) 완료 기록.

    '완료 세션 수' 방식 대신 미션별 명시적 완료 시점을 기록한다(멱등, 1인당 1회).
    reward_gem 지급 및 feature 해금 판정은 이 테이블의 존재 여부로 결정한다.
    """
    __tablename__ = 'user_onboarding_mission'
    __table_args__ = (
        UniqueConstraint('user_id', 'mission_key', name='uq_user_onboarding_mission'),
    )

    id           = Column(Integer, primary_key=True, autoincrement=True)
    user_id      = Column(BinaryUUID, ForeignKey('user.id'), nullable=False, index=True)
    mission_key  = Column(String(32), nullable=False, comment='ai_test|make_book|buy_book|search_word|focus_study')
    completed_at = Column(DateTime, nullable=False, default=datetime.utcnow)

    def __init__(self, user_id, mission_key, completed_at=None):
        self.user_id = user_id
        self.mission_key = mission_key
        self.completed_at = completed_at or datetime.utcnow()
### 온보딩 행동 기반 미션 완료 기록 ###


### 글자 밭 — 사용자별 문자(히라가나/가타카나/알파벳) 숙달 ###
class UserScriptProgress(db.Model):
    """글자 밭 학습 진행도.

    문자 데이터셋(어떤 글자가 있는지, 표시 순서 등)은 프론트 정적 JSON이 정본이다.
    서버는 사용자별 숙달 레벨(0~5)과 간격 반복 스케줄(next_review_at)만 들고 있는다.
    간격 테이블(레벨→다음 복습까지 일수)은 app/routes/script.py 가 단일 소스다.
    """
    __tablename__ = 'user_script_progress'
    __table_args__ = (
        UniqueConstraint('user_id', 'script', 'char', name='uq_user_script_char'),
        Index('ix_user_script_progress_user_script', 'user_id', 'script'),
    )

    id              = Column(Integer, primary_key=True, autoincrement=True)
    user_id         = Column(BinaryUUID, ForeignKey('user.id'), nullable=False)
    script          = Column(String(16), nullable=False, comment='hiragana|katakana|alphabet')
    char            = Column(String(8), nullable=False)
    level           = Column(Integer, nullable=False, default=0, server_default='0')
    correct_cnt     = Column(Integer, nullable=False, default=0, server_default='0')
    wrong_cnt       = Column(Integer, nullable=False, default=0, server_default='0')
    last_studied_at = Column(DateTime, nullable=True)
    next_review_at  = Column(DateTime, nullable=True)
    created_at      = Column(DateTime, nullable=False, default=datetime.utcnow)
    updated_at      = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)

    def __init__(self, user_id, script, char, level=0, correct_cnt=0, wrong_cnt=0,
                 last_studied_at=None, next_review_at=None):
        self.user_id = user_id
        self.script = script
        self.char = char
        self.level = level
        self.correct_cnt = correct_cnt
        self.wrong_cnt = wrong_cnt
        self.last_studied_at = last_studied_at
        self.next_review_at = next_review_at
### 글자 밭 ###


### 사전 메타 (dict_sync.py가 현재 적용된 dump의 sha256 저장) ###
class DictMeta(db.Model):
    __tablename__ = 'dict_meta'
    __bind_key__ = 'dict'
    key = Column(String(64), primary_key=True)   # 'current_dump_sha256', 'current_dump_version' 등
    value = Column(String(255), nullable=True)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow)
