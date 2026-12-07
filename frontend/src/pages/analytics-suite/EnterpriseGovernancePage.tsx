import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BellAlertIcon, GlobeAltIcon, KeyIcon, ShieldCheckIcon, SquaresPlusIcon } from '@heroicons/react/24/outline'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'

export default function EnterpriseGovernancePage() {
  const qc = useQueryClient()
  const toast = useToast()
  const [tab, setTab] = useState<'consolidation' | 'alerts' | 'widgets_keys'>('consolidation')
  const [targetCurrency, setTargetCurrency] = useState('KES')
  const [newRawKey, setNewRawKey] = useState<string | null>(null)

  const consQ = useQuery({
    queryKey: ['ent-consolidation', targetCurrency],
    queryFn: () => api.get<any>('/enterprise/consolidation', { target_currency: targetCurrency }),
  })
  const rulesQ = useQuery({ queryKey: ['ent-rules'], queryFn: () => api.get<{ items: any[] }>('/enterprise/alerts/rules') })
  const incQ = useQuery({ queryKey: ['ent-incidents'], queryFn: () => api.get<{ items: any[] }>('/enterprise/alerts/incidents') })
  const widgetsQ = useQuery({ queryKey: ['ent-widgets'], queryFn: () => api.get<{ items: any[] }>('/enterprise/widgets') })
  const keysQ = useQuery({ queryKey: ['ent-keys'], queryFn: () => api.get<{ items: any[] }>('/enterprise/api-keys') })
  const compQ = useQuery({ queryKey: ['ent-compliance'], queryFn: () => api.get<any>('/enterprise/compliance/summary') })

  const [elimForm, setElimForm] = useState({ period_key: new Date().toISOString().slice(0, 7), amount: '', description: '' })
  const [ruleForm, setRuleForm] = useState({ name: '', metric: 'NET_MARGIN_PCT', operator: 'LT', threshold: '10' })
  const [widgetForm, setWidgetForm] = useState({ title: '', metric_key: 'TOTAL_REVENUE', target_value: '' })
  const [keyName, setKeyName] = useState('')

  const addElimMut = useMutation({
    mutationFn: () => api.post('/enterprise/eliminations', { ...elimForm, currency: targetCurrency }),
    onSuccess: () => {
      toast.ok('Inter-company elimination recorded')
      setElimForm((f) => ({ ...f, amount: '', description: '' }))
      void qc.invalidateQueries({ queryKey: ['ent-consolidation'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const addRuleMut = useMutation({
    mutationFn: () => api.post('/enterprise/alerts/rules', ruleForm),
    onSuccess: () => {
      toast.ok('Alert rule created')
      setRuleForm((f) => ({ ...f, name: '' }))
      void qc.invalidateQueries({ queryKey: ['ent-rules'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const evalRulesMut = useMutation({
    mutationFn: () => api.post<{ triggered_count: number }>('/enterprise/alerts/evaluate'),
    onSuccess: (res) => {
      toast.ok(`Evaluated rules: ${res.triggered_count} incident(s) triggered`)
      void qc.invalidateQueries({ queryKey: ['ent-incidents'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const ackMut = useMutation({
    mutationFn: (id: string) => api.post(`/enterprise/alerts/incidents/${id}/acknowledge`),
    onSuccess: () => {
      toast.ok('Incident acknowledged')
      void qc.invalidateQueries({ queryKey: ['ent-incidents'] })
    },
  })

  const addWidgetMut = useMutation({
    mutationFn: () => api.post('/enterprise/widgets', { ...widgetForm, target_value: widgetForm.target_value || null }),
    onSuccess: () => {
      toast.ok('Custom KPI widget added')
      setWidgetForm({ title: '', metric_key: 'TOTAL_REVENUE', target_value: '' })
      void qc.invalidateQueries({ queryKey: ['ent-widgets'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const addKeyMut = useMutation({
    mutationFn: () => api.post<{ raw_key: string }>('/enterprise/api-keys', { name: keyName }),
    onSuccess: (res) => {
      setNewRawKey(res.raw_key)
      setKeyName('')
      toast.ok('API key generated (copy it now)')
      void qc.invalidateQueries({ queryKey: ['ent-keys'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const cons = consQ.data
  const comp = compQ.data

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Enterprise Consolidation &amp; Governance</h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Multi-branch FX consolidation, inter-company eliminations, threshold alerts, custom KPIs, and API keys.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5 rounded-full bg-white dark:bg-[#111a2e] p-1 border border-slate-200/80 dark:border-white/10">
          {[
            { id: 'consolidation', label: 'Consolidation (Ph 7)' },
            { id: 'alerts', label: 'Alerts & Webhooks (Ph 8)' },
            { id: 'widgets_keys', label: 'KPIs, API Keys & Compliance (Ph 9)' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id as typeof tab)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                tab === t.id ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'consolidation' && (
        <div className="space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold"><GlobeAltIcon className="h-5 w-5 text-[#0a74cc]" /> Group Consolidated Summary</div>
            <select value={targetCurrency} onChange={(e) => setTargetCurrency(e.target.value)} className="rounded-full bg-white dark:bg-[#111a2e] border border-slate-200 dark:border-white/10 px-4 py-1.5 text-xs font-semibold">
              <option value="KES">Consolidate in KES</option>
              <option value="USD">Consolidate in USD</option>
              <option value="EUR">Consolidate in EUR</option>
            </select>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Consolidated Revenue', val: cons?.consolidated_revenue ?? 0 },
              { label: 'Consolidated Expenses', val: cons?.consolidated_expenses ?? 0 },
              { label: 'Consolidated Net Profit', val: cons?.consolidated_net_profit ?? 0 },
              { label: 'Eliminated Inter-company', val: cons?.eliminated_revenue_expense ?? 0 },
            ].map((k) => (
              <div key={k.label} className="rounded-3xl bg-white dark:bg-[#111a2e] p-5 border border-slate-200/70 dark:border-white/10 shadow-sm">
                <p className="text-xs text-slate-500">{k.label} ({targetCurrency})</p>
                <p className="mt-2 text-2xl font-bold">{Number(k.val).toLocaleString()}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <form onSubmit={(e) => { e.preventDefault(); addElimMut.mutate() }} className="rounded-3xl bg-white dark:bg-[#111a2e] p-5 border border-slate-200/70 dark:border-white/10 shadow-sm space-y-3">
              <h2 className="text-sm font-bold">Record Inter-Company Elimination</h2>
              <input value={elimForm.period_key} onChange={(e) => setElimForm({ ...elimForm, period_key: e.target.value })} placeholder="YYYY-MM" className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2 text-xs" required />
              <input type="number" step="0.01" min="0.01" value={elimForm.amount} onChange={(e) => setElimForm({ ...elimForm, amount: e.target.value })} placeholder="Amount" className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2 text-xs" required />
              <input value={elimForm.description} onChange={(e) => setElimForm({ ...elimForm, description: e.target.value })} placeholder="Description" className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2 text-xs" />
              <button type="submit" className="w-full rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 py-2 text-xs font-semibold">Apply Elimination</button>
            </form>
            <div className="lg:col-span-2 rounded-3xl bg-white dark:bg-[#111a2e] p-5 border border-slate-200/70 dark:border-white/10 shadow-sm overflow-x-auto">
              <h2 className="text-sm font-bold mb-3">Branch Performance ({targetCurrency})</h2>
              <table className="w-full text-xs">
                <thead className="text-left text-slate-400 border-b border-slate-100 dark:border-white/10">
                  <tr><th className="py-2">Branch</th><th>Local CCY</th><th>FX Rate</th><th>Revenue</th><th>Expenses</th><th>Net Profit</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                  {(cons?.branches || []).map((b: any) => (
                    <tr key={b.branch_id}>
                      <td className="py-2.5 font-semibold">{b.branch_name} ({b.branch_code})</td>
                      <td>{b.local_currency}</td>
                      <td>{b.fx_rate_to_target}</td>
                      <td>{b.revenue_consolidated.toLocaleString()}</td>
                      <td>{b.expenses_consolidated.toLocaleString()}</td>
                      <td className="font-bold">{b.net_profit_consolidated.toLocaleString()}</td>
                    </tr>
                  ))}
                  {!cons?.branches?.length && <tr><td colSpan={6} className="py-6 text-center text-slate-400">No branches configured yet.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'alerts' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <form onSubmit={(e) => { e.preventDefault(); addRuleMut.mutate() }} className="rounded-3xl bg-white dark:bg-[#111a2e] p-5 border border-slate-200/70 dark:border-white/10 shadow-sm space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold"><BellAlertIcon className="h-5 w-5 text-[#e65100]" /> Create Alert Rule</div>
            <input placeholder="Rule name" value={ruleForm.name} onChange={(e) => setRuleForm({ ...ruleForm, name: e.target.value })} className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2 text-xs" required />
            <select value={ruleForm.metric} onChange={(e) => setRuleForm({ ...ruleForm, metric: e.target.value })} className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0e1629] px-3 py-2 text-xs">
              <option value="NET_MARGIN_PCT">Net Margin %</option>
              <option value="CASH_BALANCE">Cash Balance</option>
              <option value="EXPENSE_SPIKE">Expense Anomalies Count</option>
              <option value="OVERDUE_AR">Open Receivables</option>
            </select>
            <div className="grid grid-cols-2 gap-2">
              <select value={ruleForm.operator} onChange={(e) => setRuleForm({ ...ruleForm, operator: e.target.value })} className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0e1629] px-3 py-2 text-xs">
                <option value="LT">&lt; Less Than</option>
                <option value="GT">&gt; Greater Than</option>
              </select>
              <input type="number" step="0.01" value={ruleForm.threshold} onChange={(e) => setRuleForm({ ...ruleForm, threshold: e.target.value })} className="rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2 text-xs" required />
            </div>
            <button type="submit" className="w-full rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 py-2 text-xs font-semibold">Save Rule</button>
            <button type="button" onClick={() => evalRulesMut.mutate()} className="w-full rounded-xl border border-slate-300 dark:border-white/20 py-2 text-xs font-semibold">Evaluate Rules Now</button>
          </form>

          <div className="lg:col-span-2 rounded-3xl bg-white dark:bg-[#111a2e] p-5 border border-slate-200/70 dark:border-white/10 shadow-sm space-y-3">
            <h2 className="text-sm font-bold">Active Rules ({rulesQ.data?.items?.length ?? 0}) &amp; Triggered Incidents</h2>
            <div className="space-y-2 text-xs">
              {(incQ.data?.items || []).map((inc) => (
                <div key={inc.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-slate-50 dark:bg-white/5 px-4 py-3">
                  <div>
                    <p className="font-bold">{inc.message}</p>
                    <p className="text-slate-400">Severity: {inc.severity} · Status: {inc.status}</p>
                  </div>
                  {inc.status === 'OPEN' && (
                    <button onClick={() => ackMut.mutate(inc.id)} className="rounded-full bg-slate-900 text-white px-3 py-1 text-[11px] font-semibold">Acknowledge</button>
                  )}
                </div>
              ))}
              {!incQ.data?.items?.length && <p className="text-slate-400">No alert incidents triggered yet.</p>}
            </div>
          </div>
        </div>
      )}

      {tab === 'widgets_keys' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Custom KPI Widgets */}
          <div className="rounded-3xl bg-white dark:bg-[#111a2e] p-5 border border-slate-200/70 dark:border-white/10 shadow-sm space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold"><SquaresPlusIcon className="h-5 w-5 text-[#0a74cc]" /> Custom Executive KPIs</div>
            <form onSubmit={(e) => { e.preventDefault(); addWidgetMut.mutate() }} className="space-y-2">
              <input placeholder="Widget title" value={widgetForm.title} onChange={(e) => setWidgetForm({ ...widgetForm, title: e.target.value })} className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2 text-xs" required />
              <select value={widgetForm.metric_key} onChange={(e) => setWidgetForm({ ...widgetForm, metric_key: e.target.value })} className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0e1629] px-3 py-2 text-xs">
                <option value="TOTAL_REVENUE">Total Revenue</option>
                <option value="NET_PROFIT">Net Profit</option>
                <option value="CASH_BALANCE">Ending Cash Balance</option>
                <option value="GROSS_MARGIN_PCT">Gross Margin %</option>
                <option value="PROJECTED_6M_NET">6M Projected Net Cash Flow</option>
              </select>
              <input type="number" placeholder="Target value (optional)" value={widgetForm.target_value} onChange={(e) => setWidgetForm({ ...widgetForm, target_value: e.target.value })} className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2 text-xs" />
              <button type="submit" className="w-full rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 py-2 text-xs font-semibold">Add KPI Widget</button>
            </form>
            <div className="space-y-2 text-xs pt-2">
              {(widgetsQ.data?.items || []).map((w) => (
                <div key={w.id} className="flex justify-between rounded-xl bg-slate-50 dark:bg-white/5 px-3 py-2">
                  <span className="font-semibold">{w.title}</span>
                  <span className="font-bold">{w.current_value.toLocaleString()} {w.target_attainment_pct ? `(${w.target_attainment_pct}%)` : ''}</span>
                </div>
              ))}
            </div>
          </div>

          {/* API Keys */}
          <div className="rounded-3xl bg-white dark:bg-[#111a2e] p-5 border border-slate-200/70 dark:border-white/10 shadow-sm space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold"><KeyIcon className="h-5 w-5 text-[#e65100]" /> Programmatic API Keys</div>
            <form onSubmit={(e) => { e.preventDefault(); addKeyMut.mutate() }} className="flex gap-2">
              <input placeholder="Key label (e.g. PowerBI Sync)" value={keyName} onChange={(e) => setKeyName(e.target.value)} className="flex-1 rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2 text-xs" required />
              <button type="submit" className="rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-4 py-2 text-xs font-semibold">Issue</button>
            </form>
            {newRawKey && (
              <div className="rounded-xl bg-emerald-500/10 p-3 text-[11px] font-mono break-all text-emerald-700 dark:text-emerald-300">
                Copy once: {newRawKey}
              </div>
            )}
            <div className="space-y-2 text-xs">
              {(keysQ.data?.items || []).map((k) => (
                <div key={k.id} className="flex justify-between rounded-xl bg-slate-50 dark:bg-white/5 px-3 py-2">
                  <span>{k.name} (<span className="font-mono">{k.prefix}...</span>)</span>
                  <span className={k.is_active ? 'text-emerald-600 font-bold' : 'text-slate-400'}>{k.is_active ? 'ACTIVE' : 'REVOKED'}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Compliance Posture */}
          <div className="rounded-3xl bg-white dark:bg-[#111a2e] p-5 border border-slate-200/70 dark:border-white/10 shadow-sm space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold"><ShieldCheckIcon className="h-5 w-5 text-emerald-600" /> Enterprise Compliance Posture</div>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between py-1 border-b border-slate-100 dark:border-white/5"><span>Tenant Isolation</span><span className="font-bold text-emerald-600">{comp?.tenant_isolation ?? 'ENFORCED'}</span></div>
              <div className="flex justify-between py-1 border-b border-slate-100 dark:border-white/5"><span>Credential Vault</span><span className="font-semibold">{comp?.credential_encryption ?? 'AES-GCM'}</span></div>
              <div className="flex justify-between py-1 border-b border-slate-100 dark:border-white/5"><span>Audit Events Logged</span><span className="font-bold">{comp?.audit_events_count ?? 0}</span></div>
              <div className="flex justify-between py-1 border-b border-slate-100 dark:border-white/5"><span>Closed Fiscal Periods</span><span className="font-bold">{comp?.closed_fiscal_periods ?? 0}</span></div>
              <div className="flex justify-between py-1"><span>Encrypted Data Sources</span><span className="font-bold">{comp?.encrypted_data_sources ?? 0}</span></div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
