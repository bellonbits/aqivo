"""FlowPilot AI: Multi-tenant Customer Operations, Invoice Operations, Approvals, AI, Workflows & Integrations."""
import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    Index,
    Integer,
    JSON,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, IdMixin, SoftDeleteMixin, TenantMixin, TimestampMixin, fk


class FpIntegrationConnection(Base, IdMixin, TimestampMixin, SoftDeleteMixin, TenantMixin):
    __tablename__ = "fp_integrations"
    __table_args__ = (
        Index("ix_fp_integrations_biz_provider", "business_id", "provider"),
    )

    name: Mapped[str] = mapped_column(String(120))
    provider: Mapped[str] = mapped_column(String(40))  # GMAIL | OUTLOOK | IMAP | SHOPIFY | WOOCOMMERCE | REST_API | CRM | ACCOUNTING | S3
    category: Mapped[str] = mapped_column(String(32), default="INBOX")  # INBOX | COMMERCE | ACCOUNTING | STORAGE | CRM
    status: Mapped[str] = mapped_column(String(24), default="AWAITING_CREDENTIALS")  # CONNECTED | AWAITING_CREDENTIALS | ERROR | DISCONNECTED
    config: Mapped[dict] = mapped_column(JSON, default=dict)
    credentials_encrypted: Mapped[str] = mapped_column(Text, default="")
    last_health_check_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_sync_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_error: Mapped[str | None] = mapped_column(Text, nullable=True)


