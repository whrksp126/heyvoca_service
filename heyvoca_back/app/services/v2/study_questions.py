"""v2 학습 문제 구성 — 추천 응답 item → 만나기/영한/한영 문제. 정답(answer)은 서버 상태에만 둔다."""
import random

from app import db

CHOICE_COUNT = 4
EN_KO = 'multipleChoice'            # 단어를 보고 뜻 고르기
KO_EN = 'reverseMultipleChoice'     # 뜻을 보고 단어 고르기
MEET = 'meet'

# 추천 item 의 공통 키 — 이 밖의 키는 언어별 표기 필드(일본어 reading 등)라 prompt 에 그대로 싣는다.
_ITEM_KEYS = {
    'user_voca_id', 'user_voca_book_id', 'voca_id', 'word', 'meanings', 'concept_ids', 'meaning_concepts',
    'meaning_pos', 'examples', 'fsrs', 'priority_bucket', 'suggested_question_type', 'reason',
    'tier_target', 'tier_shown', 'question_payload', 'question_payloads', 'sentence_arrange', 'dict_detail',
}


def meaning_text(meanings):
    return ', '.join([str(m) for m in (meanings or []) if m][:2])


def _norm(s):
    return ''.join(str(s or '').split()).lower()


def pick_distractors(answer, candidates, field, n=CHOICE_COUNT - 1, rng=random):
    """오답 보기 n개. answer/candidates = {'word','meanings','concept_ids','pos'}.

    뜻이 겹치는 단어(같은 concept 또는 같은 뜻 문자열)와 같은 표기는 제외, 같은 품사를 우선한다.
    field = 'meaning'(영한) | 'word'(한영). 순수 함수.
    """
    a_concepts = set(answer.get('concept_ids') or [])
    a_meanings = {_norm(m) for m in answer.get('meanings') or []}
    text_of = (lambda c: meaning_text(c.get('meanings'))) if field == 'meaning' else (lambda c: c.get('word'))
    seen = {_norm(text_of(answer))}
    ordered = list(candidates)
    rng.shuffle(ordered)
    a_pos = answer.get('pos')
    ordered.sort(key=lambda c: 0 if a_pos and c.get('pos') == a_pos else 1)
    out = []
    for c in ordered:
        if len(out) >= n:
            break
        text = text_of(c)
        if not text or _norm(text) in seen or _norm(c.get('word')) == _norm(answer.get('word')):
            continue
        if a_concepts & set(c.get('concept_ids') or []):
            continue
        if a_meanings & {_norm(m) for m in c.get('meanings') or []}:
            continue
        seen.add(_norm(text))
        out.append(text)
    return out


def _user_candidates(user_id):
    """사용자 단어(현재 학습 언어). 글자 밭 단어는 뺀다."""
    from app.models.models import UserVoca
    from app.services.recommend.pool import build_candidate_pool
    from app.utils.script_scope import script_user_voca_ids_subquery
    script_ids = {r[0] for r in db.session.query(UserVoca.id).filter(
        UserVoca.id.in_(script_user_voca_ids_subquery(user_id))).all()}
    return [{'word': it.word, 'meanings': it.meanings, 'concept_ids': it.concept_ids,
             'pos': (it.meaning_pos or [None])[0]}
            for it in build_candidate_pool(user_id, None) if it.user_voca_id not in script_ids]


def _dict_candidates(limit=60):
    """사용자 단어가 모자랄 때 사전에서 무작위 구간을 가져온다(현재 학습 언어 schema)."""
    from sqlalchemy import func
    from app.models.models import Voca, VocaMeaning, VocaMeaningMap
    top = db.session.query(func.max(Voca.id)).scalar() or 0
    start = random.randint(0, max(0, top - limit))
    rows = (db.session.query(Voca.id, Voca.word, VocaMeaning.meaning, VocaMeaning.pos)
            .join(VocaMeaningMap, VocaMeaningMap.voca_id == Voca.id)
            .join(VocaMeaning, VocaMeaning.id == VocaMeaningMap.meaning_id)
            .filter(Voca.id >= start)
            .order_by(Voca.id)
            .limit(limit).all())
    out = {}
    for vid, word, meaning, pos in rows:
        c = out.setdefault(vid, {'word': word, 'meanings': [], 'concept_ids': [], 'pos': pos})
        c['meanings'].append(meaning)
    return list(out.values())


def _choices(answer, pools, field):
    """(choices, answer_choice_id). pools[0]=사용자 단어, 모자라면 사전."""
    wrong = pick_distractors(answer, pools[0], field)
    if len(wrong) < CHOICE_COUNT - 1:
        if len(pools) == 1:
            pools.append(pools[0] + _dict_candidates())
        wrong = pick_distractors(answer, pools[1], field)
    right = meaning_text(answer['meanings']) if field == 'meaning' else answer['word']
    texts = wrong + [right]
    random.shuffle(texts)
    return [{'id': 'c%d' % i, 'text': t} for i, t in enumerate(texts)], 'c%d' % texts.index(right)


def build_questions(user_id, mode, items):
    """(questions, words). questions[i] 의 'answer' 는 클라이언트에 보내지 않는다."""
    pools = [_user_candidates(user_id)]
    words, meet, en_ko, ko_en, review = {}, [], [], [], []

    for it in items:
        if not it.get('meanings') or not it.get('word'):
            continue
        uv = it['user_voca_id']
        answer = {'word': it['word'], 'meanings': it['meanings'], 'concept_ids': it.get('concept_ids'),
                  'pos': (it.get('meaning_pos') or [None])[0]}
        detail = it.get('dict_detail') or {}
        base = {'word': it['word'], 'meanings': it['meanings'], 'meaning_pos': it.get('meaning_pos') or [],
                'pronunciation': detail.get('pronunciation')}
        base.update({k: v for k, v in it.items() if k not in _ITEM_KEYS})
        words[uv] = {
            'user_voca_book_id': it.get('user_voca_book_id'), 'word': it['word'],
            'meaning': meaning_text(it['meanings']),
            # tier 진행은 추천한 유형 그대로 낼 때만 기록한다(다른 유형으로 낸 답은 tier 를 건드리지 않는다)
            'suggested': it.get('suggested_question_type'),
            'tier_target': it.get('tier_target'), 'tier_shown': it.get('tier_shown'),
        }

        def make(qtype):
            prompt = dict(base)
            q = {'user_voca_id': uv, 'type': qtype, 'prompt': prompt, 'choices': [], 'answer': None}
            if qtype == MEET:
                ex = (it.get('examples') or [None])[0]
                prompt['example'] = ex
                return q
            if qtype == EN_KO:
                for k in ('meanings', 'meaning_pos'):
                    prompt.pop(k, None)
                q['choices'], q['answer'] = _choices(answer, pools, 'meaning')
            else:
                # 한영: 정답 단어와 읽기 표기를 싣지 않는다
                q['prompt'] = {'meanings': it['meanings'], 'meaning_pos': it.get('meaning_pos') or []}
                q['choices'], q['answer'] = _choices(answer, pools, 'word')
            return q

        if mode == 'plant':
            meet.append(make(MEET))
            en_ko.append(make(EN_KO))
            ko_en.append(make(KO_EN))
        else:
            review.append(make(KO_EN if it.get('suggested_question_type') == KO_EN else EN_KO))

    if mode == 'plant':
        random.shuffle(en_ko)
        random.shuffle(ko_en)
        questions = meet + en_ko + ko_en
    else:
        questions = review
    for i, q in enumerate(questions):
        q['id'] = 'q%d' % (i + 1)
    return questions, words
