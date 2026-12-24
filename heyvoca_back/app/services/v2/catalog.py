"""v2 내 단어장 · 사전 · 상점. 기존 라우트(서점·단어장·사전 검색)를 같은 요청 안에서 그대로 부른다.

- 단어장 만들기·단어 추가·서점 구매(보석 차감 + 단어장 생성 한 트랜잭션)는 기존 /vocaBooks 본문을 쓴다
  → 독서왕 업적·보석 원장·사전 정규화가 기존과 똑같이 남는다.
- 아이템은 기존 농장 상점(farm_v2.shop) — 지금 실제로 있는 아이템은 '연속 학습 보호권' 하나다.
"""
import json
import re
from uuid import UUID

from flask import current_app, request
from sqlalchemy import func, or_

from app import db
from app.models.models import UserVoca, UserVocaBook, UserVocaBookMap, FarmItem

# 상점 카테고리 → 단어장 표지 그림(assets/hv/shop/<키>@2x.webp). 없는 카테고리는 bk_theme(별).
COVER_BY_CATEGORY = {
    '기초': 'bk_basic', '일상생활': 'bk_daily', '여행': 'bk_travel', '음식': 'bk_food', '의료': 'bk_medical',
    'TOEIC': 'bk_toeic', '토익': 'bk_toeic', '수능': 'bk_suneung', '교육': 'bk_edu', '비즈니스': 'bk_biz',
}


def cover_of(category):
    c = str(category or '')
    if c in COVER_BY_CATEGORY:
        return COVER_BY_CATEGORY[c]
    if 'JLPT' in c.upper() or '일본' in c:
        return 'bk_jlpt'
    return 'bk_theme'
SHOP_SHOW = 60          # 상점 단어장 상세에서 보여 주는 단어 수(나머지는 '외 N개')
BOOK_WORDS_MAX = 2000   # 내 단어장 단어 목록 최대

# 상점 학습 아이템 — 실제로 살 수 있는 건 보호권(sku shield_1). 나머지는 기획 단계라 '준비 중'.
ITEMS = [
    {'key': 'shield', 'sku': 'shield_1', 'item_type': FarmItem.SHIELD, 'name': '연속 학습 보호권',
     'desc': '학습을 하루 쉬어도 연속 학습 일수가 유지돼요!', 'tone': 'yellow', 'badge': '인기'},
    {'key': 'combo', 'sku': 'combo_1', 'item_type': FarmItem.COMBO, 'name': '콤보 방패',
     'desc': '문제를 1번 틀려도 콤보가 초기화되지 않아요!', 'tone': 'mint'},
    {'key': 'hint', 'sku': 'hint_1', 'item_type': FarmItem.HINT, 'name': '힌트 돋보기',
     'desc': '도저히 모를 때 첫 글자나 예문 힌트를 보여 줘요', 'tone': 'peach'},
]
FREE_HINTS_PER_DAY = 3   # 힌트는 하루 3번까지 무료, 그 뒤로 힌트 돋보기 1개씩
NEW_BOOK_COLOR = {'main': '#FF8DD4', 'sub': '#FFD2EF', 'background': '#FFEFFA'}


class CatalogError(Exception):
    def __init__(self, code, message, status=400):
        super().__init__(message)
        self.code, self.message, self.status = code, message, status


def _call(view, method='GET', path='/', json_body=None, query=None, **view_args):
    """기존 라우트 본문 호출 — 인증 헤더를 그대로 넘긴다(선택 인증 라우트가 사용자를 알아보게)."""
    app = current_app._get_current_object()
    fn = getattr(view, '__wrapped__', view)
    headers = {}
    if request and request.headers.get('Authorization'):
        headers['Authorization'] = request.headers['Authorization']
    with app.test_request_context(path, method=method, json=json_body, query_string=query, headers=headers):
        rv = fn(**view_args)
        status = 200
        if isinstance(rv, tuple):
            rv, status = rv[0], rv[1]
        body = rv.get_json(silent=True) if hasattr(rv, 'get_json') else rv
    return status, body if isinstance(body, dict) else {'data': body}


def _plain(text):
    from app.services.v2.learn_words import plain
    return plain(text)


def _loads(raw, default):
    if raw is None:
        return default
    if isinstance(raw, (list, dict)):
        return raw
    try:
        return json.loads(raw)
    except Exception:
        return default


