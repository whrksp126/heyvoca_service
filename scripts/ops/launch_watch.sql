-- 1.2.0 출시 후 점검 (읽기 전용). heyvoca_user 에서 실행.
-- 사용: docker exec -i heyvoca_mysql_prod sh -c 'mysql -u... heyvoca_user -t' < scripts/ops/launch_watch.sql

-- 1) 잔액 - 원장 합계 차이 (출시 전 기준선: 6명 +2~+18. 이 목록이 늘거나 값이 바뀌면 조사)
SELECT HEX(u.id) AS user_hex, u.gem_cnt, COALESCE(SUM(g.amount),0) AS ledger, u.gem_cnt - COALESCE(SUM(g.amount),0) AS gap
FROM user u LEFT JOIN gem_log g ON g.user_id = u.id
GROUP BY u.id, u.gem_cnt HAVING gap <> 0 ORDER BY ABS(gap) DESC LIMIT 30;

-- 2) 새 단장 선물 진행
SELECT status, COUNT(*) AS users, SUM(gift_gem + convert_gem) AS gems FROM relaunch_reward GROUP BY status;

-- 3) 같은 사용자·같은 종류·같은 대상 보상 중복 (유니크 제약이 있어 0이어야 정상)
SELECT user_id, kind, ref, COUNT(*) c FROM gem_reward_claim GROUP BY user_id, kind, ref HAVING c > 1 LIMIT 10;

-- 4) 오늘(KST) 보석 지급·차감 사유별 합계
SELECT reason, source_type, COUNT(*) n, SUM(amount) total
FROM gem_log WHERE created_at >= CONVERT_TZ(CURDATE(), '+09:00', '+00:00')
GROUP BY reason, source_type ORDER BY total DESC;

-- 5) 오늘 결제
SELECT platform, product_id, COUNT(*) n, SUM(gem_amount) gems
FROM purchase WHERE created_at >= CONVERT_TZ(CURDATE(), '+09:00', '+00:00') GROUP BY platform, product_id;

-- 6) 남아 있으면 안 되는 것: 썩은 단어, 삽·영양 회복제 보유
SELECT 'rotten' k, COUNT(*) FROM user_voca_game WHERE health_state = 'ROTTEN'
UNION ALL SELECT 'items', COUNT(*) FROM user_farm_item WHERE item_type IN ('SHOVEL','NUTRIENT') AND qty > 0;
