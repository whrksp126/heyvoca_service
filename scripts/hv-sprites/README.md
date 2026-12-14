# hv-sprites (v2 그림 파이프라인)
`npm i` 후 `node gen.mjs hey_ref` → `node split.mjs hey_ref` → `node gen.mjs icons_ui` → `node split.mjs icons_ui`.
시트 원본은 `out/_sheet_*.png`(커밋 제외), 결과 webp@2x 는 `heyvoca_front/src/v2/assets/hv/` + `manifest.json`.
키는 `heyvoca_admin/.env` 의 OPENAI_API_KEY(출력 안 함, 경로는 HV_ENV 로 바꿀 수 있음), 사용량 `usage.log`. 환경변수 IMG_MODEL·IMG_QUALITY·MAX(셀 긴 변 px).
참조는 헤이보카 자체 그림과 gemini_mock 시안(refs/)만. 햄도쿠 자료 금지.
