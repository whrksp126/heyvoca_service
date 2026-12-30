from app.utils.book_price import bookstore_price
import json
import datetime
import re
import traceback
from html import unescape as html_unescape
from flask import request, jsonify, g
from uuid import UUID

from app.routes import voca_books_bp
from app.models.models import db, UserVocaBook, UserVocaBookMap, UserVoca, Bookstore, AdminVocaBookMap, GemReason, User
from app.utils.gem import change_gem, InsufficientGem
from app.utils.jwt_utils import jwt_required
from app.utils.db_lock import begin_user_tx
from app.utils.dict_lang import get_dict_lang
from app.utils.word_payload import (
    UserWordEnricher, payload_voca_id, validate_dict_voca_ids, check_payload_language,
)
from app.utils.word_merge import merge_meanings, merge_examples
from app.services.meaning_pos import (
    clean_meaning_list, merge_pos_json, load_dict_meaning_pos, attach_meaning_pos,
)
from app.utils.example_tagging import tag_example_pair, _tag_batch_gpt
from app.services.fsrs.state import (
    parse_user_voca_data, get_fsrs_state, is_v1, migrate_v1_to_v2, DEFAULT_FSRS_NEW,
)
from app.services.admin_book_refs import load_admin_book_texts
from app.services.reading_goal import sync_reading_goal, goals_payload


# 단어(word) 길이 정책: 영단어가 50자를 넘는 경우는 사실상 없으므로,
# 50자 초과는 "문장이 word로 매핑됐다"고 간주하고 즉시 거부한다.
WORD_MAX_LEN = 50


def _lang_mismatch_response(payload_lang):
    """payload `language` 가 서버 현재 언어와 다르면 400 응답 튜플, 같거나 없으면 None."""
    msg = check_payload_language(payload_lang)
    if msg:
        return jsonify({'code': 400, 'message': msg}), 400
    return None


def is_purchased_book(voca_book):
    """구매한 단어장(bookstore_id가 NULL이 아닌 단어장)인지 여부."""
    return voca_book is not None and voca_book.bookstore_id is not None


def copy_bookstore_words(user_id, voca_book, bookstore, lang):
    """서점 단어장(bookstore → admin_voca_book_map) 단어를 사용자 단어장(voca_book)에 복사한다.

    POST /voca_books(서점 담기)와 POST /onboarding/migrate v2(가입 무료 단어장)가 공유하는
    생성 경로. 커밋하지 않는다 — 호출부가 사용자 잠금(begin_user_tx) 안에서 부르고 커밋한다.
    반환: 추가된 단어 수.
    """
    if bookstore is None or not bookstore.admin_voca_book_id:
        return 0
    admin_maps = db.session.query(AdminVocaBookMap).filter(
        AdminVocaBookMap.book_id == bookstore.admin_voca_book_id
    ).all()

    # 2026-09 구조 개편: en/ja 모두 admin_voca_book_map.voca_meanings/voca_examples를
    # 더 이상 읽지 않고 사전 참조 테이블(admin_voca_book_map_meaning/_example)에서
    # 배치 조회한다(load_admin_book_texts, en/ja 공용). ja의 reading_tokens도 그 안에서
    # 붙는다.
    admin_texts_by_map = load_admin_book_texts([m.id for m in admin_maps], lang)
    empty_texts = {'meanings': [], 'examples': []}
    # 같은 표기 항목은 하나로 합친다(_collapse_same_word 참고)
    admin_entries = _collapse_same_word(
        (m.voca.word, m.voca_id,
         admin_texts_by_map.get(m.id, empty_texts)['meanings'],
         admin_texts_by_map.get(m.id, empty_texts)['examples'])
        for m in admin_maps if m.voca
    )

    # 1. 기존 UserVoca 조회 — 중복 키 (user_id, dict_lang, word)
    admin_words = [w for w, _, _, _ in admin_entries]
    existing_vocas = db.session.query(UserVoca).filter(
        UserVoca.user_id == user_id,
        UserVoca.dict_lang == lang,
        UserVoca.word.in_(admin_words)
    ).all()
    user_voca_dict = {uv.word: uv for uv in existing_vocas}

    user_vocas_to_add = []

    # 2. UserVoca 분류
    for word, admin_voca_id, meanings, examples in admin_entries:
        if word in user_voca_dict:
            uv = user_voca_dict[word]
            uv.voca_meanings = merge_meanings(uv.voca_meanings, meanings)
            uv.voca_examples = merge_examples(uv.voca_examples, examples)
            if not uv.voca_id and admin_voca_id:
                uv.voca_id = admin_voca_id
            uv.updated_at = datetime.datetime.utcnow()
        else:
            # examples 는 admin_texts_by_map(load_admin_book_texts)에서 뽑은 사전 텍스트
            # 그대로 — ja도 reading_tokens 가 이미 포함돼 있다.
            new_uv = UserVoca(
                user_id=user_id,
                voca_id=admin_voca_id,
                word=word,
                voca_meanings=json.dumps(meanings, ensure_ascii=False),
                voca_examples=json.dumps(examples, ensure_ascii=False),
                dict_lang=lang,
            )
            user_vocas_to_add.append(new_uv)

    if user_vocas_to_add:
        db.session.add_all(user_vocas_to_add)
        db.session.flush()
        for uv in user_vocas_to_add:
            user_voca_dict[uv.word] = uv

    # 3. Map 데이터 구성 — 사용자 DB(UserVocaBookMap)는 지금처럼 JSON 텍스트로 복사한다
    # (사용자 쪽 저장 포맷은 이번 개편 범위 밖). admin_texts_by_map은 이미 list 형태라
    # bulk_insert_mappings에 넣을 땐 다시 json.dumps 해야 한다(ORM setter를 거치지 않음).
    book_maps_data = []
    for word, _, meanings, examples in admin_entries:
        uv = user_voca_dict[word]
        book_maps_data.append({
            'user_voca_book_id': voca_book.id,
            'user_voca_id': uv.id,
            'voca_meanings': json.dumps(meanings, ensure_ascii=False),
            'voca_examples': json.dumps(examples, ensure_ascii=False),
        })
    
    if book_maps_data:
        db.session.bulk_insert_mappings(UserVocaBookMap, book_maps_data)
    
    return len(book_maps_data)


