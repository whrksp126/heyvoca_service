"""v2 학습 화면용 단어 묶음 — 프론트가 이 묶음으로 문제(사지선다·카드 맞추기·철자·문장 완성)를 만든다.

단어 1개 모양(프론트 pages/learn/dummy.js 의 W 와 같다):
  { id(user_voca_id), word, reading?, ipa, pos(한국어 품사), meaning(대표 뜻 2개),
    language, distractors[뜻 3개], ex: { en, ko, enChunks, koChunks, enExtra, koExtra } | None }

예문 조각은 서버에서 고정한다(사용자에게 같은 문제가 같은 조각으로 보이게). 영어(학습 언어) 쪽은
띄어쓰기 단위를 3~5조각으로 묶고 목표 단어 조각은 따로 둔다. 일본어는 예문 읽기 토큰(표면형)을 쓴다.
"""
import json
import random
import re

from app import db

_TAG_RE = re.compile(r'<[^>]+>')
_TARGET_RE = re.compile(r'<strong[^>]*class="target-word"[^>]*>(.*?)</strong\s*>', re.I | re.S)
_WS_RE = re.compile(r'\s+')

POS_KO = {
    'NOUN': '명사', 'VERB': '동사', 'ADJ': '형용사', 'ADV': '부사', 'PRON': '대명사', 'DET': '한정사',
    'ADP': '전치사', 'CCONJ': '접속사', 'SCONJ': '접속사', 'INTJ': '감탄사', 'NUM': '수사', 'AUX': '조동사',
    'PART': '조사', 'PROPN': '고유명사', 'PHRASE': '구',
}
MAX_CHUNKS = 5


def plain(text):
    return _WS_RE.sub(' ', _TAG_RE.sub('', text or '')).strip()


def _loads(raw, default):
    if raw is None:
        return default
    if isinstance(raw, (list, dict)):
        return raw
    try:
        return json.loads(raw)
    except Exception:
        return default


def meaning_text(meanings):
    return ', '.join([str(m) for m in (meanings or []) if m][:2])


def pos_label(pos_list):
    p = (pos_list or [None])[0]
    return POS_KO.get(str(p).upper(), '') if p else ''


# ── 조각 나누기 ──

def _target_span(html, tokens_plain):
    """표시된 목표 단어(<strong class=target-word>)가 들어 있는 토큰 인덱스들."""
    m = _TARGET_RE.search(html or '')
    if not m:
        return []
    target = plain(m.group(1))
    if not target:
        return []
    t_words = target.split(' ')
    for i in range(len(tokens_plain)):
        seg = tokens_plain[i:i + len(t_words)]
        if len(seg) == len(t_words) and all(w in s for w, s in zip(t_words, seg)):
            return list(range(i, i + len(t_words)))
    return []


