"""
tests/test_search_word_info.py — GET /search/word-info 단위 테스트.

학습 화면에서 영어 예문 속 단어를 탭했을 때 뜨는 사전 요약 팝업 API.
DB/Redis 실접속 없이 검증한다:
  1. _clean_word_token — 구두점/따옴표/공백 정제, 내부 하이픈·어포스트로피 보존.
  2. _word_info_suffix_candidates — 접미사 제거 후보 생성 순서.
  3. _resolve_word_info — 정확 일치 → 원본 케이싱 → spaCy lemma → 접미사 fallback 오케스트레이션
     (DB 경계인 _lookup_voca_exact, spaCy 경계인 _get_spacy를 mock).
  4. /search/word-info 라우트 — 인증 필수, 캐시 조회/저장, not-found → data null.
"""

import os
import sys
from unittest.mock import patch

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app import create_app
from app.utils.jwt_utils import generate_access_token


# ──────────────────────────────────────────────────────────
# 픽스처
# ──────────────────────────────────────────────────────────

@pytest.fixture(scope='module')
def app():
    _app = create_app()
    _app.config['TESTING'] = True
    return _app


@pytest.fixture(scope='module')
def client(app):
    return app.test_client()


@pytest.fixture()
def auth_headers():
    token = generate_access_token('11111111-1111-1111-1111-111111111111')
    return {'Authorization': f'Bearer {token}'}


class FakeVoca:
    def __init__(self, id, word, pronunciation=None):
        self.id = id
        self.word = word
        self.pronunciation = pronunciation


class FakeToken:
    def __init__(self, lemma):
        self.lemma_ = lemma


# ──────────────────────────────────────────────────────────
# _clean_word_token
# ──────────────────────────────────────────────────────────


# ──────────────────────────────────────────────────────────
# _word_info_suffix_candidates
# ──────────────────────────────────────────────────────────


# ──────────────────────────────────────────────────────────
# _resolve_word_info — DB(_lookup_voca_exact)/spaCy(_get_spacy) 경계를 mock
# ──────────────────────────────────────────────────────────


# ──────────────────────────────────────────────────────────
# GET /search/word-info 라우트
# ──────────────────────────────────────────────────────────
