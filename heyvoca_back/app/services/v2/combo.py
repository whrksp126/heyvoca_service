"""v2 전역 콤보 — 학습 언어마다 따로(영어 콤보가 일본어에 섞이지 않게).

단어 학습(review 세션)의 단어별 첫 풀이만 쌓인다. 신규 단어 학습·틀린 단어 다시 풀기는 영향 없음.
20 이상에서 끊기면 at_risk 에 끊기기 직전 값을 남겨 두고, 콤보 방패로 되살릴 수 있다(다음 답안이 들어오면 사라짐).

⚠ 아직 DB 칸이 없다 — 이 브랜치는 공용 로컬 DB 에 마이그레이션을 걸 수 없어 Redis 에 만료 없이 둔다(prefs.py 와 같은 사정).
  운영 전에 user_combo 에 dict_lang 을 더해(PK user_id+dict_lang) 옮겨야 한다.
  영어는 처음 읽을 때 기존 user_combo 값을 이어받는다. 기존 user_combo 는 암기왕 업적용으로 그대로 쌓인다.
"""
from app import cache, db
from app.utils.dict_lang import get_dict_lang

SAVE_MIN = 20


def _key(user_id, lang):
    return 'v2:combo:%s:%s' % (user_id, lang)


def _load(user_id, lang=None):
    lang = lang or get_dict_lang()
    data = cache.get(_key(user_id, lang))
    if data is None:
        data = {'current': 0, 'best': 0, 'at_risk': None}
        if lang == 'en':
            from app.models.models import UserCombo
            row = db.session.query(UserCombo.current_combo, UserCombo.best_combo).filter(
                UserCombo.user_id == user_id).first()
            if row:
                data['current'], data['best'] = int(row[0] or 0), int(row[1] or 0)
        cache.set(_key(user_id, lang), data, timeout=0)
    return data, lang


def state(user_id):
    data, _ = _load(user_id)
    return {'current': data['current'], 'best': data['best'], 'at_risk': data.get('at_risk'),
            'status': 'AT_RISK' if data.get('at_risk') else 'ACTIVE'}


def apply(user_id, correct):
    data, lang = _load(user_id)
    data['at_risk'] = None
    if correct:
        data['current'] += 1
        data['best'] = max(data['best'], data['current'])
    else:
        if data['current'] >= SAVE_MIN:
            data['at_risk'] = data['current']
        data['current'] = 0
    cache.set(_key(user_id, lang), data, timeout=0)
    return state(user_id)


def restore(user_id):
    """콤보 방패 — 방금 끊긴 콤보를 되살린다. 끊긴 게 없으면 False."""
    data, lang = _load(user_id)
    if not data.get('at_risk'):
        return False
    data['current'] = data['at_risk']
    data['best'] = max(data['best'], data['current'])
    data['at_risk'] = None
    cache.set(_key(user_id, lang), data, timeout=0)
    return True


def forfeit(user_id):
    data, lang = _load(user_id)
    data['at_risk'] = None
    cache.set(_key(user_id, lang), data, timeout=0)
