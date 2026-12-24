"""v2 내 단어장·상점 미리보기 단어 목록의 품사."""
import json

import pytest

pytest.importorskip('flask')

from app.services.v2 import catalog  # noqa: E402
import app.services.meaning_pos as mp  # noqa: E402


class _Query:
    def __init__(self, rows):
        self.rows = rows

    def __getattr__(self, name):   # join / filter / order_by / limit
        return lambda *a, **k: self

    def all(self):
        return self.rows


def _dump(v):
    return json.dumps(v, ensure_ascii=False) if v is not None else None


def _row(uid, meanings, explicit=None, voca_id=10, lang='en', map_meanings=None):
    return (uid, 'run%d' % uid, _dump(meanings), voca_id, _dump(map_meanings), _dump(explicit), lang)


def _word_rows(monkeypatch, rows, lookup, lang='en'):
    calls = []

    def fake_lookup(voca_ids, include_ja=False):
        calls.append((list(voca_ids), include_ja))
        return lookup

    monkeypatch.setattr(catalog.db.session, 'query', lambda *a: _Query(rows))
    monkeypatch.setattr(catalog, '_lang', lambda: lang)
    monkeypatch.setattr(mp, 'load_dict_meaning_pos', fake_lookup)
    return catalog._word_rows([1]), calls


def test_dict_pos_per_meaning_in_one_lookup(monkeypatch):
    out, calls = _word_rows(monkeypatch, [_row(1, ['달리다', '달리기', '운영하다']), _row(2, ['뛰다'], voca_id=11)],
                            {10: {'달리다': 'VERB', '달리기': 'NOUN'}, 11: {'뛰다': 'VERB'}})
    assert out[0] == {'id': 1, 'word': 'run1', 'meaning': '달리다, 달리기', 'meaningPos': ['동사', '명사'], 'pos': '동사·명사'}
    assert out[1]['pos'] == '동사'
    assert calls == [([10, 11], True)]


def test_custom_meaning_and_map_override(monkeypatch):
    out, _ = _word_rows(monkeypatch, [_row(1, ['달리다'], explicit={'질주': 'NOUN'}, voca_id=None, map_meanings=['질주']),
                                      _row(2, ['모름'], voca_id=None)], {})
    assert (out[0]['meaning'], out[0]['pos'], out[1]['pos']) == ('질주', '명사', '')


def test_japanese_and_other_language(monkeypatch):
    out, calls = _word_rows(monkeypatch, [_row(1, ['먹다'], lang='ja'), _row(2, ['먹다'], lang='en')],
                            {10: {'먹다': 'VERB'}}, lang='ja')
    assert (out[0]['pos'], out[1]['pos']) == ('동사', '')
    assert calls == [([10], True)]


def test_shop_preview_pos(monkeypatch):
    words = [{'id': 10, 'origin': 'run', 'meanings': ['달리다', '달리기'], 'meaningPos': ['VERB', 'NOUN']},
             {'id': 11, 'origin': 'x', 'meanings': ['뜻'], 'meaningPos': [None]}]
    monkeypatch.setattr(catalog, '_call', lambda *a, **k: (200, {'data': {'name': 'b', 'gem': 1, 'words': words}}))
    monkeypatch.setattr(catalog.db.session, 'query', lambda *a: _Query([]))
    monkeypatch.setattr(catalog, '_bought_ids', lambda uid: set())
    out = catalog.shop_book(1, '3')['words']
    assert (out[0]['meaningPos'], out[0]['pos']) == (['동사', '명사'], '동사·명사')
    assert (out[1]['meaningPos'], out[1]['pos']) == ([''], '')
