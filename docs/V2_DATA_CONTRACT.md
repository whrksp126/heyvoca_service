# 프론트가 새로 필요로 하는 데이터 (나중 백엔드 작업 목록)

더미: `heyvoca_front/src/v2/api/mock.js`. 실제 API 에 같은 모양으로 추가하면 `VITE_V2_MOCK=0` 으로 바로 연결된다.

## GET /v2/home (2026-12-15 홈 개편)
| 필드 | 모양 | 쓰는 곳 |
|---|---|---|
| `daily` | `{ done, target }` — 오늘 학습한 단어 수 / 목표(기본 10) | 데일리 챌린지 카드 "단어 학습 0/10" |
| `stats.weak_count` | 정수 — 취약 단어 수 | 보카 통계 카드 "취약 단어 N개" |
| `gift` | `{ ends_at: ISO8601 }` 또는 `null` — 진행 중인 선물(이벤트) 마감 | 로고 옆 선물상자 "N일 N시간" (null 이면 숨김) |

데일리 챌린지 남은 시간은 프론트가 기기 자정 기준으로 계산한다(서버 기준 자정이 필요하면 `daily.ends_at` 추가).

## GET /v2/home — streak 확장 (2026-12-15 연속 학습 풀시트)
| 필드 | 모양 | 쓰는 곳 |
|---|---|---|
| `streak.gifts` | 길이 7 배열(week 와 같은 순서, 마지막=오늘), 칸 값 `null` \| `'purple'` \| `'pink'` \| `'yellow'` | 주간 칸에 선물상자 표시(완료한 날은 작은 불꽃이 붙음, 오늘 미완료 선물은 빛남) |
| `streak.shields` | 정수 — 보유 연속 학습 보호권 | 우측 상단 방패 칩 |

## GET /v2/settings (2026-12-15 설정 풀시트) — 새 API
`{ daily_new, show_examples, notify{review,weekly}, theme, account{provider,linked}, app_version }`
- 효과음·진동·발음 자동 재생은 기기 저장(`lib/feel/settings.js`, `tts` 키 추가)이라 서버 불필요.
- `app_version` 은 실제로는 앱 웹뷰 브릿지에서 받는 값(서버 아님) — 지금은 더미.
- 각 줄(하루 학습량·예문·알림·테마·계정)을 누르면 열릴 세부 화면은 아직 없음(토스트).

## 프로필 (2026-12-15 프로필 풀시트) — 새 API
- `GET /v2/profile` → `/v2/me` 필드 + `started_at`, `motto`(한 줄 소개), `stats{streak_days,best_streak,harvested_words,defense_rate,best_combo}`,
  `achievements{done,total,items[{key,name,lv,desc,badge}]}`(badge = 메달 색 red|purple|orange|blue|yellow|green), `inventory{shields,empty_books,gems}`
- `/v2/me` 의 `user` 에 `avatar`(아바타 id) · `frame`(프레임 id) 추가 — 목록은 `src/v2/pages/profile/avatars.js`
- `POST /v2/me/avatar { avatar?, frame? }` → `/v2/me`

## 단어 사전 (2026-12-15 사전 풀시트) — 새 API
- `GET /v2/dict/home` → `{ recent[], recommended[] }` (최근 검색어는 지금 기기 저장 `hv2.dict.recent`, 서버 값은 첫 시드로만 씀)
- `GET /v2/dict/suggest?q=` → `{ items: [word] }` 연관 검색어(접두 일치, 최대 8)
- `GET /v2/dict/word?w=` → `{ word, found, pos, ipa, meaning, example, example_ko, mine{ in_book, stage, books[], store_books[] } }`
- `POST /v2/dict/add { w }` → 내 단어장에 심기
- 뜻으로 검색(한→영)·사진·말로 찾기·직접 등록은 아직 화면 없음(토스트)

## 프로필 개편 2차 (2026-12-15)

`GET /v2/profile` 변경:
- `motto` — 상태 메시지(한마디, 30자). 저장 `POST /v2/me/motto {motto}`
- `stats` 6칸으로 교체
  - `best_combo {now, best}` 연속 정답
  - `weekly_words` 주간 학습량(이번 주 학습한 단어 수)
  - `streak_days {now, best}` 연속 학습일
  - `learned_words` 학습 단어 수
  - `perfect_count` 퍼펙트(전부 맞힌 학습 회차)
  - `tbd` 미정 칸 — 정해지면 추가(없으면 '–')