def _lang():
    from app.utils.dict_lang import get_dict_lang
    return get_dict_lang()


def _cover(book):
    if book.bookstore_id:
        from app.models.models import Bookstore
        cat = db.session.query(Bookstore.category).filter(Bookstore.id == book.bookstore_id).scalar()
        return cover_of(cat)
    return 'it_emptybook'


def _my_books_query(user_id):
    return (db.session.query(UserVocaBook)
            .filter(UserVocaBook.user_id == user_id, UserVocaBook.language == _lang(),
                    UserVocaBook.book_kind == 'normal'))


# ── 내 단어장 ──

def my_books(user_id):
    books = _my_books_query(user_id).order_by(func.coalesce(UserVocaBook.updated_at, UserVocaBook.created_at).desc(),
                                             UserVocaBook.created_at.desc()).all()
    ids = [b.id for b in books]
    counts = dict(db.session.query(UserVocaBookMap.user_voca_book_id, func.count(UserVocaBookMap.id))
                  .filter(UserVocaBookMap.user_voca_book_id.in_(ids or [UUID(int=0)]))
                  .group_by(UserVocaBookMap.user_voca_book_id).all())
    all_count = (db.session.query(func.count(func.distinct(UserVocaBookMap.user_voca_id)))
                 .filter(UserVocaBookMap.user_voca_book_id.in_(ids or [UUID(int=0)])).scalar() or 0)
    return {
        'all_count': int(all_count),
        'books': [{'id': str(b.id), 'title': b.name, 'cover': _cover(b), 'count': int(counts.get(b.id, 0)),
                   'store': bool(b.bookstore_id)} for b in books],
    }


def _pos_fields(pos_list):
    """뜻마다의 품사 태그 → {meaningPos: 한국어 라벨 배열, pos: 겹치지 않게 이은 값('명사·동사'), 모르면 ''}."""
    from app.services.v2.learn_words import pos_label
    labels = [pos_label([p]) for p in pos_list]
    return {'meaningPos': labels, 'pos': '·'.join(dict.fromkeys(x for x in labels if x))}


def _word_rows(book_ids):
    """내 단어장 단어 줄. 사전 뜻 품사는 user_voca 에 없으므로 사전에서 한 번에 찾는다(직접 적은 품사가 우선)."""
    from app.services.meaning_pos import load_dict_meaning_pos, attach_meaning_pos
    from app.services.v2.learn_words import meaning_text
    rows = (db.session.query(UserVoca.id, UserVoca.word, UserVoca.voca_meanings, UserVoca.voca_id,
                             UserVocaBookMap.voca_meanings, UserVoca.meaning_pos, UserVoca.dict_lang)
            .join(UserVocaBookMap, UserVocaBookMap.user_voca_id == UserVoca.id)
            .filter(UserVocaBookMap.user_voca_book_id.in_(book_ids or [UUID(int=0)]))
            .order_by(UserVocaBookMap.id.asc()).limit(BOOK_WORDS_MAX).all())
    # voca_id 는 언어별 사전에서 겹친다 — 지금 사전 언어의 단어만 사전 품사를 찾는다
    lang = _lang()
    lookup = load_dict_meaning_pos((r[3] for r in rows if r[6] == lang), include_ja=True)
    seen, out = set(), []
    for uv_id, word, meanings, voca_id, map_meanings, explicit, dict_lang in rows:
        if uv_id in seen or not word:
            continue
        seen.add(uv_id)
        ms = _loads(map_meanings, None) or _loads(meanings, [])
        ms = [str(m) for m in ms if m][:2]
        pos = attach_meaning_pos(voca_id if dict_lang == lang else None, ms, lookup, explicit)
        out.append({'id': uv_id, 'word': word, 'meaning': meaning_text(ms), **_pos_fields(pos)})
    return out


def book_words(user_id, book_id):
    if book_id == 'all':
        ids = [b.id for b in _my_books_query(user_id).all()]
        words = sorted(_word_rows(ids), key=lambda w: w['word'].lower())
        return {'id': 'all', 'title': '내 모든 단어', 'cover': None, 'words': words}
    try:
        bid = UUID(str(book_id))
    except ValueError:
        raise CatalogError('not_found', '단어장을 찾을 수 없어요.', 404)
    book = _my_books_query(user_id).filter(UserVocaBook.id == bid).first()
    if book is None:
        raise CatalogError('not_found', '단어장을 찾을 수 없어요.', 404)
    return {'id': str(book.id), 'title': book.name, 'cover': _cover(book), 'store': bool(book.bookstore_id),
            'words': _word_rows([book.id])}


