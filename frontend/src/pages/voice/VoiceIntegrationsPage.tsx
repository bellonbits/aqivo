import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Activity, Plug, Trash2, Volume2 } from 'lucide-react'
import { voiceApi } from '@/lib/voiceApi'
import { useToast } from '@/hooks/useToast'
import { VoiceEmptyState, VoiceStatusBadge } from '@/components/voice/VoiceUI'

const SWAHILI_PRESETS = [
  {
    label: 'Kiswahili (Formal)',
    text: 'Habari! Karibu Aqivo. Nisaidie kuangalia hali ya agizo lako na malipo ya M-Pesa tafadhali.',
  },
  {
    label: 'Kiswahili + English',
    text: 'Asante kwa kupiga simu, Wanjiku. Invoice yako ya shilingi elfu tano iko ready kwa approval.',
  },
  {
    label: 'Sheng / Nairobi',
    text: 'Sasa msee, order yako ya Westlands bado iko kwa rider, itafika kama twenty minutes hivi.',
  },
]

export default function VoiceIntegrationsPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const [form, setForm] = useState({
    name: '',
    provider_type: 'TELEPHONY',
    provider_name: 'africas_talking',
    api_key: '',
    username: '',
    endpoint_url: '',
  })
  const [benchText, setBenchText] = useState(SWAHILI_PRESETS[0].text)
  const [eraEndpoint, setEraEndpoint] = useState('')
  const [nanoEndpoint, setNanoEndpoint] = useState('')
  const [benchData, setBenchData] = useState<Awaited<ReturnType<typeof voiceApi.benchmarkTts>> | null>(null)

  const provQ = useQuery({ queryKey: ['voice-providers'], queryFn: () => voiceApi.listProviders() })

  const addMut = useMutation({
    mutationFn: () =>
      voiceApi.createProvider({
        name: form.name,
        provider_type: form.provider_type,
        provider_name: form.provider_name,
        config: {
          ...(form.username ? { username: form.username } : {}),
          ...(form.endpoint_url ? { endpoint_url: form.endpoint_url } : {}),
        },
        credentials: form.api_key ? { api_key: form.api_key } : {},
      }),
    onSuccess: () => {
      toast.ok('Provider configuration saved')
      setForm({ ...form, name: '', api_key: '', username: '', endpoint_url: '' })
      void qc.invalidateQueries({ queryKey: ['voice-providers'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const benchMut = useMutation({
    mutationFn: () =>
      voiceApi.benchmarkTts({
        text: benchText,
        language: 'sw-KE',
        endpoint_overrides: {
          ...(eraEndpoint.trim() ? { 'eddiegulay/era-swahili-tts': eraEndpoint.trim() } : {}),
          ...(nanoEndpoint.trim() ? { 'drmhse/nano-edge-tts-swahili-3M': nanoEndpoint.trim() } : {}),
        },
      }),
    onSuccess: (res) => {
      setBenchData(res)
      toast.ok('Swahili TTS benchmark completed')
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const testMut = useMutation({
    mutationFn: (id: string) => voiceApi.testProvider(id),
    onSuccess: (res) => toast.ok(`${res.provider_name}: ${res.status}`),
    onError: (e: Error) => toast.err(e.message),
  })

  const delMut = useMutation({
    mutationFn: (id: string) => voiceApi.deleteProvider(id),
    onSuccess: () => {
      toast.ok('Provider disconnected')
      void qc.invalidateQueries({ queryKey: ['voice-providers'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const providers = provQ.data?.items || []

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-[#172033] dark:text-white">Integrations</h1>
        <p className="text-xs text-[#718096] dark:text-slate-400">
          Configure Africa&apos;s Talking telephony, Groq/Hugging Face/OpenAI LLMs, Whisper/Deepgram STT, and ElevenLabs/Azure TTS.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 text-xs">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            addMut.mutate()
          }}
          className="lg:col-span-5 rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3 h-fit"
        >
          <div className="flex items-center gap-2">
            <Plug className="size-4 text-[#00BFFF]" />
            <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Connect Provider</h2>
          </div>
          <input
            placeholder="Label (e.g. Kenya AT Production)"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2"
            required
          />
          <div className="grid grid-cols-2 gap-2">
            <select
              value={form.provider_type}
              onChange={(e) => setForm({ ...form, provider_type: e.target.value })}
              className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-2.5 py-2"
            >
              <option value="TELEPHONY">Telephony</option>
              <option value="LLM">AI / LLM</option>
              <option value="STT">Speech-to-Text</option>
              <option value="TTS">Text-to-Speech</option>
              <option value="VAD">Voice Activity (VAD)</option>
            </select>
            <select
              value={form.provider_name}
              onChange={(e) => setForm({ ...form, provider_name: e.target.value })}
              className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-2.5 py-2"
            >
              <option value="africas_talking">Africa&apos;s Talking</option>
              <option value="twilio">Twilio</option>
              <option value="groq">Groq</option>
              <option value="huggingface">Hugging Face</option>
              <option value="openai">OpenAI</option>
              <option value="anthropic">Anthropic</option>
              <option value="whisper">Whisper STT</option>
              <option value="deepgram">Deepgram</option>
              <option value="elevenlabs">ElevenLabs</option>
              <option value="huggingface_tts">Hugging Face TTS (Swahili)</option>
              <option value="azure_speech">Azure Speech</option>
            </select>
          </div>
          <input
            placeholder="Username / Account ID (optional)"
            value={form.username}
            onChange={(e) => setForm({ ...form, username: e.target.value })}
            className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2"
          />
          <input
            placeholder="Dedicated Endpoint URL (optional, e.g. HF Inference / ONNX)"
            value={form.endpoint_url}
            onChange={(e) => setForm({ ...form, endpoint_url: e.target.value })}
            className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2"
          />
          <input
            type="password"
            placeholder="API Key / Auth Token (encrypted at rest)"
            value={form.api_key}
            onChange={(e) => setForm({ ...form, api_key: e.target.value })}
            className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2"
          />
          <button type="submit" className="w-full rounded-lg bg-[#0095D4] text-white py-2 font-semibold">
            Save Provider
          </button>
        </form>

        <div className="lg:col-span-7 rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-2.5">
          <h2 className="text-sm font-semibold text-[#172033] dark:text-white">
            Configured Providers ({providers.length})
          </h2>
          {!providers.length ? (
            <VoiceEmptyState
              title="No voice providers configured"
              description="Add Africa's Talking, Groq, Whisper, or ElevenLabs credentials to enable live telephony."
            />
          ) : (
            providers.map((p: any) => (
              <div
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E7ECF2] dark:border-white/10 px-4 py-3"
              >
                <div>
                  <p className="font-semibold text-[#172033] dark:text-white">{p.name}</p>
                  <p className="text-[11px] text-[#718096]">
                    {p.provider_type} · {p.provider_name}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <VoiceStatusBadge status={p.has_credentials ? 'CONNECTED' : 'AWAITING_CREDENTIALS'} />
                  <button
                    type="button"
                    onClick={() => testMut.mutate(p.id)}
                    className="rounded-lg border border-[#E7ECF2] dark:border-white/10 px-2.5 py-1 text-[11px] font-medium"
                  >
                    Test
                  </button>
                  <button
                    type="button"
                    onClick={() => delMut.mutate(p.id)}
                    className="rounded-lg border border-[#E7ECF2] dark:border-white/10 p-1 text-rose-500"
                    aria-label="Disconnect provider"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Swahili TTS Benchmark & Pronunciation Lab */}
      <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Volume2 className="size-4 text-[#00BFFF]" />
            <div>
              <h2 className="text-sm font-semibold text-[#172033] dark:text-white">
                Swahili TTS Benchmark &amp; Pronunciation Lab
              </h2>
              <p className="text-[11px] text-[#718096] dark:text-slate-400">
                Compare <code className="text-[11px]">drmhse/nano-edge-tts-swahili-3M</code> (Zawadi &amp; Baraka, ONNX 24 kHz) against{' '}
                <code className="text-[11px]">eddiegulay/era-swahili-tts</code> (37M) side-by-side on TTFA, audio output, and Kiswahili/Sheng pronunciation.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {SWAHILI_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => setBenchText(p.text)}
                className="rounded-lg border border-[#E7ECF2] dark:border-white/10 px-2.5 py-1 text-[11px] font-medium hover:border-[#00BFFF]"
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-6 space-y-2">
            <label className="block text-[11px] font-medium text-[#718096]">Test Phrase (Kiswahili / Sheng / Code-switched)</label>
            <textarea
              rows={2}
              value={benchText}
              onChange={(e) => setBenchText(e.target.value)}
              className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2"
            />
          </div>
          <div className="lg:col-span-3 space-y-2">
            <label className="block text-[11px] font-medium text-[#718096]">Nano-Edge 3M Endpoint Override (optional)</label>
            <input
              placeholder="http://localhost:8091/tts or HF endpoint"
              value={nanoEndpoint}
              onChange={(e) => setNanoEndpoint(e.target.value)}
              className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2"
            />
          </div>
          <div className="lg:col-span-3 space-y-2">
            <label className="block text-[11px] font-medium text-[#718096]">Era 37M Endpoint Override (optional)</label>
            <input
              placeholder="https://...endpoints.huggingface.cloud"
              value={eraEndpoint}
              onChange={(e) => setEraEndpoint(e.target.value)}
              className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2"
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-3">
          <span className="text-[11px] text-[#718096]">
            {benchData
              ? `Credentials/Endpoint: ${benchData.has_hf_credentials ? 'Configured' : 'Not configured (add Hugging Face TTS provider above or set HF_API_TOKEN)'}`
              : 'Run benchmark to measure TTFA, total latency, commercial license status, and play returned audio.'}
          </span>
          <button
            type="button"
            disabled={benchMut.isPending || !benchText.trim()}
            onClick={() => benchMut.mutate()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0095D4] text-white px-4 py-2 font-semibold disabled:opacity-50"
          >
            <Activity className="size-3.5" />
            {benchMut.isPending ? 'Benchmarking...' : 'Run Side-by-Side Benchmark'}
          </button>
        </div>

        {benchData && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
            {benchData.results.map((r) => (
              <div
                key={r.target}
                className="rounded-lg border border-[#E7ECF2] dark:border-white/10 p-4 space-y-2.5 bg-[#F7F9FC] dark:bg-[#0B1220]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-[#172033] dark:text-white">{r.voice}</p>
                    <p className="text-[11px] text-[#718096] break-all">{r.model_id}</p>
                  </div>
                  <VoiceStatusBadge status={r.status} />
                </div>

                <div className="grid grid-cols-3 gap-2 text-[11px]">
                  <div className="rounded border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-2">
                    <span className="text-[#718096] block">TTFA</span>
                    <span className="font-semibold text-[#172033] dark:text-white">{r.ttfa_ms} ms</span>
                  </div>
                  <div className="rounded border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-2">
                    <span className="text-[#718096] block">Total</span>
                    <span className="font-semibold text-[#172033] dark:text-white">{r.total_ms} ms</span>
                  </div>
                  <div className="rounded border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-2">
                    <span className="text-[#718096] block">Rate</span>
                    <span className="font-semibold text-[#172033] dark:text-white">
                      {r.sample_rate_hz ? `${r.sample_rate_hz / 1000} kHz` : '—'}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                  <span
                    className={`rounded-full px-2 py-0.5 font-medium ${
                      r.commercial_approved
                        ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                        : 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {r.commercial_approved ? `Commercial OK (${r.license})` : `Verify License (${r.license})`}
                  </span>
                  {r.parameters && (
                    <span className="rounded-full bg-slate-200/70 dark:bg-white/10 px-2 py-0.5 text-[#172033] dark:text-slate-200">
                      {r.parameters} params
                    </span>
                  )}
                </div>

                {r.audio_base64 ? (
                  <audio
                    controls
                    className="w-full h-8"
                    src={`data:${r.content_type};base64,${r.audio_base64}`}
                  />
                ) : (
                  <p className="text-[11px] text-amber-600 dark:text-amber-400">
                    {r.error || 'No audio returned'}
                  </p>
                )}

                {r.notes && <p className="text-[10px] text-[#718096]">{r.notes}</p>}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
