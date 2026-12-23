"""9,900원 상품을 1,100개 → 1,200개로(큰 묶음일수록 개당 저렴: 9.9 → 8.9 → 8.25원). 스토어 생성 전이라 ID 도 gems_1200 으로.

Revision ID: e6a8c0d2f457
Revises: d5f7b9c1e346
Create Date: 2026-12-24
"""
from alembic import op
import sqlalchemy as sa

revision = 'e6a8c0d2f457'
down_revision = 'd5f7b9c1e346'
branch_labels = None
depends_on = None


def upgrade():
    conn = op.get_bind()
    used = conn.execute(sa.text("SELECT COUNT(*) FROM purchase WHERE product_id='com.heyvoca.gems_1100'")).scalar()
    if used:
        raise RuntimeError('gems_1100 결제 기록이 있어 바꿀 수 없습니다.')
    conn.execute(sa.text(
        "UPDATE product SET product_id='com.heyvoca.gems_1200', name='보석 1,200개', gem_amount=1200, bonus=200 "
        "WHERE product_id='com.heyvoca.gems_1100'"))


def downgrade():
    conn = op.get_bind()
    conn.execute(sa.text(
        "UPDATE product SET product_id='com.heyvoca.gems_1100', name='보석 1,100개', gem_amount=1100, bonus=100 "
        "WHERE product_id='com.heyvoca.gems_1200'"))
