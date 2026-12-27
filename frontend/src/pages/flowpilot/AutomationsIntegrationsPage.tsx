import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'

export default function AutomationsIntegrationsPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const [wfForm, setWfForm] = useState({ name: '', trigger_type: 'EMAIL_RECEIVED', requires_approval: true })
  const [intForm, setIntForm] = useState({ name: '', provider: 'GMAIL', category: 'INBOX', token: '' })

  const wfQ = useQuery({ queryKey: ['fp-workflows'], queryFn: () => api.get<any>('/flowpilot/workflows') })
  const intQ = useQuery({ queryKey: ['fp-integrations'], queryFn: () => api.get<{ items: any[] }>('/flowpilot/integrations') })

  const addWf = useMutation({
    mutationFn: () => api.post('/flowpilot/workflows', wfForm),
    onSuccess: () => {
      toast.ok('Workflow created')
      setWfForm({ name: '', trigger_type: 'EMAIL_RECEIVED', requires_approval: true })
      void qc.invalidateQueries({ queryKey: ['fp-workflows'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const addInt = useMutation({
    mutationFn: () =>
      api.post('/flowpilot/integrations', {
        name: intForm.name,
        provider: intForm.provider,
        category: intForm.category,
        credentials: intForm.token ? { token: intForm.token } : {},
      }),
    onSuccess: () => {
      toast.ok('Integration saved')
      setIntForm({ name: '', provider: 'GMAIL', category: 'INBOX', token: '' })
      void qc.invalidateQueries({ queryKey: ['fp-integrations'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold">Automations &amp; Integrations</h1>
        <p className="text-xs text-slate-500">Configure automated workflow rules, view execution logs, and connect inbox/ERP providers.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0e1629] p-5 space-y-4">
          <h2 className="text-sm font-bold">Workflow Definitions</h2>
          <form onSubmit={(e) => { e.preventDefault(); addWf.mutate() }} className="flex flex-wrap gap-2">
            <input placeholder="Workflow name" value={wfForm.name} onChange={(e) => setWfForm({ ...wfForm, name: e.target.value })} className="flex-1 rounded-lg border border-slate-200 dark:border-white/10 bg-transparent px-3 py-1.5 text-xs" required />
            <select value={wfForm.trigger_type} onChange={(e) => setWfForm({ ...wfForm, trigger_type: e.target.value })} className="rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080d1a] px-3 py-1.5 text-xs">
              <option value="EMAIL_RECEIVED">Email Received</option>
              <option value="INVOICE_UPLOADED">Invoice Uploaded</option>
            </select>
            <button type="submit" className="rounded-lg bg-[#0a74cc] text-white px-4 py-1.5 text-xs font-semibold">Add</button>
          </form>
          <div className="space-y-2 text-xs">
            {(wfQ.data?.definitions || []).map((w: any) => (
              <div key={w.id} className="flex justify-between rounded-lg bg-slate-50 dark:bg-white/5 px-3 py-2">
                <span className="font-semibold">{w.name} ({w.trigger_type})</span>
                <span className="text-[10px] font-bold text-emerald-600">{w.is_active ? 'ACTIVE' : 'PAUSED'}</span>
              </div>
            ))}
          </div>
          <h3 className="text-xs font-bold text-slate-500 pt-2">Recent Executions ({wfQ.data?.executions?.length ?? 0})</h3>
          <div className="space-y-1.5 text-[11px] max-h-48 overflow-y-auto">
            {(wfQ.data?.executions || []).map((ex: any) => (
              <div key={ex.id} className="flex justify-between rounded bg-slate-50 dark:bg-white/5 px-3 py-1.5">
                <span>{ex.trigger_type} → {ex.entity_type}</span>
                <span className="font-bold text-[#0a74cc]">{ex.status}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0e1629] p-5 space-y-4">
          <h2 className="text-sm font-bold">Connect Integration</h2>
          <form onSubmit={(e) => { e.preventDefault(); addInt.mutate() }} className="space-y-2.5">
            <input placeholder="Connection label (e.g. Support Gmail)" value={intForm.name} onChange={(e) => setIntForm({ ...intForm, name: e.target.value })} className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-transparent px-3 py-1.5 text-xs" required />
            <div className="grid grid-cols-2 gap-2">
              <select value={intForm.provider} onChange={(e) => setIntForm({ ...intForm, provider: e.target.value })} className="rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080d1a] px-3 py-1.5 text-xs">
                <option value="GMAIL">Gmail API</option>
                <option value="OUTLOOK">Microsoft Graph</option>
                <option value="IMAP">IMAP</option>
                <option value="SHOPIFY">Shopify</option>
                <option value="WOOCOMMERCE">WooCommerce</option>
                <option value="ACCOUNTING">Accounting System</option>
                <option value="S3">S3 Object Storage</option>
              </select>
              <select value={intForm.category} onChange={(e) => setIntForm({ ...intForm, category: e.target.value })} className="rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080d1a] px-3 py-1.5 text-xs">
                <option value="INBOX">Inbox</option>
                <option value="COMMERCE">Commerce</option>
                <option value="ACCOUNTING">Accounting</option>
                <option value="STORAGE">Storage</option>
              </select>
            </div>
            <input type="password" placeholder="API Key / OAuth Token (optional; encrypted at rest)" value={intForm.token} onChange={(e) => setIntForm({ ...intForm, token: e.target.value })} className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-transparent px-3 py-1.5 text-xs" />
            <button type="submit" className="w-full rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 py-2 text-xs font-semibold">Save Connection</button>
          </form>
          <div className="space-y-2 text-xs">
            {(intQ.data?.items || []).map((i) => (
              <div key={i.id} className="flex justify-between rounded-lg bg-slate-50 dark:bg-white/5 px-3 py-2">
                <span className="font-semibold">{i.name} ({i.provider})</span>
                <span className={`text-[10px] font-bold ${i.status === 'CONNECTED' ? 'text-emerald-600' : 'text-amber-600'}`}>{i.status}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
