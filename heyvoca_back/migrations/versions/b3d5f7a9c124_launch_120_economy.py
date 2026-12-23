"""1.2.0 출시: app_flag, gem_reward_claim, signup_bonus_identity, relaunch_reward

Revision ID: b3d5f7a9c124
Revises: a2c4e6f8b013
Create Date: 2026-12-23

손으로 작성 — 새 테이블 4개만. 스위치 기본값은 행 없음(=꺼짐).
"""
from alembic import op
import sqlalchemy as sa
from app.models.models import BinaryUUID


revision = 'b3d5f7a9c124'
down_revision = 'a2c4e6f8b013'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'app_flag',
        sa.Column('key', sa.String(length=40), primary_key=True, nullable=False),
        sa.Column('value', sa.String(length=200), nullable=False),
        sa.Column('updated_at', sa.DateTime(), nullable=False),
    )
    op.create_table(
        'gem_reward_claim',
        sa.Column('id', sa.BigInteger(), autoincrement=True, primary_key=True, nullable=False),
        sa.Column('user_id', BinaryUUID(), sa.ForeignKey('user.id'), nullable=False),
        sa.Column('kind', sa.String(length=20), nullable=False),
        sa.Column('ref', sa.String(length=64), nullable=False),
        sa.Column('amount', sa.Integer(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.UniqueConstraint('user_id', 'kind', 'ref', name='uq_gem_reward_claim'),
    )
    op.create_table(
        'signup_bonus_identity',
        sa.Column('identity_hash', sa.String(length=64), primary_key=True, nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
    )
    op.create_table(
        'relaunch_reward',
        sa.Column('user_id', BinaryUUID(), sa.ForeignKey('user.id'), primary_key=True, nullable=False),
        sa.Column('gem_before', sa.Integer(), nullable=False),
        sa.Column('shovel_before', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('nutrient_before', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('gift_gem', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('convert_gem', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('status', sa.String(length=10), nullable=False, server_default='pending'),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('granted_at', sa.DateTime(), nullable=True),
        sa.Column('claimed_at', sa.DateTime(), nullable=True),
    )


def downgrade():
    op.drop_table('relaunch_reward')
    op.drop_table('signup_bonus_identity')
    op.drop_table('gem_reward_claim')
    op.drop_table('app_flag')