def create_book(user_id, title):
    from app.routes.voca_books import create_voca_book
    title = str(title or '').strip()[:36]
    if not title:
        raise CatalogError('invalid_title', '단어장 이름을 적어 주세요.')
    status, body = _call(create_voca_book, 'POST', '/vocaBooks',
                         json_body={'title': title, 'color': NEW_BOOK_COLOR, 'vocaList': []})
    if status >= 300:
        raise CatalogError('create_failed', body.get('message') or '단어장을 만들지 못했어요.', status)
    d = body.get('data') or {}
    return {'id': d.get('vocaBookId') or d.get('id'), 'books': my_books(user_id)}


def _my_book(user_id, book_id):
    try:
        bid = UUID(str(book_id))
    except ValueError:
        raise CatalogError('not_found', '단어장을 찾을 수 없어요.', 404)
    book = _my_books_query(user_id).filter(UserVocaBook.id == bid).first()
    if book is None:
        raise CatalogError('not_found', '단어장을 찾을 수 없어요.', 404)
    return book


def rename_book(user_id, book_id, title):
    """이름 바꾸기 — 기존 PATCH /user-voca-book/update 본문을 그대로 쓴다(서점 단어장도 이름은 바꿀 수 있다)."""
    from app.routes.user_voca_book import update_user_voca_book
    book = _my_book(user_id, book_id)
    title = str(title or '').strip()[:36]
    if not title:
        raise CatalogError('invalid_title', '단어장 이름을 적어 주세요.')
    status, body = _call(update_user_voca_book, 'PATCH', '/user-voca-book/update', json_body={'id': str(book.id), 'title': title})
    if status >= 300:
        raise CatalogError('rename_failed', body.get('message') or '이름을 바꾸지 못했어요.', status)
    return {'id': str(book.id), 'title': title, **my_books(user_id)}


def delete_book(user_id, book_id):
    """삭제 — 기존 DELETE /user-voca-book/delete(다른 단어장에 없는 단어는 학습 기록까지 지운다)."""
    from app.routes.user_voca_book import delete_user_voca_book
    book = _my_book(user_id, book_id)
    status, body = _call(delete_user_voca_book, 'DELETE', '/user-voca-book/delete', json_body={'id': str(book.id)})
    if status >= 300:
        raise CatalogError('delete_failed', body.get('message') or '단어장을 지우지 못했어요.', status)
    _fresh_pool(user_id)
    return my_books(user_id)


# ── 사전 ──

def _korean(q):
    return any('가' <= ch <= '힣' or 'ㄱ' <= ch <= 'ㆎ' for ch in q)


# 영어 검색에서 무시하는 글자 — 띄어쓰기·하이픈·아포스트로피·마침표 (part time = part-time = parttime)
_IGNORED = (' ', '-', "'", '’', '.')
SUGGEST_MAX = 10
TYPO_UNDER = 5        # 결과가 이보다 적을 때만 한 글자 틀린 철자를 보충한다
TYPO_MIN_LEN = 4


def _norm(text):
    return re.sub(r"[\s\-'’‘.]", '', str(text or '').lower())


def _norm_col(col):
    for ch in _IGNORED:
        col = func.replace(col, ch, '')
    return col


def _like(text):
    return text.replace('\\', '\\\\').replace('%', '\\%').replace('_', '\\_')


def _starts(col, letters):
    """첫 글자 범위로 먼저 좁힌다(word 인덱스 사용). 기호로 시작하는 표제어('-ing' 등)는 따로 포함."""
    return or_(*[col.like(_like(c) + '%', escape='\\') for c in sorted(set(letters)) + ["'", '-', '.']])


