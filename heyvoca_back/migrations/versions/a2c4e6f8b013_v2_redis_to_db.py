"""v2 사용자 값 Redis → DB: user_v2_pref, user_combo_lang, user_week_gift, user_confused_pair

Revision ID: a2c4e6f8b013
Revises: f1a9c3d7b521
Create Date: 2026-12-23

손으로 작성 — 새 테이블 4개만 만든다. 기존 Redis 값은 서비스가 처음 읽을 때 한 번 옮긴다.
"""
from alembic import op
import sqlalchemy as sa
from app.models.models import BinaryUUID


revision = 'a2c4e6f8b013'
down_revision = 'f1a9c3d7b521'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'user_v2_pref',
        sa.Column('user_id', BinaryUUID(), sa.ForeignKey('user.id'), primary_key=True, nullable=False),
        sa.Column('data', sa.JSON(), nullable=False),
        sa.Column('updated_at', sa.DateTime(), nullable=False),
    )
    op.create_table(
        'user_combo_lang',
        sa.Column('user_id', BinaryUUID(), sa.ForeignKey('user.id'), primary_key=True, nullable=False),
        sa.Column('dict_lang', sa.String(length=4), primary_key=True, nullable=False),
        sa.Column('current', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('best', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('at_risk', sa.Integer(), nullable=True),
        sa.Column('updated_at', sa.DateTime(), nullable=False),
    )
    op.create_table(
        'user_week_gift',
        sa.Column('id', sa.BigInteger(), autoincrement=True, primary_key=True, nullable=False),
        sa.Column('user_id', BinaryUUID(), sa.ForeignKey('user.id'), nullable=False),
        sa.Column('gift_date', sa.Date(), nullable=False),
        sa.Column('kind', sa.String(length=12), nullable=False),
        sa.Column('amount', sa.Integer(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.UniqueConstraint('user_id', 'gift_date', name='uq_user_week_gift_day'),
    )
    op.create_table(
        'user_confused_pair',
        sa.Column('user_id', BinaryUUID(), sa.ForeignKey('user.id'), primary_key=True, nullable=False),
        sa.Column('uv_a', sa.Integer(), primary_key=True, nullable=False),
        sa.Column('uv_b', sa.Integer(), primary_key=True, nullable=False),
        sa.Column('count', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('last_at', sa.DateTime(), nullable=False),
    )


def downgrade():
    op.drop_table('user_confused_pair')
    op.drop_table('user_week_gift')
    op.drop_table('user_combo_lang')
    op.drop_table('user_v2_pref')
