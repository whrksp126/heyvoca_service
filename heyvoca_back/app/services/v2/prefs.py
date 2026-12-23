"""v2 화면 전용 사용자 값(아바타·액자·한마디·예문 보기·테마·최근 검색어).

⚠ 아직 DB 칸이 없다 — 이 브랜치는 공용 로컬 DB 에 마이그레이션을 걸 수 없어 Redis 에 만료 없이 둔다.
  운영 전에 user 테이블(또는 user_v2_pref 테이블)로 옮겨야 한다(design_refs/hamdoku/docs/front_data_needs.md 'API 연결').
"""
from app import cache

DEFAULTS = {
    'avatar': 'happy', 'frame': 'wood', 'costume': '', 'motto': '', 'show_examples': True, 'theme': 'cream',
    'recent_search': [],
    # 학습 설정(2026-12): 새 단어 고르는 순서 · 문제 방향 · 듣기 문제 · 문제 자동 읽기
    'new_order': 'random', 'quiz_dir': 'mix', 'quiz_listen': True, 'auto_speak': True,
    # 실전 예문 학습(홈 동그란 버튼) 켜기·끄기(2026-12-21, '예문 보기' 대신)
    'sentence_study': False,   # 가입 기본 꺼짐(2026-12-22)
}
NEW_ORDERS = {'random', 'added', 'level', 'pick'}
QUIZ_DIRS = {'w2m', 'm2w', 'mix'}
COSTUMES = {'', 'safari', 'chef', 'crown', 'artist', 'sunglasses'}
FRAMES = {'wood', 'pink', 'mint', 'sky', 'lilac', 'gold'}
THEMES = {'cream', 'blossom', 'mint', 'sky', 'night'}


def _key(user_id):
    return 'v2:pref:%s' % user_id


def get(user_id):
    raw = cache.get(_key(user_id)) or {}
    out = dict(DEFAULTS)
    out.update({k: v for k, v in raw.items() if k in DEFAULTS})
    return out


def update(user_id, **patch):
    cur = cache.get(_key(user_id)) or {}
    cur.update({k: v for k, v in patch.items() if k in DEFAULTS})
    cache.set(_key(user_id), cur, timeout=0)
    return get(user_id)


def push_recent(user_id, word, limit=8):
    word = (word or '').strip()
    if not word:
        return get(user_id)['recent_search']
    cur = [w for w in get(user_id)['recent_search'] if w != word]
    cur = [word] + cur
    update(user_id, recent_search=cur[:limit])
    return cur[:limit]
