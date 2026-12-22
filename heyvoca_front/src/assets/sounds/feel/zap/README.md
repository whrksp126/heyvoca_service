# 효과음 (Zapsplat)

출처: https://www.zapsplat.com — Standard License(무료). **출처 표기 필수**: 설정 > 기타 > 라이선스 시트에 "Sound effects obtained from https://www.zapsplat.com" 표기(SettingSheets.jsx LICENSES).
Gold/Premium 으로 다시 받으면 표기를 뺄 수 있다.

팩: Marimba UI Alerts, UI Kit (2026-12-17 MP3 팩 다운로드). 앞뒤 무음 자르기·9kHz 저역통과·음량 맞춤(ffmpeg loudnorm) 후 모노 128k.

| 파일 | 원본 |
|---|---|
| tap.mp3 | zapsplat_multimedia_pop_up_pop_high_pitched_003_80448 |
| pick.mp3 | zapsplat_multimedia_ui_mallet_tone_single_plink_generic_002_105003 |
| place.mp3 | zapsplat_multimedia_alert_prompt_ui_mallet_notification_end_complete_finished_001_70206 |
| unplace.mp3 | zapsplat_multimedia_pop_up_close_002_78850 |
| correct.mp3 | zapsplat_multimedia_alert_prompt_mallet_marimba_positive_light_success_104786 |
| wrong.mp3 | zapsplat_multimedia_alert_prompt_mallet_marimba_warning_subtle_104797 |
| match.mp3 | zapsplat_multimedia_alert_wooden_mallet_fast_positive_two_tone_004_78829 |
| combo.mp3 | zapsplat_multimedia_alert_prompt_mallet_marimba_positive_new_event_104787 |
| comboMilestone.mp3 | zapsplat_multimedia_alert_harp_positive_ascending_tone_musical_113859 |
| orbArrive.mp3 | zapsplat_multimedia_ui_chime_alert_notification_simple_ping_2_tone_higher_pitched_88737 |
| guide.mp3 | zapsplat_multimedia_ui_bell_ping_with_simple_pad_musical_002_90009 |
| sheetOpen.mp3 | zapsplat_multimedia_pop_up_pop_002_91296 |
| toggleOn.mp3 | zapsplat_multimedia_ui_mallet_tone_turn_on_start_105005 |
| toggleOff.mp3 | zapsplat_multimedia_ui_nudge_reminder_tone_mallet_002_92670 |
| celebrate.mp3 | zapsplat_multimedia_alert_musical_mallets_bright_warm_positive_79283 |
| perfect.mp3 | zapsplat_multimedia_alert_musical_harp_roll_completed_finished_109556 |
| confetti.mp3 | zapsplat_multimedia_notification_pops_fast_clicks_001_106572 |
| gemAppear.mp3 | zapsplat_multimedia_notification_alert_ping_bright_chime_004_93280 |
| gemFly.mp3 | zapsplat_multimedia_notification_clinks_taps_fast_001_77957 |
| water.mp3 | zapsplat_multimedia_notification_pops_fast_clicks_002_106573 |
| achievement.mp3 | zapsplat_multimedia_notification_harp_positive_final_110727 |
| giftOpen.mp3 | zapsplat_multimedia_ui_app_refresh_pop_91297 |
| purchase.mp3 | zapsplat_multimedia_alert_prompt_mallet_marimba_success_complete_104791 |
| hint.mp3 | zapsplat_multimedia_ui_ping_chime_bell_ding_notification_001_91173 |
| shield.mp3 | zapsplat_multimedia_alert_prompt_mallet_marimba_clunk_important_event_104775 |
| denied.mp3 | zapsplat_multimedia_alert_clicks_taps_notification_002_78051 |
| tab.mp3 | zapsplat_multimedia_alert_menu_toggle_clicks_001_65500 |

## 콤보 음성(../voice/*.mp3) — 2026-12-21 교체
Chatterbox TTS(Resemble AI, MIT, 로컬 실행)로 단계마다 감정 강도(exaggeration 0.55→1.3)를 올려 생성 → faster-whisper 로 단어를 정확히 말한 후보만 골라
앞뒤 무음 자르기·loudnorm(-16 LUFS). 생성 스크립트는 저장소 밖(~/.cache/hv-tts). 출처 표기 불필요.
