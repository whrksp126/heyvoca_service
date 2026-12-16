"""단어 쉬움 정도 — v2 '새 단어 고르는 순서: 쉬운 단어부터'와 직접 고르기 목록의 수준 표시에 쓴다.

en: voca_label.cefr(A1~C2), 같으면 빈도(freq_zipf 높을수록 쉬움). ja: voca_ja.jlpt(N5 가 가장 쉬움).
라벨이 없는 단어(직접 만든 단어 등)는 맨 뒤.
"""
import logging

from app import db
from app.utils.dict_lang import get_dict_lang

_log = logging.getLogger(__name__)
_CEFR = {'A1': 1, 'A2': 2, 'B1': 3, 'B2': 4, 'C1': 5, 'C2': 6}
_JLPT = {'N5': 1, 'N4': 2, 'N3': 3, 'N2': 4, 'N1': 5}


def levels(voca_ids):
    """{voca_id: (rank, label)} — rank 가 작을수록 쉬움. label 은 화면용(A1, N5 …)."""
    ids = sorted({int(v) for v in voca_ids if v})
    if not ids:
        return {}
    try:
        if get_dict_lang() == 'ja':
            from app.models.models import VocaJa
            rows = db.session.query(VocaJa.voca_id, VocaJa.jlpt, VocaJa.freq_rank).filter(VocaJa.voca_id.in_(ids)).all()
            return {v: (_JLPT.get(j or '', 9) + (fr or 99999) / 1e6, j) for v, j, fr in rows if j}
        from app.models.models import VocaLabel
        rows = db.session.query(VocaLabel.voca_id, VocaLabel.cefr, VocaLabel.freq_zipf).filter(VocaLabel.voca_id.in_(ids)).all()
        return {v: (_CEFR.get(c or '', 9) - (z or 0) / 100.0, c) for v, c, z in rows if c}
    except Exception:
        _log.warning('단어 수준 조회 실패(순서는 담은 순)', exc_info=True)
        return {}


def ease_key(items):
    lv = levels([it.voca_id for it in items])
    return lambda it: (lv.get(it.voca_id, (99, None))[0], it.user_voca_id)
