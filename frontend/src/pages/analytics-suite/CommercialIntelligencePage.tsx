import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts'
import { ExclamationTriangleIcon, ShoppingBagIcon, ReceiptPercentIcon } from '@heroicons/react/24/outline'
import { api } from '@/lib/api'

export default function CommercialIntelligencePage() {
  const [days, setDays] = useState(90)
  const salesQ = useQuery({ queryKey: ['comm-sales', days], queryFn: () => api.get<any>('/commercial/sales', { days }) })
  const expQ = useQuery({ queryKey: ['comm-exp', days], queryFn: () => api.get<any>('/commercial/expenses', { days }) })

  const sales = salesQ.data
  const exp = expQ.data

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Sales &amp; Expense Intelligence</h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Revenue channels, product/category performance, departmental spend, recurring costs, and anomaly detection.
          </p>
        </div>
        <select
          value={days}
          onChange={(e) => setDays(Number(e.target.value))}
          className="rounded-full bg-white dark:bg-[#111a2e] border border-slate-200 dark:border-white/10 px-4 py-2 text-xs font-semibold"
        >
          <option value={30}>Last 30 days</option>
          <option value={90}>Last 90 days</option>
          <option value={180}>Last 180 days</option>
          <option value={365}>Last 365 days</option>
        </select>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-3xl bg-gradient-to-br from-[#ff6b35] to-[#e65100] text-white p-5 shadow-sm">
          <p className="text-xs font-medium opacity-85">Total Sales ({days}d)</p>
          <p className="mt-2 text-2xl font-bold">{(sales?.total_sales ?? 0).toLocaleString()}</p>
          <p className="mt-1 text-[11px]">{(sales?.growth_pct ?? 0) >= 0 ? '+' : ''}{sales?.growth_pct ?? 0}% vs prior window</p>
        </div>
        <div className="rounded-3xl bg-white dark:bg-[#111a2e] p-5 border border-slate-200/70 dark:border-white/10 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Transactions &amp; Ticket</p>
          <p className="mt-2 text-2xl font-bold">{sales?.transaction_count ?? 0}</p>
          <p className="mt-1 text-[11px] text-slate-400">Avg ticket {(sales?.average_ticket ?? 0).toLocaleString()}</p>
        </div>
        <div className="rounded-3xl bg-white dark:bg-[#111a2e] p-5 border border-slate-200/70 dark:border-white/10 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Total Expenses ({days}d)</p>
          <p className="mt-2 text-2xl font-bold">{(exp?.total_expenses ?? 0).toLocaleString()}</p>
          <p className="mt-1 text-[11px] text-slate-400">{exp?.expense_count ?? 0} expense records</p>
        </div>
        <div className="rounded-3xl bg-white dark:bg-[#111a2e] p-5 border border-slate-200/70 dark:border-white/10 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Expense Anomalies</p>
          <p className="mt-2 text-2xl font-bold text-rose-600">{exp?.anomalies?.length ?? 0}</p>
          <p className="mt-1 text-[11px] text-slate-400">{exp?.recurring_expenses?.length ?? 0} recurring categories</p>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-3xl bg-white dark:bg-[#111a2e] p-5 border border-slate-200/70 dark:border-white/10 shadow-sm">
          <div className="flex items-center gap-2 text-sm font-bold mb-4">
            <ShoppingBagIcon className="h-5 w-5 text-[#e65100]" /> Revenue by Category
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={sales?.by_category || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="category" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="amount" fill="#ff6b35" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-3xl bg-white dark:bg-[#111a2e] p-5 border border-slate-200/70 dark:border-white/10 shadow-sm">
          <div className="flex items-center gap-2 text-sm font-bold mb-4">
            <ReceiptPercentIcon className="h-5 w-5 text-[#0a74cc]" /> Expenses by Category
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={exp?.by_category || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="category" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="amount" fill="#0f172a" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Anomaly Alerts */}
      <div className="rounded-3xl bg-white dark:bg-[#111a2e] p-5 border border-slate-200/70 dark:border-white/10 shadow-sm">
        <div className="flex items-center gap-2 text-sm font-bold mb-3">
          <ExclamationTriangleIcon className="h-5 w-5 text-amber-500" /> Statistical Expense Anomaly Monitor
        </div>
        <div className="space-y-2 text-xs">
          {(exp?.anomalies || []).map((a: any) => (
            <div key={a.record_id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-amber-500/10 px-4 py-3">
              <div>
                <p className="font-bold text-slate-900 dark:text-white">{a.category} — {a.description || 'Expense Spike'}</p>
                <p className="text-slate-500">Baseline mean {a.baseline_mean.toLocaleString()} · z-score {a.z_score}</p>
              </div>
              <div className="text-right">
                <p className="font-bold text-rose-600">{a.amount.toLocaleString()}</p>
                <span className="rounded-full bg-rose-500/15 text-rose-600 px-2 py-0.5 text-[10px] font-bold">{a.severity}</span>
              </div>
            </div>
          ))}
          {!exp?.anomalies?.length && <p className="text-slate-400">No statistical expense anomalies detected in this window.</p>}
        </div>
      </div>
    </div>
  )
}
