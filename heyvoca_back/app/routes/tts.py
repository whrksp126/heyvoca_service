import logging
import time

from flask import render_template, request, jsonify, current_app
from app import db, cache, limiter
from app.routes import tts_bp

import jwt
import json
from uuid import UUID
from datetime import datetime

from sqlalchemy import func

from app.models.models import Voca, VocaMeaning, VocaExample, VocaJa, UserVoca
from app.utils.dict_lang import use_dict_lang
from app.utils.jwt_utils import SECRET_KEY  # SECRET_KEY = ACCESS_SECRET
from app.services.word_resolve import resolve_word_info
from app.services.tts import service, voice_catalog
from app.services.tts.registry import get_provider_for_language
from app.services.tts.normalize import normalize_text
from app.services.tts.base import (
    TTSError,
    TTSConfigError,
    UnsupportedLanguageError,
)

_SUPPORTED_LANGS = ('en', 'ko', 'ja')
_EXIST_FLAG_TTL = 7 * 24 * 3600   # 객체 존재 플래그 캐시 7일
_DICTOK_TTL = 24 * 3600           # dict 검증 결과 캐시 24시간
_URL_CACHE_MARGIN = 300           # presigned URL 캐시 TTL = presign TTL - margin(만료 직전 회피)


def _url_key(object_key):
    return f'tts:url:{object_key}'


def _cached_presigned_url(object_key):
    """presigned URL을 Redis에 캐싱해 동일 URL을 재사용한다.

    매 요청마다 새 서명(X-Amz-Date 변동)을 반환하면 URL이 달라져 브라우저 HTTP
    캐시가 mp3를 재사용하지 못한다. 동일 URL을 돌려주면 브라우저가 디스크 캐시로
    재다운로드를 생략한다(presign 서명은 로컬 연산이라 캐싱 자체 비용은 작음).
    """
    uk = _url_key(object_key)
    try:
        cached = cache.get(uk)
        if cached:
            return cached
    except Exception:
        pass
    # 서명 만료(ttl)와 Redis 캐시 TTL을 반드시 같은 소스(config)에서 도출한다.
    # service.presigned_url에 ttl_seconds를 넘기지 않으면 service.py가 별도 기본값
    # (os.getenv('TTS_PRESIGN_TTL','3600')=1h)으로 서명해, 캐시(config 기본 6h)가 서명보다
    # 오래 살아남아 만료된 URL을 계속 서빙(200 cached지만 mp3는 403)하는 버그가 있었다.
    ttl = int(current_app.config.get('TTS_PRESIGN_TTL', 3600))
    url = service.presigned_url(object_key, ttl_seconds=ttl)
    try:
        cache.set(uk, url, timeout=max(60, ttl - _URL_CACHE_MARGIN))
    except Exception:
        pass
    return url


@tts_bp.route('/')
def tts():
    return render_template('tts_test.html')


# ── 헬퍼 ────────────────────────────────────────────────────────────────
def _optional_user_id():
    """Authorization 헤더가 있으면 user_id 추출(없거나 무효면 None)."""
    auth = request.headers.get('Authorization', '')
    if not auth.startswith('Bearer '):
        return None
    token = auth.split(' ', 1)[1].strip()
    try:
        data = jwt.decode(token, SECRET_KEY, algorithms=['HS256'])
        return data.get('user_id')
    except Exception:
        return None


def _flag_key(object_key):
    return f'tts:obj:{object_key}'


_ALIGNMENT_CACHE_TTL = 24 * 3600  # 단어 타이밍(json) Redis 캐시 1일


def _want_timestamps():
    """?timestamps=1|true 파싱(대소문자 무관)."""
    v = (request.args.get('timestamps') or '').strip().lower()
    return v in ('1', 'true', 'yes')


def _alignment_cache_key(object_key):
    return f'tts:align:{object_key}'


def _cache_alignment(object_key, alignment):
    if alignment is None:
        return
    try:
        cache.set(_alignment_cache_key(object_key), json.dumps(alignment, ensure_ascii=False),
                  timeout=_ALIGNMENT_CACHE_TTL)
    except Exception:
        pass


def _get_alignment(object_key):
    """Redis 캐시 → objectstore json 순으로 단어 타이밍을 조회. 없으면 None(음수 캐싱 안 함:
    구 캐시 백필 후 곧바로 다시 조회될 수 있어 negative 캐싱하면 반영이 늦어진다)."""
    ck = _alignment_cache_key(object_key)
    try:
        cached = cache.get(ck)
        if cached:
            return json.loads(cached)
    except Exception:
        pass
    alignment = service.get_storage('rw').get_json(service.alignment_key_for(object_key))
    if alignment:
        _cache_alignment(object_key, alignment)
    return alignment