def _one_typo(a, b):
    """글자 하나 바뀜·빠짐·더 들어감, 또는 이웃 두 글자 순서 바뀜."""
    if a == b or abs(len(a) - len(b)) > 1:
        return False
    i = 0
    while i < min(len(a), len(b)) and a[i] == b[i]:
        i += 1
    if len(a) == len(b):
        return a[i + 1:] == b[i + 1:] or (a[i:i + 2] == b[i:i + 2][::-1] and a[i + 2:] == b[i + 2:])
    short, long_ = (a, b) if len(a) < len(b) else (b, a)
    return short[i:] == long_[i + 1:]


def _typo_rank(typed, word):
    """흔한 실수부터: 겹글자 빠뜨림 > 순서 뒤바뀜 > 글자 빠뜨림 > 다른 글자 > 글자 더 침."""
    if len(word) > len(typed):
        i = next((i for i, (a, b) in enumerate(zip(typed, word)) if a != b), len(typed))
        return 0 if word[i] in (word[i - 1:i], word[i + 1:i + 2]) else 2
    if len(word) < len(typed):
        return 4
    return 1 if sorted(word) == sorted(typed) else 3


def _english_ids(q, base_words):
    """기존 결과(base_words) 뒤에 보충할 voca id. (맨 앞에 둘 것, 뒤에 붙일 것)

    순서: 표기 그대로 일치 > 기호를 뺀 일치 > 기존 앞부분 일치 > 기호를 뺀 앞부분 > 가운데 단어 > 한 글자 오타.
    """
    from app.models.models import Voca
    qn = _norm(q)
    if not qn:
        return [], []
    norm = _norm_col(Voca.word)
    seen = {w.lower() for w in base_words}
    front, back = [], []

    def take(rows, out):
        for vid, word in rows:
            if word.lower() not in seen:
                seen.add(word.lower())
                out.append(vid)

    def total():
        return len(front) + len(base_words) + len(back)

    prefix = (db.session.query(Voca.id, Voca.word)
              .filter(_starts(Voca.word, qn[0]), norm.like(_like(qn) + '%', escape='\\')))
    rows = prefix.order_by((norm == qn).desc(), func.length(Voca.word), Voca.word).limit(SUGGEST_MAX * 2).all()
    if not any(w.lower() == q.lower() for w in base_words):
        take([r for r in rows if _norm(r[1]) == qn], front)
    take(rows, back)

    if total() < SUGGEST_MAX and len(qn) >= 3:
        # 가운데 단어 — 여러 단어로 된 표제어만 훑는다(인덱스를 못 써서 결과가 모자랄 때만)
        many = (db.session.query(Voca.id, Voca.word)
                .filter(or_(Voca.word.like('% %'), Voca.word.like('%-%')),
                        norm.like('%' + _like(qn) + '%', escape='\\'))
                .order_by(func.length(Voca.word), Voca.word).limit(100).all())

        def at_word(word):
            parts = re.split(r'[\s\-]+', word)
            return any(_norm(''.join(parts[i:])).startswith(qn) for i in range(1, len(parts)))

        take([r for r in many if at_word(r[1])][:SUGGEST_MAX - total()], back)

    if total() < TYPO_UNDER and len(qn) >= TYPO_MIN_LEN and qn.isascii() and qn.isalpha():
        # 첫 글자는 맞거나 두 번째 글자와 뒤바뀌었다고 본다
        near = (db.session.query(Voca.id, Voca.word)
                .filter(_starts(Voca.word, qn[:2]),
                        func.char_length(norm).between(len(qn) - 1, len(qn) + 1)).all())
        hits = sorted((r for r in near if _one_typo(qn, _norm(r[1]))),
                      key=lambda r: (r[1][:1].lower() != qn[0], _typo_rank(qn, _norm(r[1])), r[1].lower()))
        take(hits[:TYPO_UNDER - total()], back)

    return front, back


