from app.utils.book_price import bookstore_price
import json
import logging
import re
from flask import render_template, request, jsonify
from sqlalchemy import text, case, func, bindparam, or_
from app.routes import search_bp
from app.models.models import db, Voca, VocaMeaning, VocaExample, VocaMeaningMap, VocaExampleMap, Bookstore, UserVoca, VocaJa
from app.utils.jwt_utils import optional_user_id
from app.utils.dict_lang import get_dict_lang, dict_schema
from app.utils.word_payload import (
    load_ja_word_extras, load_ja_example_tokens, serialize_voca, serialize_example, apply_word_fields,
)
from app.services.admin_book_refs import load_admin_book_texts
from flask_caching import Cache
from uuid import UUID

cache = Cache()

# @login_required
@search_bp.route('/')
def index():
    # 부분 입력에 따른 단어 검색 기능
    return render_template('index.html')


def _like_prefix(q):
    """LIKE 접두 패턴 — 사용자 입력의 %, _ 는 리터럴로(escape='\\')."""
    return q.replace('\\', '\\\\').replace('%', '\\%').replace('_', '\\_') + '%'


def _build_word_objects(voca_ids):
    """voca_id 목록 → {voca_id: 공통 단어 객체}. 뜻·예문·(ja)읽기/JLPT/후리가나를 일괄 조회.

    단어 객체: {word, pronunciation, meanings:[str], examples:[{id, origin, meaning, reading_tokens?}],
               vocaId, language, (ja) reading, romaji, jlpt}
    """
    if not voca_ids:
        return {}

    words = db.session.query(Voca).filter(Voca.id.in_(voca_ids)).all()

    meanings = (db.session.query(VocaMeaningMap.voca_id, VocaMeaning.meaning, VocaMeaning.pos)
                .join(VocaMeaning, VocaMeaningMap.meaning_id == VocaMeaning.id)
                .filter(VocaMeaningMap.voca_id.in_(voca_ids))
                .all())

    examples = (db.session.query(VocaExampleMap.voca_id, VocaExample.id, VocaExample.exam_en, VocaExample.exam_ko)
                .join(VocaExample, VocaExampleMap.example_id == VocaExample.id)
                .filter(VocaExampleMap.voca_id.in_(voca_ids))
                .all())

    extras = load_ja_word_extras(voca_ids)
    tokens_map = load_ja_example_tokens([e[1] for e in examples])

    word_map = {w.id: serialize_voca(w, extras=extras) for w in words}
    for w in word_map.values():
        w['meaningPos'] = []   # meanings 와 같은 순서/길이의 품사(UD 태그 또는 null)

    for voca_id, meaning, pos in meanings:
        if voca_id in word_map and meaning not in word_map[voca_id]['meanings']:
            word_map[voca_id]['meanings'].append(meaning)
            word_map[voca_id]['meaningPos'].append(pos if pos and pos != 'X' else None)

    for voca_id, example_id, exam_en, exam_ko in examples:
        if voca_id not in word_map:
            continue
        example_data = serialize_example(example_id, exam_en, exam_ko, tokens_map)
        if example_data not in word_map[voca_id]['examples']:
            word_map[voca_id]['examples'].append(example_data)

    return word_map

## 영어(단어) 부분 검색
@search_bp.route('/partial/en', methods=['GET'])
def search_word_en():

    partial_word = request.args.get('word')

    if not partial_word:
        return jsonify(['잘못된 요청'])

    if get_dict_lang() == 'ja':
        # 일본어 사전: 표기(voca.word) 또는 읽기(voca_ja.reading, 가나 입력) 접두 일치.
        # 정렬: 완전 일치 > JLPT 등급 있는 단어 > 짧은 표기 > 표기 순. 최소 길이 1.
        q = partial_word.strip()
        if not q:
            return jsonify({'code': 200, 'data': []}), 200
        pattern = _like_prefix(q)
        id_rows = (db.session.query(Voca.id)
                   .outerjoin(VocaJa, VocaJa.voca_id == Voca.id)
                   .filter(or_(Voca.word.like(pattern, escape='\\'),
                               VocaJa.reading.like(pattern, escape='\\')))
                   .order_by(
                       case((or_(Voca.word == q, VocaJa.reading == q), 0), else_=1),
                       case((VocaJa.jlpt.is_(None), 1), else_=0),
                       func.char_length(Voca.word).asc(),
                       Voca.word.asc(),
                   )
                   .limit(10)
                   .all())
    else:
        search_pattern = f'{partial_word}%'

        # 유사도 순 정렬: 완전 일치 > 짧은 단어(쿼리에 가까움) > 알파벳 순
        id_rows = (db.session.query(Voca.id)
                   .filter(Voca.word.like(search_pattern))
                   .order_by(
                       case((Voca.word == partial_word, 0), else_=1),
                       func.length(Voca.word).asc(),
                       Voca.word.asc()
                   )
                   .limit(10)
                   .all())
    voca_ids = [r[0] for r in id_rows]

    if not voca_ids:
        return jsonify({'code': 200, 'data': []}), 200

    word_map = _build_word_objects(voca_ids)

    # voca_ids 순서(유사도순)대로 최종 데이터 구성
    data = [word_map[vid] for vid in voca_ids if vid in word_map]

    return jsonify({'code': 200, 'data': data}), 200