- `achievements.items[]` = 기존 6종(초대왕·출석왕·노력왕·끈기왕·독서왕·암기왕) `{key, name, lv, max, next_goal, badge}` — `next_goal` 은 기존 기준표 다음 레벨 문구에서 ' 달성' 을 뗀 것(최고 레벨이면 null)
- `inventory` 제거(내 창고 화면에서 뺌)

## 사전 상세 개편 (2026-12-15)

`GET /v2/dict/word?w=` 응답 변경:
- `senses: [{pos, meanings: [..]}]` — 품사별로 묶은 뜻(화면은 품사 칩 + 뜻 나열)
- `examples: [{en, ko}]` — 예문 여러 개(화면은 앞 2개 + '전체 보기' 시트). 예문마다 TTS 재생
- 기존 단일 `pos`/`meaning`/`example`/`example_ko` 는 없앰
- 추천 탐색 단어의 작물 상태는 더 이상 쓰지 않음

프로필 꾸미기는 고르는 즉시 `POST /v2/me/avatar` 로 저장(변경하기 버튼 없음).

## 상점 (2026-12-15)

- `GET /v2/shop` → `{ gems, categories[{key,label}], empty_book{price}, books[{id,title,category,total,new_words,owned_words,level(1~5),price,badge?,bought}], items[{key,name,desc,price,tone,badge?,owned}] }`
  - `new_words`/`owned_words` 는 사용자별(내 단어장과 겹치는 수)
  - 아이템 key: shield(연속 학습 보호권) · combo(콤보 방패) · hint(힌트 돋보기) · adfree(광고 제거 7일) · potion(약점 집중 회복 물약)
- `POST /v2/shop/buy { kind: 'book'|'item'|'empty_book', id }` → `{ gems }`, 보석 부족은 `not_enough_gems`
- 설정의 배경음 토글은 기기 저장(lib/feel `music`)

## H10 상점 단어장 상세·내 단어장·설정 시트 (2026-12-16)

- `GET /shop/book?id=` — 서점 단어장 상세: `title, category, level, price, total, bought, counts{all,new,owned}, words[{word, meaning, owned}]`(표본 일부, 나머지는 counts 로 '외 N개')
- `POST /shop/buy {kind: 'book'|'item'|'empty_book', id}` — 보석 차감 후 `{gems}`; 단어장 구매 시 내 단어장에 추가
- `GET /books` — 내 단어장 목록 `{all_count, books[{id, title, cover, count}]}` (구매한 서점 단어장 포함)
- `GET /books/words?id=` — 단어장 단어 `[{word, meaning, stage}]`, `id=all` 이면 보유 전체 단어(중복 제거)
- `GET/POST /settings` — `daily_new, show_examples, notify{review, weekly, time}, theme, account{provider, linked, email(마스킹)}, app_version`

## H11 학습 화면(사지선다·카드 맞추기·철자 쓰기) (2026-12-16)

지금은 `src/v2/pages/learn/dummy.js` 의 고정 10문제로만 동작한다. 백엔드 연결 시 필요한 것:
- `GET /study/session?mode=review|plant` — 문제 배열. 유형별 필드
  - `mc`: `word{word, ipa, pos, meaning}`, `options[{pos, meaning}]`(4개), `answer`(정답 위치)
  - `match`: `pairs[{word, meaning}]`(4쌍), `meanings`(오른쪽 뜻 칸 순서 = 단어 번호 배열)
  - `spell`: `word{word, pos, meaning}`
- `POST /study/answer` — `{id, type, result: correct|wrong|unknown, mistakes?, hints_used}` (카드 맞추기는 짝별 결과도)
- 힌트 사용 횟수 차감 여부(상점 '힌트 돋보기' 아이템과 연결할지) — 미정
- 문제 신고: `POST /study/report {id, reason}`

## H13 문장 완성 문제·학습 결과 (2026-12-16)

