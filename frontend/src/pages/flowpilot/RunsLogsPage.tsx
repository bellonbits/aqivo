import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Activity, Download, RefreshCw, Search, Terminal } from 'lucide-react'
import { api } from '@/lib/api'
import { RunDetailDrawer } from '@/components/flowpilot/RunDetailDrawer'

const RUN_TABS = [
  { id: 'ALL', label: 'All Runs' },
  { id: 'RUNNING', label: 'Running' },
  { id: 'PENDING', label: 'Queued' },
  { id: 'AWAITING_APPROVAL', label: 'Waiting for Approval' },
  { id: 'COMPLETED', label: 'Completed' },
  { id: 'FAILED', label: 'Failed' },
  { id: 'CANCELLED', label: 'Cancelled' },
] as const

export function RunsLogsPage() {
  const [statusTab, setStatusTab] = useState<string>('ALL')
  const [search, setSearch] = useState('')
  const [workflowId, setWorkflowId] = useState('')
  const [days, setDays] = useState(30)
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null)
  const [logLevel, setLogLevel] = useState('ALL')
  const [logSearch, setLogSearch] = useState('')

  const summaryQ = useQuery({
    queryKey: ['runs-summary', days],
    queryFn: () => api.get<any>(`/runs/summary?days=${days}`),
  })

  const runsQ = useQuery({
    queryKey: ['runs-list', statusTab, search, workflowId, days],
    queryFn: () => {
      const p = new URLSearchParams({ status: statusTab, search, days: String(days) })
      if (workflowId) p.set('workflow_id', workflowId)
      return api.get<{ total: number; items: any[]; workflows: { id: string; name: string }[] }>(`/runs?${p.toString()}`)
    },
  })

  const logsQ = useQuery({
    queryKey: ['logs-explorer', logLevel, logSearch],
    queryFn: () => {
      const p = new URLSearchParams({ level: logLevel, search: logSearch })
      return api.get<{ items: any[] }>(`/logs?${p.toString()}`)
    },
  })

  const workerQ = useQuery({
    queryKey: ['worker-health'],
    queryFn: () => api.get<any>('/operations/worker-health'),
  })

  const queueQ = useQuery({
    queryKey: ['queue-health'],
    queryFn: () => api.get<any>('/operations/queue-health'),
  })

  const m = summaryQ.data?.metrics || {}
  const runs = runsQ.data?.items || []
  const workflows = runsQ.data?.workflows || []
  const logs = logsQ.data?.items || []

  const exportLogsCsv = () => {
    if (!logs.length) return
    const rows = [
      'timestamp,level,component,message',
      ...logs.map((l) => `${l.timestamp || ''},${l.level},${l.component},"${(l.message || '').replace(/"/g, '""')}"`),
    ]
    const blob = new Blob([rows.join('\n')], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'aqivo-runs-logs.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#172033] dark:text-white">Runs &amp; Logs</h1>
          <p className="text-xs text-[#718096] dark:text-slate-400">
            Monitor workflow executions, inspect step-level telemetry, and investigate operational failures.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="relative">
            <Search className="size-3.5 text-[#718096] absolute left-2.5 top-2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search run ID, workflow..."
              className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] pl-8 pr-3 py-1.5 w-52"
            />
          </div>
          <select
            value={workflowId}
            onChange={(e) => setWorkflowId(e.target.value)}
            className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] px-2.5 py-1.5"
          >
            <option value="">All Workflows</option>
            {workflows.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
          <select
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] px-2.5 py-1.5"
          >
            <option value={7}>Last 7d</option>
            <option value={30}>Last 30d</option>
            <option value={90}>Last 90d</option>
          </select>
          <button
            type="button"
            onClick={() => {
              void summaryQ.refetch()
              void runsQ.refetch()
              void logsQ.refetch()
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] px-3 py-1.5 font-medium"
          >
            <RefreshCw className={`size-3.5 ${runsQ.isFetching ? 'animate-spin' : ''}`} /> Refresh
          </button>
          <button
            type="button"
            onClick={exportLogsCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] px-3 py-1.5 font-medium"
          >
            <Download className="size-3.5" /> Export Logs
          </button>
        </div>
      </div>

      {/* Overview Metrics + Worker/Queue Health */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 text-xs">
        {[
          { label: 'Total Executions', value: m.total_executions ?? 0 },
          { label: 'Running', value: m.running ?? 0 },
          { label: 'Queued', value: m.queued ?? 0 },
          { label: 'Completed', value: m.completed ?? 0 },
          { label: 'Failed', value: m.failed ?? 0, warn: (m.failed ?? 0) > 0 },
          { label: 'Avg Duration', value: `${m.avg_duration_ms ?? 0} ms` },
          { label: 'Retries', value: m.retry_count ?? 0 },
        ].map((k) => (
          <div key={k.label} className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] p-3.5">
            <p className="text-[11px] text-[#718096]">{k.label}</p>
            <p className={`mt-1 text-lg font-semibold ${k.warn ? 'text-rose-600' : 'text-[#172033] dark:text-white'}`}>
              {k.value}
            </p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] px-4 py-2.5 text-xs">
        <div className="flex items-center gap-2">
          <Activity className="size-4 text-emerald-600" />
          <span className="font-semibold">Worker Health:</span>
          <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-600">
            {workerQ.data?.status || 'HEALTHY'}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-[#718096]">
          <span>Queue Pending: {queueQ.data?.pending ?? 0}</span>
          <span>Dispatched: {queueQ.data?.dispatched ?? 0}</span>
          <span>Failed: {queueQ.data?.failed ?? 0}</span>
          <span>Dead-Letter: {queueQ.data?.dead_letter ?? 0}</span>
        </div>
      </div>

      {/* Status Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto border-b border-[#E7ECF2] dark:border-white/10 pb-px text-xs">
        {RUN_TABS.map((t) => {
          const active = statusTab === t.id
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setStatusTab(t.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 font-medium transition ${
                active
                  ? 'border-[#0095D4] text-[#0095D4]'
                  : 'border-transparent text-[#718096] hover:text-[#172033] dark:hover:text-white'
              }`}
            >
              {t.label}
            </button>
          )
        })}
      </div>

      {/* Execution Table */}
      <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] overflow-x-auto text-xs">
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-[#E7ECF2] dark:border-white/10 text-[11px] text-[#718096]">
              <th className="py-2.5 px-4">Run ID</th>
              <th className="py-2.5 px-3">Workflow</th>
              <th className="py-2.5 px-3">Trigger</th>
              <th className="py-2.5 px-3">Entity</th>
              <th className="py-2.5 px-3">Current Step</th>
              <th className="py-2.5 px-3">Duration</th>
              <th className="py-2.5 px-3">Retries</th>
              <th className="py-2.5 px-3">Started</th>
              <th className="py-2.5 px-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E7ECF2] dark:divide-white/5">
            {runs.map((r) => (
              <tr
                key={r.id}
                onClick={() => setSelectedRunId(r.id)}
                className="cursor-pointer hover:bg-slate-50 dark:hover:bg-white/5 transition"
              >
                <td className="py-2.5 px-4 font-mono font-semibold text-[#0095D4]">{r.run_code}</td>
                <td className="py-2.5 px-3 font-medium text-[#172033] dark:text-white">{r.workflow_name}</td>
                <td className="py-2.5 px-3 font-mono text-[11px] text-[#718096]">{r.trigger_type}</td>
                <td className="py-2.5 px-3 text-[#718096]">{r.entity_type}</td>
                <td className="py-2.5 px-3 font-mono text-[11px]">{r.current_step}</td>
                <td className="py-2.5 px-3 font-mono">{r.duration_ms} ms</td>
                <td className="py-2.5 px-3">{r.retry_count}</td>
                <td className="py-2.5 px-3 text-[11px] text-[#718096]">
                  {r.started_at ? new Date(r.started_at).toLocaleString() : '—'}
                </td>
                <td className="py-2.5 px-3">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      r.status === 'COMPLETED'
                        ? 'bg-emerald-500/15 text-emerald-600'
                        : r.status === 'FAILED' || r.status === 'CANCELLED'
                        ? 'bg-rose-500/15 text-rose-600'
                        : 'bg-amber-500/15 text-amber-600'
                    }`}
                  >
                    {r.status}
                  </span>
                </td>
              </tr>
            ))}
            {runs.length === 0 && !runsQ.isLoading && (
              <tr>
                <td colSpan={9} className="py-10 text-center text-[#718096]">
                  No workflow executions match the selected filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Structured Logs Explorer */}
      <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Terminal className="size-4 text-[#0095D4]" />
            <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Structured Logs Explorer</h2>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <input
              value={logSearch}
              onChange={(e) => setLogSearch(e.target.value)}
              placeholder="Search logs..."
              className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-2.5 py-1"
            />
            <select
              value={logLevel}
              onChange={(e) => setLogLevel(e.target.value)}
              className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-2.5 py-1"
            >
              <option value="ALL">All Levels</option>
              <option value="INFO">INFO</option>
              <option value="WARNING">WARNING</option>
              <option value="ERROR">ERROR</option>
            </select>
          </div>
        </div>

        <div className="space-y-1.5 max-h-64 overflow-y-auto text-xs font-mono">
          {logs.map((l) => (
            <div
              key={l.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 dark:bg-white/5 px-3 py-2"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                    l.level === 'ERROR'
                      ? 'bg-rose-500/15 text-rose-600'
                      : l.level === 'WARNING'
                      ? 'bg-amber-500/15 text-amber-600'
                      : 'bg-emerald-500/15 text-emerald-600'
                  }`}
                >
                  {l.level}
                </span>
                <span className="text-[#718096]">[{l.component}]</span>
                <span className="truncate text-[#172033] dark:text-white">{l.message}</span>
              </div>
              <span className="text-[10px] text-[#718096] shrink-0">
                {l.timestamp ? new Date(l.timestamp).toLocaleTimeString() : ''}
              </span>
            </div>
          ))}
          {logs.length === 0 && <p className="py-6 text-center text-[#718096]">No structured log entries found.</p>}
        </div>
      </div>

      <RunDetailDrawer runId={selectedRunId} onClose={() => setSelectedRunId(null)} />
    </div>
  )
}

export default RunsLogsPage