def suggest(user_id, q):
    from app.routes.search import search_word_en, search_word_korean
    q = str(q or '').strip()
    if not q:
        return {'items': []}
    view = search_word_korean if _korean(q) else search_word_en
    status, body = _call(view, 'GET', '/search/partial', query={'word': q})
    data = body.get('data') if status < 300 else []
    data = data if isinstance(data, list) else []
    if not _korean(q) and _lang() != 'ja':
        from app.routes.search import _build_word_objects
        front, back = _english_ids(q, [w['word'] for w in data if isinstance(w, dict) and w.get('word')])
        if front or back:
            # 10개로 잘릴 것까지 만들지 않는다
            back = back[:max(0, SUGGEST_MAX - len(front) - len(data))]
            objs = _build_word_objects(front + back)
            data = [objs[i] for i in front if i in objs] + data + [objs[i] for i in back if i in objs]
    from app.services.v2.learn_words import POS_KO
    items = []
    for w in data[:SUGGEST_MAX]:
        if not isinstance(w, dict) or not w.get('word'):
            continue
        pos = (w.get('meaningPos') or [None])[0]
        items.append({'word': w['word'], 'reading': w.get('reading'), 'pos': POS_KO.get(str(pos).upper(), '') if pos else '',
                      'meaning': ', '.join((w.get('meanings') or [])[:2])})
    return {'items': items}


def _exact(word):
    from app.models.models import Voca
    from app.routes.search import _build_word_objects
    vid = db.session.query(Voca.id).filter(Voca.word == word).order_by(Voca.id.asc()).limit(1).scalar()
    if vid is None:
        return None
    return _build_word_objects([vid]).get(vid)


def _loose(word):
    """'part time' → 'part-time' 처럼 기호만 다른 표제어(영어 사전)."""
    from app.models.models import Voca
    qn = _norm(word)
    if not qn or _lang() == 'ja' or _korean(word):
        return None
    head = (db.session.query(Voca.word)
            .filter(_starts(Voca.word, qn[0]), _norm_col(Voca.word) == qn)
            .order_by(func.length(Voca.word), Voca.id).limit(1).scalar())
    return _exact(head) if head else None


def dict_home(user_id):
    from app.services.v2 import prefs
    return {'recent': prefs.get(user_id)['recent_search']}


def dict_word(user_id, w):
    from app.services.v2 import prefs
    from app.services.v2.learn_words import POS_KO
    w = str(w or '').strip()
    obj = _exact(w) or (_exact(w.lower()) if w.lower() != w else None) or _loose(w)
    if not obj:
        return {'query': w, 'word': w, 'found': False}
    prefs.push_recent(user_id, obj['word'])
    senses = {}
    for m, p in zip(obj.get('meanings') or [], obj.get('meaningPos') or [None] * 99):
        label = POS_KO.get(str(p).upper(), '기타') if p else '기타'
        senses.setdefault(label, []).append(m)
    examples = [{'en': _plain(e.get('origin')), 'ko': _plain(e.get('meaning'))}
                for e in obj.get('examples') or [] if e.get('origin')]
    ipa = obj.get('pronunciation')
    if ipa and obj.get('language') != 'ja' and not str(ipa).startswith('/'):
        ipa = '/%s/' % ipa
    return {
        'query': w, 'word': obj['word'], 'found': True, 'voca_id': obj.get('vocaId'), 'reading': obj.get('reading'),
        'language': obj.get('language') or _lang(), 'ipa': ipa,
        'senses': [{'pos': k, 'meanings': v} for k, v in senses.items()],
        'examples': examples,
        'mine': _mine(user_id, obj.get('vocaId')),
    }


def _mine(user_id, voca_id):
    rows = (db.session.query(UserVocaBook.id, UserVocaBook.name, UserVocaBook.bookstore_id)
            .join(UserVocaBookMap, UserVocaBookMap.user_voca_book_id == UserVocaBook.id)
            .join(UserVoca, UserVoca.id == UserVocaBookMap.user_voca_id)
            .filter(UserVoca.user_id == user_id, UserVoca.voca_id == voca_id,
                    UserVocaBook.language == _lang(), UserVocaBook.book_kind == 'normal').all())
    studied = False
    if rows:
        from app.services.fsrs.state import parse_user_voca_data, get_fsrs_state, is_v1, migrate_v1_to_v2
        for (data,) in db.session.query(UserVoca.data).filter(UserVoca.user_id == user_id, UserVoca.voca_id == voca_id).all():
            payload = parse_user_voca_data(data)
            if is_v1(payload):
                payload = migrate_v1_to_v2(payload)
            st = get_fsrs_state(payload) or {}
            if (st.get('state') or 'new').lower() not in ('new', '') and st.get('next_review'):
                studied = True
                break
    # status: none(미보유) / unlearned(미학습) / learning(학습 중)
    return {'in_book': bool(rows), 'status': ('learning' if studied else 'unlearned') if rows else 'none',
            'books': [r[1] for r in rows], 'store_books': [r[1] for r in rows if r[2]]}


