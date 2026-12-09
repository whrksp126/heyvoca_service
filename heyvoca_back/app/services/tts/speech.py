"""자리표시어(~, 〜, sb/sth, A/B, 한국어 ...·…)를 소리 내 읽을 문장으로 바꾼다.

Edge TTS 는 "~할 수 있는" 의 "~" 를 그냥 건너뛰어 "할 수 있는" 으로 읽는다. 사람이 읽듯
"무엇 무엇을 할 수 있는" 처럼 바꿔서 합성한다.

- 자리표시어가 없는 텍스트는 손대지 않고 그대로 돌려준다 — 캐시 키(sha256)가 바뀌면 이미
  만들어 둔 음성이 전부 다시 생성되기 때문이다. 예외는 일본어 한자 텍스트: Edge TTS 가 한자를
  화면 후리가나와 다르게 읽으므로(金→きん, 君→くん) 사전 읽기로 바꾼다(아래 ja 절 참조).
  단어는 표제어 읽기, 사전 예문은 reading_tokens 로 한자를 가나로 바꾼다. DB/앱 컨텍스트가
  없거나 오류면 입력 그대로(합성이 깨지면 안 됨).
- 1순위: 미리 만든 읽기표(app/data/tts_readings.json, {"ko": {원문: 읽기}, "en": ..., "ja": ...}).
  원문은 normalize_text 결과 기준. 문맥(누구/무엇/어떠어떠한)은 표가 더 정확하다.
- 2순위: 언어별 규칙 변환(사용자가 직접 쓴 뜻 등 표에 없는 문구).

결과에는 자리표시어가 남지 않고, 일본어 단어 읽기는 한자 없는 가나이며, 예문 변환 결과는 더 이상
사전 예문과 일치하지 않으므로 to_speech_text 를 두 번 적용해도 결과가 같다(멱등).
service.object_key_for 가 이 성질에 기대어 모든 진입점의 키를 같은 함수로 맞춘다.
"""
import json
import logging
import os
import re
from typing import Optional

from .normalize import normalize_text

_READINGS_PATH = os.path.join(
    os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),
    'data', 'tts_readings.json',
)


def _load_readings():
    try:
        with open(_READINGS_PATH, encoding='utf-8') as f:
            data = json.load(f)
        # 조회는 normalize_text 결과로 하므로 키도 같은 기준으로 맞춘다(전각 공백·연속 공백·태그).
        # 정규화 후 겹치는 키는 먼저 나온 쪽을 쓴다.
        out = {}
        for lang, table in data.items():
            if not isinstance(table, dict):
                continue
            norm = {}
            for src, reading in table.items():
                norm.setdefault(normalize_text(src), reading)
            out[lang] = norm
        return out
    except FileNotFoundError:
        return {}
    except Exception:
        logging.getLogger(__name__).warning('TTS 읽기표 로드 실패: %s', _READINGS_PATH, exc_info=True)
        return {}


_READINGS = _load_readings()

_TILDE = '~〜～'
_TILDE_RE = re.compile(f'[{_TILDE}]')
_WS_RE = re.compile(r'\s+')

# ── 한국어 ──────────────────────────────────────────────────────────────
_KO_HANGUL = '가-힣'
_KO_WORD_CHAR = re.compile(f'[{_KO_HANGUL}A-Za-z0-9]')
_KO_RANGE_RE = re.compile(rf'(?<=[0-9])\s*[{_TILDE}]\s*(?=[0-9])')

# 사람을 받는 조사 → "누구 누구"
_KO_PERSON_PARTICLES = ('에게서', '에게', '한테서', '한테', '께서', '께')
# '무엇'(받침 있음) 뒤에 붙는 조사. 받침 없는 쪽 형태는 받침 있는 쪽으로 바꾼다.
_KO_PARTICLES = (
    '에서부터', '에서', '으로서', '으로써', '으로', '로서', '로써', '로', '보다', '처럼',
    '까지', '부터', '만큼', '마저', '조차', '이랑', '랑', '하고는',
    '을', '를', '은', '는', '와', '과', '의', '에', '도', '만', '이나', '나',
)
_KO_PARTICLE_FIX = {'를': '을', '는': '은', '와': '과', '로': '으로', '로서': '으로서',
                    '로써': '으로써', '랑': '이랑', '나': '이나', '가': '이'}
