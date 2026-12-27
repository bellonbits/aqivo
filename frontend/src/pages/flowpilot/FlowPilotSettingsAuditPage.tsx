import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CpuChipIcon, ShieldCheckIcon, DocumentTextIcon } from '@heroicons/react/24/outline'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'

export function FlowPilotSettingsPage() {
  const qc = useQueryClient()
  const toast = useToast()

  const aiQ = useQuery({ queryKey: ['fp-ai-cfg'], queryFn: () => api.get<any>('/flowpilot/ai/config') })
  const polQ = useQuery({ queryKey: ['fp-policies'], queryFn: () => api.get<{ items: any[] }>('/flowpilot/customer-ops/policies') })

  const [aiForm, setAiForm] = useState({ provider: 'OPENAI', model_name: 'gpt-4o-mini', auto_resolve_confidence: '0.85', api_key: '' })
  const [polForm, setPolForm] = useState({ name: 'Standard Refund Policy', return_window_days: 30, max_auto_refund_amount: '100', auto_resolve_enabled: false })

  const saveAi = useMutation({
    mutationFn: () => api.put('/flowpilot/ai/config', aiForm),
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
      toast.ok('Refund policy updated')
      void qc.invalidateQueries({ queryKey: ['fp-policies'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
          Policies &amp; AI Configuration
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Configure deterministic refund limits, human-in-the-loop rules, and LLM provider adapters.
        </p>
      </div>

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
              AI Provider Adapter
            </span>
            <span className="rounded-full bg-slate-100 dark:bg-white/10 px-2.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
              {aiQ.data?.provider || 'OPENAI'}
            </span>
          </div>

          <select
            value={aiForm.provider}
            onChange={(e) => setAiForm({ ...aiForm, provider: e.target.value })}
            className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080d1a] px-3 py-2"
          >
            <option value="OPENAI">OpenAI</option>
            <option value="ANTHROPIC">Anthropic</option>
            <option value="GROQ">Groq</option>
          </select>
          <input
            placeholder="Model name"
            value={aiForm.model_name}
            onChange={(e) => setAiForm({ ...aiForm, model_name: e.target.value })}
            className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2"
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
            className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2"
            required
          />
          <input
            type="password"
            placeholder={aiQ.data?.has_api_key ? 'API Key configured (enter to rotate)' : 'Provider API Key (encrypted at rest)'}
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
              Deterministic Refund Policy
            </span>
            <span className="rounded-full bg-slate-100 dark:bg-white/10 px-2.5 py-0.5 text-[10px] font-semibold">
              {polQ.data?.items?.length ?? 0} active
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
              placeholder="Max auto-refund ($)"
              value={polForm.max_auto_refund_amount}
              onChange={(e) => setPolForm({ ...polForm, max_auto_refund_amount: e.target.value })}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2"
              required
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
            Save Policy
          </button>
        </form>
      </div>
    </div>
  )
}

export function FlowPilotAuditPage() {
  const logsQ = useQuery({ queryKey: ['fp-audit'], queryFn: () => api.get<{ items: any[] }>('/flowpilot/audit-logs') })
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">Audit Log</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Append-only audit trail across customer cases, invoice reconciliations, and human approvals.
        </p>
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
            {(logsQ.data?.items || []).map((a) => (
              <tr key={a.id} className="hover:bg-slate-50/70 dark:hover:bg-white/5">
                <td className="py-3 font-mono font-semibold text-slate-900 dark:text-white">{a.action}</td>
                <td className="py-3 text-slate-600 dark:text-slate-300">
                  {a.resource_type} · {a.resource_id}
                </td>
                <td className="py-3 text-right text-slate-400">{a.created_at}</td>
              </tr>
            ))}
            {!logsQ.data?.items?.length && (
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
    </div>
  )
}