# 강조 마크업을 헤이보카 표준 형식(<strong class="target-word">)으로 정규화한다.
# - <b>/<strong>(class 없음)/<u>/<em>/<i>/<mark>/<span style|class> → <strong class="target-word">...</strong>
# - 이미 <strong class="target-word">는 그대로 보존
# - **word**, __word__ Markdown 강조 → <strong class="target-word">word</strong>
# - {{c1::word}}, {{c1::word::hint}} Anki cloze → <strong class="target-word">word</strong>
# - 기타 모든 태그는 텍스트만 남기고 제거
_TARGET_PLACEHOLDER_OPEN = '\x02TWOPEN\x03'
_TARGET_PLACEHOLDER_CLOSE = '\x02TWCLOSE\x03'


def _normalize_target_word(text):
    if not text:
        return ''

    s = str(text)

    # 0) 이미 표준 형식인 <strong class="target-word">...</strong>를 쌍으로 placeholder 치환 (이중 변환 방지)
    s = re.sub(
        r'<strong\b[^>]*\bclass\s*=\s*["\'][^"\']*\btarget-word\b[^"\']*["\'][^>]*>(.*?)</strong\s*>',
        lambda m: f'{_TARGET_PLACEHOLDER_OPEN}{m.group(1)}{_TARGET_PLACEHOLDER_CLOSE}',
        s,
        flags=re.IGNORECASE | re.DOTALL,
    )

    # 1) Anki cloze: {{c1::word::hint}} → <strong class="target-word">word</strong>
    s = re.sub(r'\{\{c\d+::(.+?)(?:::[^}]*)?\}\}',
               lambda m: f'{_TARGET_PLACEHOLDER_OPEN}{m.group(1)}{_TARGET_PLACEHOLDER_CLOSE}',
               s)

    # 2) Markdown ** ** / __ __
    s = re.sub(r'\*\*(.+?)\*\*',
               lambda m: f'{_TARGET_PLACEHOLDER_OPEN}{m.group(1)}{_TARGET_PLACEHOLDER_CLOSE}',
               s)
    s = re.sub(r'__(.+?)__',
               lambda m: f'{_TARGET_PLACEHOLDER_OPEN}{m.group(1)}{_TARGET_PLACEHOLDER_CLOSE}',
               s)

    # 3) 강조 의도가 있는 HTML 태그(쌍 매칭)를 placeholder로 치환
    #    open/close를 한 정규식으로 매칭해 짝을 맞춰 안전하게 변환한다.
    emphasis_tags = ['b', 'strong', 'u', 'em', 'i', 'mark']
    for tag in emphasis_tags:
        s = re.sub(
            rf'<{tag}\b[^>]*>(.*?)</{tag}\s*>',
            lambda m: f'{_TARGET_PLACEHOLDER_OPEN}{m.group(1)}{_TARGET_PLACEHOLDER_CLOSE}',
            s,
            flags=re.IGNORECASE | re.DOTALL,
        )

    # span: 강조 의도(style/class)가 있는 것만 placeholder, 일반 span은 내용만 보존
    def _span_replace(m):
        attrs = m.group(1) or ''
        inner = m.group(2) or ''
        lower = attrs.lower()
        if ('font-weight' in lower or 'bold' in lower
                or 'color' in lower or 'background' in lower
                or 'class=' in lower):
            return f'{_TARGET_PLACEHOLDER_OPEN}{inner}{_TARGET_PLACEHOLDER_CLOSE}'
        return inner
    s = re.sub(r'<span\b([^>]*)>(.*?)</span\s*>', _span_replace, s,
               flags=re.IGNORECASE | re.DOTALL)

    # 4) <br>/<br/> → 공백 (학습 화면에서 줄바꿈이 깨지는 것보다 공백이 안전)
    s = re.sub(r'<br\s*/?>', ' ', s, flags=re.IGNORECASE)

    # 5) 그 외 모든 HTML 태그 제거
    s = re.sub(r'<[^>]+>', '', s)

    # 6) HTML 엔티티 디코딩
    s = html_unescape(s)

    # 7) placeholder → 실제 strong 태그
    s = s.replace(_TARGET_PLACEHOLDER_OPEN, '<strong class="target-word">')
    s = s.replace(_TARGET_PLACEHOLDER_CLOSE, '</strong>')

    # 8) 빈 strong 태그 제거 + 연속 공백 정리
    s = re.sub(r'<strong class="target-word">\s*</strong>', '', s)
    s = re.sub(r'[ \t]+', ' ', s).strip()
    return s


