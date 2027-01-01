import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts'
import {
  ArrowDownTrayIcon,
  ArrowPathIcon,
  ExclamationTriangleIcon,
  FunnelIcon,
  GlobeAltIcon,
  ShoppingBagIcon,
  SparklesIcon,
  UserGroupIcon,
} from '@heroicons/react/24/outline'
import { api } from '@/lib/api'
import { fmtDate } from '@/lib/format'
import ReportsWorkspace from '@/features/analytics/ReportsWorkspace'
import {
  PageHeader,
  MetricCard,
  ChartContainer,
  DataTable,
  StatusIndicator,
} from '@/components/analytics/AnalyticsUI'

type CommTab =
  | 'overview'
  | 'sales'
  | 'customers'
  | 'segments'
  | 'products'
  | 'marketing'
  | 'channels'
  | 'funnel'
  | 'retention'
  | 'churn'
  | 'geography'
  | 'sales-team'
  | 'reports'

const COMM_TABS: Array<{ id: CommTab; label: string; path: string }> = [
  { id: 'overview', label: 'Overview', path: '/analytics-suite/commercial' },
  { id: 'sales', label: 'Sales', path: '/analytics-suite/commercial/sales' },
  { id: 'customers', label: 'Customers', path: '/analytics-suite/commercial/customers' },
  { id: 'segments', label: 'Segments', path: '/analytics-suite/commercial/segments' },
  { id: 'products', label: 'Products', path: '/analytics-suite/commercial/products' },
  { id: 'marketing', label: 'Marketing', path: '/analytics-suite/commercial/marketing' },
  { id: 'channels', label: 'Channels', path: '/analytics-suite/commercial/channels' },
  { id: 'funnel', label: 'Funnel', path: '/analytics-suite/commercial/funnel' },
  { id: 'retention', label: 'Retention', path: '/analytics-suite/commercial/retention' },
  { id: 'churn', label: 'Churn', path: '/analytics-suite/commercial/churn' },
  { id: 'geography', label: 'Geography', path: '/analytics-suite/commercial/geography' },
  { id: 'sales-team', label: 'Sales Team', path: '/analytics-suite/commercial/sales-team' },
  { id: 'reports', label: 'Reports', path: '/analytics-suite/commercial/reports' },
]

function commTabFromPath(pathname: string): CommTab {
  if (pathname.endsWith('/sales')) return 'sales'
  if (pathname.endsWith('/customers')) return 'customers'
  if (pathname.endsWith('/segments')) return 'segments'
  if (pathname.endsWith('/products')) return 'products'
  if (pathname.endsWith('/marketing')) return 'marketing'
  if (pathname.endsWith('/channels')) return 'channels'
  if (pathname.endsWith('/funnel')) return 'funnel'
  if (pathname.endsWith('/retention')) return 'retention'
  if (pathname.endsWith('/churn')) return 'churn'
  if (pathname.endsWith('/geography')) return 'geography'
  if (pathname.endsWith('/sales-team')) return 'sales-team'
  if (pathname.endsWith('/reports')) return 'reports'
  return 'overview'
}

const CHART_COLORS = ['#00BFFF', '#0095D4', '#02CCFE', '#172033', '#10B981', '#F59E0B', '#6366F1']

function UnavailableCapabilityNotice({
  title,
  description,
  availableContext,
}: {
  title: string
  description: string
  availableContext?: string
}) {
  return (
    <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-2.5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <ExclamationTriangleIcon className="size-4 text-amber-500 shrink-0" />
          <h3 className="text-sm font-semibold text-[#172033] dark:text-white">{title}</h3>
        </div>
        <StatusIndicator status="warning" label="Backend Source Required" />
      </div>
      <p className="text-xs text-[#718096] leading-relaxed">{description}</p>
      {availableContext && (
        <p className="text-[11px] text-[#0095D4] font-medium">{availableContext}</p>
      )}
    </div>
  )
}

