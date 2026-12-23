"""support_inquiry 테이블 추가 (고객 문의)

Revision ID: f1a9c3d7b521
Revises: 256a44fed834
Create Date: 2026-12-23

손으로 작성 — autogenerate 의 무관한 drift 는 제외하고 새 테이블만 만든다.
"""
from alembic import op
import sqlalchemy as sa
from app.models.models import BinaryUUID


revision = 'f1a9c3d7b521'
down_revision = '256a44fed834'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'support_inquiry',
        sa.Column('id', sa.BigInteger(), autoincrement=True, nullable=False),
        sa.Column('user_id', BinaryUUID(), nullable=False, comment='user.id 참조 (FK 없음)'),
        sa.Column('category', sa.String(length=24), nullable=False, comment='payment|study|word|book|account|notify|bug|idea|etc'),
        sa.Column('topic', sa.String(length=64), nullable=True),
        sa.Column('content', sa.Text(), nullable=False),
        sa.Column('status', sa.String(length=16), server_default='open', nullable=False, comment='open|answered|closed'),
        sa.Column('reply', sa.Text(), nullable=True),
        sa.Column('replied_by', sa.String(length=64), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('replied_at', sa.DateTime(), nullable=True),
        sa.Column('app_version', sa.String(length=32), nullable=True),
        sa.Column('platform', sa.String(length=16), nullable=True, comment='ios|android|web'),
        sa.Column('os_version', sa.String(length=32), nullable=True),
        sa.Column('device', sa.String(length=64), nullable=True),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_support_inquiry_status_created', 'support_inquiry', ['status', 'created_at'], unique=False)
    op.create_index('ix_support_inquiry_user_created', 'support_inquiry', ['user_id', 'created_at'], unique=False)


def downgrade():
    op.drop_index('ix_support_inquiry_user_created', table_name='support_inquiry')
    op.drop_index('ix_support_inquiry_status_created', table_name='support_inquiry')
    op.drop_table('support_inquiry')