def dict_add(user_id, w, book_id=None):
    """사전 단어를 내 단어장(직접 만든 단어장)에 넣는다. book_id 가 없으면 가장 최근 단어장, 없으면 새로 만든다."""
    from app.routes.voca_books import append_vocas_to_book
    obj = _exact(str(w or '').strip())
    if not obj:
        raise CatalogError('not_found', '사전에 없는 단어예요.', 404)
    own = _my_books_query(user_id).filter(UserVocaBook.bookstore_id.is_(None))
    book = None
    if book_id:
        try:
            book = own.filter(UserVocaBook.id == UUID(str(book_id))).first()
        except ValueError:
            book = None
        if book is None:
            raise CatalogError('book_not_found', '넣을 수 있는 단어장이 아니에요.', 404)
    else:
        book = own.order_by(func.coalesce(UserVocaBook.updated_at, UserVocaBook.created_at).desc(), UserVocaBook.created_at.desc()).first()
    if book is None:
        made = create_book(user_id, '내 단어장')
        book = own.filter(UserVocaBook.id == UUID(made['id'])).first()
    item = {'origin': obj['word'], 'meanings': obj.get('meanings') or [], 'examples': obj.get('examples') or [],
            'vocaId': obj.get('vocaId')}
    status, body = _call(append_vocas_to_book, 'POST', '/vocaBooks/%s/vocas' % book.id,
                         json_body={'vocaList': [item]}, vocaBookId=str(book.id))
    if status >= 300:
        raise CatalogError('add_failed', body.get('message') or '단어장에 넣지 못했어요.', status)
    _fresh_pool(user_id)
    return {'ok': True, 'book': {'id': str(book.id), 'title': book.name}, 'mine': _mine(user_id, obj.get('vocaId'))}


# ── 상점 ──

def _level_of(score):
    if score is None:
        return 2
    for lv, top in ((1, 30), (2, 45), (3, 60), (4, 72)):
        if score <= top:
            return lv
    return 5


def _bookstore_list():
    from app.routes.search import search_bookstore_all
    status, body = _call(search_bookstore_all, 'GET', '/search/bookstore')
    if status >= 300:
        raise CatalogError('shop_failed', '상점을 불러오지 못했어요.', status)
    return [b for b in body.get('data') or [] if b.get('hide') != 'Y']


def _bought_ids(user_id):
    return {r[0] for r in db.session.query(UserVocaBook.bookstore_id).filter(
        UserVocaBook.user_id == user_id, UserVocaBook.bookstore_id.isnot(None)).all()}


def _gems(user_id):
    from app.models.models import User
    db.session.rollback()
    return int(db.session.query(User.gem_cnt).filter(User.id == user_id).scalar() or 0)


def _item_owned(user_id):
    from app.services.v2.account import shields
    from app.services.game.farm_v2 import inventory
    c = inventory.get_counts(user_id)
    return {'shield': shields(user_id), 'combo': c.get(FarmItem.COMBO, 0), 'hint': c.get(FarmItem.HINT, 0)}


def _free_hint_key(user_id):
    from app.services.study_day import logical_today
    import datetime as _dt
    return 'v2:freehint:%s:%s' % (user_id, logical_today(_dt.datetime.utcnow()).isoformat())


def items(user_id):
    """학습 중 쓰는 아이템 보유량 — 콤보 방패 · 힌트 돋보기 · 오늘 남은 무료 힌트."""
    from app import cache
    o = _item_owned(user_id)
    used = int(cache.get(_free_hint_key(user_id)) or 0)
    from app.services.v2 import combo
    # streak: 지금 학습 언어의 전역 연속 정답(단어 학습만 쌓임). 방금 끊겼으면 at_risk 에 끊기기 직전 값
    return {'combo': o['combo'], 'hint': o['hint'], 'free_hint': max(0, FREE_HINTS_PER_DAY - used),
            'gems': _gems(user_id), 'streak': combo.state(user_id)}


def forfeit_combo(user_id):
    """방패를 안 쓰고 끊긴 콤보를 그대로 둔다."""
    from app.services.v2 import combo
    combo.forfeit(user_id)
    return items(user_id)