function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const escape = (v: string | number) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export default function CommercialIntelligencePage() {
  const loc = useLocation()
  const navigate = useNavigate()
  const [tab, setTab] = useState<CommTab>(() => commTabFromPath(loc.pathname))
  const [days, setDays] = useState(0)
  const [comparison, setComparison] = useState<'PREV_PERIOD' | 'PREV_YEAR'>('PREV_PERIOD')
  const [searchTerm, setSearchTerm] = useState('')

  useEffect(() => {
    setTab(commTabFromPath(loc.pathname))
  }, [loc.pathname])

  const salesQ = useQuery({
    queryKey: ['comm-sales', days],
    queryFn: () => api.get<any>('/commercial/sales', { days }),
  })
  const expQ = useQuery({
    queryKey: ['comm-exp', days],
    queryFn: () => api.get<any>('/commercial/expenses', { days }),
  })
  const stmtsQ = useQuery({
    queryKey: ['comm-fin-stmts'],
    queryFn: () => api.get<any>('/finance/statements'),
  })
  const advQ = useQuery({
    queryKey: ['comm-adv-summary'],
    queryFn: () => api.get<any>('/analytics-bi/advanced/summary'),
  })
  const marketingQ = useQuery({
    queryKey: ['comm-marketing', days],
    queryFn: () => api.get<any>('/commercial/marketing', { days }),
    enabled: tab === 'marketing',
  })
  const churnQ = useQuery({
    queryKey: ['comm-churn', days],
    queryFn: () => api.get<any>('/commercial/churn', { days }),
    enabled: tab === 'churn',
  })
  const salesTeamQ = useQuery({
    queryKey: ['comm-sales-team', days],
    queryFn: () => api.get<any>('/commercial/sales-team', { days }),
    enabled: tab === 'sales-team',
  })
  const recsQ = useQuery({
    queryKey: ['comm-ingested-records'],
    queryFn: () => api.get<{ items: any[] }>('/ingestion/records', { limit: 200 }),
    enabled:
      tab === 'customers' ||
      tab === 'sales' ||
      tab === 'products' ||
      tab === 'sales-team',
  })

  const sales = salesQ.data
  const exp = expQ.data
  const stmts = stmtsQ.data
  const adv = advQ.data

  const totalSales = Number(sales?.total_sales ?? 0)
  const prevSales = Number(sales?.previous_period_sales ?? 0)
  const totalExpenses = Number(exp?.total_expenses ?? 0)
  const grossProfit = totalSales - totalExpenses
  const grossMarginPct = totalSales > 0 ? Math.round((grossProfit / totalSales) * 1000) / 10 : 0
  const anomalies = exp?.anomalies || []
  const byCategory: Array<{ category: string; amount: number }> = sales?.by_category || []
  const byChannel: Array<{ channel: string; amount: number }> = sales?.by_channel || []
  const byBranch: Array<{ branch: string; amount: number }> = sales?.by_branch || []
  const monthlyTrend: Array<{ period: string; amount: number }> = sales?.monthly_trend || []
  const funnel: Array<{ stage: string; count: number; conversion_pct: number }> = adv?.funnel || []
  const segments: Array<{ segment: string; revenue: number; share_pct: number }> = adv?.segments || []
  const cohorts: Array<{ cohort: string; records: number; retention_pct: number }> = adv?.cohorts || []

  const topCategory = byCategory[0]
  const topChannel = byChannel[0]

  const revenueRecords = useMemo(() => {
    const items = recsQ.data?.items || []
    return items.filter((r) => {
      const matchesType = ['REVENUE', 'INVOICE', 'TRANSACTION', 'SALE', 'ORDER'].includes(
        String(r.record_type || '').toUpperCase()
      )
      if (!matchesType) return false
      if (!searchTerm.trim()) return true
      const q = searchTerm.toLowerCase()
      return (
        String(r.category || '').toLowerCase().includes(q) ||
        String(r.record_type || '').toLowerCase().includes(q) ||
        JSON.stringify(r.normalized_payload || {}).toLowerCase().includes(q)
      )
    })
  }, [recsQ.data?.items, searchTerm])

  const customerAggregates = useMemo(() => {
    const map = new Map<string, { name: string; orders: number; revenue: number; lastSeen: string }>()
    for (const r of revenueRecords) {
      const payload = r.normalized_payload || {}
      const cust =
        payload.customer_name ||
        payload.customer ||
        payload.customer_id ||
        payload.client ||
        payload.customer_email ||
        null
      if (!cust) continue
      const key = String(cust)
      const curr = map.get(key) || { name: key, orders: 0, revenue: 0, lastSeen: r.occurred_at || '' }
      curr.orders += 1
      const revVal = Number(
        r.amount ?? payload.recognized_revenue ?? payload.net_order_value ?? payload.gross_sales_kes ?? payload.gross_sales ?? 0
      )
      curr.revenue += Number.isNaN(revVal) ? 0 : revVal
      if (r.occurred_at && r.occurred_at > curr.lastSeen) curr.lastSeen = r.occurred_at
      map.set(key, curr)
    }
    return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue)
  }, [revenueRecords])

  const repAggregates = useMemo(() => {
    const map = new Map<string, { rep: string; deals: number; revenue: number }>()
    for (const r of revenueRecords) {
      const payload = r.normalized_payload || {}
      const rep = payload.sales_rep || payload.rep || payload.owner || payload.agent || null
      if (!rep) continue
      const key = String(rep)
      const curr = map.get(key) || { rep: key, deals: 0, revenue: 0 }
      curr.deals += 1
      const revVal = Number(
        r.amount ?? payload.recognized_revenue ?? payload.net_order_value ?? payload.gross_sales_kes ?? payload.gross_sales ?? 0
      )
      curr.revenue += Number.isNaN(revVal) ? 0 : revVal
      map.set(key, curr)
    }
    return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue)
  }, [revenueRecords])

  const refreshAll = () => {
    salesQ.refetch()
    expQ.refetch()
    stmtsQ.refetch()
    advQ.refetch()
    if (recsQ.isFetched) recsQ.refetch()
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Commercial Intelligence"
        description="Sales performance, channel attribution, customer cohorts, conversion funnels, and commercial reporting."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={comparison}
              onChange={(e) => setComparison(e.target.value as 'PREV_PERIOD' | 'PREV_YEAR')}
              className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2.5 py-1.5 text-xs font-medium outline-none"
            >
              <option value="PREV_PERIOD">vs Previous Period</option>
              <option value="PREV_YEAR">vs Previous Year</option>
            </select>
            <select
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
              className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-3 py-1.5 text-xs font-medium outline-none"
            >
              <option value={30}>Last 30 days</option>
              <option value={90}>Last 90 days</option>
              <option value={180}>Last 180 days</option>
              <option value={365}>Last 365 days</option>
            </select>
            <button
              type="button"
              onClick={refreshAll}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2.5 py-1.5 text-xs font-medium text-[#172033] dark:text-white hover:bg-[#F7F9FC] dark:hover:bg-white/5"
            >
              <ArrowPathIcon className={`size-3.5 ${salesQ.isFetching ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        }
      />

      {/* Route-synced Commercial Sub-Navigation */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-[#E7ECF2] dark:border-white/10 pb-2">
        {COMM_TABS.map((t) => {
          const active = tab === t.id
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id)
                navigate(t.path)
              }}
              className={`shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? 'bg-[#00BFFF]/15 text-[#0095D4] dark:text-[#02CCFE]'
                  : 'text-[#718096] hover:text-[#172033] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/5'
              }`}
            >
              {t.label}
            </button>
          )
        })}
      </div>

      {/* 1. OVERVIEW */}
      {tab === 'overview' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <MetricCard
              label={`Total Revenue (${days}d)`}
              value={totalSales.toLocaleString()}
              comparison={`${(sales?.growth_pct ?? 0) >= 0 ? '+' : ''}${sales?.growth_pct ?? 0}% ${comparison === 'PREV_YEAR' ? 'YoY' : 'vs prior'}`}
              status={(sales?.growth_pct ?? 0) >= 0 ? 'positive' : 'negative'}
            />
            <MetricCard
              label="Gross Profit & Margin"
              value={grossProfit.toLocaleString()}
              comparison={`${grossMarginPct}% gross margin`}
              status={grossProfit >= 0 ? 'positive' : 'negative'}
            />
            <MetricCard
              label="Sales Volume & Avg Ticket"
              value={sales?.transaction_count ?? 0}
              comparison={`Avg ticket ${(sales?.average_ticket ?? 0).toLocaleString()}`}
            />
            <MetricCard
              label="Open Receivables & Anomalies"
              value={Number(stmts?.ratios?.open_receivables ?? 0).toLocaleString()}
              comparison={`${anomalies.length} expense anomalies`}
              status={anomalies.length > 0 ? 'negative' : 'positive'}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <ChartContainer title="Monthly Revenue Trend" subtitle={`Observed commercial trajectory (${days}d window)`}>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={monthlyTrend}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                    <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#718096' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#718096' }} />
                    <Tooltip />
                    <Area
                      type="monotone"
                      dataKey="amount"
                      name="Revenue"
                      stroke="#00BFFF"
                      fill="#00BFFF"
                      fillOpacity={0.18}
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </ChartContainer>

            <ChartContainer title="Revenue by Category & Product Line" subtitle={`Sales distribution over last ${days} days`}>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={byCategory}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                    <XAxis dataKey="category" tick={{ fontSize: 11, fill: '#718096' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#718096' }} />
                    <Tooltip />
                    <Bar dataKey="amount" name="Revenue" fill="#00BFFF" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartContainer>
          </div>

          <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold flex items-center gap-1.5 text-[#172033] dark:text-white">
                <SparklesIcon className="size-4 text-[#0095D4]" /> Commercial Intelligence Insights
              </h2>
              <StatusIndicator status="neutral" label="Observed Facts vs Recommendations" />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] p-3 space-y-1">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#0095D4]">Observed Fact</span>
                <p className="text-[#172033] dark:text-white font-medium">
                  {topCategory
                    ? `Top-performing revenue category is "${topCategory.category}" at ${Number(topCategory.amount).toLocaleString()}, with an overall gross margin of ${grossMarginPct}%.`
                    : `Tracked ${sales?.transaction_count ?? 0} revenue transactions and ${exp?.expense_count ?? 0} expense records over the last ${days} days.`}
                </p>
              </div>
              <div className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] p-3 space-y-1">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-amber-600">Actionable Recommendation</span>
                <p className="text-[#172033] dark:text-white font-medium">
                  {anomalies.length > 0
                    ? `${anomalies.length} expense outlier(s) detected. Review flagged categories below to protect gross margin.`
                    : topChannel
                      ? `Top revenue channel is "${topChannel.channel}" (${Number(topChannel.amount).toLocaleString()}). Compare channel efficiency in the Channels tab.`
                      : 'Connect sales and storefront data sources to surface channel and category recommendations.'}
                </p>
              </div>
            </div>
          </div>

          {anomalies.length > 0 && (
            <div className="space-y-2.5">
              <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Flagged Expense Anomalies</h2>
              <DataTable
                columns={[
                  { key: 'category', label: 'Category' },
                  { key: 'reason', label: 'Reason' },
                  { key: 'amount', label: 'Amount', align: 'right' },
                  { key: 'status', label: 'Severity', align: 'right' },
                ]}
                rows={anomalies.map((a: any) => ({
                  category: <span className="font-medium">{a.category || 'Expense'}</span>,
                  reason: <span className="text-[#718096]">{a.reason || 'Statistical outlier'}</span>,
                  amount: <span className="font-semibold tabular-nums">{Number(a.amount || 0).toLocaleString()}</span>,
                  status: <StatusIndicator status="warning" label="Review" />,
                }))}
              />
            </div>
          )}
        </div>
      )}

      {/* 2. SALES INTELLIGENCE */}
      {tab === 'sales' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <MetricCard
              label={`Current Period Sales (${days}d)`}
              value={totalSales.toLocaleString()}
              comparison={`${(sales?.growth_pct ?? 0) >= 0 ? '+' : ''}${sales?.growth_pct ?? 0}% vs prior`}
              status={(sales?.growth_pct ?? 0) >= 0 ? 'positive' : 'negative'}
            />
            <MetricCard label="Prior Period Sales" value={prevSales.toLocaleString()} comparison={`Preceding ${days}d window`} />
            <MetricCard label="Transaction Count" value={sales?.transaction_count ?? 0} comparison="Validated revenue & orders" />
            <MetricCard label="Average Order / Ticket" value={(sales?.average_ticket ?? 0).toLocaleString()} comparison="Per transaction average" />
          </div>

          <ChartContainer
            title="Sales Trend by Period"
            subtitle="Monthly aggregated revenue from validated records and storefront orders"
            actions={
              <button
                type="button"
                onClick={() =>
                  downloadCsv(
                    `sales-trend-${days}d.csv`,
                    ['Period', 'Amount'],
                    monthlyTrend.map((m) => [m.period, m.amount])
                  )
                }
                className="inline-flex items-center gap-1 rounded-md border border-[#E7ECF2] dark:border-white/10 px-2.5 py-1 text-[11px] font-medium hover:bg-[#F7F9FC] dark:hover:bg-white/5"
              >
                <ArrowDownTrayIcon className="size-3.5" /> Export CSV
              </button>
            }
          >
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlyTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                  <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#718096' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#718096' }} />
                  <Tooltip />
                  <Bar dataKey="amount" name="Revenue" fill="#0095D4" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartContainer>

          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Recent Revenue Transactions</h2>
              <input
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search category or payload..."
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-3 py-1.5 text-xs outline-none w-56"
              />
            </div>
            <DataTable
              columns={[
                { key: 'date', label: 'Occurred At' },
                { key: 'type', label: 'Type' },
                { key: 'category', label: 'Category' },
                { key: 'status', label: 'Validation' },
                { key: 'amount', label: 'Amount', align: 'right' },
              ]}
              rows={revenueRecords.slice(0, 25).map((r) => ({
                date: <span className="text-[#718096]">{r.occurred_at ? fmtDate(r.occurred_at) : '—'}</span>,
                type: <span className="font-mono text-[11px]">{r.record_type}</span>,
                category: <span className="font-medium">{r.category || 'General'}</span>,
                status: (
                  <StatusIndicator
                    status={r.validation_status === 'VALID' ? 'success' : 'warning'}
                    label={r.validation_status || 'UNKNOWN'}
                  />
                ),
                amount: <span className="font-semibold tabular-nums">{Number(r.amount || 0).toLocaleString()}</span>,
              }))}
              emptyTitle="No revenue records found in the current workspace."
            />
          </div>
        </div>
      )}

      {/* 3. CUSTOMERS */}
      {tab === 'customers' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <MetricCard
              label="Identified Customers (Ingested)"
              value={customerAggregates.length}
              comparison="Derived from normalized_payload"
            />
            <MetricCard
              label="Cohort Periods Tracked"
              value={cohorts.length}
              comparison="Monthly activity cohorts"
            />
            <MetricCard
              label="Avg Order Value"
              value={(sales?.average_ticket ?? 0).toLocaleString()}
              comparison={`Across ${sales?.transaction_count ?? 0} transactions`}
            />
            <MetricCard
              label="Repeat-Cohort Retention"
              value={cohorts.length > 0 ? `${cohorts[cohorts.length - 1].retention_pct}%` : '—'}
              comparison="Latest cohort vs baseline"
            />
          </div>

          {customerAggregates.length > 0 ? (
            <DataTable
              columns={[
                { key: 'name', label: 'Customer' },
                { key: 'orders', label: 'Transactions', align: 'right' },
                { key: 'revenue', label: 'Total Spend', align: 'right' },
                { key: 'lastSeen', label: 'Last Activity', align: 'right' },
              ]}
              rows={customerAggregates.slice(0, 30).map((c) => ({
                name: <span className="font-medium">{c.name}</span>,
                orders: <span className="tabular-nums">{c.orders}</span>,
                revenue: <span className="font-semibold tabular-nums">{c.revenue.toLocaleString()}</span>,
                lastSeen: <span className="text-[#718096]">{c.lastSeen ? fmtDate(c.lastSeen) : '—'}</span>,
              }))}
            />
          ) : (
            <UnavailableCapabilityNotice
              title="Customer-Level CRM Profiles Not Yet Connected"
              description="Ingested revenue records in this workspace do not include customer identifiers (customer_name or customer_email) in normalized_payload, and no dedicated CRM customer table endpoint is exposed yet."
              availableContext="Cohort activity counts are still tracked in the Retention tab via /analytics-bi/advanced/summary."
            />
          )}
        </div>
      )}

      {/* 4. SEGMENTS */}
      {tab === 'segments' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <ChartContainer title="Revenue Segments" subtitle="Share of validated revenue by category segment">
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={segments}
                      dataKey="revenue"
                      nameKey="segment"
                      cx="50%"
                      cy="50%"
                      innerRadius={55}
                      outerRadius={90}
                      paddingAngle={2}
                    >
                      {segments.map((_, idx) => (
                        <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </ChartContainer>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Segment Breakdown</h2>
                <button
                  type="button"
                  onClick={() =>
                    downloadCsv(
                      'commercial-segments.csv',
                      ['Segment', 'Revenue', 'Share %'],
                      segments.map((s) => [s.segment, s.revenue, s.share_pct])
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-md border border-[#E7ECF2] dark:border-white/10 px-2.5 py-1 text-[11px] font-medium hover:bg-[#F7F9FC] dark:hover:bg-white/5"
                >
                  <ArrowDownTrayIcon className="size-3.5" /> Export CSV
                </button>
              </div>
              <DataTable
                columns={[
                  { key: 'segment', label: 'Segment' },
                  { key: 'revenue', label: 'Revenue', align: 'right' },
                  { key: 'share', label: 'Share', align: 'right' },
                ]}
                rows={segments.map((s) => ({
                  segment: <span className="font-medium">{s.segment}</span>,
                  revenue: <span className="font-semibold tabular-nums">{Number(s.revenue || 0).toLocaleString()}</span>,
                  share: <span className="tabular-nums text-[#0095D4]">{s.share_pct}%</span>,
                }))}
                emptyTitle="No revenue segments available yet."
              />
            </div>
          </div>
        </div>
      )}

      {/* 5. PRODUCTS */}
      {tab === 'products' && (
        <div className="space-y-5">
          <ChartContainer
            title="Product Line & Category Performance"
            subtitle={`Top revenue-generating categories over the last ${days} days`}
            actions={
              <button
                type="button"
                onClick={() =>
                  downloadCsv(
                    `product-categories-${days}d.csv`,
                    ['Category', 'Revenue'],
                    byCategory.map((c) => [c.category, c.amount])
                  )
                }
                className="inline-flex items-center gap-1 rounded-md border border-[#E7ECF2] dark:border-white/10 px-2.5 py-1 text-[11px] font-medium hover:bg-[#F7F9FC] dark:hover:bg-white/5"
              >
                <ArrowDownTrayIcon className="size-3.5" /> Export CSV
              </button>
            }
          >
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={byCategory} layout="vertical" margin={{ left: 24 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" horizontal={false} />
                  <XAxis type="number" tick={{ fontSize: 11, fill: '#718096' }} />
                  <YAxis type="category" dataKey="category" width={120} tick={{ fontSize: 11, fill: '#718096' }} />
                  <Tooltip />
                  <Bar dataKey="amount" name="Revenue" fill="#00BFFF" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartContainer>

          <DataTable
            columns={[
              { key: 'category', label: 'Product Line / Category' },
              { key: 'revenue', label: 'Revenue', align: 'right' },
              { key: 'share', label: 'Revenue Share', align: 'right' },
            ]}
            rows={byCategory.map((c) => ({
              category: (
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <ShoppingBagIcon className="size-3.5 text-[#0095D4]" /> {c.category}
                </span>
              ),
              revenue: <span className="font-semibold tabular-nums">{Number(c.amount || 0).toLocaleString()}</span>,
              share: (
                <span className="tabular-nums text-[#718096]">
                  {totalSales > 0 ? `${Math.round((Number(c.amount) / totalSales) * 1000) / 10}%` : '0%'}
                </span>
              ),
            }))}
            emptyTitle="No product or category revenue recorded for this window."
          />
        </div>
      )}

      {/* 6. MARKETING */}
      {tab === 'marketing' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <MetricCard
              label="Marketing Spend"
              value={(marketingQ.data?.summary?.total_spend ?? 0).toLocaleString()}
              comparison={`${marketingQ.data?.summary?.campaigns_count ?? 0} tracked campaigns`}
            />
            <MetricCard
              label="Attributed Revenue"
              value={(marketingQ.data?.summary?.attributed_revenue ?? 0).toLocaleString()}
              comparison={`${marketingQ.data?.summary?.conversions ?? 0} conversions`}
            />
            <MetricCard
              label="Blended ROAS"
              value={marketingQ.data?.summary?.roas != null ? `${marketingQ.data.summary.roas}x` : 'N/A'}
              comparison={marketingQ.data?.summary?.ctr_pct != null ? `CTR: ${marketingQ.data.summary.ctr_pct}%` : 'Awaiting ad spend/clicks'}
            />
            <MetricCard
              label="Customer Acquisition Cost"
              value={marketingQ.data?.summary?.cac != null ? marketingQ.data.summary.cac.toLocaleString() : 'N/A'}
              comparison="Spend / unique customers"
            />
          </div>

          <DataTable
            columns={[
              { key: 'campaign', label: 'Campaign' },
              { key: 'channel', label: 'Channel / Source' },
              { key: 'spend', label: 'Spend', align: 'right' },
              { key: 'impressions', label: 'Impressions', align: 'right' },
              { key: 'clicks', label: 'Clicks', align: 'right' },
              { key: 'revenue', label: 'Revenue', align: 'right' },
              { key: 'roas', label: 'ROAS', align: 'right' },
            ]}
            rows={(marketingQ.data?.campaigns || []).map((c: any) => ({
              campaign: <span className="font-medium">{c.campaign}</span>,
              channel: <span className="text-[#718096]">{c.channel}</span>,
              spend: <span className="tabular-nums">{Number(c.spend || 0).toLocaleString()}</span>,
              impressions: <span className="tabular-nums">{Number(c.impressions || 0).toLocaleString()}</span>,
              clicks: <span className="tabular-nums">{Number(c.clicks || 0).toLocaleString()}</span>,
              revenue: <span className="font-semibold tabular-nums">{Number(c.revenue || 0).toLocaleString()}</span>,
              roas: <span className="tabular-nums">{c.roas != null ? `${c.roas}x` : '—'}</span>,
            }))}
            emptyTitle="No campaign or UTM attribution records yet"
            emptyDescription="Upload MARKETING/CAMPAIGN records or include campaign / utm_campaign / utm_source columns in your sales CSV to populate campaign ROI."
          />

          <DataTable
            columns={[
              { key: 'channel', label: 'Attributed Channel' },
              { key: 'revenue', label: 'Channel Revenue', align: 'right' },
            ]}
            rows={(marketingQ.data?.by_channel || []).map((ch: any) => ({
              channel: <span className="font-medium">{ch.channel}</span>,
              revenue: <span className="font-semibold tabular-nums">{Number(ch.revenue || 0).toLocaleString()}</span>,
            }))}
            emptyTitle="No channel revenue recorded for this window."
          />
        </div>
      )}

      {/* 7. CHANNELS */}
      {tab === 'channels' && (
        <div className="space-y-5">
          <ChartContainer
            title="Revenue by Sales Channel"
            subtitle={`Channel contribution over the last ${days} days`}
            actions={
              <button
                type="button"
                onClick={() =>
                  downloadCsv(
                    `channels-${days}d.csv`,
                    ['Channel', 'Revenue'],
                    byChannel.map((c) => [c.channel, c.amount])
                  )
                }
                className="inline-flex items-center gap-1 rounded-md border border-[#E7ECF2] dark:border-white/10 px-2.5 py-1 text-[11px] font-medium hover:bg-[#F7F9FC] dark:hover:bg-white/5"
              >
                <ArrowDownTrayIcon className="size-3.5" /> Export CSV
              </button>
            }
          >
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={byChannel}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                  <XAxis dataKey="channel" tick={{ fontSize: 11, fill: '#718096' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#718096' }} />
                  <Tooltip />
                  <Bar dataKey="amount" name="Revenue" fill="#02CCFE" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartContainer>

          <DataTable
            columns={[
              { key: 'channel', label: 'Channel' },
              { key: 'amount', label: 'Revenue', align: 'right' },
              { key: 'share', label: 'Share', align: 'right' },
            ]}
            rows={byChannel.map((c) => ({
              channel: <span className="font-medium">{c.channel}</span>,
              amount: <span className="font-semibold tabular-nums">{Number(c.amount || 0).toLocaleString()}</span>,
              share: (
                <span className="tabular-nums text-[#0095D4]">
                  {totalSales > 0 ? `${Math.round((Number(c.amount) / totalSales) * 1000) / 10}%` : '0%'}
                </span>
              ),
            }))}
            emptyTitle="No channel breakdown available for this period."
          />
        </div>
      )}

      {/* 8. CONVERSION FUNNEL */}
      {tab === 'funnel' && (
        <div className="space-y-5">
          <ChartContainer title="Commercial Pipeline & Data Conversion Funnel" subtitle="Stage-by-stage progression from ingested events to high-value revenue">
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={funnel}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                  <XAxis dataKey="stage" tick={{ fontSize: 11, fill: '#718096' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#718096' }} />
                  <Tooltip />
                  <Bar dataKey="count" name="Events" fill="#0095D4" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartContainer>

          <DataTable
            columns={[
              { key: 'stage', label: 'Funnel Stage' },
              { key: 'count', label: 'Count', align: 'right' },
              { key: 'pct', label: 'Conversion %', align: 'right' },
            ]}
            rows={funnel.map((f) => ({
              stage: (
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <FunnelIcon className="size-3.5 text-[#0095D4]" /> {f.stage}
                </span>
              ),
              count: <span className="font-semibold tabular-nums">{f.count.toLocaleString()}</span>,
              pct: <span className="tabular-nums text-[#0095D4]">{f.conversion_pct}%</span>,
            }))}
            emptyTitle="No funnel events recorded yet."
          />
        </div>
      )}

      {/* 9. RETENTION */}
      {tab === 'retention' && (
        <div className="space-y-5">
          <ChartContainer title="Monthly Cohort Activity & Retention" subtitle="Observed activity retention relative to initial baseline cohort">
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={cohorts}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                  <XAxis dataKey="cohort" tick={{ fontSize: 11, fill: '#718096' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#718096' }} />
                  <Tooltip />
                  <Area
                    type="monotone"
                    dataKey="retention_pct"
                    name="Retention %"
                    stroke="#10B981"
                    fill="#10B981"
                    fillOpacity={0.18}
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </ChartContainer>

          <DataTable
            columns={[
              { key: 'cohort', label: 'Cohort Month' },
              { key: 'records', label: 'Validated Events', align: 'right' },
              { key: 'retention', label: 'Retention %', align: 'right' },
            ]}
            rows={cohorts.map((c) => ({
              cohort: <span className="font-medium">{c.cohort}</span>,
              records: <span className="tabular-nums">{c.records.toLocaleString()}</span>,
              retention: <span className="font-semibold tabular-nums text-emerald-600">{c.retention_pct}%</span>,
            }))}
            emptyTitle="No monthly cohort records available yet."
          />
        </div>
      )}

      {/* 10. CHURN */}
      {tab === 'churn' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <MetricCard
              label="Tracked Customers"
              value={(churnQ.data?.summary?.total_customers ?? 0).toLocaleString()}
              comparison={`${churnQ.data?.summary?.active_latest_period ?? 0} active in latest period`}
            />
            <MetricCard
              label="Logo Churn Rate"
              value={`${churnQ.data?.summary?.logo_churn_pct ?? 0}%`}
              comparison={`${churnQ.data?.summary?.churned_latest_period ?? 0} churned vs prior period`}
              status={(churnQ.data?.summary?.logo_churn_pct ?? 0) > 20 ? 'negative' : 'positive'}
            />
            <MetricCard
              label="Net Revenue Retention"
              value={`${churnQ.data?.summary?.net_revenue_retention_pct ?? 100}%`}
              comparison={`Retention: ${churnQ.data?.summary?.retention_pct ?? 100}%`}
            />
            <MetricCard
              label="Revenue Contraction"
              value={(churnQ.data?.summary?.revenue_contraction ?? 0).toLocaleString()}
              comparison={`${churnQ.data?.summary?.at_risk_count ?? 0} inactive customers`}
            />
          </div>

          <DataTable
            columns={[
              { key: 'period', label: 'Period' },
              { key: 'active_prev', label: 'Prior Active', align: 'right' },
              { key: 'retained', label: 'Retained', align: 'right' },
              { key: 'churned', label: 'Churned', align: 'right' },
              { key: 'new_customers', label: 'New', align: 'right' },
              { key: 'logo_churn_pct', label: 'Logo Churn', align: 'right' },
              { key: 'nrr', label: 'NRR', align: 'right' },
              { key: 'contraction', label: 'Contraction', align: 'right' },
            ]}
            rows={(churnQ.data?.periods || []).map((p: any) => ({
              period: <span className="font-mono">{p.period}</span>,
              active_prev: <span className="tabular-nums">{p.active_prev}</span>,
              retained: <span className="tabular-nums text-emerald-600">{p.retained}</span>,
              churned: <span className="tabular-nums text-rose-600">{p.churned}</span>,
              new_customers: <span className="tabular-nums">{p.new_customers}</span>,
              logo_churn_pct: <span className="font-semibold tabular-nums">{p.logo_churn_pct}%</span>,
              nrr: <span className="tabular-nums">{p.net_revenue_retention_pct}%</span>,
              contraction: <span className="tabular-nums">{Number(p.revenue_contraction || 0).toLocaleString()}</span>,
            }))}
            emptyTitle="Not enough multi-period customer history"
            emptyDescription="At least two monthly periods with customer_id or storefront customer activity are required to compute period-over-period churn."
          />

          <DataTable
            columns={[
              { key: 'customer', label: 'Inactive / At-Risk Customer' },
              { key: 'last_active', label: 'Last Active' },
              { key: 'orders', label: 'Orders', align: 'right' },
              { key: 'lifetime_revenue', label: 'Lifetime Revenue', align: 'right' },
            ]}
            rows={(churnQ.data?.at_risk_customers || []).map((c: any) => ({
              customer: <span className="font-medium">{c.customer_name}</span>,
              last_active: <span className="font-mono text-[#718096]">{c.last_active}</span>,
              orders: <span className="tabular-nums">{c.orders}</span>,
              lifetime_revenue: <span className="font-semibold tabular-nums">{Number(c.lifetime_revenue || 0).toLocaleString()}</span>,
            }))}
            emptyTitle="No churned or at-risk customers detected"
          />
        </div>
      )}

      {/* 11. GEOGRAPHY */}
      {tab === 'geography' && (
        <div className="space-y-5">
          <ChartContainer title="Revenue by Branch & Location" subtitle={`Geographic and storefront distribution over the last ${days} days`}>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={byBranch}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                  <XAxis dataKey="branch" tick={{ fontSize: 11, fill: '#718096' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#718096' }} />
                  <Tooltip />
                  <Bar dataKey="amount" name="Revenue" fill="#0095D4" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartContainer>

          <DataTable
            columns={[
              { key: 'branch', label: 'Branch / Region' },
              { key: 'amount', label: 'Revenue', align: 'right' },
              { key: 'share', label: 'Share', align: 'right' },
            ]}
            rows={byBranch.map((b) => ({
              branch: (
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <GlobeAltIcon className="size-3.5 text-[#0095D4]" /> {b.branch}
                </span>
              ),
              amount: <span className="font-semibold tabular-nums">{Number(b.amount || 0).toLocaleString()}</span>,
              share: (
                <span className="tabular-nums text-[#718096]">
                  {totalSales > 0 ? `${Math.round((Number(b.amount) / totalSales) * 1000) / 10}%` : '0%'}
                </span>
              ),
            }))}
            emptyTitle="No branch or regional revenue data available."
          />
        </div>
      )}

      {/* 12. SALES TEAM */}
      {tab === 'sales-team' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <MetricCard
              label="Attributed Reps"
              value={salesTeamQ.data?.reps_count ?? repAggregates.length}
              comparison={salesTeamQ.data?.has_rep_attribution ? 'Active rep leaderboard' : 'No sales_rep column in payload'}
            />
            <MetricCard
              label="Attributed Revenue"
              value={(salesTeamQ.data?.total_revenue ?? totalSales).toLocaleString()}
              comparison={`Last ${days || 'All'} days`}
            />
            <MetricCard
              label="Active Branches / Regions"
              value={salesTeamQ.data?.branches?.length ?? byBranch.length}
              comparison="Branch-level sales attribution"
            />
            <MetricCard
              label="Top Branch"
              value={salesTeamQ.data?.branches?.[0]?.branch ?? byBranch[0]?.branch ?? '—'}
              comparison={
                salesTeamQ.data?.branches?.[0]
                  ? `${Number(salesTeamQ.data.branches[0].revenue || 0).toLocaleString()} revenue`
                  : 'No branch data'
              }
            />
          </div>

          <DataTable
            columns={[
              { key: 'rep', label: 'Sales Representative' },
              { key: 'branch', label: 'Branch / Region' },
              { key: 'deals', label: 'Deals / Orders', align: 'right' },
              { key: 'avg_deal_size', label: 'Avg Deal Size', align: 'right' },
              { key: 'revenue', label: 'Revenue Closed', align: 'right' },
              { key: 'share_pct', label: 'Share', align: 'right' },
              { key: 'attainment', label: 'Quota Attainment', align: 'right' },
            ]}
            rows={(salesTeamQ.data?.reps?.length ? salesTeamQ.data.reps : repAggregates).map((r: any) => ({
              rep: (
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <UserGroupIcon className="size-3.5 text-[#0095D4]" /> {r.rep}
                </span>
              ),
              branch: <span className="text-[#718096]">{r.branch || 'Headquarters'}</span>,
              deals: <span className="tabular-nums">{r.deals}</span>,
              avg_deal_size: <span className="tabular-nums">{Number(r.avg_deal_size || 0).toLocaleString()}</span>,
              revenue: <span className="font-semibold tabular-nums">{Number(r.revenue || 0).toLocaleString()}</span>,
              share_pct: <span className="tabular-nums text-[#718096]">{r.share_pct != null ? `${r.share_pct}%` : '—'}</span>,
              attainment: <span className="tabular-nums">{r.attainment_pct != null ? `${r.attainment_pct}%` : '—'}</span>,
            }))}
            emptyTitle="No sales_rep or owner attribution in ingested records"
            emptyDescription="Include sales_rep, owner, or salesperson (and optional quota) columns in your ingested revenue CSV to populate rep leaderboards."
          />

          <DataTable
            columns={[
              { key: 'branch', label: 'Branch / Region' },
              { key: 'deals', label: 'Deals', align: 'right' },
              { key: 'revenue', label: 'Revenue', align: 'right' },
            ]}
            rows={(salesTeamQ.data?.branches || []).map((b: any) => ({
              branch: (
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <GlobeAltIcon className="size-3.5 text-[#0095D4]" /> {b.branch}
                </span>
              ),
              deals: <span className="tabular-nums">{b.deals}</span>,
              revenue: <span className="font-semibold tabular-nums">{Number(b.revenue || 0).toLocaleString()}</span>,
            }))}
            emptyTitle="No branch sales totals recorded."
          />
        </div>
      )}

      {/* 13. COMMERCIAL REPORTS */}
      {tab === 'reports' && <ReportsWorkspace />}
    </div>
  )
}
