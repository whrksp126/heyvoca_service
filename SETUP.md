# 로컬 개발 환경 처음 만들기

1. Docker Desktop 을 켜고 저장소를 받는다.
2. 공유 드라이브에서 받아 넣는다(git 에 없음): `heyvoca_back/.env.local`, `heyvoca_back/app/routes/heyvoca-466916-e70bf3dad372.json`
3. `docker compose -f docker-compose.local.yml up --build -d`
4. 사전 데이터를 받는다. 자동으로 받아지지 않는다.
   `docker exec heyvoca_back_local python3 -c "from app.services import dict_manage as dm; print(dm.apply_version(None, publisher='me@local'))"`
5. `http://localhost:5100/health` 가 200 이면 끝. 시험 계정은 `docker exec heyvoca_back_local flask seed test-users --count 10`

## 백엔드가 계속 다시 시작될 때

로그에 `Table 'heyvoca_user.… doesn't exist` 가 있으면 사용자 DB 가 기준 상태 없이 비어 있는 것이다. 로컬 데이터를 지워도 되면 볼륨까지 내렸다가 3번부터 다시 한다.

```bash
docker compose -f docker-compose.local.yml down -v
```
