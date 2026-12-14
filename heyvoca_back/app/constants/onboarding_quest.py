"""폐지한 입문 퀘스트의 정의 — 과거 기록(user_onboarding_mission)을 읽는 어드민 통계 전용.

퀘스트 완료 처리·보상·API 는 없다. 새 완료 기록은 생기지 않는다.
"""

ONBOARDING_MISSIONS = [
    {'key': 'buy_book',    'order': 1, 'title': '서점에서 단어장 구매',     'unlocks': None, 'reward_gem': 5},
    {'key': 'plant_seed',  'order': 2, 'title': '새 씨앗 심기',            'unlocks': None, 'reward_gem': 5},
    {'key': 'care_farm',   'order': 3, 'title': '농장 돌보기',             'unlocks': None, 'reward_gem': 5},
    {'key': 'search_word', 'order': 4, 'title': '사전에서 단어 검색',       'unlocks': None, 'reward_gem': 5},
    {'key': 'make_book',   'order': 5, 'title': '단어장 만들고 단어 추가',   'unlocks': None, 'reward_gem': 5},
    {'key': 'free_test',   'order': 6, 'title': '자유 설정 테스트',         'unlocks': None, 'reward_gem': 10},
    {'key': 'focus_study', 'order': 7, 'title': '집중 반복 듣기',           'unlocks': None, 'reward_gem': 10},
]
REQUIRED_MISSION_KEYS = ('buy_book', 'plant_seed', 'care_farm')
# 홈 퀘스트 카드를 숨긴 계정의 표식 행(mission_key)
QUEST_HIDDEN_KEY = '_quest_hidden'
# 퀘스트 대상이었던 사용자 표식 — 온보딩 세션(is_onboarding)의 test_type
PLACEMENT_SESSION_TYPE = 'placement'
