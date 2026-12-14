"""기존 학습 라우트의 본문을 v2 요청 안에서 그대로 실행하는 어댑터.

채점(FSRS·로그·통계·수준·농장·콤보·연속 학습), 세션 생성/종료, 출석·업적·데일리 미션 처리는
라우트 함수 안에만 있어 서비스 함수로 import 할 수 없다. 복제하면 부수 효과가 조용히 어긋나므로
인증 데코레이터만 벗긴(`__wrapped__`) 원본 함수를 하위 요청 컨텍스트에서 호출한다.

- 같은 app 이라 app context(=g, DB 세션)는 유지된다 → g.user_id / g.dict_lang 그대로.
- 호출 전 세션에 커밋 안 된 변경이 있으면 안 된다(원본이 begin_user_tx 를 쓴다).
"""
from flask import current_app


def call_view(view, method='POST', path='/', json=None, query=None, **view_args):
    """(status, body dict) 반환."""
    app = current_app._get_current_object()
    fn = view.__wrapped__   # jwt_required 안쪽. auth_required 가 이미 인증했다.
    with app.test_request_context(path, method=method, json=json, query_string=query):
        rv = fn(**view_args)
        status = 200
        if isinstance(rv, tuple):
            rv, status = rv[0], rv[1]
        body = rv.get_json(silent=True) if hasattr(rv, 'get_json') else rv
    return status, body or {}
