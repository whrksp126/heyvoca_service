"""탈퇴해도 결제 기록 보관: purchase/gem_log.user_id NULL 허용 + withdrawn_user_id

Revision ID: c4e6a8b0d235
Revises: b3d5f7a9c124
Create Date: 2026-12-23
"""
from alembic import op
import sqlalchemy as sa
from app.models.models import BinaryUUID


revision = 'c4e6a8b0d235'
down_revision = 'b3d5f7a9c124'
branch_labels = None
depends_on = None


def upgrade():
    for table in ('purchase', 'gem_log'):
        op.alter_column(table, 'user_id', existing_type=sa.BINARY(16), nullable=True)
        op.add_column(table, sa.Column('withdrawn_user_id', BinaryUUID(), nullable=True))
        op.create_index('ix_{}_withdrawn_user_id'.format(table), table, ['withdrawn_user_id'])


def downgrade():
    # 보관 중인 탈퇴자 결제 기록이 있으면 NOT NULL 복원이 실패한다. 법정 보관 대상이라 여기서 지우지 않는다.
    conn = op.get_bind()
    for table in ('purchase', 'gem_log'):
        kept = conn.execute(sa.text('SELECT COUNT(*) FROM {} WHERE user_id IS NULL'.format(table))).scalar()
        if kept:
            raise RuntimeError('{} 에 탈퇴자 보관 기록 {}건이 있어 되돌릴 수 없습니다.'.format(table, kept))
    for table in ('purchase', 'gem_log'):
        op.drop_index('ix_{}_withdrawn_user_id'.format(table), table_name=table)
        op.drop_column(table, 'withdrawn_user_id')
        op.alter_column(table, 'user_id', existing_type=sa.BINARY(16), nullable=False)
