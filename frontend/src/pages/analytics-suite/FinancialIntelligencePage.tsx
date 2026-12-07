import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BanknotesIcon, BookOpenIcon, LockClosedIcon, PlusIcon, ScaleIcon } from '@heroicons/react/24/outline'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'

export default function FinancialIntelligencePage() {
  const qc = useQueryClient()
  const toast = useToast()
  const [tab, setTab] = useState<'statements' | 'ledger' | 'ar_ap' | 'budgets'>('statements')

  const stmtsQ = useQuery({ queryKey: ['fin-statements'], queryFn: () => api.get<any>('/finance/statements') })
  const accountsQ = useQuery({ queryKey: ['fin-accounts'], queryFn: () => api.get<{ items: any[] }>('/finance/accounts') })
  const journalsQ = useQuery({ queryKey: ['fin-journals'], queryFn: () => api.get<{ items: any[] }>('/finance/journal-entries') })
  const arApQ = useQuery({ queryKey: ['fin-ar-ap'], queryFn: () => api.get<{ items: any[] }>('/finance/ar-ap') })
  const budgetsQ = useQuery({ queryKey: ['fin-budgets'], queryFn: () => api.get<{ items: any[] }>('/finance/budgets') })
  const periodsQ = useQuery({ queryKey: ['fin-periods'], queryFn: () => api.get<{ items: any[] }>('/finance/periods') })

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

  const stmts = stmtsQ.data
  const pnl = stmts?.profit_and_loss
  const bs = stmts?.balance_sheet
  const cf = stmts?.cash_flow
  const ratios = stmts?.ratios
  const accounts = accountsQ.data?.items || []

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Financial Intelligence &amp; General Ledger</h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Double-entry bookkeeping, P&amp;L, Balance Sheet, Cash Flow, AR/AP aging, budgets, and fiscal period closing.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5 rounded-full bg-white dark:bg-[#111a2e] p-1 border border-slate-200/80 dark:border-white/10">
          {[
            { id: 'statements', label: 'Statements & Ratios' },
            { id: 'ledger', label: 'General Ledger' },
            { id: 'ar_ap', label: 'AR / AP' },
            { id: 'budgets', label: 'Budgets & Periods' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id as typeof tab)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                tab === t.id
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Revenue', val: pnl?.total_revenue ?? 0, sub: `Gross Margin ${ratios?.gross_margin_pct ?? 0}%` },
          { label: 'Operating Expenses', val: pnl?.operating_expenses ?? 0, sub: `Open AP ${(ratios?.open_payables ?? 0).toLocaleString()}` },
          { label: 'Net Profit', val: pnl?.net_profit ?? 0, sub: `Net Margin ${ratios?.net_margin_pct ?? 0}%` },
          { label: 'Ending Cash Balance', val: cf?.ending_cash_balance ?? 0, sub: `Current Ratio ${ratios?.current_ratio ?? 0}` },
        ].map((kpi) => (
          <div key={kpi.label} className="rounded-3xl bg-white dark:bg-[#111a2e] p-5 border border-slate-200/70 dark:border-white/10 shadow-sm">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{kpi.label}</p>
            <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">{Number(kpi.val).toLocaleString(undefined, { maximumFractionDigits: 2 })}</p>
            <p className="mt-1 text-[11px] font-medium text-[#0a74cc] dark:text-[#7fb7ff]">{kpi.sub}</p>
          </div>
        ))}
      </div>

      {tab === 'statements' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* P&L */}
          <div className="rounded-3xl bg-white dark:bg-[#111a2e] p-5 border border-slate-200/70 dark:border-white/10 shadow-sm space-y-3">
            <div className="flex items-center gap-2 font-semibold text-sm">
              <BanknotesIcon className="h-5 w-5 text-[#e65100]" /> Profit &amp; Loss
            </div>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-white/5"><span>Total Revenue</span><span className="font-semibold">{(pnl?.total_revenue ?? 0).toLocaleString()}</span></div>
              <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-white/5"><span>Cost of Goods Sold</span><span>{(pnl?.cost_of_goods_sold ?? 0).toLocaleString()}</span></div>
              <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-white/5"><span>Gross Profit</span><span className="font-semibold">{(pnl?.gross_profit ?? 0).toLocaleString()}</span></div>
              <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-white/5"><span>Operating Expenses</span><span>{(pnl?.operating_expenses ?? 0).toLocaleString()}</span></div>
              <div className="flex justify-between pt-2 text-sm font-bold"><span>Net Profit</span><span className={Number(pnl?.net_profit ?? 0) >= 0 ? 'text-emerald-600' : 'text-rose-600'}>{(pnl?.net_profit ?? 0).toLocaleString()}</span></div>
            </div>
          </div>

          {/* Balance Sheet */}
          <div className="rounded-3xl bg-white dark:bg-[#111a2e] p-5 border border-slate-200/70 dark:border-white/10 shadow-sm space-y-3">
            <div className="flex items-center gap-2 font-semibold text-sm">
              <ScaleIcon className="h-5 w-5 text-[#0a74cc]" /> Balance Sheet
            </div>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-white/5"><span>Total Assets</span><span className="font-semibold">{(bs?.total_assets ?? 0).toLocaleString()}</span></div>
              <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-white/5"><span>Open Receivables</span><span>{(bs?.open_receivables ?? 0).toLocaleString()}</span></div>
              <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-white/5"><span>Total Liabilities</span><span className="font-semibold">{(bs?.total_liabilities ?? 0).toLocaleString()}</span></div>
              <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-white/5"><span>Open Payables</span><span>{(bs?.open_payables ?? 0).toLocaleString()}</span></div>
              <div className="flex justify-between pt-2 text-sm font-bold"><span>Total Equity</span><span>{(bs?.total_equity ?? 0).toLocaleString()}</span></div>
            </div>
          </div>

          {/* Cash Flow & Ratios */}
          <div className="rounded-3xl bg-white dark:bg-[#111a2e] p-5 border border-slate-200/70 dark:border-white/10 shadow-sm space-y-3">
            <div className="flex items-center gap-2 font-semibold text-sm">
              <BookOpenIcon className="h-5 w-5 text-emerald-600" /> Cash Flow &amp; Ratios
            </div>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-white/5"><span>Operating Inflow</span><span>{(cf?.operating_inflow ?? 0).toLocaleString()}</span></div>
              <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-white/5"><span>Operating Outflow</span><span>{(cf?.operating_outflow ?? 0).toLocaleString()}</span></div>
              <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-white/5"><span>Debt-to-Equity</span><span>{ratios?.debt_to_equity ?? 0}</span></div>
              <div className="flex justify-between pt-2 text-sm font-bold"><span>Ending Cash</span><span>{(cf?.ending_cash_balance ?? 0).toLocaleString()}</span></div>
            </div>
          </div>
        </div>
      )}

      {tab === 'ledger' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              postJeMut.mutate()
            }}
            className="rounded-3xl bg-white dark:bg-[#111a2e] p-5 border border-slate-200/70 dark:border-white/10 shadow-sm space-y-3"
          >
            <h2 className="text-sm font-bold">Post Double-Entry Journal</h2>
            <input type="date" value={jeForm.entry_date} onChange={(e) => setJeForm({ ...jeForm, entry_date: e.target.value })} className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2 text-xs" required />
            <input placeholder="Description (e.g. Monthly office rent)" value={jeForm.description} onChange={(e) => setJeForm({ ...jeForm, description: e.target.value })} className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2 text-xs" required />
            <select value={jeForm.debit_account_id} onChange={(e) => setJeForm({ ...jeForm, debit_account_id: e.target.value })} className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0e1629] px-3 py-2 text-xs" required>
              <option value="">Select Debit Account...</option>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.code} — {a.name}</option>)}
            </select>
            <select value={jeForm.credit_account_id} onChange={(e) => setJeForm({ ...jeForm, credit_account_id: e.target.value })} className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0e1629] px-3 py-2 text-xs" required>
              <option value="">Select Credit Account...</option>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.code} — {a.name}</option>)}
            </select>
            <input type="number" step="0.01" min="0.01" placeholder="Amount" value={jeForm.amount} onChange={(e) => setJeForm({ ...jeForm, amount: e.target.value })} className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2 text-xs" required />
            <button type="submit" disabled={postJeMut.isPending} className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 py-2 text-xs font-semibold">
              <PlusIcon className="h-4 w-4" /> Post Balanced Entry
            </button>
          </form>

          <div className="lg:col-span-2 rounded-3xl bg-white dark:bg-[#111a2e] p-5 border border-slate-200/70 dark:border-white/10 shadow-sm overflow-x-auto">
            <h2 className="text-sm font-bold mb-3">General Ledger Journal Entries</h2>
            <table className="w-full text-xs">
              <thead className="text-left text-slate-400 border-b border-slate-100 dark:border-white/10">
                <tr><th className="py-2">Entry #</th><th>Date</th><th>Description</th><th>Status</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                {(journalsQ.data?.items || []).map((j) => (
                  <tr key={j.id}>
                    <td className="py-2.5 font-mono font-semibold">{j.entry_number}</td>
                    <td>{j.entry_date}</td>
                    <td>{j.description}</td>
                    <td><span className="rounded-full bg-emerald-500/10 text-emerald-600 px-2 py-0.5 text-[10px] font-bold">{j.status}</span></td>
                  </tr>
                ))}
                {!journalsQ.data?.items?.length && <tr><td colSpan={4} className="py-6 text-center text-slate-400">No journal entries posted yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'ar_ap' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              createArApMut.mutate()
            }}
            className="rounded-3xl bg-white dark:bg-[#111a2e] p-5 border border-slate-200/70 dark:border-white/10 shadow-sm space-y-3"
          >
            <h2 className="text-sm font-bold">Add Receivable / Payable</h2>
            <select value={arForm.kind} onChange={(e) => setArForm({ ...arForm, kind: e.target.value })} className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0e1629] px-3 py-2 text-xs">
              <option value="RECEIVABLE">Accounts Receivable</option>
              <option value="PAYABLE">Accounts Payable</option>
            </select>
            <input placeholder="Counterparty" value={arForm.counterparty} onChange={(e) => setArForm({ ...arForm, counterparty: e.target.value })} className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2 text-xs" required />
            <input placeholder="Invoice #" value={arForm.invoice_number} onChange={(e) => setArForm({ ...arForm, invoice_number: e.target.value })} className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2 text-xs" required />
            <input type="date" value={arForm.due_date} onChange={(e) => setArForm({ ...arForm, due_date: e.target.value })} className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2 text-xs" required />
            <input type="number" step="0.01" min="0.01" placeholder="Amount" value={arForm.amount} onChange={(e) => setArForm({ ...arForm, amount: e.target.value })} className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2 text-xs" required />
            <button type="submit" className="w-full rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 py-2 text-xs font-semibold">Record Invoice</button>
          </form>
          <div className="lg:col-span-2 rounded-3xl bg-white dark:bg-[#111a2e] p-5 border border-slate-200/70 dark:border-white/10 shadow-sm overflow-x-auto">
            <h2 className="text-sm font-bold mb-3">Receivables &amp; Payables</h2>
            <table className="w-full text-xs">
              <thead className="text-left text-slate-400 border-b border-slate-100 dark:border-white/10">
                <tr><th className="py-2">Type</th><th>Counterparty</th><th>Invoice</th><th>Due</th><th>Remaining</th><th>Status</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                {(arApQ.data?.items || []).map((item) => (
                  <tr key={item.id}>
                    <td className="py-2.5 font-semibold">{item.kind}</td>
                    <td>{item.counterparty}</td>
                    <td>{item.invoice_number}</td>
                    <td>{item.due_date}</td>
                    <td>{item.remaining_amount.toLocaleString()}</td>
                    <td><span className="rounded-full bg-amber-500/10 text-amber-600 px-2 py-0.5 text-[10px] font-bold">{item.status}</span></td>
                  </tr>
                ))}
                {!arApQ.data?.items?.length && <tr><td colSpan={6} className="py-6 text-center text-slate-400">No open receivables or payables.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'budgets' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="rounded-3xl bg-white dark:bg-[#111a2e] p-5 border border-slate-200/70 dark:border-white/10 shadow-sm space-y-4">
            <h2 className="text-sm font-bold">Budget vs Actual</h2>
            <form onSubmit={(e) => { e.preventDefault(); createBudgetMut.mutate() }} className="grid grid-cols-3 gap-2">
              <input value={budgetForm.period_key} onChange={(e) => setBudgetForm({ ...budgetForm, period_key: e.target.value })} placeholder="YYYY-MM" className="rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2 text-xs" required />
              <input value={budgetForm.category} onChange={(e) => setBudgetForm({ ...budgetForm, category: e.target.value })} placeholder="Category" className="rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2 text-xs" required />
              <input type="number" value={budgetForm.planned_amount} onChange={(e) => setBudgetForm({ ...budgetForm, planned_amount: e.target.value })} placeholder="Planned" className="rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2 text-xs" required />
              <button type="submit" className="col-span-3 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 py-2 text-xs font-semibold">Save Budget Target</button>
            </form>
            <div className="space-y-2 text-xs">
              {(budgetsQ.data?.items || []).map((b) => (
                <div key={b.id} className="flex items-center justify-between rounded-2xl bg-slate-50 dark:bg-white/5 px-3 py-2.5">
                  <div><p className="font-semibold">{b.category} ({b.period_key})</p><p className="text-slate-400">Planned {b.planned_amount.toLocaleString()} · Actual {b.actual_amount.toLocaleString()}</p></div>
                  <span className="font-bold">{b.utilization_pct}%</span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-3xl bg-white dark:bg-[#111a2e] p-5 border border-slate-200/70 dark:border-white/10 shadow-sm space-y-4">
            <h2 className="text-sm font-bold">Fiscal Period Closing</h2>
            <div className="space-y-2 text-xs">
              {(periodsQ.data?.items || []).map((p) => (
                <div key={p.id} className="flex items-center justify-between rounded-2xl bg-slate-50 dark:bg-white/5 px-3 py-2.5">
                  <div><p className="font-semibold">{p.period_key}</p><p className="text-slate-400">{p.start_date} → {p.end_date}</p></div>
                  {p.status === 'OPEN' ? (
                    <button onClick={() => closePeriodMut.mutate(p.period_key)} className="inline-flex items-center gap-1 rounded-full bg-slate-900 text-white px-3 py-1 text-[11px] font-semibold">
                      <LockClosedIcon className="h-3.5 w-3.5" /> Close Period
                    </button>
                  ) : (
                    <span className="rounded-full bg-rose-500/10 text-rose-600 px-2.5 py-0.5 text-[10px] font-bold">CLOSED</span>
                  )}
                </div>
              ))}
              {!periodsQ.data?.items?.length && <p className="text-slate-400">Periods are created automatically when posting journal entries.</p>}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
