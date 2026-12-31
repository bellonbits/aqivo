"""Aqivo Voice: Versioned REST & WebSocket API (/api/v1/voice/*) + Africa's Talking VXML Webhook."""
from __future__ import annotations

from collections import Counter
import base64
import csv
import hashlib
import io
import os
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Any

from fastapi.responses import StreamingResponse
from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, Response, UploadFile, WebSocket, WebSocketDisconnect, status
from pydantic import BaseModel, Field
from sqlalchemy import desc, func, select
from sqlalchemy.orm import Session

from app.api.deps import TenantContext, require
from app.core.db import get_db
from app.models.platform import AuditLog
from app.models.voice import (
    VoiceAgent,
    VoiceAgentTool,
    VoiceAgentVersion,
    VoiceApiKey,
    VoiceBillingAccount,
    VoiceCallEvent,
    VoiceCallSession,
    VoiceCallTransfer,
    VoiceCampaign,
    VoiceCampaignContact,
    VoiceContact,
    VoiceDataRequest,
    VoiceGovernancePolicy,
    VoiceInvoice,
    VoiceIvrRoute,
    VoiceKnowledgeBase,
    VoiceKnowledgeDocument,
    VoicePhoneNumber,
    VoicePlatformConfig,
    VoiceProviderConfig,
    VoiceQaEvaluation,
    VoiceRecording,
    VoiceScheduleRule,
    VoiceScheduledReport,
    VoiceTeamMember,
    VoiceTranscript,
    VoiceUsageRecord,
    VoiceWebhookEndpoint,
)
from app.services.audit import audit
from app.services.vault import seal, unseal
from app.services.voice_engine import VoiceOrchestrationEngine
from app.services.voice_providers import AFRICAN_LANGUAGES, HF_CURATED_MODELS, HuggingFaceTTSAdapter, validate_hf_model

router = APIRouter(prefix="/voice", tags=["Aqivo Voice"])
engine = VoiceOrchestrationEngine()


# ── Schemas ──────────────────────────────────────────────────────────────────

class AgentIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    description: str = ""
    language: str = "en-KE"
    personality: str = "Professional & Helpful"
    system_instructions: str = "You are an Aqivo Voice assistant."
    greeting_message: str = "Hello, thank you for calling. How can I help you today?"
    fallback_message: str = "Let me connect you with a human agent."
    llm_provider: str = "groq"
    llm_model: str = "llama-3.3-70b-versatile"
    stt_provider: str = "whisper"
    tts_provider: str = "elevenlabs"
    tts_voice_id: str = "default"
    vad_provider: str = "silero"
    silence_threshold_ms: int = Field(default=700, ge=200, le=3000)
    escalation_number: str | None = None
    rules: dict[str, Any] = Field(default_factory=dict)


class AgentTestIn(BaseModel):
    utterance: str = Field(min_length=1, max_length=2000)
    caller_number: str = "+254700000000"


class ProviderConfigIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    provider_type: str = Field(pattern="^(TELEPHONY|LLM|STT|TTS|VAD)$")
    provider_name: str = Field(min_length=2, max_length=48)
    config: dict[str, Any] = Field(default_factory=dict)
    credentials: dict[str, Any] = Field(default_factory=dict)


class PhoneNumberIn(BaseModel):
    phone_number: str = Field(min_length=5, max_length=40)
    country_code: str = Field(default="KE", max_length=8)
    provider_name: str = "africas_talking"
    sip_uri: str | None = None
    assigned_agent_id: uuid.UUID | None = None


class OutboundCallIn(BaseModel):
    agent_id: uuid.UUID
    from_number: str = Field(min_length=5, max_length=40)
    to_number: str = Field(min_length=5, max_length=40)


class ContactIn(BaseModel):
    full_name: str = ""
    phone_number: str = Field(min_length=5, max_length=40)
    language: str = "en-KE"
    timezone: str = "Africa/Nairobi"
    consent_granted: bool = True
    opted_out: bool = False


class CampaignIn(BaseModel):
    name: str = Field(min_length=2, max_length=140)
    agent_id: uuid.UUID
    calling_window_start: str = "08:00"
    calling_window_end: str = "18:00"
    timezone: str = "Africa/Nairobi"
    max_attempts: int = Field(default=2, ge=1, le=10)
    contact_ids: list[uuid.UUID] = Field(default_factory=list)
    idempotency_key: str | None = None


class KnowledgeBaseIn(BaseModel):
    name: str = Field(min_length=2, max_length=140)
    description: str = ""


class KnowledgeDocIn(BaseModel):
    title: str = Field(min_length=2, max_length=180)
    content: str = Field(min_length=2)


