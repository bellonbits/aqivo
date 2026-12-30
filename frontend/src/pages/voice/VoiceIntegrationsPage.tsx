import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plug, Trash2 } from 'lucide-react'
import { voiceApi } from '@/lib/voiceApi'
import { useToast } from '@/hooks/useToast'
import { VoiceEmptyState, VoiceStatusBadge } from '@/components/voice/VoiceUI'

export default function VoiceIntegrationsPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const [form, setForm] = useState({
    name: '',
    provider_type: 'TELEPHONY',
    provider_name: 'africas_talking',
    api_key: '',
    username: '',
  })

  const provQ = useQuery({ queryKey: ['voice-providers'], queryFn: () => voiceApi.listProviders() })

  const addMut = useMutation({
    mutationFn: () =>
      voiceApi.createProvider({
        name: form.name,
        provider_type: form.provider_type,
        provider_name: form.provider_name,
        config: form.username ? { username: form.username } : {},
        credentials: form.api_key ? { api_key: form.api_key } : {},
      }),
    onSuccess: () => {
      toast.ok('Provider configuration saved')
      setForm({ ...form, name: '', api_key: '', username: '' })
      void qc.invalidateQueries({ queryKey: ['voice-providers'] })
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
    </div>
  )
}
