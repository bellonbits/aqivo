import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import {
  ArrowUpRightIcon,
  ArrowDownLeftIcon,
  MagnifyingGlassIcon,
  BuildingOffice2Icon,
  CircleStackIcon,
  BanknotesIcon,
  CreditCardIcon,
} from '@heroicons/react/24/outline'
import { api } from '@/lib/api'
import { useAuth } from '@/features/auth/AuthContext'
import { useBusiness } from '@/hooks/useBusiness'
import { money, fmtDate } from '@/lib/format'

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

interface CurrencyRateItem {
  id: string
  base_currency: string
  quote_currency: string
  rate: string
}

export default function AnalyticsOverview() {
  const { me } = useAuth()
  const { business } = useBusiness()
  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState('ALL')

  const baseCurrency = business?.currency ?? 'KES'
  const firstName = (me?.user.full_name || 'Partner').split(' ')[0]

  const recordsQ = useQuery({
    queryKey: ['ingestion-records', 'overview'],
    queryFn: () => api.get<{ items: IngestedRec[] }>('/ingestion/records', { limit: 150 }),
  })
  const branchesQ = useQuery({
    queryKey: ['org-branches'],
    queryFn: () => api.get<{ items: BranchItem[] }>('/org/branches'),
  })
  const currenciesQ = useQuery({
    queryKey: ['org-currencies'],
    queryFn: () => api.get<{ base_currency: string; items: CurrencyRateItem[] }>('/org/currencies'),
  })

  const records = recordsQ.data?.items ?? []
  const branches = branchesQ.data?.items ?? []
  const rates = currenciesQ.data?.items ?? []

  const metrics = useMemo(() => {
    let revenue = 0
    let expenses = 0
    const byMonth = new Map<string, { month: string; profit: number; expense: number }>()

    for (const r of records) {
      const amt = Number(r.amount) || 0
      const d = new Date(r.occurred_at)
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
      const label = d.toLocaleDateString('en-US', { month: 'short' })
      if (!byMonth.has(key)) byMonth.set(key, { month: label, profit: 0, expense: 0 })
      const bucket = byMonth.get(key)!

      if (r.record_type === 'EXPENSE') {
        expenses += amt
        bucket.expense += amt
      } else {
        revenue += amt
        bucket.profit += amt
      }
    }

    const net = revenue - expenses
    const chart = Array.from(byMonth.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-8)
      .map(([, v]) => v)

    return { revenue, expenses, net, count: records.length, chart }
  }, [records])

  const filteredRecords = useMemo(() => {
    return records
      .filter((r) => typeFilter === 'ALL' || r.record_type === typeFilter)
      .filter((r) => {
        if (!search.trim()) return true
        const q = search.toLowerCase()
        return (
          r.description.toLowerCase().includes(q) ||
          r.category.toLowerCase().includes(q) ||
          (r.external_id || '').toLowerCase().includes(q)
        )
      })
      .slice(0, 8)
  }, [records, typeFilter, search])

  return (
    <div className="space-y-6">
      {/* Greeting Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Good morning, {firstName}
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Consolidate commercial records, monitor financial position, and manage multi-branch operations.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/analytics-suite/ingestion"
            className="inline-flex items-center gap-1.5 rounded-full bg-[#111315] dark:bg-[#0a74cc] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 transition"
          >
            <CircleStackIcon className="size-4" />
            <span>Import Data</span>
          </Link>
        </div>
      </div>

      {/* Top 3-Column Bento Row */}
      <div className="grid gap-5 lg:grid-cols-3">
        {/* Col 1: Net Position & Multi-Currency / Branch Wallets */}
        <div className="rounded-[24px] bg-white dark:bg-[#0e1629] border border-slate-200/70 dark:border-white/10 p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Net Cash Position</span>
              <span className="rounded-full bg-[#f4f5f7] dark:bg-white/10 px-2.5 py-1 text-[11px] font-bold">
                {baseCurrency}
              </span>
            </div>
            <p className="mt-2 text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              {money(metrics.net, baseCurrency)}
            </p>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              Computed from {metrics.count} validated ledger records
            </p>

            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <Link
                to="/analytics-suite/ingestion"
                className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#111315] dark:bg-[#0a74cc] py-2.5 text-xs font-semibold text-white hover:opacity-90 transition"
              >
                <ArrowUpRightIcon className="size-3.5" />
                <span>Ingest CSV</span>
              </Link>
              <Link
                to="/analytics-suite/organization"
                className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#f4f5f7] dark:bg-white/10 py-2.5 text-xs font-semibold text-slate-900 dark:text-white hover:bg-slate-200 dark:hover:bg-white/15 transition"
              >
                <ArrowDownLeftIcon className="size-3.5" />
                <span>Add Branch</span>
              </Link>
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-slate-100 dark:border-white/10">
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Branches &amp; Currencies
              </span>
              <span className="text-[11px] text-slate-400">{branches.length} branches</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(branches.length
                ? branches.slice(0, 3).map((b) => ({
                    code: b.currency,
                    label: b.code,
                    status: b.is_active ? 'Active' : 'Paused',
                  }))
                : [{ code: baseCurrency, label: 'HQ', status: 'Active' }]
              ).map((item, idx) => (
                <div
                  key={idx}
                  className="rounded-xl bg-[#f4f5f7] dark:bg-white/5 p-2.5 text-left"
                >
                  <p className="text-[11px] font-bold text-slate-900 dark:text-white">{item.code}</p>
                  <p className="text-[10px] text-slate-500 truncate">{item.label}</p>
                  <p className="mt-1 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                    {item.status}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Col 2: 2x2 KPI Grid */}
        <div className="grid grid-cols-2 gap-3.5">
          <div className="rounded-[22px] bg-[#0a74cc] text-white p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-white/85">Total Revenue</span>
              <BanknotesIcon className="size-4 text-white/80" />
            </div>
            <div>
              <p className="text-xl sm:text-2xl font-bold tracking-tight">{money(metrics.revenue, baseCurrency)}</p>
              <span className="mt-1 inline-block rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-semibold">
                Validated actuals
              </span>
            </div>
          </div>

          <div className="rounded-[22px] bg-white dark:bg-[#0e1629] border border-slate-200/70 dark:border-white/10 p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Expenses</span>
              <CreditCardIcon className="size-4 text-slate-400" />
            </div>
            <div>
              <p className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                {money(metrics.expenses, baseCurrency)}
              </p>
              <span className="mt-1 inline-block rounded-full bg-slate-100 dark:bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                Tracked outflow
              </span>
            </div>
          </div>

          <div className="rounded-[22px] bg-white dark:bg-[#0e1629] border border-slate-200/70 dark:border-white/10 p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Currency Pairs</span>
              <BuildingOffice2Icon className="size-4 text-slate-400" />
            </div>
            <div>
              <p className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                {rates.length}
              </p>
              <span className="mt-1 inline-block rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                FX Configured
              </span>
            </div>
          </div>

          <div className="rounded-[22px] bg-[#d2ff3a] text-[#0f172a] p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#0f172a]/80">Ingested Rows</span>
              <CircleStackIcon className="size-4 text-[#0f172a]/70" />
            </div>
            <div>
              <p className="text-xl sm:text-2xl font-bold tracking-tight">{metrics.count}</p>
              <span className="mt-1 inline-block rounded-full bg-[#0f172a]/10 px-2 py-0.5 text-[10px] font-semibold">
                Deduplicated
              </span>
            </div>
          </div>
        </div>

        {/* Col 3: Profit & Loss Chart */}
        <div className="rounded-[24px] bg-white dark:bg-[#0e1629] border border-slate-200/70 dark:border-white/10 p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Profit and Loss</h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Monthly revenue vs expenses from ingested records
            </p>
          </div>
          <div className="mt-4 h-48 w-full">
            {metrics.chart.length === 0 ? (
              <div className="grid size-full place-items-center rounded-2xl bg-[#f4f5f7] dark:bg-white/5 text-center p-4">
                <div>
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">No financial records yet</p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Upload a CSV or connect a data source in Data &amp; ETL to populate this chart.
                  </p>
                </div>
              </div>
            ) : (
              <ResponsiveContainer>
                <BarChart data={metrics.chart} margin={{ top: 6, right: 6, left: -16, bottom: 0 }}>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="rgba(148,163,184,0.25)" />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{ borderRadius: 12, border: 'none', fontSize: 12 }}
                    formatter={(val) => money(Number(val), baseCurrency)}
                  />
                  <Bar dataKey="expense" stackId="a" fill="#111315" radius={[0, 0, 4, 4]} maxBarSize={24} />
                  <Bar dataKey="profit" stackId="a" fill="#0a74cc" radius={[4, 4, 0, 0]} maxBarSize={24} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Row: Left Summary + Right Recent Activities Table */}
      <div className="grid gap-5 lg:grid-cols-[1fr_2fr]">
        {/* Left Column */}
        <div className="space-y-5">
          <div className="rounded-[24px] bg-white dark:bg-[#0e1629] border border-slate-200/70 dark:border-white/10 p-5">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Expense Ratio</h3>
            <div className="mt-4 h-3 w-full overflow-hidden rounded-full bg-[#f4f5f7] dark:bg-white/10">
              <div
                className="h-full rounded-full bg-[#0a74cc] transition-all"
                style={{
                  width: `${metrics.revenue > 0 ? Math.min(100, Math.round((metrics.expenses / metrics.revenue) * 100)) : 0}%`,
                }}
              />
            </div>
            <div className="mt-3 flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                {money(metrics.expenses, baseCurrency)} spent
              </span>
              <span className="text-slate-500">of {money(metrics.revenue, baseCurrency)}</span>
            </div>
          </div>

          <div className="rounded-[24px] bg-[#111315] text-white p-5 space-y-3">
            <span className="inline-flex rounded-full bg-[#d2ff3a] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#0f172a]">
              Organization
            </span>
            <p className="text-lg font-bold">{business?.name || 'Active Workspace'}</p>
            <p className="text-xs text-white/70">
              {branches.length} branches · {rates.length} currency rates · Multi-tenant isolated
            </p>
            <Link
              to="/analytics-suite/organization"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#d2ff3a] hover:underline"
            >
              <span>Manage Branches &amp; Access</span>
              <ArrowUpRightIcon className="size-3.5" />
            </Link>
          </div>
        </div>

        {/* Right Column: Recent Financial Activities */}
        <div className="rounded-[24px] bg-white dark:bg-[#0e1629] border border-slate-200/70 dark:border-white/10 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Recent Activities</h2>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <MagnifyingGlassIcon className="size-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search records..."
                  className="rounded-full bg-[#f4f5f7] dark:bg-white/5 pl-8 pr-3 py-1.5 text-xs outline-none border border-transparent focus:border-[#0a74cc]"
                />
              </div>
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="rounded-full bg-[#f4f5f7] dark:bg-white/5 px-3 py-1.5 text-xs font-semibold outline-none"
              >
                <option value="ALL">All Types</option>
                <option value="REVENUE">Revenue</option>
                <option value="EXPENSE">Expense</option>
                <option value="INVOICE">Invoice</option>
                <option value="TRANSACTION">Transaction</option>
              </select>
            </div>
          </div>

          {filteredRecords.length === 0 ? (
            <div className="rounded-2xl bg-[#f4f5f7] dark:bg-white/5 p-8 text-center">
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">No ingested records found</p>
              <p className="mt-1 text-xs text-slate-500">
                Go to Data &amp; ETL to upload CSV/Excel files or sync a connector.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-white/10 text-slate-500">
                    <th className="py-2.5 font-semibold">Reference</th>
                    <th className="py-2.5 font-semibold">Activity</th>
                    <th className="py-2.5 font-semibold">Amount</th>
                    <th className="py-2.5 font-semibold">Type</th>
                    <th className="py-2.5 font-semibold">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                  {filteredRecords.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-white/5">
                      <td className="py-3 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                        {r.external_id || r.id.slice(0, 8)}
                      </td>
                      <td className="py-3 font-medium text-slate-900 dark:text-white">
                        {r.description || r.category}
                      </td>
                      <td className="py-3 font-bold text-slate-900 dark:text-white">
                        {money(Number(r.amount), r.currency)}
                      </td>
                      <td className="py-3">
                        <span className="inline-flex items-center gap-1.5 font-semibold">
                          <span
                            className={`size-1.5 rounded-full ${
                              r.record_type === 'EXPENSE' ? 'bg-rose-500' : 'bg-emerald-500'
                            }`}
                          />
                          {r.record_type}
                        </span>
                      </td>
                      <td className="py-3 text-slate-500">{fmtDate(r.occurred_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
