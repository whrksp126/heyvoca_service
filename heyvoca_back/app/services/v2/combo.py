"""v2 전역 콤보 — 학습 언어마다 따로(영어 콤보가 일본어에 섞이지 않게).

단어 학습(review 세션)의 단어별 첫 풀이만 쌓인다. 신규 단어 학습·틀린 단어 다시 풀기는 영향 없음.
20 이상에서 끊기면 at_risk 에 끊기기 직전 값을 남겨 두고, 콤보 방패로 되살릴 수 있다(다음 답안이 들어오면 사라짐).

저장: user_combo_lang(PK user_id+dict_lang). 행이 없으면 예전 Redis 값(v2:combo:<id>:<lang>)을,
그것도 없고 영어면 기존 user_combo 값을 이어받는다. 기존 user_combo 는 암기왕 업적용으로 그대로 쌓인다.
값을 바꾸는 함수는 행을 잠그고 스스로 commit 한다.
"""
from sqlalchemy.exc import IntegrityError

from app import cache, db
from app.utils.dict_lang import get_dict_lang

SAVE_MIN = 20


def _key(user_id, lang):
    return 'v2:combo:%s:%s' % (user_id, lang)


def _seed(user_id, lang):
    data = cache.get(_key(user_id, lang))
    if data is not None:
        return int(data.get('current') or 0), int(data.get('best') or 0), data.get('at_risk')
    if lang == 'en':
        from app.models.models import UserCombo
        row = db.session.query(UserCombo.current_combo, UserCombo.best_combo).filter(
            UserCombo.user_id == user_id).first()
        if row:
            return int(row[0] or 0), int(row[1] or 0), None
    return 0, 0, None


def _row(user_id, lang, lock):
    """잠근(lock=True) 또는 읽기 전용 행. 없으면 만들어 돌려준다."""
    from app.models.models import UserComboLang
    for _ in range(2):
        q = UserComboLang.query.filter_by(user_id=user_id, dict_lang=lang)
        row = q.with_for_update().first() if lock else q.first()
        if row is not None:
            return row
        cur, best, risk = _seed(user_id, lang)
        db.session.add(UserComboLang(user_id=user_id, dict_lang=lang, current=cur, best=best, at_risk=risk))
        try:
            db.session.commit()
        except IntegrityError:
            db.session.rollback()
    raise RuntimeError('user_combo_lang 행을 만들지 못했습니다')


def _out(row):
    return {'current': row.current, 'best': row.best, 'at_risk': row.at_risk,
            'status': 'AT_RISK' if row.at_risk else 'ACTIVE'}


def state(user_id):
    return _out(_row(user_id, get_dict_lang(), lock=False))


def apply(user_id, correct):
    row = _row(user_id, get_dict_lang(), lock=True)
    row.at_risk = None
    if correct:
        row.current += 1
        row.best = max(row.best, row.current)
    else:
        if row.current >= SAVE_MIN:
            row.at_risk = row.current
        row.current = 0
    out = _out(row)
    db.session.commit()
    return out


def restore(user_id):
    """콤보 방패 — 방금 끊긴 콤보를 되살린다. 끊긴 게 없으면 False."""
    row = _row(user_id, get_dict_lang(), lock=True)
    if not row.at_risk:
        db.session.rollback()
        return False
    row.current = row.at_risk
    row.best = max(row.best, row.current)
    row.at_risk = None
    db.session.commit()
    return True


def forfeit(user_id):
    row = _row(user_id, get_dict_lang(), lock=True)
    row.at_risk = None
    db.session.commit()