- 더미 세션을 유형마다 1문제(사지선다·카드 맞추기·철자 쓰기·문장 완성 영어·문장 완성 한글) 5문제로 줄였다.
- `sentence` 문제: `blank: 'en'|'ko'`, `en`, `ko`, `chunks[]`(정답 순서), `extra[]`(함정 조각), `key{word, meaning}`(결과 화면에 쓸 핵심 단어). 조각 섞기는 서버나 프론트 어느 쪽이든.
  - 조각 나누기 기준(어절/구 단위)·함정 조각 고르기는 사전 예문 데이터로 만들어야 함 — 미정
- 채점 결과(`POST /study/answer`)에 카드 맞추기의 `missed[]`(한 번이라도 틀린 단어), 문장 완성의 `positions_ok[]` 추가 필요
- 결과 화면: 맞힌 문제 수·정답률·걸린 시간·단어별 정오 — 지금은 프론트에서 계산. 경험치·연속 학습 반영 같은 보상은 아직 없음

## H14 학습 결과 2장 · 카드 맞추기 한 번 기회 (2026-12-16)

- 문제별 채점 결과에 `hint_used`(그 문제에서 힌트를 썼는지)를 함께 저장해야 결과 화면의 '힌트 도움' 표시를 서버 기록과 맞출 수 있다.
- 결과 화면 단어별 표시 규칙(지금은 프론트 계산): 한 번이라도 틀림 → 취약 / 맞혔지만 힌트 씀 → 힌트 도움 / 이번 세션에서 2번 이상 나와 모두 힌트 없이 맞힘 → 완벽 암기. 장기 기록(FSRS 안정도 등)으로 바꿀지 백엔드 작업 때 결정.
- 카드 맞추기: 단어마다 한 번만 채점(틀리면 그 단어 오답 확정). 단어별 `ok` 만 보내면 된다.
- '다음 학습' 버튼: 지금은 같은 더미 세트를 다시 시작. 실제로는 다음 세션 문제 요청 API 가 필요.

## H15 학습 세션 흐름 · 안내 슬라이드 · 신규 단어 학습 (2026-12-16)

프론트 세션 엔진: `heyvoca_front/src/v2/pages/learn/session.js` (슬라이드 줄 + 연출가 after()/end()).

- 단어 학습(`/v2/study?mode=review`): 단어 10개 일반 유형 → [안내: 실전 예문] → 예문 2문제(이번에 맞힌 단어 중 최근 것) → [안내: 틀렸던 단어] → 틀린 단어를 맞힐 때까지 반복 → 결과.
  - 백엔드: 세션 단어 10개 + 각 단어의 문제 유형, 예문 데이터(`ex`: 영/한 문장 + 조각 나누기 + 함정 조각)가 필요.
  - 5·10·15 연속 정답이면 다음 문제 전에 [안내: N연속 정답]. 업적 달성 같은 안내도 `GUIDES` 에 항목을 추가해 `after()` 에서 끼우면 된다(업적 판정 API 필요).
- 신규 단어 학습(`/v2/study?mode=plant`): 아직 학습하지 않은 보유 단어 5개.
  - 단어마다 [안내: 이 단어를 아시나요?] → 철자 쓰기(아는지 확인). 맞히면 '이미 알아요' 처리하고 다음 단어.
  - 모르면 → 단어 정보 → 뜻 고르기 → 철자 쓰기 → [안내: 실전 예문] → 문장 완성 → 다음 단어.
  - 아는지 확인 결과는 복습·콤보·정답률에 넣지 않는다. 익히는 중 틀린 문제만 끝에 복습.
  - 백엔드: '이미 알아요'로 판정된 단어를 학습 완료(또는 높은 안정도)로 기록하는 처리, 새로 배운 단어의 학습 시작 기록.
- 결과 화면(신규): 새로 배운 단어 / 이미 알던 단어 목록, 채점 표시 없음.

## H16 보카 통계 (2026-12-16)

화면: `heyvoca_front/src/v2/pages/stats/StatsPage.jsx`, 더미: `pages/stats/mock.js`.

- 이번 주 학습: 요일별(월~일) `{ sessions, words, min }` + 지난주 합계. 학습 시간은 세션 시작~결과 화면까지(초) 합.
- 다시 볼 단어
  - 취약: `{ word, meaning, pos, wrong, seen, last_at, wrong_dates[] }` 자주 틀린 순, 전체 개수 `total`, 페이지네이션(10개씩).
  - 헷갈림: 사지선다·카드 맞추기에서 A 의 문제에 B 의 뜻을 고른 기록을 짝으로 묶은 것 `{ a, b, count, last_at }`. 오답 기록에 '고른 보기의 단어'를 함께 저장해야 만들 수 있다.
  - '복습하기'·'연습하기' 버튼: 취약/헷갈림 단어로 단어 학습 세션을 만드는 API(지금은 일반 단어 학습으로 이동).