# 서술격 조사 → "무엇 무엇" + 그 말
_KO_COPULA = ('이다', '이며', '이고', '이어서', '이라', '인', '일', '임')
# 용언(하다 계열) → "무엇 무엇을 " + 그 말
_KO_VERB_HEADS = ('하', '할', '한', '함', '해', '했', '합', '되', '될', '된', '됨', '돼', '됐')
_KO_PLACE = '무엇 무엇'
_KO_PERSON = '누구 누구'
# 한국어 문구 안의 단독 대문자 A/B: "A를 B로 여기다", "A와 B". 바로 뒤가 조사이거나 한글이 아닐 때만
# 자리표시어 후보로 본다("A형"·"B급" 의 A/B 는 제외).
_KO_AB_NEXT = '|'.join(sorted(set(_KO_PARTICLES + _KO_PERSON_PARTICLES + ('이', '가')), key=len, reverse=True))
_KO_AB_RE = re.compile(rf'(?<![A-Za-z0-9])[AB](?=(?:{_KO_AB_NEXT})|[^{_KO_HANGUL}A-Za-z0-9]|$)')


def _ko_after(rest: str):
    """~ 바로 뒤에 붙은 말(rest)을 보고 (자리표시어 읽기, rest 에서 바꿔 쓸 길이, 바꿔 쓸 말)."""
    if not rest or not _KO_WORD_CHAR.match(rest[0]):
        return _KO_PLACE, 0, ''
    for p in _KO_PERSON_PARTICLES:
        if rest.startswith(p):
            return _KO_PERSON, 0, ''
    for c in _KO_COPULA:
        if rest.startswith(c):
            return _KO_PLACE, 0, ''
    # '이'/'가' 는 '이다'·'가다' 와 겹쳐 서술격을 먼저 본 뒤에 조사로 본다.
    if rest[0] in '이가':
        return _KO_PLACE, 1, '이'
    for p in _KO_PARTICLES:
        if rest.startswith(p):
            return _KO_PLACE, len(p), _KO_PARTICLE_FIX.get(p, p)
    if rest.startswith(_KO_VERB_HEADS):
        return _KO_PLACE + ('이 ' if rest[0] in '되될된됨돼됐' else '을 '), 0, ''
    return _KO_PLACE + ' ', 0, ''


def _ko_rules(text: str) -> str:
    t = _KO_RANGE_RE.sub('에서 ', text)
    out = []
    i = 0
    while i < len(t):
        ch = t[i]
        if ch not in _TILDE:
            out.append(ch)
            i += 1
            continue
        prev = t[i - 1] if i > 0 else ''
        nxt = t[i + 1] if i + 1 < len(t) else ''
        if prev and _KO_WORD_CHAR.match(prev):
            # "월~금" 같은 범위는 '에서', 단어 끝에 붙은 "좋아~" 는 말끝 늘임표라 읽지 않는다.
            if nxt and _KO_WORD_CHAR.match(nxt):
                out.append('에서 ')
            i += 1
            continue
        reading, consumed, replacement = _ko_after(t[i + 1:])
        out.append(reading + replacement)
        i += 1 + consumed
    return ''.join(out)


def _ko_ab(text: str) -> str:
    parts = _KO_AB_RE.split(text)
    out = [parts[0]]
    for seg in parts[1:]:
        for p in sorted(_KO_PARTICLE_FIX, key=len, reverse=True):
            if seg.startswith(p):
                seg = _KO_PARTICLE_FIX[p] + seg[len(p):]
                break
        out.append('무엇' + seg)
    return ''.join(out)


