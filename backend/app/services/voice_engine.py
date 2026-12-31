"""Aqivo Voice Orchestration Engine: call lifecycle, VAD/STT/LLM/TTS pipeline, tool guardrails & metering."""
from __future__ import annotations

import asyncio
import os
import uuid
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.voice import (
    VoiceAgent,
    VoiceAgentTool,
    VoiceCallEvent,
    VoiceCallSession,
    VoiceKnowledgeBase,
    VoiceKnowledgeDocument,
    VoicePhoneNumber,
    VoiceProviderConfig,
    VoiceToolExecution,
    VoiceTranscript,
    VoiceUsageRecord,
)
from app.services.vault import unseal
from app.services.voice_providers import (
    AfricasTalkingTelephonyAdapter,
    ElevenLabsTTSAdapter,
    EnergySileroVADAdapter,
    GroqLLMAdapter,
    HuggingFaceLLMAdapter,
    HuggingFaceTTSAdapter,
    TTSProvider,
    WhisperSTTAdapter,
)

# Financial / irreversible keywords that AI cannot auto-execute without human approval
SENSITIVE_TOOL_KEYWORDS = ("refund", "transfer", "payout", "charge", "delete", "cancel_subscription")


class VoiceOrchestrationEngine:
    """Central orchestrator for inbound VXML webhooks, outbound calls, and real-time WebSocket streams."""

    def __init__(
        self,
        telephony: AfricasTalkingTelephonyAdapter | None = None,
        stt: WhisperSTTAdapter | None = None,
        tts: ElevenLabsTTSAdapter | None = None,
        vad: EnergySileroVADAdapter | None = None,
    ):
        self.telephony = telephony or AfricasTalkingTelephonyAdapter()
        self.stt = stt or WhisperSTTAdapter()
        self.tts = tts or ElevenLabsTTSAdapter()
        self.vad = vad or EnergySileroVADAdapter()
        self.groq = GroqLLMAdapter(api_key=get_settings().groq_api_key)
        self.hf = HuggingFaceLLMAdapter()
        self._active_tasks: dict[str, asyncio.Task[Any]] = {}

    def cancel_active_turn(self, call_session_id: str) -> bool:
        """Cancel obsolete LLM/TTS generation task on customer barge-in / interruption."""
        task = self._active_tasks.pop(call_session_id, None)
        if task and not task.done():
            task.cancel()
            return True
        return False

    def resolve_agent_for_number(self, db: Session, destination_number: str) -> VoiceAgent | None:
        pn = db.scalar(
            select(VoicePhoneNumber).where(
                VoicePhoneNumber.phone_number == destination_number,
                VoicePhoneNumber.is_active.is_(True),
            )
        )
        if pn and pn.assigned_agent_id:
            return db.get(VoiceAgent, pn.assigned_agent_id)
        return None

    def _resolve_tts_provider(self, db: Session, agent: VoiceAgent) -> TTSProvider:
        if (agent.tts_provider or "").strip().lower() in ("huggingface_tts", "huggingface"):
            cfg = db.scalar(
                select(VoiceProviderConfig).where(
                    VoiceProviderConfig.business_id == agent.business_id,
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
            api_key = api_key or os.getenv("HF_API_TOKEN", "") or os.getenv("HUGGINGFACE_API_KEY", "")
            return HuggingFaceTTSAdapter(
                api_key=api_key,
                endpoint_url=endpoint_url,
                model_endpoints=model_endpoints,
            )
        return self.tts

    async def process_speech_turn(
        self,
        db: Session,
        session: VoiceCallSession,
        agent: VoiceAgent,
        caller_text: str | None = None,
        audio_bytes: bytes | None = None,
    ) -> dict[str, Any]:
        """Run one STT -> Context/KB -> LLM -> Tool Guardrail -> TTS -> Metering turn."""
        stt_ms = 0
        if caller_text is None:
            stt_res = await self.stt.transcribe(audio_bytes or b"", language_hint=agent.language)
            caller_text = stt_res.text
            stt_ms = stt_res.latency_ms
            session.detected_language = stt_res.language

        db.add(
            VoiceTranscript(
                business_id=session.business_id,
                call_session_id=session.id,
                speaker="CALLER",
                text=caller_text,
                language=session.detected_language,
                confidence=Decimal("0.94"),
            )
        )

        # Load recent conversation context
        prior = list(
            db.scalars(
                select(VoiceTranscript)
                .where(VoiceTranscript.call_session_id == session.id)
                .order_by(VoiceTranscript.created_at)
            ).all()
        )
        messages = [
            {"role": "assistant" if t.speaker == "AGENT" else "user", "content": t.text}
            for t in prior[-10:]
        ]
        if not messages or messages[-1]["content"] != caller_text:
            messages.append({"role": "user", "content": caller_text})

        # Ground with tenant knowledge base snippets
        kb_docs = list(
            db.scalars(
                select(VoiceKnowledgeDocument)
                .join(VoiceKnowledgeBase, VoiceKnowledgeBase.id == VoiceKnowledgeDocument.knowledge_base_id)
                .where(VoiceKnowledgeBase.business_id == session.business_id)
                .limit(5)
            ).all()
        )
        kb_context = "\n".join(f"- {d.title}: {d.content[:300]}" for d in kb_docs)
        system_prompt = agent.system_instructions
        if kb_context:
            system_prompt = f"{system_prompt}\n\nKnowledge Base:\n{kb_context}"

        # Primary LLM with automatic failover
        try:
            if agent.llm_provider == "huggingface":
                llm_res = await self.hf.generate(messages, system_prompt, model=agent.llm_model)
            else:
                llm_res = await self.groq.generate(messages, system_prompt, model=agent.llm_model)
        except Exception:
            llm_res = await self.groq.generate(messages, system_prompt, model="llama-3.3-70b-versatile")

        # Tool guardrail check (block sensitive financial tools without human approval)
        tools = list(
            db.scalars(
                select(VoiceAgentTool).where(
                    VoiceAgentTool.agent_id == agent.id,
                    VoiceAgentTool.is_active.is_(True),
                )
            ).all()
        )
        for tool in tools:
            if tool.requires_human_approval or any(k in tool.name.lower() for k in SENSITIVE_TOOL_KEYWORDS):
                if tool.name.lower() in caller_text.lower():
                    db.add(
                        VoiceToolExecution(
                            business_id=session.business_id,
                            call_session_id=session.id,
                            tool_id=tool.id,
                            tool_name=tool.name,
                            arguments={"utterance": caller_text[:200]},
                            result={"blocked": True, "reason": "Requires human approval"},
                            status="BLOCKED_APPROVAL",
                        )
                    )

        tts_provider = self._resolve_tts_provider(db, agent)
        tts_res = await tts_provider.synthesize(llm_res.text, voice_id=agent.tts_voice_id, language=agent.language)

        db.add(
            VoiceTranscript(
                business_id=session.business_id,
                call_session_id=session.id,
                speaker="AGENT",
                text=llm_res.text,
                language=agent.language,
                confidence=Decimal("0.98"),
            )
        )

        session.stt_latency_ms = stt_ms
        session.llm_ttft_ms = llm_res.ttft_ms
        session.tts_ttfa_ms = tts_res.ttfa_ms
        if llm_res.escalate:
            session.status = "TRANSFERRED"
            session.intent = "ESCALATION"
        elif not session.intent:
            session.intent = "GENERAL_INQUIRY"

        # Dual-sided metering: provider cost vs customer billing
        provider_cost = Decimal("0.00250") + (Decimal(llm_res.tokens_used) * Decimal("0.000001"))
        customer_charge = Decimal("0.01500")
        db.add(
            VoiceUsageRecord(
                business_id=session.business_id,
                call_session_id=session.id,
                billable_minutes=Decimal("0.2500"),
                stt_seconds=5,
                llm_tokens=llm_res.tokens_used,
                tts_characters=tts_res.characters,
                provider_cost_usd=provider_cost,
                customer_charge_usd=customer_charge,
            )
        )
        db.add(
            VoiceCallEvent(
                business_id=session.business_id,
                call_session_id=session.id,
                event_type="TURN_COMPLETED",
                payload={"stt_ms": stt_ms, "llm_ttft_ms": llm_res.ttft_ms, "tts_ttfa_ms": tts_res.ttfa_ms, "escalate": llm_res.escalate},
            )
        )
        db.flush()

        return {
            "caller_text": caller_text,
            "agent_reply": llm_res.text,
            "escalate": llm_res.escalate,
            "stt_latency_ms": stt_ms,
            "llm_ttft_ms": llm_res.ttft_ms,
            "tts_ttfa_ms": tts_res.ttfa_ms,
            "tts_provider": tts_res.provider,
            "tts_model_id": tts_res.model_id,
            "tts_status": tts_res.status,
            "tokens_used": llm_res.tokens_used,
        }

    def finalize_call(self, db: Session, session: VoiceCallSession, duration_seconds: int = 0) -> None:
        session.status = "COMPLETED" if session.status != "TRANSFERRED" else "TRANSFERRED"
        session.ended_at = datetime.now(timezone.utc)
        if duration_seconds > 0:
            session.duration_seconds = duration_seconds
        transcripts = list(
            db.scalars(
                select(VoiceTranscript)
                .where(VoiceTranscript.call_session_id == session.id)
                .order_by(VoiceTranscript.created_at)
            ).all()
        )
        if transcripts and not session.summary:
            session.summary = f"Call ({session.direction}) with {len(transcripts)} turns. Last intent: {session.intent or 'General'}."
        db.add(
            VoiceCallEvent(
                business_id=session.business_id,
                call_session_id=session.id,
                event_type="CALL_ENDED",
                payload={"duration_seconds": session.duration_seconds, "status": session.status},
            )
        )
        db.flush()