def validate_word_lengths(parsed_items):
    """
    파싱된 단어 리스트를 검증한다.
    개별 단어가 50자(WORD_MAX_LEN)를 초과하면 거부.
    문제가 없으면 None, 있으면 (status_code, message) 튜플을 반환한다.
    """
    if not parsed_items:
        return None

    for item in parsed_items:
        origin = (item.get('origin') or '').strip()
        if not origin:
            continue
        # 줄바꿈이 들어간 단어는 표 추출이 깨진 케이스(여러 행이 한 셀로 합쳐짐)이므로 거부.
        # DB의 word VARCHAR 길이를 넘지 않더라도 단어 1건이 여러 단어 묶음일 수 있어 차단한다.
        if '\n' in origin or '\r' in origin:
            preview = origin.replace('\n', ' / ').replace('\r', ' / ')[:50]
            return (
                400,
                f'단어 필드에 줄바꿈이 포함된 값이 있습니다: "{preview}". '
                f'파일을 다시 확인해주세요.'
            )
        if len(origin) > WORD_MAX_LEN:
            preview = origin[:30] + ('…' if len(origin) > 30 else '')
            return (
                400,
                f'단어 필드에 너무 긴 값이 있습니다 ({len(origin)}자): "{preview}". '
                f'단어는 {WORD_MAX_LEN}자를 넘지 않도록 해주세요.'
            )

    return None


def _apply_emphasis_to_items(parsed_items):
    """단어장 추가분(parsed_items) 전체의 예문에 강조(<strong class="target-word">)를 일괄 적용한다.

    예문 키는 사용자단 규칙 {origin: 영어, meaning: 한국어}.
    1) 이미 강조된(STRONG 포함) 예문은 skip
    2) spacy/kiwi 로 1차 처리 (무료)
    3) 1차 실패 잔여분만 모아 GPT 배치(30개)로 보정 — GPT 호출 최소화

    parsed_items 의 examples 딕셔너리를 in-place 로 수정한다.
    """
    gpt_batch = []
    gpt_refs = []  # (ex_dict, mode) mode: 'en'|'ko'|'both'

    for item in parsed_items:
        word = item.get('origin', '') or ''
        # _tag_ko 는 문자열 리스트를 기대 → 문자열만 추림 (객체형 meanings 방어)
        meanings = [m for m in (item.get('meanings') or []) if isinstance(m, str)]
        for ex in item.get('examples') or []:
            en_orig = ex.get('origin', '') or ''
            ko_orig = ex.get('meaning', '') or ''
            if not en_orig and not ko_orig:
                continue
            tagged_en, tagged_ko, need_gpt_en, need_gpt_ko = tag_example_pair(
                word, meanings, en_orig, ko_orig)
            ex['origin'] = tagged_en
            ex['meaning'] = tagged_ko
            if need_gpt_en or need_gpt_ko:
                mode = 'both' if (need_gpt_en and need_gpt_ko) else ('en' if need_gpt_en else 'ko')
                gpt_batch.append({'word': word, 'meanings': meanings, 'en': en_orig, 'ko': ko_orig})
                gpt_refs.append((ex, mode))

    BATCH = 30
    for start in range(0, len(gpt_batch), BATCH):
        chunk = gpt_batch[start:start + BATCH]
        refs = gpt_refs[start:start + BATCH]
        tagged_chunk = _tag_batch_gpt(chunk)
        for j, (ex, mode) in enumerate(refs):
            if mode in ('both', 'en'):
                ex['origin'] = tagged_chunk[j]['en']
            if mode in ('both', 'ko'):
                ex['meaning'] = tagged_chunk[j]['ko']


_PREPARED = '_emphasis_prepared'