def use_item(user_id, body):
    """학습 중 아이템 1개 쓰기. hint 는 오늘 무료 횟수부터 쓴다."""
    from app import cache
    from app.services.game.farm_v2 import inventory
    from app.utils.db_lock import begin_user_tx
    key = body.get('key')
    if key == 'hint':
        k = _free_hint_key(user_id)
        used = int(cache.get(k) or 0)
        if used < FREE_HINTS_PER_DAY:
            cache.set(k, used + 1, timeout=60 * 60 * 30)
            return dict(items(user_id), used='free')
    it = next((x for x in ITEMS if x['key'] == key and key in ('combo', 'hint')), None)
    if it is None:
        raise CatalogError('invalid_item', '쓸 수 없는 아이템이에요.')
    from app.services.v2 import combo
    if key == 'combo' and not combo.state(user_id)['at_risk']:
        raise CatalogError('no_combo_at_risk', '지킬 콤보가 없어요.', 409)
    try:
        begin_user_tx(user_id)
        inventory.spend(user_id, it['item_type'], 1, description='v2 학습 중 사용')
        db.session.commit()
    except PermissionError:
        db.session.rollback()
        raise CatalogError('not_enough_items', '%s이(가) 없어요.' % it['name'], 400)
    except Exception:
        db.session.rollback()
        raise
    if key == 'combo':
        combo.restore(user_id)
    return dict(items(user_id), used='item')


def shop(user_id):
    from app.services.book_level import book_levels
    from app.services.game.farm_v2.shop import find_pack
    levels = {b['bookstore_id']: b['score'] for b in book_levels()}
    rows = _bookstore_list()
    bought = _bought_ids(user_id)
    cats = []
    for b in rows:
        if b['category'] not in cats:
            cats.append(b['category'])
    books = []
    for b in rows:
        total = int(b.get('vocaCount') or 0)
        not_owned = b.get('notOwnedCount')
        not_owned = total if not_owned is None else int(not_owned)
        rank = b.get('recommendRank')
        books.append({
            'id': b['id'], 'title': b['name'], 'category': b['category'],
            'cover': cover_of(b['category']),
            'total': total, 'new_words': not_owned, 'owned_words': max(0, total - not_owned),
            'level': _level_of(levels.get(b['id'])), 'price': int(b.get('gem') or 0),
            'badge': '추천' if rank and rank <= 3 else ('인기' if (b.get('downloads') or 0) >= 50 else None),
            'bought': b['id'] in bought, 'rank': rank,
        })
    books.sort(key=lambda x: (x['rank'] is None, x['rank'] or 0))
    owned = _item_owned(user_id)
    items = []
    for it in ITEMS:
        pack = find_pack(it['sku']) if it.get('sku') else None
        items.append({'key': it['key'], 'name': it['name'], 'desc': it['desc'], 'tone': it['tone'],
                      'badge': it.get('badge'), 'price': int(pack['gem_price']) if pack else it.get('price'),
                      'soon': pack is None, 'owned': owned.get(it['key'], 0)})
    return {
        'gems': _gems(user_id),
        'categories': [{'key': 'all', 'label': '전체'}] + [{'key': c, 'label': c} for c in cats],
        'empty_book': {'price': 0},
        'books': books,
        'items': items,
    }


def shop_book(user_id, book_id):
    from app.routes.search import get_bookstore_detail
    try:
        bid = int(book_id)
    except (TypeError, ValueError):
        raise CatalogError('not_found', '단어장을 찾을 수 없어요.', 404)
    status, body = _call(get_bookstore_detail, 'GET', '/search/bookstore/%d' % bid, bookstoreId=bid)
    if status >= 300:
        raise CatalogError('not_found', '단어장을 찾을 수 없어요.', 404)
    d = body.get('data') or {}
    words = d.get('words') or []
    owned_ids = {r[0] for r in db.session.query(UserVoca.voca_id).filter(
        UserVoca.user_id == user_id, UserVoca.voca_id.in_([w.get('id') for w in words] or [0])).all()}
    bought = bid in _bought_ids(user_id)
    total = len(words)
    owned = total if bought else sum(1 for w in words if w.get('id') in owned_ids)
    # 서점 단어는 사전 단어 — 단어장 상세가 준 사전 품사(meanings 와 같은 순서)를 그대로 쓴다
    show = [{'word': w.get('origin'), 'meaning': ', '.join((w.get('meanings') or [])[:2]),
             'owned': bought or w.get('id') in owned_ids,
             **_pos_fields((w.get('meaningPos') or [])[:2])} for w in words[:SHOP_SHOW]]
    return {
        'id': bid, 'title': d.get('name'), 'category': d.get('category'),
        'cover': cover_of(d.get('category')),
        'total': total, 'price': int(d.get('gem') or 0), 'bought': bought, 'words': show,
        'counts': {'all': total, 'new': total - owned, 'owned': owned},
    }