def _gen_rate_limit():
    return current_app.config.get('TTS_RATE_LIMIT', '600 per minute')


def _gen_rate_limit_ok(user_id):
    """실제 합성이 일어나는 요청만 TTS_RATE_LIMIT(기본 600/분)으로 제한한다.

    예전엔 데코레이터 exempt_when(Redis 존재 플래그)로 판정해, 플래그가 없는 캐시 히트
    (MinIO에는 있음)나 프리워밍 대기 후 히트까지 카운트돼 캐시 재생이 429로 막혔다.
    여기서는 합성 직전에만 hit 한다. 리미터가 없거나 저장소 오류면 허용(best-effort).
    """
    try:
        from limits import parse as _parse_limit
        strategy = limiter.limiter
        ident = f'user:{user_id}' if user_id else limiter._key_func()
        return strategy.hit(_parse_limit(_gen_rate_limit()), 'tts_resolve_gen', str(ident))
    except Exception:
        logging.getLogger(__name__).debug('TTS 생성 rate limit 판정 생략', exc_info=True)
        return True


_RATE_LIMITED_BODY = {"error": "음성 생성 요청이 너무 많습니다. 잠시 후 다시 시도해주세요."}


def _wait_for_prewarm(object_key):
    """프리워밍이 이 키를 생성 대기/진행 중이면 최대 TTS_RESOLVE_WAIT_SECONDS 동안 폴링.
    생성되면 True. 표식이 없거나(대상 아님) 표식이 사라졌는데 객체가 없으면 False."""
    pending = _pending_key(object_key)
    try:
        if not cache.get(pending):
            return False
    except Exception:
        return False
    wait = float(current_app.config.get('TTS_RESOLVE_WAIT_SECONDS', 5))
    interval = 0.25
    deadline = time.monotonic() + wait
    while time.monotonic() < deadline:
        time.sleep(interval)
        try:
            if cache.get(_flag_key(object_key)):
                return True
            if not cache.get(pending):
                break  # 생성 종료(실패/fallback) — 마지막으로 MinIO 확인
        except Exception:
            break
    try:
        if service.exists(object_key):
            cache.set(_flag_key(object_key), '1', timeout=_EXIST_FLAG_TTL)
            return True
    except TTSError:
        pass
    return False


import re as _re
_KANA_ONLY_RE = _re.compile(r'[\u3041-\u3096\u30A1-\u30FAー]{1,20}')
_ALPHABET_SPEAK = {
    'ay', 'bee', 'see', 'dee', 'ee', 'ef', 'eff', 'gee', 'jee', 'aitch', 'eye', 'jay', 'kay', 'el', 'em',
    'en', 'oh', 'pee', 'cue', 'ar', 'ess', 'tee', 'you', 'vee', 'double-u', 'ex', 'why', 'zee',
}


def _exists_in_dict(norm_text, language, user_id=None):
    """생성 남용 방지용 사전 실재 검증(best-effort).

    공백 포함(구/문장/예문/조인된 뜻)은 정확 매칭이 어려워 통과시키고,
    단일 토큰(단어/단일 뜻)만 사전 대조 → 무작위 단어 대량 생성 차단.

    영어는 정확 매칭 실패 시 `resolve_word_info`(정제 → 원본 케이싱 → spaCy lemma →
    접미사 fallback)로 한 번 더 시도한다. 예문 속 활용형("scheduled", "desks" 등)은
    표제어(Voca.word)가 아니라 정확 매칭만으로는 사전에 없는 것으로 오판되어
    TTS 생성이 막히는 버그가 있었다(단어는 사전에 있는데 활용형이 다를 뿐).

    일본어(ja)는 띄어쓰기가 없어 공백 규칙이 무의미하므로 별도 분기(_exists_in_dict_ja):
    표제어·읽기·사전 예문 원문 정확 일치 + (로그인 시) 사용자 ja 단어/예문 원문 일치.
    """
    if language == 'ja':
        # 글자 밭(가나 학습) — 가나 한 글자·요음, 그리고 한자 단어의 읽기(후리가나, 사용자 추가 단어 포함)는 사전과 무관하게 허용
        if _KANA_ONLY_RE.fullmatch(norm_text or ''):
            return True
        return _exists_in_dict_ja(norm_text, user_id)
    if language == 'en' and (norm_text or '').lower() in _ALPHABET_SPEAK:
        # 글자 밭(알파벳) — 글자 이름 발음용 텍스트(Ay, Bee …)
        return True
    if ' ' in norm_text:
        return True
    ck = f'tts:dictok:{language}:{norm_text}'
    try:
        cached = cache.get(ck)
        if cached is not None:
            # 부정 결과는 전역 값이라, 로그인 사용자는 본인 단어(사전에 없는 직접 추가 단어)로 한 번 더 본다.
            if cached == '1':
                return True
            return language == 'en' and bool(user_id) and _exists_in_user_en(norm_text, user_id)
    except Exception:
        cached = None
    if language == 'en':
        found = db.session.query(Voca.id).filter(
            func.lower(Voca.word) == norm_text.lower()
        ).first() is not None
        if not found:
            found = resolve_word_info(norm_text) is not None
    else:  # ko — 현재 학습 언어 사전의 뜻(ja 모드면 heyvoca_dict_ja 의 한국어 뜻)
        found = db.session.query(VocaMeaning.id).filter(
            VocaMeaning.meaning == norm_text
        ).first() is not None
    try:
        cache.set(ck, '1' if found else '0', timeout=_DICTOK_TTL)
    except Exception:
        pass
    if not found and language == 'en' and user_id:
        return _exists_in_user_en(norm_text, user_id)   # 사용자별 결과 — 전역 캐시에 넣지 않는다
    return found