def _ko_has_ab(text: str) -> bool:
    # "비타민 B를", "플랜 B로" 처럼 한쪽만 있는 A/B 는 일반 문구다. A·B 가 둘 다 있거나 ~ 와 함께
    # 쓰였을 때만 자리표시어로 본다.
    found = set(m.group() for m in _KO_AB_RE.finditer(text))
    return bool(found) and (found == {'A', 'B'} or bool(_TILDE_RE.search(text)))


# 뜻의 말줄임 자리표시어 "...해야 하다", "반드시 ...하다", "...을" — Edge TTS 가 묵음으로 건너뛴다.
# 바로 뒤에 말(한글·영숫자)이 붙은 것만 자리표시어로 보고 ~ 로 바꿔 같은 규칙으로 읽는다.
# 말끝의 "그래서..." 처럼 뒤에 말이 없는 건 늘임표라 건드리지 않는다(캐시 키도 그대로).
_KO_ELLIPSIS_RE = re.compile(rf'(?:\.{{2,}}|[…⋯]+)\s*(?=[{_KO_HANGUL}A-Za-z0-9])')


def _ko_ellipsis(text: str) -> str:
    def repl(m):
        # 앞이 말이면 띄운다 — 붙어 있으면 ~ 규칙이 "월~금" 같은 범위로 읽는다.
        prev = text[m.start() - 1] if m.start() > 0 else ''
        return (' ~' if prev and _KO_WORD_CHAR.match(prev) else '~')
    return _KO_ELLIPSIS_RE.sub(repl, text)


def _ko_has(text: str) -> bool:
    return bool(_TILDE_RE.search(text) or _KO_ELLIPSIS_RE.search(text) or _ko_has_ab(text))


def _ko(text: str) -> str:
    t = _ko_ellipsis(text)
    t = _ko_ab(t) if _ko_has_ab(t) else t
    return _ko_rules(t) if _TILDE_RE.search(t) else t


# ── 영어 ────────────────────────────────────────────────────────────────
_EN_SB_RE = re.compile(r'\bsb\b')
_EN_STH_RE = re.compile(r'\bsth\b')
_EN_A_RE = re.compile(r'(?<![\w\'])A(?![\w\'])')
_EN_B_RE = re.compile(r'(?<![\w\'])B(?![\w\'])')
_EN_OR_RE = re.compile(r'\b(somebody|something)\s*/\s*(somebody|something)\b')


def _en_has_ab(text: str) -> bool:
    # 문장 첫머리 관사 "A" 와 헷갈리지 않도록 A·B 가 둘 다 단독으로 있는 구만 자리표시어로 본다.
    return ' ' in text and bool(_EN_A_RE.search(text)) and bool(_EN_B_RE.search(text))


def _en_has(text: str) -> bool:
    return bool(_TILDE_RE.search(text) or _EN_SB_RE.search(text)
                or _EN_STH_RE.search(text) or _en_has_ab(text))


def _en(text: str) -> str:
    t = text
    if _en_has_ab(t):
        t = _EN_A_RE.sub('something', t)
        t = _EN_B_RE.sub('something else', t)
    t = _EN_SB_RE.sub('somebody', t)
    t = _EN_STH_RE.sub('something', t)
    t = _TILDE_RE.sub(' something ', t)
    t = _EN_OR_RE.sub(r'\1 or \2', t)
    return t


# ── 일본어 ──────────────────────────────────────────────────────────────
def _ja_has(text: str) -> bool:
    return bool(_TILDE_RE.search(text))


def _ja(text: str) -> str:
    return _TILDE_RE.sub('なになに', text)


_JA_KANJI_RE = re.compile('[\u3400-\u9fff\uf900-\ufaff々〆ヶ]')
_JA_KANA_RE = re.compile('^[\u3041-\u3096\u30a1-\u30faー]+$')
_JA_TAG_RE = re.compile(r'<[^>]+>')
_JA_TARGET_RE = re.compile(r'<strong[^>]*class="target-word"[^>]*>(.*?)</strong\s*>', re.I | re.S)
_JA_HA_HE = {'は': 'ハ', 'へ': 'ヘ'}
_JA_JLPT_ORDER = {'N5': 0, 'N4': 1, 'N3': 2, 'N2': 3, 'N1': 4}
_JA_MAP_TTL = 6 * 3600          # 표제어 맵 프로세스 메모리 캐시 수명
_JA_RESULT_TTL = 7 * 24 * 3600  # 변환 결과(바뀐 텍스트/변경 없음) Redis 캐시 수명
_JA_UNCHANGED = '='             # Redis 에 '변경 없음' 을 적는 표식(실제 결과와 겹치지 않는다)