- 최근 기록: 세션 단위 `{ id, type: review|new, ended_at, sec, questions, correct | learned, known, words[{ word, meaning, ok, badge }] }`. 결과 화면과 같은 집계를 세션 종료 때 저장해 두면 된다.

## H17 백엔드 연결 (2026-12-16) — 프론트가 실제 /v2 API 를 쓴다

기본은 실제 백엔드. 더미는 `?mock=default` (끄기 `?mock=off`). 로그인 안 돼 있으면 `/login` 으로 보낸다.

| 화면 | API | 비고 |
|---|---|---|
| 학습 | `POST /v2/study/sessions {mode: review\|plant}` → `words[]` | 문제는 프론트가 만든다(`pages/learn/build.js`) |
| 학습 기록 | `POST /v2/study/sessions/<sid>/records` | 한 줄로 차례대로 보낸다(서버 세션 잠금 409 방지). 단어당 FSRS 기록 1회 |
| 학습 완료 | `POST /v2/study/sessions/<sid>/complete` | 결과 화면에 보석·업적·연속 학습 칩 |
| 통계 | `GET /v2/stats`, `/stats/{sessions,weak,confused}?page` | |
| 사전 | `/v2/dict/{home,suggest,word,add,recent}` | 담기는 내가 만든 단어장으로(산 단어장은 읽기 전용) |
| 상점 | `/v2/shop`, `/shop/book`, `/shop/buy`, `/shop/gems?platform` | 보석 충전 = 기존 네이티브 `iapPurchase` |
| 설정 | `GET/POST /v2/settings`, `/settings/device-token` | 알림 = 학습 유도(is_message_allowed) + 혜택·이벤트(is_marketing_allowed) |

기록 규칙(`LearnScreen.report`)
- 단어 학습 일반 문제: `record:true` / 실전 예문: 기록 없이 정답률만 / 복습: `retry:true`
- 신규: 아는지 확인 정답 → `record:true type:spell`, 모름 → `graded:false`. 익히기 줄 마지막 문제에서 `record:true`(줄 전체 정답 여부)
- 틀린 보기의 단어 id → `picked_id`(헷갈린 짝)

일본어
- 실험실 '다른 언어 학습하기'를 켜면 설정에 '학습 언어'가 생긴다. 바꾸면 모든 쿼리 캐시를 버린다.
- 철자 쓰기 정답은 읽기(가타카나 단어는 가타카나), 채점은 히라가나·가타카나 구분 없음. 10키 가나 키패드(연타·밀어 쓰기·゛゜小).

나중에 DB 로 옮길 것(지금 Redis)
- `v2:pref:<uid>` 아바타·프레임·한마디·예문 보기·테마·최근 검색 / `v2:confused:<uid>` 헷갈린 짝

**main 의 기존 버그(같이 고침)**: `Bookstore.crop_type` 이 `heyvoca_dict_ja` 에 없어 일본어 서점 조회·구매가 500.
  `deferred` + 일본어면 읽지 않게 고침(`models.py`, `routes/voca_books.py`). prod 에 main 을 올리기 전 필요.

아직 없음: 상점 학습 아이템 중 보호권 외 4종(준비 중), 학습 중 업적 달성 안내 슬라이드(완료 응답에서만 앎), 취약·헷갈림 단어만 골라 학습(지금은 일반 단어 학습으로 이동).

## H18 학습 설정·단어장 관리 (2026-12-16)