def prepare_items_for_persist(parsed_items):
    """bulk_persist_vocas 전에 **잠금 밖에서** 끝낼 일 — 예문 강조(spaCy/Kiwi, 필요 시 GPT 호출).

    쓰기 경로는 사용자 단위 잠금(`db_lock.begin_user_tx`) 안에서 단어를 저장한다. 강조는 외부
    호출을 할 수 있어 잠금 안에서 돌리면 같은 사용자의 학습 답안 반영까지 그만큼 기다린다.
    처리한 항목에 표시를 남겨 bulk_persist_vocas 가 두 번 돌리지 않게 한다.
    """
    if not parsed_items:
        return parsed_items
    if get_dict_lang() != 'ja':
        todo = [it for it in parsed_items if not it.get(_PREPARED)]
        if todo:
            _apply_emphasis_to_items(todo)
    for it in parsed_items:
        it[_PREPARED] = True
    return parsed_items


def bulk_persist_vocas(user_id, voca_book_id, parsed_items):
    """
    파싱된 단어 리스트를 UserVoca / UserVocaBookMap에 벌크로 저장한다.
    같은 단어가 이미 UserVoca에 있으면 meanings/examples를 병합한다.
    반환값은 실제로 추가된 매핑 개수.
    """
    if not parsed_items:
        return 0

    lang = get_dict_lang()

    # 예문 강조 자동 생성 (merge 이전 시점에 처리해야 origin/meaning 키 기준 중복제거가 정확)
    # 일본어는 영어 spaCy/kiwi 규칙이 맞지 않아 건너뛴다(ja 태깅은 example_tagging 쪽 ja 분기 담당).
    if lang != 'ja':
        todo = [it for it in parsed_items if not it.get(_PREPARED)]
        if todo:
            _apply_emphasis_to_items(todo)

    # 중복 키 = (user_id, dict_lang, word) — 다른 언어의 같은 표기 단어와 합치지 않는다.
    # DB 유니크가 없는 키라 '있으면 병합, 없으면 INSERT' 가 옳으려면 호출부가
    # `begin_user_tx(user_id)` 로 연 트랜잭션 안이어야 한다(동시 업로드가 같은 단어를 두 번 만들지 않게).
    from app.utils.db_lock import require_user_tx
    require_user_tx(user_id)
    # 뜻 앞머리 품사 약어("n. 환불", "[동] 환불하다")를 텍스트에서 떼고 품사로 따로 둔다 —
    # 엑셀·CSV·구글시트·Anki·Quizlet·단어 추가가 모두 이 함수를 지난다(app/services/meaning_pos.py).
    pos_by_origin = {}
    for item in parsed_items:
        item['meanings'], pmap = clean_meaning_list(item.get('meanings') or [])
        if pmap and item.get('origin'):
            pos_by_origin.setdefault(item['origin'], {}).update(pmap)
    origins = [item['origin'] for item in parsed_items if item.get('origin')]
    existing_vocas = db.session.query(UserVoca).filter(
        UserVoca.user_id == user_id,
        UserVoca.dict_lang == lang,
        UserVoca.word.in_(origins)
    ).all()
    user_voca_dict = {uv.word: uv for uv in existing_vocas}

    new_user_vocas = []
    now = datetime.datetime.utcnow()

    for item in parsed_items:
        origin = item['origin']
        meanings = item.get('meanings', [])
        examples = item.get('examples', [])

        if origin in user_voca_dict:
            uv = user_voca_dict[origin]
            uv.voca_meanings = merge_meanings(uv.voca_meanings, meanings)
            uv.voca_examples = merge_examples(uv.voca_examples, examples)
            uv.updated_at = now
        else:
            uv = UserVoca(
                user_id=user_id,
                voca_id=None,
                word=origin,
                voca_meanings=json.dumps(meanings, ensure_ascii=False),
                voca_examples=json.dumps(examples, ensure_ascii=False),
                data=None,
                dict_lang=lang,
            )
            new_user_vocas.append(uv)
            user_voca_dict[origin] = uv
        if pos_by_origin.get(origin):
            uv.meaning_pos = merge_pos_json(uv.meaning_pos, pos_by_origin[origin])

    if new_user_vocas:
        db.session.add_all(new_user_vocas)
        db.session.flush()

    # 이 단어장에 이미 연결된 단어는 다시 매핑하지 않는다 — DB 의 uq_userbook_voca
    # (user_voca_book_id, user_voca_id) 유니크에 걸려 청크 전체가 500 으로 실패한다(같은 단어를 다시
    # 올리거나, 동시에 보낸 청크 두 개에 같은 단어가 들어 있는 경우).
    seen_voca_ids = {
        r[0] for r in db.session.query(UserVocaBookMap.user_voca_id)
        .filter(UserVocaBookMap.user_voca_book_id == voca_book_id).all()
    }
    book_maps_data = []
    for item in parsed_items:
        origin = item['origin']
        uv = user_voca_dict.get(origin)
        if not uv or uv.id in seen_voca_ids:
            continue
        seen_voca_ids.add(uv.id)
        book_maps_data.append({
            'user_voca_book_id': voca_book_id,
            'user_voca_id': uv.id,
            'voca_meanings': json.dumps(item.get('meanings', []), ensure_ascii=False),
            'voca_examples': json.dumps(item.get('examples', []), ensure_ascii=False),
        })

    if book_maps_data:
        db.session.bulk_insert_mappings(UserVocaBookMap, book_maps_data)

    return len(book_maps_data)


