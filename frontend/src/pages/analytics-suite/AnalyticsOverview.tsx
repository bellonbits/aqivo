import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import {
  AdjustmentsHorizontalIcon,
  ArrowUpTrayIcon,
  MagnifyingGlassIcon,
  SparklesIcon,
  CircleStackIcon,
  BuildingOffice2Icon,
  ChartBarSquareIcon,
} from '@heroicons/react/24/outline'
import { api } from '@/lib/api'
import { useAuth } from '@/features/auth/AuthContext'
import { useBusiness } from '@/hooks/useBusiness'
import { money, fmtDate } from '@/lib/format'
import {
  PageHeader,
  MetricCard,
  ChartContainer,
  StatusIndicator,
  DataTable,
  ConfigurationDrawer,
} from '@/components/analytics/AnalyticsUI'
import { DatasetFieldExplorer } from '@/features/data/components/DatasetFieldExplorer'

interface IngestedRec {
  id: string
  record_type: string
  external_id: string | null
  occurred_at: string
  amount: string
  currency: string
  category: string
  description: string
  validation_status: string
}

interface BranchItem {
  id: string
  name: string
  code: string
  city: string
  currency: string
  is_headquarters: boolean
  is_active: boolean
}

const DEFAULT_SECTIONS = {
  kpis: true,
  insights: true,
  financial_chart: true,
  commercial_segments: true,
  recent_records: true,
}
const PREFS_KEY = 'aqivo_exec_overview_prefs_v1'

