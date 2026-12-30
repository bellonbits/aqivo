"""Aqivo Voice Phase 1 tables (Agents, Telephony, Calls, Transcripts, Campaigns, Tools, Usage).

Revision ID: d4e5f6a7b8d0
Revises: c3d4e5f6a7b9
Create Date: 2026-12-29 14:00:00.000000
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "d4e5f6a7b8d0"
down_revision = "c3d4e5f6a7b9"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "voice_provider_configs",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("provider_type", sa.String(24), nullable=False),
        sa.Column("provider_name", sa.String(48), nullable=False),
        sa.Column("config", sa.JSON(), nullable=False, server_default="{}"),
        sa.Column("credentials_encrypted", sa.Text(), nullable=False, server_default=""),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_voice_provider_configs_biz_type", "voice_provider_configs", ["business_id", "provider_type"])

    op.create_table(
        "voice_agents",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("description", sa.Text(), nullable=False, server_default=""),
        sa.Column("status", sa.String(24), nullable=False, server_default="DRAFT"),
        sa.Column("language", sa.String(24), nullable=False, server_default="en-KE"),
        sa.Column("personality", sa.String(80), nullable=False, server_default="Professional & Helpful"),
        sa.Column("system_instructions", sa.Text(), nullable=False, server_default=""),
        sa.Column("greeting_message", sa.Text(), nullable=False, server_default=""),
        sa.Column("fallback_message", sa.Text(), nullable=False, server_default=""),
        sa.Column("llm_provider", sa.String(32), nullable=False, server_default="groq"),
        sa.Column("llm_model", sa.String(80), nullable=False, server_default="llama-3.3-70b-versatile"),
        sa.Column("stt_provider", sa.String(32), nullable=False, server_default="whisper"),
        sa.Column("tts_provider", sa.String(32), nullable=False, server_default="elevenlabs"),
        sa.Column("tts_voice_id", sa.String(80), nullable=False, server_default="default"),
        sa.Column("vad_provider", sa.String(32), nullable=False, server_default="silero"),
        sa.Column("silence_threshold_ms", sa.Integer(), nullable=False, server_default="700"),
        sa.Column("escalation_number", sa.String(40), nullable=True),
        sa.Column("rules", sa.JSON(), nullable=False, server_default="{}"),
        sa.Column("published_version_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_voice_agents_biz_status", "voice_agents", ["business_id", "status"])

    op.create_table(
        "voice_agent_versions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("agent_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("voice_agents.id", ondelete="CASCADE"), nullable=False),
        sa.Column("version_number", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("snapshot", sa.JSON(), nullable=False, server_default="{}"),
        sa.Column("published_by", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("agent_id", "version_number", name="uq_voice_agent_version"),
    )

    op.create_table(
        "voice_phone_numbers",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("phone_number", sa.String(40), nullable=False),
        sa.Column("country_code", sa.String(8), nullable=False, server_default="KE"),
        sa.Column("provider_name", sa.String(40), nullable=False, server_default="africas_talking"),
        sa.Column("sip_uri", sa.String(180), nullable=True),
        sa.Column("assigned_agent_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("voice_agents.id", ondelete="SET NULL"), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("phone_number", name="uq_voice_phone_number"),
    )

    op.create_table(
        "voice_call_sessions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("external_call_id", sa.String(160), nullable=True),
        sa.Column("agent_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("voice_agents.id", ondelete="SET NULL"), nullable=True),
        sa.Column("campaign_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("direction", sa.String(16), nullable=False, server_default="INBOUND"),
        sa.Column("provider_name", sa.String(40), nullable=False, server_default="africas_talking"),
        sa.Column("caller_number", sa.String(40), nullable=False, server_default=""),
        sa.Column("destination_number", sa.String(40), nullable=False, server_default=""),
        sa.Column("status", sa.String(24), nullable=False, server_default="RINGING"),
        sa.Column("detected_language", sa.String(24), nullable=False, server_default="en"),
        sa.Column("intent", sa.String(80), nullable=False, server_default=""),
        sa.Column("sentiment", sa.String(24), nullable=False, server_default="NEUTRAL"),
        sa.Column("sentiment_confidence", sa.Numeric(5, 4), nullable=False, server_default="0"),
        sa.Column("summary", sa.Text(), nullable=False, server_default=""),
        sa.Column("duration_seconds", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("stt_latency_ms", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("llm_ttft_ms", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("tts_ttfa_ms", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("ended_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_voice_calls_biz_created", "voice_call_sessions", ["business_id", "created_at"])
    op.create_index("ix_voice_calls_ext_id", "voice_call_sessions", ["external_call_id"])

    op.create_table(
        "voice_call_events",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("call_session_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("voice_call_sessions.id", ondelete="CASCADE"), nullable=False),
        sa.Column("event_type", sa.String(48), nullable=False),
        sa.Column("payload", sa.JSON(), nullable=False, server_default="{}"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )

    op.create_table(
        "voice_transcripts",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("call_session_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("voice_call_sessions.id", ondelete="CASCADE"), nullable=False),
        sa.Column("speaker", sa.String(16), nullable=False),
        sa.Column("text", sa.Text(), nullable=False),
        sa.Column("language", sa.String(24), nullable=False, server_default="en"),
        sa.Column("confidence", sa.Numeric(5, 4), nullable=False, server_default="0.95"),
        sa.Column("timestamp_ms", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_voice_transcripts_call", "voice_transcripts", ["call_session_id", "created_at"])

    op.create_table(
        "voice_recordings",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("call_session_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("voice_call_sessions.id", ondelete="CASCADE"), nullable=False),
        sa.Column("recording_url", sa.String(500), nullable=False),
        sa.Column("duration_seconds", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("retention_days", sa.Integer(), nullable=False, server_default="90"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )

    op.create_table(
        "voice_contacts",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("full_name", sa.String(140), nullable=False, server_default=""),
        sa.Column("phone_number", sa.String(40), nullable=False),
        sa.Column("language", sa.String(24), nullable=False, server_default="en-KE"),
        sa.Column("timezone", sa.String(64), nullable=False, server_default="Africa/Nairobi"),
        sa.Column("consent_granted", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("opted_out", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("tags", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("business_id", "phone_number", name="uq_voice_contact_biz_phone"),
    )

    op.create_table(
        "voice_campaigns",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(140), nullable=False),
        sa.Column("agent_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("voice_agents.id", ondelete="CASCADE"), nullable=False),
        sa.Column("status", sa.String(24), nullable=False, server_default="DRAFT"),
        sa.Column("calling_window_start", sa.String(8), nullable=False, server_default="08:00"),
        sa.Column("calling_window_end", sa.String(8), nullable=False, server_default="18:00"),
        sa.Column("timezone", sa.String(64), nullable=False, server_default="Africa/Nairobi"),
        sa.Column("max_attempts", sa.Integer(), nullable=False, server_default="2"),
        sa.Column("idempotency_key", sa.String(120), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )

    op.create_table(
        "voice_campaign_contacts",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("campaign_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("voice_campaigns.id", ondelete="CASCADE"), nullable=False),
        sa.Column("contact_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("voice_contacts.id", ondelete="CASCADE"), nullable=False),
        sa.Column("status", sa.String(24), nullable=False, server_default="PENDING"),
        sa.Column("attempts", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("last_call_session_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("campaign_id", "contact_id", name="uq_voice_campaign_contact"),
    )

    op.create_table(
        "voice_knowledge_bases",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(140), nullable=False),
        sa.Column("description", sa.Text(), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )

    op.create_table(
        "voice_knowledge_documents",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("knowledge_base_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("voice_knowledge_bases.id", ondelete="CASCADE"), nullable=False),
        sa.Column("title", sa.String(180), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )

    op.create_table(
        "voice_agent_tools",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("agent_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("voice_agents.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(80), nullable=False),
        sa.Column("description", sa.Text(), nullable=False, server_default=""),
        sa.Column("endpoint_url", sa.String(500), nullable=False, server_default=""),
        sa.Column("http_method", sa.String(10), nullable=False, server_default="POST"),
        sa.Column("input_schema", sa.JSON(), nullable=False, server_default="{}"),
        sa.Column("requires_human_approval", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )

    op.create_table(
        "voice_tool_executions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("call_session_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("voice_call_sessions.id", ondelete="CASCADE"), nullable=False),
        sa.Column("tool_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("voice_agent_tools.id", ondelete="SET NULL"), nullable=True),
        sa.Column("tool_name", sa.String(80), nullable=False),
        sa.Column("arguments", sa.JSON(), nullable=False, server_default="{}"),
        sa.Column("result", sa.JSON(), nullable=False, server_default="{}"),
        sa.Column("status", sa.String(24), nullable=False, server_default="EXECUTED"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )

    op.create_table(
        "voice_usage_records",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("business_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("businesses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("call_session_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("voice_call_sessions.id", ondelete="SET NULL"), nullable=True),
        sa.Column("billable_minutes", sa.Numeric(10, 4), nullable=False, server_default="0"),
        sa.Column("stt_seconds", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("llm_tokens", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("tts_characters", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("provider_cost_usd", sa.Numeric(10, 5), nullable=False, server_default="0"),
        sa.Column("customer_charge_usd", sa.Numeric(10, 5), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_voice_usage_biz_created", "voice_usage_records", ["business_id", "created_at"])


def downgrade() -> None:
    op.drop_index("ix_voice_usage_biz_created", table_name="voice_usage_records")
    op.drop_table("voice_usage_records")
    op.drop_table("voice_tool_executions")
    op.drop_table("voice_agent_tools")
    op.drop_table("voice_knowledge_documents")
    op.drop_table("voice_knowledge_bases")
    op.drop_table("voice_campaign_contacts")
    op.drop_table("voice_campaigns")
    op.drop_table("voice_contacts")
    op.drop_table("voice_recordings")
    op.drop_index("ix_voice_transcripts_call", table_name="voice_transcripts")
    op.drop_table("voice_transcripts")
    op.drop_table("voice_call_events")
    op.drop_index("ix_voice_calls_ext_id", table_name="voice_call_sessions")
    op.drop_index("ix_voice_calls_biz_created", table_name="voice_call_sessions")
    op.drop_table("voice_call_sessions")
    op.drop_table("voice_phone_numbers")
    op.drop_table("voice_agent_versions")
    op.drop_index("ix_voice_agents_biz_status", table_name="voice_agents")
    op.drop_table("voice_agents")
    op.drop_index("ix_voice_provider_configs_biz_type", table_name="voice_provider_configs")
    op.drop_table("voice_provider_configs")