_ja_map = None                  # {'at': 시각, 'read': {표제어: 읽기}, 'multi': {읽기 여럿 표제어}}


def _ja_speech_reading(reading: str) -> str:
    return _JA_HA_HE.get(reading, reading)


def _ja_load_map():
    """활성 일본어 표제어 중 한자를 포함한 것의 읽기 맵. 읽기가 여럿이면 쉬운 순으로 1등을 쓰되
    완전 동률이면 정하지 않는다(multi 에만 넣는다). 예문은 올리지 않는다."""
    import time
    global _ja_map
    cur = _ja_map
    if cur is not None and time.time() - cur['at'] < _JA_MAP_TTL:
        return cur
    from app import db
    from app.models.models import Voca, VocaJa
    from app.utils.dict_lang import use_dict_lang
    with use_dict_lang('ja'):
        rows = db.session.query(
            Voca.word, VocaJa.reading, VocaJa.jlpt, VocaJa.common, VocaJa.freq_rank
        ).join(VocaJa, VocaJa.voca_id == Voca.id).filter(
            (Voca.is_active.is_(None)) | (Voca.is_active == True)  # noqa: E712
        ).all()
    groups = {}
    for word, reading, jlpt, common, freq in rows:
        if not word or not _JA_KANJI_RE.search(word):
            continue
        reading = (reading or '').strip()
        if not _JA_KANA_RE.match(reading):
            continue
        key = (_JA_JLPT_ORDER.get(jlpt, 5), 0 if common else 1, freq if freq is not None else 10 ** 9)
        groups.setdefault(word, {}).setdefault(reading, key)
    read, multi = {}, set()
    for word, by_reading in groups.items():
        if len(by_reading) == 1:
            read[word] = next(iter(by_reading))
            continue
        multi.add(word)
        ranked = sorted(by_reading.items(), key=lambda kv: kv[1])
        if ranked[0][1] != ranked[1][1]:
            read[word] = ranked[0][0]
    _ja_map = {'at': time.time(), 'read': read, 'multi': multi}
    return _ja_map


def _ja_plain_spans(exam_en: str):
    """exam_en → (태그·공백 뗀 평문, [(시작, 끝)] target-word 구간)."""
    spans, pos = [], 0
    last = 0
    for m in _JA_TARGET_RE.finditer(exam_en or ''):
        before = _JA_TAG_RE.sub('', (exam_en or '')[last:m.start()]).replace(' ', '')
        pos += len(before)
        inner = _JA_TAG_RE.sub('', m.group(1)).replace(' ', '')
        spans.append((pos, pos + len(inner)))
        pos += len(inner)
        last = m.end()
    return _JA_TAG_RE.sub('', exam_en or '').replace(' ', ''), spans


def _ja_sentence_from_tokens(tokens, plain: str, spans, multi) -> Optional[str]:
    """reading_tokens → 합성 텍스트. 표면 연결이 평문과 다르면 None(데이터 불일치)."""
    if not isinstance(tokens, list):
        return None
    out, pos = [], 0
    for tok in tokens:
        if not isinstance(tok, (list, tuple)) or not tok:
            return None
        surface = str(tok[0])
        reading = str(tok[1]).strip() if len(tok) > 1 and tok[1] else ''
        okuri = str(tok[2]) if len(tok) > 2 and tok[2] else ''
        start, end = pos, pos + len(surface.replace(' ', ''))
        pos = end
        repl = None
        if reading and _JA_KANJI_RE.search(surface):
            stem = surface[:-len(okuri)] if okuri and surface.endswith(okuri) else surface
            kana = reading + okuri
            if _JA_KANA_RE.match(kana):
                one_kanji = not okuri and len(stem) == 1 and bool(_JA_KANJI_RE.match(stem))
                ambiguous = surface in multi or stem in multi
                in_target = any(s < end and start < e for s, e in spans)
                if one_kanji or ambiguous or in_target:
                    repl = _ja_speech_reading(kana)
        out.append(repl if repl is not None else surface)
    if ''.join(str(t[0]).replace(' ', '') for t in tokens) != plain:
        return None
    return ''.join(out)