export default function AnalyticsOverview() {
  const { me } = useAuth()
  const { business } = useBusiness()
  const [dateRange, setDateRange] = useState<'7D' | '30D' | '90D' | 'YTD' | 'ALL'>('ALL')
  const [compareMode, setCompareMode] = useState<'prev' | 'none'>('prev')
  const [customOpen, setCustomOpen] = useState(false)
  const [sections, setSections] = useState<typeof DEFAULT_SECTIONS>(() => {
    try {
      const raw = localStorage.getItem(PREFS_KEY)
      return raw ? { ...DEFAULT_SECTIONS, ...JSON.parse(raw) } : DEFAULT_SECTIONS
    } catch {
      return DEFAULT_SECTIONS
    }
  })
  useEffect(() => {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(sections))
    } catch {
      /* ignore */
    }
  }, [sections])
  const [typeFilter, setTypeFilter] = useState('ALL')
  const [search, setSearch] = useState('')
  const [displayMeasure, setDisplayMeasure] = useState<'auto' | 'recognized_revenue' | 'net_order_value' | 'gross_sales' | 'gross_profit' | 'amount'>('auto')
  const [diagOpen, setDiagOpen] = useState(false)

  const baseCurrency = business?.currency ?? 'KES'
  const firstName = (me?.user.full_name || 'Partner').split(' ')[0]

  const daysNum = dateRange === '7D' ? 7 : dateRange === '30D' ? 30 : dateRange === '90D' ? 90 : dateRange === 'YTD' ? 365 : 0
  const execQ = useQuery({
    queryKey: ['analytics-bi-exec-overview', daysNum],
    queryFn: () => api.get<any>('/analytics-bi/executive-overview', { days: daysNum }),
  })
  const recordsQ = useQuery({
    queryKey: ['ingestion-records', 'overview'],
    queryFn: () => api.get<{ items: IngestedRec[] }>('/ingestion/records', { limit: 200 }),
  })
  const sourcesQ = useQuery({
    queryKey: ['ingestion-sources', 'overview'],
    queryFn: () => api.get<{ items: any[] }>('/ingestion/sources'),
  })
  const jobsQ = useQuery({
    queryKey: ['ingestion-jobs', 'overview'],
    queryFn: () => api.get<{ items: any[] }>('/ingestion/jobs', { limit: 15 }),
  })
  const datasetsQ = useQuery({
    queryKey: ['bi-datasets', 'overview'],
    queryFn: () => api.get<{ items: any[] }>('/analytics-bi/datasets'),
  })
  const dashboardsQ = useQuery({
    queryKey: ['bi-dashboards', 'overview'],
    queryFn: () => api.get<{ items: any[] }>('/analytics-bi/dashboards'),
  })
  const branchesQ = useQuery({
    queryKey: ['org-branches'],
    queryFn: () => api.get<{ items: BranchItem[] }>('/org/branches'),
  })

  const records = recordsQ.data?.items ?? []
  const sources = sourcesQ.data?.items ?? []
  const jobs = jobsQ.data?.items ?? []
  const datasets = datasetsQ.data?.items ?? []
  const dashboards = dashboardsQ.data?.items ?? []
  const branches = branchesQ.data?.items ?? []
  const exec = execQ.data

  const exportOverviewCsv = () => {
    const kpis = exec?.kpis || {}
    const rows = [
      ['Metric', 'Current', 'Previous', 'Delta %', 'Definition'],
      ...Object.values(kpis).map((k: any) => [
        k.label,
        String(k.current ?? 0),
        String(k.previous ?? 0),
        `${k.delta_pct ?? 0}%`,
        `"${String(k.definition || '').replace(/"/g, '""')}"`,
      ]),
    ]
    const csv = rows.map((r) => r.join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `aqivo-executive-overview-${dateRange.toLowerCase()}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const dateFilteredRecords = useMemo(() => {
    if (dateRange === 'ALL') return records
    const days = dateRange === '7D' ? 7 : dateRange === '30D' ? 30 : 90
    const cutoff = Date.now() - days * 24 * 60 * 60 * 1000
    return records.filter((r) => new Date(r.occurred_at).getTime() >= cutoff)
  }, [records, dateRange])

  const metrics = useMemo(() => {
    if (exec?.kpis) {
      const r = Number(exec.kpis.total_revenue?.current ?? 0)
      const e = Number(exec.kpis.total_expenses?.current ?? 0)
      const n = Number(exec.kpis.net_profit?.current ?? r - e)
      const monthlyMap = new Map<string, { month: string; revenue: number; expense: number }>()
      for (const pt of exec.series || []) {
        const mKey = String(pt.date || '').slice(0, 7) || 'Unknown'
        const cur = monthlyMap.get(mKey) || { month: mKey, revenue: 0, expense: 0 }
        cur.revenue += Number(pt.revenue || 0)
        cur.expense += Number(pt.expenses || 0)
        monthlyMap.set(mKey, cur)
      }
      const c = Array.from(monthlyMap.values()).sort((a, b) => a.month.localeCompare(b.month))
      return { revenue: r, expenses: e, net: n, chart: c }
    }
    let revenue = 0
    let expenses = 0
    const byMonth = new Map<string, { month: string; revenue: number; expense: number }>()

    for (const r of dateFilteredRecords) {
      const amt = Number(r.amount) || 0
      const d = new Date(r.occurred_at)
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
      const label = d.toLocaleDateString('en-US', { month: 'short' })
      if (!byMonth.has(key)) byMonth.set(key, { month: label, revenue: 0, expense: 0 })
      const bucket = byMonth.get(key)!

      if (r.record_type === 'EXPENSE') {
        expenses += amt
        bucket.expense += amt
      } else {
        revenue += amt
        bucket.revenue += amt
      }
    }

    const net = revenue - expenses
    const chart = Array.from(byMonth.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-8)
      .map(([, v]) => v)

    return { revenue, expenses, net, chart }
  }, [exec, dateFilteredRecords])

  const filteredRows = useMemo(() => {
    return dateFilteredRecords
      .filter((r) => (typeFilter === 'ALL' ? true : r.record_type === typeFilter))
      .filter((r) =>
        search.trim()
          ? `${r.category} ${r.description} ${r.external_id ?? ''}`.toLowerCase().includes(search.toLowerCase())
          : true
      )
      .slice(0, 12)
  }, [dateFilteredRecords, typeFilter, search])

  const activeSources = sources.filter((s) => s.status === 'ACTIVE').length
  const failedJobs = jobs.filter((j) => j.status === 'FAILED').length
  const lastSync = sources.find((s) => s.last_synced_at)?.last_synced_at

  return (
    <div className="space-y-5">
      <PageHeader
        title={`Overview — ${business?.name || firstName}`}
        description="Unified workspace health, financial position, governed datasets, and pipeline freshness."
        actions={
          <>
            <div className="inline-flex rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-0.5 text-[11px] font-medium">
              {(['7D', '30D', '90D', 'YTD', 'ALL'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setDateRange(r)}
                  className={`px-2.5 py-1 rounded transition-colors ${
                    dateRange === r
                      ? 'bg-[#0095D4] text-white'
                      : 'text-[#718096] hover:text-[#172033] dark:hover:text-white'
                  }`}
                >
                  {r === 'ALL' ? 'All' : r}
                </button>
              ))}
            </div>
            <select
              value={compareMode}
              onChange={(e) => setCompareMode(e.target.value as 'prev' | 'none')}
              aria-label="Comparison period"
              className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2.5 py-1.5 text-xs font-medium text-[#172033] dark:text-slate-200 outline-none"
            >
              <option value="prev">Compare: Previous period</option>
              <option value="none">Compare: None</option>
            </select>
            <button
              type="button"
              onClick={() => setCustomOpen(true)}
              className="inline-flex items-center gap-1 rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2.5 py-1.5 text-xs font-medium text-[#172033] dark:text-slate-200 hover:border-[#0095D4]"
            >
              <AdjustmentsHorizontalIcon className="size-3.5" />
              Customize
            </button>
            <button
              type="button"
              onClick={() => {
                void execQ.refetch()
                void recordsQ.refetch()
                void sourcesQ.refetch()
                void jobsQ.refetch()
              }}
              className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2.5 py-1.5 text-xs font-medium text-[#172033] dark:text-slate-200 hover:border-[#0095D4]"
            >
              Refresh
            </button>
            <button
              type="button"
              onClick={exportOverviewCsv}
              className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2.5 py-1.5 text-xs font-medium text-[#172033] dark:text-slate-200 hover:border-[#0095D4]"
            >
              Export CSV
            </button>
            <Link
              to="/analytics-suite/data"
              className="inline-flex items-center gap-1.5 rounded-md bg-[#0095D4] hover:bg-[#007eb5] text-white px-3 py-1.5 text-xs font-medium transition-colors"
            >
              <ArrowUpTrayIcon className="size-3.5" />
              Import Data
            </Link>
          </>
        }
      />

      {/* Top KPI Row */}
      {sections.kpis && (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard
          label="Net Operating Surplus"
          value={money(exec?.kpis?.net_profit?.current ?? metrics.net, baseCurrency)}
          comparison={
            compareMode === 'prev' && exec?.kpis?.net_profit
              ? `${exec.kpis.net_profit.delta_pct >= 0 ? '+' : ''}${exec.kpis.net_profit.delta_pct}% vs prior · Margin ${exec?.kpis?.operating_margin?.current ?? 0}%`
              : `${dateFilteredRecords.length} validated records`
          }
          status={(exec?.kpis?.net_profit?.current ?? metrics.net) >= 0 ? 'positive' : 'negative'}
        />
        <MetricCard
          label="Total Revenue"
          value={money(exec?.kpis?.total_revenue?.current ?? metrics.revenue, baseCurrency)}
          comparison={
            compareMode === 'prev' && exec?.kpis?.total_revenue
              ? `${exec.kpis.total_revenue.delta_pct >= 0 ? '+' : ''}${exec.kpis.total_revenue.delta_pct}% vs prior (${baseCurrency})`
              : 'Validated inflows'
          }
          status="positive"
        />
        <MetricCard
          label="Total Expenses"
          value={money(exec?.kpis?.total_expenses?.current ?? metrics.expenses, baseCurrency)}
          comparison={
            exec?.budget_summary?.planned_total > 0
              ? `Budget utilization: ${exec.budget_summary.utilization_pct}%`
              : 'Tracked outflows'
          }
          status={exec?.budget_summary?.utilization_pct > 100 ? 'negative' : 'neutral'}
        />
        <MetricCard
          label="Receivables / Payables"
          value={money(exec?.kpis?.outstanding_receivables?.current ?? 0, baseCurrency)}
          comparison={`AP: ${money(exec?.kpis?.outstanding_payables?.current ?? 0, baseCurrency)} · ${activeSources}/${sources.length} sources · ${datasets.length} datasets`}
          status={failedJobs > 0 ? 'negative' : 'positive'}
        />
      </div>
      )}

      {/* Sales & Commercial Governed KPI Strip (shown when order/sales datasets exist) */}
      {(exec?.commercial?.total_orders > 0 || exec?.kpis?.gross_sales?.current > 0) && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <MetricCard
            label="Gross Sales"
            value={money(exec?.kpis?.gross_sales?.current ?? 0, baseCurrency)}
            comparison="Before discounts (active orders)"
          />
          <MetricCard
            label="Net Order Value"
            value={money(exec?.kpis?.net_order_value?.current ?? 0, baseCurrency)}
            comparison="After discounts"
          />
          <MetricCard
            label="Gross Profit"
            value={money(exec?.kpis?.gross_profit?.current ?? 0, baseCurrency)}
            comparison={`Avg order: ${money(exec?.commercial?.avg_order_value ?? 0, baseCurrency)}`}
            status={(exec?.kpis?.gross_profit?.current ?? 0) >= 0 ? 'positive' : 'negative'}
          />
          <MetricCard
            label="Orders & Customers"
            value={(exec?.commercial?.total_orders ?? 0).toLocaleString()}
            comparison={`${exec?.commercial?.total_customers ?? 0} distinct customers`}
          />
        </div>
      )}

      {/* Analytics Diagnostics Bar */}
      {exec?.diagnostics && (
        <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-4 py-2.5 text-[11px]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-3 text-[#718096]">
              <span>Persisted: <strong className="text-[#172033] dark:text-white">{exec.diagnostics.total_persisted_records}</strong></span>
              <span>Window: <strong className="text-[#172033] dark:text-white">{exec.diagnostics.period_records}</strong></span>
              <span>Range: <strong className="text-[#172033] dark:text-white">{exec.diagnostics.date_range?.min || '—'} → {exec.diagnostics.date_range?.max || '—'}</strong></span>
              <span>Currencies: <strong className="text-[#172033] dark:text-white">{(exec.diagnostics.currencies || []).join(', ') || '—'}</strong></span>
            </div>
            <button
              type="button"
              onClick={() => setDiagOpen((o) => !o)}
              className="text-[#0095D4] hover:underline font-medium"
            >
              {diagOpen ? 'Hide Diagnostics' : 'Inspect Lineage & Fields'}
            </button>
          </div>
          {diagOpen && (
            <div className="mt-2 pt-2 border-t border-[#E7ECF2] dark:border-white/10 text-[#718096] space-y-1">
              <div>Record types: <span className="font-mono text-[#172033] dark:text-white">{(exec.diagnostics.record_types || []).join(', ') || 'None'}</span></div>
              <div>Financial fields detected: <span className="font-mono text-[#172033] dark:text-white">{(exec.diagnostics.financial_fields_detected || []).join(', ') || 'None'}</span></div>
              <div>Unmapped generic amount rows: <span className="font-mono">{exec.diagnostics.null_amount_records ?? 0}</span> (resolved via semantic financial fields)</div>
            </div>
          )}
        </div>
      )}

      {/* Business Insights & Management Attention */}
      {sections.insights && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#172033] dark:text-white flex items-center gap-1.5">
                <SparklesIcon className="size-4 text-[#00BFFF]" />
                Business Insights
              </h2>
              <span className="text-[11px] text-[#718096]">Data-supported observations</span>
            </div>
            {(exec?.intelligence_feed || []).filter((i: any) => i.type === 'OBSERVATION').length === 0 ? (
              <p className="text-xs text-[#718096] py-3">No period observations available yet. Import or sync records to generate insights.</p>
            ) : (
              <div className="space-y-2">
                {(exec?.intelligence_feed || [])
                  .filter((i: any) => i.type === 'OBSERVATION')
                  .map((item: any) => (
                    <div key={item.id} className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] p-3 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#172033] dark:text-white">{item.title}</span>
                        <Link to={item.route} className="text-[11px] font-medium text-[#0095D4] hover:underline shrink-0">
                          Explore &rarr;
                        </Link>
                      </div>
                      <p className="text-[11px] text-[#718096]">Evidence: {item.evidence}</p>
                    </div>
                  ))}
              </div>
            )}
          </div>

          <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Management Attention</h2>
              <span className="text-[11px] text-[#718096]">Actionable variances &amp; alerts</span>
            </div>
            {(exec?.intelligence_feed || []).filter((i: any) => i.type === 'RECOMMENDATION').length === 0 ? (
              <p className="text-xs text-[#718096] py-3">No budget overruns, overdue receivables, or failed jobs requiring attention.</p>
            ) : (
              <div className="space-y-2">
                {(exec?.intelligence_feed || [])
                  .filter((i: any) => i.type === 'RECOMMENDATION')
                  .map((item: any) => (
                    <div key={item.id} className="rounded-lg border border-amber-200/70 dark:border-amber-500/30 bg-amber-50/50 dark:bg-amber-500/10 p-3 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#172033] dark:text-white">{item.title}</span>
                        <Link to={item.route} className="text-[11px] font-medium text-[#0095D4] hover:underline shrink-0">
                          Investigate &rarr;
                        </Link>
                      </div>
                      <p className="text-[11px] text-[#718096]">Evidence: {item.evidence}</p>
                      <p className="text-[11px] text-[#172033] dark:text-slate-300">Next step: {item.suggested_action}</p>
                    </div>
                  ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Main Chart + Workspace Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8">
          <ChartContainer
            title="Revenue vs Expenses"
            subtitle={`Monthly rollup in ${baseCurrency} (${dateRange === 'ALL' ? 'all history' : `last ${dateRange}`})`}
            actions={
              <Link to="/analytics-suite/financials" className="text-[11px] font-medium text-[#0095D4] hover:underline">
                Open Financial Ledger &rarr;
              </Link>
            }
          >
            {metrics.chart.length === 0 ? (
              <div className="h-[240px] flex flex-col items-center justify-center rounded-md border border-dashed border-[#E7ECF2] dark:border-white/10 text-center px-4">
                <p className="text-xs font-medium text-[#172033] dark:text-white">No financial records in this window</p>
                <p className="mt-1 text-[11px] text-[#718096]">
                  Upload a CSV/Excel file or sync a connector in Data sources to populate this chart.
                </p>
              </div>
            ) : (
              <div className="h-[240px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={metrics.chart} margin={{ top: 8, right: 12, left: 10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E7ECF2" />
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#718096' }} axisLine={false} tickLine={false} />
                    <YAxis
                      width={56}
                      tick={{ fontSize: 11, fill: '#718096' }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v: number) =>
                        v >= 1_000_000
                          ? `${(v / 1_000_000).toFixed(1)}M`
                          : v >= 1_000
                            ? `${(v / 1_000).toFixed(0)}K`
                            : String(v)
                      }
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#101A2B',
                        border: 'none',
                        borderRadius: '8px',
                        color: '#fff',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="revenue" name="Revenue" fill="#00BFFF" radius={[4, 4, 0, 0]} maxBarSize={26} />
                    <Bar dataKey="expense" name="Expenses" fill="#172033" radius={[4, 4, 0, 0]} maxBarSize={26} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </ChartContainer>
        </div>

        {/* Right Side: Pipeline Freshness, Dashboards & Org */}
        <div className="lg:col-span-4 space-y-4">
          <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Pipeline &amp; Quality Alerts</h2>
              <StatusIndicator
                status={failedJobs > 0 ? 'warning' : 'success'}
                label={failedJobs > 0 ? `${failedJobs} attention` : 'Nominal'}
              />
            </div>
            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between py-1 border-b border-[#E7ECF2] dark:border-white/5">
                <span className="text-[#718096] flex items-center gap-1.5">
                  <CircleStackIcon className="size-3.5 text-[#0095D4]" />
                  Data Freshness
                </span>
                <span className="font-medium">
                  {(exec?.freshness?.last_record_at || lastSync) ? fmtDate(exec?.freshness?.last_record_at || lastSync) : 'Awaiting sync'}
                </span>
              </div>
              <div className="flex items-center justify-between py-1 border-b border-[#E7ECF2] dark:border-white/5">
                <span className="text-[#718096] flex items-center gap-1.5">
                  <BuildingOffice2Icon className="size-3.5 text-[#0095D4]" />
                  Active Branches
                </span>
                <span className="font-medium">{branches.length} branches</span>
              </div>
              <div className="flex items-center justify-between py-1">
                <span className="text-[#718096] flex items-center gap-1.5">
                  <ChartBarSquareIcon className="size-3.5 text-[#0095D4]" />
                  Saved Dashboards
                </span>
                <Link to="/analytics-suite/bi?tab=dashboards" className="font-medium text-[#0095D4] hover:underline">
                  {dashboards.length} dashboards
                </Link>
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-2.5">
            <div className="flex items-center gap-1.5">
              <SparklesIcon className="size-4 text-[#0095D4]" />
              <h2 className="text-sm font-semibold text-[#172033] dark:text-white">AI Decision Intelligence</h2>
            </div>
            <p className="text-[11px] text-[#718096] dark:text-slate-400 leading-relaxed">
              {metrics.revenue > 0
                ? (() => {
                    const totalRecs = exec?.counts?.records ?? dateFilteredRecords.length
                    const gp = Number(exec?.kpis?.gross_profit?.current ?? 0)
                    if (metrics.expenses === 0 && gp > 0) {
                      const gm = ((gp / metrics.revenue) * 100).toFixed(1)
                      return `Gross margin is ${gm}% across ${totalRecs.toLocaleString()} records. Ask the AI Analyst for product, region, or channel breakdowns.`
                    }
                    return `Net margin is ${((metrics.net / metrics.revenue) * 100).toFixed(1)}% across ${totalRecs.toLocaleString()} records. Ask the AI Analyst for variance explanations or SQL breakdowns.`
                  })()
                : 'Connect a data source or import a CSV to unlock semantic AI queries, anomaly detection, and cash-flow forecasts.'}
            </p>
            <div className="flex items-center gap-2 pt-1">
              <Link
                to="/analytics-suite/ai-analyst"
                className="rounded-md bg-[#172033] dark:bg-white text-white dark:text-[#172033] px-3 py-1.5 text-[11px] font-medium"
              >
                Open AI Analyst
              </Link>
              <Link
                to="/analytics-suite/organization"
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 px-3 py-1.5 text-[11px] font-medium text-[#172033] dark:text-slate-200 hover:bg-[#F7F9FC] dark:hover:bg-white/5"
              >
                Org &amp; RBAC
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* Commercial Segments Breakdown */}
      {sections.commercial_segments && (exec?.top_categories?.length ?? 0) > 0 && (
        <ChartContainer
          title="Commercial Performance — Top Revenue Segments"
          subtitle={`Share of period revenue in ${baseCurrency}`}
          actions={
            <Link to="/analytics-suite/commercial" className="text-[11px] font-medium text-[#0095D4] hover:underline">
              Open Commercial Intelligence &rarr;
            </Link>
          }
        >
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
            {exec.top_categories.map((c: any) => (
              <div key={c.category} className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] p-3">
                <p className="truncate font-medium text-[#718096]">{c.category}</p>
                <p className="mt-1 font-semibold text-[#172033] dark:text-white tabular-nums">{money(c.amount, baseCurrency)}</p>
                <p className="text-[11px] text-[#0095D4]">{c.share_pct}% share</p>
              </div>
            ))}
          </div>
        </ChartContainer>
      )}

      {/* Central Dataset Field Explorer */}
      <DatasetFieldExplorer />

      {/* Recent Ingested Records */}
      {sections.recent_records && (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Recent Ingested Records</h2>
          <div className="flex items-center gap-2">
            <div className="relative">
              <MagnifyingGlassIcon className="size-3.5 text-[#718096] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter category or description..."
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] pl-8 pr-3 py-1.5 text-xs outline-none focus:border-[#0095D4]"
              />
            </div>
            <select
              value={displayMeasure}
              onChange={(e) => setDisplayMeasure(e.target.value as any)}
              className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2.5 py-1.5 text-xs outline-none"
            >
              <option value="auto">Measure: Auto</option>
              <option value="recognized_revenue">Recognized Revenue</option>
              <option value="net_order_value">Net Order Value</option>
              <option value="gross_sales">Gross Sales</option>
              <option value="gross_profit">Gross Profit</option>
              <option value="amount">Primary Amount</option>
            </select>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2.5 py-1.5 text-xs outline-none"
            >
              <option value="ALL">All Types</option>
              <option value="ORDER">Order</option>
              <option value="REVENUE">Revenue</option>
              <option value="EXPENSE">Expense</option>
              <option value="TRANSACTION">Transaction</option>
              <option value="INVOICE">Invoice</option>
            </select>
          </div>
        </div>

        <DataTable
          columns={[
            { key: 'date', label: 'Occurred' },
            { key: 'type', label: 'Type' },
            { key: 'category', label: 'Category' },
            { key: 'description', label: 'Description' },
            { key: 'amount', label: 'Value', align: 'right' },
            { key: 'status', label: 'Validation', align: 'right' },
          ]}
          rows={filteredRows.map((r: any) => {
            const p = (r.normalized_payload as Record<string, unknown>) || {}
            const pickNum = (k: string): number | null => {
              const v = p[k]
              if (v === undefined || v === null || v === '') return null
              const n = Number(String(v).replace(/,/g, ''))
              return Number.isNaN(n) ? null : n
            }
            let resolvedVal: number | null = null
            if (displayMeasure === 'amount') {
              resolvedVal = r.amount !== null && r.amount !== undefined ? Number(r.amount) : null
            } else if (displayMeasure === 'gross_sales') {
              resolvedVal = pickNum('gross_sales') ?? pickNum('gross_sales_kes')
            } else if (displayMeasure !== 'auto') {
              resolvedVal = pickNum(displayMeasure)
            } else {
              resolvedVal =
                (r.amount !== null && r.amount !== undefined ? Number(r.amount) : null) ??
                pickNum('recognized_revenue') ??
                pickNum('net_order_value') ??
                pickNum('gross_sales') ??
                pickNum('gross_sales_kes') ??
                pickNum('gross_profit')
            }
            return {
              date: <span className="text-[11px] text-[#718096]">{fmtDate(r.occurred_at)}</span>,
              type: (
                <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#F7F9FC] dark:bg-white/5 border border-[#E7ECF2] dark:border-white/10">
                  {r.record_type}
                </span>
              ),
              category: <span className="font-medium">{r.category || '—'}</span>,
              description: <span className="text-[#718096] truncate max-w-[240px] block">{r.description || '—'}</span>,
              amount: (
                <span className="font-semibold tabular-nums">
                  {resolvedVal !== null ? money(resolvedVal, r.currency || baseCurrency) : 'Unmapped'}
                </span>
              ),
              status: (
                <StatusIndicator
                  status={r.validation_status === 'VALID' ? 'success' : 'warning'}
                  label={r.validation_status}
                />
              ),
            }
          })}
          emptyTitle="No ingested records found"
          emptyDescription="Go to Data sources to upload CSV/Excel files or sync a connector."
        />
      </div>
      )}

      <ConfigurationDrawer
        open={customOpen}
        title="Customize Executive Overview"
        onClose={() => setCustomOpen(false)}
      >
        <div className="space-y-4 text-xs">
          <p className="text-[#718096]">
            Personalize which sections appear on your Executive Overview. Preferences are saved locally for this browser.
          </p>
          <div className="space-y-2">
            {(
              [
                ['kpis', 'Executive KPI Cards'],
                ['insights', 'Business Insights & Management Attention'],
                ['financial_chart', 'Revenue vs Expenses & Operational Health'],
                ['commercial_segments', 'Commercial Top Revenue Segments'],
                ['recent_records', 'Recent Ingested Records Table'],
              ] as const
            ).map(([key, label]) => (
              <label
                key={key}
                className="flex items-center justify-between rounded-md border border-[#E7ECF2] dark:border-white/10 px-3 py-2 cursor-pointer"
              >
                <span className="font-medium text-[#172033] dark:text-white">{label}</span>
                <input
                  type="checkbox"
                  checked={sections[key]}
                  onChange={() => setSections((prev) => ({ ...prev, [key]: !prev[key] }))}
                />
              </label>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setSections(DEFAULT_SECTIONS)}
            className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 py-2 font-medium hover:border-[#0095D4]"
          >
            Reset Default Layout
          </button>
        </div>
      </ConfigurationDrawer>
    </div>
  )
}