- `GET/POST /v2/settings` 에 `study{new_order: random|added|level|pick, quiz_dir: mix|w2m|m2w, quiz_listen, auto_speak}` 추가 — 지금은 Redis(prefs). 운영 전 DB 칸으로 옮길 것.
- `GET /v2/study/new-candidates` — 아직 안 심은 단어(담은 순, 최대 60) + 수준 라벨(en CEFR / ja JLPT).
- `POST /v2/study/sessions { mode:'plant', ids:[...] }` — 직접 고른 단어로 시작(한도 무시).
- 기존 `GET /study/recommend` 에 `order`·`ids` 쿼리 추가(기본 random 은 그대로). `compose_plant(order=)` — added: user_voca_id 순, level: `services/v2/word_level.py`.
- `POST /v2/books/rename {id,title}` · `POST /v2/books/delete {id}` — 기존 `/user-voca-book/update|delete` 본문 재사용.
- 닉네임: 기존 `POST /v2/me/nickname` 사용(1~12자).
- 상점 표지: 카테고리별 `bk_basic|bk_suneung|bk_toeic|bk_travel|bk_food|bk_medical|bk_edu|bk_jlpt` 추가(`cover_of()`).

## H19 (2026-12-17) — 연속 학습 주간 농작물·선물, 코스튬 분리, 복습 잠금

- `GET /v2/streak/week`, `POST /v2/streak/gift {day}` 새로 추가(`services/v2/weekfarm.py`). `/v2/home` streak.farm 에 같은 값.
  - 주 = 월~일. 학습(또는 보호권)한 날마다 농작물 1단계(0~7), 빠진 날은 자라지 않을 뿐 시들지 않음.
  - 수확 상자 = 지난 26주 중 1일 이상 가꾼 주(7일=황금 당근). CheckIn 에서 매번 계산 — 저장 칸 없음.
  - 선물: 수·금 보석 1~3(50/35/15%), 일 보석 5/7/10(40/20/10%) 또는 보호권 1(30%). 그날 학습해야 열림, 그 주 안에서는 늦게 열어도 됨.
  - ⚠ 연 선물 기록은 Redis(`v2:wkgift:{user}:{월요일}`, 21일 만료). 지급 자체는 gem_log(FARM_REWARD, source_type=week_gift)·user_farm_item_log(EVENT)에 남는다. 운영 전 DB 테이블로 옮길 것.
- `/v2/home` 에 `review_ready`(학습 기록이 한 번이라도 있거나 복습 대상이 있으면 true) — 홈 '단어 학습' 잠금용.
- 코스튬을 얼굴과 분리: prefs `costume`('' | safari | chef | crown | artist), `POST /v2/me/avatar {costume}`. 예전에 avatar 칸에 코스튬 id 가 저장된 사용자는 화면에서 얼굴 happy + 그 코스튬으로 읽는다(서버 값은 그대로).

## H21 (2026-12-17) — 보석 장면·듣기 가림·실전 예문 분리·아이템·통계

- **아이템**: 콤보 방패(`COMBO_SHIELD`, 10보석)·힌트 돋보기(`HINT`, 2보석)를 FarmItem 문자열 타입으로 추가(마이그레이션 없음). `GET /v2/items`, `POST /v2/items/use {key}`.
  - 힌트는 하루 무료 3개(Redis `v2:freehint:<uid>:<date>`)를 먼저 쓰고, 다 쓰면 보유분을 쓴다. 정식화 때 무료 횟수 저장 위치를 DB 로 옮길지 결정.
  - 콤보 방패: 3콤보 이상에서 틀리면 1개 소모하고 콤보 유지(프론트에서 판정 → `items/use`). 서버는 콤보 값을 모르므로 남용 검증 없음.
- **보호권 가격 30** · 콤보 10 · 힌트 2 — 기존 앱 상점과 같은 상수(`constants.py`)라 다음 prod 배포 때 기존 앱 가격도 바뀐다.
- **데일리 챌린지**: `daily.done` = 오늘(논리적 하루) 푼 (세션, 단어) 쌍 수. 단어 학습·신규 학습 모두 센다. 목표 10.
- **통계**: 헷갈린 단어 탭 제거 → `잘 외운 단어`(`/v2/stats/mastered`): 90일 내 3회 이상 만났고 최근 3번 연속 정답. 취약 단어는 삭제된 단어를 걸러 개수와 목록이 맞게 했다.
- **신규 학습 하루 한도**: 한도에 닿아도 막지 않고 바로 더 배우게 했다(`force`). 정말 배울 단어가 없을 때만 빈 화면 + 상점 가기.
- **실전 예문**: 단어 학습에서 뺐고 홈 버튼으로 따로 시작(`/v2/study?mode=sentence`). 세션 모드 'sentence' 로 기존 study 세션에 기록 — 정식화 때 통계·기록 화면에서 구분 표시 필요.