def _exists_in_user_en(norm_text, user_id):
    """사용자 본인 영어 단어(UserVoca.word, 대소문자 무시) 일치 여부 — 사전에 없는 직접 추가 단어(영국식 철자 등)."""
    try:
        uid = user_id if isinstance(user_id, UUID) else UUID(str(user_id))
    except (ValueError, TypeError, AttributeError):
        return False
    return UserVoca.query.with_entities(UserVoca.id).filter(
        UserVoca.user_id == uid, UserVoca.dict_lang == 'en',
        func.lower(UserVoca.word) == norm_text.lower(),
    ).first() is not None


def _squash(text):
    """비교용: 태그 제거·정규화 후 공백까지 전부 제거(일본어는 공백이 의미 없음)."""
    return normalize_text(text or '').replace(' ', '')


def _exists_in_dict_ja(norm_text, user_id=None):
    """일본어 TTS 생성 허용 판정.

    1) 사전(heyvoca_dict_ja): Voca.word 또는 VocaJa.reading 정확 일치, 또는
       VocaExample.exam_en 의 태그 제거 원문과 일치(공백 무시).
       → 결과는 전역 캐시 `tts:dictok:ja:{norm}` (사용자와 무관).
    2) 사전 미스이고 로그인 사용자면: 본인 UserVoca(dict_lang='ja') 의 word 또는
       voca_examples[*].origin 원문과 일치하면 허용. 사용자별 결과라 전역 캐시에 넣지 않는다
       (부정 결과를 전역 캐시하면 다른 사용자의 정당한 생성이 막힌다).
    사전 조회는 요청의 학습 언어와 무관하게 ja 사전으로 고정한다(스칼라 컬럼만 읽어 identity map 무관).
    """
    target = _squash(norm_text)
    if not target:
        return False
    ck = f'tts:dictok:ja:{norm_text}'
    found = None
    try:
        cached = cache.get(ck)
        if cached is not None:
            found = cached == '1'
    except Exception:
        found = None

    if found is None:
        with use_dict_lang('ja'):
            found = db.session.query(Voca.id).filter(Voca.word == norm_text).first() is not None
            if not found:
                found = db.session.query(VocaJa.voca_id).filter(
                    VocaJa.reading == norm_text
                ).first() is not None
            if not found:
                stripped = func.replace(
                    func.regexp_replace(VocaExample.exam_en, '<[^>]+>', ''), ' ', ''
                )
                found = db.session.query(VocaExample.id).filter(
                    stripped == target
                ).first() is not None
        try:
            cache.set(ck, '1' if found else '0', timeout=_DICTOK_TTL)
        except Exception:
            pass

    if found:
        return True
    if not user_id:
        return False
    return _exists_in_user_ja(target, user_id)


