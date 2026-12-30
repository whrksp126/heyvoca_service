# /v2/study API 계약 (P4)

공통: `Authorization: Bearer <accessToken>`. 성공 `{"ok":true,"data":...}`, 실패 `{"ok":false,"error":{"code","message"}}`.
코드: `heyvoca_back/app/routes/v2/study.py`, `app/services/v2/{study,study_questions,legacy_bridge}.py`, 테스트 `tests/test_v2_study.py`.

| 메서드·경로 | 용도 |
|---|---|
| `POST /v2/study/sessions` | 시작 |
| `GET /v2/study/sessions/current?mode=review\|plant` | 이어서 풀 세션 `{"session": <세션>\|null}` (답을 1개 이상 냈고 미완료인 최근 것) |
| `GET /v2/study/sessions/{id}` | 세션 다시 받기 |
| `POST /v2/study/sessions/{id}/answers` | 답안 1건 |
| `POST /v2/study/sessions/{id}/complete` | 완료 |

## 1. 시작
요청 `{"mode":"review"|"plant", "count":10, "force":false}`
- count: review 기본 10(최대 30), plant 기본 5(최대 20). 단어 수다.
- force: plant 만. true 면 오늘 새 씨앗 한도(`daily_new_limit`) 무시.
- review: 복습 대상이 있으면 `/v2/home` 의 `review_due` 와 같은 단어만 오래 밀린 순으로 `count` 개까지(`word_count = min(count, review_due)`). 대상이 0이면 심은 단어 중 다음 차례로 채운다. 썩은 단어도 일반 복습 단어로 나온다.

```json
{"session_id":"e8731a26-…","mode":"plant","word_count":5,"completed":false,
 "progress":{"done":0,"total":10,"finished":false},
 "questions":[
  {"id":"q1","type":"meet","user_voca_id":8443,"choices":[],"attempts":0,"solved":false,
   "prompt":{"word":"レストラン","meanings":["레스토랑","식당"],"meaning_pos":[null,null],"pronunciation":"レストラン",
             "example":{"origin":"いい<strong class=\"target-word\">レストラン</strong>を…","meaning":"괜찮은 <strong class=\"target-word\">레스토랑</strong> 아세요?"},
             "reading":"レストラン","romaji":"resutoran","jlpt":"N5","language":"ja"}},
  {"id":"q6","type":"multipleChoice","user_voca_id":8443,"attempts":0,"solved":false,
   "prompt":{"word":"レストラン","pronunciation":"レストラン","reading":"レストラン","romaji":"resutoran","jlpt":"N5","language":"ja"},
   "choices":[{"id":"c0","text":"시간, 교시"},{"id":"c1","text":"죽다"},{"id":"c2","text":"걸리다, 보이다"},{"id":"c3","text":"레스토랑, 식당"}]},
  {"id":"q11","type":"reverseMultipleChoice","user_voca_id":8541,"attempts":0,"solved":false,
   "prompt":{"meanings":["좁은","비좁은","편협한"],"meaning_pos":[null,null,null]},
   "choices":[{"id":"c0","text":"フィルム"},{"id":"c1","text":"狭い"},{"id":"c2","text":"家族"},{"id":"c3","text":"ぼたん"}]}
 ]}
```
- type: `meet`(만나기, 채점 없음) · `multipleChoice`(영→한) · `reverseMultipleChoice`(한→영). 배열 순서대로 낸다.
- plant: meet 전부 → 영→한(섞임) → 한→영(섞임). review: 단어당 1문제(영→한 또는 한→영).
- 보기는 보통 4개. 일본어 필드(reading 등)는 일본어 학습일 때만. 영어는 `pronunciation` 이 null 일 수 있다.
- 정답은 내려주지 않는다. 답안 응답의 `correct_choice_id` 로 표시한다.
- 낼 것이 없으면 `session_id:null, questions:[], empty_reason:"no_words"|"daily_limit_or_no_words"`.

## 2. 답안
요청 `{"question_id":"q6","choice_id":"c3","attempt":1,"time_taken_ms":3000}`
- `choice_id:null` = 모르겠어요(오답). meet 는 `{"question_id":"q1"}` 만(진행 복원용, 생략 가능).
- `attempt`: 그 문제의 몇 번째 시도인지(1부터). 오답 재출제는 2, 3… 으로 올린다. 같은 attempt 재전송은 저장된 결과(`duplicate:true`)를 돌려주고 다시 기록하지 않는다. 네트워크 재시도는 같은 attempt 로.
- `time_taken_ms`: 문제가 보인 뒤 누를 때까지.

