import pytest

from app.services.v2 import study as svc
from app.services.v2 import study_questions as Q


def _c(word, meaning, concepts=(), pos=None):
    return {'word': word, 'meanings': [meaning], 'concept_ids': list(concepts), 'pos': pos}


def test_distractors_skip_overlapping_meaning_and_concept():
    answer = _c('big', '큰', [1])
    pool = [_c('large', '거대한', [1]), _c('huge', '큰'), _c('BIG', '대형'), _c('cat', '고양이'),
            _c('dog', '개'), _c('sun', '해')]
    assert sorted(Q.pick_distractors(answer, pool, 'word')) == ['cat', 'dog', 'sun']


def test_distractors_prefer_same_pos_and_unique_text():
    answer = _c('run', '달리다', pos='VERB')
    pool = [_c('a', '사과', pos='NOUN'), _c('go', '가다', pos='VERB'), _c('leave', '가다', pos='VERB'),
            _c('eat', '먹다', pos='VERB'), _c('see', '보다', pos='VERB')]
    out = Q.pick_distractors(answer, pool, 'meaning')
    assert len(out) == len(set(out)) == 3 and '사과' not in out


def test_effect():
    assert svc._effect(False, 'review', None) is None
    assert svc._effect(True, 'review', None) == 'water'
    assert svc._effect(True, 'plant', None) is None
    assert svc._effect(True, 'plant', {'grew': True, 'stage_from': 'UNPLANTED_SEED'}) == 'plant'
    assert svc._effect(True, 'review', {'grew': True, 'stage_from': 'SPROUT'}) == 'grow'


class FakeCache:
    def __init__(self):
        self.d = {}

    def get(self, k):
        return self.d.get(k)

    def set(self, k, v, timeout=None):
        self.d[k] = v

    def add(self, k, v, timeout=None):
        return False if k in self.d else not self.d.update({k: v})

    def delete(self, k):
        self.d.pop(k, None)


def _q(qid, qtype, uv=1):
    return {'id': qid, 'type': qtype, 'user_voca_id': uv, 'prompt': {}, 'answer': 'c1',
            'choices': [{'id': 'c0', 'text': 'x'}, {'id': 'c1', 'text': 'y'}]}


@pytest.fixture
def session(monkeypatch):
    def make(mode, questions):
        monkeypatch.setattr(svc, 'cache', FakeCache())
        calls = []
        monkeypatch.setattr(svc, '_record',
                            lambda st, q, correct, ms: calls.append((q['user_voca_id'], correct, ms)) or {})
        svc._save({'session_id': 's', 'user_id': 'u', 'mode': mode, 'questions': questions,
                   'words': {1: {'word': 'w', 'meaning': 'm'}}, 'attempts': {}, 'logged': [],
                   'combo_run': 0, 'best_run': 0, 'result': None, 'rewards': [],
                   'streak_qualified_now': False, 'milestone': None})
        return calls
    return make


def test_review_duplicate_submit_records_once(session):
    calls = session('review', [_q('q1', Q.EN_KO)])
    first = svc.submit_answer('u', 's', 'q1', 'c0', 1, 900)
    again = svc.submit_answer('u', 's', 'q1', 'c1', 1, 900)   # 같은 회차 재전송은 첫 결과 그대로
    assert (first['correct'], again['correct'], again['duplicate']) == (False, False, True)
    assert calls == [(1, False, 900)]
    assert first['correct_choice_id'] == 'c1' and first['progress']['finished']


def test_plant_records_once_after_all_steps_correct(session):
    calls = session('plant', [_q('q1', Q.MEET), _q('q2', Q.EN_KO), _q('q3', Q.KO_EN)])
    svc.submit_answer('u', 's', 'q1')
    svc.submit_answer('u', 's', 'q2', 'c0', 1, 100)
    svc.submit_answer('u', 's', 'q3', 'c1', 1, 200)
    assert calls == []                      # 영한이 아직 오답
    r = svc.submit_answer('u', 's', 'q2', 'c1', 2, 300)
    assert calls == [(1, True, 500)] and r['word_recorded'] and r['progress']['finished']
    svc.submit_answer('u', 's', 'q2', 'c1', 3, 300)
    assert len(calls) == 1


def test_other_users_session_is_hidden(session):
    session('review', [_q('q1', Q.EN_KO)])
    with pytest.raises(svc.StudyError) as e:
        svc.submit_answer('other', 's', 'q1', 'c1')
    assert e.value.status == 404


def test_complete_requires_all_questions(session):
    session('review', [_q('q1', Q.EN_KO)])
    with pytest.raises(svc.StudyError) as e:
        svc.complete_session('u', 's')
    assert e.value.code == 'not_finished'


def test_review_takes_due_words_including_rotten(monkeypatch):
    from types import SimpleNamespace as NS
    import app.services.recommend.pool as pool_mod

    def item(uv, bucket, nr):
        return NS(user_voca_id=uv, user_voca_book_id=None, voca_id=None, word='w%d' % uv, meanings=['m'],
                  concept_ids=[], meaning_pos=[], bucket=bucket, fsrs_state={'next_review': nr})

    pool = [item(1, 'today', '2026-01-03'), item(2, 'overdue', '2026-01-01'),
            item(3, 'long', '2027-01-01'), item(4, 'overdue', '2026-01-02')]
    monkeypatch.setattr(pool_mod, 'build_candidate_pool', lambda *a, **k: pool)
    monkeypatch.setattr(svc, '_bridge', lambda view, **kw: {'session_id': 's'})
    monkeypatch.setattr(svc, '_review_items', lambda items: [it.user_voca_id for it in items])
    assert sorted(svc._pick_review('u', 2)[1]) == [2, 4]
    assert sorted(svc._pick_review('u', 10)[1]) == [1, 2, 4]


# ── 단어장 골라 학습 ──

def _cand(uv, bucket):
    from types import SimpleNamespace as NS
    return NS(user_voca_id=uv, bucket=bucket)


def test_book_study_choose_least_seen_then_due():
    from app.services.v2 import book_study as bs
    pool = [_cand(1, 'long'), _cand(2, 'today'), _cand(3, 'new'), _cand(4, 'overdue')]
    assert {it.user_voca_id for it in bs.choose(pool, 2, {})} == {2, 4}
    assert {it.user_voca_id for it in bs.choose(pool, 2, {2: 1, 4: 1})} == {1, 3}
    assert [it.user_voca_id for it in bs.in_scope(pool, 'new', set())] == [3]
    assert [it.user_voca_id for it in bs.in_scope(pool, 'weak', {4})] == [4]
    assert [bs.is_practice(b) for b in ('new', 'overdue', 'today', 'short', 'long')] == [False, False, False, True, True]


def test_book_study_practice_word_is_not_recorded(session, monkeypatch):
    session('review', [])
    logged = []
    monkeypatch.setattr(svc, '_record_typed', lambda st, q, *a: logged.append(q['user_voca_id']) or {})
    st = svc.cache.get(svc._key('s'))
    st.update(learn_words=[], records=[], book='b', practice=[1], new_ids=[], words={1: {'word': 'a'}, 2: {'word': 'b'}})
    body = {'type': 'mc', 'correct': True, 'record': True}
    r1 = svc.record_answer('u', 's', {**body, 'user_voca_id': 1})
    r2 = svc.record_answer('u', 's', {**body, 'user_voca_id': 2})
    assert logged == [2]
    assert (r1['word_recorded'], r2['word_recorded']) == (False, True)
    assert 'global_combo' not in r2
    assert [x['user_voca_id'] for x in st['records']] == [1, 2]
