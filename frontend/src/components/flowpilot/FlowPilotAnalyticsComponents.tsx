import { Link } from 'react-router-dom'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  Download,
  FileText,
  Info,
  RefreshCw,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react'

const CHART_COLORS = ['#0095D4', '#00BFFF', '#10B981', '#F59E0B', '#EF4444', '#6366F1']

export function formatKes(value: number | null | undefined) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—'
  return `KSh ${Number(value).toLocaleString(undefined, { maximumFractionDigits: 2 })}`
}

export function AnalyticsKpiCard({
  label,
  value,
  subtext,
  deltaPct,
  kind = 'MEASURED',
  tooltip,
  to,
}: {
  label: string
  value: string | number
  subtext?: string
  deltaPct?: number | null
  kind?: 'MEASURED' | 'ESTIMATED'
  tooltip?: string
  to?: string
}) {
  const isPositive = typeof deltaPct === 'number' && deltaPct > 0
  const isNegative = typeof deltaPct === 'number' && deltaPct < 0

  const body = (
    <div className="group relative flex flex-col justify-between rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] p-4 transition hover:border-[#0095D4]/50">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] font-medium text-[#718096] dark:text-slate-400">{label}</span>
          {tooltip && (
            <span title={tooltip} className="text-slate-400 hover:text-[#0095D4] cursor-help">
              <Info className="size-3.5" />
            </span>
          )}
        </div>
        <span
          className={`rounded-full px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide ${
            kind === 'ESTIMATED'
              ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
              : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
          }`}
        >
          {kind}
        </span>
      </div>

      <div className="mt-2 flex items-baseline justify-between gap-2">
        <p className="text-2xl font-semibold tracking-tight text-[#172033] dark:text-white">{value}</p>
        {deltaPct !== undefined && deltaPct !== null && (
          <span
            className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
              isPositive
                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                : isNegative
                ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                : 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300'
            }`}
          >
            {isPositive ? (
              <ArrowUpRight className="size-3" />
            ) : isNegative ? (
              <ArrowDownRight className="size-3" />
            ) : null}
            {isPositive ? `+${deltaPct}%` : `${deltaPct}%`}
          </span>
        )}
      </div>

      <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-[#718096] dark:text-slate-400">
        <span className="truncate">{subtext || 'Current reporting period'}</span>
        {to && <ArrowRight className="size-3 shrink-0 opacity-0 transition group-hover:opacity-100 text-[#0095D4]" />}
      </div>
    </div>
  )

  return to ? <Link to={to}>{body}</Link> : body
}

function SectionCard({
  title,
  subtitle,
  action,
  children,
}: {
  title: string
  subtitle?: string
  action?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-[#172033] dark:text-white">{title}</h3>
          {subtitle && <p className="text-xs text-[#718096] dark:text-slate-400 mt-0.5">{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </div>
  )
}

function EmptyChart({ message = 'No recorded activity in this reporting window.' }: { message?: string }) {
  return (
    <div className="flex h-56 items-center justify-center rounded-lg border border-dashed border-[#E7ECF2] dark:border-white/10 text-xs text-[#718096]">
      {message}
    </div>
  )
}

export function AnalyticsOverviewTab({ data, basePath }: { data: any; basePath: string }) {
  const k = data?.overview?.kpis || {}
  const daily = data?.overview?.daily_series || []
  const mods = data?.overview?.module_breakdown || []

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3.5">
        <AnalyticsKpiCard
          label="Total Workflow Executions"
          value={k.total_executions?.value ?? 0}
          deltaPct={k.total_executions?.delta_pct}
          subtext={`Prev period: ${k.total_executions?.prev_value ?? 0}`}
          tooltip="All workflow runs recorded in fp_workflow_executions"
          to={`${basePath}/runs`}
        />
        <AnalyticsKpiCard
          label="Successful Executions"
          value={k.successful_executions?.value ?? 0}
          deltaPct={k.successful_executions?.delta_pct}
          subtext={`${k.automation_success_rate_pct?.value ?? 0}% completion rate`}
          tooltip="Completed or cleanly paused awaiting human approval"
          to={`${basePath}/runs`}
        />
        <AnalyticsKpiCard
          label="Failed Executions"
          value={k.failed_executions?.value ?? 0}
          deltaPct={k.failed_executions?.delta_pct}
          subtext={`Prev period: ${k.failed_executions?.prev_value ?? 0}`}
          tooltip="Executions ending in FAILED status"
          to={`${basePath}/exceptions`}
        />
        <AnalyticsKpiCard
          label="Human Intervention Rate"
          value={`${k.human_intervention_rate_pct?.value ?? 0}%`}
          deltaPct={k.human_intervention_rate_pct?.delta_pct}
          subtext="Cases & invoices routed to review"
          tooltip="Percentage of cases/invoices requiring human approval or escalation"
          to={`${basePath}/approvals`}
        />
        <AnalyticsKpiCard
          label="Avg Execution Duration"
          value={`${k.avg_execution_duration_ms?.value ?? 0} ms`}
          deltaPct={k.avg_execution_duration_ms?.delta_pct}
          subtext={`${k.ai_operations_performed?.value ?? 0} AI ops`}
          tooltip="Mean workflow step duration in milliseconds"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <AnalyticsKpiCard
          label="Automation Success Rate"
          value={`${k.automation_success_rate_pct?.value ?? 0}%`}
          deltaPct={k.automation_success_rate_pct?.delta_pct}
          subtext="Measured across workflow runs"
        />
        <AnalyticsKpiCard
          label="AI Operations Performed"
          value={k.ai_operations_performed?.value ?? 0}
          deltaPct={k.ai_operations_performed?.delta_pct}
          subtext={`Prev period: ${k.ai_operations_performed?.prev_value ?? 0}`}
          to={`${basePath}/ai-config`}
        />
        <AnalyticsKpiCard
          label="Estimated Automation Cost"
          value={formatKes(k.estimated_automation_cost_kes?.value ?? 0)}
          deltaPct={k.estimated_automation_cost_kes?.delta_pct}
          kind="ESTIMATED"
          subtext={`Actual billed plan: ${formatKes(k.estimated_automation_cost_kes?.actual_billed_kes ?? 0)}`}
          tooltip="Estimated AI/metered compute vs actual billed subscription"
        />
        <AnalyticsKpiCard
          label="Estimated Time Saved"
          value={k.time_saved_hours?.value !== null && k.time_saved_hours?.value !== undefined ? `${k.time_saved_hours.value} hrs` : 'N/A'}
          kind="ESTIMATED"
          subtext={k.time_saved_hours?.methodology || 'Requires completed items'}
          tooltip="4 min/resolved case + 6 min/approved invoice"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8">
          <SectionCard
            title="Automation Volume Trend"
            subtitle="Daily workflow executions, customer cases, and supplier invoices"
          >
            {daily.length > 0 ? (
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={daily}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.2)" />
                    <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 10 }} allowDecimals={false} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Area type="monotone" dataKey="executions" name="Workflow Runs" stroke="#0095D4" fill="#00BFFF" fillOpacity={0.18} />
                    <Area type="monotone" dataKey="cases" name="Customer Cases" stroke="#10B981" fill="#10B981" fillOpacity={0.12} />
                    <Area type="monotone" dataKey="invoices" name="Invoices" stroke="#6366F1" fill="#6366F1" fillOpacity={0.1} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <EmptyChart />
            )}
          </SectionCard>
        </div>

        <div className="lg:col-span-4">
          <SectionCard title="Module Activity Breakdown" subtitle="Volume & measured pass rate by module">
            <div className="space-y-2.5">
              {mods.map((m: any) => (
                <div
                  key={m.module}
                  className="flex items-center justify-between rounded-lg border border-[#E7ECF2] dark:border-white/10 px-3 py-2.5 text-xs"
                >
                  <div>
                    <p className="font-semibold text-[#172033] dark:text-white">{m.module}</p>
                    <p className="text-[11px] text-[#718096]">{m.count} operations</p>
                  </div>
                  <span className="rounded-full bg-[#0095D4]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#0095D4]">
                    {m.success_rate_pct}% ok
                  </span>
                </div>
              ))}
            </div>
          </SectionCard>
        </div>
      </div>
    </div>
  )
}

export function WorkflowPerformanceTab({ data, basePath }: { data: any; basePath: string }) {
  const s = data?.workflows?.summary || {}
  const byWf = data?.workflows?.by_workflow || []
  const daily = data?.workflows?.daily_trend || []
  const durDist = data?.workflows?.duration_distribution || []

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
        <AnalyticsKpiCard label="Total Workflows" value={s.total_workflows ?? 0} subtext={`${s.active_workflows ?? 0} active`} to={`${basePath}/workflows`} />
        <AnalyticsKpiCard label="Completion Rate" value={`${s.completion_rate_pct ?? 0}%`} subtext={`${s.completed ?? 0} completed · ${s.awaiting_approval ?? 0} waiting`} />
        <AnalyticsKpiCard label="Median / Avg Duration" value={`${s.median_duration_ms ?? 0} ms`} subtext={`Avg: ${s.avg_duration_ms ?? 0} ms`} />
        <AnalyticsKpiCard label="P95 Execution Duration" value={`${s.p95_duration_ms ?? 0} ms`} subtext={`Retry/fail rate: ${s.retry_rate_pct ?? 0}%`} />
        <AnalyticsKpiCard label="Throughput" value={`${s.throughput_per_day ?? 0}/day`} subtext={`Avg approval wait: ${Math.round((s.avg_approval_wait_ms ?? 0) / 1000)}s`} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8">
          <SectionCard title="Success vs Failure Trend" subtitle="Daily completed, awaiting approval, and failed workflow executions">
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={daily}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.2)" />
                  <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} allowDecimals={false} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="completed" name="Completed" stackId="a" fill="#10B981" />
                  <Bar dataKey="awaiting_approval" name="Awaiting Approval" stackId="a" fill="#00BFFF" />
                  <Bar dataKey="failed" name="Failed" stackId="a" fill="#EF4444" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </SectionCard>
        </div>

        <div className="lg:col-span-4">
          <SectionCard title="Execution Duration Distribution" subtitle="Latency buckets across runs">
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={durDist} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="rgba(148,163,184,0.2)" />
                  <XAxis type="number" tick={{ fontSize: 10 }} allowDecimals={false} />
                  <YAxis dataKey="bucket" type="category" tick={{ fontSize: 10 }} width={75} />
                  <Tooltip />
                  <Bar dataKey="count" name="Runs" fill="#0095D4" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </SectionCard>
        </div>
      </div>

      <SectionCard
        title="Executions by Workflow"
        subtitle="Measured volume, success rate, P95 latency, and last execution timestamp"
        action={
          <Link to={`${basePath}/runs`} className="text-xs font-medium text-[#0095D4] hover:underline">
            View all runs →
          </Link>
        }
      >
        <div className="overflow-x-auto text-xs">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-[#E7ECF2] dark:border-white/10 text-[11px] text-[#718096]">
                <th className="py-2 pr-3">Workflow</th>
                <th className="py-2 pr-3">Trigger</th>
                <th className="py-2 pr-3">Runs</th>
                <th className="py-2 pr-3">Success %</th>
                <th className="py-2 pr-3">Failed</th>
                <th className="py-2 pr-3">Avg Latency</th>
                <th className="py-2 pr-3">P95 Latency</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E7ECF2] dark:divide-white/5">
              {byWf.map((w: any) => (
                <tr key={w.workflow_id} className="hover:bg-slate-50/70 dark:hover:bg-white/5">
                  <td className="py-2.5 pr-3 font-medium text-[#172033] dark:text-white">{w.workflow_name}</td>
                  <td className="py-2.5 pr-3 font-mono text-[11px] text-[#718096]">{w.trigger_type}</td>
                  <td className="py-2.5 pr-3 font-semibold">{w.total_runs}</td>
                  <td className="py-2.5 pr-3 text-emerald-600 font-semibold">{w.success_rate_pct}%</td>
                  <td className="py-2.5 pr-3 text-rose-600">{w.failed_runs}</td>
                  <td className="py-2.5 pr-3">{w.avg_duration_ms} ms</td>
                  <td className="py-2.5 pr-3">{w.p95_duration_ms} ms</td>
                </tr>
              ))}
              {byWf.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-[#718096]">
                    No workflow definitions or executions found for the selected filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  )
}

export function CustomerOpsTab({ data, basePath }: { data: any; basePath: string }) {
  const s = data?.customer_ops?.summary || {}
  const byCat = data?.customer_ops?.by_category || []
  const byChan = data?.customer_ops?.by_channel || []
  const daily = data?.customer_ops?.daily_trend || []

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
        <AnalyticsKpiCard label="Total Customer Cases" value={s.total_cases ?? 0} subtext={`${s.auto_resolved ?? 0} auto-resolved`} to={`${basePath}/customer-ops`} />
        <AnalyticsKpiCard label="Auto-Resolution Rate" value={`${s.auto_resolution_rate_pct ?? 0}%`} subtext={`Avg resolution: ${s.avg_resolution_hours ?? 0} hrs`} />
        <AnalyticsKpiCard label="Escalation Rate" value={`${s.escalation_rate_pct ?? 0}%`} subtext={`${s.escalated ?? 0} escalated cases`} to={`${basePath}/exceptions`} />
        <AnalyticsKpiCard label="Refunds Requested" value={formatKes(s.total_refund_requested_kes ?? 0)} subtext={`Approved: ${formatKes(s.total_refund_approved_kes ?? 0)}`} />
        <AnalyticsKpiCard label="Avg AI Confidence" value={`${s.avg_confidence_pct ?? 0}%`} subtext={`Avg processing: ${s.avg_processing_ms ?? 0} ms`} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7">
          <SectionCard title="Daily Case Volume & Resolution" subtitle="Cases received vs auto-resolved vs escalated">
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={daily}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.2)" />
                  <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} allowDecimals={false} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Line type="monotone" dataKey="cases" name="Total Cases" stroke="#0095D4" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="auto_resolved_cases" name="Auto-Resolved" stroke="#10B981" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="escalated_cases" name="Escalated" stroke="#EF4444" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </SectionCard>
        </div>

        <div className="lg:col-span-5">
          <SectionCard title="Cases by Source Channel" subtitle="Inbound distribution across channels">
            {byChan.length > 0 ? (
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={byChan} dataKey="count" nameKey="channel" cx="50%" cy="50%" innerRadius={48} outerRadius={80} paddingAngle={2}>
                      {byChan.map((_: any, i: number) => (
                        <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <EmptyChart message="No customer cases recorded in this period." />
            )}
          </SectionCard>
        </div>
      </div>

      <SectionCard
        title="Complaint Category Breakdown"
        subtitle="Resolution and AI confidence by complaint classification"
        action={
          <Link to={`${basePath}/customer-ops`} className="text-xs font-medium text-[#0095D4] hover:underline">
            Open Customer Ops →
          </Link>
        }
      >
        <div className="overflow-x-auto text-xs">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-[#E7ECF2] dark:border-white/10 text-[11px] text-[#718096]">
                <th className="py-2 pr-3">Category</th>
                <th className="py-2 pr-3">Cases</th>
                <th className="py-2 pr-3">Resolved</th>
                <th className="py-2 pr-3">Escalated</th>
                <th className="py-2 pr-3">Avg Confidence</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E7ECF2] dark:divide-white/5">
              {byCat.map((c: any) => (
                <tr key={c.category}>
                  <td className="py-2 pr-3 font-medium text-[#172033] dark:text-white">{c.category}</td>
                  <td className="py-2 pr-3 font-semibold">{c.count}</td>
                  <td className="py-2 pr-3 text-emerald-600">{c.resolved}</td>
                  <td className="py-2 pr-3 text-rose-600">{c.escalated}</td>
                  <td className="py-2 pr-3">{c.avg_confidence_pct}%</td>
                </tr>
              ))}
              {byCat.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-[#718096]">
                    No customer cases recorded in this reporting window.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  )
}

export function InvoiceOpsTab({ data, basePath }: { data: any; basePath: string }) {
  const s = data?.invoice_ops?.summary || {}
  const bySup = data?.invoice_ops?.by_supplier || []
  const byStatus = data?.invoice_ops?.by_status || []
  const daily = data?.invoice_ops?.daily_trend || []

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
        <AnalyticsKpiCard label="Invoices Processed" value={s.total_invoices ?? 0} subtext={formatKes(s.total_value_kes ?? 0)} to={`${basePath}/invoice-ops`} />
        <AnalyticsKpiCard label="PO Match Rate" value={`${s.po_match_rate_pct ?? 0}%`} subtext={`${s.po_matched ?? 0} matched to PO`} />
        <AnalyticsKpiCard label="Extraction Accuracy" value={`${s.extraction_accuracy_pct ?? 0}%`} subtext={`${s.validation_failure_count ?? 0} validation warnings`} />
        <AnalyticsKpiCard label="Discrepancy Rate" value={`${s.discrepancy_rate_pct ?? 0}%`} subtext={`${s.discrepancy_count ?? 0} flagged discrepancies`} to={`${basePath}/exceptions`} />
        <AnalyticsKpiCard label="Duplicate Detection" value={`${s.duplicate_rate_pct ?? 0}%`} subtext={`${s.duplicate_count ?? 0} duplicates caught`} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7">
          <SectionCard title="Daily Invoice Ingestion & PO Matching" subtitle="Total invoices, PO matches, and flagged discrepancies">
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={daily}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.2)" />
                  <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} allowDecimals={false} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="invoices" name="Invoices" fill="#0095D4" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="po_matched_invoices" name="PO Matched" fill="#10B981" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="discrepancy_invoices" name="Discrepancies" fill="#F59E0B" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </SectionCard>
        </div>

        <div className="lg:col-span-5">
          <SectionCard title="Invoice Status Distribution" subtitle="Current lifecycle state & total KES value">
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {byStatus.map((st: any) => (
                <div key={st.status} className="flex items-center justify-between rounded-lg border border-[#E7ECF2] dark:border-white/10 px-3 py-2 text-xs">
                  <div>
                    <span className="font-mono font-semibold text-[#172033] dark:text-white">{st.status}</span>
                    <span className="ml-2 text-[#718096]">({st.count})</span>
                  </div>
                  <span className="font-semibold text-[#0095D4]">{formatKes(st.total_value_kes)}</span>
                </div>
              ))}
              {byStatus.length === 0 && <EmptyChart message="No invoices recorded in this period." />}
            </div>
          </SectionCard>
        </div>
      </div>

      <SectionCard
        title="Supplier Processing & Discrepancy Performance"
        subtitle="Top suppliers ranked by invoice volume and PO match accuracy"
        action={
          <Link to={`${basePath}/invoice-ops`} className="text-xs font-medium text-[#0095D4] hover:underline">
            Open Invoice Ops →
          </Link>
        }
      >
        <div className="overflow-x-auto text-xs">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-[#E7ECF2] dark:border-white/10 text-[11px] text-[#718096]">
                <th className="py-2 pr-3">Supplier</th>
                <th className="py-2 pr-3">Invoices</th>
                <th className="py-2 pr-3">Total Value</th>
                <th className="py-2 pr-3">PO Match %</th>
                <th className="py-2 pr-3">Discrepancies</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E7ECF2] dark:divide-white/5">
              {bySup.map((sup: any, idx: number) => (
                <tr key={sup.supplier_id || idx}>
                  <td className="py-2 pr-3 font-medium text-[#172033] dark:text-white">{sup.supplier_name}</td>
                  <td className="py-2 pr-3 font-semibold">{sup.invoice_count}</td>
                  <td className="py-2 pr-3">{formatKes(sup.total_value_kes)}</td>
                  <td className="py-2 pr-3 text-emerald-600 font-semibold">{sup.match_rate_pct}%</td>
                  <td className="py-2 pr-3 text-amber-600">{sup.discrepancy_count}</td>
                </tr>
              ))}
              {bySup.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-[#718096]">
                    No supplier invoices recorded in this period.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  )
}

export function AiPerformanceTab({ data, basePath }: { data: any; basePath: string }) {
  const s = data?.ai_performance?.summary || {}
  const byPm = data?.ai_performance?.by_provider_model || []
  const byTask = data?.ai_performance?.by_task_type || []
  const confDist = data?.ai_performance?.confidence_distribution || []
  const daily = data?.ai_performance?.daily_trend || []

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
        <AnalyticsKpiCard label="Total AI Calls" value={s.total_calls ?? 0} subtext={`${(s.total_tokens ?? 0).toLocaleString()} total tokens`} to={`${basePath}/ai-config`} />
        <AnalyticsKpiCard label="Schema Validation Pass" value={`${s.validation_pass_rate_pct ?? 0}%`} subtext={`${s.validation_failed ?? 0} validation failures`} />
        <AnalyticsKpiCard label="Avg / P95 Latency" value={`${s.avg_latency_ms ?? 0} ms`} subtext={`P95: ${s.p95_latency_ms ?? 0} ms`} />
        <AnalyticsKpiCard label="Avg Confidence" value={`${s.avg_confidence_pct ?? 0}%`} subtext="Across all AI tasks" />
        <AnalyticsKpiCard label="Estimated AI Cost" value={formatKes(s.total_estimated_cost_kes ?? 0)} kind="ESTIMATED" subtext={`${(s.total_prompt_tokens ?? 0).toLocaleString()} in / ${(s.total_completion_tokens ?? 0).toLocaleString()} out`} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7">
          <SectionCard title="AI Call Volume & Avg Latency" subtitle="Daily inference volume and latency (ms)">
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={daily}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.2)" />
                  <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                  <YAxis yAxisId="left" tick={{ fontSize: 10 }} allowDecimals={false} />
                  <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 10 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Line yAxisId="left" type="monotone" dataKey="ai_runs" name="AI Calls" stroke="#0095D4" strokeWidth={2} dot={false} />
                  <Line yAxisId="right" type="monotone" dataKey="avg_ai_latency_ms" name="Avg Latency (ms)" stroke="#F59E0B" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </SectionCard>
        </div>

        <div className="lg:col-span-5">
          <SectionCard title="Confidence Score Distribution" subtitle="Model confidence buckets">
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={confDist}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.2)" />
                  <XAxis dataKey="bucket" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} allowDecimals={false} />
                  <Tooltip />
                  <Bar dataKey="count" name="AI Calls" fill="#00BFFF" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </SectionCard>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7">
          <SectionCard title="Provider & Model Performance" subtitle="Latency, confidence, tokens, and estimated cost">
            <div className="overflow-x-auto text-xs">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-[#E7ECF2] dark:border-white/10 text-[11px] text-[#718096]">
                    <th className="py-2 pr-3">Provider / Model</th>
                    <th className="py-2 pr-3">Calls</th>
                    <th className="py-2 pr-3">Valid %</th>
                    <th className="py-2 pr-3">Avg Conf</th>
                    <th className="py-2 pr-3">Latency</th>
                    <th className="py-2 pr-3">Est. Cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7ECF2] dark:divide-white/5">
                  {byPm.map((pm: any) => (
                    <tr key={`${pm.provider}:${pm.model_name}`}>
                      <td className="py-2 pr-3 font-mono font-semibold text-[#172033] dark:text-white">
                        {pm.provider} · {pm.model_name}
                      </td>
                      <td className="py-2 pr-3">{pm.calls}</td>
                      <td className="py-2 pr-3 text-emerald-600 font-semibold">{pm.validation_pass_rate_pct}%</td>
                      <td className="py-2 pr-3">{pm.avg_confidence_pct}%</td>
                      <td className="py-2 pr-3">{pm.avg_latency_ms} ms</td>
                      <td className="py-2 pr-3">{formatKes(pm.estimated_cost_kes)}</td>
                    </tr>
                  ))}
                  {byPm.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-[#718096]">
                        No AI execution logs recorded in this period.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </SectionCard>
        </div>

        <div className="lg:col-span-5">
          <SectionCard title="Performance by Task Type" subtitle="Classification, extraction, and reply drafting">
            <div className="space-y-2">
              {byTask.map((t: any) => (
                <div key={t.task_type} className="flex items-center justify-between rounded-lg border border-[#E7ECF2] dark:border-white/10 px-3 py-2 text-xs">
                  <div>
                    <p className="font-mono font-semibold text-[#172033] dark:text-white">{t.task_type}</p>
                    <p className="text-[11px] text-[#718096]">
                      {t.calls} calls · {t.avg_latency_ms} ms avg
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-semibold text-emerald-600">{t.validation_pass_rate_pct}% valid</p>
                    <p className="text-[11px] text-[#718096]">{t.avg_confidence_pct}% conf</p>
                  </div>
                </div>
              ))}
              {byTask.length === 0 && <EmptyChart message="No AI task records found." />}
            </div>
          </SectionCard>
        </div>
      </div>
    </div>
  )
}

export function CostEfficiencyTab({ data, basePath }: { data: any; basePath: string }) {
  const s = data?.cost_efficiency?.summary || {}
  const byProv = data?.cost_efficiency?.cost_by_provider || []
  const byWf = data?.cost_efficiency?.cost_by_workflow || []
  const daily = data?.cost_efficiency?.daily_cost_trend || []

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-amber-200 dark:border-amber-500/20 bg-amber-50/70 dark:bg-amber-500/5 px-4 py-3 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2.5">
        <ShieldCheck className="size-4 shrink-0" />
        <span>
          <strong>Cost Transparency:</strong> Actual billed plan charges (<strong>{formatKes(s.actual_billed_subscription_kes ?? 0)}</strong> on{' '}
          {s.plan_tier} plan) are tracked separately from metered usage and estimated AI inference costs.
        </span>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
        <AnalyticsKpiCard label="Actual Billed Plan" value={formatKes(s.actual_billed_subscription_kes ?? 0)} subtext={`${s.plan_tier || 'Growth'} tier · Cap ${formatKes(s.monthly_spend_cap_kes ?? 0)}`} to={`${basePath}/billing`} />
        <AnalyticsKpiCard label="Metered Usage Cost" value={formatKes(s.metered_usage_cost_kes ?? 0)} subtext="Persisted usage meter records" />
        <AnalyticsKpiCard label="Estimated AI Cost" value={formatKes(s.ai_estimated_cost_kes ?? 0)} kind="ESTIMATED" subtext={`${s.total_operations ?? 0} total operations`} />
        <AnalyticsKpiCard label="Cost / Execution" value={formatKes(s.cost_per_execution_kes ?? 0)} subtext={`Case: ${formatKes(s.cost_per_case_kes ?? 0)} · Inv: ${formatKes(s.cost_per_invoice_kes ?? 0)}`} />
        <AnalyticsKpiCard label="Estimated Time Saved" value={s.estimated_time_saved_hours !== null && s.estimated_time_saved_hours !== undefined ? `${s.estimated_time_saved_hours} hrs` : 'N/A'} kind="ESTIMATED" subtext="4m/case + 6m/invoice benchmark" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7">
          <SectionCard title="Daily Compute & Metered Cost (KES)" subtitle="Metered usage vs estimated AI inference spend">
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={daily}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.2)" />
                  <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Area type="monotone" dataKey="metered_cost_kes" name="Metered Cost (KES)" stroke="#0095D4" fill="#00BFFF" fillOpacity={0.2} />
                  <Area type="monotone" dataKey="cost_kes" name="AI Inference Cost (KES)" stroke="#6366F1" fill="#6366F1" fillOpacity={0.12} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </SectionCard>
        </div>

        <div className="lg:col-span-5">
          <SectionCard title="Cost Share by AI Provider" subtitle="Token & inference spend distribution">
            <div className="space-y-2.5">
              {byProv.map((p: any) => (
                <div key={p.provider} className="space-y-1 text-xs">
                  <div className="flex justify-between">
                    <span className="font-semibold text-[#172033] dark:text-white">{p.provider}</span>
                    <span className="text-[#718096]">
                      {formatKes(p.cost_kes)} ({p.share_pct}%)
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-white/10 overflow-hidden">
                    <div className="h-full rounded-full bg-[#0095D4]" style={{ width: `${Math.min(100, p.share_pct)}%` }} />
                  </div>
                </div>
              ))}
              {byProv.length === 0 && <EmptyChart message="No provider spend recorded." />}
            </div>
          </SectionCard>
        </div>
      </div>

      <SectionCard title="Metered Cost by Workflow" subtitle="Persisted usage meter totals grouped by workflow">
        <div className="overflow-x-auto text-xs">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-[#E7ECF2] dark:border-white/10 text-[11px] text-[#718096]">
                <th className="py-2 pr-3">Workflow</th>
                <th className="py-2 pr-3">Metered Actions</th>
                <th className="py-2 pr-3">Metered Cost</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E7ECF2] dark:divide-white/5">
              {byWf.map((w: any) => (
                <tr key={w.workflow_id}>
                  <td className="py-2 pr-3 font-medium text-[#172033] dark:text-white">{w.workflow_name}</td>
                  <td className="py-2 pr-3">{w.executions}</td>
                  <td className="py-2 pr-3 font-semibold text-[#0095D4]">{formatKes(w.metered_cost_kes)}</td>
                </tr>
              ))}
              {byWf.length === 0 && (
                <tr>
                  <td colSpan={3} className="py-8 text-center text-[#718096]">
                    No workflow usage meter records in this period.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  )
}

export function TrendsReportsTab({
  data,
  outboxItems,
  outboxCounts,
  outboxStatus,
  onOutboxStatusChange,
  onSelectOutboxEvent,
  onDispatchOutbox,
  dispatchPending,
  onExport,
}: {
  data: any
  outboxItems: any[]
  outboxCounts: any
  outboxStatus: string
  onOutboxStatusChange: (s: string) => void
  onSelectOutboxEvent: (ev: any) => void
  onDispatchOutbox: () => void
  dispatchPending: boolean
  onExport: (format: 'csv' | 'json') => void
}) {
  const periods = data?.trends_reports?.period_comparison || []
  const anomalies = data?.trends_reports?.anomalies || []
  const metricDefs = Object.entries(data?.metric_definitions || {}) as [string, any][]

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7">
          <SectionCard title="Period-over-Period Comparison" subtitle="Current window vs immediately preceding period">
            <div className="overflow-x-auto text-xs">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-[#E7ECF2] dark:border-white/10 text-[11px] text-[#718096]">
                    <th className="py-2 pr-3">Window</th>
                    <th className="py-2 pr-3">Executions</th>
                    <th className="py-2 pr-3">Cases</th>
                    <th className="py-2 pr-3">Invoices</th>
                    <th className="py-2 pr-3">AI Calls</th>
                    <th className="py-2 pr-3">Success %</th>
                    <th className="py-2 pr-3">Cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7ECF2] dark:divide-white/5">
                  {periods.map((p: any) => (
                    <tr key={p.period}>
                      <td className="py-2.5 pr-3 font-medium text-[#172033] dark:text-white">{p.period}</td>
                      <td className="py-2.5 pr-3 font-semibold">{p.executions}</td>
                      <td className="py-2.5 pr-3">{p.cases}</td>
                      <td className="py-2.5 pr-3">{p.invoices}</td>
                      <td className="py-2.5 pr-3">{p.ai_calls}</td>
                      <td className="py-2.5 pr-3 text-emerald-600 font-semibold">{p.success_rate_pct}%</td>
                      <td className="py-2.5 pr-3">{formatKes(p.cost_kes)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionCard>
        </div>

        <div className="lg:col-span-5">
          <SectionCard
            title="Operational Anomaly Detection"
            subtitle="Evidence-based alerts from live thresholds"
            action={
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onExport('csv')}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#E7ECF2] dark:border-white/10 px-2.5 py-1 text-[11px] font-medium hover:bg-slate-50 dark:hover:bg-white/5"
                >
                  <Download className="size-3" /> CSV
                </button>
                <button
                  type="button"
                  onClick={() => onExport('json')}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#E7ECF2] dark:border-white/10 px-2.5 py-1 text-[11px] font-medium hover:bg-slate-50 dark:hover:bg-white/5"
                >
                  <FileText className="size-3" /> JSON
                </button>
              </div>
            }
          >
            <div className="space-y-2">
              {anomalies.map((a: any, i: number) => (
                <Link
                  key={i}
                  to={a.route}
                  className="flex items-start gap-2.5 rounded-lg border border-amber-200 dark:border-amber-500/20 bg-amber-50/60 dark:bg-amber-500/5 p-3 text-xs hover:border-amber-400 transition"
                >
                  <AlertTriangle className="size-4 shrink-0 text-amber-600 mt-0.5" />
                  <div>
                    <p className="font-semibold text-[#172033] dark:text-white">
                      [{a.severity}] {a.title}
                    </p>
                    <p className="text-[11px] text-[#718096] mt-0.5">{a.detail}</p>
                  </div>
                </Link>
              ))}
              {anomalies.length === 0 && (
                <div className="flex items-center gap-2 rounded-lg border border-emerald-200 dark:border-emerald-500/20 bg-emerald-50/60 dark:bg-emerald-500/5 p-3 text-xs text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="size-4 shrink-0" />
                  No operational anomalies detected in the current reporting window.
                </div>
              )}
            </div>
          </SectionCard>
        </div>
      </div>

      {/* Transactional Outbox Reliability */}
      <SectionCard
        title={`Transactional Outbox Monitor (${outboxCounts.total ?? outboxItems.length})`}
        subtitle={`${outboxCounts.dispatched ?? 0} published · ${outboxCounts.failed ?? 0} failed · ${outboxCounts.dead_letter ?? 0} dead-letter · ${outboxCounts.avg_latency_ms ?? 0} ms avg latency`}
        action={
          <div className="flex items-center gap-2">
            <select
              value={outboxStatus}
              onChange={(e) => onOutboxStatusChange(e.target.value)}
              className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-2.5 py-1 text-xs"
            >
              <option value="ALL">All Statuses</option>
              <option value="PENDING">Pending</option>
              <option value="DISPATCHED">Published</option>
              <option value="FAILED">Failed</option>
              <option value="DEAD_LETTER">Dead Letter</option>
            </select>
            <button
              type="button"
              onClick={onDispatchOutbox}
              disabled={dispatchPending}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0095D4] text-white px-3 py-1.5 text-xs font-semibold hover:bg-[#007fb5] disabled:opacity-50"
            >
              <RefreshCw className="size-3" />
              Dispatch ({outboxCounts.pending ?? 0})
            </button>
          </div>
        }
      >
        <div className="space-y-1.5 max-h-56 overflow-y-auto text-xs">
          {outboxItems.map((ev) => (
            <div
              key={ev.id}
              onClick={() => onSelectOutboxEvent(ev)}
              className="flex items-center justify-between rounded-lg bg-slate-50 dark:bg-white/5 px-3 py-2 cursor-pointer hover:bg-slate-100 dark:hover:bg-white/10 transition"
            >
              <div>
                <p className="font-mono font-semibold text-[#172033] dark:text-white">{ev.event_type}</p>
                <p className="text-[10px] text-[#718096]">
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
            <p className="py-6 text-center text-[#718096]">No outbox events matching filter.</p>
          )}
        </div>
      </SectionCard>

      {/* Metric Governance & Lineage */}
      {metricDefs.length > 0 && (
        <SectionCard
          title="Metric Definitions & Data Lineage"
          subtitle="Governed calculation formulas and underlying database tables"
        >
          <div className="overflow-x-auto text-xs">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-[#E7ECF2] dark:border-white/10 text-[11px] text-[#718096]">
                  <th className="py-2 pr-3">Metric</th>
                  <th className="py-2 pr-3">Classification</th>
                  <th className="py-2 pr-3">Source Table</th>
                  <th className="py-2 pr-3">Formula</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7ECF2] dark:divide-white/5">
                {metricDefs.map(([k, m]) => (
                  <tr key={k}>
                    <td className="py-2 pr-3 font-semibold text-[#172033] dark:text-white">{m.label}</td>
                    <td className="py-2 pr-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          m.kind === 'ESTIMATED'
                            ? 'bg-amber-500/15 text-amber-600'
                            : 'bg-emerald-500/15 text-emerald-600'
                        }`}
                      >
                        {m.kind}
                      </span>
                    </td>
                    <td className="py-2 pr-3 font-mono text-[11px] text-[#718096]">{m.source}</td>
                    <td className="py-2 pr-3 font-mono text-[11px] text-[#718096]">{m.formula}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}
    </div>
  )
}

export const ANALYTICS_TABS = [
  { id: 'overview', label: 'Overview', icon: TrendingUp },
  { id: 'workflows', label: 'Workflow Performance', icon: Clock },
  { id: 'customer-ops', label: 'Customer Operations', icon: CheckCircle2 },
  { id: 'invoice-ops', label: 'Invoice Operations', icon: FileText },
  { id: 'ai', label: 'AI Performance', icon: Cpu },
  { id: 'costs', label: 'Cost & Efficiency', icon: Database },
  { id: 'trends', label: 'Trends & Reports', icon: ShieldCheck },
] as const
