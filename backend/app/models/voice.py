"""Aqivo Voice SQLAlchemy 2.0 models (Agents, Telephony, Calls, Transcripts, Campaigns, Tools, Usage)."""
import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    DateTime,
    Index,
    Integer,
    JSON,
    Numeric,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, IdMixin, TenantMixin, TimestampMixin, fk


class VoiceProviderConfig(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "voice_provider_configs"
    __table_args__ = (
        Index("ix_voice_provider_configs_biz_type", "business_id", "provider_type"),
    )

    name: Mapped[str] = mapped_column(String(120))
    provider_type: Mapped[str] = mapped_column(String(24))  # TELEPHONY | LLM | STT | TTS | VAD
    provider_name: Mapped[str] = mapped_column(String(48))  # africas_talking | groq | huggingface | whisper | elevenlabs | silero
    config: Mapped[dict] = mapped_column(JSON, default=dict)
    credentials_encrypted: Mapped[str] = mapped_column(Text, default="")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class VoiceAgent(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "voice_agents"
    __table_args__ = (
        Index("ix_voice_agents_biz_status", "business_id", "status"),
    )

    name: Mapped[str] = mapped_column(String(120))
    description: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(24), default="DRAFT")  # DRAFT | PUBLISHED | INACTIVE
    language: Mapped[str] = mapped_column(String(24), default="en-KE")
    personality: Mapped[str] = mapped_column(String(80), default="Professional & Helpful")
    system_instructions: Mapped[str] = mapped_column(Text, default="You are an Aqivo Voice assistant.")
    greeting_message: Mapped[str] = mapped_column(Text, default="Hello, thank you for calling. How can I help you today?")
    fallback_message: Mapped[str] = mapped_column(Text, default="I am sorry, let me connect you with a human agent.")
    llm_provider: Mapped[str] = mapped_column(String(32), default="groq")
    llm_model: Mapped[str] = mapped_column(String(80), default="llama-3.3-70b-versatile")
    stt_provider: Mapped[str] = mapped_column(String(32), default="whisper")
    tts_provider: Mapped[str] = mapped_column(String(32), default="elevenlabs")
    tts_voice_id: Mapped[str] = mapped_column(String(80), default="default")
    vad_provider: Mapped[str] = mapped_column(String(32), default="silero")
    silence_threshold_ms: Mapped[int] = mapped_column(Integer, default=700)
    escalation_number: Mapped[str | None] = mapped_column(String(40))
    rules: Mapped[dict] = mapped_column(JSON, default=dict)
    published_version_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))


