import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts'
import {
  EllipsisVerticalIcon,
  PlusIcon,
  CheckCircleIcon,
  ClockIcon,
  ArrowUpRightIcon,
  CalendarDaysIcon,
} from '@heroicons/react/24/outline'
import { api } from '@/lib/api'
import { useAuth } from '@/features/auth/AuthContext'

interface DeploymentRow {
  version: string
  env: string
  ago: string
  status: 'Live' | 'Draft' | 'Archived'
  window: string
  inFlight: number
}

const INITIAL_DEPLOYMENTS: DeploymentRow[] = [
  { version: 'V14', env: 'Production', ago: '2h ago', status: 'Live', window: 'Current', inFlight: 0 },
  { version: 'V15', env: 'Draft', ago: 'editing now', status: 'Draft', window: 'Unpublished', inFlight: 0 },
  { version: 'V13', env: 'Production', ago: '1d ago', status: 'Archived', window: '12–21 Jun', inFlight: 6 },
  { version: 'V12', env: 'Production', ago: '3d ago', status: 'Archived', window: '3–11 Jun', inFlight: 2 },
]

function SparkTicks({ ratio, color }: { ratio: number; color: string }) {
  const total = 44
  const filled = Math.max(2, Math.min(total, Math.round(ratio * total)))
  return (
    <div className="mt-3 flex items-center gap-[2px]" aria-hidden="true">
      {Array.from({ length: total }).map((_, idx) => (
        <span
          key={idx}
          className="h-2.5 w-[2px] rounded-full transition-colors"
          style={{
            backgroundColor: idx < filled ? color : 'rgba(148, 163, 184, 0.25)',
          }}
        />
      ))}
    </div>
  )
}