def _exists_in_user_ja(target, user_id):
    """사용자 본인 ja 단어(word)·예문(origin) 원문 일치 여부(공백·태그 무시)."""
    try:
        uid = user_id if isinstance(user_id, UUID) else UUID(str(user_id))
    except (ValueError, TypeError, AttributeError):
        return False
    base = UserVoca.query.with_entities(UserVoca.word, UserVoca.voca_examples).filter(
        UserVoca.user_id == uid, UserVoca.dict_lang == 'ja'
    )
    if base.filter(UserVoca.word == target).first() is not None:
        return True
    # 예문은 JSON 텍스트(ensure_ascii 로 \uXXXX 이스케이프일 수 있고 태그도 끼어 있음)라
    # SQL LIKE 로 거르지 않고 파이썬에서 파싱 후 정확 비교한다. 생성(miss) 경로에서만 호출.
    for _w, raw in base.filter(UserVoca.voca_examples.isnot(None)).all():
        try:
            items = json.loads(raw) if raw else []
        except Exception:
            continue
        for it in items if isinstance(items, list) else []:
            if isinstance(it, dict) and _squash(it.get('origin') or it.get('en')) == target:
                return True
    return False


_STATS_TTL = 14 * 24 * 3600  # TTS 생성/fallback 통계 보관 14일


def _bump(key, ttl=_STATS_TTL):
    """Redis 카운터 best-effort 증가."""
    try:
        cur = int(cache.get(key) or 0) + 1
        cache.set(key, str(cur), timeout=ttl)
    except Exception:
        pass


def _record_gen_stats(language, fallback):
    """모니터링용 일일 TTS 생성/fallback 카운터(best-effort).

    admin TTS 모니터링 페이지가 tts:gen:* / tts:fallback:* 키를 읽는다.
    """
    day = datetime.utcnow().strftime('%Y%m%d')
    _bump(f'tts:gen:{day}')
    _bump(f'tts:gen:{language}:{day}')
    if fallback:
        _bump(f'tts:fallback:{day}')
        _bump(f'tts:fallback:{language}:{day}')
        # 자정 실적(app/services/ops_daily_report.py)용 KST 날짜 카운터 — 위 키는 UTC 날짜라 하루 경계가 다르다.
        try:
            from app.services.codingpt_notify import bump_ops_counter
            bump_ops_counter('tts_fallback')
        except Exception:
            pass


def _daily_gen_count(user_id):
    """user(또는 게스트 식별자)별 일일 생성 카운터 증가 후 현재값 반환(best-effort, Redis)."""
    day = datetime.utcnow().strftime('%Y%m%d')
    k = f'tts:gencount:{user_id}:{day}'
    try:
        cur = int(cache.get(k) or 0) + 1
        cache.set(k, str(cur), timeout=_DICTOK_TTL)
        return cur
    except Exception:
        return 0


