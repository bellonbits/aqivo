import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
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
        <h1 className="text-xl font-bold">Policies &amp; AI Configuration</h1>
        <p className="text-xs text-slate-500">Configure deterministic refund limits, auto-resolution rules, and LLM provider adapters.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={(e) => { e.preventDefault(); saveAi.mutate() }} className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0e1629] p-5 space-y-3 text-xs">
          <h2 className="text-sm font-bold">AI Provider Adapter ({aiQ.data?.provider || 'OPENAI'})</h2>
          <select value={aiForm.provider} onChange={(e) => setAiForm({ ...aiForm, provider: e.target.value })} className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080d1a] px-3 py-2">
            <option value="OPENAI">OpenAI</option>
            <option value="ANTHROPIC">Anthropic</option>
            <option value="GROQ">Groq</option>
          </select>
          <input placeholder="Model name" value={aiForm.model_name} onChange={(e) => setAiForm({ ...aiForm, model_name: e.target.value })} className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2" required />
          <input type="number" step="0.01" min="0" max="1" placeholder="Min confidence" value={aiForm.auto_resolve_confidence} onChange={(e) => setAiForm({ ...aiForm, auto_resolve_confidence: e.target.value })} className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2" required />
          <input type="password" placeholder={aiQ.data?.has_api_key ? 'API Key configured (enter to rotate)' : 'Provider API Key (encrypted at rest)'} value={aiForm.api_key} onChange={(e) => setAiForm({ ...aiForm, api_key: e.target.value })} className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2" />
          <button type="submit" className="w-full rounded-lg bg-[#0a74cc] text-white py-2 font-semibold">Save AI Config</button>
        </form>

        <form onSubmit={(e) => { e.preventDefault(); savePol.mutate() }} className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0e1629] p-5 space-y-3 text-xs">
          <h2 className="text-sm font-bold">Deterministic Refund Policy ({polQ.data?.items?.length ?? 0})</h2>
          <input placeholder="Policy name" value={polForm.name} onChange={(e) => setPolForm({ ...polForm, name: e.target.value })} className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2" required />
          <div className="grid grid-cols-2 gap-2">
            <input type="number" placeholder="Return window (days)" value={polForm.return_window_days} onChange={(e) => setPolForm({ ...polForm, return_window_days: Number(e.target.value) })} className="rounded-lg border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2" required />
            <input type="number" placeholder="Max auto-refund ($)" value={polForm.max_auto_refund_amount} onChange={(e) => setPolForm({ ...polForm, max_auto_refund_amount: e.target.value })} className="rounded-lg border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2" required />
          </div>
          <label className="flex items-center gap-2 font-medium">
            <input type="checkbox" checked={polForm.auto_resolve_enabled} onChange={(e) => setPolForm({ ...polForm, auto_resolve_enabled: e.target.checked })} />
            Allow auto-resolution when all policy checks &amp; confidence thresholds pass
          </label>
          <button type="submit" className="w-full rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 py-2 font-semibold">Save Policy</button>
        </form>
      </div>
    </div>
  )
}

export function FlowPilotAuditPage() {
  const logsQ = useQuery({ queryKey: ['fp-audit'], queryFn: () => api.get<{ items: any[] }>('/flowpilot/audit-logs') })
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold">Audit Logs</h1>
        <p className="text-xs text-slate-500">Append-only audit trail across customer cases, invoice reconciliations, and human decisions.</p>
      </div>
      <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0e1629] p-5 overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="text-left text-slate-400 border-b border-slate-100 dark:border-white/10">
            <tr><th className="py-2">Action</th><th>Resource</th><th>Timestamp</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-white/5">
            {(logsQ.data?.items || []).map((a) => (
              <tr key={a.id}>
                <td className="py-2.5 font-mono font-semibold">{a.action}</td>
                <td>{a.resource_type} · {a.resource_id}</td>
                <td className="text-slate-400">{a.created_at}</td>
              </tr>
            ))}
            {!logsQ.data?.items?.length && <tr><td colSpan={3} className="py-6 text-center text-slate-400">No audit events recorded yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  )
}
