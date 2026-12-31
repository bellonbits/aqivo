import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  History,
  KeyRound,
  Play,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
} from 'lucide-react'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'

function Card({
  title,
  subtitle,
  action,
  children,
}: {
  title: string
  subtitle?: string
  action?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-[#172033] dark:text-white">{title}</h3>
          {subtitle && <p className="text-xs text-[#718096] dark:text-slate-400 mt-0.5">{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </div>
  )
}

export function AiOverviewTab({
  overview,
  onSelectTab,
}: {
  overview: any
  onSelectTab: (tab: string) => void
}) {
  const s = overview?.summary || {}
  const providers = overview?.provider_health || []
  const warnings = overview?.warnings || []
  const changes = overview?.recent_changes || []
  const activePolicies = overview?.active_policies || []

  const kpis = [
    { label: 'Configured Providers', value: s.configured_providers ?? 0, tab: 'providers' },
    { label: 'Available Models', value: s.available_models ?? 0, tab: 'providers' },
    { label: 'Active Policies', value: s.active_configurations ?? 0, tab: 'policies' },
    { label: 'Workflows Using AI', value: s.workflows_using_ai ?? 0, tab: 'routing' },
    { label: 'Published Prompts', value: s.published_prompts ?? 0, tab: 'prompts' },
    {
      label: 'Last Successful Test',
      value: s.last_successful_test_at ? new Date(s.last_successful_test_at).toLocaleDateString() : 'Not tested',
      tab: 'testing',
    },
  ]

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {kpis.map((k) => (
          <button
            key={k.label}
            type="button"
            onClick={() => onSelectTab(k.tab)}
            className="text-left rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] p-4 hover:border-[#0095D4]/60 transition"
          >
            <p className="text-[11px] font-medium text-[#718096]">{k.label}</p>
            <p className="mt-1.5 text-xl font-semibold text-[#172033] dark:text-white">{k.value}</p>
          </button>
        ))}
      </div>

      {warnings.length > 0 && (
        <div className="space-y-2">
          {warnings.map((w: any, i: number) => (
            <div
              key={i}
              onClick={() => onSelectTab(w.tab)}
              className="flex items-center justify-between gap-3 rounded-xl border border-amber-200 dark:border-amber-500/20 bg-amber-50/70 dark:bg-amber-500/5 px-4 py-3 text-xs cursor-pointer hover:border-amber-400 transition"
            >
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="size-4 text-amber-600 shrink-0" />
                <div>
                  <span className="font-semibold text-[#172033] dark:text-white">{w.title}: </span>
                  <span className="text-[#718096] dark:text-slate-300">{w.detail}</span>
                </div>
              </div>
              <ArrowRight className="size-3.5 text-amber-600 shrink-0" />
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6">
          <Card title="Provider Health Overview" subtitle="Configured adapters and latest verification status">
            <div className="space-y-2 text-xs">
              {providers.map((p: any) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between rounded-lg border border-[#E7ECF2] dark:border-white/10 px-3 py-2.5"
                >
                  <div>
                    <p className="font-semibold text-[#172033] dark:text-white">
                      {p.display_name} <span className="font-mono text-[11px] text-[#718096]">({p.provider})</span>
                    </p>
                    <p className="text-[11px] text-[#718096]">
                      Default: {p.default_model} · {p.key_hint || 'No key'}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      p.last_health_status === 'HEALTHY'
                        ? 'bg-emerald-500/15 text-emerald-600'
                        : p.last_health_status === 'ERROR'
                        ? 'bg-rose-500/15 text-rose-600'
                        : 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300'
                    }`}
                  >
                    {p.last_health_status}
                  </span>
                </div>
              ))}
              {providers.length === 0 && (
                <p className="py-6 text-center text-[#718096]">
                  No providers added yet. Go to Providers &amp; Models to connect OpenAI, Anthropic, Groq, or Hugging Face.
                </p>
              )}
            </div>
          </Card>
        </div>

        <div className="lg:col-span-6">
          <Card title="Recent Configuration Changes" subtitle="Audited configuration revisions">
            <div className="space-y-2 text-xs max-h-60 overflow-y-auto">
              {changes.map((c: any) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between rounded-lg bg-slate-50 dark:bg-white/5 px-3 py-2"
                >
                  <div>
                    <p className="font-medium text-[#172033] dark:text-white">{c.change_description}</p>
                    <p className="text-[10px] text-[#718096]">
                      {c.config_type} · {c.previous_version} → {c.new_version}
                    </p>
                  </div>
                  <span className="text-[10px] text-[#718096]">
                    {c.created_at ? new Date(c.created_at).toLocaleDateString() : ''}
                  </span>
                </div>
              ))}
              {changes.length === 0 && <p className="py-6 text-center text-[#718096]">No configuration changes recorded yet.</p>}
            </div>
          </Card>
        </div>
      </div>

      <Card title="Active Decision Policies" subtitle="Deterministic policies governing automated workflows">
        <div className="flex flex-wrap gap-2 text-xs">
          {activePolicies.map((p: any) => (
            <span
              key={p.id}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7ECF2] dark:border-white/10 px-3 py-1.5"
            >
              <CheckCircle2 className="size-3.5 text-emerald-600" />
              <span className="font-medium">{p.name}</span>
              <span className="text-[10px] text-[#718096]">({p.domain} · v{p.version})</span>
            </span>
          ))}
          {activePolicies.length === 0 && <p className="text-[#718096]">No custom decision policies created yet.</p>}
        </div>
      </Card>
    </div>
  )
}

export function ProvidersModelsTab({
  providers,
  models,
}: {
  providers: any[]
  models: any[]
}) {
  const qc = useQueryClient()
  const toast = useToast()
  const [form, setForm] = useState({
    provider: 'OPENAI',
    display_name: 'Primary OpenAI',
    base_url: '',
    default_model: 'gpt-4o-mini',
    api_key: '',
    timeout_seconds: 30,
    retry_count: 2,
    rate_limit_rpm: 60,
  })

  const createMut = useMutation({
    mutationFn: () => api.post('/ai/providers', form),
    onSuccess: () => {
      toast.ok('Provider configured securely (key encrypted)')
      setForm((f) => ({ ...f, api_key: '' }))
      void qc.invalidateQueries({ queryKey: ['ai-providers'] })
      void qc.invalidateQueries({ queryKey: ['ai-models'] })
      void qc.invalidateQueries({ queryKey: ['ai-overview'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const toggleMut = useMutation({
    mutationFn: ({ id, is_enabled }: { id: string; is_enabled: boolean }) =>
      api.patch(`/ai/providers/${id}`, { is_enabled }),
    onSuccess: () => {
      toast.ok('Provider status updated')
      void qc.invalidateQueries({ queryKey: ['ai-providers'] })
      void qc.invalidateQueries({ queryKey: ['ai-models'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const testMut = useMutation({
    mutationFn: (id: string) => api.post<any>(`/ai/providers/${id}/test`, {}),
    onSuccess: (res) => {
      toast.ok(`Test result: ${res.status} (${res.latency_ms} ms) — ${res.message}`)
      void qc.invalidateQueries({ queryKey: ['ai-providers'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5">
          <Card title="Add AI Provider Adapter" subtitle="Credentials are write-only and encrypted at rest">
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[11px] font-medium text-[#718096]">Provider</label>
                  <select
                    value={form.provider}
                    onChange={(e) => setForm({ ...form, provider: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-2.5 py-2"
                  >
                    <option value="OPENAI">OpenAI</option>
                    <option value="ANTHROPIC">Anthropic</option>
                    <option value="GROQ">Groq</option>
                    <option value="HUGGINGFACE">Hugging Face</option>
                    <option value="CUSTOM_OPENAI">Custom OpenAI-Compatible</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-medium text-[#718096]">Display Name</label>
                  <input
                    value={form.display_name}
                    onChange={(e) => setForm({ ...form, display_name: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-2.5 py-2"
                  />
                </div>
              </div>

              {form.provider === 'CUSTOM_OPENAI' && (
                <div>
                  <label className="text-[11px] font-medium text-[#718096]">Base URL</label>
                  <input
                    value={form.base_url}
                    onChange={(e) => setForm({ ...form, base_url: e.target.value })}
                    placeholder="https://inference.example.com/v1"
                    className="mt-1 w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-2.5 py-2"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[11px] font-medium text-[#718096]">Default Model</label>
                  <input
                    value={form.default_model}
                    onChange={(e) => setForm({ ...form, default_model: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-2.5 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-[#718096]">Write-Only API Key</label>
                  <input
                    type="password"
                    value={form.api_key}
                    onChange={(e) => setForm({ ...form, api_key: e.target.value })}
                    placeholder="sk-..."
                    className="mt-1 w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-2.5 py-2 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-[11px] font-medium text-[#718096]">Timeout (s)</label>
                  <input
                    type="number"
                    value={form.timeout_seconds}
                    onChange={(e) => setForm({ ...form, timeout_seconds: Number(e.target.value) })}
                    className="mt-1 w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-2.5 py-2"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-[#718096]">Retries</label>
                  <input
                    type="number"
                    value={form.retry_count}
                    onChange={(e) => setForm({ ...form, retry_count: Number(e.target.value) })}
                    className="mt-1 w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-2.5 py-2"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-[#718096]">Rate Limit/min</label>
                  <input
                    type="number"
                    value={form.rate_limit_rpm}
                    onChange={(e) => setForm({ ...form, rate_limit_rpm: Number(e.target.value) })}
                    className="mt-1 w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-2.5 py-2"
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={() => createMut.mutate()}
                disabled={createMut.isPending}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0095D4] text-white py-2 font-semibold hover:bg-[#007fb5] disabled:opacity-50"
              >
                <Plus className="size-3.5" />
                Save Provider Adapter
              </button>
            </div>
          </Card>
        </div>

        <div className="lg:col-span-7">
          <Card title="Configured Providers" subtitle="Masked credentials, health checks, and rate controls">
            <div className="space-y-2.5 text-xs">
              {providers.map((p) => (
                <div
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E7ECF2] dark:border-white/10 p-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-[#172033] dark:text-white">{p.display_name}</span>
                      <span className="rounded bg-slate-100 dark:bg-white/10 px-1.5 py-0.5 font-mono text-[10px]">
                        {p.provider}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          p.last_health_status === 'HEALTHY'
                            ? 'bg-emerald-500/15 text-emerald-600'
                            : p.last_health_status === 'ERROR'
                            ? 'bg-rose-500/15 text-rose-600'
                            : 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300'
                        }`}
                      >
                        {p.last_health_status}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-[#718096] flex items-center gap-2">
                      <KeyRound className="size-3" /> {p.key_hint || 'No key stored'} · Model: {p.default_model} ·{' '}
                      {p.timeout_seconds}s timeout · {p.retry_count} retries
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => testMut.mutate(p.id)}
                      disabled={testMut.isPending}
                      className="rounded-lg border border-[#E7ECF2] dark:border-white/10 px-2.5 py-1 font-medium hover:bg-slate-50 dark:hover:bg-white/5"
                    >
                      Test Connection
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleMut.mutate({ id: p.id, is_enabled: !p.is_enabled })}
                      className={`rounded-lg px-2.5 py-1 font-semibold ${
                        p.is_enabled
                          ? 'bg-emerald-500/15 text-emerald-600'
                          : 'bg-slate-200 text-slate-600 dark:bg-white/10 dark:text-slate-400'
                      }`}
                    >
                      {p.is_enabled ? 'Enabled' : 'Disabled'}
                    </button>
                  </div>
                </div>
              ))}
              {providers.length === 0 && (
                <p className="py-8 text-center text-[#718096]">No providers configured yet.</p>
              )}
            </div>
          </Card>
        </div>
      </div>

      <Card title="Model Catalogue" subtitle="Verified adapter capabilities and context windows">
        <div className="overflow-x-auto text-xs">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-[#E7ECF2] dark:border-white/10 text-[11px] text-[#718096]">
                <th className="py-2 pr-3">Model</th>
                <th className="py-2 pr-3">Provider</th>
                <th className="py-2 pr-3">Context Window</th>
                <th className="py-2 pr-3">Capabilities</th>
                <th className="py-2 pr-3">Availability</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E7ECF2] dark:divide-white/5">
              {models.map((m) => (
                <tr key={`${m.provider}:${m.model_id}`}>
                  <td className="py-2 pr-3 font-medium text-[#172033] dark:text-white">
                    {m.model_name} <span className="font-mono text-[10px] text-[#718096]">({m.model_id})</span>
                  </td>
                  <td className="py-2 pr-3">{m.provider_label}</td>
                  <td className="py-2 pr-3">{m.context_window ? `${m.context_window.toLocaleString()} tokens` : 'Custom'}</td>
                  <td className="py-2 pr-3 font-mono text-[10px] text-[#718096]">{(m.capabilities || []).join(', ')}</td>
                  <td className="py-2 pr-3">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        m.availability === 'CONFIGURED'
                          ? 'bg-emerald-500/15 text-emerald-600'
                          : 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-400'
                      }`}
                    >
                      {m.availability}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}

export function ModelRoutingTab({ rules }: { rules: any[] }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [editing, setEditing] = useState<any | null>(null)

  const saveMut = useMutation({
    mutationFn: (r: any) => api.patch(`/ai/routing/${r.task_type}`, r),
    onSuccess: () => {
      toast.ok('Task routing policy saved')
      setEditing(null)
      void qc.invalidateQueries({ queryKey: ['ai-routing'] })
      void qc.invalidateQueries({ queryKey: ['ai-overview'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  return (
    <div className="space-y-5">
      <Card
        title="Backend Execution Pipeline"
        subtitle="Routing is enforced deterministically on the backend; unavailable providers never bypass security or approval gates."
      >
        <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#172033] dark:text-white">
          {['Incoming Task', 'Primary Model', 'Schema & Policy Validation', 'Secondary Fallback (if required)', 'Audited Result'].map(
            (step, idx, arr) => (
              <div key={step} className="flex items-center gap-2">
                <span className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-3 py-1.5">
                  {step}
                </span>
                {idx < arr.length - 1 && <ArrowRight className="size-3.5 text-[#0095D4]" />}
              </div>
            )
          )}
        </div>
      </Card>

      <Card title="Task-Level Model Routing" subtitle="Configure primary, fallback, timeout, retry, and token budget per AI task">
        <div className="overflow-x-auto text-xs">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-[#E7ECF2] dark:border-white/10 text-[11px] text-[#718096]">
                <th className="py-2 pr-3">Task</th>
                <th className="py-2 pr-3">Primary</th>
                <th className="py-2 pr-3">Secondary Fallback</th>
                <th className="py-2 pr-3">Budget / Temp</th>
                <th className="py-2 pr-3">Timeout / Retries</th>
                <th className="py-2 pr-3">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E7ECF2] dark:divide-white/5">
              {rules.map((r) => (
                <tr key={r.task_type}>
                  <td className="py-2.5 pr-3 font-mono font-semibold text-[#172033] dark:text-white">{r.task_type}</td>
                  <td className="py-2.5 pr-3">
                    {r.primary_provider} · <span className="font-mono text-[#718096]">{r.primary_model}</span>
                  </td>
                  <td className="py-2.5 pr-3 text-[#718096]">
                    {r.secondary_provider || 'None'} {r.secondary_model ? `· ${r.secondary_model}` : ''}
                  </td>
                  <td className="py-2.5 pr-3">
                    {r.max_tokens} tok · {r.temperature}
                  </td>
                  <td className="py-2.5 pr-3">
                    {r.timeout_seconds}s · {r.retry_count}x
                  </td>
                  <td className="py-2.5 pr-3">
                    <button
                      type="button"
                      onClick={() => setEditing({ ...r })}
                      className="rounded-lg border border-[#E7ECF2] dark:border-white/10 px-2.5 py-1 font-medium hover:bg-slate-50 dark:hover:bg-white/5"
                    >
                      Configure
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {editing && (
        <Card title={`Edit Routing — ${editing.task_type}`} subtitle="Update primary/fallback provider and execution limits">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="text-[11px] text-[#718096]">Primary Provider</label>
              <select
                value={editing.primary_provider}
                onChange={(e) => setEditing({ ...editing, primary_provider: e.target.value })}
                className="mt-1 w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-2.5 py-2"
              >
                <option value="OPENAI">OPENAI</option>
                <option value="ANTHROPIC">ANTHROPIC</option>
                <option value="GROQ">GROQ</option>
                <option value="HUGGINGFACE">HUGGINGFACE</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] text-[#718096]">Primary Model</label>
              <input
                value={editing.primary_model}
                onChange={(e) => setEditing({ ...editing, primary_model: e.target.value })}
                className="mt-1 w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-2.5 py-2 font-mono"
              />
            </div>
            <div>
              <label className="text-[11px] text-[#718096]">Secondary Provider</label>
              <select
                value={editing.secondary_provider || ''}
                onChange={(e) => setEditing({ ...editing, secondary_provider: e.target.value || null })}
                className="mt-1 w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-2.5 py-2"
              >
                <option value="">None</option>
                <option value="GROQ">GROQ</option>
                <option value="OPENAI">OPENAI</option>
                <option value="ANTHROPIC">ANTHROPIC</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] text-[#718096]">Max Tokens</label>
              <input
                type="number"
                value={editing.max_tokens}
                onChange={(e) => setEditing({ ...editing, max_tokens: Number(e.target.value) })}
                className="mt-1 w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-2.5 py-2"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 text-xs">
            <button type="button" onClick={() => setEditing(null)} className="rounded-lg border px-3 py-1.5">
              Cancel
            </button>
            <button
              type="button"
              onClick={() => saveMut.mutate(editing)}
              disabled={saveMut.isPending}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0095D4] text-white px-3.5 py-1.5 font-semibold"
            >
              <Save className="size-3.5" /> Save Routing Rule
            </button>
          </div>
        </Card>
      )}
    </div>
  )
}

export function PromptsTab({ prompts }: { prompts: any[] }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [testInput] = useState('Customer order #1042 arrived damaged, requesting KSh 3,500 refund.')
  const [testResult, setTestResult] = useState<any | null>(null)
  const [versions, setVersions] = useState<any[] | null>(null)

  const [form, setForm] = useState({
    name: 'Complaint Triage v1',
    description: 'Structured complaint classification with grounding validation',
    category: 'COMPLAINT_CLASSIFICATION',
    task_type: 'COMPLAINT_CLASSIFICATION',
    system_instructions: 'You are an operations assistant. Classify the complaint and return strict JSON.',
    user_template: 'Classify customer message: {{message}} for order {{order_number}}',
  })

  const createMut = useMutation({
    mutationFn: () => api.post('/ai/prompts', form),
    onSuccess: () => {
      toast.ok('Prompt template created (v1 Draft)')
      void qc.invalidateQueries({ queryKey: ['ai-prompts'] })
      void qc.invalidateQueries({ queryKey: ['ai-overview'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const publishMut = useMutation({
    mutationFn: (id: string) => api.post(`/ai/prompts/${id}/publish`, {}),
    onSuccess: () => {
      toast.ok('Prompt published')
      void qc.invalidateQueries({ queryKey: ['ai-prompts'] })
      void qc.invalidateQueries({ queryKey: ['ai-overview'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const testMut = useMutation({
    mutationFn: (id: string) =>
      api.post<any>(`/ai/prompts/${id}/test`, { sample_input: testInput, variables_values: { message: testInput, order_number: 'ORD-1042' } }),
    onSuccess: (res) => {
      setTestResult(res)
      toast.ok('Prompt test completed')
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const loadVersions = async (id: string) => {
    setSelectedId(id)
    const res = await api.get<{ items: any[] }>(`/ai/prompts/${id}/versions`)
    setVersions(res.items || [])
  }

  const rollbackMut = useMutation({
    mutationFn: ({ id, v }: { id: string; v: number }) => api.post(`/ai/prompts/${id}/rollback?target_version=${v}`, {}),
    onSuccess: () => {
      toast.ok('Rolled back to new draft version')
      void qc.invalidateQueries({ queryKey: ['ai-prompts'] })
      if (selectedId) void loadVersions(selectedId)
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const filtered = prompts.filter(
    (p) =>
      (!category || p.category === category) &&
      (!search || p.name.toLowerCase().includes(search.toLowerCase()) || p.description.toLowerCase().includes(search.toLowerCase()))
  )

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5">
          <Card title="Create Prompt Template" subtitle="Variables in {{braces}} are validated before publishing">
            <div className="space-y-2.5 text-xs">
              <input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Prompt name"
                className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-2.5 py-2"
              />
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value, task_type: e.target.value })}
                className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-2.5 py-2"
              >
                <option value="COMPLAINT_CLASSIFICATION">Complaint Classification</option>
                <option value="CUSTOMER_RESPONSE">Customer Response Drafting</option>
                <option value="INVOICE_EXTRACTION">Invoice Extraction</option>
                <option value="DOCUMENT_CLASSIFICATION">Document Classification</option>
                <option value="SUPPLIER_MATCHING">Supplier Matching</option>
                <option value="WORKFLOW_SUMMARIZATION">Workflow Summarization</option>
              </select>
              <textarea
                rows={2}
                value={form.system_instructions}
                onChange={(e) => setForm({ ...form, system_instructions: e.target.value })}
                placeholder="System instructions"
                className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-2.5 py-2"
              />
              <textarea
                rows={3}
                value={form.user_template}
                onChange={(e) => setForm({ ...form, user_template: e.target.value })}
                placeholder="User template with {{variables}}"
                className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-2.5 py-2 font-mono"
              />
              <button
                type="button"
                onClick={() => createMut.mutate()}
                disabled={createMut.isPending}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0095D4] text-white py-2 font-semibold"
              >
                <Sparkles className="size-3.5" /> Create Prompt Draft
              </button>
            </div>
          </Card>
        </div>

        <div className="lg:col-span-7">
          <Card
            title="Prompt Library"
            subtitle="Versioned templates with variable validation & publishing"
            action={
              <div className="flex items-center gap-2 text-xs">
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search prompts..."
                  className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-2.5 py-1"
                />
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-2 py-1"
                >
                  <option value="">All Categories</option>
                  <option value="COMPLAINT_CLASSIFICATION">Complaint Classification</option>
                  <option value="CUSTOMER_RESPONSE">Customer Response</option>
                  <option value="INVOICE_EXTRACTION">Invoice Extraction</option>
                </select>
              </div>
            }
          >
            <div className="space-y-2.5 text-xs">
              {filtered.map((p) => (
                <div key={p.id} className="rounded-lg border border-[#E7ECF2] dark:border-white/10 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-semibold text-[#172033] dark:text-white">{p.name}</span>
                      <span className="ml-2 font-mono text-[10px] text-[#718096]">v{p.current_version}</span>
                      <span className="ml-2 rounded-full bg-[#0095D4]/10 px-2 py-0.5 text-[10px] font-semibold text-[#0095D4]">
                        {p.status}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => testMut.mutate(p.id)}
                        className="inline-flex items-center gap-1 rounded-lg border px-2 py-1 hover:bg-slate-50 dark:hover:bg-white/5"
                      >
                        <Play className="size-3" /> Test
                      </button>
                      <button
                        type="button"
                        onClick={() => void loadVersions(p.id)}
                        className="inline-flex items-center gap-1 rounded-lg border px-2 py-1 hover:bg-slate-50 dark:hover:bg-white/5"
                      >
                        <History className="size-3" /> Versions
                      </button>
                      {p.status !== 'PUBLISHED' && (
                        <button
                          type="button"
                          onClick={() => publishMut.mutate(p.id)}
                          className="rounded-lg bg-emerald-600 text-white px-2.5 py-1 font-semibold"
                        >
                          Publish
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="text-[11px] text-[#718096]">{p.description}</p>
                  {(p.variables || []).length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {p.variables.map((v: string) => (
                        <span key={v} className="rounded bg-slate-100 dark:bg-white/10 px-1.5 py-0.5 font-mono text-[10px]">
                          {`{{${v}}}`}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
              {filtered.length === 0 && <p className="py-8 text-center text-[#718096]">No prompts found.</p>}
            </div>
          </Card>
        </div>
      </div>

      {testResult && (
        <Card title="Prompt Test Output" subtitle="Sanitized rendering & injection check">
          <pre className="rounded-lg bg-slate-50 dark:bg-white/5 p-3 font-mono text-[11px] overflow-x-auto">
            {JSON.stringify(testResult, null, 2)}
          </pre>
        </Card>
      )}

      {versions && selectedId && (
        <Card title="Prompt Version History" subtitle="Rollback creates a new draft version without rewriting history">
          <div className="space-y-2 text-xs">
            {versions.map((v) => (
              <div key={v.id} className="flex items-center justify-between rounded-lg border border-[#E7ECF2] dark:border-white/10 px-3 py-2">
                <div>
                  <span className="font-mono font-semibold">v{v.version}</span> · {v.status}
                  <p className="text-[11px] text-[#718096] truncate max-w-xl">{v.user_template}</p>
                </div>
                <button
                  type="button"
                  onClick={() => rollbackMut.mutate({ id: selectedId, v: v.version })}
                  className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 hover:bg-slate-50 dark:hover:bg-white/5"
                >
                  <RotateCcw className="size-3" /> Rollback
                </button>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  )
}
