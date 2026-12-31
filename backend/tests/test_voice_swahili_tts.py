"""Tests for HuggingFaceTTSAdapter, Swahili TTS registry, engine routing & benchmark endpoint."""
from __future__ import annotations

from unittest.mock import patch

from app.services.voice_providers import HF_CURATED_MODELS, HuggingFaceTTSAdapter, validate_hf_model


class _FakeStreamResp:
    def __init__(self, status_code: int = 200, chunks: list[bytes] | None = None, content_type: str = "audio/wav"):
        self.status_code = status_code
        self._chunks = chunks or [b"RIFF\x24\x00\x00\x00WAVEfmt "]
        self.headers = {"content-type": content_type}

    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc, tb):
        return False

    async def aiter_bytes(self):
        for c in self._chunks:
            yield c

    async def aread(self):
        return b"".join(self._chunks)


class _FakeAsyncClient:
    def __init__(self, *args, **kwargs):
        pass

    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc, tb):
        return False

    def stream(self, method: str, url: str, **kwargs):
        return _FakeStreamResp()


def test_hf_swahili_tts_registry_and_governance():
    assert "drmhse/nano-edge-tts-swahili-3M" in HF_CURATED_MODELS
    assert "eddiegulay/era-swahili-tts" in HF_CURATED_MODELS

    nano = validate_hf_model("drmhse/nano-edge-tts-swahili-3M", require_commercial=True)
    assert nano["approved"] is True
    assert nano["metadata"]["license"] == "cc-by-sa-4.0"

    era = validate_hf_model("eddiegulay/era-swahili-tts", require_commercial=True)
    assert era["approved"] is False

    m1, v1 = HuggingFaceTTSAdapter.resolve_model_and_voice("zawadi")
    assert (m1, v1) == ("drmhse/nano-edge-tts-swahili-3M", "zawadi")
    m2, v2 = HuggingFaceTTSAdapter.resolve_model_and_voice("eddiegulay/era-swahili-tts:era-default")
    assert (m2, v2) == ("eddiegulay/era-swahili-tts", "era-default")


def test_swahili_tts_benchmark_and_agent_routing(client, make_owner):
    # Unauthenticated must fail closed
    assert client.post("/api/v1/voice/tts/benchmark", json={"text": "Habari"}).status_code == 401

    owner = make_owner("swahili_tts@aqivo.shop", "Swahili Owner", "Swahili Voice Ltd")

    # 1. Unconfigured benchmark returns explicit UNCONFIGURED status (never fake audio)
    res_unconf = client.post(
        "/api/v1/voice/tts/benchmark",
        headers=owner.h,
        json={"text": "Habari! Karibu Aqivo."},
    )
    assert res_unconf.status_code == 200
    body_unconf = res_unconf.json()
    assert body_unconf["has_hf_credentials"] is False
    assert len(body_unconf["results"]) == 3
    assert all(r["status"] == "UNCONFIGURED" and r["audio_base64"] is None for r in body_unconf["results"])

    # 2. Configure Hugging Face TTS provider & test live benchmark with mocked HTTP stream
    prov = client.post(
        "/api/v1/voice/providers",
        headers=owner.h,
        json={
            "name": "HF Swahili TTS",
            "provider_type": "TTS",
            "provider_name": "huggingface_tts",
            "config": {"endpoint_url": "https://tts-eval.internal/synthesize"},
            "credentials": {"api_key": "hf_test_token"},
        },
    )
    assert prov.status_code == 201

    with patch("app.services.voice_providers.httpx.AsyncClient", _FakeAsyncClient):
        res_ok = client.post(
            "/api/v1/voice/tts/benchmark",
            headers=owner.h,
            json={"text": "Sasa msee, order yako ya Westlands iko ready."},
        )
    assert res_ok.status_code == 200
    body_ok = res_ok.json()
    assert body_ok["has_hf_credentials"] is True
    nano_zawadi = next(r for r in body_ok["results"] if r["voice"] == "zawadi")
    era = next(r for r in body_ok["results"] if r["model_id"] == "eddiegulay/era-swahili-tts")
    assert nano_zawadi["status"] == "OK"
    assert nano_zawadi["commercial_approved"] is True
    assert nano_zawadi["audio_base64"] is not None
    assert nano_zawadi["ttfa_ms"] >= 1
    assert era["status"] == "OK"
    assert era["commercial_approved"] is False

    # 3. Create agent routed to huggingface_tts and run simulated turn
    ag = client.post(
        "/api/v1/voice/agents",
        headers=owner.h,
        json={
            "name": "Swahili Concierge",
            "language": "sw-KE",
            "tts_provider": "huggingface_tts",
            "tts_voice_id": "drmhse/nano-edge-tts-swahili-3M:zawadi",
        },
    )
    assert ag.status_code == 201
    agent_id = ag.json()["id"]

    with patch("app.services.voice_providers.httpx.AsyncClient", _FakeAsyncClient):
        turn = client.post(
            f"/api/v1/voice/agents/{agent_id}/test",
            headers=owner.h,
            json={"utterance": "Nataka kujua hali ya malipo yangu"},
        )
    assert turn.status_code == 200
    turn_json = turn.json()
    assert turn_json["tts_provider"] == "huggingface_tts"
    assert turn_json["tts_model_id"] == "drmhse/nano-edge-tts-swahili-3M"
    assert turn_json["tts_status"] == "OK"
