# Aqivo Voice — System Architecture & Implementation Specification

> **Every call. Understood. Every conversation. Intelligent.**

## 1. System Architecture

Aqivo Voice is a multi-tenant conversational telephony platform built as a modular domain inside the Aqivo platform (`FastAPI` + `PostgreSQL` + `Redis` + `React/TypeScript`), engineered for African markets first with global expansion.

```mermaid
flowchart LR
    Caller["PSTN / Mobile Caller"] --> AT["Africa's Talking / SIP Trunk"]
    AT -->|"HTTP VXML Webhook"| WH["/api/v1/voice/webhooks/africastalking"]
    AT -->|"SIP Dial -> Media Gateway"| WS["/api/v1/voice/ws/stream/{session_id}"]
    WH --> Engine["Aqivo Voice Engine"]
    WS --> Engine
    Engine --> VAD["VAD (Silero / WebRTC)"]
    Engine --> STT["STT (Whisper / HF / Deepgram)"]
    Engine --> LLM["LLM (Groq / HF / OpenAI / Anthropic)"]
    Engine --> TTS["TTS (ElevenLabs / HF / Azure / Cartesia)"]
    Engine --> Tools["Tool Execution & Approval Guardrails"]
    Engine --> DB["PostgreSQL (Tenant-Isolated)"]
    Engine --> Redis["Redis (Session State & Pub/Sub)"]
```

## 2. Verified Africa's Talking Voice API Constraints

Before building the media gateway, the Africa's Talking Voice API was verified:

1. **Primary Call Control is Turn-Based Voice XML (VXML)**:
   - On inbound call or outbound answer, Africa's Talking sends an HTTP `POST` webhook with form parameters (`isActive`, `sessionId`, `direction`, `callerNumber`, `destinationNumber`, `callSessionState`, `recordingUrl`, `dtmfDigits`).
   - Your server **must** respond with `application/xml` wrapped in `<Response>...</Response>` using verbs: `<Say>`, `<Play>`, `<GetDigits>`, `<Record>`, `<Dial>`, `<Redirect>`, `<Reject>`.
   - Standard AT Voice webhooks **do not** support unrestricted raw bidirectional WebSocket audio streaming directly on the HTTP webhook.
2. **Dual-Mode Media Architecture**:
   - **Mode A (Turn-Based VXML Pipeline)**: Works out of the box on any Africa's Talking virtual number. Uses `<Play>`/`<Say>` + `<Record>` to capture caller speech, transcribes via STT, runs Groq LLM + tools, synthesizes TTS, and returns the next `<Response>` XML (or `<Dial>` to transfer to a human agent).
   - **Mode B (SIP + WebSocket Streaming Gateway)**: Provisions an AT SIP endpoint (`agent@ke.sip.africastalking.com`) bridged via `<Dial>` to a SIP/RTP media worker streaming PCM frames over `/api/v1/voice/ws/stream/{session_id}` for sub-second barge-in and streaming TTS.

## 3. Service Boundaries

- `app/models/voice.py`: Tenant-scoped SQLAlchemy 2.0 models (`voice_*` tables).
- `app/services/voice_providers.py`: Abstract interfaces (`TelephonyProvider`, `LLMProvider`, `STTProvider`, `TTSProvider`, `VADProvider`) + concrete adapters (`AfricasTalkingTelephonyAdapter`, `GroqLLMAdapter`, `HuggingFaceLLMAdapter`, `WhisperSTTAdapter`, `ElevenLabsTTSAdapter`, `EnergySileroVADAdapter`) and Hugging Face model card/license validation.
- `app/services/voice_engine.py`: `VoiceOrchestrationEngine` — session state machine, VAD/STT/LLM/TTS pipeline, barge-in task cancellation, deterministic tool guardrails, and dual-sided usage metering (provider cost vs. customer billable minutes).
- `app/api/v1/voice.py`: Versioned REST endpoints (`/api/v1/voice/*`), AT webhook (`/webhooks/africastalking`), and real-time WebSocket stream (`/ws/stream/{session_id}`).

## 4. Real-Time Call Lifecycle

1. **Session Init**: Inbound AT webhook (or `POST /api/v1/voice/calls/outbound`) creates a `VoiceCallSession` (`RINGING` -> `ACTIVE`) and resolves the published `VoiceAgentVersion` snapshot.
2. **Greeting**: Engine emits `<Record>` / `<Play>` (Mode A) or streams greeting audio frames (Mode B).
3. **Speech Turn**:
   - VAD detects speech start (if agent is speaking, triggers **barge-in** and cancels active LLM/TTS tasks).
   - STT transcribes audio with language detection and confidence score.
   - LLM generates response + optional tool calls (`VoiceToolExecution`, blocked from unauthorized financial mutations).
   - TTS synthesizes audio and streams/plays back to caller.
4. **Escalation / End**: On escalation intent, returns `<Dial>` to human agent or marks `TRANSFERRED`; on `isActive=0`, computes duration, provider cost, billable minutes, and post-call summary.

## 5. African Language Strategy

Supported target matrix (each language must pass WER, pronunciation, and conversational quality benchmarks before being flagged `production_ready=True`):
- **Kenya**: English, Kiswahili, Sheng
- **Nigeria**: English, Nigerian Pidgin, Yoruba, Hausa, Igbo
- **Ghana / Uganda / Tanzania / Ethiopia / South Africa / Francophone**: Twi, Luganda, Amharic, Zulu, Xhosa, Afrikaans, French, Wolof, Bambara

## 6. Six-Phase Implementation Roadmap

- **Phase 1 (Implemented)**: Core schema, Alembic migration, provider interfaces, Africa's Talking VXML webhook, Groq/HF/Whisper/ElevenLabs adapters, Voice Orchestration Engine, Agent Studio, WebSocket stream, tests.
- **Phase 2**: Live streaming SIP/RTP media bridge (`aiortc` / Asterisk ARI / FreeSWITCH ESL) + Silero ONNX VAD.
- **Phase 3**: Knowledge base vector retrieval + multi-turn Agent Studio visual flow builder.
- **Phase 4**: Outbound Celery campaign dialer with timezone windows, DNC suppression, and Kenya ODPC consent enforcement.
- **Phase 5**: Prepaid credit ledger, automated invoicing, Prometheus/Grafana call-latency dashboards.
- **Phase 6**: African language evaluation harness & fine-tuned Kiswahili/Sheng/Pidgin/Yoruba/Amharic speech models.
