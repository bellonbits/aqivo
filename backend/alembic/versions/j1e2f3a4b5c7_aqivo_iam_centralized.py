"""aqivo_iam_centralized

Revision ID: j1e2f3a4b5c7
Revises: i0d1e2f3a4b6
Create Date: 2026-12-30 19:20:00.000000
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "j1e2f3a4b5c7"
down_revision = "i0d1e2f3a4b6"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "iam_sessions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="SET NULL"), nullable=True),
        sa.Column("product_code", sa.String(40), nullable=False, server_default="aqivo-platform"),
        sa.Column("status", sa.String(24), nullable=False, server_default="ACTIVE"),
        sa.Column("ip_address", sa.String(64), nullable=False, server_default=""),
        sa.Column("location", sa.String(120), nullable=False, server_default="Unknown"),
        sa.Column("user_agent", sa.String(400), nullable=False, server_default=""),
        sa.Column("browser", sa.String(64), nullable=False, server_default="Unknown"),
        sa.Column("os", sa.String(64), nullable=False, server_default="Unknown"),
        sa.Column("device_type", sa.String(32), nullable=False, server_default="Desktop"),
        sa.Column("device_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("is_suspicious", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("mfa_verified", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("last_activity_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("idle_expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("revoke_reason", sa.String(160), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_iam_sessions_user_status", "iam_sessions", ["user_id", "status"])
    op.create_index("ix_iam_sessions_biz_status", "iam_sessions", ["business_id", "status"])

    op.create_table(
        "iam_refresh_tokens",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("session_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("iam_sessions.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("token_hash", sa.String(128), nullable=False, unique=True),
        sa.Column("family_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("rotated_from_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_iam_rt_family", "iam_refresh_tokens", ["family_id"])
    op.create_index("ix_iam_rt_hash", "iam_refresh_tokens", ["token_hash"])

    op.create_table(
        "iam_devices",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("fingerprint", sa.String(128), nullable=False),
        sa.Column("browser", sa.String(64), nullable=False, server_default="Unknown"),
        sa.Column("os", sa.String(64), nullable=False, server_default="Unknown"),
        sa.Column("device_type", sa.String(32), nullable=False, server_default="Desktop"),
        sa.Column("last_ip", sa.String(64), nullable=False, server_default=""),
        sa.Column("last_location", sa.String(120), nullable=False, server_default="Unknown"),
        sa.Column("trusted", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("last_seen_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("user_id", "fingerprint", name="uq_iam_device_user_fp"),
    )

    op.create_table(
        "iam_auth_events",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="SET NULL"), nullable=True),
        sa.Column("session_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("event_type", sa.String(48), nullable=False),
        sa.Column("ip_address", sa.String(64), nullable=False, server_default=""),
        sa.Column("location", sa.String(120), nullable=False, server_default="Unknown"),
        sa.Column("user_agent", sa.String(400), nullable=False, server_default=""),
        sa.Column("risk_level", sa.String(16), nullable=False, server_default="LOW"),
        sa.Column("details", postgresql.JSON(astext_type=sa.Text()), nullable=False, server_default="{}"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_iam_auth_events_user_time", "iam_auth_events", ["user_id", "created_at"])

    op.create_table(
        "iam_permissions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("code", sa.String(80), nullable=False, unique=True),
        sa.Column("category", sa.String(40), nullable=False, server_default="general"),
        sa.Column("description", sa.String(255), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_iam_permissions_code", "iam_permissions", ["code"])

    op.create_table(
        "iam_roles",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=True),
        sa.Column("workspace_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("product_code", sa.String(40), nullable=False, server_default="all"),
        sa.Column("name", sa.String(80), nullable=False),
        sa.Column("scope", sa.String(24), nullable=False, server_default="ORGANIZATION"),
        sa.Column("is_system", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("parent_role_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("description", sa.String(255), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_iam_roles_biz_scope", "iam_roles", ["business_id", "scope"])

    op.create_table(
        "iam_role_permissions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("role_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("iam_roles.id", ondelete="CASCADE"), nullable=False),
        sa.Column("permission_code", sa.String(80), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("role_id", "permission_code", name="uq_iam_role_perm"),
    )

    op.create_table(
        "iam_user_roles",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("role_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("iam_roles.id", ondelete="CASCADE"), nullable=False),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=True),
        sa.Column("workspace_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("assigned_by_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_iam_user_roles_user_biz", "iam_user_roles", ["user_id", "business_id"])

    op.create_table(
        "iam_role_assignment_history",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("role_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("role_name", sa.String(80), nullable=False, server_default=""),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=True),
        sa.Column("action", sa.String(24), nullable=False),
        sa.Column("actor_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("reason", sa.String(255), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )

    op.create_table(
        "iam_access_policies",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=True),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("effect", sa.String(12), nullable=False, server_default="DENY"),
        sa.Column("action_pattern", sa.String(80), nullable=False, server_default="*"),
        sa.Column("resource_type", sa.String(64), nullable=False, server_default="*"),
        sa.Column("conditions", postgresql.JSON(astext_type=sa.Text()), nullable=False, server_default="{}"),
        sa.Column("priority", sa.Integer(), nullable=False, server_default="100"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )

    op.create_table(
        "iam_security_policies",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False, unique=True),
        sa.Column("max_concurrent_sessions", sa.Integer(), nullable=False, server_default="5"),
        sa.Column("idle_timeout_minutes", sa.Integer(), nullable=False, server_default="60"),
        sa.Column("absolute_timeout_minutes", sa.Integer(), nullable=False, server_default="1440"),
        sa.Column("mfa_required", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("sso_enabled", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("sso_provider", sa.String(40), nullable=False, server_default="oidc"),
        sa.Column("password_min_length", sa.Integer(), nullable=False, server_default="10"),
        sa.Column("require_special_char", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("ip_allowlist", postgresql.JSON(astext_type=sa.Text()), nullable=False, server_default="[]"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )

    op.create_table(
        "iam_mfa_methods",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("method_type", sa.String(24), nullable=False, server_default="TOTP"),
        sa.Column("label", sa.String(80), nullable=False, server_default="Authenticator App"),
        sa.Column("secret_encrypted", sa.Text(), nullable=False, server_default=""),
        sa.Column("is_primary", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("is_verified", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("last_used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )

    op.create_table(
        "iam_invitations",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("workspace_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("email", sa.String(255), nullable=False),
        sa.Column("role_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("role_name", sa.String(80), nullable=False, server_default="Member"),
        sa.Column("token_hash", sa.String(128), nullable=False),
        sa.Column("status", sa.String(24), nullable=False, server_default="PENDING"),
        sa.Column("invited_by_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_iam_invitations_email", "iam_invitations", ["email"])


def downgrade() -> None:
    op.drop_index("ix_iam_invitations_email", table_name="iam_invitations")
    op.drop_table("iam_invitations")
    op.drop_table("iam_mfa_methods")
    op.drop_table("iam_security_policies")
    op.drop_table("iam_access_policies")
    op.drop_table("iam_role_assignment_history")
    op.drop_index("ix_iam_user_roles_user_biz", table_name="iam_user_roles")
    op.drop_table("iam_user_roles")
    op.drop_table("iam_role_permissions")
    op.drop_index("ix_iam_roles_biz_scope", table_name="iam_roles")
    op.drop_table("iam_roles")
    op.drop_index("ix_iam_permissions_code", table_name="iam_permissions")
    op.drop_table("iam_permissions")
    op.drop_index("ix_iam_auth_events_user_time", table_name="iam_auth_events")
    op.drop_table("iam_auth_events")
    op.drop_table("iam_devices")
    op.drop_index("ix_iam_rt_hash", table_name="iam_refresh_tokens")
    op.drop_index("ix_iam_rt_family", table_name="iam_refresh_tokens")
    op.drop_table("iam_refresh_tokens")
    op.drop_index("ix_iam_sessions_biz_status", table_name="iam_sessions")
    op.drop_index("ix_iam_sessions_user_status", table_name="iam_sessions")
    op.drop_table("iam_sessions")
