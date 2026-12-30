import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CpuChipIcon, ShieldCheckIcon, DocumentTextIcon } from '@heroicons/react/24/outline'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'
import { ApprovalDrawer } from '@/components/automate/AutomateUI'

export function FlowPilotSettingsPage() {
  const qc = useQueryClient()
  const toast = useToast()

  const aiQ = useQuery({ queryKey: ['fp-ai-cfg'], queryFn: () => api.get<any>('/flowpilot/ai/config') })
  const polQ = useQuery({ queryKey: ['fp-policies'], queryFn: () => api.get<{ items: any[] }>('/flowpilot/customer-ops/policies') })
  const healthMut = useMutation({
    mutationFn: () => api.post<any>('/flowpilot/ai/health', {}),
    onError: (e: Error) => toast.err(e.message),
  })

  const [aiForm, setAiForm] = useState({
    provider: 'OPENAI',
    model_name: 'gpt-4o-mini',
    fallback_provider: 'GROQ',
    prompt_version: 'v1.0',
    auto_resolve_confidence: '0.85',
    temperature: '0.10',
    max_tokens: 1024,
    case_model: 'gpt-4o-mini',
    invoice_model: 'gpt-4o-mini',
    reply_model: 'gpt-4o-mini',
    api_key: '',
  })
  const [polForm, setPolForm] = useState({
    name: 'Standard Refund Policy',
    return_window_days: 30,
    max_auto_refund_amount: '10000',
    require_approval_above: '5000',
    escalate_above: '25000',
    escalation_role: 'FINANCE_ADMIN',
    min_ai_confidence: '0.85',
    auto_resolve_enabled: false,
    notes: '',
  })

  const policies = polQ.data?.items || []
  const activePolicy = policies.find((p) => p.is_active) || policies[0]

  const saveAi = useMutation({
    mutationFn: () =>
      api.put('/flowpilot/ai/config', {
        provider: aiForm.provider,
        model_name: aiForm.model_name,
        fallback_provider: aiForm.fallback_provider || null,
        prompt_version: aiForm.prompt_version,
        auto_resolve_confidence: aiForm.auto_resolve_confidence,
        temperature: aiForm.temperature,
        max_tokens: aiForm.max_tokens,
        task_routing: {
          CASE_CLASSIFY: { provider: aiForm.provider, model_name: aiForm.case_model },
          INVOICE_EXTRACT: { provider: aiForm.provider, model_name: aiForm.invoice_model },
          REPLY_DRAFT: { provider: aiForm.provider, model_name: aiForm.reply_model },
        },
        api_key: aiForm.api_key || undefined,
      }),
    onSuccess: () => {
      toast.ok('AI provider configuration saved')
      setAiForm((f) => ({ ...f, api_key: '' }))
      void qc.invalidateQueries({ queryKey: ['fp-ai-cfg'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const savePol = useMutation({
    mutationFn: () => api.post('/flowpilot/customer-ops/policies', polForm),
    onSuccess: () => {
      toast.ok('New policy version published')
      setPolForm((f) => ({ ...f, notes: '' }))
      void qc.invalidateQueries({ queryKey: ['fp-policies'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const activatePol = useMutation({
    mutationFn: (id: string) => api.post(`/flowpilot/customer-ops/policies/${id}/activate`, {}),
    onSuccess: () => {
      toast.ok('Policy version activated')
      void qc.invalidateQueries({ queryKey: ['fp-policies'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Policies &amp; AI Configuration
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Deterministic refund thresholds, escalation rules, policy versioning, and LLM provider routing.
          </p>
        </div>
        <button
          type="button"
          onClick={() => healthMut.mutate()}
          className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11192e] px-3.5 py-2 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-white/5 transition"
        >
          {healthMut.isPending ? 'Checking providers...' : 'Check Provider Health'}
        </button>
      </div>

      {/* Policy Overview */}
      {activePolicy && (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
          <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-4">
            <p className="text-[11px] text-slate-400">Active Policy</p>
            <p className="mt-1 font-semibold text-slate-900 dark:text-white truncate">{activePolicy.name}</p>
            <span className="mt-1 inline-block rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-600">
              v{activePolicy.version ?? 1} · Active
            </span>
          </div>
          <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-4">
            <p className="text-[11px] text-slate-400">Max Auto-Refund</p>
            <p className="mt-1 text-base font-bold text-slate-900 dark:text-white">
              KSh {Number(activePolicy.max_auto_refund_amount || 0).toLocaleString()}
            </p>
            <p className="text-[11px] text-slate-400">{activePolicy.return_window_days}d return window</p>
          </div>
          <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-4">
            <p className="text-[11px] text-slate-400">Approval Required Above</p>
            <p className="mt-1 text-base font-bold text-slate-900 dark:text-white">
              KSh {Number(activePolicy.require_approval_above ?? 5000).toLocaleString()}
            </p>
            <p className="text-[11px] text-slate-400">Human gate enforced</p>
          </div>
          <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-4">
            <p className="text-[11px] text-slate-400">Escalate Above</p>
            <p className="mt-1 text-base font-bold text-slate-900 dark:text-white">
              KSh {Number(activePolicy.escalate_above ?? 25000).toLocaleString()}
            </p>
            <p className="text-[11px] text-slate-400">{activePolicy.escalation_role || 'FINANCE_ADMIN'}</p>
          </div>
          <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-4">
            <p className="text-[11px] text-slate-400">Min AI Confidence</p>
            <p className="mt-1 text-base font-bold text-slate-900 dark:text-white">
              {Math.round(Number(activePolicy.min_ai_confidence || 0.85) * 100)}%
            </p>
            <p className="text-[11px] text-slate-400">
              {activePolicy.auto_resolve_enabled ? 'Auto-resolve enabled' : 'Manual approval only'}
            </p>
          </div>
        </div>
      )}

      {/* Provider Health Dashboard */}
      {healthMut.data?.providers && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          {healthMut.data.providers.map((p: any) => (
            <div key={p.provider} className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-4 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-900 dark:text-white">{p.provider}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    p.status === 'HEALTHY'
                      ? 'bg-emerald-500/15 text-emerald-600'
                      : p.status === 'UNCONFIGURED'
                      ? 'bg-slate-100 dark:bg-white/10 text-slate-500'
                      : 'bg-amber-500/15 text-amber-600'
                  }`}
                >
                  {p.status}
                </span>
              </div>
              <p className="text-[11px] text-slate-400">Model: {p.model} · {p.latency_ms} ms</p>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            saveAi.mutate()
          }}
          className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-3.5 text-xs"
        >
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <CpuChipIcon className="size-4 text-[#1d7afc]" />
              AI Provider &amp; Model Routing
            </span>
            <span className="rounded-full bg-slate-100 dark:bg-white/10 px-2.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
              {aiQ.data?.provider || 'OPENAI'} {aiQ.data?.key_hint ? `· ${aiQ.data.key_hint}` : ''}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <select
              value={aiForm.provider}
              onChange={(e) => setAiForm({ ...aiForm, provider: e.target.value })}
              className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080d1a] px-3 py-2"
            >
              <option value="OPENAI">Primary: OpenAI</option>
              <option value="ANTHROPIC">Primary: Anthropic</option>
              <option value="GROQ">Primary: Groq</option>
            </select>
            <select
              value={aiForm.fallback_provider}
              onChange={(e) => setAiForm({ ...aiForm, fallback_provider: e.target.value })}
              className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080d1a] px-3 py-2"
            >
              <option value="">No fallback</option>
              <option value="GROQ">Fallback: Groq</option>
              <option value="OPENAI">Fallback: OpenAI</option>
              <option value="ANTHROPIC">Fallback: Anthropic</option>
            </select>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <input
              placeholder="Default model"
              value={aiForm.model_name}
              onChange={(e) => setAiForm({ ...aiForm, model_name: e.target.value })}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2"
              required
            />
            <input
              type="number"
              step="0.01"
              min="0"
              max="1"
              placeholder="Min confidence"
              value={aiForm.auto_resolve_confidence}
              onChange={(e) => setAiForm({ ...aiForm, auto_resolve_confidence: e.target.value })}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2"
              required
            />
            <input
              type="number"
              step="0.05"
              min="0"
              max="2"
              placeholder="Temp"
              value={aiForm.temperature}
              onChange={(e) => setAiForm({ ...aiForm, temperature: e.target.value })}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2"
            />
          </div>

          <div className="grid grid-cols-3 gap-2">
            <input
              placeholder="Case model"
              value={aiForm.case_model}
              onChange={(e) => setAiForm({ ...aiForm, case_model: e.target.value })}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-2.5 py-1.5 text-[11px]"
            />
            <input
              placeholder="Invoice model"
              value={aiForm.invoice_model}
              onChange={(e) => setAiForm({ ...aiForm, invoice_model: e.target.value })}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-2.5 py-1.5 text-[11px]"
            />
            <input
              placeholder="Reply model"
              value={aiForm.reply_model}
              onChange={(e) => setAiForm({ ...aiForm, reply_model: e.target.value })}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-2.5 py-1.5 text-[11px]"
            />
          </div>

          <input
            type="password"
            placeholder={aiQ.data?.has_api_key ? `Key configured (${aiQ.data.key_hint || 'sealed'}) — enter to rotate` : 'Provider API Key (encrypted at rest)'}
            value={aiForm.api_key}
            onChange={(e) => setAiForm({ ...aiForm, api_key: e.target.value })}
            className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2"
          />
          <button type="submit" className="w-full rounded-xl bg-[#1d7afc] text-white py-2 font-semibold hover:bg-[#1668db] transition">
            Save AI Configuration
          </button>
        </form>

        <form
          onSubmit={(e) => {
            e.preventDefault()
            savePol.mutate()
          }}
          className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-3.5 text-xs"
        >
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <ShieldCheckIcon className="size-4 text-emerald-500" />
              Deterministic Refund &amp; Escalation Policy
            </span>
            <span className="rounded-full bg-slate-100 dark:bg-white/10 px-2.5 py-0.5 text-[10px] font-semibold">
              {policies.length} versions
            </span>
          </div>

          <input
            placeholder="Policy name"
            value={polForm.name}
            onChange={(e) => setPolForm({ ...polForm, name: e.target.value })}
            className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2"
            required
          />
          <div className="grid grid-cols-2 gap-2.5">
            <input
              type="number"
              placeholder="Return window (days)"
              value={polForm.return_window_days}
              onChange={(e) => setPolForm({ ...polForm, return_window_days: Number(e.target.value) })}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2"
              required
            />
            <input
              type="number"
              placeholder="Max auto-refund (KES)"
              value={polForm.max_auto_refund_amount}
              onChange={(e) => setPolForm({ ...polForm, max_auto_refund_amount: e.target.value })}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2"
              required
            />
            <input
              type="number"
              placeholder="Require approval above (KES)"
              value={polForm.require_approval_above}
              onChange={(e) => setPolForm({ ...polForm, require_approval_above: e.target.value })}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2"
              required
            />
            <input
              type="number"
              placeholder="Escalate above (KES)"
              value={polForm.escalate_above}
              onChange={(e) => setPolForm({ ...polForm, escalate_above: e.target.value })}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2"
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <select
              value={polForm.escalation_role}
              onChange={(e) => setPolForm({ ...polForm, escalation_role: e.target.value })}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080d1a] px-3 py-2"
            >
              <option value="FINANCE_ADMIN">Escalate to: Finance Admin</option>
              <option value="WORKSPACE_OWNER">Escalate to: Workspace Owner</option>
              <option value="OPERATIONS_LEAD">Escalate to: Operations Lead</option>
            </select>
            <input
              placeholder="Change rationale / notes"
              value={polForm.notes}
              onChange={(e) => setPolForm({ ...polForm, notes: e.target.value })}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2"
            />
          </div>
          <label className="flex items-center gap-2 font-medium text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={polForm.auto_resolve_enabled}
              onChange={(e) => setPolForm({ ...polForm, auto_resolve_enabled: e.target.checked })}
            />
            Allow auto-resolution when all policy checks &amp; confidence thresholds pass
          </label>
          <button
            type="submit"
            className="w-full rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 py-2 font-semibold"
          >
            Publish Policy Version
          </button>
        </form>
      </div>

      {/* Policy History */}
      <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-3 text-xs">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Policy Version History</h2>
        <div className="divide-y divide-slate-100 dark:divide-white/5">
          {policies.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div>
                <p className="font-semibold text-slate-900 dark:text-white">
                  v{p.version ?? 1} · {p.name}{' '}
                  {p.is_active && (
                    <span className="ml-1.5 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-600">
                      ACTIVE
                    </span>
                  )}
                </p>
                <p className="text-[11px] text-slate-400">
                  Max auto-refund KSh {Number(p.max_auto_refund_amount || 0).toLocaleString()} · Approval &gt; KSh{' '}
                  {Number(p.require_approval_above ?? 5000).toLocaleString()} · Escalate &gt; KSh{' '}
                  {Number(p.escalate_above ?? 25000).toLocaleString()} ({p.escalation_role || 'FINANCE_ADMIN'})
                  {p.notes ? ` · ${p.notes}` : ''}
                </p>
              </div>
              {!p.is_active && (
                <button
                  type="button"
                  onClick={() => activatePol.mutate(p.id)}
                  className="rounded-lg border border-slate-200 dark:border-white/10 px-2.5 py-1 text-[11px] font-medium hover:bg-slate-50 dark:hover:bg-white/5"
                >
                  Activate
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

export function FlowPilotAuditPage() {
  const [search, setSearch] = useState('')
  const [selectedAudit, setSelectedAudit] = useState<any | null>(null)
  const logsQ = useQuery({ queryKey: ['fp-audit'], queryFn: () => api.get<{ items: any[] }>('/flowpilot/audit-logs') })
  const items = (logsQ.data?.items || []).filter((a) =>
    search.trim() ? `${a.action} ${a.resource_type} ${a.resource_id}`.toLowerCase().includes(search.toLowerCase()) : true
  )

  const exportCsv = () => {
    if (!items.length) return
    const csv = ['action,resource_type,resource_id,created_at', ...items.map((a) => `${a.action},${a.resource_type},${a.resource_id},${a.created_at}`)].join('\n')
    const blob = new Blob([csv], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const el = document.createElement('a')
    el.href = url
    el.download = 'aqivo-automate-audit-logs.csv'
    el.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">Audit Log</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Append-only audit trail across customer cases, invoice reconciliations, and human approvals.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter action or resource..."
            className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11192e] px-3 py-1.5 outline-none"
          />
          <button
            type="button"
            onClick={exportCsv}
            className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11192e] px-3 py-1.5 font-medium"
          >
            Export CSV
          </button>
        </div>
      </div>
      <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-100 dark:border-white/10 text-[11px] font-medium text-slate-400">
              <th className="py-2.5">Action</th>
              <th className="py-2.5">Resource</th>
              <th className="py-2.5 text-right">Timestamp</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-white/5">
            {items.map((a) => (
              <tr
                key={a.id}
                onClick={() => setSelectedAudit(a)}
                className="cursor-pointer hover:bg-slate-50/70 dark:hover:bg-white/5"
              >
                <td className="py-3 font-mono font-semibold text-slate-900 dark:text-white">{a.action}</td>
                <td className="py-3 text-slate-600 dark:text-slate-300">
                  {a.resource_type} · {a.resource_id}
                </td>
                <td className="py-3 text-right text-slate-400">{a.created_at}</td>
              </tr>
            ))}
            {!items.length && (
              <tr>
                <td colSpan={3} className="py-10 text-center text-xs text-slate-400">
                  <DocumentTextIcon className="size-6 mx-auto mb-1 text-slate-300" />
                  No audit events recorded yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <ApprovalDrawer
        open={Boolean(selectedAudit)}
        title={selectedAudit ? `Audit Event — ${selectedAudit.action}` : 'Audit Event'}
        subtitle={selectedAudit?.created_at}
        onClose={() => setSelectedAudit(null)}
      >
        {selectedAudit && (
          <div className="space-y-3 text-xs">
            <div>
              <p className="text-[11px] text-slate-400">Resource</p>
              <p className="font-mono font-semibold mt-0.5">{selectedAudit.resource_type} · {selectedAudit.resource_id || '—'}</p>
            </div>
            <div>
              <p className="text-[11px] text-slate-400">Actor User ID</p>
              <p className="font-mono mt-0.5">{selectedAudit.user_id || 'System'}</p>
            </div>
            <div>
              <p className="text-[11px] text-slate-400">Event Metadata</p>
              <pre className="mt-1 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 p-3 font-mono text-[11px] overflow-x-auto">
                {JSON.stringify(selectedAudit.meta || {}, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </ApprovalDrawer>
    </div>
  )
}
