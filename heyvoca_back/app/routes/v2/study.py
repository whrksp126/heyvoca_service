from uuid import UUID

from flask import g, request

from app.routes.v2 import v2_bp, auth_required
from app.services.v2 import study as svc
from app.services.v2.responses import ok, fail


def _run(fn):
    try:
        return ok(fn(UUID(g.user_id)))
    except svc.StudyError as e:
        return fail(e.code, e.message, e.status)


def _body():
    data = request.get_json(silent=True)
    return data if isinstance(data, dict) else {}


@v2_bp.route('/study/sessions', methods=['POST'])
@auth_required
def study_start():
    b = _body()
    return _run(lambda uid: svc.start_session(uid, b.get('mode'), b.get('count'), bool(b.get('force')), b.get('ids'), b.get('focus'),
                                          b.get('book_id'), b.get('scope')))


@v2_bp.route('/study/book-options', methods=['GET'])
@auth_required
def study_book_options():
    return _run(lambda uid: svc.book_options(uid, request.args.get('id')))


@v2_bp.route('/study/new-candidates', methods=['GET'])
@auth_required
def study_new_candidates():
    return _run(svc.new_candidates)


@v2_bp.route('/study/sessions/current', methods=['GET'])
@auth_required
def study_current():
    return _run(lambda uid: {'session': svc.current_session(uid, request.args.get('mode', 'review'))})


@v2_bp.route('/study/sessions/<uuid:sid>', methods=['GET'])
@auth_required
def study_get(sid):
    return _run(lambda uid: svc.get_session(uid, str(sid)))


@v2_bp.route('/study/sessions/<uuid:sid>/answers', methods=['POST'])
@auth_required
def study_answer(sid):
    b = _body()
    return _run(lambda uid: svc.submit_answer(
        uid, str(sid), b.get('question_id'), b.get('choice_id'), b.get('attempt', 1), b.get('time_taken_ms', 0)))


@v2_bp.route('/study/sessions/<uuid:sid>/complete', methods=['POST'])
@auth_required
def study_complete(sid):
    return _run(lambda uid: svc.complete_session(uid, str(sid)))


@v2_bp.route('/study/sessions/<uuid:sid>/records', methods=['POST'])
@auth_required
def study_record(sid):
    b = _body()
    return _run(lambda uid: svc.record_answer(uid, str(sid), b))
