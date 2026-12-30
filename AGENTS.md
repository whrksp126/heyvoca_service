# heyvoca_service

| 위치 | 내용 |
|---|---|
| `heyvoca_back/` | Flask 2.0 + SQLAlchemy 1.4 + MySQL 8 + Redis |
| `heyvoca_front/` | 정적 페이지 한 장(nginx). 브라우저와 1.1.x 이하 앱에 스토어를 안내한다. 빌드 없음 |
| `scripts/store/` | App Store·Play API 도구. 함정은 그 안의 `README.md` |
| `scripts/ops/` | 서버 실행(`srv.sh`), 앱 화면 되돌리기(`ota_remote.sh`), 헬스체크 |
| `db/init/`, `db/dict/`, `db/dict_ja/` | 첫 DB 만들기, 사전 버전 포인터 |

## 로컬

```bash
docker compose -f docker-compose.local.yml up --build -d    # 이 폴더에서
```

웹 3100 · 백엔드 5100 · MySQL 3310 · Redis 6380. 처음이면 `SETUP.md`.

테스트는 컨테이너 안에서 돌린다. 오래전부터 실패하는 테스트가 81개 있으니(2026-12-30 기준 통과 765) 전후 실패 목록을 비교한다.

```bash
docker exec -w /app heyvoca_back_local python3 -m pytest -q tests
```

## 백엔드

- 1.2.0 앱은 `/v2/*`(`app/routes/v2`, `app/services/v2`)와 `/auth` `/tts` `/purchase` `/ota` `/ocr` `/report` `/fcm` `/farm` `/mainpage` 일부를 쓴다. 계약은 `docs/V2_STUDY_API.md`, `docs/V2_DATA_CONTRACT.md`.
- 예전 웹 전용 라우트와 없어진 기획(입문 퀘스트·글자 학습·농장 꾸미기·실험실·채팅 학습)의 코드는 2026-12-30 지웠다. 남은 `/study` `/farm` `/vocaBooks` `/user_voca_book` 등은 `/v2` 가 안에서 함수를 부르므로 주소가 안 쓰여도 지우지 않는다. 그 기획의 DB 표 6개도 같은 날 지웠다(마이그레이션 a4c6e8f0b213).
- 사용자 API 에는 `@token_required`(`app/utils/jwt_utils.py`), 어드민 API 에는 `@admin_required`.
- 보석은 `change_gem` 으로만 바꾼다. 여러 행을 잠글 때는 User 를 먼저 잠근다.
- 강제 업데이트: `app_flag` 의 `launch_120` 이 켜지고 두 스토어에 게시돼야 `min_app_version` 이 오른다(`app/routes/version.py`). 스토어 버전은 자동 조회라 손으로 고치지 않는다.
- 발음은 Edge TTS, 실패하면 gTTS. 하루 생성 상한을 다시 넣지 말 것(학습자 화면이 무음이 된다).
- objectstore 존재 확인은 list 로. HEAD 403 은 권한 문제가 아니라 서명 방식 차이다.
- 엔트리포인트가 시작할 때 마이그레이션 → 스키마 검사 → `jobs/migrate_user_voca_to_v3.py` 를 돌린다. 이 파일들은 지우지 않는다.

## DB 바꾸기

스키마 두 개: `heyvoca_user`(사용자), `heyvoca_dict`·`heyvoca_dict_ja`(사전). 사전 모델은 `__bind_key__ = 'dict'`.

```bash
docker exec heyvoca_back_local flask db migrate -m "내용"                              # 사용자
docker exec heyvoca_back_local flask db migrate --directory migrations_dict -m "내용"  # 사전
```

- 만든 파일을 읽어 보고 커밋한다. push 한 마이그레이션은 고치지 않고 새로 추가한다.
- 사용자 DB 와 사전 DB 사이에 외래키를 걸지 않는다. `voca.id` 는 다시 매기지 않는다.
- 빈 DB 에서 처음부터 마이그레이션할 수 없다. `db/init/02_…baseline.sql` 이 시작점이다.
- 개인정보 컬럼을 추가하면 팀원용 복제 DB 의 `scripts/ops/readonly_replica/mask_user.sql`(로컬에만 있음)도 고쳐 서버에 옮긴다.

사전 **내용**만 바꿀 때는 어드민 "사전 동기화"로 발행하고 dev → prod 순서로 적용한다. 발행 전에 로컬을 최신으로 맞추지 않으면 남의 발행분을 되돌린다. 컨테이너를 다시 띄워도 사전은 자동으로 바뀌지 않는다.

## 배포

`deploy.sh` 는 서버에서 `git pull` 후 빌드한다(서버는 `main`). `.env*` 는 옮기지 않으니 바뀌면 사람이 옮기고 `--force-recreate`.
배포 뒤 `bash scripts/verify-deploy.sh dev|prod`. 안정화 원칙은 `docs/DEPLOY_SAFETY.md`.

5xx 를 셀 때는 `docker logs --tail N nginx_proxy` 를 본다. 백엔드 컨테이너 로그에는 접속 기록이 없어 항상 0건으로 보인다.