# ── 신규: objectstore 캐싱 + presigned URL ──────────────────────────────
@tts_bp.route('/resolve', methods=['GET'])
# 전역 기본 한도(60/분)·데코레이터 한도 모두 면제 — 캐시 히트는 무제한, 합성만 _gen_rate_limit_ok로 제한.
@limiter.exempt
def tts_resolve():
    """캐시 히트면 presigned URL 반환(무인증). miss면 보호된 생성 경로.

    응답: { "url": <presigned mp3 URL>, "cached": bool }
    """
    text = request.args.get('text')
    language = request.args.get('language')
    if not text or not language:
        return jsonify({"error": "text, language는 필수입니다."}), 400
    if language not in _SUPPORTED_LANGS:
        return jsonify({"error": f"지원하지 않는 언어: {language}"}), 400

    norm = normalize_text(text)
    if not norm:
        return jsonify({"error": "빈 텍스트입니다."}), 400

    # 사용자 지정 voice(쿼리) — 엄선 화이트리스트만 허용, 그 외/미지정은 언어 기본 voice.
    voice = voice_catalog.resolve_voice(language, request.args.get('voice'))
    want_alignment = _want_timestamps()

    try:
        provider = get_provider_for_language(language)
        object_key = service.object_key_for(provider, language, norm, user_voice=voice)
    except UnsupportedLanguageError as e:
        return jsonify({"error": str(e)}), 400
    except TTSConfigError as e:
        logging.getLogger(__name__).error('TTS 설정 오류 (object_key_for)', exc_info=True)
        return jsonify({"error": "TTS 설정 오류가 발생했습니다."}), 500

    flag_key = _flag_key(object_key)

    # 1) 존재 플래그(Redis) → 없으면 MinIO stat
    obj_exists = bool(cache.get(flag_key))
    if not obj_exists:
        try:
            obj_exists = service.exists(object_key)
        except TTSConfigError as e:
            logging.getLogger(__name__).error('TTS 설정 오류 (exists)', exc_info=True)
            return jsonify({"error": "TTS 설정 오류가 발생했습니다."}), 500
        if obj_exists:
            cache.set(flag_key, '1', timeout=_EXIST_FLAG_TTL)

    # 1-1) 프리워밍이 백그라운드로 만들고 있는 중이면 잠깐(최대 5초) 기다렸다 캐시로 응답.
    if not obj_exists:
        obj_exists = _wait_for_prewarm(object_key)

    if obj_exists:
        resp = {"url": _cached_presigned_url(object_key), "cached": True}
        if want_alignment:
            alignment = _get_alignment(object_key)
            if alignment is None and not _gen_rate_limit_ok(_optional_user_id()):
                # 백필도 실제 합성 — 한도 초과면 오디오만 주고 타이밍은 생략(429 아님).
                pass
            elif alignment is None:
                # 오디오는 있지만 타이밍 json이 없는 구 캐시 → 1회 재합성해 백필.
                # (provider가 alignment 미지원이면 재합성해도 계속 None)
                try:
                    filled_key, created, alignment = service.ensure_cached(
                        text, language, provider=provider, user_voice=voice,
                        want_alignment=True,
                    )
                except TTSError:
                    logging.getLogger(__name__).warning('TTS alignment 백필 실패', exc_info=True)
                    alignment = None
                else:
                    if created:
                        _record_gen_stats(language, fallback=(filled_key != object_key))
                    if filled_key != object_key:
                        object_key = filled_key
                        resp["url"] = _cached_presigned_url(object_key)
                    _cache_alignment(object_key, alignment)
            resp["alignment"] = alignment
        return jsonify(resp), 200

    # 2) miss → 생성(과금) 경로: 로그인 필수.
    user_id = _optional_user_id()
    if not user_id:
        return jsonify({"error": "음성이 아직 준비되지 않았습니다. 로그인 후 재생해주세요."}), 404

    # 길이 상한
    if len(norm) > current_app.config.get('TTS_MAX_CHARS', 500):
        return jsonify({"error": "텍스트가 너무 깁니다."}), 400

    # 사전 실재 검증(토글)
    if (current_app.config.get('TTS_GENERATE_REQUIRE_DICT', True)
            and not _exists_in_dict(norm, language, user_id)):
        return jsonify({"error": "사전에 없는 텍스트입니다."}), 404

    # 일일 생성 수는 집계만 한다(차단 금지). 예전 하루 1000건 상한은 오래 학습한 사용자의
    # 아직 캐시되지 않은 음성을 다음날 09시(KST)까지 무음으로 만들었다(2026-11-30 일본어 사용자).
    # 무작위 대량 생성은 로그인·사전 실재 검증·분당 한도로 막는다.
    gen_count_key = user_id or f'guest:{request.remote_addr or "unknown"}'
    _daily_gen_count(gen_count_key)

    # 분당 생성 한도(합성 요청만 카운트) — 스크립트 폭주 방어용. 사람이 학습하며 닿을 수 없는 값이어야 한다.
    if not _gen_rate_limit_ok(user_id):
        return jsonify(_RATE_LIMITED_BODY), 429

    # 생성 + 업로드. 1차 provider(영어=ElevenLabs) 실패 시 service가 gTTS로 fallback.
    requested_key = object_key
    try:
        object_key, _created, alignment = service.ensure_cached(
            text, language, provider=provider, user_voice=voice, want_alignment=want_alignment,
        )
    except UnsupportedLanguageError as e:
        return jsonify({"error": str(e)}), 400
    except TTSConfigError as e:
        logging.getLogger(__name__).error('TTS 설정 오류 (ensure_cached)', exc_info=True)
        return jsonify({"error": "TTS 설정 오류가 발생했습니다."}), 500
    except TTSError as e:
        logging.getLogger(__name__).error('TTS 생성 오류 (ensure_cached)', exc_info=True)
        return jsonify({"error": "TTS 생성에 실패했습니다."}), 502

    # 반환 key가 요청 key와 다르면 fallback(gTTS)으로 생성된 것.
    fallback = object_key != requested_key
    _record_gen_stats(language, fallback)

    cache.set(_flag_key(object_key), '1', timeout=_EXIST_FLAG_TTL)
    resp = {"url": _cached_presigned_url(object_key), "cached": False, "fallback": fallback}
    if want_alignment:
        _cache_alignment(object_key, alignment)
        resp["alignment"] = alignment
    return jsonify(resp), 200


def _pending_key(object_key):
    return f'tts:pending:{object_key}'


def _redis_client():
    """Flask-Caching RedisCache의 실제 클라이언트(_write_client). 없으면 None."""
    try:
        inner = cache.cache
        client = getattr(inner, '_write_client', None) or getattr(inner, '_read_client', None)
        if client is None or not hasattr(client, 'rpush'):
            return None
        return client
    except Exception:
        return None
