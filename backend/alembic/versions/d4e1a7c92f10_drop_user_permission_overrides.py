"""drop user permission overrides

The four-role matrix is fixed and there is no runtime role/permission
management feature, so per-user permission overrides no longer exist. A
user's authority is entirely determined by the single role they hold.

Revision ID: d4e1a7c92f10
Revises: c5bca7b123ea
Create Date: 2026-09-06 00:00:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

import app.core.database  # custom GUID/JSONB/TZDateTime column types


revision: str = 'd4e1a7c92f10'
down_revision: Union[str, None] = 'c5bca7b123ea'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table('user_permission_overrides', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_user_permission_overrides_user_id'))
        batch_op.drop_index(batch_op.f('ix_user_permission_overrides_id'))

    op.drop_table('user_permission_overrides')


def downgrade() -> None:
    op.create_table(
        'user_permission_overrides',
        sa.Column('user_id', app.core.database.GUID(), nullable=False),
        sa.Column('permission_code', sa.String(length=100), nullable=False),
        sa.Column('granted', sa.Boolean(), nullable=False),
        sa.Column('reason', sa.String(length=255), nullable=True),
        sa.Column('set_by', app.core.database.GUID(), nullable=True),
        sa.Column('id', app.core.database.GUID(), nullable=False),
        sa.Column('created_at', app.core.database.TZDateTime(), nullable=False),
        sa.Column('updated_at', app.core.database.TZDateTime(), nullable=False),
        sa.ForeignKeyConstraint(['set_by'], ['users.id'], ondelete='SET NULL'),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint(
            'user_id', 'permission_code', name='uq_user_permission_override'
        ),
    )
    with op.batch_alter_table('user_permission_overrides', schema=None) as batch_op:
        batch_op.create_index(
            batch_op.f('ix_user_permission_overrides_id'), ['id'], unique=False
        )
        batch_op.create_index(
            batch_op.f('ix_user_permission_overrides_user_id'), ['user_id'], unique=False
        )
