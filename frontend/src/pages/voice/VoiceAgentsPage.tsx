import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'

export default function VoiceAgentsPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const [form, setForm] = useState({
    name: '',
    language: 'en-KE',
    greeting_message: 'Hello, thank you for calling. How can I help you today?',
    system_instructions: 'You are a helpful Aqivo Voice assistant.',
    llm_provider: 'groq',
    llm_model: 'llama-3.3-70b-versatile',
    tts_provider: 'elevenlabs',
    tts_voice_id: 'default',
    escalation_number: '',
    rules: {
      emotion: 'professional',
      speaking_rate: 1.0,
      pause_ms: 400,
    },
  })
  const [editingId, setEditingId] = useState<string | null>(null)
  const [testAgentId, setTestAgentId] = useState<string | null>(null)
  const [utterance, setUtterance] = useState('I want to check my invoice status')
  const [testResult, setTestResult] = useState<any>(null)

  const agentsQ = useQuery({
    queryKey: ['voice-agents'],
    queryFn: () => api.get<{ items: any[] }>('/voice/agents'),
  })

  const createMut = useMutation({
    mutationFn: () => (editingId ? api.patch(`/voice/agents/${editingId}`, form) : api.post('/voice/agents', form)),
    onSuccess: () => {
      toast.ok(editingId ? 'Voice agent updated' : 'Voice agent created')
      setEditingId(null)
      setForm({ ...form, name: '' })
      void qc.invalidateQueries({ queryKey: ['voice-agents'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const statusMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => api.patch(`/voice/agents/${id}`, { status }),
    onSuccess: () => {
      toast.ok('Agent status updated')
      void qc.invalidateQueries({ queryKey: ['voice-agents'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const publishMut = useMutation({
    mutationFn: (id: string) => api.post(`/voice/agents/${id}/publish`, {}),
    onSuccess: (res: any) => {
      toast.ok(`Published version v${res.version_number}`)
      void qc.invalidateQueries({ queryKey: ['voice-agents'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const testMut = useMutation({
    mutationFn: (id: string) => api.post<any>(`/voice/agents/${id}/test`, { utterance }),
    onSuccess: (res) => {
      setTestResult(res)
      toast.ok('Simulated voice turn completed')
    },
    onError: (e: Error) => toast.err(e.message),
  })

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">AI Agent Studio</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Configure voice agents, Groq/Hugging Face models, escalation rules, version snapshots, and test turns.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            createMut.mutate()
          }}
          className="lg:col-span-5 rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-3 text-xs h-fit"
        >
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Create Voice Agent</h2>
          <input
            placeholder="Agent name (e.g. Nairobi Support)"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2"
            required
          />
          <div className="grid grid-cols-2 gap-2">
            <select
              value={form.language}
              onChange={(e) => setForm({ ...form, language: e.target.value })}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080d1a] px-3 py-2"
            >
              <option value="en-KE">English (Kenya)</option>
              <option value="sw-KE">Kiswahili (Kenya)</option>
              <option value="fr-FR">French (Africa)</option>
              <option value="ar-SA">Arabic (MENA)</option>
              <option value="so-SO">Somali (Horn of Africa)</option>
              <option value="en-NG">English (Nigeria)</option>
            </select>
            <select
              value={form.llm_provider}
              onChange={(e) => setForm({ ...form, llm_provider: e.target.value })}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080d1a] px-3 py-2"
            >
              <option value="groq">Groq (Primary)</option>
              <option value="huggingface">Hugging Face</option>
              <option value="openai">OpenAI</option>
              <option value="anthropic">Anthropic</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <select
              value={form.tts_provider}
              onChange={(e) => {
                const nextProvider = e.target.value
                setForm({
                  ...form,
                  tts_provider: nextProvider,
                  tts_voice_id:
                    nextProvider === 'huggingface_tts'
                      ? 'drmhse/nano-edge-tts-swahili-3M:zawadi'
                      : 'default',
                })
              }}
              aria-label="TTS Provider"
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080d1a] px-3 py-2"
            >
              <option value="elevenlabs">TTS: ElevenLabs</option>
              <option value="huggingface_tts">TTS: Hugging Face (Swahili)</option>
              <option value="cartesia">TTS: Cartesia</option>
              <option value="azure_speech">TTS: Azure Speech</option>
            </select>
            {form.tts_provider === 'huggingface_tts' ? (
              <select
                value={form.tts_voice_id}
                onChange={(e) => setForm({ ...form, tts_voice_id: e.target.value })}
                aria-label="Hugging Face TTS Model & Voice"
                className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080d1a] px-3 py-2"
              >
                <option value="drmhse/nano-edge-tts-swahili-3M:zawadi">Nano-Edge 3M · Zawadi (Female)</option>
                <option value="drmhse/nano-edge-tts-swahili-3M:baraka">Nano-Edge 3M · Baraka (Male)</option>
                <option value="eddiegulay/era-swahili-tts:era-default">Era 37M · Swahili (Eval)</option>
              </select>
            ) : (
              <input
                placeholder="TTS voice ID (e.g. default)"
                value={form.tts_voice_id}
                onChange={(e) => setForm({ ...form, tts_voice_id: e.target.value })}
                className="rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2"
              />
            )}
          </div>
          <div className="grid grid-cols-3 gap-2">
            <select
              value={form.rules.emotion}
              onChange={(e) => setForm({ ...form, rules: { ...form.rules, emotion: e.target.value } })}
              aria-label="Voice emotion"
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080d1a] px-2.5 py-2"
            >
              <option value="professional">Tone: Professional</option>
              <option value="empathetic">Tone: Empathetic</option>
              <option value="energetic">Tone: Energetic</option>
              <option value="calm">Tone: Calm</option>
              <option value="concise">Tone: Concise</option>
            </select>
            <input
              type="number"
              step="0.05"
              min="0.7"
              max="1.4"
              value={form.rules.speaking_rate}
              onChange={(e) => setForm({ ...form, rules: { ...form.rules, speaking_rate: Number(e.target.value) } })}
              aria-label="Speaking rate"
              title="Speaking rate (0.7 - 1.4x)"
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-2.5 py-2"
            />
            <input
              type="number"
              step="50"
              min="150"
              max="1500"
              value={form.rules.pause_ms}
              onChange={(e) => setForm({ ...form, rules: { ...form.rules, pause_ms: Number(e.target.value) } })}
              aria-label="Turn pause ms"
              title="Conversational pause (ms)"
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-2.5 py-2"
            />
          </div>
          <input
            placeholder="Greeting message"
            value={form.greeting_message}
            onChange={(e) => setForm({ ...form, greeting_message: e.target.value })}
            className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2"
          />
          <textarea
            rows={3}
            placeholder="System instructions"
            value={form.system_instructions}
            onChange={(e) => setForm({ ...form, system_instructions: e.target.value })}
            className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2"
          />
          <input
            placeholder="Human escalation phone (e.g. +254700111222)"
            value={form.escalation_number}
            onChange={(e) => setForm({ ...form, escalation_number: e.target.value })}
            className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2"
          />
          <button type="submit" className="w-full rounded-xl bg-[#1d7afc] text-white py-2 font-semibold">
            {editingId ? 'Update Agent' : 'Save Draft Agent'}
          </button>
        </form>

        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-3 text-xs">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Agents ({agentsQ.data?.items?.length ?? 0})
            </h2>
            {(agentsQ.data?.items || []).map((a) => (
              <div
                key={a.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 dark:border-white/10 p-3.5"
              >
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white">
                    {a.name}{' '}
                    <span className="ml-1.5 rounded-full bg-slate-100 dark:bg-white/10 px-2 py-0.5 text-[10px]">
                      {a.status}
                    </span>
                  </p>
                  <p className="text-[11px] text-slate-400">
                    {a.language} · {a.llm_provider}/{a.llm_model} · TTS: {a.tts_provider || 'elevenlabs'} ({a.tts_voice_id || 'default'})
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(a.id)
                      setForm({
                        name: a.name || '',
                        language: a.language || 'en-KE',
                        greeting_message: a.greeting_message || '',
                        system_instructions: a.system_instructions || '',
                        llm_provider: a.llm_provider || 'groq',
                        llm_model: a.llm_model || 'llama-3.3-70b-versatile',
                        tts_provider: a.tts_provider || 'elevenlabs',
                        tts_voice_id: a.tts_voice_id || 'default',
                        escalation_number: a.escalation_number || '',
                        rules: {
                          emotion: a.rules?.emotion || 'professional',
                          speaking_rate: Number(a.rules?.speaking_rate ?? 1.0),
                          pause_ms: Number(a.rules?.pause_ms ?? 400),
                        },
                      })
                    }}
                    className="rounded-lg border border-slate-200 dark:border-white/10 px-2.5 py-1.5 font-medium"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => setTestAgentId(a.id)}
                    className="rounded-lg border border-slate-200 dark:border-white/10 px-2.5 py-1.5 font-medium"
                  >
                    Test
                  </button>
                  <button
                    type="button"
                    onClick={() => statusMut.mutate({ id: a.id, status: a.status === 'PAUSED' ? 'PUBLISHED' : 'PAUSED' })}
                    className="rounded-lg border border-slate-200 dark:border-white/10 px-2.5 py-1.5 font-medium"
                  >
                    {a.status === 'PAUSED' ? 'Activate' : 'Deactivate'}
                  </button>
                  <button
                    type="button"
                    onClick={() => publishMut.mutate(a.id)}
                    className="rounded-lg bg-slate-900 dark:bg-[#1d7afc] text-white px-3 py-1.5 font-semibold"
                  >
                    Publish
                  </button>
                </div>
              </div>
            ))}
          </div>

          {testAgentId && (
            <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-3 text-xs">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Voice Turn Simulator</h3>
              <div className="flex gap-2">
                <input
                  value={utterance}
                  onChange={(e) => setUtterance(e.target.value)}
                  className="flex-1 rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2"
                />
                <button
                  type="button"
                  onClick={() => testMut.mutate(testAgentId)}
                  className="rounded-xl bg-[#1d7afc] text-white px-4 py-2 font-semibold"
                >
                  Run Turn
                </button>
              </div>
              {testResult && (
                <div className="rounded-xl bg-slate-50 dark:bg-white/5 p-3.5 space-y-1">
                  <p className="font-semibold text-slate-900 dark:text-white">Agent: {testResult.agent_reply}</p>
                  <p className="text-[11px] text-slate-400">
                    LLM TTFT: {testResult.llm_ttft_ms} ms · TTS TTFA: {testResult.tts_ttfa_ms} ms · Escalate:{' '}
                    {String(testResult.escalate)}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
