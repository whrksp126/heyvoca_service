from uuid import UUID

from flask import g, request

from app.routes.v2 import v2_bp, auth_required
from app.services.v2 import catalog as svc
from app.services.v2.responses import ok, fail


def _run(fn):
    try:
        return ok(fn(UUID(g.user_id)))
    except svc.CatalogError as e:
        return fail(e.code, e.message, e.status)


def _body():
    data = request.get_json(silent=True)
    return data if isinstance(data, dict) else {}


@v2_bp.route('/books', methods=['GET'])
@auth_required
def books():
    return _run(svc.my_books)


@v2_bp.route('/books/words', methods=['GET'])
@auth_required
def book_words():
    return _run(lambda uid: svc.book_words(uid, request.args.get('id')))


@v2_bp.route('/books', methods=['POST'])
@auth_required
def book_create():
    b = _body()
    return _run(lambda uid: svc.create_book(uid, b.get('title')))


@v2_bp.route('/books/rename', methods=['POST'])
@auth_required
def book_rename():
    b = _body()
    return _run(lambda uid: svc.rename_book(uid, b.get('id'), b.get('title')))


@v2_bp.route('/books/delete', methods=['POST'])
@auth_required
def book_delete():
    b = _body()
    return _run(lambda uid: svc.delete_book(uid, b.get('id')))


@v2_bp.route('/dict/home', methods=['GET'])
@auth_required
def dict_home():
    return _run(svc.dict_home)


@v2_bp.route('/dict/suggest', methods=['GET'])
@auth_required
def dict_suggest():
    return _run(lambda uid: svc.suggest(uid, request.args.get('q')))


@v2_bp.route('/dict/word', methods=['GET'])
@auth_required
def dict_word():
    return _run(lambda uid: svc.dict_word(uid, request.args.get('w')))


@v2_bp.route('/dict/add', methods=['POST'])
@auth_required
def dict_add():
    b = _body()
    return _run(lambda uid: svc.dict_add(uid, b.get('w'), b.get('book_id')))


@v2_bp.route('/dict/recent', methods=['POST'])
@auth_required
def dict_recent():
    from app.services.v2 import prefs
    b = _body()
    words = [str(w) for w in (b.get('recent') or []) if w][:8]
    return _run(lambda uid: {'recent': prefs.update(uid, recent_search=words)['recent_search']})


@v2_bp.route('/shop', methods=['GET'])
@auth_required
def shop():
    return _run(svc.shop)


@v2_bp.route('/shop/book', methods=['GET'])
@auth_required
def shop_book():
    return _run(lambda uid: svc.shop_book(uid, request.args.get('id')))


@v2_bp.route('/shop/buy', methods=['POST'])
@auth_required
def shop_buy():
    b = _body()
    return _run(lambda uid: svc.buy(uid, b))


@v2_bp.route('/items', methods=['GET'])
@auth_required
def study_items():
    return _run(svc.items)


@v2_bp.route('/combo/forfeit', methods=['POST'])
@auth_required
def combo_forfeit():
    return _run(svc.forfeit_combo)


@v2_bp.route('/items/use', methods=['POST'])
@auth_required
def use_study_item():
    body = _body()
    return _run(lambda uid: svc.use_item(uid, body))


@v2_bp.route('/shop/gems', methods=['GET'])
@auth_required
def shop_gems():
    return _run(lambda uid: svc.gem_products(request.args.get('platform')))
