"""v2 화면 전용 사용자 값(아바타·액자·한마디·예문 보기·테마·최근 검색어).

저장: user_v2_pref(JSON 1행). 예전 Redis 값(v2:pref:<id>)은 처음 읽을 때 한 번 옮긴다.
값을 바꾸는 함수는 스스로 commit 한다(예전 Redis 저장과 같은 즉시 반영).
"""
from app import cache, db

DEFAULTS = {
    'avatar': 'happy', 'frame': 'wood', 'costume': '', 'motto': '', 'show_examples': True, 'theme': 'cream',
    'recent_search': [],
    # 학습 설정(2026-12): 새 단어 고르는 순서 · 문제 방향 · 듣기 문제 · 문제 자동 읽기
    'new_order': 'random', 'quiz_dir': 'mix', 'quiz_listen': True, 'auto_speak': True,
    # 실전 예문 학습(홈 동그란 버튼) 켜기·끄기(2026-12-21, '예문 보기' 대신)
    'sentence_study': False,   # 가입 기본 꺼짐(2026-12-22)
    # 7일 선물 주기를 세기 시작한 날(YYYY-MM-DD) — 새 앱에서 연속 학습 화면을 처음 계산한 날. 서버만 쓴다.
    'week_anchor': None,
    # 실험실 '먼저 떠올려 보기'를 켠 사람이 학습 설정에서 실제로 적용할지(2026-12-24, 기본 적용)
    'recall_apply': True,
}
NEW_ORDERS = {'random', 'added', 'level', 'pick'}
QUIZ_DIRS = {'w2m', 'm2w', 'mix'}
COSTUMES = {'', 'safari', 'chef', 'crown', 'artist', 'sunglasses'}
FRAMES = {'wood', 'pink', 'mint', 'sky', 'lilac', 'gold'}
THEMES = {'cream', 'blossom', 'mint', 'sky', 'night'}


def _key(user_id):
    return 'v2:pref:%s' % user_id


def _row(user_id, lock=False):
    from app.models.models import UserV2Pref
    q = UserV2Pref.query.filter_by(user_id=user_id)
    return q.with_for_update().first() if lock else q.first()


def _raw(user_id):
    row = _row(user_id)
    if row is not None:
        return dict(row.data or {})
    return dict(cache.get(_key(user_id)) or {})   # 예전 Redis 값(옮기기 전)


def get(user_id):
    raw = _raw(user_id)
    out = dict(DEFAULTS)
    out.update({k: v for k, v in raw.items() if k in DEFAULTS})
    return out


def update(user_id, **patch):
    from app.models.models import UserV2Pref
    from sqlalchemy.exc import IntegrityError
    patch = {k: v for k, v in patch.items() if k in DEFAULTS}
    for _ in range(2):
        try:
            row = _row(user_id, lock=True)
            if row is None:
                cur = {k: v for k, v in (cache.get(_key(user_id)) or {}).items() if k in DEFAULTS}
                cur.update(patch)
                db.session.add(UserV2Pref(user_id=user_id, data=cur))
            else:
                cur = dict(row.data or {})
                cur.update(patch)
                row.data = cur
            db.session.commit()
            break
        except IntegrityError:   # 동시에 첫 행을 만들었다 — 다시 읽어 덮어쓴다
            db.session.rollback()
    return get(user_id)


def push_recent(user_id, word, limit=8):
    word = (word or '').strip()
    if not word:
        return get(user_id)['recent_search']
    cur = [w for w in get(user_id)['recent_search'] if w != word]
    cur = [word] + cur
    update(user_id, recent_search=cur[:limit])
    return cur[:limit]
