"""1.2.0 새 보석 상품 3개(ios·android 각각) — 990원 100개 · 4,900원 550개 · 9,900원 1,100개

예전 상품 행은 그대로 둔다(예전 앱·미완료 결제용). 새 상품은 /v2/shop/gems 에만 보인다
(economy.NEW_GEM_PRODUCT_IDS, 예전 목록 API 는 제외).

Revision ID: d5f7b9c1e346
Revises: c4e6a8b0d235
Create Date: 2026-12-24
"""
from datetime import datetime
from alembic import op
import sqlalchemy as sa

revision = 'd5f7b9c1e346'
down_revision = 'c4e6a8b0d235'
branch_labels = None
depends_on = None

ROWS = [
    # product_id, name, gem_amount, price, bonus
    ('com.heyvoca.gems_100', '보석 100개', 100, 990, 0),
    ('com.heyvoca.gems_550', '보석 550개', 550, 4900, 50),
    ('com.heyvoca.gems_1100', '보석 1,100개', 1100, 9900, 100),
]


def upgrade():
    conn = op.get_bind()
    now = datetime.utcnow()
    for platform in ('ios', 'android'):
        for pid, name, gems, price, bonus in ROWS:
            exists = conn.execute(sa.text(
                'SELECT COUNT(*) FROM product WHERE product_id=:p AND platform=:pl'),
                {'p': pid, 'pl': platform}).scalar()
            if exists:
                continue
            conn.execute(sa.text(
                'INSERT INTO product (product_id, name, description, gem_amount, price, platform, bonus, '
                'image_url, is_active, created_at) VALUES (:p, :n, NULL, :g, :pr, :pl, :b, NULL, 1, :c)'),
                {'p': pid, 'n': name, 'g': gems, 'pr': price, 'pl': platform, 'b': bonus, 'c': now})


def downgrade():
    # 이 상품으로 결제한 기록이 있으면 행을 지우지 않는다(지급 근거).
    conn = op.get_bind()
    for pid, *_ in ROWS:
        used = conn.execute(sa.text('SELECT COUNT(*) FROM purchase WHERE product_id=:p'), {'p': pid}).scalar()
        if used:
            raise RuntimeError('{} 결제 기록 {}건이 있어 되돌릴 수 없습니다.'.format(pid, used))
        conn.execute(sa.text('DELETE FROM product WHERE product_id=:p'), {'p': pid})
