import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts'
import { Sparkles } from 'lucide-react'
import { api } from '@/lib/api'
import {
  PageHeader,
  MetricCard,
  ChartContainer,
  DataTable,
  StatusIndicator,
} from '@/components/analytics/AnalyticsUI'

export default function CommercialIntelligencePage() {
  const [days, setDays] = useState(90)
  const [comparison, setComparison] = useState<'PREV_PERIOD' | 'PREV_YEAR'>('PREV_PERIOD')

  const salesQ = useQuery({ queryKey: ['comm-sales', days], queryFn: () => api.get<any>('/commercial/sales', { days }) })
  const expQ = useQuery({ queryKey: ['comm-exp', days], queryFn: () => api.get<any>('/commercial/expenses', { days }) })
  const stmtsQ = useQuery({ queryKey: ['comm-fin-stmts'], queryFn: () => api.get<any>('/finance/statements') })

  const sales = salesQ.data
  const exp = expQ.data
  const stmts = stmtsQ.data
  const totalSales = Number(sales?.total_sales ?? 0)
  const totalExpenses = Number(exp?.total_expenses ?? 0)
  const grossProfit = totalSales - totalExpenses
  const grossMarginPct = totalSales > 0 ? Math.round((grossProfit / totalSales) * 1000) / 10 : 0
  const anomalies = exp?.anomalies || []
  const topCategory = (sales?.by_category || [])[0]

  return (
    <div className="space-y-5">
      <PageHeader
        title="Commercial Analytics"
        description="Revenue performance, sales volume, category contribution, gross margin, and observed commercial insights."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={comparison}
              onChange={(e) => setComparison(e.target.value as any)}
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
          </div>
        }
      />

      {/* Commercial Overview KPIs */}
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

      {/* Revenue & Expense Performance */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ChartContainer title="Revenue by Category & Product Line" subtitle={`Sales distribution over last ${days} days`}>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={sales?.by_category || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                <XAxis dataKey="category" tick={{ fontSize: 11, fill: '#718096' }} />
                <YAxis tick={{ fontSize: 11, fill: '#718096' }} />
                <Tooltip />
                <Bar dataKey="amount" name="Revenue" fill="#00BFFF" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartContainer>

        <ChartContainer title="Expenses by Category" subtitle={`Operational spend over last ${days} days`}>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={exp?.by_category || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                <XAxis dataKey="category" tick={{ fontSize: 11, fill: '#718096' }} />
                <YAxis tick={{ fontSize: 11, fill: '#718096' }} />
                <Tooltip />
                <Bar dataKey="amount" name="Expense" fill="#172033" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartContainer>
      </div>

      {/* Commercial Intelligence Insight Panel */}
      <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3 text-xs">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold flex items-center gap-1.5">
            <Sparkles className="size-4 text-[#0095D4]" /> Commercial Intelligence Insights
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
                : 'No unusual expense spikes detected. Consider expanding budget allocation to top-converting categories.'}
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
  )
}
