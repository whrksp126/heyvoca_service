import json
from flask import request, jsonify, g
# from datetime import datetime, timedelta
import datetime
from uuid import UUID

from app.routes import user_voca_book_bp
from app.models.models import db, UserVocaBook
from app.utils.db_lock import begin_user_tx
from app.services.user_voca_purge import purge_orphan_user_vocas, invalidate_user_word_caches
from app.utils.jwt_utils import jwt_required


# 단어장 수정
@user_voca_book_bp.route('/update', methods=['PATCH'])
@jwt_required
def update_user_voca_book():
    data = request.get_json()
    user_id = UUID(g.user_id)
    user_voca_book_id = UUID(data.get('id'))
    if not user_voca_book_id:
        return jsonify({'code': 400, 'message': 'ID가 필요합니다.'}), 400

    user_voca_book = db.session.query(UserVocaBook).filter(
        UserVocaBook.id == user_voca_book_id,
        UserVocaBook.user_id == user_id
    ).first()
    if not user_voca_book:
        return jsonify({'code': 404, 'message': '해당 단어장이 존재하지 않습니다.'}), 404

    is_purchased = user_voca_book.bookstore_id is not None

    # 제공받은(검증) 단어장도 이름/색은 내 목록을 정리하는 수단이므로 허용한다.
    # 단어 목록(words)만 사전 데이터이므로 계속 막는다.
    if is_purchased and 'words' in data:
        return jsonify({'code': 403, 'message': '제공받은 단어장의 단어는 변경할 수 없어요.'}), 403

    # 넘어온 key만 업데이트
    if 'title' in data:
        user_voca_book.name = data['title']
    if 'color' in data:
        user_voca_book.color = json.dumps(data['color'])
    if 'words' in data:
        user_voca_book.voca_list = json.dumps(data['words'])
    if 'total' in data:
        user_voca_book.total_word_cnt = data['total']
    if 'memorized' in data and data['memorized'] is not None:
        user_voca_book.memorized_word_cnt = data['memorized']

    user_voca_book.updated_at = datetime.datetime.utcnow()
    db.session.commit()

    data = {
        'createdAt': user_voca_book.created_at + datetime.timedelta(hours=9),
        'updatedAt': user_voca_book.updated_at + datetime.timedelta(hours=9) if user_voca_book.updated_at else None
    }

    return jsonify({'code': 200, 'data': data}), 200


@user_voca_book_bp.route('/delete', methods=['DELETE'])
@jwt_required
def delete_user_voca_book():
    data = request.get_json()
    user_id = UUID(g.user_id)
    user_voca_book_id = UUID(data['id'])

    # 사용자 단위 직렬화(`db_lock.begin_user_tx`) — 아래 '다른 단어장에도 있는가' 판정 뒤 단어를
    # 지우는데, 그 사이 다른 요청이 같은 단어를 다른 단어장에 연결하거나 학습(게임 행 생성)하면
    # 판정이 틀어져 삭제가 FK(1451)로 통째로 실패하거나 방금 연결한 단어가 사라진다.
    begin_user_tx(user_id)
    user_voca_book = db.session.query(UserVocaBook).filter(
        UserVocaBook.id == user_voca_book_id,
        UserVocaBook.user_id == user_id
    ).first()

    if not user_voca_book:
        db.session.rollback()
        return jsonify({'code': 404, 'message': '해당 단어장이 존재하지 않습니다.'}), 404

    # 제공받은(검증) 단어장도 단어장 자체는 삭제 가능 — 잠기는 건 단어 데이터뿐이다.

    try:
        # 1. 삭제 대상 단어장에 포함된 단어 ID(user_voca_id) 목록 수집
        voca_ids = [m.user_voca_id for m in user_voca_book.voca_maps if m.user_voca_id is not None]

        # 2. 단어장 삭제 (UserVocaBookMap은 cascade="all, delete-orphan"으로 자동 삭제)
        db.session.delete(user_voca_book)
        db.session.flush()

        # 3. 다른 단어장 매핑이 남지 않은 단어는 학습 상태(UserVoca·게임 행)까지 지운다
        purge_orphan_user_vocas(user_id, voca_ids)

        db.session.commit()
    except Exception as e:
        db.session.rollback()
        print("###delete_user_voca_book error : ", e)
        return jsonify({'code': 500, 'message': '단어장 삭제 중 오류가 발생했습니다.'}), 500

    # 추천 풀 캐시(30초)를 비우지 않으면 지운 단어가 곧바로 '새 씨앗 심기'에 다시 나온다.
    invalidate_user_word_caches(user_id)
    return jsonify({'code': 200, 'data': {}}), 200