## 한글(뜻) 부분 검색
# 1. 초성만 검색('ㄱ')  2. 글자+초성 검색('구ㄱ')  3. 글자 검색('구급차')
@search_bp.route('/partial/ko', methods=['GET'])
def search_word_korean():
    partial_word = request.args.get('word')

    if not partial_word:
        return jsonify({'code': 400, 'message': '잘못된 요청입니다.'}), 400

    # 입력 검증 — 한글 음절/초성/공백만 허용(검색 의미상 충분). 정규식 메타문자 등은
    # REGEXP 패턴을 깨뜨려 DB 오류를 유발할 수 있으므로 사전 차단하고, 길이도 상한.
    if len(partial_word) > 20 or not all(
        is_hangul(c) or is_initial(c) or c.isspace() for c in partial_word
    ):
        return jsonify({'code': 400, 'message': '잘못된 요청입니다.'}), 400

    word_split = list(partial_word) # 한 글자씩 담기
    first_char = word_split[0]
    last_char = word_split[-1]

    if identify_character(first_char) == '초성':
        # 전체 초성인 경우 (초성이 아닌 글자가 섞이면 해당 글자는 그대로 escape — ValueError 방지)
        regex_pattern = '^' + ''.join(
            get_unicode_range_for_initial(w) if is_initial(w) else re.escape(w)
            for w in word_split
        )
    elif identify_character(first_char) == '한글' and identify_character(last_char) == '초성':
        # 마지막 글자만 초성일 경우
        regex_pattern = '^' + re.escape(''.join(partial_word[:-1])) + get_unicode_range_for_initial(last_char)
    elif identify_character(first_char) == '한글' and identify_character(last_char) == '한글':
        # 한글인 경우
        regex_pattern = re.escape(partial_word) + '.*'
    else:
        return jsonify({'code': 400, 'message': '잘못된 요청입니다.'}), 400
    
    # 1. 매치된 meaning들을 유사도 순으로 가져와서 voca_id 순서 추출 (중복 제거, 최대 10개 voca)
    # NOTE: 사전 schema prefix 명시(dict_schema() — 현재 언어 사전) — text()는 default bind(heyvoca_user)로 실행된다.
    S = dict_schema()
    match_query = text(f"""
        SELECT voca_meaning.meaning, voca_meaning_map.voca_id
        FROM {S}.voca_meaning
        JOIN {S}.voca_meaning_map ON voca_meaning.id = voca_meaning_map.meaning_id
        WHERE REPLACE(voca_meaning.meaning, ' ', '') REGEXP :pattern
        ORDER BY
            CASE WHEN REPLACE(voca_meaning.meaning, ' ', '') = :exact THEN 0 ELSE 1 END,
            CASE WHEN REPLACE(voca_meaning.meaning, ' ', '') LIKE :starts_with THEN 0 ELSE 1 END,
            CHAR_LENGTH(voca_meaning.meaning) ASC,
            voca_meaning.meaning ASC
        LIMIT 30
    """)
    matched = db.session.execute(match_query, {
        'pattern': regex_pattern,
        'exact': partial_word,
        'starts_with': f'{partial_word}%',
    }).fetchall()

    # 유사도 순으로 중복 없이 voca_id 수집 (매치된 대표 의미도 기억)
    voca_ids = []
    matched_meaning_map = {}  # voca_id -> 매치된 의미(첫 번째, 가장 유사도 높음)
    for row in matched:
        if row.voca_id not in matched_meaning_map:
            matched_meaning_map[row.voca_id] = row.meaning
            voca_ids.append(row.voca_id)
        if len(voca_ids) >= 10:
            break

    if not voca_ids:
        return jsonify({'code': 200, 'data': []}), 200

    # 2~3. voca들의 전체 정보(모든 meanings + examples) 조회 + 단어별 그룹핑
    word_map = _build_word_objects(voca_ids)

    # 4. 각 단어의 meanings에서 매치된 의미를 맨 앞으로 이동 (검색한 의미가 우선 노출)
    for vid, w in word_map.items():
        matched_meaning = matched_meaning_map.get(vid)
        if matched_meaning and matched_meaning in w['meanings']:
            i = w['meanings'].index(matched_meaning)
            w['meanings'].insert(0, w['meanings'].pop(i))
            if len(w.get('meaningPos') or []) > i:
                w['meaningPos'].insert(0, w['meaningPos'].pop(i))

    # 5. voca_ids 순서(유사도순)대로 최종 데이터 구성
    data = [word_map[vid] for vid in voca_ids if vid in word_map]

    return jsonify({'code': 200, 'data': data}), 200


