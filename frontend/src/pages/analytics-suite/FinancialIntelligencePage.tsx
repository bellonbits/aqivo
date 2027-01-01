import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts'
import { BanknotesIcon, BookOpenIcon, LockClosedIcon, PlusIcon, ScaleIcon, ArrowDownTrayIcon, ExclamationTriangleIcon } from '@heroicons/react/24/outline'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'
import { fmtDate } from '@/lib/format'
import ReportsWorkspace from '@/features/analytics/ReportsWorkspace'
import {
  PageHeader,
  MetricCard,
  ChartContainer,
  DataTable,
  StatusIndicator,
} from '@/components/analytics/AnalyticsUI'

type FinTab =
  | 'statements'
  | 'revenue'
  | 'expenses'
  | 'cash_flow'
  | 'ledger'
  | 'ar_ap'
  | 'budgets'
  | 'reconciliation'
  | 'transactions'
  | 'reports'
  | 'audit'

function finTabFromPath(pathname: string): FinTab {
  if (pathname.endsWith('/revenue')) return 'revenue'
  if (pathname.endsWith('/expenses')) return 'expenses'
  if (pathname.endsWith('/cash-flow') || pathname.endsWith('/forecasts')) return 'cash_flow'
  if (pathname.endsWith('/receivables') || pathname.endsWith('/payables')) return 'ar_ap'
  if (pathname.endsWith('/budgets')) return 'budgets'
  if (pathname.endsWith('/variance')) return 'reconciliation'
  if (pathname.endsWith('/transactions')) return 'transactions'
  if (pathname.endsWith('/reports')) return 'reports'
  return 'statements'
}