def _collapse_same_word(entries):
    """같은 표기(word)의 항목을 하나로 합친다. entries: [(word, voca_id, meanings, examples)].

    사용자 단어(UserVoca)는 (user, dict_lang, word) 하나로 묶이고 user_voca_book_map 에는
    (user_voca_book_id, user_voca_id) 유니크(uq_userbook_voca)가 있다. 일본어 서점 단어장에는
    같은 표기의 동음이의어(額 がく/ひたい, 上 うえ/かみ/じょう …)가 사전 항목 여러 개로 들어 있어서,
    합치지 않으면 같은 user_voca 로 맵이 두 번 들어가 IntegrityError → 단어장 생성 500 이 났다
    (2026-10 JLPT N3 1·2권 구매 실패). 뜻·예문은 순서를 지키며 중복 없이 합치고, 사전 id 는
    첫 항목 것을 쓴다.
    """
    merged = {}
    for word, voca_id, meanings, examples in entries:
        if not word:
            continue
        cur = merged.get(word)
        if cur is None:
            merged[word] = [voca_id, list(meanings or []), list(examples or [])]
            continue
        if not cur[0] and voca_id:
            cur[0] = voca_id
        cur[1] = json.loads(merge_meanings(json.dumps(cur[1], ensure_ascii=False), meanings or []))
        cur[2] = json.loads(merge_examples(json.dumps(cur[2], ensure_ascii=False), examples or []))
    return [(w, v[0], v[1], v[2]) for w, v in merged.items()]


def build_vocas_for_book(voca_book_id):
    """단어장에 소속된 단어 목록을 API 응답 형식으로 구성"""
    maps = db.session.query(UserVocaBookMap).filter(
        UserVocaBookMap.user_voca_book_id == voca_book_id
    ).all()

    return _serialize_book_maps(maps)


def _serialize_book_maps(maps, enricher=None, pos_lookup=None):
    """UserVocaBookMap 목록 → 단어 응답 리스트. 공통 필드(language, ja: reading/jlpt/...) 포함."""
    if enricher is None:
        enricher = UserWordEnricher(m.user_voca.voca_id for m in maps if m.user_voca)
    if pos_lookup is None:
        pos_lookup = load_dict_meaning_pos(m.user_voca.voca_id for m in maps if m.user_voca)
    vocas = []
    for m in maps:
        user_voca = m.user_voca
        if not user_voca:
            continue

        meanings = json.loads(m.voca_meanings) if m.voca_meanings else []
        examples = json.loads(m.voca_examples) if m.voca_examples else []
        payload = parse_user_voca_data(user_voca.data)
        if is_v1(payload):
            payload = migrate_v1_to_v2(payload)
        fsrs = get_fsrs_state(payload) or dict(DEFAULT_FSRS_NEW)

        item = {
            'vocaIndexId': user_voca.id,
            'vocaId': user_voca.voca_id,
            'origin': user_voca.word,
            'fsrs': fsrs,
            'meanings': meanings,
            # 뜻과 같은 순서/길이의 품사(UD 태그 또는 null) — 화면의 [동사]/[명사] 라벨
            'meaningPos': attach_meaning_pos(user_voca.voca_id, meanings, pos_lookup, user_voca.meaning_pos),
            'examples': enricher.examples(user_voca.voca_id, examples),
            'createdAt': (user_voca.created_at).isoformat() + 'Z' if user_voca.created_at else None,
            'updatedAt': (user_voca.updated_at).isoformat() + 'Z' if user_voca.updated_at else None,
        }
        item.update(enricher.fields(user_voca.voca_id))
        vocas.append(item)

    return vocas


def _iso_z(dt_value):
    """naive UTC datetime -> ISO8601 + 'Z' (None 이면 None)."""
    return dt_value.isoformat() + 'Z' if dt_value else None


def build_voca_book_response(voca_book):
    """UserVocaBook 객체를 API 응답 형식으로 변환"""
    vocas = build_vocas_for_book(voca_book.id)

    return {
        'vocaBookId': str(voca_book.id),
        'vocaBookStoreId': voca_book.bookstore_id,
        'title': voca_book.name,
        'color': json.loads(voca_book.color) if voca_book.color else None,
        'language': voca_book.language or 'en',
        'vocaCount': len(vocas),
        'createdAt': _iso_z(voca_book.created_at),
        'updatedAt': _iso_z(voca_book.updated_at),
        'vocas': vocas,
    }