# 한글 자음 리스트
#CHO = [chr(i) for i in range(0x1100, 0x1113)]  # 초성
CHO = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ',
        'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ']

# 초성인지 확인하는 함수
# 맞으면 True, 아니면 False 반환
def is_initial(char):
    return char in CHO

# 글자인지 확인하는 함수
# 맞으면 True, 아니면 False 반환
def is_hangul(char):
    return '가' <= char <= '힣'

def identify_character(char):
    if is_initial(char):
        return '초성'
    elif is_hangul(char):
        return '한글'
    else:
        return '기타'

# 초성에 해당하는 유니코드 범위 반환 함수
def get_unicode_range_for_initial(char):
    initial_index = CHO.index(char)
    start = chr(0xAC00 + initial_index * 21 * 28) # 가
    end = chr(0xAC00 + (initial_index + 1) * 21 * 28 - 1) # 깋
    return f'[{start}-{end}]' # [가-깋]


## 서점 "추천" 탭 (이슈 #25 8차) ─────────────────────────────────────────
# 사용자 수준(θ) — /study/log 가 user_skill_profile 에 저장·갱신한다.
# 프로필이 없으면 가입 시 고른 level_id 로 초기값, 그것도 없으면 None(추천 탭 숨김).
_BOOKSTORE_RECOMMEND_MAX = 8      # 추천 탭에 보여줄 최대 권수
_BOOKSTORE_RECOMMEND_PER_SERIES = 2  # "Day NN"·"N탄"·"N권" 시리즈는 같은 묶음에서 최대 2권
_SERIES_RE = re.compile(r'(day\s*\d+|\d+\s*(탄|권|편))', re.IGNORECASE)
_JLPT_RE = re.compile(r'\bN([1-5])\b', re.IGNORECASE)


def _user_theta(user_id, lang):
    from app.models.models import UserSkillProfile, User
    from app.services import skill_level as SL
    uid = UUID(user_id)
    prof = UserSkillProfile.query.filter_by(user_id=uid, lang=lang).first()
    if prof is not None and prof.theta is not None:
        return float(prof.theta)
    user = db.session.get(User, uid) if hasattr(db.session, 'get') else User.query.get(uid)
    if user is not None and user.level_id in SL.LEVEL_ID_THETA:
        return SL.LEVEL_ID_THETA[user.level_id]
    return None


def _bookstore_book_scores(lang, rows):
    """bookstore_id → 난이도 점수(0~100, θ 와 같은 척도)."""
    from app.services import skill_level as SL
    if lang == 'ja':
        # 일본어 서점은 JLPT 단어장뿐이라 이름의 N5~N1 을 등급 대표 점수로 쓴다.
        out = {}
        for row in rows:
            m = _JLPT_RE.search(row.bookstore_name or '')
            if m:
                out[row.bookstore_id] = float(SL.RANK_CENTER[SL.JLPT_RANK['N' + m.group(1)]])
        return out
    from app.services.book_level import book_levels
    return {b['bookstore_id']: float(b['score']) for b in book_levels()}