class VoiceAgentVersion(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "voice_agent_versions"
    __table_args__ = (
        UniqueConstraint("agent_id", "version_number", name="uq_voice_agent_version"),
    )

    agent_id: Mapped[uuid.UUID] = fk("voice_agents.id")
    version_number: Mapped[int] = mapped_column(Integer, default=1)
    snapshot: Mapped[dict] = mapped_column(JSON, default=dict)
    published_by: Mapped[uuid.UUID | None] = fk("users.id", nullable=True, ondelete="SET NULL")


class VoicePhoneNumber(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "voice_phone_numbers"
    __table_args__ = (
        UniqueConstraint("phone_number", name="uq_voice_phone_number"),
    )

    phone_number: Mapped[str] = mapped_column(String(40))
    country_code: Mapped[str] = mapped_column(String(8), default="KE")
    provider_name: Mapped[str] = mapped_column(String(40), default="africas_talking")
    sip_uri: Mapped[str | None] = mapped_column(String(180))
    assigned_agent_id: Mapped[uuid.UUID | None] = fk("voice_agents.id", nullable=True, ondelete="SET NULL")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class VoiceCallSession(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "voice_call_sessions"
    __table_args__ = (
        Index("ix_voice_calls_biz_created", "business_id", "created_at"),
        Index("ix_voice_calls_ext_id", "external_call_id"),
    )

    external_call_id: Mapped[str | None] = mapped_column(String(160))
    agent_id: Mapped[uuid.UUID | None] = fk("voice_agents.id", nullable=True, ondelete="SET NULL")
    campaign_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    direction: Mapped[str] = mapped_column(String(16), default="INBOUND")  # INBOUND | OUTBOUND
    provider_name: Mapped[str] = mapped_column(String(40), default="africas_talking")
    caller_number: Mapped[str] = mapped_column(String(40), default="")
    destination_number: Mapped[str] = mapped_column(String(40), default="")
    status: Mapped[str] = mapped_column(String(24), default="RINGING")  # RINGING | ACTIVE | TRANSFERRED | COMPLETED | FAILED
    detected_language: Mapped[str] = mapped_column(String(24), default="en")
    intent: Mapped[str] = mapped_column(String(80), default="")
    sentiment: Mapped[str] = mapped_column(String(24), default="NEUTRAL")
    sentiment_confidence: Mapped[Decimal] = mapped_column(Numeric(5, 4), default=Decimal("0"))
    summary: Mapped[str] = mapped_column(Text, default="")
    duration_seconds: Mapped[int] = mapped_column(Integer, default=0)
    stt_latency_ms: Mapped[int] = mapped_column(Integer, default=0)
    llm_ttft_ms: Mapped[int] = mapped_column(Integer, default=0)
    tts_ttfa_ms: Mapped[int] = mapped_column(Integer, default=0)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class VoiceCallEvent(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "voice_call_events"

    call_session_id: Mapped[uuid.UUID] = fk("voice_call_sessions.id")
    event_type: Mapped[str] = mapped_column(String(48))
    payload: Mapped[dict] = mapped_column(JSON, default=dict)


class VoiceTranscript(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "voice_transcripts"
    __table_args__ = (
        Index("ix_voice_transcripts_call", "call_session_id", "created_at"),
    )

    call_session_id: Mapped[uuid.UUID] = fk("voice_call_sessions.id")
    speaker: Mapped[str] = mapped_column(String(16))  # CALLER | AGENT | SYSTEM
    text: Mapped[str] = mapped_column(Text)
    language: Mapped[str] = mapped_column(String(24), default="en")
    confidence: Mapped[Decimal] = mapped_column(Numeric(5, 4), default=Decimal("0.95"))
    timestamp_ms: Mapped[int] = mapped_column(Integer, default=0)


class VoiceRecording(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "voice_recordings"

    call_session_id: Mapped[uuid.UUID] = fk("voice_call_sessions.id")
    recording_url: Mapped[str] = mapped_column(String(500))
    duration_seconds: Mapped[int] = mapped_column(Integer, default=0)
    retention_days: Mapped[int] = mapped_column(Integer, default=90)


class VoiceContact(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "voice_contacts"
    __table_args__ = (
        UniqueConstraint("business_id", "phone_number", name="uq_voice_contact_biz_phone"),
    )

    full_name: Mapped[str] = mapped_column(String(140), default="")
    phone_number: Mapped[str] = mapped_column(String(40))
    language: Mapped[str] = mapped_column(String(24), default="en-KE")
    timezone: Mapped[str] = mapped_column(String(64), default="Africa/Nairobi")
    consent_granted: Mapped[bool] = mapped_column(Boolean, default=True)
    opted_out: Mapped[bool] = mapped_column(Boolean, default=False)
    tags: Mapped[list] = mapped_column(JSON, default=list)


class VoiceCampaign(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "voice_campaigns"

    name: Mapped[str] = mapped_column(String(140))
    agent_id: Mapped[uuid.UUID] = fk("voice_agents.id")
    status: Mapped[str] = mapped_column(String(24), default="DRAFT")  # DRAFT | RUNNING | PAUSED | COMPLETED
    calling_window_start: Mapped[str] = mapped_column(String(8), default="08:00")
    calling_window_end: Mapped[str] = mapped_column(String(8), default="18:00")
    timezone: Mapped[str] = mapped_column(String(64), default="Africa/Nairobi")
    max_attempts: Mapped[int] = mapped_column(Integer, default=2)
    idempotency_key: Mapped[str | None] = mapped_column(String(120))


class VoiceCampaignContact(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "voice_campaign_contacts"
    __table_args__ = (
        UniqueConstraint("campaign_id", "contact_id", name="uq_voice_campaign_contact"),
    )

    campaign_id: Mapped[uuid.UUID] = fk("voice_campaigns.id")
    contact_id: Mapped[uuid.UUID] = fk("voice_contacts.id")
    status: Mapped[str] = mapped_column(String(24), default="PENDING")  # PENDING | CALLED | COMPLETED | FAILED | SUPPRESSED
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    last_call_session_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))


class VoiceKnowledgeBase(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "voice_knowledge_bases"

    name: Mapped[str] = mapped_column(String(140))
    description: Mapped[str] = mapped_column(Text, default="")


class VoiceKnowledgeDocument(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "voice_knowledge_documents"

    knowledge_base_id: Mapped[uuid.UUID] = fk("voice_knowledge_bases.id")
    title: Mapped[str] = mapped_column(String(180))
    content: Mapped[str] = mapped_column(Text)


class VoiceAgentTool(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "voice_agent_tools"

    agent_id: Mapped[uuid.UUID] = fk("voice_agents.id")
    name: Mapped[str] = mapped_column(String(80))
    description: Mapped[str] = mapped_column(Text, default="")
    endpoint_url: Mapped[str] = mapped_column(String(500), default="")
    http_method: Mapped[str] = mapped_column(String(10), default="POST")
    input_schema: Mapped[dict] = mapped_column(JSON, default=dict)
    requires_human_approval: Mapped[bool] = mapped_column(Boolean, default=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class VoiceToolExecution(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "voice_tool_executions"

    call_session_id: Mapped[uuid.UUID] = fk("voice_call_sessions.id")
    tool_id: Mapped[uuid.UUID | None] = fk("voice_agent_tools.id", nullable=True, ondelete="SET NULL")
    tool_name: Mapped[str] = mapped_column(String(80))
    arguments: Mapped[dict] = mapped_column(JSON, default=dict)
    result: Mapped[dict] = mapped_column(JSON, default=dict)
    status: Mapped[str] = mapped_column(String(24), default="EXECUTED")  # EXECUTED | BLOCKED_APPROVAL | FAILED


class VoiceUsageRecord(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "voice_usage_records"
    __table_args__ = (
        Index("ix_voice_usage_biz_created", "business_id", "created_at"),
    )

    call_session_id: Mapped[uuid.UUID | None] = fk("voice_call_sessions.id", nullable=True, ondelete="SET NULL")
    billable_minutes: Mapped[Decimal] = mapped_column(Numeric(10, 4), default=Decimal("0"))
    stt_seconds: Mapped[int] = mapped_column(Integer, default=0)
    llm_tokens: Mapped[int] = mapped_column(Integer, default=0)
    tts_characters: Mapped[int] = mapped_column(Integer, default=0)
    provider_cost_usd: Mapped[Decimal] = mapped_column(Numeric(10, 5), default=Decimal("0"))
    customer_charge_usd: Mapped[Decimal] = mapped_column(Numeric(10, 5), default=Decimal("0"))


class VoiceCallTransfer(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "voice_call_transfers"
    __table_args__ = (
        Index("ix_voice_transfers_biz_created", "business_id", "created_at"),
    )

    call_session_id: Mapped[uuid.UUID] = fk("voice_call_sessions.id")
    from_agent_id: Mapped[uuid.UUID | None] = fk("voice_agents.id", nullable=True, ondelete="SET NULL")
    destination_number: Mapped[str] = mapped_column(String(40))
    fallback_number: Mapped[str] = mapped_column(String(40), default="")
    reason: Mapped[str] = mapped_column(String(255), default="Human handoff requested")
    context_summary: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(24), default="TRANSFERRING")  # TRANSFERRING | CONNECTED | FALLBACK | FAILED
    initiated_by_id: Mapped[uuid.UUID | None] = fk("users.id", nullable=True, ondelete="SET NULL")


class VoiceScheduleRule(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "voice_schedule_rules"

    name: Mapped[str] = mapped_column(String(120))
    timezone: Mapped[str] = mapped_column(String(64), default="Africa/Nairobi")
    business_hours: Mapped[dict] = mapped_column(JSON, default=lambda: {"mon_fri": "08:00-18:00", "sat": "09:00-13:00"})
    holidays: Mapped[list] = mapped_column(JSON, default=list)
    after_hours_action: Mapped[str] = mapped_column(String(32), default="VOICEMAIL")  # VOICEMAIL | TRANSFER | AI_AFTER_HOURS
    after_hours_destination: Mapped[str] = mapped_column(String(40), default="")
    max_concurrent_calls: Mapped[int] = mapped_column(Integer, default=10)
    timeout_seconds: Mapped[int] = mapped_column(Integer, default=30)
    max_retries: Mapped[int] = mapped_column(Integer, default=2)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class VoiceScheduledReport(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "voice_scheduled_reports"

    name: Mapped[str] = mapped_column(String(120))
    report_type: Mapped[str] = mapped_column(String(40), default="ANALYTICS_SUMMARY")  # ANALYTICS_SUMMARY | CALLS | CONVERSATIONS | CAMPAIGNS
    cadence: Mapped[str] = mapped_column(String(24), default="WEEKLY")  # DAILY | WEEKLY | MONTHLY
    delivery_channel: Mapped[str] = mapped_column(String(24), default="EMAIL")  # EMAIL | WEBHOOK
    recipients: Mapped[list] = mapped_column(JSON, default=list)
    export_format: Mapped[str] = mapped_column(String(16), default="PDF")  # PDF | CSV
    filters: Mapped[dict] = mapped_column(JSON, default=dict)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    last_sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class VoiceTeamMember(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "voice_team_members"
    __table_args__ = (
        Index("ix_voice_team_biz_email", "business_id", "email"),
    )

    user_id: Mapped[uuid.UUID | None] = fk("users.id", nullable=True, ondelete="SET NULL")
    email: Mapped[str] = mapped_column(String(160))
    full_name: Mapped[str] = mapped_column(String(120), default="")
    role: Mapped[str] = mapped_column(String(32), default="ANALYST")  # OWNER | ADMIN | SUPERVISOR | AGENT_MANAGER | ANALYST
    custom_permissions: Mapped[list] = mapped_column(JSON, default=list)
    allowed_agent_ids: Mapped[list] = mapped_column(JSON, default=list)
    allowed_campaign_ids: Mapped[list] = mapped_column(JSON, default=list)
    status: Mapped[str] = mapped_column(String(24), default="INVITED")  # INVITED | ACTIVE | DEACTIVATED
    invite_token: Mapped[str | None] = mapped_column(String(64))
    invited_by_id: Mapped[uuid.UUID | None] = fk("users.id", nullable=True, ondelete="SET NULL")


class VoiceApiKey(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "voice_api_keys"

    name: Mapped[str] = mapped_column(String(120))
    key_prefix: Mapped[str] = mapped_column(String(24))
    key_hash: Mapped[str] = mapped_column(String(128))
    scopes: Mapped[list] = mapped_column(JSON, default=lambda: ["voice:read", "voice:write"])
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    last_rotated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_by_id: Mapped[uuid.UUID | None] = fk("users.id", nullable=True, ondelete="SET NULL")


class VoiceGovernancePolicy(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "voice_governance_policies"

    mfa_required: Mapped[bool] = mapped_column(Boolean, default=False)
    session_timeout_minutes: Mapped[int] = mapped_column(Integer, default=480)
    recording_retention_days: Mapped[int] = mapped_column(Integer, default=90)
    transcript_retention_days: Mapped[int] = mapped_column(Integer, default=365)
    encryption_at_rest: Mapped[bool] = mapped_column(Boolean, default=True)
    consent_banner_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    backup_frequency: Mapped[str] = mapped_column(String(24), default="DAILY")  # DAILY | WEEKLY
    last_backup_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class VoiceBillingAccount(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "voice_billing_accounts"

    plan_tier: Mapped[str] = mapped_column(String(32), default="GROWTH")  # STARTER | GROWTH | ENTERPRISE
    included_minutes: Mapped[int] = mapped_column(Integer, default=2000)
    monthly_spend_limit_usd: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("500.00"))
    alert_threshold_pct: Mapped[int] = mapped_column(Integer, default=80)
    currency: Mapped[str] = mapped_column(String(8), default="KES")
    storage_mb_used: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0"))


class VoiceInvoice(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "voice_invoices"

    invoice_number: Mapped[str] = mapped_column(String(48))
    period_label: Mapped[str] = mapped_column(String(48))
    amount_usd: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0"))
    amount_kes: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0"))
    status: Mapped[str] = mapped_column(String(24), default="PAID")  # PAID | OPEN | OVERDUE
    paid_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class VoiceDataRequest(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "voice_data_requests"

    request_type: Mapped[str] = mapped_column(String(24))  # EXPORT | DELETE | BACKUP
    subject_ref: Mapped[str] = mapped_column(String(120), default="ALL_TENANT_RECORDS")
    status: Mapped[str] = mapped_column(String(24), default="COMPLETED")  # PENDING | COMPLETED
    notes: Mapped[str] = mapped_column(Text, default="")
    requested_by_id: Mapped[uuid.UUID | None] = fk("users.id", nullable=True, ondelete="SET NULL")


class VoiceIvrRoute(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "voice_ivr_routes"

    name: Mapped[str] = mapped_column(String(120))
    dtmf_digit: Mapped[str] = mapped_column(String(8), default="1")
    intent_match: Mapped[str] = mapped_column(String(80), default="")
    target_agent_id: Mapped[uuid.UUID | None] = fk("voice_agents.id", nullable=True, ondelete="SET NULL")
    fallback_number: Mapped[str] = mapped_column(String(40), default="")
    priority: Mapped[int] = mapped_column(Integer, default=10)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class VoiceWebhookEndpoint(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "voice_webhook_endpoints"

    name: Mapped[str] = mapped_column(String(120))
    url: Mapped[str] = mapped_column(String(300))
    events: Mapped[list] = mapped_column(JSON, default=lambda: ["call.completed", "call.transferred"])
    secret_prefix: Mapped[str] = mapped_column(String(24), default="whsec_")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class VoiceQaEvaluation(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "voice_qa_evaluations"

    agent_id: Mapped[uuid.UUID | None] = fk("voice_agents.id", nullable=True, ondelete="SET NULL")
    test_utterance: Mapped[str] = mapped_column(Text)
    expected_intent: Mapped[str] = mapped_column(String(80), default="general_inquiry")
    actual_reply: Mapped[str] = mapped_column(Text, default="")
    score: Mapped[int] = mapped_column(Integer, default=90)
    passed: Mapped[bool] = mapped_column(Boolean, default=True)
    latency_ms: Mapped[int] = mapped_column(Integer, default=0)
    notes: Mapped[str] = mapped_column(Text, default="")


class VoicePlatformConfig(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "voice_platform_configs"

    white_label_brand: Mapped[str] = mapped_column(String(120), default="Aqivo Voice")
    custom_domain: Mapped[str] = mapped_column(String(180), default="")
    primary_color: Mapped[str] = mapped_column(String(24), default="#00BFFF")
    embed_analytics_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    allowed_embed_origins: Mapped[list] = mapped_column(JSON, default=list)
    primary_region: Mapped[str] = mapped_column(String(48), default="af-east-nairobi")
    failover_region: Mapped[str] = mapped_column(String(48), default="eu-west-frankfurt")
    business_integrations: Mapped[dict] = mapped_column(JSON, default=dict)  # crm, calendar, payments, whatsapp_sms