# 단어장 생성
@voca_books_bp.route('', methods=['POST'])
@jwt_required
def create_voca_book():
    user_id = UUID(g.user_id)
    req = request.get_json()

    title = req.get('title')
    color = req.get('color')
    voca_list = req.get('vocaList', [])
    bookstore_id = req.get('bookstoreId')
    # chargeGem=True 면 서점 가격(bookstore.gem, 서버 값)을 단어장 생성과 **같은 트랜잭션**에서 차감한다.
    # 예전에는 프론트가 /auth/deduct_gem 을 먼저 따로 불러, 생성이 실패하면 보석만 빠졌다.
    # 플래그 없는 옛 웹 번들은 지금처럼 따로 차감하므로 이중 차감되지 않는다.
    # 1.2.0 새 경제(새 앱·출시 스위치 뒤)에서는 클라이언트 플래그와 상관없이 서버가 늘 차감한다 —
    # chargeGem 을 빼고 이 API 를 직접 부르면 서점 단어장을 공짜로 담고 독서왕 보석까지 받던 구멍.
    from app.services.economy import v2_economy
    charge_gem = bool(bookstore_id) and (req.get('chargeGem') is True or v2_economy())

    if not title:
        return jsonify({'code': 400, 'message': '단어장 이름(title)은 필수입니다.'}), 400

    # 단어장 언어는 서버(current_user.learning_lang)가 정한다. payload language 가 다르면 400.
    lang = get_dict_lang()
    mismatch = _lang_mismatch_response(req.get('language'))
    if mismatch:
        return mismatch

    # 단어 길이 검증 (개별 255자 / 평균 50자)
    if voca_list:
        invalid = validate_word_lengths(voca_list)
        if invalid:
            status, msg = invalid
            return jsonify({'code': status, 'message': msg}), status

    charge_book = None
    if charge_gem:
        # 사전 DB 읽기 — 사용자 잠금 전에 끝낸다
        charge_book = db.session.query(Bookstore).filter(Bookstore.id == bookstore_id).first()
        if charge_book is None:
            return jsonify({'code': 404, 'message': '서점 단어장을 찾을 수 없습니다.'}), 404
        # 숨긴(hide='Y') 서점 단어장은 새로 구매할 수 없다(보석 차감 전에 막는다). 이미 산 단어장은 영향 없음.
        if charge_book.hide == 'Y':
            return jsonify({'code': 404, 'message': '판매가 종료된 단어장입니다.'}), 404

    try:
        # 사용자 단위 잠금(`db_lock.begin_user_tx`) — 아래 '기존 UserVoca 조회 → 없으면 INSERT'가
        # 동시 요청에서 같은 단어를 두 번 만들지 않게 한다((user_id, dict_lang, word) 는 DB 유니크가 없다).
        begin_user_tx(user_id)
        gem_after = None
        if charge_book is not None:
            try:
                _, gem_after = change_gem(user_id, -bookstore_price(charge_book.admin_voca_book.word_count if charge_book.admin_voca_book else 0, charge_book.gem), GemReason.BOOK_PURCHASE,
                                          f'단어장 구매: {charge_book.name}', source_type='bookstore')
            except InsufficientGem as e:
                db.session.rollback()
                return jsonify({'code': 400, 'reason': 'gem_short', 'message': '보석이 부족합니다.',
                                'data': {'gem_cnt': e.balance, 'need': e.need}}), 400
        # UserVocaBook 생성
        voca_book = UserVocaBook(
            user_id=user_id,
            bookstore_id=bookstore_id,
            color=json.dumps(color, ensure_ascii=False) if color else json.dumps({'main': '#FF8DD4', 'sub': '#FF8DD44d', 'background': '#FFEFFA'}),
            name=title,
            total_word_cnt=0,
            memorized_word_cnt=0,
            voca_list=None,
            updated_at=None,
            language=lang,
        )
        if bookstore_id:
            _bs = charge_book or db.session.query(Bookstore).filter(Bookstore.id == bookstore_id).first()
            if _bs is not None:
                # 일본어 사전에는 crop_type 컬럼이 없다(models.Bookstore.crop_type 주석) — 영어만 읽는다
                voca_book.crop_type = _bs.crop_type if lang == 'en' else None
        db.session.add(voca_book)
        db.session.flush()

        # vocaList가 있으면 벌크 처리로 최적화
        if voca_list:
            # 같은 표기 항목은 하나로 합친다(_collapse_same_word 참고)
            # 뜻 앞머리 품사 약어는 텍스트에서 떼고 품사로 따로 둔다(app/services/meaning_pos.py)
            pos_by_origin = {}
            for item in voca_list:
                if isinstance(item, dict):
                    item['meanings'], pmap = clean_meaning_list(item.get('meanings') or [])
                    if pmap and item.get('origin'):
                        pos_by_origin.setdefault(item['origin'], {}).update(pmap)
            voca_list = [
                {'origin': w, 'vocaId': vid, 'meanings': m, 'examples': e}
                for w, vid, m, e in _collapse_same_word(
                    (item.get('origin'), payload_voca_id(item), item.get('meanings', []), item.get('examples', []))
                    for item in voca_list
                )
            ]
            # 1. 기존 UserVoca 한 번에 조회 — 중복 키 (user_id, dict_lang, word)
            origins = [item.get('origin') for item in voca_list if item.get('origin')]
            existing_vocas = db.session.query(UserVoca).filter(
                UserVoca.user_id == user_id,
                UserVoca.dict_lang == lang,
                UserVoca.word.in_(origins)
            ).all()

            # 클라이언트가 보낸 사전 id(vocaId/dictionaryId)는 현재 언어 사전에서 단어가 맞을 때만 저장
            valid_voca_pairs = validate_dict_voca_ids(
                [(item.get('origin'), payload_voca_id(item)) for item in voca_list]
            )
            user_voca_dict = {uv.word: uv for uv in existing_vocas}

            user_vocas_to_add = []
            user_vocas_to_update = []
            
            # 2. UserVoca 분류 (추가 vs 수정)
            for item in voca_list:
                origin = item.get('origin')
                if not origin: continue

                meanings = item.get('meanings', [])
                examples = item.get('examples', [])
                voca_id = payload_voca_id(item)
                if (origin, voca_id) not in valid_voca_pairs:
                    voca_id = None

                if origin in user_voca_dict:
                    uv = user_voca_dict[origin]
                    uv.voca_meanings = merge_meanings(uv.voca_meanings, meanings)
                    uv.voca_examples = merge_examples(uv.voca_examples, examples)
                    if not uv.voca_id and voca_id:
                        uv.voca_id = voca_id
                    if pos_by_origin.get(origin):
                        uv.meaning_pos = merge_pos_json(uv.meaning_pos, pos_by_origin[origin])
                    uv.updated_at = datetime.datetime.utcnow()
                    user_vocas_to_update.append(uv)
                else:
                    new_uv = UserVoca(
                        user_id=user_id,
                        voca_id=voca_id,
                        word=origin,
                        voca_meanings=json.dumps(meanings, ensure_ascii=False),
                        voca_examples=json.dumps(examples, ensure_ascii=False),
                        data=None,
                        dict_lang=lang,
                    )
                    if pos_by_origin.get(origin):
                        new_uv.meaning_pos = merge_pos_json(None, pos_by_origin[origin])
                    user_vocas_to_add.append(new_uv)

            # 새 UserVoca 삽입 및 ID 확보
            if user_vocas_to_add:
                db.session.add_all(user_vocas_to_add)
                db.session.flush()
                # 딕셔너리에 새로 추가된 객체들 병합
                for uv in user_vocas_to_add:
                    user_voca_dict[uv.word] = uv

            # 3. UserVocaBookMap 벌크 데이터 구성
            book_maps_data = []
            for item in voca_list:
                origin = item.get('origin')
                if origin not in user_voca_dict: continue
                
                uv = user_voca_dict[origin]
                book_maps_data.append({
                    'user_voca_book_id': voca_book.id,
                    'user_voca_id': uv.id,
                    'voca_meanings': json.dumps(item.get('meanings', []), ensure_ascii=False),
                    'voca_examples': json.dumps(item.get('examples', []), ensure_ascii=False)
                })

            if book_maps_data:
                db.session.bulk_insert_mappings(UserVocaBookMap, book_maps_data)
            
            added_count = len(book_maps_data)

        # bookstoreId가 있고 vocaList가 없으면 admin_voca_book_map에서 단어 자동 복사
        elif bookstore_id:
            bookstore = db.session.query(Bookstore).filter(Bookstore.id == bookstore_id).first()
            added_count = copy_bookstore_words(user_id, voca_book, bookstore, lang)
        else:
            added_count = 0

        # 단어 수 업데이트
        voca_book.total_word_cnt = added_count
        voca_book.updated_at = datetime.datetime.utcnow()

        # 독서왕 업적 — 서점 단어장이면 보유 수(누적)로 진행을 맞춘다. 같은 트랜잭션(User 잠금은
        # 위 begin_user_tx 가 첫 문장으로 잡았다), 보상 보석은 change_gem 으로, 커밋은 아래 한 번.
        # 예전에는 레거시 /user_voca_book/create 에만 있어 서점 구매로는 업적이 오르지 않았다.
        # 응답 gem.before = 구매 차감 후, gem.after = 독서왕 보상 반영 후(커밋 전, 같은 잠금 안에서 읽음).
        completed_goals = []
        gem_before = db.session.query(User.gem_cnt).filter(User.id == user_id).scalar()
        if bookstore_id:
            db.session.flush()
            completed_goals = sync_reading_goal(user_id)
        gem_final = (db.session.query(User.gem_cnt).filter(User.id == user_id).scalar()
                     if completed_goals else gem_before)

        db.session.commit()

        resp = build_voca_book_response(voca_book)
        # gemCnt 는 예전엔 구매 차감 후 잔액(chargeGem 때만) — 이제 독서왕 보상까지 반영한 값(= gem.after).
        if gem_after is not None or completed_goals:
            resp['gemCnt'] = gem_final
        resp['gem'] = {'before': gem_before, 'after': gem_final}
        # 레거시 /user_voca_book/create 와 같은 모양의 goals 배열(이번에 완료된 레벨, 없으면 빈 배열)
        resp['goals'] = goals_payload(completed_goals)
        return jsonify({'code': 201, 'data': resp}), 201

    except Exception:
        db.session.rollback()
        traceback.print_exc()
        return jsonify({'code': 500, 'message': '단어장 생성 중 오류가 발생했습니다.'}), 500