def _bookstore_recommend_ranks(user_id, lang, rows, not_owned_map):
    """수준에 맞는 서점 단어장 → {bookstore_id: 1..N}. 수준 정보가 없으면 {}.

    θ 와 가까운 순(살짝 쉬운 쪽 우선 — 어려운 쪽은 거리 1.5배). 이미 다 가진 단어장은 뺀다.
    한 시리즈(Day 01~30 등)가 추천을 다 차지하지 않게 시리즈당 2권까지만.
    """
    theta = _user_theta(user_id, lang)
    if theta is None:
        return {}
    scores = _bookstore_book_scores(lang, rows)
    cands = []
    for row in rows:
        score = scores.get(row.bookstore_id)
        if score is None or row.hide == 'Y':
            continue
        if not_owned_map.get(row.admin_voca_book_id, 1) == 0:
            continue
        dist = (theta - score) if score <= theta else (score - theta) * 1.5
        cands.append((dist, row.bookstore_id, row.bookstore_name or ''))
    cands.sort()
    ranks, series_cnt = {}, {}
    for _dist, bid, name in cands:
        series = _SERIES_RE.sub('#', name).strip().lower()
        if series_cnt.get(series, 0) >= _BOOKSTORE_RECOMMEND_PER_SERIES:
            continue
        series_cnt[series] = series_cnt.get(series, 0) + 1
        ranks[bid] = len(ranks) + 1
        if len(ranks) >= _BOOKSTORE_RECOMMEND_MAX:
            break
    return ranks


## 서점 데이터 API
# bookstore, admin_voca_book, admin_voca_book_map 테이블의 데이터를 가져옴
# 로그인 사용자에게는 항목마다 recommendRank(추천 탭 순서, 아니면 null)를 붙인다.
@search_bp.route('/bookstore', methods=['GET'])
def search_bookstore_all():
    # 선택적 인증 — 비로그인도 이 API를 부를 수 있다. 토큰이 없거나 무효해도 401을 내지
    # 않고 그냥 게스트로 취급한다(notOwnedCount만 null로 내려간다).
    user_id = optional_user_id()
    # 현재 언어 서점 — 인증이면 user.learning_lang, 게스트면 ?lang= (before_request 가 확정)
    lang = get_dict_lang()
    S = dict_schema()

    # MySQL용 쿼리 (단어 목록 제외)
    # NOTE: 사전 schema prefix 필수 (default bind = heyvoca_user)
    # 카테고리는 bookstore_category.sort_order 기준 정렬 (없으면 999)
    # admin_voca_book_id 는 화면에는 안 나가지만 notOwnedCount 계산에 필요해 추가했다.
    query = text(f"""
        SELECT
            bs.id AS bookstore_id,
            bs.name AS bookstore_name,
            bs.downloads,
            bs.category,
            bs.color,
            bs.hide,
            bs.gem,
            bs.admin_voca_book_id,
            COALESCE(avb.word_count, 0) AS word_count,
            COALESCE(bc.sort_order, 999) AS category_sort_order
        FROM {S}.bookstore bs
        JOIN {S}.admin_voca_book avb ON bs.admin_voca_book_id = avb.id
        LEFT JOIN {S}.bookstore_category bc ON bc.category = bs.category
        WHERE bs.hide <> 'Y'
        GROUP BY bs.id, bc.sort_order
        ORDER BY category_sort_order ASC, bs.id ASC
    """)

    # 데이터 조회
    rows = db.session.execute(query).fetchall()

    # 로그인 사용자만 서점별 "미보유 단어 수"를 계산한다. 서점 수만큼 쿼리를 돌리면
    # (N+1) 서점이 늘어날 때마다 이 API가 느려지므로, 사용자 보유 voca_id 집합 1쿼리 +
    # 사전 DB의 book→voca 매핑 1쿼리(IN절)로 끝내고 차집합은 파이썬에서 계산한다.
    # cross-schema(heyvoca_user ↔ heyvoca_dict) JOIN/FK는 규칙상 금지돼 있어 이 방식이 맞다.
    # voca.id 는 언어별 사전마다 따로 매겨지므로 보유 집합은 현재 언어(dict_lang) 단어로 한정한다.
    not_owned_map = {}
    if user_id:
        book_ids = [row.admin_voca_book_id for row in rows]
        if book_ids:
            owned_rows = (
                db.session.query(UserVoca.voca_id)
                .filter(UserVoca.user_id == UUID(user_id),
                        UserVoca.dict_lang == lang,
                        UserVoca.voca_id.isnot(None))
                .all()
            )
            owned_ids = {r[0] for r in owned_rows}

            map_query = text(f"""
                SELECT book_id, voca_id
                FROM {S}.admin_voca_book_map
                WHERE book_id IN :book_ids
            """).bindparams(bindparam('book_ids', expanding=True))
            map_rows = db.session.execute(map_query, {'book_ids': book_ids}).fetchall()

            book_voca_map = {}
            for book_id, voca_id in map_rows:
                book_voca_map.setdefault(book_id, set()).add(voca_id)

            for book_id, voca_ids in book_voca_map.items():
                not_owned_map[book_id] = len(voca_ids - owned_ids)

    # 추천 탭 — 실패해도 서점 목록은 그대로 내려간다(추천만 빠짐).
    recommend_map = {}
    if user_id:
        try:
            recommend_map = _bookstore_recommend_ranks(user_id, lang, rows, not_owned_map)
        except Exception:
            logging.getLogger(__name__).exception('서점 추천 계산 실패')

    # 결과 가공
    final_results = []
    for row in rows:
        # color 처리
        color_data = row.color
        if isinstance(color_data, str):
            color_data = json.loads(color_data)

        not_owned_count = not_owned_map.get(row.admin_voca_book_id, 0) if user_id else None

        final_results.append({
            "id": row.bookstore_id,
            "name": row.bookstore_name,
            "downloads": row.downloads,
            "category": row.category,
            "color": color_data,
            "hide": row.hide,
            "gem": bookstore_price(row.word_count, row.gem),
            "vocaCount": row.word_count,
            "notOwnedCount": not_owned_count,
            "language": lang,
            "recommendRank": recommend_map.get(row.bookstore_id),
        })

    return jsonify({'code': 200, 'data': final_results}), 200