```json
{"question_id":"q1","attempt":1,"duplicate":false,"correct":false,"correct_choice_id":"c2",
 "word":"狭い","meaning":"좁은, 비좁은","run":0,"effect":null,"word_recorded":true,"time_ms":3000,
 "progress":{"done":1,"total":5,"finished":false},
 "farm":{"crop":"seed","crop_from":"seed","stage":"PLANTED_SEED","stage_from":"PLANTED_SEED","grew":false,
         "pct_from":63,"pct_to":38,"xp_from":31,"xp_to":19,"xp_delta":-12,"xp_next":50,"health":"FRESH",
         "days_to_review":1,"next_review_at":"2026-12-15T22:17:39+00:00","rewards":[]},
 "streak":null,"combo":{"current":0,"best":1,"status":"ACTIVE"},
 "fsrs_next_review":"2026-12-15T22:17:39Z"}
```
- `farm.health` 는 기존 농장 상태값이라 v2 화면에서는 무시한다(`ROTTEN` 이 올 수 있고, 그 단어는 작물 단계가 오르지 않는다).
- `effect`: `"plant"`(새싹 돋음) · `"grow"`(단계 상승) · `"water"`(물방울, review 정답) · `null`.
- `run`: 이 세션의 연속 정답 수. 콤보 연출은 이것을 쓴다(`combo` 는 서버 누적 콤보, review 만).
- `farm`/`streak`/`combo`/`fsrs_next_review` 는 `word_recorded:true` 인 응답에만 있다(그 외 null). plant 는 단어의 마지막 채점 문제를 맞혔을 때.
- `streak`(있을 때): `{"qualified_now":bool,"streak":n,"milestone":{…}|null}`.
- 진행: review 는 모든 문제를 1번씩 풀면 `finished`(오답 재출제는 프론트 선택, 권장). plant 는 모든 채점 문제를 **맞혀야** `finished` → 오답은 반드시 재출제.

오류: 404 `session_not_found`/`question_not_found`, 409 `busy`(같은 attempt 로 재시도)/`invalid_attempt`/`session_completed`, 400 `invalid_choice`.

## 3. 완료
요청 본문 없음. 여러 번 불러도 같은 결과(출석·XP·보석 1회). `finished` 가 아니면 409 `not_finished`. 중간에 그만두면 부르지 않는다(이미 푼 단어의 기록은 남는다).

```json
{"session_id":"e8731a26-…","mode":"plant",
 "summary":{"word_count":5,"correct_count":4,"best_run":6,"planted":5,"watered":0,"harvested":0,
            "grown":[]},
 "level":{"before":{"lv":2,"name":"첫 새싹","score":62,"next_threshold":90,"progress":0.5333},
          "after":{"lv":2,"name":"첫 새싹","score":77,"next_threshold":90,"progress":0.7833},
          "score_gained":15,"leveled_up":false,
          "breakdown_delta":{"study_days":1,"planted":5,"watered":0,"harvested":0}},
 "streak":{"days":1,"best":3,"week":[false,false,false,false,false,false,true],"week_end":"2026-12-15",
           "qualified_now":true,"show_screen":true,"milestone":null},
 "first_study_today":true,"daily_mission_complete":false,
 "daily_progress":{"new_done":5,"new_target":20,"review_done":0,"review_due":2},
 "gem":{"before":1017,"after":1018},
 "rewards":[],"achievements":[],"quest":null}
```
- `correct_count`: 첫 시도를 모두 맞힌 단어 수.
- `week`: 오래된 날 → 오늘 7칸(`/v2/home` 과 같은 형식).
- `show_screen`: 이번 세션에서 연속 학습이 인정됨(하루 정답 5단어를 처음 넘김) → 연속 학습 화면. `first_study_today`(오늘 첫 완료, 출석 보석)와 다르다.
- `rewards`: `[{"kind","amount","balance","why"}]`, `achievements`: `[{"name","level","badge_img"}]`, `quest`: `{"key","newly_completed","reward_gem",…}|null`.

## 참고
- 세션 상태는 Redis 24시간. 없으면 404 → 새로 시작.
- FSRS 기록은 단어당 1회. plant 는 항상 정답(Good)으로 기록(기존 규칙).