def _ja_lookup_sentence(norm_text: str, multi) -> Optional[str]:
    """사전 예문과 공백 무시 일치하면 reading_tokens 로 만든 텍스트, 아니면 None."""
    import json as _json
    from sqlalchemy import func
    from app import db
    from app.models.models import VocaExample, VocaExampleJa
    from app.utils.dict_lang import use_dict_lang
    target = norm_text.replace(' ', '')
    with use_dict_lang('ja'):
        stripped = func.replace(func.regexp_replace(VocaExample.exam_en, '<[^>]+>', ''), ' ', '')
        rows = db.session.query(
            VocaExample.exam_en, VocaExampleJa.reading_tokens
        ).join(VocaExampleJa, VocaExampleJa.example_id == VocaExample.id).filter(
            stripped == target
        ).limit(5).all()
    for exam_en, tokens in rows:
        if isinstance(tokens, str):
            try:
                tokens = _json.loads(tokens)
            except Exception:
                continue
        plain, spans = _ja_plain_spans(exam_en)
        built = _ja_sentence_from_tokens(tokens, plain, spans, multi)
        if built:
            return built
    return None


def _ja_dict_reading(norm_text: str) -> str:
    """한자가 든 일본어 텍스트를 사전 읽기로. 바꿀 게 없거나 DB/컨텍스트 오류면 입력 그대로."""
    if not norm_text or not _JA_KANJI_RE.search(norm_text):
        return norm_text
    try:
        from flask import has_app_context
        if not has_app_context():
            return norm_text
        import hashlib
        from app import cache
        ck = 'tts:jaspeech:v2:' + hashlib.sha1(norm_text.encode('utf-8')).hexdigest()
        try:
            cached = cache.get(ck)
        except Exception:
            cached = None
        if cached is not None:
            return norm_text if cached == _JA_UNCHANGED else cached

        maps = _ja_load_map()
        result = None
        if norm_text in maps['read']:
            result = _ja_speech_reading(maps['read'][norm_text])
        elif norm_text not in maps['multi']:
            result = _ja_lookup_sentence(norm_text, maps['multi'])
        try:
            cache.set(ck, result if result else _JA_UNCHANGED, timeout=_JA_RESULT_TTL)
        except Exception:
            pass
        return result or norm_text
    except Exception:
        logging.getLogger(__name__).warning('TTS 일본어 읽기 변환 실패(원문 사용)', exc_info=True)
        return norm_text


_RULES = {
    'ko': (_ko_has, _ko),
    'en': (_en_has, _en),
    'ja': (_ja_has, _ja),
}


def has_placeholder(norm_text: str, language: str) -> bool:
    rule = _RULES.get(language)
    return bool(norm_text) and rule is not None and rule[0](norm_text)


def to_speech_text(norm_text: str, language: str) -> str:
    """정규화된 텍스트 → 합성할 읽기. 자리표시어가 없으면 입력을 그대로 돌려준다."""
    if not has_placeholder(norm_text, language):
        return _ja_dict_reading(norm_text) if language == 'ja' else norm_text
    table = _READINGS.get(language) or {}
    reading = table.get(norm_text)
    if not reading:
        reading = _RULES[language][1](norm_text)
    reading = _WS_RE.sub(' ', reading).strip()
    reading = re.sub(r'\s+([,.!?;:)\]、。])', r'\1', reading)
    return reading or norm_text
