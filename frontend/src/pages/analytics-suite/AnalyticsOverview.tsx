import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import {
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
} from '@/components/analytics/AnalyticsUI'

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

export default function AnalyticsOverview() {
  const { me } = useAuth()
  const { business } = useBusiness()
  const [dateRange, setDateRange] = useState<'7D' | '30D' | '90D' | 'ALL'>('30D')
  const [typeFilter, setTypeFilter] = useState('ALL')
  const [search, setSearch] = useState('')

  const baseCurrency = business?.currency ?? 'KES'
  const firstName = (me?.user.full_name || 'Partner').split(' ')[0]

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

  const dateFilteredRecords = useMemo(() => {
    if (dateRange === 'ALL') return records
    const days = dateRange === '7D' ? 7 : dateRange === '30D' ? 30 : 90
    const cutoff = Date.now() - days * 24 * 60 * 60 * 1000
    return records.filter((r) => new Date(r.occurred_at).getTime() >= cutoff)
  }, [records, dateRange])

  const metrics = useMemo(() => {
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
  }, [dateFilteredRecords])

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
              {(['7D', '30D', '90D', 'ALL'] as const).map((r) => (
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
            <Link
              to="/analytics-suite/ingestion"
              className="inline-flex items-center gap-1.5 rounded-md bg-[#0095D4] hover:bg-[#007eb5] text-white px-3 py-1.5 text-xs font-medium transition-colors"
            >
              <ArrowUpTrayIcon className="size-3.5" />
              Import Data
            </Link>
          </>
        }
      />

      {/* Top KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard
          label="Net Cash Position"
          value={money(metrics.net, baseCurrency)}
          comparison={`${dateFilteredRecords.length} validated records`}
          status={metrics.net >= 0 ? 'positive' : 'negative'}
        />
        <MetricCard
          label="Total Revenue"
          value={money(metrics.revenue, baseCurrency)}
          comparison="Validated inflows"
          status="positive"
        />
        <MetricCard
          label="Total Expenses"
          value={money(metrics.expenses, baseCurrency)}
          comparison="Tracked outflows"
          status="neutral"
        />
        <MetricCard
          label="Data Platform Health"
          value={`${activeSources}/${sources.length} sources`}
          comparison={
            failedJobs > 0
              ? `${failedJobs} failed job(s) · ${datasets.length} datasets`
              : `${datasets.length} governed datasets · Healthy`
          }
          status={failedJobs > 0 ? 'negative' : 'positive'}
        />
      </div>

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
                  <BarChart data={metrics.chart} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E7ECF2" />
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#718096' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#718096' }} axisLine={false} tickLine={false} />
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
                <span className="font-medium">{lastSync ? fmtDate(lastSync) : 'Awaiting sync'}</span>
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
                ? `Net margin is ${(((metrics.net) / metrics.revenue) * 100).toFixed(1)}% across ${dateFilteredRecords.length} records. Ask the AI Analyst for variance explanations or SQL breakdowns.`
                : 'Connect a data source or import a CSV to unlock semantic AI queries, anomaly detection, and cash-flow forecasts.'}
            </p>
            <div className="flex items-center gap-2 pt-1">
              <Link
                to="/analytics-suite/forecast-ai"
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

      {/* Recent Ingested Records */}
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
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2.5 py-1.5 text-xs outline-none"
            >
              <option value="ALL">All Types</option>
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
            { key: 'amount', label: 'Amount', align: 'right' },
            { key: 'status', label: 'Validation', align: 'right' },
          ]}
          rows={filteredRows.map((r) => ({
            date: <span className="text-[11px] text-[#718096]">{fmtDate(r.occurred_at)}</span>,
            type: (
              <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#F7F9FC] dark:bg-white/5 border border-[#E7ECF2] dark:border-white/10">
                {r.record_type}
              </span>
            ),
            category: <span className="font-medium">{r.category || '—'}</span>,
            description: <span className="text-[#718096] truncate max-w-[240px] block">{r.description || '—'}</span>,
            amount: <span className="font-semibold tabular-nums">{money(Number(r.amount) || 0, r.currency || baseCurrency)}</span>,
            status: (
              <StatusIndicator
                status={r.validation_status === 'VALID' ? 'success' : 'warning'}
                label={r.validation_status}
              />
            ),
          }))}
          emptyTitle="No ingested records found"
          emptyDescription="Go to Data sources to upload CSV/Excel files or sync a connector."
        />
      </div>
    </div>
  )
}