class FpIntegrationSyncLog(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "fp_integration_sync_logs"
    __table_args__ = (
        Index("ix_fp_int_sync_biz_int", "business_id", "integration_id"),
    )

    integration_id: Mapped[uuid.UUID] = fk("fp_integrations.id", ondelete="CASCADE")
    provider: Mapped[str] = mapped_column(String(40))
    action: Mapped[str] = mapped_column(String(24), default="SYNC")  # HEALTH_CHECK | SYNC | WEBHOOK | EXPORT
    status: Mapped[str] = mapped_column(String(24), default="SUCCESS")  # SUCCESS | AWAITING_CREDENTIALS | ERROR
    records_synced: Mapped[int] = mapped_column(Integer, default=0)
    latency_ms: Mapped[int] = mapped_column(Integer, default=0)
    message: Mapped[str] = mapped_column(Text, default="")
    metadata_json: Mapped[dict] = mapped_column(JSON, default=dict)


class FpStoredDocument(Base, IdMixin, TimestampMixin, SoftDeleteMixin, TenantMixin):
    __tablename__ = "fp_stored_documents"
    __table_args__ = (
        Index("ix_fp_stored_docs_biz", "business_id", "created_at"),
    )

    integration_id: Mapped[uuid.UUID | None] = fk("fp_integrations.id", nullable=True, ondelete="SET NULL")
    filename: Mapped[str] = mapped_column(String(255))
    content_type: Mapped[str] = mapped_column(String(120), default="application/octet-stream")
    size_bytes: Mapped[int] = mapped_column(Integer, default=0)
    bucket: Mapped[str] = mapped_column(String(120), default="aqivo-automate")
    storage_key: Mapped[str] = mapped_column(String(300))
    checksum: Mapped[str] = mapped_column(String(64), default="")
    payload_b64: Mapped[str] = mapped_column(Text, default="")
    uploaded_by_id: Mapped[uuid.UUID | None] = fk("users.id", nullable=True, ondelete="SET NULL")


class FpCustomerOrder(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "fp_customer_orders"
    __table_args__ = (
        UniqueConstraint("business_id", "order_number", name="uq_fp_orders_biz_num"),
    )

    order_number: Mapped[str] = mapped_column(String(64))
    customer_name: Mapped[str] = mapped_column(String(140))
    customer_email: Mapped[str] = mapped_column(String(200))
    order_date: Mapped[date] = mapped_column(Date)
    delivered_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    currency: Mapped[str] = mapped_column(String(8), default="USD")
    total_amount: Mapped[Decimal] = mapped_column(Numeric(18, 4))
    status: Mapped[str] = mapped_column(String(32), default="DELIVERED")  # PROCESSING | SHIPPED | DELIVERED | CANCELLED | REFUNDED
    items: Mapped[list] = mapped_column(JSON, default=list)


class FpRefundPolicy(Base, IdMixin, TimestampMixin, SoftDeleteMixin, TenantMixin):
    __tablename__ = "fp_refund_policies"

    name: Mapped[str] = mapped_column(String(120))
    version: Mapped[int] = mapped_column(Integer, default=1)
    return_window_days: Mapped[int] = mapped_column(Integer, default=30)
    max_auto_refund_amount: Mapped[Decimal] = mapped_column(Numeric(18, 4), default=Decimal("10000.00"))
    require_approval_above: Mapped[Decimal] = mapped_column(Numeric(18, 4), default=Decimal("5000.00"))
    escalate_above: Mapped[Decimal] = mapped_column(Numeric(18, 4), default=Decimal("25000.00"))
    escalation_role: Mapped[str] = mapped_column(String(32), default="FINANCE_ADMIN")
    min_ai_confidence: Mapped[Decimal] = mapped_column(Numeric(5, 4), default=Decimal("0.8500"))
    auto_resolve_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    allowed_categories: Mapped[list] = mapped_column(JSON, default=lambda: ["REFUND_REQUEST", "DAMAGED_PRODUCT", "MISSING_ITEM", "LATE_DELIVERY"])
    notes: Mapped[str] = mapped_column(Text, default="")
    created_by_id: Mapped[uuid.UUID | None] = fk("users.id", nullable=True, ondelete="SET NULL")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class FpCustomerCase(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "fp_customer_cases"
    __table_args__ = (
        Index("ix_fp_cases_biz_status", "business_id", "status"),
    )

    case_number: Mapped[str] = mapped_column(String(40))
    source_channel: Mapped[str] = mapped_column(String(32), default="EMAIL")  # EMAIL | GMAIL | OUTLOOK | MANUAL
    customer_name: Mapped[str] = mapped_column(String(140), default="")
    customer_email: Mapped[str] = mapped_column(String(200))
    subject: Mapped[str] = mapped_column(String(255))
    category: Mapped[str] = mapped_column(String(40), default="OTHER")
    detected_issues: Mapped[list] = mapped_column(JSON, default=list)
    priority: Mapped[str] = mapped_column(String(16), default="MEDIUM")  # LOW | MEDIUM | HIGH | URGENT
    status: Mapped[str] = mapped_column(String(32), default="NEW")  # NEW | CLASSIFIED | AWAITING_APPROVAL | APPROVED | RESOLVED | REJECTED | ESCALATED
    matched_order_id: Mapped[uuid.UUID | None] = fk("fp_customer_orders.id", nullable=True, ondelete="SET NULL")
    extracted_data: Mapped[dict] = mapped_column(JSON, default=dict)
    policy_evaluation: Mapped[dict] = mapped_column(JSON, default=dict)
    suggested_resolution: Mapped[str] = mapped_column(String(64), default="HUMAN_REVIEW")
    suggested_refund_amount: Mapped[Decimal] = mapped_column(Numeric(18, 4), default=Decimal("0"))
    suggested_reply: Mapped[str] = mapped_column(Text, default="")
    final_reply: Mapped[str | None] = mapped_column(Text, nullable=True)
    confidence_score: Mapped[Decimal] = mapped_column(Numeric(5, 4), default=Decimal("0"))
    processing_ms: Mapped[int] = mapped_column(Integer, default=0)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class FpCaseMessage(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "fp_case_messages"
    __table_args__ = (
        UniqueConstraint("business_id", "external_message_id", name="uq_fp_case_msg_ext_id"),
    )

    case_id: Mapped[uuid.UUID] = fk("fp_customer_cases.id", ondelete="CASCADE")
    external_message_id: Mapped[str | None] = mapped_column(String(160), nullable=True)
    direction: Mapped[str] = mapped_column(String(16), default="INBOUND")  # INBOUND | OUTBOUND | INTERNAL_NOTE
    sender: Mapped[str] = mapped_column(String(200))
    body: Mapped[str] = mapped_column(Text)
    sent_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class FpCaseAttachment(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "fp_case_attachments"

    case_id: Mapped[uuid.UUID] = fk("fp_customer_cases.id", ondelete="CASCADE")
    filename: Mapped[str] = mapped_column(String(255))
    content_type: Mapped[str] = mapped_column(String(100), default="application/octet-stream")
    size_bytes: Mapped[int] = mapped_column(Integer, default=0)
    storage_key: Mapped[str] = mapped_column(String(300), default="")
    extracted_text: Mapped[str] = mapped_column(Text, default="")


class FpSupplier(Base, IdMixin, TimestampMixin, SoftDeleteMixin, TenantMixin):
    __tablename__ = "fp_suppliers"
    __table_args__ = (
        Index("ix_fp_suppliers_biz_name", "business_id", "name"),
    )

    name: Mapped[str] = mapped_column(String(160))
    tax_id: Mapped[str] = mapped_column(String(64), default="")
    email: Mapped[str] = mapped_column(String(200), default="")
    currency: Mapped[str] = mapped_column(String(8), default="KES")
    verification_status: Mapped[str] = mapped_column(String(24), default="UNVERIFIED")  # UNVERIFIED | VERIFIED | FLAGGED
    verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    verified_by_id: Mapped[uuid.UUID | None] = fk("users.id", nullable=True, ondelete="SET NULL")
    payment_terms_days: Mapped[int] = mapped_column(Integer, default=30)
    notes: Mapped[str] = mapped_column(Text, default="")


class FpPurchaseOrder(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "fp_purchase_orders"
    __table_args__ = (
        UniqueConstraint("business_id", "po_number", name="uq_fp_po_biz_num"),
    )

    po_number: Mapped[str] = mapped_column(String(64))
    supplier_id: Mapped[uuid.UUID | None] = fk("fp_suppliers.id", nullable=True, ondelete="SET NULL")
    supplier_name: Mapped[str] = mapped_column(String(160))
    currency: Mapped[str] = mapped_column(String(8), default="KES")
    total_amount: Mapped[Decimal] = mapped_column(Numeric(18, 4))
    tolerance_pct: Mapped[Decimal] = mapped_column(Numeric(5, 2), default=Decimal("2.00"))
    version: Mapped[int] = mapped_column(Integer, default=1)
    verified: Mapped[bool] = mapped_column(Boolean, default=True)
    status: Mapped[str] = mapped_column(String(24), default="OPEN")  # OPEN | PARTIAL | MATCHED | CLOSED


class FpKnowledgeDocument(Base, IdMixin, TimestampMixin, SoftDeleteMixin, TenantMixin):
    __tablename__ = "fp_knowledge_documents"
    __table_args__ = (
        Index("ix_fp_kdocs_biz_title", "business_id", "title"),
    )

    title: Mapped[str] = mapped_column(String(180))
    doc_type: Mapped[str] = mapped_column(String(32), default="SOP")  # POLICY | SOP | CONTRACT | PRICE_LIST | FAQ | OTHER
    version: Mapped[int] = mapped_column(Integer, default=1)
    content_text: Mapped[str] = mapped_column(Text, default="")
    source_uri: Mapped[str] = mapped_column(String(300), default="")
    checksum: Mapped[str] = mapped_column(String(64), default="")
    is_verified: Mapped[bool] = mapped_column(Boolean, default=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    metadata_json: Mapped[dict] = mapped_column(JSON, default=dict)
    created_by_id: Mapped[uuid.UUID | None] = fk("users.id", nullable=True, ondelete="SET NULL")


class FpPurchaseOrderItem(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "fp_purchase_order_items"

    purchase_order_id: Mapped[uuid.UUID] = fk("fp_purchase_orders.id", ondelete="CASCADE")
    description: Mapped[str] = mapped_column(String(255))
    quantity: Mapped[Decimal] = mapped_column(Numeric(14, 4))
    unit_price: Mapped[Decimal] = mapped_column(Numeric(18, 4))
    line_total: Mapped[Decimal] = mapped_column(Numeric(18, 4))


class FpSupplierInvoice(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "fp_supplier_invoices"
    __table_args__ = (
        Index("ix_fp_invoices_biz_status", "business_id", "status"),
        Index("ix_fp_invoices_biz_num", "business_id", "invoice_number"),
    )

    supplier_id: Mapped[uuid.UUID | None] = fk("fp_suppliers.id", nullable=True, ondelete="SET NULL")
    purchase_order_id: Mapped[uuid.UUID | None] = fk("fp_purchase_orders.id", nullable=True, ondelete="SET NULL")
    supplier_name: Mapped[str] = mapped_column(String(160), default="")
    supplier_tax_id: Mapped[str] = mapped_column(String(64), default="")
    invoice_number: Mapped[str] = mapped_column(String(80), default="")
    po_number: Mapped[str] = mapped_column(String(64), default="")
    invoice_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    due_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    currency: Mapped[str] = mapped_column(String(8), default="USD")
    subtotal: Mapped[Decimal] = mapped_column(Numeric(18, 4), default=Decimal("0"))
    vat_rate: Mapped[Decimal] = mapped_column(Numeric(6, 4), default=Decimal("0"))
    vat_amount: Mapped[Decimal] = mapped_column(Numeric(18, 4), default=Decimal("0"))
    total_amount: Mapped[Decimal] = mapped_column(Numeric(18, 4), default=Decimal("0"))
    confidence_score: Mapped[Decimal] = mapped_column(Numeric(5, 4), default=Decimal("0"))
    is_duplicate: Mapped[bool] = mapped_column(Boolean, default=False)
    has_discrepancy: Mapped[bool] = mapped_column(Boolean, default=False)
    validation_warnings: Mapped[list] = mapped_column(JSON, default=list)
    matching_result: Mapped[dict] = mapped_column(JSON, default=dict)
    status: Mapped[str] = mapped_column(String(32), default="INGESTED")  # INGESTED | EXTRACTED | AWAITING_APPROVAL | APPROVED | REJECTED | SYNCED
    processing_ms: Mapped[int] = mapped_column(Integer, default=0)


class FpInvoiceLineItem(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "fp_invoice_line_items"

    invoice_id: Mapped[uuid.UUID] = fk("fp_supplier_invoices.id", ondelete="CASCADE")
    description: Mapped[str] = mapped_column(String(255))
    quantity: Mapped[Decimal] = mapped_column(Numeric(14, 4), default=Decimal("1"))
    unit_price: Mapped[Decimal] = mapped_column(Numeric(18, 4), default=Decimal("0"))
    line_total: Mapped[Decimal] = mapped_column(Numeric(18, 4), default=Decimal("0"))


class FpInvoiceAttachment(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "fp_invoice_attachments"

    invoice_id: Mapped[uuid.UUID] = fk("fp_supplier_invoices.id", ondelete="CASCADE")
    filename: Mapped[str] = mapped_column(String(255))
    content_type: Mapped[str] = mapped_column(String(100), default="application/pdf")
    size_bytes: Mapped[int] = mapped_column(Integer, default=0)
    storage_key: Mapped[str] = mapped_column(String(300), default="")
    extracted_text: Mapped[str] = mapped_column(Text, default="")


class FpApproval(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "fp_approvals"
    __table_args__ = (
        Index("ix_fp_approvals_biz_status", "business_id", "status"),
    )

    entity_type: Mapped[str] = mapped_column(String(32))  # CUSTOMER_CASE | REFUND | SUPPLIER_INVOICE | ESCALATION
    entity_id: Mapped[uuid.UUID] = mapped_column(index=True)
    priority: Mapped[str] = mapped_column(String(16), default="MEDIUM")
    assigned_to_id: Mapped[uuid.UUID | None] = fk("users.id", nullable=True, ondelete="SET NULL")
    reason: Mapped[str] = mapped_column(String(255))
    ai_recommendation: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(24), default="PENDING")  # PENDING | APPROVED | REJECTED | ESCALATED | INFO_REQUESTED
    decided_by_id: Mapped[uuid.UUID | None] = fk("users.id", nullable=True, ondelete="SET NULL")
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    comments: Mapped[str] = mapped_column(Text, default="")


class FpAiConfig(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "fp_ai_configs"
    __table_args__ = (
        UniqueConstraint("business_id", name="uq_fp_ai_config_biz"),
    )

    provider: Mapped[str] = mapped_column(String(24), default="OPENAI")  # OPENAI | ANTHROPIC | GROQ
    model_name: Mapped[str] = mapped_column(String(80), default="gpt-4o-mini")
    fallback_provider: Mapped[str | None] = mapped_column(String(24), nullable=True)
    prompt_version: Mapped[str] = mapped_column(String(24), default="v1.0")
    auto_resolve_confidence: Mapped[Decimal] = mapped_column(Numeric(5, 4), default=Decimal("0.8500"))
    temperature: Mapped[Decimal] = mapped_column(Numeric(3, 2), default=Decimal("0.10"))
    max_tokens: Mapped[int] = mapped_column(Integer, default=1024)
    task_routing: Mapped[dict] = mapped_column(JSON, default=dict)
    api_key_encrypted: Mapped[str] = mapped_column(Text, default="")


class FpAiExecutionLog(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "fp_ai_execution_logs"
    __table_args__ = (
        Index("ix_fp_ai_logs_biz_created", "business_id", "created_at"),
    )

    task_type: Mapped[str] = mapped_column(String(40))  # CASE_CLASSIFY | INVOICE_EXTRACT | REPLY_DRAFT
    entity_type: Mapped[str] = mapped_column(String(32))
    entity_id: Mapped[uuid.UUID | None] = mapped_column(nullable=True)
    provider: Mapped[str] = mapped_column(String(24))
    model_name: Mapped[str] = mapped_column(String(80))
    prompt_version: Mapped[str] = mapped_column(String(24), default="v1.0")
    latency_ms: Mapped[int] = mapped_column(Integer, default=0)
    prompt_tokens: Mapped[int] = mapped_column(Integer, default=0)
    completion_tokens: Mapped[int] = mapped_column(Integer, default=0)
    cost_usd: Mapped[Decimal] = mapped_column(Numeric(12, 6), default=Decimal("0"))
    confidence_score: Mapped[Decimal] = mapped_column(Numeric(5, 4), default=Decimal("0"))
    validation_passed: Mapped[bool] = mapped_column(Boolean, default=True)
    output_payload: Mapped[dict] = mapped_column(JSON, default=dict)
    grounding_sources: Mapped[dict] = mapped_column(JSON, default=dict)


class FpWorkflowDefinition(Base, IdMixin, TimestampMixin, SoftDeleteMixin, TenantMixin):
    __tablename__ = "fp_workflow_definitions"

    name: Mapped[str] = mapped_column(String(120))
    trigger_type: Mapped[str] = mapped_column(String(40))  # EMAIL_RECEIVED | INVOICE_UPLOADED
    conditions: Mapped[dict] = mapped_column(JSON, default=dict)
    actions: Mapped[list] = mapped_column(JSON, default=list)
    requires_approval: Mapped[bool] = mapped_column(Boolean, default=True)
    retry_limit: Mapped[int] = mapped_column(Integer, default=3)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class FpWorkflowExecution(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "fp_workflow_executions"

    workflow_id: Mapped[uuid.UUID | None] = fk("fp_workflow_definitions.id", nullable=True, ondelete="SET NULL")
    trigger_type: Mapped[str] = mapped_column(String(40))
    entity_type: Mapped[str] = mapped_column(String(32))
    entity_id: Mapped[uuid.UUID] = mapped_column(index=True)
    status: Mapped[str] = mapped_column(String(24), default="COMPLETED")  # PENDING | RUNNING | COMPLETED | FAILED
    steps_log: Mapped[list] = mapped_column(JSON, default=list)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)


class FpOutboxEvent(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "fp_outbox_events"

    event_type: Mapped[str] = mapped_column(String(64))  # EMAIL_SEND | ACCOUNTING_SYNC | WEBHOOK_DISPATCH
    entity_type: Mapped[str] = mapped_column(String(32))
    entity_id: Mapped[uuid.UUID] = mapped_column(index=True)
    payload: Mapped[dict] = mapped_column(JSON, default=dict)
    status: Mapped[str] = mapped_column(String(20), default="PENDING")  # PENDING | DISPATCHED | FAILED | DEAD_LETTER
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    max_attempts: Mapped[int] = mapped_column(Integer, default=5)
    next_retry_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    processed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_error: Mapped[str | None] = mapped_column(Text, nullable=True)
    idempotency_key: Mapped[str | None] = mapped_column(String(128), nullable=True)


class FpIdempotencyRecord(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "fp_idempotency_records"
    __table_args__ = (
        UniqueConstraint("business_id", "idempotency_key", name="uq_fp_idemp_biz_key"),
    )

    idempotency_key: Mapped[str] = mapped_column(String(128))
    endpoint: Mapped[str] = mapped_column(String(120))
    response_payload: Mapped[dict] = mapped_column(JSON, default=dict)


class FpUsageMeterRecord(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "fp_usage_meter_records"
    __table_args__ = (
        UniqueConstraint("business_id", "action_id", name="uq_fp_usage_biz_action"),
        Index("ix_fp_usage_biz_recorded", "business_id", "recorded_at"),
    )

    action_id: Mapped[str] = mapped_column(String(128))
    action_type: Mapped[str] = mapped_column(String(40))  # AI_CASE_CLASSIFY | AI_INVOICE_EXTRACT | WORKFLOW_EXECUTE
    workflow_id: Mapped[uuid.UUID | None] = fk("fp_workflow_definitions.id", nullable=True, ondelete="SET NULL")
    entity_type: Mapped[str] = mapped_column(String(40), default="")
    entity_id: Mapped[uuid.UUID | None] = mapped_column(nullable=True)
    provider: Mapped[str] = mapped_column(String(32), default="SYSTEM")
    model_name: Mapped[str] = mapped_column(String(80), default="")
    input_tokens: Mapped[int] = mapped_column(Integer, default=0)
    output_tokens: Mapped[int] = mapped_column(Integer, default=0)
    execution_status: Mapped[str] = mapped_column(String(24), default="SUCCESS")
    cost_amount: Mapped[Decimal] = mapped_column(Numeric(14, 6), default=Decimal("0"))
    currency: Mapped[str] = mapped_column(String(8), default="KES")
    recorded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class FpBillingSubscription(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "fp_billing_subscriptions"
    __table_args__ = (
        UniqueConstraint("business_id", name="uq_fp_sub_biz"),
    )

    plan_tier: Mapped[str] = mapped_column(String(32), default="Growth")
    status: Mapped[str] = mapped_column(String(24), default="ACTIVE")
    currency: Mapped[str] = mapped_column(String(8), default="KES")
    monthly_price: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("15000.00"))
    ai_actions_limit: Mapped[int] = mapped_column(Integer, default=500)
    workflow_runs_limit: Mapped[int] = mapped_column(Integer, default=1000)
    monthly_spend_cap: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("50000.00"))
    current_period_start: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    current_period_end: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class FpBillingEvent(Base, IdMixin, TimestampMixin, TenantMixin):
    __tablename__ = "fp_billing_events"
    __table_args__ = (
        Index("ix_fp_billing_events_biz", "business_id", "created_at"),
    )

    event_type: Mapped[str] = mapped_column(String(40))  # PLAN_ACTIVATED | PLAN_UPGRADED | LIMIT_WARNING | INVOICE_PAID
    description: Mapped[str] = mapped_column(String(255))
    amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0"))
    currency: Mapped[str] = mapped_column(String(8), default="KES")
    status: Mapped[str] = mapped_column(String(24), default="RECORDED")
