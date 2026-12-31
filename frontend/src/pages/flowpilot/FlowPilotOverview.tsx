import { useMemo, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from 'recharts'
import {
  ArrowPathIcon,
  ArrowUpRightIcon,
  BoltIcon,
  CheckCircleIcon,
  ClipboardDocumentCheckIcon,
  CpuChipIcon,
  ExclamationTriangleIcon,
  PlusIcon,
  ShieldExclamationIcon,
  ArrowTrendingDownIcon,
  ArrowTrendingUpIcon,
} from '@heroicons/react/24/outline'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'

const OUTCOME_COLORS = ['#10B981', '#EF4444', '#00BFFF', '#94A3B8', '#F59E0B', '#64748B']

export default function FlowPilotOverview() {
  const loc = useLocation()
  const qc = useQueryClient()
  const toast = useToast()
  const basePath = loc.pathname.startsWith('/automate') ? '/automate' : '/flowpilot'

  const [days, setDays] = useState(30)
  const [environment, setEnvironment] = useState<'production' | 'sandbox'>('production')
  const [granularity, setGranularity] = useState<'hourly' | 'daily' | 'weekly' | 'monthly'>('daily')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [workflowFilter, setWorkflowFilter] = useState('')
  const [perfSearch, setPerfSearch] = useState('')
  const [perfSort, setPerfSort] = useState<'rate' | 'volume'>('rate')

  const ovQ = useQuery({
    queryKey: ['automate-overview', days, environment, granularity, categoryFilter, workflowFilter],
    queryFn: () =>
      api.get<any>('/automate/overview', {
        days,
        environment,
        granularity,
        ...(categoryFilter ? { category: categoryFilter } : {}),
        ...(workflowFilter ? { workflow_id: workflowFilter } : {}),
      }),
    refetchInterval: 60_000,
  })

  const cancelExecMut = useMutation({
    mutationFn: (id: string) => api.post(`/flowpilot/workflow-executions/${id}/cancel`, {}),
    onSuccess: () => {
      toast.ok('Execution cancelled')
      void qc.invalidateQueries({ queryKey: ['automate-overview'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const d = ovQ.data
  const k = d?.kpis
  const perms = d?.permissions

  const kpiCards = [
    {
      label: 'Total Executions',
      value: k?.total_executions ?? 0,
      prev: k?.prev_total_executions ?? 0,
      delta: k?.total_executions_delta_pct,
      note: 'Workflow runs in period',
      to: `${basePath}/runs`,
    },
    {
      label: 'Successful Executions',
      value: k?.successful_executions ?? 0,
      prev: k?.prev_successful_executions ?? 0,
      delta: k?.successful_executions_delta_pct,
      note: 'Completed successfully',
      to: `${basePath}/runs?status=COMPLETED`,
    },
    {
      label: 'Failed Executions',
      value: k?.failed_executions ?? 0,
      prev: k?.prev_failed_executions ?? 0,
      delta: k?.failed_executions_delta_pct,
      note: 'Ended in failure',
      to: `${basePath}/runs?status=FAILED`,
    },
    {
      label: 'Active Workflows',
      value: k?.active_workflows ?? 0,
      prev: null,
      delta: null,
      note: 'Published & enabled',
      to: `${basePath}/workflows`,
    },
    {
      label: 'Pending Approvals',
      value: k?.pending_approvals ?? 0,
      prev: null,
      delta: null,
      note: 'Awaiting human review',
      to: `${basePath}/approvals`,
    },
    {
      label: 'Open Exceptions',
      value: k?.open_exceptions ?? 0,
      prev: k?.prev_open_exceptions ?? 0,
      delta: k?.open_exceptions_delta_pct,
      note: 'Unresolved operational issues',
      to: `${basePath}/exceptions`,
    },
    {
      label: 'AI Operations',
      value: k?.ai_operations ?? 0,
      prev: k?.prev_ai_operations ?? 0,
      delta: k?.ai_operations_delta_pct,
      note: 'Completed AI provider requests',
      to: `${basePath}/analytics`,
    },
    {
      label: 'Automation Success Rate',
      value: `${k?.automation_success_rate ?? 0}%`,
      prev: `${k?.prev_automation_success_rate ?? 0}%`,
      delta: k?.automation_success_rate_delta_pct,
      note: 'Completed / eligible runs',
      to: `${basePath}/analytics`,
    },
  ]

  const perfRows = useMemo(() => {
    const rows: any[] = d?.workflow_performance || []
    const q = perfSearch.trim().toLowerCase()
    const filtered = q ? rows.filter((r) => r.name.toLowerCase().includes(q) || r.category.toLowerCase().includes(q)) : rows
    return [...filtered].sort((a, b) =>
      perfSort === 'rate'
        ? (b.success_rate ?? -1) - (a.success_rate ?? -1)
        : b.total_executions - a.total_executions
    )
  }, [d?.workflow_performance, perfSearch, perfSort])

  const nonZeroOutcomes = (d?.execution_outcomes?.distribution || []).filter((x: any) => x.count > 0)

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#172033] dark:text-white">Overview</h1>
          <p className="text-xs text-[#718096] dark:text-slate-400">
            Monitor your business automation, AI operations, and workflow performance from one workspace.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="inline-flex rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-0.5">
            {[7, 30, 90].map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setDays(w)}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  days === w ? 'bg-[#00BFFF]/12 text-[#0095D4] font-semibold' : 'text-[#718096]'
                }`}
              >
                {w}d
              </button>
            ))}
          </div>
          <select
            value={environment}
            onChange={(e) => setEnvironment(e.target.value as 'production' | 'sandbox')}
            className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2.5 py-1.5"
          >
            <option value="production">Production</option>
            <option value="sandbox">Sandbox</option>
          </select>
          <button
            type="button"
            onClick={() => void ovQ.refetch()}
            className="inline-flex items-center gap-1 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2.5 py-1.5 font-medium"
          >
            <ArrowPathIcon className={`size-3.5 ${ovQ.isFetching ? 'animate-spin text-[#00BFFF]' : ''}`} />
            Refresh
          </button>
          {(perms?.can_create_workflow ?? true) && (
            <Link
              to={`${basePath}/workflows`}
              className="inline-flex items-center gap-1 rounded-lg bg-[#0095D4] hover:bg-[#0082ba] px-3.5 py-1.5 font-semibold text-white"
            >
              <PlusIcon className="size-3.5" /> Create Workflow
            </Link>
          )}
        </div>
      </div>

      {/* Secondary Quick Actions */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {[
          { label: 'Create Workflow', to: `${basePath}/workflows` },
          { label: 'Browse Templates', to: `${basePath}/templates` },
          { label: 'Connect Integration', to: `${basePath}/connectors` },
          { label: 'Add Data Source', to: `${basePath}/data-sources` },
          { label: 'Review Pending Approvals', to: `${basePath}/approvals` },
        ].map((qa) => (
          <Link
            key={qa.label}
            to={qa.to}
            className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-3 py-1.5 font-medium text-[#172033] dark:text-slate-200 hover:border-[#0095D4] transition"
          >
            {qa.label}
          </Link>
        ))}
      </div>

      {ovQ.isError ? (
        <div className="rounded-lg border border-rose-200 bg-rose-50 dark:bg-rose-500/10 p-6 text-center text-xs space-y-2">
          <p className="font-semibold text-rose-700 dark:text-rose-300">
            {(ovQ.error as Error)?.message || 'Failed to load Aqivo Automate Overview'}
          </p>
          <button type="button" onClick={() => void ovQ.refetch()} className="rounded border border-rose-300 px-3 py-1 font-semibold text-rose-700">
            Retry
          </button>
        </div>
      ) : (
        <>
          {/* 8 KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {kpiCards.map((c) => (
              <Link
                key={c.label}
                to={c.to}
                className={`group rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 hover:border-[#0095D4]/60 transition ${
                  ovQ.isLoading ? 'animate-pulse' : ''
                }`}
              >
                <div className="flex items-center justify-between text-[11px] font-medium text-[#718096]">
                  <span>{c.label}</span>
                  <ArrowUpRightIcon className="size-3.5 opacity-0 group-hover:opacity-100 text-[#0095D4]" />
                </div>
                <div className="mt-1.5 flex items-baseline justify-between gap-2">
                  <p className="text-2xl font-semibold text-[#172033] dark:text-white">{c.value}</p>
                  {c.delta !== null && c.delta !== undefined && (
                    <span className={`inline-flex items-center gap-0.5 text-[11px] font-semibold ${c.delta >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {c.delta >= 0 ? <ArrowTrendingUpIcon className="size-3" /> : <ArrowTrendingDownIcon className="size-3" />}
                      {c.delta >= 0 ? `+${c.delta}%` : `${c.delta}%`}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-[11px] text-[#718096]">
                  {c.note}{c.prev !== null ? ` · Prev: ${c.prev}` : ''}
                </p>
              </Link>
            ))}
          </div>

          {/* Workflow Activity + Execution Outcomes */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Workflow Activity</h2>
                  <p className="text-[11px] text-[#718096]">Successful, failed, and running executions</p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="rounded border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2 py-1">
                    <option value="">All Categories</option>
                    <option value="Customer Support">Customer Support</option>
                    <option value="Invoice Processing">Invoice Processing</option>
                    <option value="Finance">Finance</option>
                    <option value="Operations">Operations</option>
                  </select>
                  <select value={workflowFilter} onChange={(e) => setWorkflowFilter(e.target.value)} className="rounded border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2 py-1">
                    <option value="">All Workflows</option>
                    {(d?.workflows_filter_options || []).map((w: any) => (
                      <option key={w.id} value={w.id}>{w.name}</option>
                    ))}
                  </select>
                  <div className="inline-flex rounded border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] p-0.5">
                    {(['hourly', 'daily', 'weekly', 'monthly'] as const).map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => setGranularity(g)}
                        className={`rounded px-2 py-0.5 capitalize ${granularity === g ? 'bg-white dark:bg-white/10 text-[#0095D4] font-semibold' : 'text-[#718096]'}`}
                      >
                        {g}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              {(d?.workflow_activity?.series || []).length === 0 ? (
                <div className="h-56 flex items-center justify-center text-xs text-[#718096]">
                  No workflow executions recorded in this period.
                </div>
              ) : (
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={d.workflow_activity.series} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E7ECF2" />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#718096' }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#718096' }} />
                      <Tooltip />
                      <Area type="monotone" dataKey="successful" name="Successful" stroke="#10B981" fill="#10B981" fillOpacity={0.14} strokeWidth={2} />
                      <Area type="monotone" dataKey="running" name="Running / Pending" stroke="#00BFFF" fill="#00BFFF" fillOpacity={0.12} strokeWidth={2} />
                      <Area type="monotone" dataKey="failed" name="Failed" stroke="#EF4444" fill="#EF4444" fillOpacity={0.1} strokeWidth={1.5} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3">
              <div>
                <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Execution Outcomes</h2>
                <p className="text-[11px] text-[#718096]">Grouped by current execution state</p>
              </div>
              {nonZeroOutcomes.length === 0 ? (
                <div className="h-40 flex items-center justify-center text-xs text-[#718096]">No execution states yet.</div>
              ) : (
                <div className="h-40 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={nonZeroOutcomes} dataKey="count" nameKey="label" innerRadius={40} outerRadius={62} paddingAngle={2}>
                        {nonZeroOutcomes.map((entry: any, idx: number) => (
                          <Cell key={entry.status} fill={OUTCOME_COLORS[idx % OUTCOME_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              )}
              <div className="space-y-1 text-xs">
                {(d?.execution_outcomes?.distribution || []).map((o: any, idx: number) => (
                  <div key={o.status} className="flex items-center justify-between">
                    <span className="flex items-center gap-2 text-[#172033] dark:text-slate-200">
                      <span className="size-2 rounded-full" style={{ backgroundColor: OUTCOME_COLORS[idx % OUTCOME_COLORS.length] }} />
                      {o.label}
                    </span>
                    <span className="text-[#718096]">{o.count} ({o.percentage}%)</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Top Workflow Performance + Live Operations */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Top Workflow Performance</h2>
                  <p className="text-[11px] text-[#718096]">Ranked by success rate or execution volume</p>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <input value={perfSearch} onChange={(e) => setPerfSearch(e.target.value)} placeholder="Search..." className="rounded border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2.5 py-1 text-xs" />
                  <select value={perfSort} onChange={(e) => setPerfSort(e.target.value as 'rate' | 'volume')} className="rounded border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2 py-1 text-xs">
                    <option value="rate">Sort: Success Rate</option>
                    <option value="volume">Sort: Executions</option>
                  </select>
                  <Link to={`${basePath}/workflows`} className="font-semibold text-[#0095D4] hover:underline">View all</Link>
                </div>
              </div>
              {perfRows.length === 0 ? (
                <p className="text-xs text-[#718096] py-6 text-center">No workflows configured yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#E7ECF2] dark:border-white/10 text-[11px] text-[#718096]">
                      <tr>
                        <th className="pb-2 font-medium">Workflow</th>
                        <th className="pb-2 font-medium">Status</th>
                        <th className="pb-2 font-medium">Runs</th>
                        <th className="pb-2 font-medium">Success Rate</th>
                        <th className="pb-2 font-medium text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E7ECF2] dark:divide-white/5">
                      {perfRows.slice(0, 6).map((w) => (
                        <tr key={w.id}>
                          <td className="py-2 font-medium text-[#172033] dark:text-white">{w.name}</td>
                          <td className="py-2 text-[#718096]">{w.status}</td>
                          <td className="py-2">{w.total_executions}</td>
                          <td className="py-2">{w.success_rate !== null ? `${w.success_rate}%` : '—'}</td>
                          <td className="py-2 text-right space-x-2">
                            <Link to={`${basePath}/workflows/${w.id}`} className="text-[#0095D4] hover:underline">Open</Link>
                            <Link to={`${basePath}/runs`} className="text-[#718096] hover:underline">Runs</Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Live Operations Monitor</h2>
                  <p className="text-[11px] text-[#718096]">Active &amp; waiting runs</p>
                </div>
                <Link to={`${basePath}/runs`} className="text-[11px] font-semibold text-[#0095D4] hover:underline">Open Runs</Link>
              </div>
              {(d?.live_executions || []).length === 0 ? (
                <div className="rounded border border-dashed border-[#E7ECF2] dark:border-white/10 p-6 text-center text-xs text-[#718096]">
                  No active executions in flight right now.
                </div>
              ) : (
                <div className="space-y-2 max-h-56 overflow-y-auto text-xs">
                  {d.live_executions.map((ex: any) => (
                    <div key={ex.id} className="rounded border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] p-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-[#172033] dark:text-white truncate">{ex.workflow_name}</p>
                        <p className="text-[10px] text-[#718096]">{ex.status} · {ex.current_step}</p>
                      </div>
                      <button type="button" onClick={() => cancelExecMut.mutate(ex.id)} className="text-[11px] text-rose-600 hover:underline shrink-0">
                        Cancel
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Customer Ops + Invoice Ops */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Customer Operations</h2>
                  <p className="text-[11px] text-[#718096]">
                    {d?.customer_ops?.incoming ?? 0} incoming · {d?.customer_ops?.awaiting_approval ?? 0} drafts awaiting approval
                  </p>
                </div>
                <Link to={`${basePath}/customer-ops`} className="font-semibold text-[#0095D4] hover:underline">Open Customer Ops</Link>
              </div>
              {(d?.customer_ops?.recent || []).length === 0 ? (
                <p className="text-[#718096] py-4 text-center">No customer cases in this period.</p>
              ) : (
                <div className="divide-y divide-[#E7ECF2] dark:divide-white/5">
                  {d.customer_ops.recent.map((c: any) => (
                    <div key={c.id} className="py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-medium text-[#172033] dark:text-white truncate">{c.customer_ref}</p>
                        <p className="text-[10px] text-[#718096]">{c.category} · {c.draft_only ? 'AI Draft (Not sent)' : c.status}</p>
                      </div>
                      <span className="rounded bg-slate-100 dark:bg-white/10 px-2 py-0.5 text-[10px] font-semibold">{c.priority}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Invoice Operations</h2>
                  <p className="text-[11px] text-[#718096]">
                    {d?.invoice_ops?.received ?? 0} received · PO Match {d?.invoice_ops?.po_match_rate ?? 0}% · {d?.invoice_ops?.duplicates ?? 0} duplicates
                  </p>
                </div>
                <Link to={`${basePath}/invoice-ops`} className="font-semibold text-[#0095D4] hover:underline">Open Invoice Ops</Link>
              </div>
              {(d?.invoice_ops?.recent || []).length === 0 ? (
                <p className="text-[#718096] py-4 text-center">No supplier invoices in this period.</p>
              ) : (
                <div className="divide-y divide-[#E7ECF2] dark:divide-white/5">
                  {d.invoice_ops.recent.map((inv: any) => (
                    <div key={inv.id} className="py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-medium text-[#172033] dark:text-white truncate">{inv.invoice_number} — {inv.supplier}</p>
                        <p className="text-[10px] text-[#718096]">{inv.matching_status} · {inv.approval_status}</p>
                      </div>
                      <span className="font-semibold">{inv.currency} {Number(inv.amount || 0).toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Pending Reviews + Exceptions + AI Operations */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs">
            <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#172033] dark:text-white flex items-center gap-1.5">
                  <ClipboardDocumentCheckIcon className="size-4 text-[#0095D4]" /> Pending Reviews ({d?.pending_reviews?.pending_count ?? 0})
                </h2>
                <Link to={`${basePath}/approvals`} className="font-semibold text-[#0095D4] hover:underline">Review Queue</Link>
              </div>
              {(d?.pending_reviews?.items || []).length === 0 ? (
                <p className="text-[#718096] py-4 text-center">No pending approvals.</p>
              ) : (
                <div className="space-y-1.5">
                  {d.pending_reviews.items.slice(0, 5).map((r: any) => (
                    <Link key={r.id} to={`${basePath}/approvals`} className="block rounded border border-[#E7ECF2] dark:border-white/10 p-2 hover:border-[#0095D4]">
                      <div className="flex justify-between font-medium">
                        <span>{r.action}</span>
                        <span className="text-[10px] text-[#0095D4]">{r.priority}</span>
                      </div>
                      <p className="text-[10px] text-[#718096]">{r.entity_type} · Inspect evidence before approval</p>
                    </Link>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#172033] dark:text-white flex items-center gap-1.5">
                  <ExclamationTriangleIcon className="size-4 text-amber-500" /> Exceptions ({d?.exceptions?.open_count ?? 0})
                </h2>
                <Link to={`${basePath}/exceptions`} className="font-semibold text-[#0095D4] hover:underline">View all</Link>
              </div>
              {(d?.exceptions?.items || []).length === 0 ? (
                <p className="text-[#718096] py-4 text-center">No open exceptions.</p>
              ) : (
                <div className="space-y-1.5">
                  {d.exceptions.items.slice(0, 5).map((ex: any) => (
                    <Link key={ex.id} to={ex.route || `${basePath}/exceptions`} className="block rounded border border-[#E7ECF2] dark:border-white/10 p-2 hover:border-[#0095D4]">
                      <div className="flex justify-between font-medium">
                        <span>{ex.workflow_name}</span>
                        <span className="text-[10px] text-rose-600">{ex.severity}</span>
                      </div>
                      <p className="text-[10px] text-[#718096]">{ex.error_category}</p>
                    </Link>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#172033] dark:text-white flex items-center gap-1.5">
                  <CpuChipIcon className="size-4 text-[#0095D4]" /> AI Operations
                </h2>
                <Link to={`${basePath}/ai-config`} className="font-semibold text-[#0095D4] hover:underline">Configure</Link>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded bg-[#F7F9FC] dark:bg-[#0B1220] p-2">
                  <p className="text-[10px] text-[#718096]">Requests</p>
                  <p className="font-semibold">{d?.ai_operations?.total_requests ?? 0}</p>
                </div>
                <div className="rounded bg-[#F7F9FC] dark:bg-[#0B1220] p-2">
                  <p className="text-[10px] text-[#718096]">Avg Latency</p>
                  <p className="font-semibold">{d?.ai_operations?.avg_latency_ms ?? 0} ms</p>
                </div>
                <div className="rounded bg-[#F7F9FC] dark:bg-[#0B1220] p-2">
                  <p className="text-[10px] text-[#718096]">Tokens</p>
                  <p className="font-semibold">{(d?.ai_operations?.total_tokens ?? 0).toLocaleString()}</p>
                </div>
                <div className="rounded bg-[#F7F9FC] dark:bg-[#0B1220] p-2">
                  <p className="text-[10px] text-[#718096]">Est. Spend</p>
                  <p className="font-semibold">${(d?.ai_operations?.estimated_cost_usd ?? 0).toFixed(4)}</p>
                </div>
              </div>
            </div>
          </div>

          {/* Automation Impact + Integration Health + Alerts & Activity */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs">
            <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-2.5">
              <h2 className="text-sm font-semibold text-[#172033] dark:text-white flex items-center gap-1.5">
                <BoltIcon className="size-4 text-[#0095D4]" /> Automation Impact
              </h2>
              <div className="space-y-1.5">
                <div className="flex justify-between"><span className="text-[#718096]">Measured Automated Ops</span><span className="font-semibold">{d?.automation_impact?.measured_automated_ops ?? 0}</span></div>
                <div className="flex justify-between"><span className="text-[#718096]">Human Interventions</span><span className="font-semibold">{d?.automation_impact?.human_interventions ?? 0}</span></div>
                <div className="flex justify-between"><span className="text-[#718096]">Avg Processing Time</span><span className="font-semibold">{d?.automation_impact?.avg_processing_ms ?? 0} ms</span></div>
                <div className="flex justify-between"><span className="text-[#718096]">Est. Cost / Completed Run</span><span className="font-semibold">${(d?.automation_impact?.cost_per_completed_workflow_usd ?? 0).toFixed(4)}</span></div>
              </div>
            </div>

            <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Integration &amp; Data Health</h2>
                <Link to={`${basePath}/connectors`} className="font-semibold text-[#0095D4] hover:underline">Connectors</Link>
              </div>
              <div className="space-y-1.5">
                <div className="flex justify-between"><span className="text-[#718096]">Connected Connectors</span><span className="font-semibold text-emerald-600">{d?.integration_health?.connected_connectors ?? 0}</span></div>
                <div className="flex justify-between"><span className="text-[#718096]">Disconnected Connectors</span><span className="font-semibold text-amber-600">{d?.integration_health?.disconnected_connectors ?? 0}</span></div>
                <div className="flex justify-between"><span className="text-[#718096]">Failed Syncs</span><span className="font-semibold text-rose-600">{d?.integration_health?.failed_syncs ?? 0}</span></div>
                <div className="flex justify-between"><span className="text-[#718096]">Verified Data Sources</span><span className="font-semibold">{d?.integration_health?.healthy_data_sources ?? 0}</span></div>
              </div>
            </div>

            <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-2.5">
              <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Operational Alerts</h2>
              {(d?.alerts || []).length === 0 ? (
                <div className="flex items-center gap-2 rounded bg-emerald-500/10 px-3 py-2 text-emerald-700 dark:text-emerald-400">
                  <CheckCircleIcon className="size-4" /> All systems operating normally.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {d.alerts.map((a: any) => (
                    <Link key={a.id} to={a.route} className="block rounded border border-amber-200 dark:border-amber-500/30 bg-amber-500/10 p-2">
                      <p className="font-semibold flex items-center gap-1 text-amber-800 dark:text-amber-300">
                        <ShieldExclamationIcon className="size-3.5" /> {a.title}
                      </p>
                      <p className="text-[11px] text-[#718096]">{a.description}</p>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