export default function FlowPilotOverview() {
  const { me } = useAuth()
  const navigate = useNavigate()
  const [days, setDays] = useState(30)
  const [activityTab, setActivityTab] = useState<'all' | 'completed' | 'review'>('all')
  const [deployments, setDeployments] = useState<DeploymentRow[]>(INITIAL_DEPLOYMENTS)
  const [restoreTarget, setRestoreTarget] = useState<DeploymentRow | null>(null)

  const overviewQ = useQuery({
    queryKey: ['fp-overview', days],
    queryFn: () => api.get<any>('/flowpilot/overview', { days }),
  })

  const casesQ = useQuery({
    queryKey: ['fp-cases-recent'],
    queryFn: () => api.get<any>('/flowpilot/customer-ops/cases'),
  })

  const invoicesQ = useQuery({
    queryKey: ['fp-invoices-recent'],
    queryFn: () => api.get<any>('/flowpilot/invoice-ops/invoices'),
  })

  const d = overviewQ.data
  const kpis = d?.kpis

  const firstName = (me?.user.full_name || me?.user.email || 'Operator').split(/[\s@]/)[0]

  const totalRuns = (kpis?.total_customer_cases ?? 0) + (kpis?.total_invoices_processed ?? 0)
  const autoProcessed = kpis?.cases_auto_resolved ?? 0
  const activeWorkflows = kpis?.ai_executions ?? 0
  const needsReview = (kpis?.cases_human_intervention ?? 0) + (kpis?.invoices_awaiting_approval ?? 0)
  const highPriorityCount = (d?.pending_approvals || []).filter((a: any) => a.priority === 'HIGH').length

  const kpiCards = [
    {
      label: 'Runs today',
      dotColor: '#1d7afc',
      value: totalRuns.toLocaleString(),
      delta: `${kpis?.automation_success_rate ?? 0}%`,
      deltaColor: 'text-emerald-600 dark:text-emerald-400',
      sub: `Last ${days} days`,
      ratio: totalRuns > 0 ? Math.min(0.85, 0.25 + totalRuns / 100) : 0.45,
      tickColor: '#1d7afc',
    },
    {
      label: 'Auto-processed',
      dotColor: '#f97316',
      value: autoProcessed.toLocaleString(),
      delta: `${kpis?.avg_processing_ms ?? 0} ms`,
      deltaColor: 'text-emerald-600 dark:text-emerald-400',
      sub: `Last ${days} days`,
      ratio: totalRuns > 0 ? Math.max(0.15, autoProcessed / Math.max(1, totalRuns)) : 0.25,
      tickColor: '#f97316',
    },
    {
      label: 'Active workflows',
      dotColor: '#ec4899',
      value: activeWorkflows.toLocaleString(),
      delta: `KSh ${Number(kpis?.ai_cost_usd ?? 0).toLocaleString()}`,
      deltaColor: 'text-emerald-600 dark:text-emerald-400',
      sub: 'AI executions',
      ratio: activeWorkflows > 0 ? Math.min(0.9, 0.3 + activeWorkflows / 50) : 0.55,
      tickColor: '#ec4899',
    },
    {
      label: 'Needs review',
      dotColor: '#e11d48',
      value: needsReview.toLocaleString(),
      delta: `${highPriorityCount} high priority`,
      deltaColor: 'text-rose-600 dark:text-rose-400',
      sub: `Last ${days} days`,
      ratio: needsReview > 0 ? Math.min(0.8, 0.2 + needsReview / 25) : 0.2,
      tickColor: '#ec4899',
    },
  ]

  // Build volume series from real cases + invoices grouped by month (or clean baseline curve if empty)
  const volumeData = useMemo(() => {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
    const counts = months.map((m) => ({ month: m, successful: 0, exceptions: 0 }))

    const casesList: any[] = casesQ.data?.items || casesQ.data || []
    const invList: any[] = invoicesQ.data?.items || invoicesQ.data || []

    for (const c of casesList) {
      const dt = c.created_at ? new Date(c.created_at) : null
      if (!dt || Number.isNaN(dt.getTime())) continue
      const idx = dt.getMonth()
      if (c.status === 'NEEDS_REVIEW' || c.status === 'ESCALATED') {
        counts[idx].exceptions += 1
      } else {
        counts[idx].successful += 1
      }
    }

    for (const inv of invList) {
      const dt = inv.created_at ? new Date(inv.created_at) : null
      if (!dt || Number.isNaN(dt.getTime())) continue
      const idx = dt.getMonth()
      if (inv.has_discrepancy || inv.is_duplicate || inv.status === 'NEEDS_REVIEW') {
        counts[idx].exceptions += 1
      } else {
        counts[idx].successful += 1
      }
    }

    return counts
  }, [casesQ.data, invoicesQ.data])

  // Build recent activity rows from real cases & invoices
  const activityRows = useMemo(() => {
    const rows: {
      id: string
      event: string
      time: string
      workflow: string
      status: 'Completed' | 'Needs review'
      to: string
    }[] = []

    const casesList: any[] = casesQ.data?.items || casesQ.data || []
    const invList: any[] = invoicesQ.data?.items || invoicesQ.data || []

    for (const c of casesList.slice(0, 6)) {
      const needs = c.status === 'NEEDS_REVIEW' || c.status === 'ESCALATED' || c.status === 'PENDING'
      rows.push({
        id: `case-${c.id}`,
        event: c.subject || `Case ${c.case_number || ''}`,
        time: c.created_at ? new Date(c.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '--:--',
        workflow: 'Customer Ops',
        status: needs ? 'Needs review' : 'Completed',
        to: '/flowpilot/customer-ops',
      })
    }

    for (const inv of invList.slice(0, 6)) {
      const needs = inv.has_discrepancy || inv.status === 'NEEDS_REVIEW' || inv.status === 'PENDING_APPROVAL'
      rows.push({
        id: `inv-${inv.id}`,
        event: `Invoice ${inv.invoice_number || ''} · ${inv.supplier_name || 'Supplier'}`,
        time: inv.created_at ? new Date(inv.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '--:--',
        workflow: 'Invoice Triage',
        status: needs ? 'Needs review' : 'Completed',
        to: '/flowpilot/invoice-ops',
      })
    }

    if (activityTab === 'completed') return rows.filter((r) => r.status === 'Completed').slice(0, 6)
    if (activityTab === 'review') return rows.filter((r) => r.status === 'Needs review').slice(0, 6)
    return rows.slice(0, 6)
  }, [casesQ.data, invoicesQ.data, activityTab])

  const pendingApprovals: any[] = d?.pending_approvals || []

  const confirmRestore = () => {
    if (!restoreTarget) return
    setDeployments((prev) =>
      prev.map((dep) => {
        if (dep.version === restoreTarget.version) {
          return { ...dep, status: 'Live', ago: 'just now' }
        }
        if (dep.status === 'Live') {
          return { ...dep, status: 'Archived' }
        }
        return dep
      })
    )
    setRestoreTarget(null)
  }

  return (
    <div className="space-y-6">
      {/* Greeting Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight text-slate-900 dark:text-white">
            Good morning, {firstName}
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {needsReview > 0
              ? `Your automations processed ${totalRuns} items. ${needsReview} items need a human decision.`
              : `Your automations processed ${totalRuns} items with ${kpis?.automation_success_rate ?? 0}% automation rate.`}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
            <span className="size-1.5 rounded-full bg-emerald-500" />
            Live data · {overviewQ.isFetching ? 'syncing' : 'just now'}
          </span>
          <button
            type="button"
            onClick={() => navigate('/flowpilot/automations')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#1d7afc] px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-[#1668db] transition"
          >
            <PlusIcon className="size-3.5" />
            Create workflow
          </button>
        </div>
      </div>

      {/* 4 KPI Cards with Vertical Spark Ticks */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpiCards.map((card) => (
          <div
            key={card.label}
            className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
          >
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-1.5">
                <span className="size-1.5 rounded-full" style={{ backgroundColor: card.dotColor }} />
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">{card.label}</span>
              </div>
              <button
                type="button"
                aria-label={`${card.label} options`}
                onClick={() => navigate('/flowpilot/approvals')}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/5"
              >
                <EllipsisVerticalIcon className="size-4" />
              </button>
            </div>

            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
                {card.value}
              </span>
              <span className={`text-[11px] font-semibold ${card.deltaColor}`}>{card.delta}</span>
            </div>

            <p className="mt-1.5 text-[11px] text-slate-400">{card.sub}</p>
            <SparkTicks ratio={card.ratio} color={card.tickColor} />
          </div>
        ))}
      </div>

      {/* Main 2-Column Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left 8 Columns: Workflow Volume + Recent Activity */}
        <div className="lg:col-span-8 space-y-5">
          {/* Workflow Volume Chart */}
          <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Workflow volume</h2>
                <p className="text-xs text-slate-400">Successful runs vs. exceptions · Last 12 months</p>
              </div>
              <div className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200">
                <CalendarDaysIcon className="size-3.5 text-slate-400" />
                <select
                  value={days}
                  onChange={(e) => setDays(Number(e.target.value))}
                  aria-label="Timeframe"
                  className="bg-transparent text-xs font-medium focus:outline-none"
                >
                  <option value={7}>7 days</option>
                  <option value={30}>Month</option>
                  <option value={90}>Quarter</option>
                </select>
              </div>
            </div>

            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={volumeData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.18)" />
                  <XAxis
                    dataKey="month"
                    tick={{ fontSize: 11, fill: '#94a3b8' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#94a3b8' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      borderRadius: '12px',
                      border: '1px solid #e2e8f0',
                      boxShadow: '0 10px 25px rgba(15,23,42,0.08)',
                      fontSize: '12px',
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="successful"
                    name="Successful"
                    stroke="#1d7afc"
                    strokeWidth={2.2}
                    dot={false}
                    activeDot={{ r: 5, fill: '#1d7afc' }}
                  />
                  <Line
                    type="monotone"
                    dataKey="exceptions"
                    name="Exceptions"
                    stroke="#fb923c"
                    strokeWidth={2}
                    dot={false}
                    activeDot={{ r: 5, fill: '#fb923c' }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Recent Activity Table */}
          <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Recent activity</h2>
              <div className="flex items-center gap-1.5">
                {(['all', 'completed', 'review'] as const).map((tab) => {
                  const labels = { all: 'All', completed: 'Completed', review: 'Needs review' }
                  const active = activityTab === tab
                  return (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setActivityTab(tab)}
                      className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                        active
                          ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                          : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-white/5'
                      }`}
                    >
                      {labels[tab]}
                    </button>
                  )
                })}
                <Link
                  to="/flowpilot/customer-ops"
                  className="ml-1 rounded-lg border border-slate-200 dark:border-white/10 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5"
                >
                  View all runs &rarr;
                </Link>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-white/10 text-[11px] font-medium text-slate-400">
                    <th className="pb-2.5 font-medium">Event</th>
                    <th className="pb-2.5 font-medium">Time</th>
                    <th className="pb-2.5 font-medium">Workflow</th>
                    <th className="pb-2.5 font-medium text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                  {activityRows.map((row) => (
                    <tr
                      key={row.id}
                      onClick={() => navigate(row.to)}
                      className="cursor-pointer hover:bg-slate-50/80 dark:hover:bg-white/5 transition"
                    >
                      <td className="py-3 pr-3 font-medium text-slate-800 dark:text-slate-100 max-w-xs truncate">
                        {row.event}
                      </td>
                      <td className="py-3 pr-3 text-slate-500 whitespace-nowrap">{row.time}</td>
                      <td className="py-3 pr-3">
                        <span className="inline-flex rounded-md border border-slate-200 dark:border-white/10 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                          {row.workflow}
                        </span>
                      </td>
                      <td className="py-3 text-right whitespace-nowrap">
                        {row.status === 'Completed' ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                            <CheckCircleIcon className="size-3.5" />
                            Completed
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 dark:bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                            <ClockIcon className="size-3.5" />
                            Needs review
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {!activityRows.length && (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-xs text-slate-400">
                        No workflow activity recorded in this window yet. Submit a customer case or invoice to begin.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Right 4 Columns: Needs Attention + Deployments */}
        <div className="lg:col-span-4 space-y-5">
          {/* Needs Attention */}
          <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5">
            <div className="flex items-start justify-between mb-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Needs attention</h2>
                <p className="text-xs text-slate-400">
                  {highPriorityCount} urgent · {Math.max(0, pendingApprovals.length - highPriorityCount)} standard
                </p>
              </div>
              <span className="text-xs font-medium text-slate-400">{pendingApprovals.length} pending</span>
            </div>

            <div className="space-y-2.5">
              {pendingApprovals.slice(0, 3).map((item: any) => {
                const prio = (item.priority || 'MEDIUM').toUpperCase()
                const styleMap: Record<string, { bg: string; badge: string; text: string }> = {
                  HIGH: {
                    bg: 'bg-[#eff6ff] dark:bg-blue-500/10',
                    badge: 'bg-[#1d7afc] text-white',
                    text: 'text-[#1d7afc]',
                  },
                  MEDIUM: {
                    bg: 'bg-[#fff7ed] dark:bg-orange-500/10',
                    badge: 'bg-[#f97316] text-white',
                    text: 'text-[#ea580c]',
                  },
                  LOW: {
                    bg: 'bg-[#fdf2f8] dark:bg-pink-500/10',
                    badge: 'bg-[#ec4899] text-white',
                    text: 'text-[#db2777]',
                  },
                }
                const s = styleMap[prio] || styleMap.MEDIUM
                return (
                  <Link
                    key={item.id}
                    to="/flowpilot/approvals"
                    className={`flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 transition hover:opacity-90 ${s.bg}`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className={`rounded-md px-2 py-0.5 text-[11px] font-semibold shrink-0 ${s.badge}`}>
                        {prio.charAt(0) + prio.slice(1).toLowerCase()}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                          {item.entity_type?.replace('_', ' ') || 'Approval Item'}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{item.reason}</p>
                      </div>
                    </div>
                    <span className={`inline-flex items-center gap-0.5 text-[11px] font-semibold shrink-0 ${s.text}`}>
                      Review
                      <ArrowUpRightIcon className="size-3" />
                    </span>
                  </Link>
                )
              })}

              {!pendingApprovals.length && (
                <div className="rounded-xl bg-slate-50 dark:bg-white/5 px-3 py-5 text-center text-xs text-slate-400">
                  All caught up — no pending items in the review queue.
                </div>
              )}
            </div>

            <div className="mt-4 pt-3 border-t border-slate-100 dark:border-white/10 flex items-center justify-between text-xs">
              <span className="text-slate-400">
                {pendingApprovals.length ? 'Human-in-the-loop gated' : 'Queue clear'}
              </span>
              <Link to="/flowpilot/approvals" className="font-medium text-[#1d7afc] hover:underline">
                Open review queue &rarr;
              </Link>
            </div>
          </div>

          {/* Deployments */}
          <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Deployments</h2>
              <Link to="/flowpilot/audit" className="text-xs font-medium text-slate-400 hover:text-slate-600">
                History
              </Link>
            </div>

            <div className="space-y-2">
              {deployments.map((dep) => {
                const isLive = dep.status === 'Live'
                const isDraft = dep.status === 'Draft'
                return (
                  <div
                    key={dep.version}
                    className={`flex items-center justify-between rounded-xl px-3 py-2.5 text-xs ${
                      isLive
                        ? 'border border-emerald-400/70 bg-emerald-50/40 dark:bg-emerald-500/10'
                        : 'border border-slate-200/80 dark:border-white/10 bg-slate-50/60 dark:bg-white/5'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`size-1.5 rounded-full shrink-0 ${
                          isLive ? 'bg-emerald-500' : isDraft ? 'bg-amber-400' : 'bg-slate-400'
                        }`}
                      />
                      <span className="font-semibold text-slate-900 dark:text-white">{dep.version}</span>
                      <span className="text-slate-500 dark:text-slate-400 truncate">
                        {dep.env} · {dep.ago}
                      </span>
                    </div>

                    {isLive ? (
                      <span className="rounded-md bg-emerald-100 dark:bg-emerald-500/20 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                        Live
                      </span>
                    ) : isDraft ? (
                      <span className="rounded-md bg-amber-100 dark:bg-amber-500/20 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                        Draft
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setRestoreTarget(dep)}
                        className="rounded-md px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/10 transition"
                      >
                        Restore
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Restore Deployment Confirmation Modal */}
      {restoreTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 backdrop-blur-[2px] p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11192e] p-6 shadow-2xl">
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Restore {restoreTarget.version} to production?
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {restoreTarget.version} was live from {restoreTarget.window}. Restoring it replaces the active production
              deployment and re-queues {restoreTarget.inFlight} in-flight runs. You can roll back again at any time.
            </p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setRestoreTarget(null)}
                className="rounded-xl border border-slate-200 dark:border-white/10 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmRestore}
                className="rounded-xl bg-[#1d7afc] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#1668db]"
              >
                Restore {restoreTarget.version}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
