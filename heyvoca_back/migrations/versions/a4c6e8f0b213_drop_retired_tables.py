"""없어진 기획의 표 제거 — 입문 퀘스트, 글자 학습, 농장 꾸미기, 옛 최근 학습

Revision ID: a4c6e8f0b213
Revises: e6a8c0d2f457
Create Date: 2026-12-30
"""
from alembic import op

revision = 'a4c6e8f0b213'
down_revision = 'e6a8c0d2f457'
branch_labels = None
depends_on = None

TABLES = ['user_onboarding_mission', 'user_script_progress', 'user_farm_layout', 'user_farm_inventory', 'user_farm_migration', 'user_recent_study']

# 되돌릴 때는 빈 표만 다시 만든다(내용은 삭제 직전 백업에서)
CREATE = [
    """CREATE TABLE `user_onboarding_mission` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` binary(16) NOT NULL,
  `mission_key` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'ai_test|make_book|buy_book|search_word|focus_study',
  `completed_at` datetime NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_user_onboarding_mission` (`user_id`,`mission_key`),
  KEY `ix_user_onboarding_mission_user_id` (`user_id`),
  CONSTRAINT `user_onboarding_mission_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `user` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci""",
    """CREATE TABLE `user_script_progress` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` binary(16) NOT NULL,
  `script` varchar(16) COLLATE utf8mb4_unicode_ci NOT NULL COMMENT 'hiragana|katakana|alphabet',
  `char` varchar(8) COLLATE utf8mb4_unicode_ci NOT NULL,
  `level` int NOT NULL DEFAULT '0',
  `correct_cnt` int NOT NULL DEFAULT '0',
  `wrong_cnt` int NOT NULL DEFAULT '0',
  `last_studied_at` datetime DEFAULT NULL,
  `next_review_at` datetime DEFAULT NULL,
  `created_at` datetime NOT NULL,
  `updated_at` datetime NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_user_script_char` (`user_id`,`script`,`char`),
  KEY `ix_user_script_progress_user_script` (`user_id`,`script`),
  CONSTRAINT `fk_usp_user` FOREIGN KEY (`user_id`) REFERENCES `user` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci""",
    """CREATE TABLE `user_farm_layout` (
  `user_id` binary(16) NOT NULL,
  `layout` json NOT NULL,
  `version` int NOT NULL DEFAULT '0',
  `updated_at` datetime DEFAULT NULL,
  PRIMARY KEY (`user_id`),
  CONSTRAINT `user_farm_layout_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `user` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci""",
    """CREATE TABLE `user_farm_inventory` (
  `user_id` binary(16) NOT NULL,
  `item_id` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL,
  `qty` int NOT NULL DEFAULT '0',
  PRIMARY KEY (`user_id`,`item_id`),
  CONSTRAINT `user_farm_inventory_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `user` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci""",
    """CREATE TABLE `user_farm_migration` (
  `user_id` binary(16) NOT NULL,
  `migrated_at` datetime NOT NULL,
  `words_total` int NOT NULL DEFAULT '0',
  `auto_recovered` int NOT NULL DEFAULT '0',
  `shovel_granted` int NOT NULL DEFAULT '0',
  `nutrient_granted` int NOT NULL DEFAULT '0',
  `shield_granted` int NOT NULL DEFAULT '0',
  `gem_granted` int NOT NULL DEFAULT '0',
  `protect_until` datetime DEFAULT NULL,
  `seen_at` datetime DEFAULT NULL,
  PRIMARY KEY (`user_id`),
  CONSTRAINT `fk_ufm_user` FOREIGN KEY (`user_id`) REFERENCES `user` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci""",
    """CREATE TABLE `user_recent_study` (
  `id` binary(16) NOT NULL,
  `user_id` binary(16) NOT NULL,
  `type` enum('TEST','EXAM','TODAY','QUICK') NOT NULL,
  `study_data` longtext CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci,
  `status` varchar(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci DEFAULT NULL,
  `progress_index` int DEFAULT NULL,
  `created_at` datetime NOT NULL,
  `updated_at` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `user_id` (`user_id`,`type`),
  CONSTRAINT `FK_user_recent_study_user` FOREIGN KEY (`user_id`) REFERENCES `user` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci""",
]


def upgrade():
    for t in TABLES:
        op.execute(f'DROP TABLE IF EXISTS `{t}`')


def downgrade():
    for sql in CREATE:
        op.execute(sql)