export default function FinancialIntelligencePage() {
  const qc = useQueryClient()
  const toast = useToast()
  const loc = useLocation()
  const [tab, setTab] = useState<FinTab>(() => finTabFromPath(loc.pathname))
  const [txSearch, setTxSearch] = useState('')
  useEffect(() => {
    setTab(finTabFromPath(loc.pathname))
  }, [loc.pathname])
  const [granularity, setGranularity] = useState<'MONTHLY' | 'QUARTERLY' | 'ANNUAL'>('MONTHLY')

  const stmtsQ = useQuery({ queryKey: ['fin-statements'], queryFn: () => api.get<any>('/finance/statements') })
  const reconQ = useQuery({ queryKey: ['fin-reconciliation'], queryFn: () => api.get<any>('/finance/reconciliation') })
  const salesQ = useQuery({ queryKey: ['fin-sales'], queryFn: () => api.get<any>('/commercial/sales', { days: 0 }), enabled: tab === 'revenue' })
  const expQ = useQuery({ queryKey: ['fin-expenses'], queryFn: () => api.get<any>('/commercial/expenses', { days: 0 }), enabled: tab === 'expenses' })
  const txQ = useQuery({ queryKey: ['fin-transactions'], queryFn: () => api.get<{ items: any[] }>('/ingestion/records', { limit: 100 }), enabled: tab === 'transactions' })
  const accountsQ = useQuery({ queryKey: ['fin-accounts'], queryFn: () => api.get<{ items: any[] }>('/finance/accounts') })
  const journalsQ = useQuery({ queryKey: ['fin-journals'], queryFn: () => api.get<{ items: any[] }>('/finance/journal-entries') })
  const arApQ = useQuery({ queryKey: ['fin-ar-ap'], queryFn: () => api.get<{ items: any[] }>('/finance/ar-ap') })
  const budgetsQ = useQuery({ queryKey: ['fin-budgets'], queryFn: () => api.get<{ items: any[] }>('/finance/budgets') })
  const periodsQ = useQuery({ queryKey: ['fin-periods'], queryFn: () => api.get<{ items: any[] }>('/finance/periods') })
  const forecastQ = useQuery({
    queryKey: ['fin-cash-forecast'],
    queryFn: () => api.get<any>('/analytics-intel/forecast', { horizon_months: 6, scenario: 'base' }),
  })
  const auditQ = useQuery({
    queryKey: ['fin-audit-logs'],
    queryFn: () => api.get<{ items: any[] }>('/org/audit-logs', { limit: 25 }),
  })

  const exportStatement = async (fmt: 'PDF' | 'XLSX' | 'CSV') => {
    try {
      const token =
        localStorage.getItem('aqivo_prod_token_aqivo-analytics') ||
        localStorage.getItem('aqivo_token') ||
        localStorage.getItem('token') ||
        ''
      const res = await fetch('/api/v1/analytics-intel/reports/export', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        credentials: 'include',
        body: JSON.stringify({ report_type: 'PNL', export_format: fmt }),
      })
      if (!res.ok) throw new Error('Export failed')
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `aqivo_financials_${granularity.toLowerCase()}.${fmt.toLowerCase()}`
      a.click()
      URL.revokeObjectURL(url)
      toast.ok(`Exported Financials (${fmt})`)
    } catch (e: any) {
      toast.err(e.message || 'Export failed')
    }
  }

  const [acctForm, setAcctForm] = useState({ code: '', name: '', account_type: 'ASSET' })

  const [jeForm, setJeForm] = useState({
    entry_date: new Date().toISOString().slice(0, 10),
    description: '',
    debit_account_id: '',
    credit_account_id: '',
    amount: '',
  })

  const [arForm, setArForm] = useState({
    kind: 'RECEIVABLE',
    counterparty: '',
    invoice_number: '',
    issue_date: new Date().toISOString().slice(0, 10),
    due_date: new Date().toISOString().slice(0, 10),
    amount: '',
  })

  const [budgetForm, setBudgetForm] = useState({
    period_key: new Date().toISOString().slice(0, 7),
    category: '',
    planned_amount: '',
  })

  const postJeMut = useMutation({
    mutationFn: () =>
      api.post('/finance/journal-entries', {
        entry_date: jeForm.entry_date,
        description: jeForm.description,
        lines: [
          { account_id: jeForm.debit_account_id, debit: jeForm.amount, credit: 0 },
          { account_id: jeForm.credit_account_id, debit: 0, credit: jeForm.amount },
        ],
      }),
    onSuccess: () => {
      toast.ok('Double-entry journal posted')
      setJeForm((f) => ({ ...f, description: '', amount: '' }))
      void qc.invalidateQueries({ queryKey: ['fin-journals'] })
      void qc.invalidateQueries({ queryKey: ['fin-statements'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const createArApMut = useMutation({
    mutationFn: () => api.post('/finance/ar-ap', arForm),
    onSuccess: () => {
      toast.ok('AR/AP record added')
      setArForm((f) => ({ ...f, counterparty: '', invoice_number: '', amount: '' }))
      void qc.invalidateQueries({ queryKey: ['fin-ar-ap'] })
      void qc.invalidateQueries({ queryKey: ['fin-statements'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const createBudgetMut = useMutation({
    mutationFn: () => api.post('/finance/budgets', budgetForm),
    onSuccess: () => {
      toast.ok('Budget saved')
      setBudgetForm((f) => ({ ...f, category: '', planned_amount: '' }))
      void qc.invalidateQueries({ queryKey: ['fin-budgets'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const closePeriodMut = useMutation({
    mutationFn: (periodKey: string) => api.post(`/finance/periods/${periodKey}/close`),
    onSuccess: () => {
      toast.ok('Fiscal period closed')
      void qc.invalidateQueries({ queryKey: ['fin-periods'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const createAcctMut = useMutation({
    mutationFn: () => api.post('/finance/accounts', acctForm),
    onSuccess: () => {
      toast.ok('Ledger account added')
      setAcctForm({ code: '', name: '', account_type: 'ASSET' })
      void qc.invalidateQueries({ queryKey: ['fin-accounts'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const voidJeMut = useMutation({
    mutationFn: (id: string) => api.post(`/finance/journal-entries/${id}/void`, {}),
    onSuccess: () => {
      toast.ok('Journal entry voided')
      void qc.invalidateQueries({ queryKey: ['fin-journals'] })
      void qc.invalidateQueries({ queryKey: ['fin-statements'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const settleArApMut = useMutation({
    mutationFn: (id: string) => api.patch(`/finance/ar-ap/${id}`, { status: 'SETTLED' }),
    onSuccess: () => {
      toast.ok('Record marked settled')
      void qc.invalidateQueries({ queryKey: ['fin-ar-ap'] })
      void qc.invalidateQueries({ queryKey: ['fin-statements'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const stmts = stmtsQ.data
  const pnl = stmts?.profit_and_loss
  const bs = stmts?.balance_sheet
  const cf = stmts?.cash_flow
  const ratios = stmts?.ratios
  const accounts = accountsQ.data?.items || []
  const journals = journalsQ.data?.items || []
  const arAp = arApQ.data?.items || []
  const budgets = budgetsQ.data?.items || []
  const periods = periodsQ.data?.items || []

  return (
    <div className="space-y-5">
      <PageHeader
        title="Financial Intelligence & General Ledger"
        description="Double-entry bookkeeping, P&L, Balance Sheet, Cash Flow, AR/AP aging, budgets vs actuals, and fiscal period closing."
        actions={
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <select
              value={granularity}
              onChange={(e) => setGranularity(e.target.value as any)}
              className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2.5 py-1.5 font-medium outline-none"
            >
              <option value="MONTHLY">Monthly</option>
              <option value="QUARTERLY">Quarterly</option>
              <option value="ANNUAL">Annual</option>
            </select>
            <button
              type="button"
              onClick={() => void exportStatement('PDF')}
              className="inline-flex items-center gap-1 rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2.5 py-1.5 font-medium"
            >
              <ArrowDownTrayIcon className="size-3.5" /> PDF
            </button>
            <button
              type="button"
              onClick={() => void exportStatement('XLSX')}
              className="inline-flex items-center gap-1 rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2.5 py-1.5 font-medium"
            >
              <ArrowDownTrayIcon className="size-3.5" /> Excel
            </button>
            {(
              [
                { id: 'statements', label: 'Overview & Statements' },
                { id: 'revenue', label: 'Revenue' },
                { id: 'expenses', label: 'Expenses' },
                { id: 'cash_flow', label: 'Cash Flow & Forecasts' },
                { id: 'ledger', label: 'General Ledger' },
                { id: 'ar_ap', label: 'AR / AP Aging' },
                { id: 'budgets', label: 'Budgets & Periods' },
                { id: 'reconciliation', label: 'Variance & Recon' },
                { id: 'transactions', label: 'Transactions' },
                { id: 'reports', label: 'Reports' },
                { id: 'audit', label: 'Audit' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
                  tab === t.id
                    ? 'bg-[#0095D4] text-white'
                    : 'border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] text-[#718096] hover:text-[#172033] dark:hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        }
      />

      {/* Missing Mappings & Data Quality Warning */}
      {(accounts.length === 0 || bs?.balanced === false) && (
        <div className="rounded-lg border border-amber-200 dark:border-amber-500/30 bg-amber-50/80 dark:bg-amber-500/10 px-4 py-2.5 flex items-center gap-2 text-xs text-amber-800 dark:text-amber-300">
          <ExclamationTriangleIcon className="size-4 shrink-0" />
          <span>
            {accounts.length === 0
              ? 'No Chart of Accounts configured yet. Add ledger accounts in General Ledger to enable full double-entry statements.'
              : 'Balance sheet equation is currently out of balance. Review unposted or partial journal entries.'}
          </span>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard
          label="Total Revenue"
          value={Number(pnl?.total_revenue ?? 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}
          comparison={`Gross Margin ${ratios?.gross_margin_pct ?? 0}%`}
          status="positive"
        />
        <MetricCard
          label="Operating Expenses"
          value={Number(pnl?.operating_expenses ?? 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}
          comparison={`Open AP ${(ratios?.open_payables ?? 0).toLocaleString()}`}
          status="neutral"
        />
        <MetricCard
          label="Net Profit"
          value={Number(pnl?.net_profit ?? 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}
          comparison={`Net Margin ${ratios?.net_margin_pct ?? 0}%`}
          status={Number(pnl?.net_profit ?? 0) >= 0 ? 'positive' : 'negative'}
        />
        <MetricCard
          label="Ending Cash Balance"
          value={Number(cf?.ending_cash_balance ?? 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}
          comparison={`Current Ratio ${ratios?.current_ratio ?? 0}`}
          status="neutral"
        />
      </div>

      {tab === 'statements' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3">
              <div className="flex items-center gap-2 font-semibold text-sm">
                <BanknotesIcon className="size-4 text-[#0095D4]" /> Profit &amp; Loss
              </div>
              <div className="space-y-2 text-xs tabular-nums">
                <div className="flex justify-between py-1.5 border-b border-[#E7ECF2] dark:border-white/5">
                  <span className="text-[#718096]">Total Revenue</span>
                  <span className="font-semibold">{(pnl?.total_revenue ?? 0).toLocaleString()}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-[#E7ECF2] dark:border-white/5">
                  <span className="text-[#718096]">Cost of Goods Sold</span>
                  <span>{(pnl?.cost_of_goods_sold ?? 0).toLocaleString()}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-[#E7ECF2] dark:border-white/5">
                  <span className="text-[#718096]">Gross Profit</span>
                  <span className="font-semibold">{(pnl?.gross_profit ?? 0).toLocaleString()}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-[#E7ECF2] dark:border-white/5">
                  <span className="text-[#718096]">Operating Expenses</span>
                  <span>{(pnl?.operating_expenses ?? 0).toLocaleString()}</span>
                </div>
                <div className="flex justify-between pt-2 text-sm font-semibold">
                  <span>Net Profit</span>
                  <span className={Number(pnl?.net_profit ?? 0) >= 0 ? 'text-emerald-600' : 'text-rose-600'}>
                    {(pnl?.net_profit ?? 0).toLocaleString()}
                  </span>
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3">
              <div className="flex items-center gap-2 font-semibold text-sm">
                <ScaleIcon className="size-4 text-[#0095D4]" /> Balance Sheet
              </div>
              <div className="space-y-2 text-xs tabular-nums">
                <div className="flex justify-between py-1.5 border-b border-[#E7ECF2] dark:border-white/5">
                  <span className="text-[#718096]">Total Assets</span>
                  <span className="font-semibold">{(bs?.total_assets ?? 0).toLocaleString()}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-[#E7ECF2] dark:border-white/5">
                  <span className="text-[#718096]">Total Liabilities</span>
                  <span>{(bs?.total_liabilities ?? 0).toLocaleString()}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-[#E7ECF2] dark:border-white/5">
                  <span className="text-[#718096]">Total Equity</span>
                  <span className="font-semibold">{(bs?.total_equity ?? 0).toLocaleString()}</span>
                </div>
                <div className="flex justify-between pt-2 items-center">
                  <span className="text-[#718096]">Double-Entry Equation</span>
                  <StatusIndicator status={bs?.balanced !== false ? 'success' : 'failure'} label={bs?.balanced !== false ? 'Balanced' : 'Out of balance'} />
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3">
              <div className="flex items-center gap-2 font-semibold text-sm">
                <BookOpenIcon className="size-4 text-[#0095D4]" /> Cash Flow Statement
              </div>
              <div className="space-y-2 text-xs tabular-nums">
                <div className="flex justify-between py-1.5 border-b border-[#E7ECF2] dark:border-white/5">
                  <span className="text-[#718096]">Operating Cash Flow</span>
                  <span className="font-semibold">{(cf?.operating_cash_flow ?? 0).toLocaleString()}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-[#E7ECF2] dark:border-white/5">
                  <span className="text-[#718096]">Investing Cash Flow</span>
                  <span>{(cf?.investing_cash_flow ?? 0).toLocaleString()}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-[#E7ECF2] dark:border-white/5">
                  <span className="text-[#718096]">Financing Cash Flow</span>
                  <span>{(cf?.financing_cash_flow ?? 0).toLocaleString()}</span>
                </div>
                <div className="flex justify-between pt-2 text-sm font-semibold">
                  <span>Ending Cash</span>
                  <span className="text-[#0095D4]">{(cf?.ending_cash_balance ?? 0).toLocaleString()}</span>
                </div>
              </div>
            </div>
          </div>

          <ChartContainer
            title="6-Month Cash-Flow Forecast"
            subtitle={`Projected Net Cash Flow: ${(forecastQ.data?.projected_net_cash_flow ?? 0).toLocaleString()}`}
          >
            <div className="h-52">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={[...(forecastQ.data?.history || []), ...(forecastQ.data?.forecast || [])]}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                  <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#718096' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#718096' }} />
                  <Tooltip />
                  <Area type="monotone" dataKey="revenue" name="Inflow" stroke="#00BFFF" fill="#00BFFF" fillOpacity={0.18} />
                  <Area type="monotone" dataKey="expense" name="Outflow" stroke="#172033" fill="#172033" fillOpacity={0.1} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </ChartContainer>
        </div>
      )}

      {tab === 'ledger' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              postJeMut.mutate()
            }}
            className="lg:col-span-4 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3 h-fit"
          >
            <h2 className="text-sm font-semibold">Post Double-Entry Journal</h2>
            <input
              type="date"
              value={jeForm.entry_date}
              onChange={(e) => setJeForm({ ...jeForm, entry_date: e.target.value })}
              className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2"
              required
            />
            <input
              placeholder="Journal description"
              value={jeForm.description}
              onChange={(e) => setJeForm({ ...jeForm, description: e.target.value })}
              className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2"
              required
            />
            <select
              value={jeForm.debit_account_id}
              onChange={(e) => setJeForm({ ...jeForm, debit_account_id: e.target.value })}
              className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-3 py-2"
              required
            >
              <option value="">Debit Account...</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>{a.code} · {a.name}</option>
              ))}
            </select>
            <select
              value={jeForm.credit_account_id}
              onChange={(e) => setJeForm({ ...jeForm, credit_account_id: e.target.value })}
              className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-3 py-2"
              required
            >
              <option value="">Credit Account...</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>{a.code} · {a.name}</option>
              ))}
            </select>
            <input
              type="number"
              step="0.01"
              placeholder="Amount"
              value={jeForm.amount}
              onChange={(e) => setJeForm({ ...jeForm, amount: e.target.value })}
              className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2"
              required
            />
            <button type="submit" disabled={postJeMut.isPending} className="w-full inline-flex items-center justify-center gap-1.5 rounded-md bg-[#0095D4] text-white py-2 font-semibold">
              <PlusIcon className="size-3.5" /> Post Journal
            </button>
          </form>

          <div className="lg:col-span-8 space-y-4">
            <form
              onSubmit={(e) => {
                e.preventDefault()
                createAcctMut.mutate()
              }}
              className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 grid grid-cols-1 sm:grid-cols-4 gap-2"
            >
              <input
                placeholder="Code (e.g. 1050)"
                value={acctForm.code}
                onChange={(e) => setAcctForm({ ...acctForm, code: e.target.value })}
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-transparent px-2.5 py-1.5"
                required
              />
              <input
                placeholder="Account name"
                value={acctForm.name}
                onChange={(e) => setAcctForm({ ...acctForm, name: e.target.value })}
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-transparent px-2.5 py-1.5"
                required
              />
              <select
                value={acctForm.account_type}
                onChange={(e) => setAcctForm({ ...acctForm, account_type: e.target.value })}
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-2.5 py-1.5"
              >
                <option value="ASSET">ASSET</option>
                <option value="LIABILITY">LIABILITY</option>
                <option value="EQUITY">EQUITY</option>
                <option value="REVENUE">REVENUE</option>
                <option value="EXPENSE">EXPENSE</option>
              </select>
              <button type="submit" className="rounded-md bg-[#172033] dark:bg-white text-white dark:text-[#172033] py-1.5 font-medium">
                Add Account
              </button>
            </form>

            <DataTable
              columns={[
                { key: 'date', label: 'Date' },
                { key: 'desc', label: 'Description' },
                { key: 'status', label: 'Status' },
                { key: 'action', label: 'Action', align: 'right' },
              ]}
              rows={journals.map((j) => ({
                date: <span className="font-mono text-[11px]">{j.entry_date}</span>,
                desc: <span className="font-medium">{j.description}</span>,
                status: <StatusIndicator status={j.status === 'VOIDED' ? 'neutral' : 'success'} label={j.status || 'POSTED'} />,
                action:
                  j.status === 'VOIDED' ? (
                    <span className="text-[#718096]">Voided</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => voidJeMut.mutate(j.id)}
                      className="rounded border border-[#E7ECF2] dark:border-white/10 px-2 py-1 text-[11px] text-rose-600 hover:bg-rose-50"
                    >
                      Void
                    </button>
                  ),
              }))}
              emptyTitle="No journal entries posted yet"
            />
          </div>
        </div>
      )}

      {tab === 'ar_ap' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              createArApMut.mutate()
            }}
            className="lg:col-span-4 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3 h-fit"
          >
            <h2 className="text-sm font-semibold">Add Receivable / Payable</h2>
            <select
              value={arForm.kind}
              onChange={(e) => setArForm({ ...arForm, kind: e.target.value })}
              className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-3 py-2"
            >
              <option value="RECEIVABLE">Accounts Receivable (AR)</option>
              <option value="PAYABLE">Accounts Payable (AP)</option>
            </select>
            <input
              placeholder="Counterparty"
              value={arForm.counterparty}
              onChange={(e) => setArForm({ ...arForm, counterparty: e.target.value })}
              className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2"
              required
            />
            <input
              placeholder="Invoice #"
              value={arForm.invoice_number}
              onChange={(e) => setArForm({ ...arForm, invoice_number: e.target.value })}
              className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2"
              required
            />
            <input
              type="number"
              step="0.01"
              placeholder="Amount"
              value={arForm.amount}
              onChange={(e) => setArForm({ ...arForm, amount: e.target.value })}
              className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2"
              required
            />
            <button type="submit" disabled={createArApMut.isPending} className="w-full rounded-md bg-[#0095D4] text-white py-2 font-semibold">
              Record AR/AP
            </button>
          </form>

          <div className="lg:col-span-8">
            <DataTable
              columns={[
                { key: 'kind', label: 'Type' },
                { key: 'counterparty', label: 'Counterparty' },
                { key: 'invoice', label: 'Invoice #' },
                { key: 'amount', label: 'Amount', align: 'right' },
                { key: 'status', label: 'Status', align: 'right' },
              ]}
              rows={arAp.map((item) => ({
                kind: <span className="font-mono text-[10px] font-semibold">{item.kind}</span>,
                counterparty: item.counterparty,
                invoice: <span className="font-mono text-[11px]">{item.invoice_number}</span>,
                amount: <span className="font-semibold tabular-nums">{Number(item.amount).toLocaleString()}</span>,
                status: (
                  <div className="inline-flex items-center gap-2">
                    <StatusIndicator status={item.status === 'SETTLED' ? 'success' : 'warning'} label={item.status} />
                    {item.status !== 'SETTLED' && (
                      <button
                        type="button"
                        onClick={() => settleArApMut.mutate(item.id)}
                        className="rounded bg-[#0095D4] text-white px-2 py-0.5 text-[10px] font-medium"
                      >
                        Settle
                      </button>
                    )}
                  </div>
                ),
              }))}
              emptyTitle="No receivables or payables recorded"
            />
          </div>
        </div>
      )}

      {tab === 'budgets' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
          <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3">
            <h2 className="text-sm font-semibold">Budgets vs Actuals</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                createBudgetMut.mutate()
              }}
              className="grid grid-cols-3 gap-2"
            >
              <input
                placeholder="YYYY-MM"
                value={budgetForm.period_key}
                onChange={(e) => setBudgetForm({ ...budgetForm, period_key: e.target.value })}
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-transparent px-2.5 py-2"
                required
              />
              <input
                placeholder="Category"
                value={budgetForm.category}
                onChange={(e) => setBudgetForm({ ...budgetForm, category: e.target.value })}
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-transparent px-2.5 py-2"
                required
              />
              <input
                type="number"
                placeholder="Planned"
                value={budgetForm.planned_amount}
                onChange={(e) => setBudgetForm({ ...budgetForm, planned_amount: e.target.value })}
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-transparent px-2.5 py-2"
                required
              />
              <button type="submit" className="col-span-3 rounded-md bg-[#0095D4] text-white py-2 font-semibold">
                Save Budget
              </button>
            </form>
            <DataTable
              columns={[
                { key: 'period', label: 'Period' },
                { key: 'category', label: 'Category' },
                { key: 'planned', label: 'Planned', align: 'right' },
              ]}
              rows={budgets.map((b) => ({
                period: <span className="font-mono">{b.period_key}</span>,
                category: b.category,
                planned: <span className="font-semibold tabular-nums">{Number(b.planned_amount).toLocaleString()}</span>,
              }))}
              emptyTitle="No budgets configured"
            />
          </div>

          <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3">
            <h2 className="text-sm font-semibold">Fiscal Periods</h2>
            <DataTable
              columns={[
                { key: 'period', label: 'Period' },
                { key: 'status', label: 'Status' },
                { key: 'action', label: 'Action', align: 'right' },
              ]}
              rows={periods.map((p) => ({
                period: <span className="font-mono font-semibold">{p.period_key}</span>,
                status: <StatusIndicator status={p.status === 'CLOSED' ? 'neutral' : 'success'} label={p.status} />,
                action:
                  p.status === 'CLOSED' ? (
                    <span className="text-[#718096]">Locked</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => closePeriodMut.mutate(p.period_key)}
                      className="inline-flex items-center gap-1 rounded bg-[#172033] dark:bg-white text-white dark:text-[#172033] px-2.5 py-1 text-[11px] font-medium"
                    >
                      <LockClosedIcon className="size-3" /> Close Period
                    </button>
                  ),
              }))}
              emptyTitle="No fiscal periods found"
            />
          </div>
        </div>
      )}
      {tab === 'reconciliation' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <MetricCard
              label="Trial Balance"
              value={reconQ.data?.trial_balance?.balanced ? 'BALANCED' : 'IMBALANCE'}
              comparison={`Debits ${reconQ.data?.trial_balance?.total_debits ?? 0} · Credits ${reconQ.data?.trial_balance?.total_credits ?? 0}`}
              status={reconQ.data?.trial_balance?.balanced ? 'positive' : 'negative'}
            />
            <MetricCard
              label="Source Reconciliation"
              value={reconQ.data?.source_reconciliation?.reconciled ? 'RECONCILED' : 'VARIANCE DETECTED'}
              comparison={`Posted lines: ${reconQ.data?.trial_balance?.posted_lines_count ?? 0}`}
              status={reconQ.data?.source_reconciliation?.reconciled ? 'positive' : 'neutral'}
            />
            <MetricCard
              label="Revenue (Ledger vs Source)"
              value={`${reconQ.data?.source_reconciliation?.ledger_revenue ?? 0}`}
              comparison={`Ingested: ${reconQ.data?.source_reconciliation?.ingested_revenue ?? 0} · Diff: ${reconQ.data?.source_reconciliation?.revenue_variance ?? 0}`}
              status={(reconQ.data?.source_reconciliation?.revenue_variance ?? 0) === 0 ? 'positive' : 'neutral'}
            />
            <MetricCard
              label="Expenses (Ledger vs Source)"
              value={`${reconQ.data?.source_reconciliation?.ledger_expenses ?? 0}`}
              comparison={`Ingested: ${reconQ.data?.source_reconciliation?.ingested_expenses ?? 0} · Diff: ${reconQ.data?.source_reconciliation?.expense_variance ?? 0}`}
              status={(reconQ.data?.source_reconciliation?.expense_variance ?? 0) === 0 ? 'positive' : 'neutral'}
            />
          </div>

          <DataTable
            columns={[
              { key: 'period', label: 'Period' },
              { key: 'category', label: 'Category' },
              { key: 'planned', label: 'Planned', align: 'right' },
              { key: 'actual', label: 'Actual', align: 'right' },
              { key: 'variance', label: 'Variance', align: 'right' },
              { key: 'status', label: 'Status' },
            ]}
            rows={(reconQ.data?.budget_variance || []).map((b: any, idx: number) => ({
              period: <span key={idx} className="font-mono text-[11px]">{b.period_key}</span>,
              category: b.category,
              planned: b.planned_amount,
              actual: b.actual_amount,
              variance: `${b.variance_amount ?? b.variance ?? 0} (${b.variance_pct ?? 0}%)`,
              status: (
                <StatusIndicator
                  status={b.status === 'OVER_BUDGET' ? 'warning' : 'success'}
                  label={b.status || (Number(b.actual_amount) > Number(b.planned_amount) ? 'OVER_BUDGET' : 'ON_TRACK')}
                />
              ),
            }))}
            emptyTitle="No budget variance rows yet — create a budget in Budgets & Periods"
          />
        </div>
      )}
      {tab === 'revenue' && (
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <MetricCard label="Recognized Revenue (P&L)" value={Number(pnl?.total_revenue ?? 0).toLocaleString()} comparison="Authoritative ledger" status="positive" />
            <MetricCard label="Commercial Sales Total" value={Number(salesQ.data?.total_sales ?? 0).toLocaleString()} comparison={`${salesQ.data?.order_count ?? 0} transactions`} />
            <MetricCard label="Average Order Value" value={Number(salesQ.data?.average_order_value ?? 0).toLocaleString()} comparison="Sales / count" />
            <MetricCard label="Gross Margin" value={`${ratios?.gross_margin_pct ?? 0}%`} comparison="Profitability ratio" />
          </div>
          <DataTable
            columns={[
              { key: 'category', label: 'Revenue Category' },
              { key: 'amount', label: 'Total', align: 'right' },
            ]}
            rows={(salesQ.data?.by_category || []).map((c: any) => ({
              category: c.category,
              amount: Number(c.amount || 0).toLocaleString(),
            }))}
            emptyTitle="No revenue category breakdown yet"
          />
        </div>
      )}

      {tab === 'expenses' && (
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
            <MetricCard label="Operating Expenses (P&L)" value={Number(pnl?.operating_expenses ?? 0).toLocaleString()} comparison="Authoritative ledger" />
            <MetricCard label="Tracked Expense Outflows" value={Number(expQ.data?.total_expenses ?? 0).toLocaleString()} comparison="Ingested expense records" />
            <MetricCard label="Net Profit Margin" value={`${ratios?.net_margin_pct ?? 0}%`} comparison="After expenses" />
          </div>
          <DataTable
            columns={[
              { key: 'category', label: 'Expense Category' },
              { key: 'amount', label: 'Total', align: 'right' },
            ]}
            rows={(expQ.data?.by_category || []).map((c: any) => ({
              category: c.category,
              amount: Number(c.amount || 0).toLocaleString(),
            }))}
            emptyTitle="No expense category breakdown yet"
          />
        </div>
      )}

      {tab === 'cash_flow' && (
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <MetricCard label="Operating Cash Flow" value={Number(cf?.operating_cash_flow ?? 0).toLocaleString()} comparison="Actual cash movement" />
            <MetricCard label="Ending Cash Balance" value={Number(cf?.ending_cash_balance ?? 0).toLocaleString()} comparison="Observed balance" status="positive" />
            <MetricCard label="Projected 6M Revenue" value={Number(forecastQ.data?.projected_total_revenue ?? 0).toLocaleString()} comparison="Base scenario forecast" />
            <MetricCard label="Projected Ending Cash" value={Number(forecastQ.data?.projected_ending_cash ?? 0).toLocaleString()} comparison="Forecast (non-actual)" />
          </div>
          <ChartContainer title="6-Month Cash Flow Forecast (Base Scenario)" subtitle="Forecast values are projections, distinct from observed ledger cash.">
            <div className="h-[240px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={forecastQ.data?.forecast || []}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E7ECF2" />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#718096' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#718096' }} />
                  <Tooltip />
                  <Area type="monotone" dataKey="projected_cash" name="Projected Cash" stroke="#00BFFF" fill="#00BFFF" fillOpacity={0.18} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </ChartContainer>
        </div>
      )}

      {tab === 'transactions' && (
        <div className="space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[#718096]">Read-only financial transaction explorer grounded in validated ingested records.</p>
            <input
              value={txSearch}
              onChange={(e) => setTxSearch(e.target.value)}
              placeholder="Search category or description..."
              className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-3 py-1.5 w-64 outline-none focus:border-[#0095D4]"
            />
          </div>
          <DataTable
            columns={[
              { key: 'date', label: 'Date' },
              { key: 'type', label: 'Type' },
              { key: 'category', label: 'Category' },
              { key: 'description', label: 'Description' },
              { key: 'amount', label: 'Amount', align: 'right' },
              { key: 'status', label: 'Status' },
            ]}
            rows={(txQ.data?.items || [])
              .filter((r) => !txSearch.trim() || `${r.category} ${r.description} ${r.record_type}`.toLowerCase().includes(txSearch.toLowerCase()))
              .map((r) => ({
                date: fmtDate(r.occurred_at),
                type: r.record_type,
                category: r.category || '—',
                description: r.description || '—',
                amount: `${r.amount} ${r.currency}`,
                status: <StatusIndicator status={r.validation_status === 'VALID' ? 'success' : 'warning'} label={r.validation_status} />,
              }))}
            emptyTitle="No financial transactions found"
          />
        </div>
      )}

      {tab === 'reports' && <ReportsWorkspace />}

      {tab === 'audit' && (
        <DataTable
          columns={[
            { key: 'action', label: 'Financial Event' },
            { key: 'resource', label: 'Resource' },
            { key: 'timestamp', label: 'Timestamp', align: 'right' },
          ]}
          rows={(auditQ.data?.items || []).map((a) => ({
            action: <span className="font-mono text-[11px] font-semibold">{a.action}</span>,
            resource: <span className="text-[#718096]">{a.resource_type} {a.resource_id ? `(${String(a.resource_id).slice(0, 8)})` : ''}</span>,
            timestamp: <span className="text-[11px] text-[#718096]">{fmtDate(a.created_at)}</span>,
          }))}
          emptyTitle="No financial audit events recorded"
        />
      )}
    </div>
  )
}