# 단어장에 단어 청크 추가 (대용량 업로드 시 분할 저장용)
@voca_books_bp.route('/<vocaBookId>/vocas', methods=['POST'])
@jwt_required
def append_vocas_to_book(vocaBookId):
    user_id = UUID(g.user_id)
    req = request.get_json() or {}

    try:
        voca_book_id = UUID(str(vocaBookId))
    except ValueError:
        return jsonify({'code': 400, 'message': '잘못된 형식의 단어장 ID입니다.'}), 400

    voca_book = db.session.query(UserVocaBook).filter(
        UserVocaBook.id == voca_book_id,
        UserVocaBook.user_id == user_id
    ).first()

    if not voca_book:
        return jsonify({'code': 404, 'message': '해당 단어장을 찾을 수 없습니다.'}), 404

    if is_purchased_book(voca_book):
        return jsonify({'code': 403, 'message': '구매한 단어장은 변경할 수 없어요.'}), 403

    # 단어장 언어와 현재 학습 언어가 다르면(전환 직후 이전 화면 등) 다른 사전 단어로 섞이므로 거부
    mismatch = _lang_mismatch_response(req.get('language'))
    if mismatch:
        return mismatch
    if (voca_book.language or 'en') != get_dict_lang():
        return jsonify({'code': 400, 'message': '현재 학습 언어의 단어장이 아니에요. 앱을 새로고침해 주세요.'}), 400

    voca_list = req.get('vocaList') or []
    if not isinstance(voca_list, list) or not voca_list:
        return jsonify({'code': 400, 'message': '추가할 단어 목록(vocaList)이 비어 있습니다.'}), 400

    # origin/meanings/examples 형식으로 정규화
    parsed_items = []
    for item in voca_list:
        origin = (item.get('origin') or '').strip()
        if not origin:
            continue
        meanings = item.get('meanings') or []
        examples = item.get('examples') or []
        # 예문 강조 마크업 정규화 (불러오기 외부 호출 시에도 안전하게)
        normalized_examples = []
        for ex in examples:
            norm_ex = {
                'origin': _normalize_target_word(ex.get('origin', '')),
                'meaning': _normalize_target_word(ex.get('meaning', '')),
            }
            # 일본어 예문 후리가나(reading_tokens)는 그대로 보존
            if isinstance(ex, dict) and ex.get('reading_tokens'):
                norm_ex['reading_tokens'] = ex['reading_tokens']
            normalized_examples.append(norm_ex)
        parsed_items.append({
            'origin': origin,
            'meanings': meanings,
            'examples': normalized_examples,
        })

    if not parsed_items:
        return jsonify({'code': 400, 'message': '추가할 유효한 단어가 없습니다.'}), 400

    invalid = validate_word_lengths(parsed_items)
    if invalid:
        status, msg = invalid
        return jsonify({'code': status, 'message': msg}), status

    # 예문 강조는 잠금 밖에서 끝낸다. 그 뒤 사용자 단위 잠금으로 새 트랜잭션을 연다
    # (`db_lock.begin_user_tx`) — 대용량 업로드는 청크를 **동시에** 보내므로, 잠그지 않으면
    # 청크끼리 같은 단어를 두 번 만들고, 각자 옛 스냅샷으로 센 total_word_cnt 를 덮어써 총계가 틀어진다.
    prepare_items_for_persist(parsed_items)
    begin_user_tx(user_id)
    voca_book = db.session.query(UserVocaBook).filter(
        UserVocaBook.id == voca_book_id,
        UserVocaBook.user_id == user_id
    ).first()
    if not voca_book:
        db.session.rollback()
        return jsonify({'code': 404, 'message': '해당 단어장을 찾을 수 없습니다.'}), 404

    try:
        added_count = bulk_persist_vocas(user_id, voca_book.id, parsed_items)

        # 단어장의 total_word_cnt 갱신 (UserVocaBookMap 기준 정확한 카운트)
        new_total = db.session.query(UserVocaBookMap).filter(
            UserVocaBookMap.user_voca_book_id == voca_book.id
        ).count()
        voca_book.total_word_cnt = new_total
        voca_book.updated_at = datetime.datetime.utcnow()

        db.session.commit()

        return jsonify({
            'code': 201,
            'message': f'{added_count}개의 단어가 추가되었습니다.',
            'data': {'addedCount': added_count, 'totalCount': new_total}
        }), 201

    except Exception:
        db.session.rollback()
        traceback.print_exc()
        return jsonify({'code': 500, 'message': '단어 추가 중 오류가 발생했습니다.'}), 500
