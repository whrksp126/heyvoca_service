"""v2 통계 단어 목록의 품사 — 사전 뜻 품사를 뜻마다 붙인다(user_voca.meaning_pos 는 사용자가 적은 것만)."""
import json
from collections import namedtuple

import pytest

pytest.importorskip('flask')

from app.services.v2 import stats  # noqa: E402
import app.services.meaning_pos as mp  # noqa: E402

Row = namedtuple('Row', 'id word voca_meanings meaning_pos voca_id dict_lang')


class _Query:
    def __init__(self, rows):
        self.rows = rows

    def filter(self, *a):
        return self

    def all(self):
        return self.rows


def _words(monkeypatch, rows, lookup):
    seen = {}

    def fake_lookup(voca_ids, include_ja=False):
        seen['ids'], seen['include_ja'] = list(voca_ids), include_ja
        return lookup

    monkeypatch.setattr(stats.db.session, 'query', lambda *a: _Query(rows))
    monkeypatch.setattr(mp, 'load_dict_meaning_pos', fake_lookup)
    return stats._words([r.id for r in rows]), seen


def _row(uid, meanings, explicit=None, voca_id=10, lang='en'):
    return Row(uid, 'run', json.dumps(meanings, ensure_ascii=False),
               json.dumps(explicit, ensure_ascii=False) if explicit else None, voca_id, lang)


def test_dict_pos_per_meaning(monkeypatch):
    out, seen = _words(monkeypatch, [_row(1, ['달리다', '달리기', '운영하다'])],
                       {10: {'달리다': 'VERB', '달리기': 'NOUN'}})
    assert out[1] == {'word': 'run', 'meaning': '달리다, 달리기', 'meaningPos': ['동사', '명사'], 'pos': '동사·명사'}
    assert seen == {'ids': [10], 'include_ja': True}


def test_same_pos_once_and_explicit_first(monkeypatch):
    out, _ = _words(monkeypatch, [_row(1, ['달리다', '뛰다'], explicit={'뛰다': 'VERB'})], {10: {'달리다': 'VERB'}})
    assert out[1]['pos'] == '동사'


def test_custom_word_without_dict(monkeypatch):
    out, _ = _words(monkeypatch, [_row(1, ['달리다'], voca_id=None), _row(2, ['달리기'], {'달리기': 'NOUN'}, None)], {})
    assert (out[1]['pos'], out[2]['pos']) == ('', '명사')


def test_other_language_word_skips_dict(monkeypatch):
    """voca_id 는 언어별로 겹치므로 다른 언어 단어에는 지금 사전의 품사를 붙이지 않는다."""
    out, seen = _words(monkeypatch, [_row(1, ['달리다'], lang='ja')], {10: {'달리다': 'VERB'}})
    assert out[1]['pos'] == '' and seen['ids'] == []