## 서점 단어장 상세 데이터 API
@search_bp.route('/bookstore/<int:bookstoreId>', methods=['GET'])
def get_bookstore_detail(bookstoreId):
    lang = get_dict_lang()
    # 서점 및 연결된 단어장 정보 조회
    bookstore = db.session.query(Bookstore).filter_by(id=bookstoreId).first()
    
    if not bookstore:
        return jsonify({'code': 404, 'message': '해당하는 서점이 없습니다.'}), 404

    # 단어 목록 조회 — 사전 schema prefix 필수 (default bind = heyvoca_user)
    # 2026-09 구조 개편: en/ja 모두 admin_voca_book_map_meaning/_example(사전 참조)에서
    # 뜻/예문을 배치 조회한다(load_admin_book_texts, en/ja 공용). ja 예문의 reading_tokens는
    # 그 안에서 voca_example_ja를 추가 조회해 붙인다.
    S = dict_schema()
    if lang == 'ja':
        ja_cols = ", vj.reading, vj.romaji, vj.jlpt"
        ja_join = f"LEFT JOIN {S}.voca_ja vj ON vj.voca_id = v.id"
    else:
        ja_cols, ja_join = "", ""
    query = text(f"""
        SELECT
            v.id,
            avbm.id AS map_id,
            v.word AS origin,
            v.pronunciation
            {ja_cols}
        FROM {S}.admin_voca_book_map avbm
        JOIN {S}.voca v ON avbm.voca_id = v.id
        {ja_join}
        WHERE avbm.book_id = :admin_voca_book_id
        ORDER BY avbm.id
    """)

    rows = db.session.execute(query, {'admin_voca_book_id': bookstore.admin_voca_book_id}).fetchall()

    texts_by_map = load_admin_book_texts([row.map_id for row in rows], lang)

    # 결과 가공
    vocas = []
    for row in rows:
        texts = texts_by_map.get(row.map_id, {'meanings': [], 'examples': []})
        item = {
            "id": row.id,
            "vocaId": row.id,
            "origin": row.origin,
            "pronunciation": row.pronunciation,
            "meanings": texts['meanings'],
            "meaningPos": texts.get('meaning_pos') or [],
            "examples": texts['examples'],
        }
        extras = ({row.id: {'reading': row.reading, 'romaji': row.romaji, 'jlpt': row.jlpt}}
                  if lang == 'ja' else None)
        vocas.append(apply_word_fields(item, row.id, extras, lang))

    # color 처리
    color_data = bookstore.color
    if isinstance(color_data, str):
        color_data = json.loads(color_data)

    return jsonify({
        'code': 200,
        'data': {
            "id": bookstore.id,
            "name": bookstore.name,
            "category": bookstore.category,
            "downloads": bookstore.downloads,
            "gem": bookstore_price(bookstore.admin_voca_book.word_count if bookstore.admin_voca_book else 0, bookstore.gem),
            "color": color_data,
            "vocaCount": bookstore.admin_voca_book.word_count,
            "language": lang,
            "words": vocas
        }
    }), 200