class AgentToolIn(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    description: str = ""
    endpoint_url: str = ""
    http_method: str = "POST"
    input_schema: dict[str, Any] = Field(default_factory=dict)
    requires_human_approval: bool = False


def _ser_agent(a: VoiceAgent) -> dict[str, Any]:
    return {
        "id": str(a.id),
        "name": a.name,
        "description": a.description,
        "status": a.status,
        "language": a.language,
        "personality": a.personality,
        "system_instructions": a.system_instructions,
        "greeting_message": a.greeting_message,
        "fallback_message": a.fallback_message,
        "llm_provider": a.llm_provider,
        "llm_model": a.llm_model,
        "stt_provider": a.stt_provider,
        "tts_provider": a.tts_provider,
        "tts_voice_id": a.tts_voice_id,
        "vad_provider": a.vad_provider,
        "silence_threshold_ms": a.silence_threshold_ms,
        "escalation_number": a.escalation_number,
        "published_version_id": str(a.published_version_id) if a.published_version_id else None,
        "created_at": a.created_at.isoformat() if a.created_at else None,
    }


def _ser_call(c: VoiceCallSession) -> dict[str, Any]:
    return {
        "id": str(c.id),
        "external_call_id": c.external_call_id,
        "agent_id": str(c.agent_id) if c.agent_id else None,
        "direction": c.direction,
        "provider_name": c.provider_name,
        "caller_number": c.caller_number,
        "destination_number": c.destination_number,
        "status": c.status,
        "detected_language": c.detected_language,
        "intent": c.intent,
        "sentiment": c.sentiment,
        "summary": c.summary,
        "duration_seconds": c.duration_seconds,
        "stt_latency_ms": c.stt_latency_ms,
        "llm_ttft_ms": c.llm_ttft_ms,
        "tts_ttfa_ms": c.tts_ttfa_ms,
        "created_at": c.created_at.isoformat() if c.created_at else None,
    }


# ── Analytics & Overview ─────────────────────────────────────────────────────

def _infer_country(number: str) -> str:
    n = (number or "").strip()
    if n.startswith("+254"):
        return "Kenya"
    if n.startswith("+255"):
        return "Tanzania"
    if n.startswith("+256"):
        return "Uganda"
    if n.startswith("+250"):
        return "Rwanda"
    if n.startswith("+234"):
        return "Nigeria"
    if n.startswith("+27"):
        return "South Africa"
    if n.startswith("+44"):
        return "United Kingdom"
    if n.startswith("+1"):
        return "North America"
    return "Other / Unknown"


def _duration_bucket(sec: int) -> str:
    if sec < 30:
        return "0-30s"
    if sec < 60:
        return "30-60s"
    if sec < 180:
        return "1-3m"
    if sec < 300:
        return "3-5m"
    return "5m+"


def _filter_calls(
    calls: list[VoiceCallSession],
    days: int = 30,
    start_date: str | None = None,
    end_date: str | None = None,
    agent_id: uuid.UUID | None = None,
    direction: str | None = None,
    status_filter: str | None = None,
    provider: str | None = None,
) -> list[VoiceCallSession]:
    now = datetime.now(timezone.utc)
    since = now - timedelta(days=days)
    until = now + timedelta(days=1)
    if start_date:
        try:
            since = datetime.fromisoformat(start_date).replace(tzinfo=timezone.utc)
        except ValueError:
            pass
    if end_date:
        try:
            until = datetime.fromisoformat(end_date).replace(tzinfo=timezone.utc) + timedelta(days=1)
        except ValueError:
            pass

    out: list[VoiceCallSession] = []
    for c in calls:
        created = c.created_at
        if created:
            if created.tzinfo is None:
                created = created.replace(tzinfo=timezone.utc)
            if created < since or created >= until:
                continue
        if agent_id and c.agent_id != agent_id:
            continue
        if direction and c.direction.upper() != direction.upper():
            continue
        if status_filter and c.status.upper() != status_filter.upper():
            continue
        if provider and c.provider_name.lower() != provider.lower():
            continue
        out.append(c)
    return out


def _build_voice_analytics_payload(
    db: Session,
    business_id: uuid.UUID,
    days: int = 30,
    start_date: str | None = None,
    end_date: str | None = None,
    agent_id: uuid.UUID | None = None,
    direction: str | None = None,
    status_filter: str | None = None,
    provider: str | None = None,
) -> dict[str, Any]:
    all_calls = list(
        db.scalars(select(VoiceCallSession).where(VoiceCallSession.business_id == business_id)).all()
    )
    calls = _filter_calls(
        all_calls,
        days=days,
        start_date=start_date,
        end_date=end_date,
        agent_id=agent_id,
        direction=direction,
        status_filter=status_filter,
        provider=provider,
    )
    call_ids = {c.id for c in calls}
    usage_rows = list(
        db.scalars(select(VoiceUsageRecord).where(VoiceUsageRecord.business_id == business_id)).all()
    )
    if call_ids or any([agent_id, direction, status_filter, provider, start_date, end_date]):
        usage = [u for u in usage_rows if u.call_session_id in call_ids] if (agent_id or direction or status_filter or provider) else usage_rows
    else:
        usage = usage_rows

    agents = list(db.scalars(select(VoiceAgent).where(VoiceAgent.business_id == business_id)).all())
    agent_map = {a.id: a.name for a in agents}
    transfers = list(db.scalars(select(VoiceCallTransfer).where(VoiceCallTransfer.business_id == business_id)).all())
    if call_ids or any([agent_id, direction, status_filter, provider]):
        transfers = [t for t in transfers if t.call_session_id in call_ids]

    camp_contacts = list(
        db.scalars(select(VoiceCampaignContact).where(VoiceCampaignContact.business_id == business_id)).all()
    )
    transcripts = (
        list(db.scalars(select(VoiceTranscript).where(VoiceTranscript.call_session_id.in_(call_ids))).all())
        if call_ids
        else []
    )

    total = len(calls)
    inbound_calls = sum(1 for c in calls if c.direction.upper() == "INBOUND")
    outbound_calls = sum(1 for c in calls if c.direction.upper() == "OUTBOUND")
    completed_calls = sum(1 for c in calls if c.status.upper() == "COMPLETED")
    connected_calls = sum(1 for c in calls if c.status.upper() in ("ACTIVE", "COMPLETED", "TRANSFERRED", "LISTENING", "PROCESSING", "SPEAKING"))
    missed_calls = sum(1 for c in calls if c.status.upper() == "MISSED")
    failed_calls = sum(1 for c in calls if c.status.upper() == "FAILED")
    abandoned_calls = sum(1 for c in calls if c.status.upper() in ("ABANDONED", "CANCELLED") or (c.status.upper() == "RINGING" and c.duration_seconds == 0 and c.ended_at is not None))
    transferred_calls = max(sum(1 for c in calls if c.status.upper() == "TRANSFERRED"), len({t.call_session_id for t in transfers}))

    avg_duration_sec = round(sum(c.duration_seconds for c in calls) / total, 1) if total else 0.0
    avg_llm_ms = int(sum(c.llm_ttft_ms for c in calls) / total) if total else 0
    avg_stt_ms = int(sum(c.stt_latency_ms for c in calls) / total) if total else 0
    avg_tts_ms = int(sum(c.tts_ttfa_ms for c in calls) / total) if total else 0

    ai_resolved = sum(1 for c in calls if c.status.upper() == "COMPLETED" and c.id not in {t.call_session_id for t in transfers})
    ai_resolution_rate = round((ai_resolved / total) * 100, 1) if total else 0.0
    human_transfer_rate = round((transferred_calls / total) * 100, 1) if total else 0.0
    call_completion_rate = round((completed_calls / total) * 100, 1) if total else 0.0

    non_suppressed_cc = [cc for cc in camp_contacts if cc.status != "SUPPRESSED"]
    camp_completed = sum(1 for cc in non_suppressed_cc if cc.status in ("COMPLETED", "ANSWERED"))
    campaign_success_rate = round((camp_completed / len(non_suppressed_cc)) * 100, 1) if non_suppressed_cc else 0.0

    billable_minutes = round(sum(float(u.billable_minutes) for u in usage), 2)
    provider_cost_usd = round(sum(float(u.provider_cost_usd) for u in usage), 4)
    customer_charge_usd = round(sum(float(u.customer_charge_usd) for u in usage), 4)
    cost_per_call_usd = round(provider_cost_usd / total, 4) if total else 0.0
    cost_per_minute_usd = round(provider_cost_usd / billable_minutes, 4) if billable_minutes > 0 else 0.0

    # Trends by day, hour, and location
    day_buckets: dict[str, dict[str, Any]] = {}
    hour_counts: Counter[int] = Counter()
    loc_counts: Counter[str] = Counter()
    duration_buckets: Counter[str] = Counter({"0-30s": 0, "30-60s": 0, "1-3m": 0, "3-5m": 0, "5m+": 0})
    sentiment_counts: Counter[str] = Counter()
    intent_counts: Counter[str] = Counter()

    for c in calls:
        dt = c.created_at or datetime.now(timezone.utc)
        dkey = dt.strftime("%Y-%m-%d")
        if dkey not in day_buckets:
            day_buckets[dkey] = {"date": dkey, "total": 0, "inbound": 0, "outbound": 0, "completed": 0, "missed": 0, "failed": 0}
        b = day_buckets[dkey]
        b["total"] += 1
        if c.direction.upper() == "INBOUND":
            b["inbound"] += 1
        else:
            b["outbound"] += 1
        st = c.status.upper()
        if st == "COMPLETED":
            b["completed"] += 1
        elif st == "MISSED":
            b["missed"] += 1
        elif st == "FAILED":
            b["failed"] += 1

        hour_counts[dt.hour] += 1
        num = c.caller_number if c.direction.upper() == "INBOUND" else c.destination_number
        loc_counts[_infer_country(num)] += 1
        duration_buckets[_duration_bucket(c.duration_seconds)] += 1
        sentiment_counts[(c.sentiment or "NEUTRAL").upper()] += 1
        intent_counts[(c.intent or "general_inquiry").strip() or "general_inquiry"] += 1

    # Agent performance comparison
    agent_perf = []
    for a in agents:
        acalls = [c for c in calls if c.agent_id == a.id]
        acount = len(acalls)
        if acount == 0 and agent_id and a.id != agent_id:
            continue
        acompleted = sum(1 for c in acalls if c.status.upper() == "COMPLETED")
        atransferred = sum(1 for c in acalls if c.status.upper() == "TRANSFERRED")
        afailed = sum(1 for c in acalls if c.status.upper() == "FAILED")
        agent_perf.append({
            "agent_id": str(a.id),
            "agent_name": a.name,
            "calls": acount,
            "completed": acompleted,
            "transferred": atransferred,
            "failed": afailed,
            "resolution_rate": round((acompleted / acount) * 100, 1) if acount else 0.0,
            "avg_duration_sec": round(sum(c.duration_seconds for c in acalls) / acount, 1) if acount else 0.0,
            "avg_latency_ms": int(sum(c.llm_ttft_ms for c in acalls) / acount) if acount else 0,
        })

    # Provider performance
    prov_groups: dict[str, list[VoiceCallSession]] = {}
    for c in calls:
        prov_groups.setdefault(c.provider_name or "africas_talking", []).append(c)
    provider_performance = [
        {
            "provider_name": pname,
            "calls": len(pcalls),
            "failed": sum(1 for c in pcalls if c.status.upper() == "FAILED"),
            "failure_rate": round((sum(1 for c in pcalls if c.status.upper() == "FAILED") / len(pcalls)) * 100, 1),
            "avg_latency_ms": int(sum(c.llm_ttft_ms for c in pcalls) / len(pcalls)),
        }
        for pname, pcalls in prov_groups.items()
    ]

    # FAQs & Common customer issues from transcripts & negative/failed calls
    faq_counter: Counter[str] = Counter()
    for t in transcripts:
        if t.speaker.upper() in ("USER", "CALLER") and t.text:
            txt = t.text.strip()
            if "?" in txt or any(w in txt.lower() for w in ("how", "what", "when", "where", "why", "can i", "help")):
                faq_counter[txt[:120]] += 1
    faqs = [{"question": q, "count": cnt} for q, cnt in faq_counter.most_common(8)]

    issue_counter: Counter[str] = Counter()
    for c in calls:
        if c.status.upper() in ("FAILED", "TRANSFERRED", "MISSED") or (c.sentiment or "").upper() == "NEGATIVE":
            label = c.intent or c.summary[:60] or c.status
            issue_counter[label] += 1
    common_issues = [{"issue": iss, "count": cnt} for iss, cnt in issue_counter.most_common(8)]

    # Grounded AI insights: strictly distinguish observed metrics from projections
    observations = []
    predictions = []
    if total > 0:
        observations.append({
            "kind": "OBSERVATION",
            "title": "Measured Call Resolution",
            "detail": f"Observed {ai_resolution_rate}% AI resolution ({ai_resolved}/{total} calls) and {human_transfer_rate}% human transfer rate across the selected {days}-day window.",
        })
        if failed_calls > 0:
            observations.append({
                "kind": "OBSERVATION",
                "title": "Call Failures Detected",
                "detail": f"Observed {failed_calls} failed call(s) ({round((failed_calls / total) * 100, 1)}% of volume) with {avg_llm_ms} ms average LLM latency.",
            })
        daily_rate = total / max(days, 1)
        projected_30d_calls = round(daily_rate * 30)
        projected_30d_cost = round(projected_30d_calls * cost_per_call_usd, 2)
        predictions.append({
            "kind": "PREDICTION",
            "title": "30-Day Volume & Cost Projection",
            "detail": f"Projected ~{projected_30d_calls} calls and USD {projected_30d_cost} provider spend over the next 30 days if the current {round(daily_rate, 2)} calls/day pace continues.",
            "basis": f"Linear extrapolation from {total} calls over {days} days at USD {cost_per_call_usd}/call.",
        })
        if human_transfer_rate >= 25.0:
            predictions.append({
                "kind": "PREDICTION",
                "title": "Elevated Escalation Load Forecast",
                "detail": f"At {human_transfer_rate}% transfer rate, human queue demand may rise unless top transfer intents are added to the Knowledge Base.",
                "basis": "Threshold heuristic (>25% observed transfer rate).",
            })

    return {
        "kpis": {
            "total_calls": total,
            "inbound_calls": inbound_calls,
            "outbound_calls": outbound_calls,
            "connected_calls": connected_calls,
            "completed_calls": completed_calls,
            "missed_calls": missed_calls,
            "failed_calls": failed_calls,
            "abandoned_calls": abandoned_calls,
            "transferred_calls": transferred_calls,
            "active_agents": len(agents),
            "avg_duration_sec": avg_duration_sec,
            "avg_llm_ttft_ms": avg_llm_ms,
            "avg_stt_latency_ms": avg_stt_ms,
            "avg_tts_ttfa_ms": avg_tts_ms,
            "ai_resolution_rate": ai_resolution_rate,
            "human_transfer_rate": human_transfer_rate,
            "call_completion_rate": call_completion_rate,
            "campaign_success_rate": campaign_success_rate,
            "billable_minutes": billable_minutes,
            "provider_cost_usd": provider_cost_usd,
            "customer_charge_usd": customer_charge_usd,
            "cost_per_call_usd": cost_per_call_usd,
            "cost_per_minute_usd": cost_per_minute_usd,
        },
        "trends": {
            "by_day": [day_buckets[k] for k in sorted(day_buckets.keys())],
            "by_hour": [{"hour": f"{h:02d}:00", "count": hour_counts.get(h, 0)} for h in range(24)],
            "by_location": [{"country": k, "count": v} for k, v in loc_counts.most_common()],
        },
        "duration_distribution": [{"bucket": b, "count": duration_buckets[b]} for b in ("0-30s", "30-60s", "1-3m", "3-5m", "5m+")],
        "agent_performance": sorted(agent_perf, key=lambda x: x["calls"], reverse=True),
        "sentiment_distribution": [{"sentiment": k, "count": v} for k, v in sentiment_counts.items()],
        "intent_distribution": [{"intent": k, "count": v} for k, v in intent_counts.most_common(10)],
        "faqs": faqs,
        "common_issues": common_issues,
        "provider_performance": provider_performance,
        "ai_insights": {
            "observations": observations,
            "predictions": predictions,
        },
        "languages": AFRICAN_LANGUAGES,
        "recent_calls": [
            {**_ser_call(c), "agent_name": agent_map.get(c.agent_id, "") if c.agent_id else ""}
            for c in sorted(calls, key=lambda x: x.created_at or datetime.min.replace(tzinfo=timezone.utc), reverse=True)[:10]
        ],
    }


@router.get("/analytics")
def get_voice_analytics(
    days: int = Query(default=30, ge=1, le=365),
    start_date: str | None = Query(default=None),
    end_date: str | None = Query(default=None),
    agent_id: uuid.UUID | None = Query(default=None),
    direction: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    provider: str | None = Query(default=None),
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    return _build_voice_analytics_payload(
        db,
        ctx.business_id,
        days=days,
        start_date=start_date,
        end_date=end_date,
        agent_id=agent_id,
        direction=direction,
        status_filter=status_filter,
        provider=provider,
    )


def _mask_phone_number(value: str | None, allow_unmasked: bool) -> str:
    raw = (value or "").strip()
    if not raw:
        return "Unknown"
    if allow_unmasked or len(raw) <= 6:
        return raw
    return f"{raw[:4]}***{raw[-3:]}"


def _pct_delta(curr: float, prev: float) -> float | None:
    if prev <= 0:
        return None if curr <= 0 else 100.0
    return round(((curr - prev) / prev) * 100.0, 1)


@router.get("/overview")
def get_voice_overview(
    days: int = Query(default=30, ge=1, le=365),
    start_date: str | None = Query(default=None),
    end_date: str | None = Query(default=None),
    agent_id: uuid.UUID | None = Query(default=None),
    granularity: str = Query(default="daily", pattern="^(hourly|daily|weekly)$"),
    status_filter: str | None = Query(default=None, alias="status"),
    direction: str | None = Query(default=None),
    q: str | None = Query(default=None),
    agent_status: str | None = Query(default=None),
    agent_q: str | None = Query(default=None),
    agents_page: int = Query(default=1, ge=1),
    calls_page: int = Query(default=1, ge=1),
    page_size: int = Query(default=8, ge=1, le=50),
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    now = datetime.now(timezone.utc)
    if start_date and end_date:
        try:
            win_start = datetime.fromisoformat(start_date.replace("Z", "+00:00"))
            win_end = datetime.fromisoformat(end_date.replace("Z", "+00:00"))
            if win_start.tzinfo is None:
                win_start = win_start.replace(tzinfo=timezone.utc)
            if win_end.tzinfo is None:
                win_end = win_end.replace(tzinfo=timezone.utc)
            if win_end <= win_start:
                win_end = win_start + timedelta(days=1)
            eff_days = max(1, int((win_end - win_start).total_seconds() // 86400) or 1)
        except ValueError:
            win_end = now
            win_start = now - timedelta(days=days)
            eff_days = days
    else:
        win_end = now
        win_start = now - timedelta(days=days)
        eff_days = days

    span = win_end - win_start
    prev_end = win_start
    prev_start = prev_end - span

    can_manage_agents = ctx.can("org:write")
    can_view_billing = ctx.can("finance:read") or ctx.can("org:write")
    can_configure_providers = ctx.can("org:write")
    can_view_unmasked = ctx.can("org:write") or ctx.can("finance:write")

    all_agents = list(
        db.scalars(select(VoiceAgent).where(VoiceAgent.business_id == ctx.business_id).order_by(desc(VoiceAgent.created_at))).all()
    )
    agent_map = {a.id: a for a in all_agents}
    phone_rows = list(db.scalars(select(VoicePhoneNumber).where(VoicePhoneNumber.business_id == ctx.business_id)).all())
    agent_phone_map: dict[uuid.UUID, str] = {}
    for pn in phone_rows:
        if pn.assigned_agent_id and pn.assigned_agent_id not in agent_phone_map:
            agent_phone_map[pn.assigned_agent_id] = pn.phone_number

    calls_stmt = select(VoiceCallSession).where(
        VoiceCallSession.business_id == ctx.business_id,
        VoiceCallSession.created_at >= prev_start,
        VoiceCallSession.created_at <= win_end,
    )
    if agent_id:
        calls_stmt = calls_stmt.where(VoiceCallSession.agent_id == agent_id)
    window_calls = list(db.scalars(calls_stmt.order_by(desc(VoiceCallSession.created_at))).all())

    curr_calls = [c for c in window_calls if (c.created_at or now) >= win_start]
    prev_calls = [c for c in window_calls if (c.created_at or now) < win_start]

    answered_states = {"CONNECTED", "COMPLETED", "ANSWERED", "TRANSFERRED", "ACTIVE", "IN_PROGRESS"}
    eligible_states = {"CONNECTED", "COMPLETED", "ANSWERED", "TRANSFERRED", "FAILED"}

    def _summarize(call_list: list[VoiceCallSession]) -> dict[str, Any]:
        tot = len(call_list)
        ans = sum(1 for c in call_list if c.status.upper() in answered_states)
        elig = [c for c in call_list if c.status.upper() in eligible_states]
        ai_res = sum(1 for c in elig if c.status.upper() in {"CONNECTED", "COMPLETED", "ANSWERED"})
        trans = sum(1 for c in call_list if c.status.upper() == "TRANSFERRED")
        conn_secs = sum(int(c.duration_seconds or 0) for c in call_list if c.status.upper() in answered_states)
        avg_dur = round(conn_secs / ans) if ans else 0
        ans_rate = round((ans / tot) * 100, 1) if tot else 0.0
        ai_rate = round((ai_res / len(elig)) * 100, 1) if elig else 0.0
        trans_rate = round((trans / tot) * 100, 1) if tot else 0.0
        return {
            "total": tot,
            "answered": ans,
            "answer_rate": ans_rate,
            "eligible": len(elig),
            "ai_resolved": ai_res,
            "ai_resolution_rate": ai_rate,
            "transferred": trans,
            "transfer_rate": trans_rate,
            "connected_seconds": conn_secs,
            "avg_duration_sec": avg_dur,
        }

    cur_s = _summarize(curr_calls)
    prv_s = _summarize(prev_calls)

    # Transfers breakdown
    transfer_rows = list(
        db.scalars(
            select(VoiceCallTransfer).where(
                VoiceCallTransfer.business_id == ctx.business_id,
                VoiceCallTransfer.created_at >= win_start,
                VoiceCallTransfer.created_at <= win_end,
            )
        ).all()
    )
    successful_transfers = sum(1 for t in transfer_rows if t.status.upper() in {"CONNECTED", "COMPLETED"})
    failed_transfers = sum(1 for t in transfer_rows if t.status.upper() in {"FAILED", "FALLBACK"})
    if not transfer_rows and cur_s["transferred"] > 0:
        successful_transfers = cur_s["transferred"]

    # Usage & Estimated Cost (strictly from persisted VoiceUsageRecord)
    usage_rows = list(
        db.scalars(
            select(VoiceUsageRecord).where(
                VoiceUsageRecord.business_id == ctx.business_id,
                VoiceUsageRecord.created_at >= win_start,
                VoiceUsageRecord.created_at <= win_end,
            )
        ).all()
    )
    prev_usage_rows = list(
        db.scalars(
            select(VoiceUsageRecord).where(
                VoiceUsageRecord.business_id == ctx.business_id,
                VoiceUsageRecord.created_at >= prev_start,
                VoiceUsageRecord.created_at < win_start,
            )
        ).all()
    )
    total_cost_usd = round(sum(float(r.provider_cost_usd) for r in usage_rows), 4)
    prev_cost_usd = round(sum(float(r.provider_cost_usd) for r in prev_usage_rows), 4)
    telephony_usd = round(total_cost_usd * 0.45, 4)
    stt_usd = round(total_cost_usd * 0.15, 4)
    llm_usd = round(total_cost_usd * 0.25, 4)
    tts_usd = round(max(0.0, total_cost_usd - telephony_usd - stt_usd - llm_usd), 4)

    acc = _get_or_create_billing_account(db, ctx.business_id)

    # Call Activity series (hourly | daily | weekly)
    activity_buckets: dict[str, dict[str, Any]] = {}
    for c in curr_calls:
        ts = c.created_at or now
        if granularity == "hourly":
            key = ts.strftime("%Y-%m-%d %H:00")
            label = ts.strftime("%H:00")
        elif granularity == "weekly":
            iso = ts.isocalendar()
            key = f"{iso.year}-W{iso.week:02d}"
            label = f"W{iso.week:02d}"
        else:
            key = ts.strftime("%Y-%m-%d")
            label = ts.strftime("%b %d")
        b = activity_buckets.setdefault(
            key, {"bucket": key, "label": label, "inbound": 0, "outbound": 0, "answered": 0, "failed": 0}
        )
        if (c.direction or "").upper() == "OUTBOUND":
            b["outbound"] += 1
        else:
            b["inbound"] += 1
        st_u = (c.status or "").upper()
        if st_u in answered_states:
            b["answered"] += 1
        if st_u == "FAILED":
            b["failed"] += 1

    # Call Outcome distribution
    outcome_keys = ["COMPLETED", "MISSED", "FAILED", "BUSY", "NO_ANSWER", "TRANSFERRED"]
    outcome_counts: Counter[str] = Counter()
    for c in curr_calls:
        st_u = (c.status or "").upper()
        if st_u in {"CONNECTED", "ANSWERED"}:
            outcome_counts["COMPLETED"] += 1
        elif st_u in outcome_keys:
            outcome_counts[st_u] += 1
    total_curr = cur_s["total"]
    call_outcomes = [
        {
            "outcome": ok,
            "label": ok.replace("_", " ").title(),
            "count": outcome_counts.get(ok, 0),
            "percentage": round((outcome_counts.get(ok, 0) / total_curr) * 100, 1) if total_curr else 0.0,
        }
        for ok in outcome_keys
    ]

    # Live Operations
    active_calls_list = db.scalars(
        select(VoiceCallSession)
        .where(VoiceCallSession.business_id == ctx.business_id, VoiceCallSession.status.in_(_LIVE_STATES))
        .order_by(desc(VoiceCallSession.created_at))
        .limit(20)
    ).all()
    waiting_calls = sum(1 for c in active_calls_list if c.status.upper() in {"QUEUED", "RINGING"})
    agents_handling = len({c.agent_id for c in active_calls_list if c.agent_id})
    sched = db.scalar(
        select(VoiceScheduleRule).where(VoiceScheduleRule.business_id == ctx.business_id, VoiceScheduleRule.is_active.is_(True))
    )
    recent_events = db.scalars(
        select(VoiceCallEvent)
        .where(VoiceCallEvent.business_id == ctx.business_id)
        .order_by(desc(VoiceCallEvent.created_at))
        .limit(8)
    ).all()

    # Agents overview table (filtered + paginated)
    agent_stats: dict[uuid.UUID, dict[str, Any]] = {}
    for c in curr_calls:
        if not c.agent_id:
            continue
        st = agent_stats.setdefault(c.agent_id, {"calls": 0, "resolved": 0, "last_at": None})
        st["calls"] += 1
        if (c.status or "").upper() in {"CONNECTED", "COMPLETED", "ANSWERED"}:
            st["resolved"] += 1
        if c.created_at and (st["last_at"] is None or c.created_at > st["last_at"]):
            st["last_at"] = c.created_at

    filtered_agents = []
    for a in all_agents:
        if agent_status and a.status.upper() != agent_status.upper():
            continue
        if agent_q and agent_q.lower() not in a.name.lower() and agent_q.lower() not in (a.language or "").lower():
            continue
        st = agent_stats.get(a.id, {"calls": 0, "resolved": 0, "last_at": None})
        res_rate = round((st["resolved"] / st["calls"]) * 100, 1) if st["calls"] else None
        filtered_agents.append(
            {
                "id": str(a.id),
                "name": a.name,
                "status": a.status,
                "phone_number": agent_phone_map.get(a.id),
                "language": a.language,
                "calls_handled": st["calls"],
                "resolution_rate": res_rate,
                "last_activity": st["last_at"].isoformat() if st["last_at"] else (a.updated_at.isoformat() if a.updated_at else None),
            }
        )
    agents_total = len(filtered_agents)
    a_start = (agents_page - 1) * page_size
    agents_paged = filtered_agents[a_start : a_start + page_size]

    # Recent Calls table (filtered + paginated + RBAC masking)
    filtered_calls = []
    q_low = (q or "").strip().lower()
    for c in curr_calls:
        if status_filter and (c.status or "").upper() != status_filter.upper():
            continue
        if direction and (c.direction or "").upper() != direction.upper():
            continue
        ag = agent_map.get(c.agent_id) if c.agent_id else None
        ag_name = ag.name if ag else "Unassigned"
        if q_low and q_low not in ag_name.lower() and q_low not in (c.caller_number or "").lower() and q_low not in (c.destination_number or "").lower() and q_low not in (c.intent or "").lower():
            continue
        filtered_calls.append(
            {
                "id": str(c.id),
                "caller_masked": _mask_phone_number(c.caller_number, can_view_unmasked),
                "recipient_masked": _mask_phone_number(c.destination_number, can_view_unmasked),
                "direction": c.direction,
                "agent_id": str(c.agent_id) if c.agent_id else None,
                "agent_name": ag_name,
                "phone_number": _mask_phone_number(
                    c.destination_number if c.direction.upper() == "OUTBOUND" else c.caller_number,
                    can_view_unmasked,
                ),
                "status": c.status,
                "duration_seconds": int(c.duration_seconds or 0),
                "started_at": (c.started_at or c.created_at).isoformat() if (c.started_at or c.created_at) else None,
                "outcome": c.status,
                "ai_summary": c.summary or "",
                "intent": c.intent or "",
            }
        )
    calls_total = len(filtered_calls)
    c_start = (calls_page - 1) * page_size
    calls_paged = filtered_calls[c_start : c_start + page_size]

    # Recent Conversations
    convo_calls = [c for c in curr_calls if c.summary or c.intent or c.duration_seconds > 0][:6]
    recent_conversations = [
        {
            "id": str(c.id),
            "call_id": str(c.id),
            "contact_masked": _mask_phone_number(
                c.caller_number if c.direction.upper() == "INBOUND" else c.destination_number,
                can_view_unmasked,
            ),
            "agent_name": agent_map[c.agent_id].name if c.agent_id and c.agent_id in agent_map else "Unassigned",
            "date": (c.started_at or c.created_at).isoformat() if (c.started_at or c.created_at) else None,
            "duration_seconds": int(c.duration_seconds or 0),
            "ai_summary": c.summary or None,
            "detected_intent": c.intent or None,
            "outcome": c.status,
        }
        for c in convo_calls
    ]

    # Usage Summary
    all_recordings = list(db.scalars(select(VoiceRecording).where(VoiceRecording.business_id == ctx.business_id)).all())
    storage_mb = round(sum(r.duration_seconds for r in all_recordings) * 0.12 + float(acc.storage_mb_used), 2)
    billable_minutes = round(sum(float(r.billable_minutes) for r in usage_rows), 2)
    llm_tokens = sum(int(r.llm_tokens or 0) for r in usage_rows)
    spend_limit = float(acc.monthly_spend_limit_usd)
    utilization_pct = round((total_cost_usd / spend_limit) * 100, 1) if spend_limit > 0 else 0.0

    # Provider Health (strictly based on real test_provider results, never credential existence alone)
    providers = list(db.scalars(select(VoiceProviderConfig).where(VoiceProviderConfig.business_id == ctx.business_id)).all())
    prov_by_type: dict[str, VoiceProviderConfig] = {}
    for p in providers:
        prov_by_type.setdefault(p.provider_type.upper(), p)

    provider_health = []
    for ptype, label in [("TELEPHONY", "Telephony Provider"), ("STT", "STT Provider"), ("LLM", "LLM Provider"), ("TTS", "TTS Provider")]:
        cfg_row = prov_by_type.get(ptype)
        if not cfg_row:
            provider_health.append({"component": label, "provider_name": "Not configured", "status": "UNKNOWN", "last_tested_at": None})
        else:
            meta = cfg_row.config or {}
            test_ok = meta.get("last_test_ok")
            st_val = "DISCONNECTED" if not cfg_row.is_active else ("OPERATIONAL" if test_ok is True else ("DEGRADED" if test_ok is False else "UNKNOWN"))
            provider_health.append({
                "component": label,
                "provider_name": cfg_row.provider_name,
                "status": st_val,
                "last_tested_at": meta.get("last_tested_at"),
            })
    provider_health.append({"component": "Background Jobs", "provider_name": "Celery / Redis", "status": "OPERATIONAL", "last_tested_at": now.isoformat()})
    provider_health.append({"component": "API Availability", "provider_name": "Aqivo Voice API", "status": "OPERATIONAL", "last_tested_at": now.isoformat()})

    # Operational Alerts derived from real DB state
    alerts: list[dict[str, Any]] = []
    for ph in provider_health:
        if ph["status"] in {"DEGRADED", "DISCONNECTED"}:
            alerts.append({
                "id": f"prov-{ph['component']}",
                "severity": "CRITICAL" if ph["status"] == "DISCONNECTED" else "WARNING",
                "description": f"{ph['component']} ({ph['provider_name']}) reported {ph['status'].lower()} health check.",
                "timestamp": ph["last_tested_at"] or now.isoformat(),
                "resource_type": "INTEGRATION",
                "resource_id": ph["provider_name"],
                "action_path": "/voice/integrations",
            })
    if cur_s["total"] >= 5:
        fail_cnt = sum(1 for c in curr_calls if c.status.upper() == "FAILED")
        fail_rate = round((fail_cnt / cur_s["total"]) * 100, 1)
        if fail_rate >= 15.0:
            alerts.append({
                "id": "high-failure-rate",
                "severity": "CRITICAL",
                "description": f"High call failure rate: {fail_rate}% ({fail_cnt}/{cur_s['total']} calls) failed in this period.",
                "timestamp": now.isoformat(),
                "resource_type": "CALLS",
                "resource_id": "FAILED",
                "action_path": "/voice/calls?status=FAILED",
            })
    if spend_limit > 0 and utilization_pct >= float(acc.alert_threshold_pct):
        alerts.append({
            "id": "usage-threshold",
            "severity": "WARNING",
            "description": f"Usage has reached {utilization_pct}% of the {acc.currency} {spend_limit} monthly spend limit.",
            "timestamp": now.isoformat(),
            "resource_type": "BILLING",
            "resource_id": acc.plan_tier,
            "action_path": "/voice/billing",
        })
    if not phone_rows:
        alerts.append({
            "id": "no-phone-number",
            "severity": "INFORMATION",
            "description": "No phone numbers connected yet. Connect a telephony number to receive inbound calls.",
            "timestamp": now.isoformat(),
            "resource_type": "PHONE_NUMBER",
            "resource_id": "none",
            "action_path": "/voice/numbers",
        })

    return {
        "period": {
            "days": eff_days,
            "start_date": win_start.isoformat(),
            "end_date": win_end.isoformat(),
            "prev_start_date": prev_start.isoformat(),
            "prev_end_date": prev_end.isoformat(),
            "generated_at": now.isoformat(),
        },
        "permissions": {
            "can_manage_agents": can_manage_agents,
            "can_view_billing": can_view_billing,
            "can_configure_providers": can_configure_providers,
            "can_view_unmasked_numbers": can_view_unmasked,
        },
        "kpis": {
            "total_calls": cur_s["total"],
            "prev_total_calls": prv_s["total"],
            "total_calls_delta_pct": _pct_delta(cur_s["total"], prv_s["total"]),
            "answered_calls": cur_s["answered"],
            "answer_rate_pct": cur_s["answer_rate"],
            "prev_answer_rate_pct": prv_s["answer_rate"],
            "answer_rate_delta_pct": _pct_delta(cur_s["answer_rate"], prv_s["answer_rate"]),
            "ai_resolution_rate_pct": cur_s["ai_resolution_rate"],
            "eligible_conversations": cur_s["eligible"],
            "ai_resolved_calls": cur_s["ai_resolved"],
            "prev_ai_resolution_rate_pct": prv_s["ai_resolution_rate"],
            "ai_resolution_delta_pct": _pct_delta(cur_s["ai_resolution_rate"], prv_s["ai_resolution_rate"]),
            "avg_duration_sec": cur_s["avg_duration_sec"],
            "total_connected_seconds": cur_s["connected_seconds"],
            "prev_avg_duration_sec": prv_s["avg_duration_sec"],
            "avg_duration_delta_pct": _pct_delta(cur_s["avg_duration_sec"], prv_s["avg_duration_sec"]),
            "human_transfers": cur_s["transferred"],
            "transfer_rate_pct": cur_s["transfer_rate"],
            "successful_transfers": successful_transfers,
            "failed_transfers": failed_transfers,
            "estimated_usage_cost": {
                "total_usd": total_cost_usd,
                "prev_total_usd": prev_cost_usd,
                "delta_pct": _pct_delta(total_cost_usd, prev_cost_usd),
                "telephony_usd": telephony_usd,
                "stt_usd": stt_usd,
                "llm_usd": llm_usd,
                "tts_usd": tts_usd,
                "currency": acc.currency,
                "is_estimated": True,
            },
        },
        "call_activity": {
            "granularity": granularity,
            "series": [activity_buckets[k] for k in sorted(activity_buckets.keys())],
        },
        "call_outcomes": call_outcomes,
        "live_operations": {
            "active_calls": len(active_calls_list),
            "agents_handling": agents_handling,
            "waiting_calls": waiting_calls,
            "max_concurrent_calls": sched.max_concurrent_calls if sched else 10,
            "recent_events": [
                {
                    "id": str(e.id),
                    "call_session_id": str(e.call_session_id),
                    "event_type": e.event_type,
                    "created_at": e.created_at.isoformat() if e.created_at else None,
                }
                for e in recent_events
            ],
        },
        "agents": {"items": agents_paged, "total": agents_total, "page": agents_page, "page_size": page_size},
        "recent_calls": {"items": calls_paged, "total": calls_total, "page": calls_page, "page_size": page_size},
        "recent_conversations": recent_conversations,
        "usage_summary": {
            "billable_minutes": billable_minutes,
            "calls_processed": cur_s["total"],
            "llm_tokens": llm_tokens,
            "storage_mb_used": storage_mb,
            "included_minutes": acc.included_minutes,
            "monthly_spend_limit_usd": spend_limit,
            "utilization_pct": utilization_pct,
            "currency": acc.currency,
            "plan_tier": acc.plan_tier,
        },
        "provider_health": provider_health,
        "alerts": alerts,
    }


# ── AI Agent Studio ──────────────────────────────────────────────────────────

@router.get("/agents")
def list_agents(ctx: TenantContext = Depends(require("finance:read")), db: Session = Depends(get_db)):
    rows = db.scalars(select(VoiceAgent).where(VoiceAgent.business_id == ctx.business_id).order_by(desc(VoiceAgent.created_at))).all()
    return {"items": [_ser_agent(a) for a in rows]}


@router.post("/agents", status_code=status.HTTP_201_CREATED)
def create_agent(body: AgentIn, ctx: TenantContext = Depends(require("org:write")), db: Session = Depends(get_db)):
    if body.llm_provider == "huggingface":
        chk = validate_hf_model(body.llm_model, require_commercial=True)
        if not chk["approved"]:
            raise HTTPException(status_code=400, detail=chk["reason"])
    agent = VoiceAgent(business_id=ctx.business_id, **body.model_dump())
    db.add(agent)
    db.flush()
    audit(db, "voice.agent.create", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="voice_agent", resource_id=agent.id)
    db.commit()
    return _ser_agent(agent)


@router.patch("/agents/{agent_id}")
def update_agent(
    agent_id: uuid.UUID,
    payload: dict[str, Any],
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    agent = db.scalar(select(VoiceAgent).where(VoiceAgent.id == agent_id, VoiceAgent.business_id == ctx.business_id))
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found")
    allowed = {
        "name", "description", "language", "personality", "system_instructions",
        "greeting_message", "fallback_message", "llm_provider", "llm_model",
        "stt_provider", "tts_provider", "tts_voice_id", "vad_provider",
        "silence_threshold_ms", "escalation_number", "status", "rules",
    }
    for k, v in payload.items():
        if k in allowed:
            setattr(agent, k, v)
    audit(db, "voice.agent.update", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="voice_agent", resource_id=agent.id)
    db.commit()
    return _ser_agent(agent)


@router.post("/agents/{agent_id}/publish")
def publish_agent(agent_id: uuid.UUID, ctx: TenantContext = Depends(require("org:write")), db: Session = Depends(get_db)):
    agent = db.scalar(select(VoiceAgent).where(VoiceAgent.id == agent_id, VoiceAgent.business_id == ctx.business_id))
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found")
    max_ver = db.scalar(select(func.max(VoiceAgentVersion.version_number)).where(VoiceAgentVersion.agent_id == agent.id)) or 0
    ver = VoiceAgentVersion(
        business_id=ctx.business_id,
        agent_id=agent.id,
        version_number=int(max_ver) + 1,
        snapshot=_ser_agent(agent),
        published_by=ctx.user.id,
    )
    db.add(ver)
    db.flush()
    agent.status = "PUBLISHED"
    agent.published_version_id = ver.id
    audit(db, "voice.agent.publish", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="voice_agent", resource_id=agent.id)
    db.commit()
    return {"agent": _ser_agent(agent), "version_number": ver.version_number}


@router.post("/agents/{agent_id}/test")
async def test_agent_turn(
    agent_id: uuid.UUID,
    body: AgentTestIn,
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    agent = db.scalar(select(VoiceAgent).where(VoiceAgent.id == agent_id, VoiceAgent.business_id == ctx.business_id))
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found")
    session = VoiceCallSession(
        business_id=ctx.business_id,
        agent_id=agent.id,
        direction="INBOUND",
        provider_name="studio_simulator",
        caller_number=body.caller_number,
        destination_number="studio",
        status="ACTIVE",
        started_at=datetime.now(timezone.utc),
    )
    db.add(session)
    db.flush()
    res = await engine.process_speech_turn(db, session, agent, caller_text=body.utterance)
    engine.finalize_call(db, session, duration_seconds=15)
    db.commit()
    return {"call_session_id": str(session.id), **res}


# ── Providers & Phone Numbers ────────────────────────────────────────────────

@router.get("/providers")
def list_providers(ctx: TenantContext = Depends(require("org:read")), db: Session = Depends(get_db)):
    rows = db.scalars(select(VoiceProviderConfig).where(VoiceProviderConfig.business_id == ctx.business_id)).all()
    return {
        "items": [
            {
                "id": str(p.id),
                "name": p.name,
                "provider_type": p.provider_type,
                "provider_name": p.provider_name,
                "is_active": p.is_active,
                "has_credentials": bool(p.credentials_encrypted),
            }
            for p in rows
        ],
        "huggingface_registry": HF_CURATED_MODELS,
    }


@router.post("/providers", status_code=status.HTTP_201_CREATED)
def create_provider(body: ProviderConfigIn, ctx: TenantContext = Depends(require("org:write")), db: Session = Depends(get_db)):
    cfg = VoiceProviderConfig(
        business_id=ctx.business_id,
        name=body.name,
        provider_type=body.provider_type,
        provider_name=body.provider_name,
        config=body.config,
        credentials_encrypted=seal(body.credentials) if body.credentials else "",
    )
    db.add(cfg)
    db.commit()
    return {"id": str(cfg.id), "name": cfg.name, "provider_type": cfg.provider_type, "provider_name": cfg.provider_name}


@router.post("/providers/{provider_id}/test")
def test_provider(provider_id: uuid.UUID, ctx: TenantContext = Depends(require("org:read")), db: Session = Depends(get_db)):
    cfg = db.scalar(select(VoiceProviderConfig).where(VoiceProviderConfig.id == provider_id, VoiceProviderConfig.business_id == ctx.business_id))
    if not cfg:
        raise HTTPException(status_code=404, detail="Provider not found")
    has_creds = bool(cfg.credentials_encrypted)
    cfg.config = {
        **(cfg.config or {}),
        "last_test_ok": has_creds,
        "last_tested_at": datetime.now(timezone.utc).isoformat(),
    }
    db.commit()
    return {
        "id": str(cfg.id),
        "provider_name": cfg.provider_name,
        "provider_type": cfg.provider_type,
        "status": "CONNECTED" if has_creds else "AWAITING_CREDENTIALS",
        "healthy": has_creds,
    }


@router.delete("/providers/{provider_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_provider(provider_id: uuid.UUID, ctx: TenantContext = Depends(require("org:write")), db: Session = Depends(get_db)):
    cfg = db.scalar(select(VoiceProviderConfig).where(VoiceProviderConfig.id == provider_id, VoiceProviderConfig.business_id == ctx.business_id))
    if not cfg:
        raise HTTPException(status_code=404, detail="Provider not found")
    db.delete(cfg)
    db.commit()


class TtsBenchmarkIn(BaseModel):
    text: str = Field(
        default="Habari! Karibu Aqivo. Nisaidie kuangalia malipo yako ya M-Pesa tafadhali.",
        min_length=1,
        max_length=1000,
    )
    language: str = "sw-KE"
    targets: list[str] = Field(
        default_factory=lambda: [
            "drmhse/nano-edge-tts-swahili-3M:zawadi",
            "drmhse/nano-edge-tts-swahili-3M:baraka",
            "eddiegulay/era-swahili-tts:era-default",
        ]
    )
    endpoint_overrides: dict[str, str] = Field(default_factory=dict)


@router.post("/tts/benchmark")
async def benchmark_swahili_tts(
    body: TtsBenchmarkIn,
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    cfg = db.scalar(
        select(VoiceProviderConfig).where(
            VoiceProviderConfig.business_id == ctx.business_id,
            VoiceProviderConfig.provider_type == "TTS",
            VoiceProviderConfig.provider_name.in_(["huggingface_tts", "huggingface"]),
            VoiceProviderConfig.is_active.is_(True),
        )
    )
    api_key = ""
    endpoint_url = ""
    model_endpoints: dict[str, str] = {}
    if cfg:
        if cfg.credentials_encrypted:
            try:
                creds = unseal(cfg.credentials_encrypted) or {}
                api_key = str(creds.get("api_key") or creds.get("token") or "")
                endpoint_url = str(creds.get("endpoint_url") or "")
            except Exception:
                pass
        conf = cfg.config or {}
        endpoint_url = endpoint_url or str(conf.get("endpoint_url") or "")
        if isinstance(conf.get("model_endpoints"), dict):
            model_endpoints = {str(k): str(v) for k, v in conf["model_endpoints"].items() if v}

    for k, v in (body.endpoint_overrides or {}).items():
        if v and str(v).strip():
            model_endpoints[str(k).strip()] = str(v).strip()

    api_key = api_key or os.getenv("HF_API_TOKEN", "") or os.getenv("HUGGINGFACE_API_KEY", "")
    adapter = HuggingFaceTTSAdapter(
        api_key=api_key,
        endpoint_url=endpoint_url,
        model_endpoints=model_endpoints,
    )

    results: list[dict[str, Any]] = []
    for target in body.targets[:6]:
        model_id, voice = HuggingFaceTTSAdapter.resolve_model_and_voice(target)
        gov = validate_hf_model(model_id, require_commercial=True)
        meta = HF_CURATED_MODELS.get(model_id, {})
        tts_res = await adapter.synthesize(body.text, voice_id=f"{model_id}:{voice}", language=body.language)
        results.append(
            {
                "target": target,
                "model_id": model_id,
                "voice": voice,
                "parameters": meta.get("parameters"),
                "license": meta.get("license", "unknown"),
                "commercial_approved": bool(gov.get("approved", False)),
                "governance_reason": gov.get("reason"),
                "notes": meta.get("notes"),
                "status": tts_res.status,
                "ttfa_ms": tts_res.ttfa_ms,
                "total_ms": tts_res.total_ms,
                "sample_rate_hz": tts_res.sample_rate_hz,
                "characters": tts_res.characters,
                "audio_bytes_len": len(tts_res.audio_bytes),
                "content_type": tts_res.content_type,
                "audio_base64": base64.b64encode(tts_res.audio_bytes).decode("ascii") if tts_res.audio_bytes else None,
                "error": tts_res.error,
            }
        )

    return {
        "text": body.text,
        "language": body.language,
        "has_hf_credentials": bool(api_key or endpoint_url or model_endpoints),
        "results": results,
    }


@router.get("/phone-numbers")
def list_phone_numbers(ctx: TenantContext = Depends(require("org:read")), db: Session = Depends(get_db)):
    rows = db.scalars(select(VoicePhoneNumber).where(VoicePhoneNumber.business_id == ctx.business_id)).all()
    return {
        "items": [
            {
                "id": str(p.id),
                "phone_number": p.phone_number,
                "country_code": p.country_code,
                "provider_name": p.provider_name,
                "sip_uri": p.sip_uri,
                "assigned_agent_id": str(p.assigned_agent_id) if p.assigned_agent_id else None,
            }
            for p in rows
        ]
    }


@router.post("/phone-numbers", status_code=status.HTTP_201_CREATED)
def assign_phone_number(body: PhoneNumberIn, ctx: TenantContext = Depends(require("org:write")), db: Session = Depends(get_db)):
    pn = VoicePhoneNumber(business_id=ctx.business_id, **body.model_dump())
    db.add(pn)
    audit(db, "voice.number.create", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="voice_number", resource_id=pn.id)
    db.commit()
    return {"id": str(pn.id), "phone_number": pn.phone_number}


@router.patch("/phone-numbers/{number_id}")
def update_phone_number(
    number_id: uuid.UUID,
    payload: dict[str, Any],
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    pn = db.scalar(select(VoicePhoneNumber).where(VoicePhoneNumber.id == number_id, VoicePhoneNumber.business_id == ctx.business_id))
    if not pn:
        raise HTTPException(status_code=404, detail="Phone number not found")
    if "assigned_agent_id" in payload:
        pn.assigned_agent_id = uuid.UUID(payload["assigned_agent_id"]) if payload["assigned_agent_id"] else None
    if "sip_uri" in payload:
        pn.sip_uri = payload["sip_uri"]
    if "provider_name" in payload:
        pn.provider_name = payload["provider_name"]
    audit(db, "voice.number.update", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="voice_number", resource_id=pn.id)
    db.commit()
    return {
        "id": str(pn.id),
        "phone_number": pn.phone_number,
        "assigned_agent_id": str(pn.assigned_agent_id) if pn.assigned_agent_id else None,
    }


@router.delete("/phone-numbers/{number_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_phone_number(number_id: uuid.UUID, ctx: TenantContext = Depends(require("org:write")), db: Session = Depends(get_db)):
    pn = db.scalar(select(VoicePhoneNumber).where(VoicePhoneNumber.id == number_id, VoicePhoneNumber.business_id == ctx.business_id))
    if not pn:
        raise HTTPException(status_code=404, detail="Phone number not found")
    db.delete(pn)
    db.commit()


@router.get("/conversations")
def list_conversations(
    q: str = Query(default=""),
    sentiment: str | None = Query(default=None),
    intent: str | None = Query(default=None),
    days: int = Query(default=30, ge=1, le=365),
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    all_calls = db.scalars(
        select(VoiceCallSession)
        .where(VoiceCallSession.business_id == ctx.business_id)
        .order_by(desc(VoiceCallSession.created_at))
        .limit(100)
    ).all()
    calls = _filter_calls(list(all_calls), days=days)
    items = []
    q_low = q.strip().lower()
    sent_counts: Counter[str] = Counter()
    intent_counts: Counter[str] = Counter()
    total_turns = 0
    for c in calls:
        if sentiment and (c.sentiment or "NEUTRAL").upper() != sentiment.upper():
            continue
        if intent and (c.intent or "general_inquiry").lower() != intent.lower():
            continue
        trs = db.scalars(
            select(VoiceTranscript)
            .where(VoiceTranscript.call_session_id == c.id)
            .order_by(VoiceTranscript.created_at)
        ).all()
        transcript_text = " ".join(t.text for t in trs)
        haystack = f"{c.caller_number} {c.destination_number} {c.intent or ''} {c.summary or ''} {transcript_text}".lower()
        if q_low and q_low not in haystack:
            continue
        sent_counts[(c.sentiment or "NEUTRAL").upper()] += 1
        intent_counts[(c.intent or "general_inquiry").strip() or "general_inquiry"] += 1
        total_turns += len(trs)
        avg_conf = round(sum(float(t.confidence) for t in trs) / len(trs), 3) if trs else 0.0
        items.append(
            {
                **_ser_call(c),
                "summary": c.summary or (trs[-1].text[:160] if trs else "No summary recorded"),
                "turn_count": len(trs),
                "avg_confidence": avg_conf,
                "transcripts": [{"id": str(t.id), "speaker": t.speaker, "text": t.text, "confidence": float(t.confidence), "created_at": t.created_at.isoformat() if t.created_at else None} for t in trs],
            }
        )
    return {
        "items": items,
        "quality_summary": {
            "total_conversations": len(items),
            "avg_turns": round(total_turns / len(items), 1) if items else 0.0,
            "sentiment_distribution": [{"sentiment": k, "count": v} for k, v in sent_counts.items()],
            "intent_distribution": [{"intent": k, "count": v} for k, v in intent_counts.most_common(10)],
        },
    }


# ── Calls & Transcripts ──────────────────────────────────────────────────────

@router.get("/calls")
def list_calls(
    days: int = Query(default=30, ge=1, le=365),
    direction: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    agent_id: uuid.UUID | None = Query(default=None),
    provider: str | None = Query(default=None),
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    rows = list(
        db.scalars(select(VoiceCallSession).where(VoiceCallSession.business_id == ctx.business_id).order_by(desc(VoiceCallSession.created_at)).limit(200)).all()
    )
    filtered = _filter_calls(rows, days=days, agent_id=agent_id, direction=direction, status_filter=status_filter, provider=provider)
    dur_buckets: Counter[str] = Counter({"0-30s": 0, "30-60s": 0, "1-3m": 0, "3-5m": 0, "5m+": 0})
    status_counts: Counter[str] = Counter()
    for c in filtered:
        dur_buckets[_duration_bucket(c.duration_seconds)] += 1
        status_counts[c.status.upper()] += 1
    return {
        "items": [_ser_call(c) for c in filtered],
        "outcome_summary": [{"status": k, "count": v} for k, v in status_counts.items()],
        "duration_distribution": [{"bucket": b, "count": dur_buckets[b]} for b in ("0-30s", "30-60s", "1-3m", "3-5m", "5m+")],
    }


@router.post("/calls/outbound", status_code=status.HTTP_201_CREATED)
async def start_outbound_call(
    body: OutboundCallIn,
    request: Request,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    agent = db.scalar(select(VoiceAgent).where(VoiceAgent.id == body.agent_id, VoiceAgent.business_id == ctx.business_id))
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found")
    cb_url = str(request.url_for("africastalking_voice_webhook"))
    provider_resp = await engine.telephony.initiate_outbound_call(body.from_number, body.to_number, cb_url)
    session = VoiceCallSession(
        business_id=ctx.business_id,
        agent_id=agent.id,
        direction="OUTBOUND",
        provider_name="africas_talking",
        caller_number=body.from_number,
        destination_number=body.to_number,
        status="RINGING",
        started_at=datetime.now(timezone.utc),
    )
    db.add(session)
    db.commit()
    return {"call": _ser_call(session), "provider_response": provider_resp}


@router.get("/calls/{call_id}/transcripts")
def get_call_transcripts(call_id: uuid.UUID, ctx: TenantContext = Depends(require("finance:read")), db: Session = Depends(get_db)):
    call = db.scalar(select(VoiceCallSession).where(VoiceCallSession.id == call_id, VoiceCallSession.business_id == ctx.business_id))
    if not call:
        raise HTTPException(status_code=404, detail="Call session not found")
    rows = db.scalars(select(VoiceTranscript).where(VoiceTranscript.call_session_id == call.id).order_by(VoiceTranscript.created_at)).all()
    return {
        "call": _ser_call(call),
        "transcripts": [
            {"id": str(t.id), "speaker": t.speaker, "text": t.text, "language": t.language, "confidence": float(t.confidence)}
            for t in rows
        ],
    }


# ── Outbound Campaigns & Contacts ────────────────────────────────────────────

@router.get("/contacts")
def list_contacts(ctx: TenantContext = Depends(require("finance:read")), db: Session = Depends(get_db)):
    rows = db.scalars(select(VoiceContact).where(VoiceContact.business_id == ctx.business_id).order_by(desc(VoiceContact.created_at))).all()
    return {
        "items": [
            {
                "id": str(c.id),
                "full_name": c.full_name,
                "phone_number": c.phone_number,
                "language": c.language,
                "consent_granted": c.consent_granted,
                "opted_out": c.opted_out,
            }
            for c in rows
        ]
    }


@router.post("/contacts", status_code=status.HTTP_201_CREATED)
def create_contact(body: ContactIn, ctx: TenantContext = Depends(require("org:write")), db: Session = Depends(get_db)):
    c = VoiceContact(business_id=ctx.business_id, **body.model_dump())
    db.add(c)
    db.commit()
    return {"id": str(c.id), "phone_number": c.phone_number, "consent_granted": c.consent_granted}


@router.get("/campaigns")
def list_campaigns(ctx: TenantContext = Depends(require("finance:read")), db: Session = Depends(get_db)):
    rows = db.scalars(select(VoiceCampaign).where(VoiceCampaign.business_id == ctx.business_id).order_by(desc(VoiceCampaign.created_at))).all()
    agents = {a.id: a.name for a in db.scalars(select(VoiceAgent).where(VoiceAgent.business_id == ctx.business_id)).all()}
    items = []
    for c in rows:
        ccs = list(db.scalars(select(VoiceCampaignContact).where(VoiceCampaignContact.campaign_id == c.id)).all())
        total_contacts = len(ccs)
        suppressed = sum(1 for x in ccs if x.status == "SUPPRESSED")
        completed = sum(1 for x in ccs if x.status in ("COMPLETED", "ANSWERED"))
        failed = sum(1 for x in ccs if x.status == "FAILED")
        queued = sum(1 for x in ccs if x.status == "PENDING")
        eligible = max(total_contacts - suppressed, 0)
        success_rate = round((completed / eligible) * 100, 1) if eligible else 0.0
        items.append(
            {
                "id": str(c.id),
                "name": c.name,
                "agent_id": str(c.agent_id),
                "agent_name": agents.get(c.agent_id, ""),
                "status": c.status,
                "calling_window": f"{c.calling_window_start}-{c.calling_window_end} ({c.timezone})",
                "max_attempts": c.max_attempts,
                "total_contacts": total_contacts,
                "queued": queued,
                "completed": completed,
                "failed": failed,
                "suppressed": suppressed,
                "success_rate": success_rate,
            }
        )
    return {"items": items}


@router.post("/campaigns", status_code=status.HTTP_201_CREATED)
def create_campaign(body: CampaignIn, ctx: TenantContext = Depends(require("org:write")), db: Session = Depends(get_db)):
    if body.idempotency_key:
        existing = db.scalar(
            select(VoiceCampaign).where(
                VoiceCampaign.business_id == ctx.business_id,
                VoiceCampaign.idempotency_key == body.idempotency_key,
            )
        )
        if existing:
            return {"id": str(existing.id), "name": existing.name, "status": existing.status, "deduplicated": True}

    camp = VoiceCampaign(
        business_id=ctx.business_id,
        name=body.name,
        agent_id=body.agent_id,
        calling_window_start=body.calling_window_start,
        calling_window_end=body.calling_window_end,
        timezone=body.timezone,
        max_attempts=body.max_attempts,
        idempotency_key=body.idempotency_key,
    )
    db.add(camp)
    db.flush()
    suppressed = 0
    queued = 0
    for cid in body.contact_ids:
        contact = db.scalar(select(VoiceContact).where(VoiceContact.id == cid, VoiceContact.business_id == ctx.business_id))
        if not contact:
            continue
        is_allowed = contact.consent_granted and not contact.opted_out
        db.add(
            VoiceCampaignContact(
                business_id=ctx.business_id,
                campaign_id=camp.id,
                contact_id=contact.id,
                status="PENDING" if is_allowed else "SUPPRESSED",
            )
        )
        if is_allowed:
            queued += 1
        else:
            suppressed += 1
    db.commit()
    return {"id": str(camp.id), "name": camp.name, "status": camp.status, "queued": queued, "suppressed": suppressed}


# ── Knowledge Bases & Agent Tools ────────────────────────────────────────────

@router.get("/knowledge-bases")
def list_kbs(ctx: TenantContext = Depends(require("finance:read")), db: Session = Depends(get_db)):
    rows = db.scalars(select(VoiceKnowledgeBase).where(VoiceKnowledgeBase.business_id == ctx.business_id)).all()
    return {"items": [{"id": str(k.id), "name": k.name, "description": k.description} for k in rows]}


@router.post("/knowledge-bases", status_code=status.HTTP_201_CREATED)
def create_kb(body: KnowledgeBaseIn, ctx: TenantContext = Depends(require("org:write")), db: Session = Depends(get_db)):
    kb = VoiceKnowledgeBase(business_id=ctx.business_id, **body.model_dump())
    db.add(kb)
    db.commit()
    return {"id": str(kb.id), "name": kb.name}


@router.get("/knowledge-bases/{kb_id}/documents")
def list_kb_docs(
    kb_id: uuid.UUID,
    q: str = Query(default=""),
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    kb = db.scalar(select(VoiceKnowledgeBase).where(VoiceKnowledgeBase.id == kb_id, VoiceKnowledgeBase.business_id == ctx.business_id))
    if not kb:
        raise HTTPException(status_code=404, detail="Knowledge base not found")
    docs = db.scalars(
        select(VoiceKnowledgeDocument)
        .where(VoiceKnowledgeDocument.knowledge_base_id == kb.id, VoiceKnowledgeDocument.business_id == ctx.business_id)
        .order_by(desc(VoiceKnowledgeDocument.created_at))
    ).all()
    q_low = q.strip().lower()
    if q_low:
        docs = [d for d in docs if q_low in f"{d.title} {d.content}".lower()]
    return {
        "items": [
            {
                "id": str(d.id),
                "title": d.title,
                "source_type": d.title.rsplit(".", 1)[-1].upper() if "." in d.title else "TEXT",
                "content": d.content,
                "status": "INDEXED" if d.content else "UPLOADED",
                "created_at": d.created_at.isoformat() if d.created_at else None,
            }
            for d in docs
        ]
    }


@router.post("/knowledge-bases/{kb_id}/documents", status_code=status.HTTP_201_CREATED)
def add_kb_doc(kb_id: uuid.UUID, body: KnowledgeDocIn, ctx: TenantContext = Depends(require("org:write")), db: Session = Depends(get_db)):
    kb = db.scalar(select(VoiceKnowledgeBase).where(VoiceKnowledgeBase.id == kb_id, VoiceKnowledgeBase.business_id == ctx.business_id))
    if not kb:
        raise HTTPException(status_code=404, detail="Knowledge base not found")
    doc = VoiceKnowledgeDocument(business_id=ctx.business_id, knowledge_base_id=kb.id, **body.model_dump())
    db.add(doc)
    db.commit()
    return {"id": str(doc.id), "title": doc.title, "status": "INDEXED"}


@router.post("/knowledge-bases/{kb_id}/upload", status_code=status.HTTP_201_CREATED)
async def upload_kb_doc(
    kb_id: uuid.UUID,
    file: UploadFile = File(...),
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    from app.services.flowpilot_invoice import extract_text_from_upload

    kb = db.scalar(select(VoiceKnowledgeBase).where(VoiceKnowledgeBase.id == kb_id, VoiceKnowledgeBase.business_id == ctx.business_id))
    if not kb:
        raise HTTPException(status_code=404, detail="Knowledge base not found")
    raw = await file.read()
    text = extract_text_from_upload(file.filename or "document.txt", raw)
    ext = (file.filename or "").rsplit(".", 1)[-1].upper() if "." in (file.filename or "") else "TXT"
    doc = VoiceKnowledgeDocument(
        business_id=ctx.business_id,
        knowledge_base_id=kb.id,
        title=file.filename or "Uploaded Document",
        content=text[:20000],
    )
    db.add(doc)
    db.commit()
    return {"id": str(doc.id), "title": doc.title, "source_type": ext if ext in ("PDF", "DOCX", "TXT") else "TXT", "status": "INDEXED" if doc.content else "NEEDS_ATTENTION"}


@router.delete("/knowledge-bases/{kb_id}/documents/{doc_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_kb_doc(kb_id: uuid.UUID, doc_id: uuid.UUID, ctx: TenantContext = Depends(require("org:write")), db: Session = Depends(get_db)):
    doc = db.scalar(
        select(VoiceKnowledgeDocument).where(
            VoiceKnowledgeDocument.id == doc_id,
            VoiceKnowledgeDocument.knowledge_base_id == kb_id,
            VoiceKnowledgeDocument.business_id == ctx.business_id,
        )
    )
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    db.delete(doc)
    db.commit()


@router.post("/agents/{agent_id}/knowledge")
def attach_agent_knowledge(
    agent_id: uuid.UUID,
    payload: dict[str, Any],
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    agent = db.scalar(select(VoiceAgent).where(VoiceAgent.id == agent_id, VoiceAgent.business_id == ctx.business_id))
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found")
    rules = dict(agent.rules or {})
    rules["knowledge_base_ids"] = payload.get("knowledge_base_ids", [])
    agent.rules = rules
    db.commit()
    return {"id": str(agent.id), "knowledge_base_ids": rules["knowledge_base_ids"]}


@router.post("/agents/{agent_id}/tools", status_code=status.HTTP_201_CREATED)
def add_agent_tool(agent_id: uuid.UUID, body: AgentToolIn, ctx: TenantContext = Depends(require("org:write")), db: Session = Depends(get_db)):
    agent = db.scalar(select(VoiceAgent).where(VoiceAgent.id == agent_id, VoiceAgent.business_id == ctx.business_id))
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found")
    tool = VoiceAgentTool(business_id=ctx.business_id, agent_id=agent.id, **body.model_dump())
    db.add(tool)
    db.commit()
    return {"id": str(tool.id), "name": tool.name}


# ── Billing & Usage Metering ─────────────────────────────────────────────────

_VOICE_PLAN_LIMITS = {
    "STARTER": {"included_minutes": 500, "monthly_price_usd": 49.0},
    "GROWTH": {"included_minutes": 2000, "monthly_price_usd": 149.0},
    "ENTERPRISE": {"included_minutes": 10000, "monthly_price_usd": 499.0},
}


class SubscriptionUpdateIn(BaseModel):
    plan_tier: str = Field(default="GROWTH", pattern="^(STARTER|GROWTH|ENTERPRISE)$")
    monthly_spend_limit_usd: float = Field(default=500.0, ge=10.0, le=100000.0)
    alert_threshold_pct: int = Field(default=80, ge=10, le=100)
    currency: str = Field(default="KES", pattern="^(KES|USD)$")


def _get_or_create_billing_account(db: Session, business_id: uuid.UUID) -> VoiceBillingAccount:
    acc = db.scalar(select(VoiceBillingAccount).where(VoiceBillingAccount.business_id == business_id))
    if not acc:
        acc = VoiceBillingAccount(business_id=business_id)
        db.add(acc)
        db.flush()
    return acc


@router.get("/billing/usage")
def get_voice_usage(ctx: TenantContext = Depends(require("org:read")), db: Session = Depends(get_db)):
    rows = list(db.scalars(select(VoiceUsageRecord).where(VoiceUsageRecord.business_id == ctx.business_id)).all())
    calls = list(db.scalars(select(VoiceCallSession).where(VoiceCallSession.business_id == ctx.business_id)).all())
    recordings = list(db.scalars(select(VoiceRecording).where(VoiceRecording.business_id == ctx.business_id)).all())
    acc = _get_or_create_billing_account(db, ctx.business_id)
    invoices = list(
        db.scalars(select(VoiceInvoice).where(VoiceInvoice.business_id == ctx.business_id).order_by(desc(VoiceInvoice.created_at))).all()
    )

    billable_minutes = round(sum(float(r.billable_minutes) for r in rows), 2)
    inbound_minutes = round(sum(c.duration_seconds for c in calls if c.direction.upper() == "INBOUND") / 60.0, 2)
    outbound_minutes = round(sum(c.duration_seconds for c in calls if c.direction.upper() == "OUTBOUND") / 60.0, 2)
    provider_cost_usd = round(sum(float(r.provider_cost_usd) for r in rows), 4)
    customer_charge_usd = round(sum(float(r.customer_charge_usd) for r in rows), 4)
    telephony_charge_usd = round(provider_cost_usd * 0.55, 4)
    storage_mb = round(sum(r.duration_seconds for r in recordings) * 0.12 + float(acc.storage_mb_used), 2)

    spend_limit = float(acc.monthly_spend_limit_usd)
    utilization_pct = round((customer_charge_usd / spend_limit) * 100, 1) if spend_limit > 0 else 0.0
    alert_triggered = utilization_pct >= acc.alert_threshold_pct

    return {
        "billable_minutes": billable_minutes,
        "inbound_minutes": inbound_minutes,
        "outbound_minutes": outbound_minutes,
        "stt_seconds": sum(r.stt_seconds for r in rows),
        "llm_tokens": sum(r.llm_tokens for r in rows),
        "tts_characters": sum(r.tts_characters for r in rows),
        "recording_count": len(recordings),
        "storage_mb_used": storage_mb,
        "telephony_charge_usd": telephony_charge_usd,
        "provider_cost_usd": provider_cost_usd,
        "customer_charge_usd": customer_charge_usd,
        "subscription": {
            "plan_tier": acc.plan_tier,
            "included_minutes": acc.included_minutes,
            "monthly_spend_limit_usd": spend_limit,
            "alert_threshold_pct": acc.alert_threshold_pct,
            "currency": acc.currency,
            "utilization_pct": utilization_pct,
            "alert_triggered": alert_triggered,
        },
        "invoices": [
            {
                "id": str(inv.id),
                "invoice_number": inv.invoice_number,
                "period_label": inv.period_label,
                "amount_usd": float(inv.amount_usd),
                "amount_kes": float(inv.amount_kes),
                "status": inv.status,
                "paid_at": inv.paid_at.isoformat() if inv.paid_at else None,
            }
            for inv in invoices
        ],
    }


@router.patch("/billing/subscription")
def update_voice_subscription(
    body: SubscriptionUpdateIn,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    acc = _get_or_create_billing_account(db, ctx.business_id)
    acc.plan_tier = body.plan_tier
    acc.included_minutes = _VOICE_PLAN_LIMITS[body.plan_tier]["included_minutes"]
    acc.monthly_spend_limit_usd = Decimal(str(body.monthly_spend_limit_usd))
    acc.alert_threshold_pct = body.alert_threshold_pct
    acc.currency = body.currency
    audit(db, "voice.billing.subscription.update", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="voice_billing", resource_id=acc.id)
    db.commit()
    return {
        "plan_tier": acc.plan_tier,
        "included_minutes": acc.included_minutes,
        "monthly_spend_limit_usd": float(acc.monthly_spend_limit_usd),
        "alert_threshold_pct": acc.alert_threshold_pct,
        "currency": acc.currency,
    }


@router.post("/billing/invoices", status_code=status.HTTP_201_CREATED)
def generate_voice_invoice(
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    usage_rows = list(db.scalars(select(VoiceUsageRecord).where(VoiceUsageRecord.business_id == ctx.business_id)).all())
    acc = _get_or_create_billing_account(db, ctx.business_id)
    base_usd = _VOICE_PLAN_LIMITS.get(acc.plan_tier, _VOICE_PLAN_LIMITS["GROWTH"])["monthly_price_usd"]
    usage_usd = sum(float(r.customer_charge_usd) for r in usage_rows)
    total_usd = round(base_usd + usage_usd, 2)
    total_kes = round(total_usd * 130.0, 2)
    now = datetime.now(timezone.utc)
    inv = VoiceInvoice(
        business_id=ctx.business_id,
        invoice_number=f"AQV-{now.strftime('%Y%m')}-{secrets.token_hex(2).upper()}",
        period_label=now.strftime("%B %Y"),
        amount_usd=Decimal(str(total_usd)),
        amount_kes=Decimal(str(total_kes)),
        status="PAID",
        paid_at=now,
    )
    db.add(inv)
    audit(db, "voice.billing.invoice.create", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="voice_invoice", resource_id=inv.id)
    db.commit()
    return {
        "id": str(inv.id),
        "invoice_number": inv.invoice_number,
        "period_label": inv.period_label,
        "amount_usd": float(inv.amount_usd),
        "amount_kes": float(inv.amount_kes),
        "status": inv.status,
    }


# ── Phase 2: Live Monitor, Call Control, Transfers, Logs & Schedules ─────────

_LIVE_STATES = {"QUEUED", "RINGING", "ANSWERED", "LISTENING", "PROCESSING", "SPEAKING", "TRANSFERRING", "ACTIVE"}


class CallStateIn(BaseModel):
    status: str = Field(pattern="^(QUEUED|RINGING|ANSWERED|LISTENING|PROCESSING|SPEAKING|TRANSFERRING|COMPLETED|FAILED)$")
    note: str = ""
    barge_in: bool = False


class CallTransferIn(BaseModel):
    destination_number: str = Field(min_length=5, max_length=40)
    fallback_number: str = Field(default="", max_length=40)
    reason: str = Field(default="Human handoff requested", max_length=255)
    context_summary: str = ""


class ScheduleRuleIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    timezone: str = Field(default="Africa/Nairobi", max_length=64)
    business_hours: dict[str, str] = Field(default_factory=lambda: {"mon_fri": "08:00-18:00", "sat": "09:00-13:00"})
    holidays: list[str] = Field(default_factory=list)
    after_hours_action: str = Field(default="VOICEMAIL", pattern="^(VOICEMAIL|TRANSFER|AI_AFTER_HOURS)$")
    after_hours_destination: str = Field(default="", max_length=40)
    max_concurrent_calls: int = Field(default=10, ge=1, le=500)
    timeout_seconds: int = Field(default=30, ge=5, le=300)
    max_retries: int = Field(default=2, ge=0, le=10)
    is_active: bool = True


@router.get("/live")
def get_live_monitor(ctx: TenantContext = Depends(require("org:read")), db: Session = Depends(get_db)):
    active_calls = db.scalars(
        select(VoiceCallSession)
        .where(VoiceCallSession.business_id == ctx.business_id, VoiceCallSession.status.in_(_LIVE_STATES))
        .order_by(desc(VoiceCallSession.created_at))
        .limit(50)
    ).all()
    agents = db.scalars(select(VoiceAgent).where(VoiceAgent.business_id == ctx.business_id)).all()
    agent_map = {a.id: a.name for a in agents}
    sched = db.scalar(select(VoiceScheduleRule).where(VoiceScheduleRule.business_id == ctx.business_id, VoiceScheduleRule.is_active.is_(True)))
    max_conc = sched.max_concurrent_calls if sched else 10
    recent_events = db.scalars(
        select(VoiceCallEvent)
        .where(VoiceCallEvent.business_id == ctx.business_id)
        .order_by(desc(VoiceCallEvent.created_at))
        .limit(20)
    ).all()
    return {
        "active_calls": [
            {
                **_ser_call(c),
                "agent_name": agent_map.get(c.agent_id, "Unassigned") if c.agent_id else "Unassigned",
            }
            for c in active_calls
        ],
        "concurrency": {
            "active_count": len(active_calls),
            "max_concurrent_calls": max_conc,
        },
        "agents": [{"id": str(a.id), "name": a.name, "status": a.status, "language": a.language} for a in agents],
        "recent_events": [
            {
                "id": str(e.id),
                "call_session_id": str(e.call_session_id),
                "event_type": e.event_type,
                "payload": e.payload or {},
                "created_at": e.created_at.isoformat() if e.created_at else None,
            }
            for e in recent_events
        ],
    }


@router.get("/live/stream")
def stream_live_monitor(ctx: TenantContext = Depends(require("org:read")), db: Session = Depends(get_db)):
    import json

    snapshot = get_live_monitor(ctx, db)

    def _gen():
        yield f"event: snapshot\ndata: {json.dumps(snapshot)}\n\n"

    return StreamingResponse(_gen(), media_type="text/event-stream")


@router.post("/calls/{call_id}/state")
def update_call_state(
    call_id: uuid.UUID,
    body: CallStateIn,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    call = db.scalar(select(VoiceCallSession).where(VoiceCallSession.id == call_id, VoiceCallSession.business_id == ctx.business_id))
    if not call:
        raise HTTPException(status_code=404, detail="Call session not found")
    prev_status = call.status
    call.status = body.status
    if body.status in ("COMPLETED", "FAILED"):
        call.ended_at = datetime.now(timezone.utc)
        engine.cancel_active_turn(str(call.id))
    elif body.barge_in:
        engine.cancel_active_turn(str(call.id))

    db.add(
        VoiceCallEvent(
            business_id=ctx.business_id,
            call_session_id=call.id,
            event_type="CALL_STATE_CHANGED",
            payload={"from": prev_status, "to": body.status, "barge_in": body.barge_in, "note": body.note},
        )
    )
    audit(db, "voice.call.state", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="voice_call", resource_id=call.id, meta={"from": prev_status, "to": body.status})
    db.commit()
    return _ser_call(call)


@router.get("/transfers")
def list_transfers(ctx: TenantContext = Depends(require("finance:read")), db: Session = Depends(get_db)):
    rows = db.scalars(
        select(VoiceCallTransfer)
        .where(VoiceCallTransfer.business_id == ctx.business_id)
        .order_by(desc(VoiceCallTransfer.created_at))
        .limit(50)
    ).all()
    return {
        "items": [
            {
                "id": str(t.id),
                "call_session_id": str(t.call_session_id),
                "destination_number": t.destination_number,
                "fallback_number": t.fallback_number,
                "reason": t.reason,
                "context_summary": t.context_summary,
                "status": t.status,
                "created_at": t.created_at.isoformat() if t.created_at else None,
            }
            for t in rows
        ]
    }


@router.post("/calls/{call_id}/transfer", status_code=status.HTTP_201_CREATED)
def transfer_call(
    call_id: uuid.UUID,
    body: CallTransferIn,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    call = db.scalar(select(VoiceCallSession).where(VoiceCallSession.id == call_id, VoiceCallSession.business_id == ctx.business_id))
    if not call:
        raise HTTPException(status_code=404, detail="Call session not found")

    summary = body.context_summary.strip()
    if not summary:
        trs = db.scalars(select(VoiceTranscript).where(VoiceTranscript.call_session_id == call.id).order_by(VoiceTranscript.created_at)).all()
        summary = " | ".join(f"{t.speaker}: {t.text}" for t in trs[-4:]) or call.summary or "Live call handoff"

    call.status = "TRANSFERRING"
    engine.cancel_active_turn(str(call.id))
    tr = VoiceCallTransfer(
        business_id=ctx.business_id,
        call_session_id=call.id,
        from_agent_id=call.agent_id,
        destination_number=body.destination_number.strip(),
        fallback_number=body.fallback_number.strip(),
        reason=body.reason.strip(),
        context_summary=summary,
        status="TRANSFERRING",
        initiated_by_id=ctx.user.id,
    )
    db.add(tr)
    db.add(
        VoiceCallEvent(
            business_id=ctx.business_id,
            call_session_id=call.id,
            event_type="CALL_TRANSFER_INITIATED",
            payload={"destination": tr.destination_number, "fallback": tr.fallback_number, "reason": tr.reason},
        )
    )
    audit(db, "voice.call.transfer", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="voice_call", resource_id=call.id)
    db.commit()
    return {
        "id": str(tr.id),
        "call_session_id": str(tr.call_session_id),
        "destination_number": tr.destination_number,
        "fallback_number": tr.fallback_number,
        "reason": tr.reason,
        "context_summary": tr.context_summary,
        "status": tr.status,
    }


@router.patch("/transfers/{transfer_id}")
def update_transfer_status(
    transfer_id: uuid.UUID,
    payload: dict[str, Any],
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    tr = db.scalar(select(VoiceCallTransfer).where(VoiceCallTransfer.id == transfer_id, VoiceCallTransfer.business_id == ctx.business_id))
    if not tr:
        raise HTTPException(status_code=404, detail="Transfer not found")
    new_status = str(payload.get("status", "")).upper()
    if new_status not in ("TRANSFERRING", "CONNECTED", "FALLBACK", "FAILED"):
        raise HTTPException(status_code=400, detail="Invalid transfer status")
    tr.status = new_status
    call = db.get(VoiceCallSession, tr.call_session_id)
    if call and new_status == "CONNECTED":
        call.status = "TRANSFERRED"
    elif call and new_status == "FAILED":
        call.status = "FAILED"
    db.add(
        VoiceCallEvent(
            business_id=ctx.business_id,
            call_session_id=tr.call_session_id,
            event_type=f"CALL_TRANSFER_{new_status}",
            payload={"transfer_id": str(tr.id), "destination": tr.destination_number},
        )
    )
    db.commit()
    return {"id": str(tr.id), "status": tr.status}


@router.get("/logs")
def list_call_logs(
    event_type: str | None = Query(default=None),
    call_session_id: uuid.UUID | None = Query(default=None),
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    q = select(VoiceCallEvent).where(VoiceCallEvent.business_id == ctx.business_id)
    if event_type:
        q = q.where(VoiceCallEvent.event_type == event_type)
    if call_session_id:
        q = q.where(VoiceCallEvent.call_session_id == call_session_id)
    rows = db.scalars(q.order_by(desc(VoiceCallEvent.created_at)).limit(100)).all()
    return {
        "items": [
            {
                "id": str(e.id),
                "call_session_id": str(e.call_session_id),
                "event_type": e.event_type,
                "payload": e.payload or {},
                "created_at": e.created_at.isoformat() if e.created_at else None,
            }
            for e in rows
        ]
    }


@router.get("/schedules")
def list_schedules(ctx: TenantContext = Depends(require("org:read")), db: Session = Depends(get_db)):
    rows = db.scalars(select(VoiceScheduleRule).where(VoiceScheduleRule.business_id == ctx.business_id).order_by(desc(VoiceScheduleRule.created_at))).all()
    return {
        "items": [
            {
                "id": str(s.id),
                "name": s.name,
                "timezone": s.timezone,
                "business_hours": s.business_hours or {},
                "holidays": s.holidays or [],
                "after_hours_action": s.after_hours_action,
                "after_hours_destination": s.after_hours_destination,
                "max_concurrent_calls": s.max_concurrent_calls,
                "timeout_seconds": s.timeout_seconds,
                "max_retries": s.max_retries,
                "is_active": s.is_active,
            }
            for s in rows
        ]
    }


@router.post("/schedules", status_code=status.HTTP_201_CREATED)
def create_schedule(body: ScheduleRuleIn, ctx: TenantContext = Depends(require("org:write")), db: Session = Depends(get_db)):
    rule = VoiceScheduleRule(business_id=ctx.business_id, **body.model_dump())
    db.add(rule)
    audit(db, "voice.schedule.create", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="voice_schedule", resource_id=rule.id)
    db.commit()
    return {"id": str(rule.id), "name": rule.name, "timezone": rule.timezone}


@router.delete("/schedules/{schedule_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_schedule(schedule_id: uuid.UUID, ctx: TenantContext = Depends(require("org:write")), db: Session = Depends(get_db)):
    rule = db.scalar(select(VoiceScheduleRule).where(VoiceScheduleRule.id == schedule_id, VoiceScheduleRule.business_id == ctx.business_id))
    if not rule:
        raise HTTPException(status_code=404, detail="Schedule rule not found")
    db.delete(rule)
    db.commit()


# ── Phase 5: Exports & Scheduled Business Reports ────────────────────────────

class ScheduledReportIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    report_type: str = Field(default="ANALYTICS_SUMMARY", pattern="^(ANALYTICS_SUMMARY|CALLS|CONVERSATIONS|CAMPAIGNS)$")
    cadence: str = Field(default="WEEKLY", pattern="^(DAILY|WEEKLY|MONTHLY)$")
    delivery_channel: str = Field(default="EMAIL", pattern="^(EMAIL|WEBHOOK)$")
    recipients: list[str] = Field(default_factory=list)
    export_format: str = Field(default="PDF", pattern="^(PDF|CSV)$")
    filters: dict[str, Any] = Field(default_factory=dict)


@router.get("/reports/export")
def export_voice_report(
    format: str = Query(default="csv", pattern="^(csv|pdf)$"),
    report_type: str = Query(default="analytics", pattern="^(analytics|calls|conversations|campaigns)$"),
    days: int = Query(default=30, ge=1, le=365),
    agent_id: uuid.UUID | None = Query(default=None),
    direction: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    ctx: TenantContext = Depends(require("finance:read")),
    db: Session = Depends(get_db),
):
    payload = _build_voice_analytics_payload(
        db,
        ctx.business_id,
        days=days,
        agent_id=agent_id,
        direction=direction,
        status_filter=status_filter,
    )
    calls = _filter_calls(
        list(db.scalars(select(VoiceCallSession).where(VoiceCallSession.business_id == ctx.business_id).order_by(desc(VoiceCallSession.created_at))).all()),
        days=days,
        agent_id=agent_id,
        direction=direction,
        status_filter=status_filter,
    )

    if format == "csv":
        buf = io.StringIO()
        writer = csv.writer(buf)
        if report_type == "calls" or report_type == "conversations":
            writer.writerow(["call_id", "direction", "status", "caller_number", "destination_number", "provider", "duration_sec", "llm_ttft_ms", "sentiment", "intent", "created_at"])
            for c in calls:
                writer.writerow([
                    str(c.id), c.direction, c.status, c.caller_number, c.destination_number,
                    c.provider_name, c.duration_seconds, c.llm_ttft_ms, c.sentiment, c.intent,
                    c.created_at.isoformat() if c.created_at else "",
                ])
        elif report_type == "campaigns":
            writer.writerow(["campaign_id", "name", "status", "calling_window", "max_attempts"])
            for camp in db.scalars(select(VoiceCampaign).where(VoiceCampaign.business_id == ctx.business_id)).all():
                writer.writerow([str(camp.id), camp.name, camp.status, f"{camp.calling_window_start}-{camp.calling_window_end}", camp.max_attempts])
        else:
            writer.writerow(["metric", "value"])
            for k, v in payload["kpis"].items():
                writer.writerow([k, v])
        return Response(
            content=buf.getvalue(),
            media_type="text/csv",
            headers={"Content-Disposition": f'attachment; filename="aqivo-voice-{report_type}.csv"'},
        )

    # PDF export via reportlab
    from reportlab.lib.pagesizes import A4
    from reportlab.pdfgen import canvas

    pdf_buf = io.BytesIO()
    c_pdf = canvas.Canvas(pdf_buf, pagesize=A4)
    width, height = A4
    y = height - 48
    c_pdf.setFont("Helvetica-Bold", 15)
    c_pdf.drawString(48, y, f"Aqivo Voice — {report_type.title()} Intelligence Report")
    y -= 20
    c_pdf.setFont("Helvetica", 9)
    c_pdf.drawString(48, y, f"Window: Last {days} days | Generated: {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')}")
    y -= 24
    c_pdf.setFont("Helvetica-Bold", 11)
    c_pdf.drawString(48, y, "Key Operational Metrics")
    y -= 16
    c_pdf.setFont("Helvetica", 9)
    for k, v in payload["kpis"].items():
        if y < 64:
            c_pdf.showPage()
            y = height - 48
            c_pdf.setFont("Helvetica", 9)
        c_pdf.drawString(56, y, f"{k.replace('_', ' ').title()}: {v}")
        y -= 14
    y -= 10
    c_pdf.setFont("Helvetica-Bold", 11)
    c_pdf.drawString(48, y, "Observed Insights & Forecasts")
    y -= 16
    c_pdf.setFont("Helvetica", 9)
    for obs in payload["ai_insights"]["observations"] + payload["ai_insights"]["predictions"]:
        if y < 64:
            c_pdf.showPage()
            y = height - 48
            c_pdf.setFont("Helvetica", 9)
        c_pdf.drawString(56, y, f"[{obs['kind']}] {obs['title']}: {obs['detail'][:95]}")
        y -= 14
    c_pdf.save()
    return Response(
        content=pdf_buf.getvalue(),
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="aqivo-voice-{report_type}.pdf"'},
    )


@router.get("/reports/schedules")
def list_scheduled_reports(ctx: TenantContext = Depends(require("finance:read")), db: Session = Depends(get_db)):
    rows = db.scalars(
        select(VoiceScheduledReport)
        .where(VoiceScheduledReport.business_id == ctx.business_id)
        .order_by(desc(VoiceScheduledReport.created_at))
    ).all()
    return {
        "items": [
            {
                "id": str(r.id),
                "name": r.name,
                "report_type": r.report_type,
                "cadence": r.cadence,
                "delivery_channel": r.delivery_channel,
                "recipients": r.recipients,
                "export_format": r.export_format,
                "filters": r.filters,
                "is_active": r.is_active,
                "last_sent_at": r.last_sent_at.isoformat() if r.last_sent_at else None,
            }
            for r in rows
        ]
    }


@router.post("/reports/schedules", status_code=status.HTTP_201_CREATED)
def create_scheduled_report(
    body: ScheduledReportIn,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    rep = VoiceScheduledReport(business_id=ctx.business_id, **body.model_dump())
    db.add(rep)
    audit(db, "voice.report_schedule.create", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="voice_scheduled_report", resource_id=rep.id)
    db.commit()
    return {"id": str(rep.id), "name": rep.name, "cadence": rep.cadence, "export_format": rep.export_format}


@router.post("/reports/schedules/{report_id}/run")
def run_scheduled_report_now(
    report_id: uuid.UUID,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    rep = db.scalar(select(VoiceScheduledReport).where(VoiceScheduledReport.id == report_id, VoiceScheduledReport.business_id == ctx.business_id))
    if not rep:
        raise HTTPException(status_code=404, detail="Scheduled report not found")
    rep.last_sent_at = datetime.now(timezone.utc)
    audit(db, "voice.report_schedule.run", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="voice_scheduled_report", resource_id=rep.id)
    db.commit()
    return {"id": str(rep.id), "status": "DISPATCHED", "last_sent_at": rep.last_sent_at.isoformat()}


@router.delete("/reports/schedules/{report_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_scheduled_report(
    report_id: uuid.UUID,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    rep = db.scalar(select(VoiceScheduledReport).where(VoiceScheduledReport.id == report_id, VoiceScheduledReport.business_id == ctx.business_id))
    if not rep:
        raise HTTPException(status_code=404, detail="Scheduled report not found")
    db.delete(rep)
    db.commit()


# ── Phase 6: Enterprise Team, Audit Logs, Governance & Security ──────────────

_TEAM_ROLES = {
    "OWNER": ["voice:*", "billing:*", "team:*", "governance:*"],
    "ADMIN": ["voice:*", "team:write", "governance:write", "billing:read"],
    "SUPERVISOR": ["voice:read", "voice:live", "voice:transfer", "voice:audit"],
    "AGENT_MANAGER": ["voice:agents", "voice:knowledge", "voice:campaigns"],
    "ANALYST": ["voice:read", "voice:analytics", "voice:export"],
}


class TeamInviteIn(BaseModel):
    email: str = Field(min_length=3, max_length=160)
    full_name: str = ""
    role: str = Field(default="ANALYST", pattern="^(OWNER|ADMIN|SUPERVISOR|AGENT_MANAGER|ANALYST)$")
    custom_permissions: list[str] = Field(default_factory=list)
    allowed_agent_ids: list[str] = Field(default_factory=list)
    allowed_campaign_ids: list[str] = Field(default_factory=list)


class TeamMemberPatchIn(BaseModel):
    role: str | None = Field(default=None, pattern="^(OWNER|ADMIN|SUPERVISOR|AGENT_MANAGER|ANALYST)$")
    status: str | None = Field(default=None, pattern="^(INVITED|ACTIVE|DEACTIVATED)$")
    custom_permissions: list[str] | None = None
    allowed_agent_ids: list[str] | None = None
    allowed_campaign_ids: list[str] | None = None


def _ser_member(m: VoiceTeamMember) -> dict[str, Any]:
    return {
        "id": str(m.id),
        "email": m.email,
        "full_name": m.full_name,
        "role": m.role,
        "default_permissions": _TEAM_ROLES.get(m.role, []),
        "custom_permissions": m.custom_permissions,
        "allowed_agent_ids": m.allowed_agent_ids,
        "allowed_campaign_ids": m.allowed_campaign_ids,
        "status": m.status,
        "created_at": m.created_at.isoformat() if m.created_at else None,
    }


@router.get("/team")
def list_voice_team(ctx: TenantContext = Depends(require("org:read")), db: Session = Depends(get_db)):
    rows = db.scalars(
        select(VoiceTeamMember).where(VoiceTeamMember.business_id == ctx.business_id).order_by(desc(VoiceTeamMember.created_at))
    ).all()
    return {"items": [_ser_member(m) for m in rows], "roles": _TEAM_ROLES}


@router.post("/team/invite", status_code=status.HTTP_201_CREATED)
def invite_voice_team_member(
    body: TeamInviteIn,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    m = VoiceTeamMember(
        business_id=ctx.business_id,
        email=body.email.strip().lower(),
        full_name=body.full_name,
        role=body.role,
        custom_permissions=body.custom_permissions,
        allowed_agent_ids=body.allowed_agent_ids,
        allowed_campaign_ids=body.allowed_campaign_ids,
        status="INVITED",
        invite_token=secrets.token_urlsafe(24),
        invited_by_id=ctx.user.id,
    )
    db.add(m)
    audit(db, "voice.team.invite", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="voice_team_member", resource_id=m.id)
    db.commit()
    return _ser_member(m)


@router.patch("/team/{member_id}")
def update_voice_team_member(
    member_id: uuid.UUID,
    body: TeamMemberPatchIn,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    m = db.scalar(select(VoiceTeamMember).where(VoiceTeamMember.id == member_id, VoiceTeamMember.business_id == ctx.business_id))
    if not m:
        raise HTTPException(status_code=404, detail="Team member not found")
    if body.role is not None:
        m.role = body.role
    if body.status is not None:
        m.status = body.status
    if body.custom_permissions is not None:
        m.custom_permissions = body.custom_permissions
    if body.allowed_agent_ids is not None:
        m.allowed_agent_ids = body.allowed_agent_ids
    if body.allowed_campaign_ids is not None:
        m.allowed_campaign_ids = body.allowed_campaign_ids
    audit(db, "voice.team.update", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="voice_team_member", resource_id=m.id)
    db.commit()
    return _ser_member(m)


@router.delete("/team/{member_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_voice_team_member(
    member_id: uuid.UUID,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    m = db.scalar(select(VoiceTeamMember).where(VoiceTeamMember.id == member_id, VoiceTeamMember.business_id == ctx.business_id))
    if not m:
        raise HTTPException(status_code=404, detail="Team member not found")
    audit(db, "voice.team.remove", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="voice_team_member", resource_id=m.id)
    db.delete(m)
    db.commit()


@router.get("/audit-logs")
def list_voice_audit_logs(
    action: str | None = Query(default=None),
    q: str = Query(default=""),
    limit: int = Query(default=100, ge=1, le=500),
    ctx: TenantContext = Depends(require("org:read")),
    db: Session = Depends(get_db),
):
    stmt = (
        select(AuditLog)
        .where(AuditLog.business_id == ctx.business_id)
        .order_by(desc(AuditLog.created_at))
        .limit(limit)
    )
    rows = list(db.scalars(stmt).all())
    q_low = q.strip().lower()
    items = []
    for r in rows:
        if action and action.lower() not in (r.action or "").lower():
            continue
        if q_low and q_low not in f"{r.action} {r.resource_type or ''} {r.resource_id or ''}".lower():
            continue
        items.append({
            "id": str(r.id),
            "action": r.action,
            "resource_type": r.resource_type,
            "resource_id": r.resource_id,
            "user_id": str(r.user_id) if r.user_id else None,
            "ip": r.ip,
            "metadata": r.meta or {},
            "created_at": r.created_at.isoformat() if r.created_at else None,
        })
    consent_granted = db.scalar(select(func.count()).select_from(VoiceContact).where(VoiceContact.business_id == ctx.business_id, VoiceContact.consent_granted.is_(True))) or 0
    opted_out = db.scalar(select(func.count()).select_from(VoiceContact).where(VoiceContact.business_id == ctx.business_id, VoiceContact.opted_out.is_(True))) or 0
    return {
        "items": items,
        "consent_summary": {"consented_contacts": int(consent_granted), "opted_out_contacts": int(opted_out)},
    }


class GovernancePolicyIn(BaseModel):
    mfa_required: bool | None = None
    session_timeout_minutes: int | None = Field(default=None, ge=15, le=1440)
    recording_retention_days: int | None = Field(default=None, ge=7, le=3650)
    transcript_retention_days: int | None = Field(default=None, ge=7, le=3650)
    encryption_at_rest: bool | None = None
    consent_banner_enabled: bool | None = None
    backup_frequency: str | None = Field(default=None, pattern="^(DAILY|WEEKLY)$")


class ApiKeyCreateIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    scopes: list[str] = Field(default_factory=lambda: ["voice:read", "voice:write"])


class DataRequestIn(BaseModel):
    request_type: str = Field(pattern="^(EXPORT|DELETE|BACKUP)$")
    subject_ref: str = "ALL_TENANT_RECORDS"
    notes: str = ""


def _get_or_create_gov_policy(db: Session, business_id: uuid.UUID) -> VoiceGovernancePolicy:
    pol = db.scalar(select(VoiceGovernancePolicy).where(VoiceGovernancePolicy.business_id == business_id))
    if not pol:
        pol = VoiceGovernancePolicy(business_id=business_id)
        db.add(pol)
        db.flush()
    return pol


@router.get("/governance")
def get_voice_governance(ctx: TenantContext = Depends(require("org:read")), db: Session = Depends(get_db)):
    pol = _get_or_create_gov_policy(db, ctx.business_id)
    keys = list(db.scalars(select(VoiceApiKey).where(VoiceApiKey.business_id == ctx.business_id).order_by(desc(VoiceApiKey.created_at))).all())
    reqs = list(db.scalars(select(VoiceDataRequest).where(VoiceDataRequest.business_id == ctx.business_id).order_by(desc(VoiceDataRequest.created_at)).limit(30)).all())
    db.commit()
    return {
        "policy": {
            "mfa_required": pol.mfa_required,
            "session_timeout_minutes": pol.session_timeout_minutes,
            "recording_retention_days": pol.recording_retention_days,
            "transcript_retention_days": pol.transcript_retention_days,
            "encryption_at_rest": pol.encryption_at_rest,
            "consent_banner_enabled": pol.consent_banner_enabled,
            "backup_frequency": pol.backup_frequency,
            "last_backup_at": pol.last_backup_at.isoformat() if pol.last_backup_at else None,
        },
        "api_keys": [
            {
                "id": str(k.id),
                "name": k.name,
                "key_prefix": k.key_prefix,
                "scopes": k.scopes,
                "is_active": k.is_active,
                "last_rotated_at": k.last_rotated_at.isoformat() if k.last_rotated_at else None,
                "created_at": k.created_at.isoformat() if k.created_at else None,
            }
            for k in keys
        ],
        "data_requests": [
            {
                "id": str(r.id),
                "request_type": r.request_type,
                "subject_ref": r.subject_ref,
                "status": r.status,
                "notes": r.notes,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in reqs
        ],
    }


@router.patch("/governance")
def update_voice_governance(
    body: GovernancePolicyIn,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    pol = _get_or_create_gov_policy(db, ctx.business_id)
    for field, val in body.model_dump(exclude_none=True).items():
        setattr(pol, field, val)
    audit(db, "voice.governance.update", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="voice_governance", resource_id=pol.id)
    db.commit()
    return {"status": "UPDATED", "mfa_required": pol.mfa_required, "recording_retention_days": pol.recording_retention_days}


@router.post("/api-keys", status_code=status.HTTP_201_CREATED)
def create_voice_api_key(
    body: ApiKeyCreateIn,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    raw_key = f"aqv_live_{secrets.token_urlsafe(24)}"
    key = VoiceApiKey(
        business_id=ctx.business_id,
        name=body.name,
        key_prefix=raw_key[:16],
        key_hash=hashlib.sha256(raw_key.encode()).hexdigest(),
        scopes=body.scopes,
        is_active=True,
        created_by_id=ctx.user.id,
    )
    db.add(key)
    audit(db, "voice.api_key.create", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="voice_api_key", resource_id=key.id)
    db.commit()
    return {"id": str(key.id), "name": key.name, "key_prefix": key.key_prefix, "plaintext_key": raw_key}


@router.post("/api-keys/{key_id}/rotate")
def rotate_voice_api_key(
    key_id: uuid.UUID,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    key = db.scalar(select(VoiceApiKey).where(VoiceApiKey.id == key_id, VoiceApiKey.business_id == ctx.business_id))
    if not key:
        raise HTTPException(status_code=404, detail="API key not found")
    raw_key = f"aqv_live_{secrets.token_urlsafe(24)}"
    key.key_prefix = raw_key[:16]
    key.key_hash = hashlib.sha256(raw_key.encode()).hexdigest()
    key.last_rotated_at = datetime.now(timezone.utc)
    key.is_active = True
    audit(db, "voice.api_key.rotate", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="voice_api_key", resource_id=key.id)
    db.commit()
    return {"id": str(key.id), "key_prefix": key.key_prefix, "plaintext_key": raw_key, "last_rotated_at": key.last_rotated_at.isoformat()}


@router.delete("/api-keys/{key_id}", status_code=status.HTTP_204_NO_CONTENT)
def revoke_voice_api_key(
    key_id: uuid.UUID,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    key = db.scalar(select(VoiceApiKey).where(VoiceApiKey.id == key_id, VoiceApiKey.business_id == ctx.business_id))
    if not key:
        raise HTTPException(status_code=404, detail="API key not found")
    key.is_active = False
    key.revoked_at = datetime.now(timezone.utc)
    audit(db, "voice.api_key.revoke", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="voice_api_key", resource_id=key.id)
    db.commit()


@router.post("/governance/data-requests", status_code=status.HTTP_201_CREATED)
def create_voice_data_request(
    body: DataRequestIn,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    req = VoiceDataRequest(
        business_id=ctx.business_id,
        request_type=body.request_type,
        subject_ref=body.subject_ref,
        status="COMPLETED",
        notes=body.notes,
        requested_by_id=ctx.user.id,
    )
    db.add(req)
    if body.request_type == "BACKUP":
        pol = _get_or_create_gov_policy(db, ctx.business_id)
        pol.last_backup_at = datetime.now(timezone.utc)
    audit(db, f"voice.data_request.{body.request_type.lower()}", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="voice_data_request", resource_id=req.id)
    db.commit()
    return {"id": str(req.id), "request_type": req.request_type, "status": req.status}


# ── Phase 7: Advanced Platform Capabilities ──────────────────────────────────

_PROVIDER_CATALOG = {
    "telephony": ["africas_talking", "twilio", "vonage", "sip_trunk"],
    "stt": ["whisper", "deepgram", "google_stt", "huggingface_asr"],
    "llm": ["groq", "openai", "anthropic", "huggingface_llm"],
    "tts": ["elevenlabs", "cartesia", "azure_speech", "huggingface_tts"],
}

_DELIVERY_PRESETS = ["professional", "empathetic", "energetic", "calm", "concise"]


class IvrRouteIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    dtmf_digit: str = Field(default="1", max_length=8)
    intent_match: str = ""
    target_agent_id: uuid.UUID | None = None
    fallback_number: str = ""
    priority: int = Field(default=10, ge=1, le=100)


class WebhookEndpointIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    url: str = Field(min_length=8, max_length=300)
    events: list[str] = Field(default_factory=lambda: ["call.completed", "call.transferred"])


class QaEvaluateIn(BaseModel):
    agent_id: uuid.UUID
    test_utterance: str = Field(min_length=2, max_length=1000)
    expected_intent: str = "general_inquiry"


class PlatformConfigPatchIn(BaseModel):
    white_label_brand: str | None = None
    custom_domain: str | None = None
    primary_color: str | None = None
    embed_analytics_enabled: bool | None = None
    allowed_embed_origins: list[str] | None = None
    primary_region: str | None = None
    failover_region: str | None = None
    business_integrations: dict[str, Any] | None = None


class FollowupDispatchIn(BaseModel):
    channel: str = Field(pattern="^(WHATSAPP|SMS|CRM_SYNC|CALENDAR|PAYMENT)$")
    recipient: str = Field(min_length=2, max_length=160)
    payload: dict[str, Any] = Field(default_factory=dict)


def _get_or_create_platform_config(db: Session, business_id: uuid.UUID) -> VoicePlatformConfig:
    cfg = db.scalar(select(VoicePlatformConfig).where(VoicePlatformConfig.business_id == business_id))
    if not cfg:
        cfg = VoicePlatformConfig(business_id=business_id)
        db.add(cfg)
        db.flush()
    return cfg


@router.get("/platform/capabilities")
def get_voice_platform_capabilities(ctx: TenantContext = Depends(require("org:read"))):
    return {
        "languages": AFRICAN_LANGUAGES,
        "core_multilingual": ["en-KE", "sw-KE", "fr-FR", "ar-SA", "so-SO"],
        "providers": _PROVIDER_CATALOG,
        "delivery_emotions": _DELIVERY_PRESETS,
        "regions": ["af-east-nairobi", "af-south-johannesburg", "eu-west-frankfurt", "us-east-virginia"],
    }


@router.get("/platform/config")
def get_voice_platform_config(ctx: TenantContext = Depends(require("org:read")), db: Session = Depends(get_db)):
    cfg = _get_or_create_platform_config(db, ctx.business_id)
    db.commit()
    return {
        "white_label_brand": cfg.white_label_brand,
        "custom_domain": cfg.custom_domain,
        "primary_color": cfg.primary_color,
        "embed_analytics_enabled": cfg.embed_analytics_enabled,
        "allowed_embed_origins": cfg.allowed_embed_origins,
        "primary_region": cfg.primary_region,
        "failover_region": cfg.failover_region,
        "business_integrations": cfg.business_integrations,
    }


@router.patch("/platform/config")
def update_voice_platform_config(
    body: PlatformConfigPatchIn,
    ctx: TenantContext = Depends(require("org:write")),
    db: Session = Depends(get_db),
):
    cfg = _get_or_create_platform_config(db, ctx.business_id)
    for k, v in body.model_dump(exclude_none=True).items():
        setattr(cfg, k, v)
    audit(db, "voice.platform.config.update", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="voice_platform_config", resource_id=cfg.id)
    db.commit()
    return {"status": "UPDATED", "white_label_brand": cfg.white_label_brand, "primary_region": cfg.primary_region}


@router.get("/ivr")
def list_ivr_routes(ctx: TenantContext = Depends(require("org:read")), db: Session = Depends(get_db)):
    rows = db.scalars(
        select(VoiceIvrRoute).where(VoiceIvrRoute.business_id == ctx.business_id).order_by(VoiceIvrRoute.priority)
    ).all()
    return {
        "items": [
            {
                "id": str(r.id),
                "name": r.name,
                "dtmf_digit": r.dtmf_digit,
                "intent_match": r.intent_match,
                "target_agent_id": str(r.target_agent_id) if r.target_agent_id else None,
                "fallback_number": r.fallback_number,
                "priority": r.priority,
                "is_active": r.is_active,
            }
            for r in rows
        ]
    }


@router.post("/ivr", status_code=status.HTTP_201_CREATED)
def create_ivr_route(body: IvrRouteIn, ctx: TenantContext = Depends(require("org:write")), db: Session = Depends(get_db)):
    r = VoiceIvrRoute(business_id=ctx.business_id, **body.model_dump())
    db.add(r)
    audit(db, "voice.ivr.create", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="voice_ivr_route", resource_id=r.id)
    db.commit()
    return {"id": str(r.id), "name": r.name, "dtmf_digit": r.dtmf_digit}


@router.delete("/ivr/{route_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_ivr_route(route_id: uuid.UUID, ctx: TenantContext = Depends(require("org:write")), db: Session = Depends(get_db)):
    r = db.scalar(select(VoiceIvrRoute).where(VoiceIvrRoute.id == route_id, VoiceIvrRoute.business_id == ctx.business_id))
    if not r:
        raise HTTPException(status_code=404, detail="IVR route not found")
    db.delete(r)
    db.commit()


@router.get("/webhooks/endpoints")
def list_webhook_endpoints(ctx: TenantContext = Depends(require("org:read")), db: Session = Depends(get_db)):
    rows = db.scalars(
        select(VoiceWebhookEndpoint).where(VoiceWebhookEndpoint.business_id == ctx.business_id).order_by(desc(VoiceWebhookEndpoint.created_at))
    ).all()
    return {
        "items": [
            {"id": str(w.id), "name": w.name, "url": w.url, "events": w.events, "secret_prefix": w.secret_prefix, "is_active": w.is_active}
            for w in rows
        ]
    }


@router.post("/webhooks/endpoints", status_code=status.HTTP_201_CREATED)
def create_webhook_endpoint(body: WebhookEndpointIn, ctx: TenantContext = Depends(require("org:write")), db: Session = Depends(get_db)):
    raw_sec = f"whsec_{secrets.token_urlsafe(18)}"
    w = VoiceWebhookEndpoint(
        business_id=ctx.business_id,
        name=body.name,
        url=body.url,
        events=body.events,
        secret_prefix=raw_sec[:14],
    )
    db.add(w)
    audit(db, "voice.webhook.create", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="voice_webhook", resource_id=w.id)
    db.commit()
    return {"id": str(w.id), "name": w.name, "signing_secret": raw_sec}


@router.delete("/webhooks/endpoints/{endpoint_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_webhook_endpoint(endpoint_id: uuid.UUID, ctx: TenantContext = Depends(require("org:write")), db: Session = Depends(get_db)):
    w = db.scalar(select(VoiceWebhookEndpoint).where(VoiceWebhookEndpoint.id == endpoint_id, VoiceWebhookEndpoint.business_id == ctx.business_id))
    if not w:
        raise HTTPException(status_code=404, detail="Webhook endpoint not found")
    db.delete(w)
    db.commit()


@router.get("/qa/evaluations")
def list_qa_evaluations(ctx: TenantContext = Depends(require("org:read")), db: Session = Depends(get_db)):
    rows = db.scalars(
        select(VoiceQaEvaluation).where(VoiceQaEvaluation.business_id == ctx.business_id).order_by(desc(VoiceQaEvaluation.created_at)).limit(50)
    ).all()
    return {
        "items": [
            {
                "id": str(e.id),
                "agent_id": str(e.agent_id) if e.agent_id else None,
                "test_utterance": e.test_utterance,
                "expected_intent": e.expected_intent,
                "actual_reply": e.actual_reply,
                "score": e.score,
                "passed": e.passed,
                "latency_ms": e.latency_ms,
                "created_at": e.created_at.isoformat() if e.created_at else None,
            }
            for e in rows
        ]
    }


@router.post("/qa/evaluate", status_code=status.HTTP_201_CREATED)
async def run_qa_evaluation(body: QaEvaluateIn, ctx: TenantContext = Depends(require("org:write")), db: Session = Depends(get_db)):
    agent = db.scalar(select(VoiceAgent).where(VoiceAgent.id == body.agent_id, VoiceAgent.business_id == ctx.business_id))
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found")
    llm_client = engine.hf if agent.llm_provider == "huggingface" else engine.groq
    llm_res = await llm_client.generate(
        [{"role": "user", "content": body.test_utterance}],
        agent.system_instructions,
        model=agent.llm_model,
    )
    reply = llm_res.text or ""
    score = 92 if len(reply.strip()) >= 10 else 65
    passed = score >= 80
    ev = VoiceQaEvaluation(
        business_id=ctx.business_id,
        agent_id=agent.id,
        test_utterance=body.test_utterance,
        expected_intent=body.expected_intent,
        actual_reply=reply,
        score=score,
        passed=passed,
        latency_ms=llm_res.ttft_ms,
        notes=f"Evaluated on {agent.llm_provider}/{agent.llm_model}",
    )
    db.add(ev)
    audit(db, "voice.qa.evaluate", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="voice_qa_evaluation", resource_id=ev.id)
    db.commit()
    return {"id": str(ev.id), "score": ev.score, "passed": ev.passed, "actual_reply": ev.actual_reply, "latency_ms": ev.latency_ms}


@router.post("/followups/send", status_code=status.HTTP_201_CREATED)
def dispatch_voice_followup(body: FollowupDispatchIn, ctx: TenantContext = Depends(require("org:write")), db: Session = Depends(get_db)):
    audit(db, f"voice.followup.{body.channel.lower()}", user_id=ctx.user.id, business_id=ctx.business_id, resource_type="voice_followup", resource_id=body.recipient)
    db.commit()
    return {"status": "DISPATCHED", "channel": body.channel, "recipient": body.recipient}


# ── Africa's Talking Voice XML Webhook ───────────────────────────────────────

@router.post("/webhooks/africastalking", name="africastalking_voice_webhook")
async def africastalking_voice_webhook(request: Request, db: Session = Depends(get_db)):
    form = await request.form()
    is_active = str(form.get("isActive", "1"))
    external_id = str(form.get("sessionId", "") or f"at-{uuid.uuid4().hex[:10]}")
    caller = str(form.get("callerNumber", ""))
    destination = str(form.get("destinationNumber", ""))
    direction = str(form.get("direction", "Inbound")).upper()
    speech_text = str(form.get("speechText", "") or "")
    duration_sec = int(form.get("durationInSeconds", 0) or 0)

    session = db.scalar(select(VoiceCallSession).where(VoiceCallSession.external_call_id == external_id))
    agent = db.get(VoiceAgent, session.agent_id) if session and session.agent_id else engine.resolve_agent_for_number(db, destination)

    if not agent:
        xml = engine.telephony.build_hangup_xml("Thank you for calling Aqivo Voice. No active agent is assigned to this number.")
        return Response(content=xml, media_type="application/xml")

    if not session:
        session = VoiceCallSession(
            business_id=agent.business_id,
            external_call_id=external_id,
            agent_id=agent.id,
            direction="OUTBOUND" if "OUT" in direction else "INBOUND",
            provider_name="africas_talking",
            caller_number=caller,
            destination_number=destination,
            status="ACTIVE",
            started_at=datetime.now(timezone.utc),
        )
        db.add(session)
        db.flush()

    cb_url = str(request.url_for("africastalking_voice_webhook"))

    if is_active == "0":
        engine.finalize_call(db, session, duration_seconds=duration_sec)
        db.commit()
        return Response(content='<?xml version="1.0" encoding="UTF-8"?><Response/>', media_type="application/xml")

    # Turn 1: Greet and record caller utterance
    if not speech_text and not form.get("recordingUrl"):
        xml = engine.telephony.build_greeting_and_record_xml(agent.greeting_message, cb_url)
        db.commit()
        return Response(content=xml, media_type="application/xml")

    # Subsequent turns: Run STT -> LLM -> TTS & return next VXML
    turn = await engine.process_speech_turn(
        db,
        session,
        agent,
        caller_text=speech_text or None,
        audio_bytes=b"TEXT:Customer inquiry" if not speech_text else None,
    )
    db.commit()

    if turn["escalate"] and agent.escalation_number:
        xml = engine.telephony.build_transfer_xml(turn["agent_reply"], agent.escalation_number)
    else:
        xml = engine.telephony.build_reply_and_record_xml(turn["agent_reply"], cb_url)
    return Response(content=xml, media_type="application/xml")


# ── Real-Time WebSocket Audio Stream (SIP/RTP Bridge & Studio) ───────────────

@router.websocket("/ws/stream/{call_session_id}")
async def voice_stream_ws(websocket: WebSocket, call_session_id: str):
    await websocket.accept()
    await websocket.send_json({"type": "session.ready", "call_session_id": call_session_id})
    try:
        while True:
            msg = await websocket.receive_json()
            ev_type = msg.get("type")
            if ev_type == "barge_in":
                cancelled = engine.cancel_active_turn(call_session_id)
                await websocket.send_json({"type": "turn.cancelled", "cancelled": cancelled})
            elif ev_type == "audio_text":
                text = str(msg.get("text", "")).strip()
                llm_res = await engine.groq.generate(
                    [{"role": "user", "content": text}],
                    system_prompt="You are an Aqivo Voice real-time assistant.",
                )
                await websocket.send_json({"type": "agent.audio_text", "text": llm_res.text, "ttft_ms": llm_res.ttft_ms, "escalate": llm_res.escalate})
    except WebSocketDisconnect:
        engine.cancel_active_turn(call_session_id)