def _group(tokens, target_idx, sep):
    """토큰 → 3~5조각. 목표 단어 묶음은 한 조각, 나머지는 앞에서부터 고르게 묶는다."""
    n = len(tokens)
    if n == 0:
        return []
    if n <= 3:
        return list(tokens)
    tset = set(target_idx)
    # 1) 목표 묶음 / 나머지 연속 구간
    segs = []   # (is_target, [tokens])
    for i, tok in enumerate(tokens):
        is_t = i in tset
        if segs and segs[-1][0] == is_t and is_t:
            segs[-1][1].append(tok)
        elif segs and not segs[-1][0] and not is_t:
            segs[-1][1].append(tok)
        else:
            segs.append((is_t, [tok]))
    # 2) 비목표 구간을 조각 수 예산에 맞게 나눈다
    budget = MAX_CHUNKS - sum(1 for t, _ in segs if t)
    others = [s for s in segs if not s[0]]
    total_other = sum(len(s[1]) for s in others) or 1
    out = []
    for is_t, toks in segs:
        if is_t:
            out.append(sep.join(toks))
            continue
        k = max(1, min(len(toks), round(budget * len(toks) / total_other)))
        size = -(-len(toks) // k)
        for j in range(0, len(toks), size):
            out.append(sep.join(toks[j:j + size]))
    # 3) 너무 많으면 짧은 이웃끼리 합친다
    while len(out) > MAX_CHUNKS:
        i = min(range(len(out) - 1), key=lambda k: len(out[k]) + len(out[k + 1]))
        out[i:i + 2] = [out[i] + sep + out[i + 1]]
    return out


def _chunks_space(html):
    text = plain(html)
    tokens = text.split(' ') if text else []
    return _group(tokens, _target_span(html, tokens), ' ')


def _chunks_ja(html, reading_tokens):
    """일본어 문장 — 읽기 토큰의 표면형을 이어 붙여 조각을 만든다(띄어쓰기 없음)."""
    surfaces = []
    for t in reading_tokens or []:
        if isinstance(t, (list, tuple)) and t:
            surfaces.append(str(t[0]))
        elif isinstance(t, dict):
            surfaces.append(str(t.get('surface') or t.get('text') or ''))
        elif isinstance(t, str):
            surfaces.append(t)
    surfaces = [s for s in surfaces if s]
    text = plain(html)
    if not surfaces or ''.join(surfaces) != text.replace(' ', ''):
        return None
    m = _TARGET_RE.search(html or '')
    target = plain(m.group(1)) if m else ''
    tidx = []
    if target:
        pos = text.replace(' ', '').find(target)
        acc = 0
        for i, s in enumerate(surfaces):
            if acc < pos + len(target) and acc + len(s) > pos:
                tidx.append(i)
            acc += len(s)
    # 문장부호 토큰은 앞 조각에 붙인다
    merged, midx = [], []
    for i, s in enumerate(surfaces):
        if merged and re.fullmatch(r'[、。！？!?,.「」『』（）()・ー〜…]+', s):
            merged[-1] += s
            continue
        merged.append(s)
        if i in tidx:
            midx.append(len(merged) - 1)
    return _group(merged, midx, '')


def _pick_example(examples):
    """쓸 만한 예문 하나(원문·해석 둘 다 있고 너무 길지 않은 것 우선)."""
    good = []
    for ex in examples or []:
        if not isinstance(ex, dict):
            continue
        origin = ex.get('origin') or ex.get('en') or ''
        meaning = ex.get('meaning') or ex.get('ko') or ''
        if not plain(origin) or not plain(meaning):
            continue
        good.append((len(plain(origin)), ex, origin, meaning))
    if not good:
        return None
    # 짧은(쉬운) 예문 우선 — 가장 짧은 것과 비슷한 길이 안에서만 무작위
    shortest = min(g[0] for g in good)
    easy = [g for g in good if g[0] <= shortest + 8]
    _, ex, origin, meaning = random.choice(easy)
    return ex, origin, meaning


def build_example(examples, lang):
    picked = _pick_example(examples)
    if not picked:
        return None
    ex, origin, meaning = picked
    en_chunks = _chunks_ja(origin, ex.get('reading_tokens')) if lang == 'ja' else _chunks_space(origin)
    ko_chunks = _chunks_space(meaning)
    if not en_chunks or len(en_chunks) < 2 or not ko_chunks or len(ko_chunks) < 2:
        return {'en': plain(origin), 'ko': plain(meaning), 'enChunks': None, 'koChunks': None,
                'enExtra': [], 'koExtra': []}
    return {'en': plain(origin) if lang != 'ja' else plain(origin).replace(' ', ''), 'ko': plain(meaning),
            'enChunks': en_chunks, 'koChunks': ko_chunks, 'enExtra': [], 'koExtra': []}


def _fill_extras(words, lang):
    """문장 완성의 함정 조각 — 다른 단어 예문의 조각에서 하나씩 빌려 온다."""
    en_pool = [c for w in words if w.get('ex') and w['ex'].get('enChunks') for c in w['ex']['enChunks']]
    ko_pool = [c for w in words if w.get('ex') and w['ex'].get('koChunks') for c in w['ex']['koChunks']]
    for w in words:
        ex = w.get('ex')
        if not ex or not ex.get('enChunks'):
            continue
        en_c = [c for c in en_pool if c not in ex['enChunks'] and len(c) <= 14]
        ko_c = [c for c in ko_pool if c not in ex['koChunks'] and len(c) <= 8]
        ex['enExtra'] = random.sample(en_c, 1) if en_c else []
        ex['koExtra'] = random.sample(ko_c, 1) if ko_c else []


# ── 단어 묶음 만들기 ──

def _prod_examples(user_id, items, lang, easy):
    """기존 앱(prod)의 '매번 새 문장' 선택(example_select.choose_example)으로 단어별 예문 하나.
    새 단어 학습(easy)은 사전의 쉬운 예문(조각 7개 이하·기초 수준)만, 단어 학습은 사용자 수준 이하·짧은 예문 우선.
    { user_voca_id: {'origin','meaning'} } — 못 고르면 빠진다(아래에서 예전 방식으로)."""
    if lang != 'en' or not items:
        return {}
    try:
        from app.models.models import User
        from app.services.example_select import build_selection_context, choose_example
        from app.services.recommend.pool import build_candidate_pool
        want = {it['user_voca_id'] for it in items}
        cands = [c for c in build_candidate_pool(user_id, None) if c.user_voca_id in want]
        level_id = db.session.query(User.level_id).filter(User.id == user_id).scalar()
        ctx = build_selection_context(user_id, list(want), user_level_id=level_id, lang=lang, easy=easy, items=cands)
        out = {}
        for c in cands:
            ex = choose_example(c, 'sentenceArrangePartial', ctx)
            if ex and ex.get('origin') and ex.get('meaning'):
                out[c.user_voca_id] = {'origin': ex['origin'], 'meaning': ex['meaning']}
        return out
    except Exception:
        import logging
        logging.getLogger(__name__).warning('v2 예문 선택 실패 — 예전 방식으로', exc_info=True)
        return {}


def build_words(user_id, items, easy=False):
    """items = 추천/복습 후보(dict: user_voca_id, word, meanings, meaning_pos, examples?, dict_detail?, reading?…)."""
    from app.models.models import UserVoca, Voca
    from app.services.v2 import study_questions as Q
    from app.services.ja_fields import load_ja_example_tokens, examples_with_tokens
    from app.utils.dict_lang import get_dict_lang

    lang = get_dict_lang()
    items = [it for it in items if it.get('word') and it.get('meanings')]
    uv_ids = [it['user_voca_id'] for it in items]
    rows = {r.id: r for r in db.session.query(UserVoca.id, UserVoca.voca_id, UserVoca.voca_examples)
            .filter(UserVoca.id.in_(uv_ids or [0])).all()}
    voca_ids = [it.get('voca_id') or (rows.get(it['user_voca_id']) and rows[it['user_voca_id']].voca_id)
                for it in items]
    ipa = {}
    vids = [v for v in voca_ids if v]
    if vids and lang != 'ja':
        ipa = {r[0]: r[1] for r in db.session.query(Voca.id, Voca.pronunciation).filter(Voca.id.in_(vids)).all()}
    tokens = load_ja_example_tokens(vids) if lang == 'ja' else {}

    pool = Q._user_candidates(user_id)
    if len(pool) < 8:
        pool = pool + Q._dict_candidates()

    chosen = _prod_examples(user_id, items, lang, easy)
    out = []
    for it, vid in zip(items, voca_ids):
        row = rows.get(it['user_voca_id'])
        examples = it.get('examples')
        if not examples and row is not None:
            examples = _loads(row.voca_examples, [])
        if it['user_voca_id'] in chosen:
            examples = [chosen[it['user_voca_id']]]
        examples = examples_with_tokens(lang, vid, examples or [], tokens)
        detail = it.get('dict_detail') or {}
        answer = {'word': it['word'], 'meanings': it['meanings'], 'concept_ids': it.get('concept_ids'),
                  'pos': (it.get('meaning_pos') or [None])[0]}
        distractors = Q.pick_distractors(answer, pool, 'meaning')
        word = {
            'id': it['user_voca_id'],
            'word': it['word'],
            'reading': it.get('reading'),
            'ipa': (it.get('reading') if lang == 'ja' else (detail.get('pronunciation') or ipa.get(vid))) or None,
            'pos': pos_label(it.get('meaning_pos')),
            'meaning': meaning_text(it['meanings']),
            'language': lang,
            'distractors': distractors,
            'ex': build_example(examples, lang),
        }
        if word['ipa'] and lang != 'ja' and not word['ipa'].startswith('/'):
            word['ipa'] = '/%s/' % word['ipa']
        out.append(word)
    _fill_extras(out, lang)
    return out
