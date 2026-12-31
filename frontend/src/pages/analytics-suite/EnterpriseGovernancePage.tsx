import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BellAlertIcon, GlobeAltIcon, KeyIcon, ShieldCheckIcon, CodeBracketIcon, MagnifyingGlassIcon } from '@heroicons/react/24/outline'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'
import { fmtDate } from '@/lib/format'
import {
  PageHeader,
  MetricCard,
  DataTable,
  StatusIndicator,
  ConfirmationModal,
} from '@/components/analytics/AnalyticsUI'

export default function EnterpriseGovernancePage() {
  const qc = useQueryClient()
  const toast = useToast()
  const [tab, setTab] = useState<'consolidation' | 'alerts' | 'widgets_keys' | 'lineage' | 'readiness' | 'audit'>('consolidation')
  const [targetCurrency, setTargetCurrency] = useState('KES')
  const [newRawKey, setNewRawKey] = useState<string | null>(null)
  const [revokeKeyTarget, setRevokeKeyTarget] = useState<any | null>(null)
  const [auditSearch, setAuditSearch] = useState('')
  const [embedResult, setEmbedResult] = useState<{ embed_token: string; iframe_snippet: string; expires_at: string } | null>(null)

  const consQ = useQuery({
    queryKey: ['ent-consolidation', targetCurrency],
    queryFn: () => api.get<any>('/enterprise/consolidation', { target_currency: targetCurrency }),
  })
  const rulesQ = useQuery({ queryKey: ['ent-rules'], queryFn: () => api.get<{ items: any[] }>('/enterprise/alerts/rules') })
  const incQ = useQuery({ queryKey: ['ent-incidents'], queryFn: () => api.get<{ items: any[] }>('/enterprise/alerts/incidents') })
  const webhooksQ = useQuery({ queryKey: ['ent-webhooks'], queryFn: () => api.get<{ items: any[] }>('/enterprise/webhooks') })
  const widgetsQ = useQuery({ queryKey: ['ent-widgets'], queryFn: () => api.get<{ items: any[] }>('/enterprise/widgets') })
  const keysQ = useQuery({ queryKey: ['ent-keys'], queryFn: () => api.get<{ items: any[] }>('/enterprise/api-keys') })
  const compQ = useQuery({ queryKey: ['ent-compliance'], queryFn: () => api.get<any>('/enterprise/compliance/summary') })
  const healthQ = useQuery({ queryKey: ['ent-health'], queryFn: () => api.get<any>('/enterprise/health') })
  const readinessQ = useQuery({ queryKey: ['ent-readiness'], queryFn: () => api.get<any>('/enterprise/readiness') })
  const dashQ = useQuery({ queryKey: ['bi-dashboards', 'ent'], queryFn: () => api.get<{ items: any[] }>('/analytics-bi/dashboards') })
  const lineageQ = useQuery({
    queryKey: ['bi-lineage-dr'],
    queryFn: () => api.get<any>('/analytics-bi/enterprise/lineage-and-dr'),
  })
  const failedJobsQ = useQuery({
    queryKey: ['ent-failed-jobs'],
    queryFn: () => api.get<{ items: any[] }>('/ingestion/jobs', { status: 'FAILED', limit: 15 }),
  })
  const auditQ = useQuery({
    queryKey: ['ent-audit-logs'],
    queryFn: () => api.get<{ items: any[] }>('/org/audit-logs', { limit: 50 }),
  })

  const [elimForm, setElimForm] = useState({ period_key: new Date().toISOString().slice(0, 7), amount: '', description: '' })
  const [ruleForm, setRuleForm] = useState({ name: '', metric: 'NET_MARGIN_PCT', operator: 'LT', threshold: '10' })
  const [whForm, setWhForm] = useState({ name: '', url: '' })
  const [widgetForm, setWidgetForm] = useState({ title: '', metric_key: 'TOTAL_REVENUE', target_value: '' })
  const [keyName, setKeyName] = useState('')
  const [embedDashId, setEmbedDashId] = useState('')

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

  const addWebhookMut = useMutation({
    mutationFn: () => api.post('/enterprise/webhooks', { name: whForm.name, url: whForm.url, events: ['alert.triggered'] }),
    onSuccess: () => {
      toast.ok('Outbound webhook registered')
      setWhForm({ name: '', url: '' })
      void qc.invalidateQueries({ queryKey: ['ent-webhooks'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const delWebhookMut = useMutation({
    mutationFn: (id: string) => api.del(`/enterprise/webhooks/${id}`),
    onSuccess: () => {
      toast.ok('Webhook deleted')
      void qc.invalidateQueries({ queryKey: ['ent-webhooks'] })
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
      toast.ok('Scoped API key generated')
      void qc.invalidateQueries({ queryKey: ['ent-keys'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const revokeKeyMut = useMutation({
    mutationFn: (id: string) => api.del(`/enterprise/api-keys/${id}`),
    onSuccess: () => {
      toast.ok('API key revoked')
      setRevokeKeyTarget(null)
      void qc.invalidateQueries({ queryKey: ['ent-keys'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const embedMut = useMutation({
    mutationFn: () => api.post<any>('/analytics-bi/enterprise/embed-token', { dashboard_id: embedDashId, ttl_minutes: 60 }),
    onSuccess: (res) => {
      setEmbedResult(res)
      toast.ok('Signed embed token generated')
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const cons = consQ.data
  const comp = compQ.data
  const lineage = lineageQ.data
  const dr = lineage?.disaster_recovery
  const nodesObj = lineage?.lineage_nodes || {}
  const lineageRows = Object.entries(nodesObj).map(([k, v]) => ({
    node: <span className="font-medium capitalize">{k.replace('_', ' ')}</span>,
    count: <span className="font-mono font-semibold">{String(v)}</span>,
  }))

  return (
    <div className="space-y-5">
      <PageHeader
        title="Enterprise Governance, Consolidation & Lineage"
        description="Multi-branch FX consolidation, threshold alerts, webhooks, embedded analytics, scoped API keys, and DR readiness."
        actions={
          <div className="flex flex-wrap gap-1.5 text-xs">
            {(
              [
                { id: 'consolidation', label: 'Consolidation' },
                { id: 'alerts', label: 'Alerts & Webhooks' },
                { id: 'widgets_keys', label: 'Embed & API Keys' },
                { id: 'lineage', label: 'Lineage & DR' },
                { id: 'readiness', label: 'Usage & Readiness' },
                { id: 'audit', label: 'Audit & Retention' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
                  tab === t.id
                    ? 'bg-[#0095D4] text-white'
                    : 'border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] text-[#718096] hover:text-[#172033] dark:hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard
          label={`Consolidated Net (${targetCurrency})`}
          value={Number(cons?.consolidated_net ?? 0).toLocaleString()}
          comparison={`${cons?.branches?.length ?? 0} branches`}
          status={(cons?.consolidated_net ?? 0) >= 0 ? 'positive' : 'negative'}
        />
        <MetricCard label="Alerts & Webhooks" value={`${(rulesQ.data?.items || []).length} / ${(webhooksQ.data?.items || []).length}`} comparison={`${(incQ.data?.items || []).length} incidents`} />
        <MetricCard label="Scoped API Keys" value={(keysQ.data?.items || []).length} comparison="SHA-256 hashed" />
        <MetricCard
          label="DR & Tenant Isolation"
          value={dr?.tenant_isolation || 'ENFORCED'}
          comparison={`${comp?.audit_events_total ?? 0} audit events`}
          status="positive"
        />
      </div>

      {tab === 'consolidation' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
          <div className="lg:col-span-4 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3 h-fit">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold flex items-center gap-1.5">
                <GlobeAltIcon className="size-4 text-[#0095D4]" /> FX &amp; Eliminations
              </h2>
              <select
                value={targetCurrency}
                onChange={(e) => setTargetCurrency(e.target.value)}
                className="rounded border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2 py-1 text-xs"
              >
                <option value="KES">KES</option>
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
              </select>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                addElimMut.mutate()
              }}
              className="space-y-2.5"
            >
              <input
                placeholder="Period (YYYY-MM)"
                value={elimForm.period_key}
                onChange={(e) => setElimForm({ ...elimForm, period_key: e.target.value })}
                className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2"
                required
              />
              <input
                type="number"
                placeholder="Inter-company elimination amount"
                value={elimForm.amount}
                onChange={(e) => setElimForm({ ...elimForm, amount: e.target.value })}
                className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2"
                required
              />
              <input
                placeholder="Description"
                value={elimForm.description}
                onChange={(e) => setElimForm({ ...elimForm, description: e.target.value })}
                className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2"
                required
              />
              <button type="submit" className="w-full rounded-md bg-[#0095D4] text-white py-2 font-semibold">
                Record Elimination
              </button>
            </form>
          </div>

          <div className="lg:col-span-8">
            <DataTable
              columns={[
                { key: 'branch', label: 'Branch' },
                { key: 'revenue', label: 'Revenue', align: 'right' },
                { key: 'expenses', label: 'Expenses', align: 'right' },
                { key: 'net', label: 'Net', align: 'right' },
              ]}
              rows={(cons?.branches || []).map((b: any) => ({
                branch: <span className="font-semibold">{b.branch_name || b.code}</span>,
                revenue: Number(b.revenue || 0).toLocaleString(),
                expenses: Number(b.expenses || 0).toLocaleString(),
                net: <span className="font-semibold">{Number(b.net || 0).toLocaleString()}</span>,
              }))}
              emptyTitle="No consolidated branch figures yet"
            />
          </div>
        </div>
      )}

      {tab === 'alerts' && (
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold flex items-center gap-1.5">
                  <BellAlertIcon className="size-4 text-[#0095D4]" /> Threshold Alert Rules
                </h2>
                <button
                  type="button"
                  onClick={() => evalRulesMut.mutate()}
                  className="rounded-md bg-[#172033] dark:bg-white text-white dark:text-[#172033] px-3 py-1 text-[11px] font-medium"
                >
                  Evaluate Now
                </button>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  addRuleMut.mutate()
                }}
                className="grid grid-cols-2 gap-2"
              >
                <input
                  placeholder="Rule name"
                  value={ruleForm.name}
                  onChange={(e) => setRuleForm({ ...ruleForm, name: e.target.value })}
                  className="col-span-2 rounded-md border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2"
                  required
                />
                <input
                  placeholder="Metric (e.g. NET_MARGIN_PCT)"
                  value={ruleForm.metric}
                  onChange={(e) => setRuleForm({ ...ruleForm, metric: e.target.value })}
                  className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2 font-mono"
                />
                <input
                  type="number"
                  placeholder="Threshold"
                  value={ruleForm.threshold}
                  onChange={(e) => setRuleForm({ ...ruleForm, threshold: e.target.value })}
                  className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2"
                />
                <button type="submit" className="col-span-2 rounded-md bg-[#0095D4] text-white py-2 font-semibold">
                  Create Rule
                </button>
              </form>
            </div>

            <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3">
              <h2 className="text-sm font-semibold">Outbound Webhooks (Vault-Encrypted)</h2>
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  addWebhookMut.mutate()
                }}
                className="grid grid-cols-1 sm:grid-cols-3 gap-2"
              >
                <input
                  placeholder="Webhook name"
                  value={whForm.name}
                  onChange={(e) => setWhForm({ ...whForm, name: e.target.value })}
                  className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2"
                  required
                />
                <input
                  placeholder="https://hooks.example.com/..."
                  value={whForm.url}
                  onChange={(e) => setWhForm({ ...whForm, url: e.target.value })}
                  className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2"
                  required
                />
                <button type="submit" className="rounded-md bg-[#172033] dark:bg-white text-white dark:text-[#172033] py-2 font-semibold">
                  Add Webhook
                </button>
              </form>
              <DataTable
                columns={[
                  { key: 'name', label: 'Name' },
                  { key: 'url', label: 'Endpoint' },
                  { key: 'action', label: 'Action', align: 'right' },
                ]}
                rows={(webhooksQ.data?.items || []).map((wh: any) => ({
                  name: <span className="font-medium">{wh.name}</span>,
                  url: <span className="font-mono text-[11px] text-[#718096]">{wh.url}</span>,
                  action: (
                    <button type="button" onClick={() => delWebhookMut.mutate(wh.id)} className="text-rose-500 text-[11px]">
                      Delete
                    </button>
                  ),
                }))}
                emptyTitle="No outbound webhooks configured"
              />
            </div>
          </div>

          <DataTable
            columns={[
              { key: 'title', label: 'Alert Incident' },
              { key: 'status', label: 'Status' },
              { key: 'action', label: 'Action', align: 'right' },
            ]}
            rows={(incQ.data?.items || []).map((inc) => ({
              title: <span className="font-medium">{inc.message || inc.metric}</span>,
              status: <StatusIndicator status={inc.acknowledged ? 'success' : 'warning'} label={inc.acknowledged ? 'Acknowledged' : 'Open'} />,
              action: inc.acknowledged ? (
                <span className="text-[#718096]">Resolved</span>
              ) : (
                <button
                  type="button"
                  onClick={() => ackMut.mutate(inc.id)}
                  className="rounded bg-[#0095D4] text-white px-2.5 py-1 text-[11px] font-medium"
                >
                  Acknowledge
                </button>
              ),
            }))}
            emptyTitle="No alert incidents"
          />
        </div>
      )}

      {tab === 'widgets_keys' && (
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3">
              <h2 className="text-sm font-semibold">Executive KPI Widgets</h2>
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  addWidgetMut.mutate()
                }}
                className="flex gap-2"
              >
                <input
                  placeholder="Widget title"
                  value={widgetForm.title}
                  onChange={(e) => setWidgetForm({ ...widgetForm, title: e.target.value })}
                  className="flex-1 rounded-md border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2"
                  required
                />
                <button type="submit" className="rounded-md bg-[#0095D4] text-white px-3 py-2 font-semibold">Add</button>
              </form>
              <DataTable
                columns={[
                  { key: 'title', label: 'Widget' },
                  { key: 'metric', label: 'Metric Key', align: 'right' },
                ]}
                rows={(widgetsQ.data?.items || []).map((w) => ({
                  title: <span className="font-medium">{w.title}</span>,
                  metric: <span className="font-mono text-[11px]">{w.metric_key}</span>,
                }))}
                emptyTitle="No custom KPI widgets"
              />
            </div>

            <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3">
              <h2 className="text-sm font-semibold flex items-center gap-1.5">
                <KeyIcon className="size-4 text-[#0095D4]" /> Scoped External API Keys
              </h2>
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  addKeyMut.mutate()
                }}
                className="flex gap-2"
              >
                <input
                  placeholder="Key label (e.g. Power BI Sync)"
                  value={keyName}
                  onChange={(e) => setKeyName(e.target.value)}
                  className="flex-1 rounded-md border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2"
                  required
                />
                <button type="submit" className="rounded-md bg-[#172033] dark:bg-white text-white dark:text-[#172033] px-3 py-2 font-semibold">
                  Generate
                </button>
              </form>
              {newRawKey && (
                <div className="rounded-md border border-emerald-300 bg-emerald-50 dark:bg-emerald-500/10 p-3 font-mono text-[11px] break-all">
                  Save this key now: {newRawKey}
                </div>
              )}
              <DataTable
                columns={[
                  { key: 'name', label: 'Key Name' },
                  { key: 'prefix', label: 'Prefix' },
                  { key: 'action', label: 'Action', align: 'right' },
                ]}
                rows={(keysQ.data?.items || []).map((k) => ({
                  name: <span className="font-medium">{k.name}</span>,
                  prefix: <span className="font-mono text-[11px]">{k.key_prefix}...</span>,
                  action: (
                    <button
                      type="button"
                      onClick={() => setRevokeKeyTarget(k)}
                      className="text-rose-500 text-[11px] font-medium"
                    >
                      Revoke
                    </button>
                  ),
                }))}
                emptyTitle="No API keys issued"
              />
            </div>
          </div>

          {/* Embedded Analytics */}
          <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3">
            <h2 className="text-sm font-semibold flex items-center gap-1.5">
              <CodeBracketIcon className="size-4 text-[#0095D4]" /> Embedded Analytics (Signed Iframe Tokens)
            </h2>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (embedDashId) embedMut.mutate()
              }}
              className="flex flex-wrap gap-2"
            >
              <select
                value={embedDashId}
                onChange={(e) => setEmbedDashId(e.target.value)}
                className="flex-1 min-w-[220px] rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-3 py-2"
                required
              >
                <option value="">Select dashboard to embed...</option>
                {(dashQ.data?.items || []).map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
              <button type="submit" disabled={embedMut.isPending} className="rounded-md bg-[#0095D4] text-white px-4 py-2 font-semibold">
                Issue Signed Embed Token
              </button>
            </form>
            {embedResult && (
              <div className="rounded-md bg-[#F7F9FC] dark:bg-[#0B1220] border border-[#E7ECF2] dark:border-white/10 p-3 space-y-1.5 font-mono text-[11px] break-all">
                <p className="text-[#0095D4] font-semibold">Token expires: {embedResult.expires_at}</p>
                <p>{embedResult.iframe_snippet}</p>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'lineage' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
          <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3">
            <h2 className="text-sm font-semibold flex items-center gap-1.5">
              <ShieldCheckIcon className="size-4 text-[#0095D4]" /> End-to-End Data Lineage
            </h2>
            <DataTable
              columns={[
                { key: 'node', label: 'Layer' },
                { key: 'count', label: 'Active Artifacts', align: 'right' },
              ]}
              rows={lineageRows}
              emptyTitle="Lineage metadata loading"
            />
          </div>

          <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-2.5">
            <h2 className="text-sm font-semibold">Disaster Recovery &amp; Platform Diagnostics</h2>
            <div className="space-y-2">
              <div className="flex justify-between py-1.5 border-b border-[#E7ECF2] dark:border-white/5">
                <span className="text-[#718096]">Backup Strategy</span>
                <span className="font-medium">{dr?.backup_strategy || 'PostgreSQL PITR + Redis RDB snapshots'}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-[#E7ECF2] dark:border-white/5">
                <span className="text-[#718096]">Immutable Raw Layer</span>
                <StatusIndicator status={dr?.immutable_raw_layer ? 'success' : 'warning'} label={dr?.immutable_raw_layer ? 'Preserved' : 'Pending'} />
              </div>
              <div className="flex justify-between py-1.5 border-b border-[#E7ECF2] dark:border-white/5">
                <span className="text-[#718096]">Audit Trail</span>
                <span className="font-medium">{dr?.audit_trail || 'Append-only AuditLog'}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-[#E7ECF2] dark:border-white/5">
                <span className="text-[#718096]">Tenant Isolation</span>
                <StatusIndicator status="success" label={dr?.tenant_isolation || 'ENFORCED'} />
              </div>
              <div className="flex justify-between py-1.5 border-b border-[#E7ECF2] dark:border-white/5">
                <span className="text-[#718096]">Database Health</span>
                <StatusIndicator status={healthQ.data?.status === 'ok' ? 'success' : 'neutral'} label={healthQ.data?.status || 'ok'} />
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-[#718096]">Failed Ingestion Jobs</span>
                <StatusIndicator
                  status={(failedJobsQ.data?.items || []).length > 0 ? 'warning' : 'success'}
                  label={`${(failedJobsQ.data?.items || []).length} failed`}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'readiness' && (
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <MetricCard
              label="Ingested Records"
              value={readinessQ.data?.metering?.ingested_records ?? 0}
              comparison={`${readinessQ.data?.metering?.datasets ?? 0} datasets`}
            />
            <MetricCard
              label="Dashboards & Queries"
              value={`${readinessQ.data?.metering?.dashboards ?? 0} / ${readinessQ.data?.metering?.saved_queries ?? 0}`}
              comparison={`${readinessQ.data?.metering?.ml_models ?? 0} ML models`}
            />
            <MetricCard
              label="Members & API Keys"
              value={`${readinessQ.data?.metering?.members ?? 0} / ${readinessQ.data?.metering?.active_api_keys ?? 0}`}
              comparison={`${readinessQ.data?.metering?.audit_events ?? 0} audit events`}
            />
            <MetricCard
              label="Production Readiness"
              value={readinessQ.data?.production_ready ? 'READY' : 'CHECK'}
              comparison={`Retention: ${readinessQ.data?.governance?.audit_retention_days ?? 365}d`}
              status={readinessQ.data?.production_ready ? 'positive' : 'neutral'}
            />
          </div>

          <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="rounded-md bg-[#F7F9FC] dark:bg-[#0B1220] p-3">
              <p className="text-[#718096]">RBAC &amp; Tenant Isolation</p>
              <p className="mt-1 font-semibold text-emerald-600 dark:text-emerald-400">
                {readinessQ.data?.governance?.rbac_enforced ? 'Enforced Server-Side' : 'Pending'} · {readinessQ.data?.governance?.tenant_isolation ?? 'ENFORCED'}
              </p>
            </div>
            <div className="rounded-md bg-[#F7F9FC] dark:bg-[#0B1220] p-3">
              <p className="text-[#718096]">Backup &amp; Recovery</p>
              <p className="mt-1 font-semibold text-[#172033] dark:text-white">
                {readinessQ.data?.governance?.backup_strategy ?? 'PostgreSQL PITR + Redis RDB'}
              </p>
            </div>
            <div className="rounded-md bg-[#F7F9FC] dark:bg-[#0B1220] p-3">
              <p className="text-[#718096]">Audit Retention</p>
              <p className="mt-1 font-semibold text-[#172033] dark:text-white">
                {readinessQ.data?.governance?.audit_retention_days ?? 365} days (append-only)
              </p>
            </div>
          </div>
        </div>
      )}

      {tab === 'audit' && (
        <div className="space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="relative">
              <MagnifyingGlassIcon className="size-3.5 text-[#718096] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="Filter audit action or resource..."
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] pl-8 pr-3 py-1.5 w-64 outline-none"
              />
            </div>
            <StatusIndicator status="success" label="Append-Only Audit Trail · 365d Retention" />
          </div>
          <DataTable
            columns={[
              { key: 'action', label: 'Action' },
              { key: 'resource', label: 'Resource' },
              { key: 'timestamp', label: 'Timestamp', align: 'right' },
            ]}
            rows={(auditQ.data?.items || [])
              .filter((a) =>
                auditSearch.trim()
                  ? `${a.action} ${a.resource_type}`.toLowerCase().includes(auditSearch.toLowerCase())
                  : true
              )
              .map((a) => ({
                action: <span className="font-mono text-[11px] font-semibold">{a.action}</span>,
                resource: <span className="text-[#718096]">{a.resource_type} {a.resource_id ? `(${String(a.resource_id).slice(0, 8)})` : ''}</span>,
                timestamp: <span className="text-[11px] text-[#718096]">{fmtDate(a.created_at)}</span>,
              }))}
            emptyTitle="No matching audit events"
          />
        </div>
      )}

      <ConfirmationModal
        open={Boolean(revokeKeyTarget)}
        title="Revoke API Key?"
        description={`External integrations using "${revokeKeyTarget?.name || ''}" will immediately lose access.`}
        confirmLabel="Revoke Key"
        destructive
        onConfirm={() => revokeKeyTarget && revokeKeyMut.mutate(revokeKeyTarget.id)}
        onCancel={() => setRevokeKeyTarget(null)}
      />
    </div>
  )
}