def _fresh_pool(user_id):
    # 추천 풀은 30초 캐시된다 — 단어장을 사거나 만든 직후 바로 새 단어 학습에 들어가면
    # 옛 풀(새 단어 0개)을 읽어 '배울 단어가 없어요'가 떴다. 산 즉시 비운다.
    from app.services.recommend.pool import invalidate_pool_cache
    invalidate_pool_cache(user_id)


def buy(user_id, body):
    kind = body.get('kind')
    if kind == 'book':
        out = _buy_book(user_id, body.get('id'))
        _fresh_pool(user_id)
        return out
    if kind == 'item':
        return _buy_item(user_id, body.get('id'), body.get('qty', 1))
    if kind == 'empty_book':
        made = create_book(user_id, body.get('title') or '나만의 단어장')
        _fresh_pool(user_id)
        return {'gems': _gems(user_id), 'book_id': made['id']}
    raise CatalogError('invalid_kind', '살 수 없는 상품이에요.')


def _buy_book(user_id, book_id):
    from app.routes.search import get_bookstore_detail
    from app.routes.voca_books import create_voca_book
    bid = int(book_id)
    if bid in _bought_ids(user_id):
        raise CatalogError('already_bought', '이미 가지고 있는 단어장이에요.', 409)
    status, body = _call(get_bookstore_detail, 'GET', '/search/bookstore/%d' % bid, bookstoreId=bid)
    d = body.get('data') or {}
    if status >= 300 or not d:
        raise CatalogError('not_found', '단어장을 찾을 수 없어요.', 404)
    payload = {
        'bookstoreId': bid, 'chargeGem': True, 'title': d['name'], 'color': d.get('color'),
        'vocaList': [{'origin': w.get('origin'), 'meanings': w.get('meanings'), 'examples': w.get('examples'),
                      'vocaId': w.get('id')} for w in d.get('words') or []],
    }
    status, res = _call(create_voca_book, 'POST', '/vocaBooks', json_body=payload)
    if status >= 300:
        if res.get('reason') == 'gem_short':
            raise CatalogError('not_enough_gems', '보석이 부족해요.', 400)
        raise CatalogError('buy_failed', res.get('message') or '단어장을 사지 못했어요.', status)
    data = res.get('data') or {}
    return {'gems': _gems(user_id), 'book_id': data.get('vocaBookId'),
            'achievements': [{'name': g.get('name'), 'level': g.get('level')} for g in data.get('goals') or []]}


def _buy_item(user_id, key, qty):
    from app.services.game.farm_v2 import shop as farm_shop
    it = next((x for x in ITEMS if x['key'] == key and x.get('sku')), None)
    if it is None:
        raise CatalogError('not_for_sale', '아직 준비 중인 아이템이에요.', 404)
    try:
        farm_shop.purchase(user_id, it['sku'], qty)
    except PermissionError:
        raise CatalogError('not_enough_gems', '보석이 부족해요.', 400)
    except ValueError:
        raise CatalogError('invalid_qty', '수량이 올바르지 않아요.', 400)
    return {'gems': _gems(user_id), 'owned': _item_owned(user_id)}


def gem_products(platform):
    from app.models.models import Product
    from app.services.economy import NEW_GEM_PRODUCT_IDS
    q = Product.query.filter_by(is_active=True).filter(Product.product_id.in_(NEW_GEM_PRODUCT_IDS))
    if platform in ('ios', 'android'):
        q = q.filter_by(platform=platform)
    rows = q.order_by(Product.gem_amount.asc()).all()
    return {'products': [{'product_id': p.product_id, 'name': p.name, 'gems': int(p.gem_amount or 0),
                          'price': int(p.price or 0), 'platform': p.platform} for p in rows]}
