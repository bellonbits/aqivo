import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts'
import { ChartBarIcon, ArrowPathIcon, ArrowDownTrayIcon } from '@heroicons/react/24/outline'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'
import { ApprovalDrawer } from '@/components/automate/AutomateUI'

export default function FlowPilotAnalyticsPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const [days, setDays] = useState(30)
  const [outboxStatus, setOutboxStatus] = useState<string>('ALL')
  const [selectedEvent, setSelectedEvent] = useState<any | null>(null)

  const anaQ = useQuery({
    queryKey: ['fp-analytics', days],
    queryFn: () => api.get<any>(`/flowpilot/analytics?days=${days}`),
  })
  const outboxQ = useQuery({
    queryKey: ['fp-outbox', outboxStatus],
    queryFn: () =>
      api.get<{ counts: any; items: any[] }>(
        outboxStatus === 'ALL' ? '/flowpilot/outbox' : `/flowpilot/outbox?status=${outboxStatus}`
      ),
  })

  const dispatchMut = useMutation({
    mutationFn: () => api.post<{ dispatched: number; failed: number; dead_lettered: number }>('/flowpilot/outbox/dispatch', {}),
    onSuccess: (res) => {
      toast.ok(`Dispatched ${res.dispatched} · Failed ${res.failed} · Dead-letter ${res.dead_lettered}`)
      void qc.invalidateQueries({ queryKey: ['fp-outbox'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const replayMut = useMutation({
    mutationFn: (id: string) => api.post<any>(`/flowpilot/outbox/${id}/replay`, {}),
    onSuccess: (res) => {
      toast.ok(`Event replayed (${res.status})`)
      setSelectedEvent((prev: any) => (prev ? { ...prev, ...res } : null))
      void qc.invalidateQueries({ queryKey: ['fp-outbox'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const d = anaQ.data
  const rateSeries = [
    { name: 'Auto-Resolved %', value: d?.auto_resolution_rate_pct ?? 0 },
    { name: 'Human Review %', value: d?.human_intervention_rate_pct ?? 0 },
    { name: 'Extraction OK %', value: d?.extraction_accuracy_pct ?? 0 },
    { name: 'PO Match %', value: d?.po_match_accuracy_pct ?? 0 },
    { name: 'Duplicate Detect %', value: d?.duplicate_detection_rate_pct ?? 0 },
  ]

  const outboxItems = outboxQ.data?.items || []
  const counts = outboxQ.data?.counts || {}
  const metricDefs = Object.entries(d?.metric_definitions || {}) as [string, any][]

  const exportCsv = () => {
    if (!d) return
    const rows = ['metric,value,kind,source', ...metricDefs.map(([k, m]) => `${k},${d[k] ?? 0},${m.kind},${m.source}`)]
    const blob = new Blob([rows.join('\n')], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `aqivo-automate-analytics-${days}d.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Operational Analytics &amp; Outbox
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Measured automation resolution, invoice accuracy, AI compute cost, and transactional outbox reliability.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="inline-flex rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11192e] p-0.5">
            {[7, 14, 30, 90].map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setDays(w)}
                className={`rounded-lg px-2.5 py-1 font-medium transition ${
                  days === w ? 'bg-[#1d7afc] text-white' : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {w}d
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11192e] px-3 py-2 font-medium hover:bg-slate-50 dark:hover:bg-white/5"
          >
            <ArrowDownTrayIcon className="size-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => dispatchMut.mutate()}
            disabled={dispatchMut.isPending}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#1d7afc] text-white px-3.5 py-2 font-semibold disabled:opacity-50"
          >
            <ArrowPathIcon className="size-3.5" />
            Dispatch Outbox ({counts.pending ?? 0} pending)
          </button>
        </div>
      </div>

      {/* Measured KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-4">
          <p className="text-[11px] font-medium text-slate-500">Customer Cases</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">{d?.total_cases ?? 0}</p>
          <p className="mt-1 text-[11px] text-[#1d7afc]">
            {d?.cases_resolved ?? 0} resolved ({d?.auto_resolution_rate_pct ?? 0}%) · {d?.escalations ?? 0} escalated
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-4">
          <p className="text-[11px] font-medium text-slate-500">Invoices Processed</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">{d?.total_invoices ?? 0}</p>
          <p className="mt-1 text-[11px] text-emerald-600">
            {d?.po_match_accuracy_pct ?? 0}% PO matched · {d?.validation_failures ?? 0} flagged
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-4">
          <p className="text-[11px] font-medium text-slate-500">Workflow Performance</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">{d?.workflow_executions ?? 0}</p>
          <p className="mt-1 text-[11px] text-slate-400">
            {d?.successful_workflows ?? 0} ok · {d?.failed_workflows ?? 0} failed ({d?.workflow_retry_rate_pct ?? 0}%)
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-4">
          <p className="text-[11px] font-medium text-slate-500">AI Compute &amp; Latency</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
            KSh {Number(d?.total_ai_cost_kes ?? d?.total_ai_cost_usd ?? 0).toLocaleString()}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">
            {d?.ai_executions ?? 0} runs · {d?.avg_ai_latency_ms ?? 0} ms avg · KSh {d?.cost_per_operation_kes ?? 0}/op
          </p>
        </div>
      </div>

      {/* Measured Rates Chart + Outbox Monitoring */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-3">
          <div className="flex items-center gap-2">
            <ChartBarIcon className="size-4 text-[#1d7afc]" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Measured Performance Rates (%)</h2>
          </div>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={rateSeries}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.2)" />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} />
                <Tooltip />
                <Bar dataKey="value" fill="#1d7afc" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-6 rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Outbox Monitor ({counts.total ?? outboxItems.length})
              </h2>
              <p className="text-[11px] text-slate-400">
                {counts.dispatched ?? 0} published · {counts.failed ?? 0} failed · {counts.dead_letter ?? 0} dead-letter ·{' '}
                {counts.avg_latency_ms ?? 0} ms avg latency
              </p>
            </div>
            <select
              value={outboxStatus}
              onChange={(e) => setOutboxStatus(e.target.value)}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080d1a] px-2.5 py-1 text-[11px]"
            >
              <option value="ALL">All Statuses</option>
              <option value="PENDING">Pending</option>
              <option value="DISPATCHED">Published</option>
              <option value="FAILED">Failed</option>
              <option value="DEAD_LETTER">Dead Letter</option>
            </select>
          </div>

          <div className="space-y-1.5 max-h-56 overflow-y-auto text-xs">
            {outboxItems.map((ev) => (
              <div
                key={ev.id}
                onClick={() => setSelectedEvent(ev)}
                className="flex items-center justify-between rounded-xl bg-slate-50 dark:bg-white/5 px-3 py-2 cursor-pointer hover:bg-slate-100 dark:hover:bg-white/10 transition"
              >
                <div>
                  <p className="font-mono font-semibold text-slate-900 dark:text-white">{ev.event_type}</p>
                  <p className="text-[10px] text-slate-400">
                    {ev.entity_type} · {ev.attempts} attempt(s)
                  </p>
                </div>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    ev.status === 'DISPATCHED'
                      ? 'bg-emerald-500/15 text-emerald-600'
                      : ev.status === 'FAILED' || ev.status === 'DEAD_LETTER'
                      ? 'bg-rose-500/15 text-rose-600'
                      : 'bg-amber-500/15 text-amber-600'
                  }`}
                >
                  {ev.status}
                </span>
              </div>
            ))}
            {outboxItems.length === 0 && (
              <p className="py-8 text-center text-slate-400">No outbox events matching filter.</p>
            )}
          </div>
        </div>
      </div>

      {/* Documented Metric Definitions */}
      {metricDefs.length > 0 && (
        <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-3 overflow-x-auto text-xs">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Documented Metric Definitions &amp; Lineage</h2>
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-slate-100 dark:border-white/10 text-[11px] text-slate-400">
                <th className="py-2">Metric</th>
                <th className="py-2">Type</th>
                <th className="py-2">Source Table</th>
                <th className="py-2">Formula</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/5">
              {metricDefs.map(([k, m]) => (
                <tr key={k}>
                  <td className="py-2 font-semibold text-slate-900 dark:text-white">{m.label}</td>
                  <td className="py-2">
                    <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-600">
                      {m.kind}
                    </span>
                  </td>
                  <td className="py-2 font-mono text-[11px] text-slate-500">{m.source}</td>
                  <td className="py-2 font-mono text-[11px] text-slate-400">{m.formula}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Outbox Event Details & Replay Drawer */}
      <ApprovalDrawer
        open={Boolean(selectedEvent)}
        title={selectedEvent ? `Outbox Event — ${selectedEvent.event_type}` : 'Outbox Event'}
        subtitle={selectedEvent ? `Status: ${selectedEvent.status} · Attempts: ${selectedEvent.attempts}` : undefined}
        onClose={() => setSelectedEvent(null)}
      >
        {selectedEvent && (
          <div className="space-y-3 text-xs">
            {selectedEvent.last_error && (
              <div className="rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-500/10 p-3 text-rose-700 dark:text-rose-300">
                <p className="font-semibold">Last Error</p>
                <p className="mt-0.5">{selectedEvent.last_error}</p>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <p className="text-[11px] text-slate-400">Entity</p>
                <p className="font-mono font-semibold">{selectedEvent.entity_type}</p>
              </div>
              <div>
                <p className="text-[11px] text-slate-400">Processed At</p>
                <p className="font-mono">{selectedEvent.processed_at || 'Pending'}</p>
              </div>
            </div>
            <div>
              <p className="text-[11px] text-slate-400">Payload</p>
              <pre className="mt-1 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 p-3 font-mono text-[11px] overflow-x-auto">
                {JSON.stringify(selectedEvent.payload || {}, null, 2)}
              </pre>
            </div>
            {selectedEvent.status !== 'DISPATCHED' && (
              <button
                type="button"
                onClick={() => replayMut.mutate(selectedEvent.id)}
                disabled={replayMut.isPending}
                className="w-full rounded-xl bg-[#1d7afc] text-white py-2 font-semibold hover:bg-[#1668db] transition"
              >
                Replay Event Now
              </button>
            )}
          </div>
        )}
      </ApprovalDrawer>
    </div>
  )
}
