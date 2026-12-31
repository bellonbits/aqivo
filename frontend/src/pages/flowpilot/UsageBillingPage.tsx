import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { AlertTriangle, CheckCircle2, CreditCard, Download, RefreshCw, ShieldCheck } from 'lucide-react'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'

const BILLING_TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'usage', label: 'Usage' },
  { id: 'subscription', label: 'Subscription' },
  { id: 'invoices', label: 'Invoices' },
  { id: 'payment-methods', label: 'Payment Methods' },
  { id: 'settings', label: 'Billing Settings' },
] as const

export function UsageBillingPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const [tab, setTab] = useState<(typeof BILLING_TABS)[number]['id']>('overview')
  const [billingEmail, setBillingEmail] = useState('')
  const [alertThreshold, setAlertThreshold] = useState(80)

  const ovQ = useQuery({ queryKey: ['bill-overview'], queryFn: () => api.get<any>('/billing/overview') })
  const subQ = useQuery({ queryKey: ['bill-sub'], queryFn: () => api.get<any>('/billing/subscription') })
  const plansQ = useQuery({ queryKey: ['bill-plans'], queryFn: () => api.get<{ items: any[] }>('/billing/plans') })
  const usageQ = useQuery({ queryKey: ['bill-usage'], queryFn: () => api.get<any>('/billing/usage') })
  const brkQ = useQuery({ queryKey: ['bill-breakdown'], queryFn: () => api.get<any>('/billing/usage/breakdown') })
  const entQ = useQuery({ queryKey: ['bill-entitlements'], queryFn: () => api.get<{ items: any[] }>('/billing/entitlements') })
  const invQ = useQuery({ queryKey: ['bill-invoices'], queryFn: () => api.get<{ items: any[] }>('/billing/invoices') })
  const pmQ = useQuery({ queryKey: ['bill-pms'], queryFn: () => api.get<{ items: any[] }>('/billing/payment-methods') })
  const histQ = useQuery({ queryKey: ['bill-history'], queryFn: () => api.get<{ items: any[] }>('/billing/history') })

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ['bill-overview'] })
    void qc.invalidateQueries({ queryKey: ['bill-sub'] })
    void qc.invalidateQueries({ queryKey: ['bill-entitlements'] })
    void qc.invalidateQueries({ queryKey: ['bill-invoices'] })
    void qc.invalidateQueries({ queryKey: ['bill-history'] })
  }

  const changePlanMut = useMutation({
    mutationFn: ({ tier, isUpgrade }: { tier: string; isUpgrade: boolean }) =>
      api.post(`/billing/subscription/${isUpgrade ? 'upgrade' : 'downgrade'}`, { plan_tier: tier }),
    onSuccess: (res: any) => {
      toast.ok(`Switched to ${res.plan_tier} plan`)
      invalidate()
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const cancelMut = useMutation({
    mutationFn: () => api.post('/billing/subscription/cancel', {}),
    onSuccess: () => {
      toast.ok('Subscription cancelled')
      invalidate()
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const reactivateMut = useMutation({
    mutationFn: () => api.post('/billing/subscription/reactivate', {}),
    onSuccess: () => {
      toast.ok('Subscription reactivated')
      invalidate()
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const setupPmMut = useMutation({
    mutationFn: () => api.post<any>('/billing/payment-methods/setup', {}),
    onSuccess: (res) => toast.ok(res.message),
    onError: (e: Error) => toast.err(e.message),
  })

  const saveSettingsMut = useMutation({
    mutationFn: () => api.patch('/billing/settings', { billing_email: billingEmail || null, alert_threshold_pct: alertThreshold }),
    onSuccess: () => {
      toast.ok('Billing settings updated')
      invalidate()
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const ov = ovQ.data
  const sub = subQ.data
  const plans = plansQ.data?.items || []
  const entitlements = entQ.data?.items || []
  const daily = usageQ.data?.daily_series || []
  const provBrk = brkQ.data?.provider_breakdown || []
  const modBrk = brkQ.data?.module_breakdown || []
  const invoices = invQ.data?.items || []
  const paymentMethods = pmQ.data?.items || []
  const history = histQ.data?.items || []

  const downloadInvoice = (inv: any) => {
    const blob = new Blob([JSON.stringify(inv, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${inv.invoice_number}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#172033] dark:text-white">Usage &amp; Billing</h1>
          <p className="text-xs text-[#718096] dark:text-slate-400">
            Monitor organization subscription, metered consumption, AI expenditure, and invoices.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={invalidate}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] px-3 py-1.5 font-medium"
          >
            <RefreshCw className="size-3.5" /> Refresh
          </button>
          <button
            type="button"
            onClick={() => setTab('subscription')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0095D4] text-white px-3.5 py-1.5 font-semibold hover:bg-[#007fb5]"
          >
            <CreditCard className="size-3.5" /> Manage Subscription
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto border-b border-[#E7ECF2] dark:border-white/10 pb-px text-xs">
        {BILLING_TABS.map((t) => {
          const active = tab === t.id
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`shrink-0 border-b-2 px-3 py-2 font-medium transition ${
                active
                  ? 'border-[#0095D4] text-[#0095D4]'
                  : 'border-transparent text-[#718096] hover:text-[#172033] dark:hover:text-white'
              }`}
            >
              {t.label}
            </button>
          )
        })}
      </div>

      {/* Warnings */}
      {Boolean(ov?.warnings?.length) && (
        <div className="rounded-xl border border-amber-300 dark:border-amber-500/30 bg-amber-50/70 dark:bg-amber-500/10 p-3.5 space-y-1 text-xs">
          <p className="font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
            <AlertTriangle className="size-4" /> Usage Alerts
          </p>
          {(ov.warnings as string[]).map((w, i) => (
            <p key={i} className="text-amber-700 dark:text-amber-200">{w}</p>
          ))}
        </div>
      )}

      {/* Tab 1: Overview */}
      {tab === 'overview' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 text-xs">
            <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] p-4">
              <p className="text-[#718096]">Current Subscription</p>
              <p className="mt-1 text-xl font-semibold text-[#172033] dark:text-white">{ov?.plan_name || 'Growth'}</p>
              <p className="mt-1 text-[11px] text-emerald-600 font-semibold">{ov?.subscription_status || 'ACTIVE'}</p>
            </div>
            <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] p-4">
              <p className="text-[#718096]">Customer Billed Plan</p>
              <p className="mt-1 text-xl font-semibold text-[#172033] dark:text-white">
                KSh {Number(ov?.current_period_charges_kes ?? 0).toLocaleString()}
              </p>
              <p className="mt-1 text-[11px] text-[#718096]">
                Renews {ov?.current_period_end ? new Date(ov.current_period_end).toLocaleDateString() : '—'}
              </p>
            </div>
            <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] p-4">
              <p className="text-[#718096]">Provider AI Expenditure (30d)</p>
              <p className="mt-1 text-xl font-semibold text-[#0095D4]">
                KSh {Number(ov?.provider_expenditure_kes ?? 0).toLocaleString()}
              </p>
              <p className="mt-1 text-[11px] text-[#718096]">
                Cap: KSh {Number(ov?.monthly_spend_cap_kes ?? 0).toLocaleString()}
              </p>
            </div>
            <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] p-4">
              <p className="text-[#718096]">Outstanding Balance</p>
              <p className="mt-1 text-xl font-semibold text-[#172033] dark:text-white">
                KSh {Number(ov?.outstanding_balance_kes ?? 0).toLocaleString()}
              </p>
              <p className="mt-1 text-[11px] text-[#718096]">Payment status: {ov?.payment_status || 'ACTIVE'}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 text-xs">
            <div className="lg:col-span-7 rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-3">
              <h2 className="text-sm font-semibold text-[#172033] dark:text-white">30-Day Metered Activity</h2>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={daily}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.2)" />
                    <XAxis dataKey="date" tickFormatter={(v) => String(v).slice(5)} tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 10 }} allowDecimals={false} />
                    <Tooltip />
                    <Area type="monotone" dataKey="actions" stroke="#0095D4" fill="#00BFFF" fillOpacity={0.18} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-5 rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-3">
              <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Plan Entitlements</h2>
              <div className="space-y-2.5">
                {entitlements.map((e) => (
                  <div key={e.label} className="space-y-1">
                    <div className="flex justify-between">
                      <span className="font-medium">{e.label}</span>
                      <span className="font-mono text-[#718096]">
                        {e.used} / {e.limit} ({e.pct}%)
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-100 dark:bg-white/10 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          e.status === 'REACHED' ? 'bg-rose-500' : e.status === 'APPROACHING' ? 'bg-amber-500' : 'bg-[#0095D4]'
                        }`}
                        style={{ width: `${e.pct}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Usage */}
      {tab === 'usage' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 text-xs">
          <div className="lg:col-span-6 rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#172033] dark:text-white">AI Provider Expenditure</h2>
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-[#E7ECF2] dark:border-white/10 text-[11px] text-[#718096]">
                  <th className="py-2">Provider / Model</th>
                  <th className="py-2 text-right">Actions</th>
                  <th className="py-2 text-right">Tokens</th>
                  <th className="py-2 text-right">Provider Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7ECF2] dark:divide-white/5">
                {provBrk.map((p: any, i: number) => (
                  <tr key={i}>
                    <td className="py-2 font-mono">{p.provider} · {p.model_name}</td>
                    <td className="py-2 text-right">{p.actions}</td>
                    <td className="py-2 text-right">{Number(p.tokens || 0).toLocaleString()}</td>
                    <td className="py-2 text-right font-semibold">KSh {Number(p.cost_kes || 0).toLocaleString()}</td>
                  </tr>
                ))}
                {provBrk.length === 0 && (
                  <tr><td colSpan={4} className="py-8 text-center text-[#718096]">No AI usage metered yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="lg:col-span-6 rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Metered Usage by Action Type</h2>
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-[#E7ECF2] dark:border-white/10 text-[11px] text-[#718096]">
                  <th className="py-2">Meter Identifier</th>
                  <th className="py-2 text-right">Quantity</th>
                  <th className="py-2 text-right">Provider Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7ECF2] dark:divide-white/5">
                {modBrk.map((m: any) => (
                  <tr key={m.action_type}>
                    <td className="py-2 font-mono">{m.action_type}</td>
                    <td className="py-2 text-right">{m.quantity}</td>
                    <td className="py-2 text-right font-semibold">KSh {Number(m.provider_cost_kes || 0).toLocaleString()}</td>
                  </tr>
                ))}
                {modBrk.length === 0 && (
                  <tr><td colSpan={3} className="py-8 text-center text-[#718096]">No metered events recorded yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 3: Subscription */}
      {tab === 'subscription' && (
        <div className="space-y-5 text-xs">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {plans.map((p) => {
              const isCurrent = sub?.plan_tier === p.plan_tier
              const isUpgrade = (p.monthly_price || 0) >= (sub?.monthly_price || 0)
              return (
                <div
                  key={p.plan_tier}
                  className={`flex flex-col justify-between rounded-xl border p-5 space-y-4 ${
                    isCurrent
                      ? 'border-[#0095D4] bg-[#0095D4]/5'
                      : 'border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e]'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-[#172033] dark:text-white">{p.plan_tier}</h3>
                      {isCurrent && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#0095D4]">
                          <CheckCircle2 className="size-3.5" /> Current
                        </span>
                      )}
                    </div>
                    <p className="text-xl font-bold text-[#172033] dark:text-white">
                      KSh {Number(p.monthly_price).toLocaleString()} <span className="text-[11px] font-normal text-[#718096]">/ mo</span>
                    </p>
                    <ul className="space-y-1 text-[11px] text-[#718096]">
                      <li>{p.ai_actions_limit.toLocaleString()} AI actions / mo</li>
                      <li>{p.workflow_runs_limit.toLocaleString()} workflow runs / mo</li>
                      <li>{p.workflows_limit} active workflows</li>
                      <li>Spend cap: KSh {Number(p.monthly_spend_cap).toLocaleString()}</li>
                    </ul>
                  </div>

                  {!isCurrent && (
                    <button
                      type="button"
                      disabled={changePlanMut.isPending}
                      onClick={() => changePlanMut.mutate({ tier: p.plan_tier, isUpgrade })}
                      className="w-full rounded-lg bg-[#0095D4] text-white py-2 font-semibold hover:bg-[#007fb5]"
                    >
                      {isUpgrade ? `Upgrade to ${p.plan_tier}` : `Switch to ${p.plan_tier}`}
                    </button>
                  )}
                </div>
              )
            })}
          </div>

          <div className="flex items-center justify-between rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] p-4">
            <div>
              <p className="font-semibold text-[#172033] dark:text-white">Subscription Lifecycle</p>
              <p className="text-[#718096]">Status: {sub?.status || 'ACTIVE'}</p>
            </div>
            {sub?.status === 'CANCELLED' ? (
              <button
                type="button"
                onClick={() => reactivateMut.mutate()}
                className="rounded-lg bg-emerald-600 text-white px-3.5 py-1.5 font-semibold"
              >
                Reactivate Subscription
              </button>
            ) : (
              <button
                type="button"
                onClick={() => cancelMut.mutate()}
                className="rounded-lg border border-rose-300 text-rose-600 px-3.5 py-1.5 font-semibold"
              >
                Cancel Subscription
              </button>
            )}
          </div>
        </div>
      )}

      {/* Tab 4: Invoices */}
      {tab === 'invoices' && (
        <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] overflow-x-auto text-xs">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-[#E7ECF2] dark:border-white/10 text-[11px] text-[#718096]">
                <th className="py-2.5 px-4">Invoice #</th>
                <th className="py-2.5 px-3">Period</th>
                <th className="py-2.5 px-3">Description</th>
                <th className="py-2.5 px-3">Amount</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Download</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E7ECF2] dark:divide-white/5">
              {invoices.map((inv) => (
                <tr key={inv.id}>
                  <td className="py-2.5 px-4 font-mono font-semibold text-[#0095D4]">{inv.invoice_number}</td>
                  <td className="py-2.5 px-3">{inv.billing_period}</td>
                  <td className="py-2.5 px-3 text-[#718096]">{inv.description}</td>
                  <td className="py-2.5 px-3 font-mono font-semibold">
                    {inv.currency} {Number(inv.amount).toLocaleString()}
                  </td>
                  <td className="py-2.5 px-3">{inv.status}</td>
                  <td className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => downloadInvoice(inv)}
                      className="inline-flex items-center gap-1 rounded border px-2.5 py-1 hover:bg-slate-50 dark:hover:bg-white/5"
                    >
                      <Download className="size-3" /> JSON
                    </button>
                  </td>
                </tr>
              ))}
              {invoices.length === 0 && (
                <tr><td colSpan={6} className="py-10 text-center text-[#718096]">No billing invoices generated yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Tab 5: Payment Methods */}
      {tab === 'payment-methods' && (
        <div className="space-y-4 text-xs">
          <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="size-4 text-[#0095D4]" />
                <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Configured Payment Channels</h2>
              </div>
              <button
                type="button"
                onClick={() => setupPmMut.mutate()}
                className="rounded-lg bg-[#0095D4] text-white px-3 py-1.5 font-semibold"
              >
                Initialize Tokenized Setup
              </button>
            </div>
            <div className="space-y-2">
              {paymentMethods.map((pm) => (
                <div key={pm.id} className="flex items-center justify-between rounded-lg border border-[#E7ECF2] dark:border-white/10 px-4 py-3">
                  <div>
                    <p className="font-semibold text-[#172033] dark:text-white">{pm.type}</p>
                    <p className="text-[11px] text-[#718096]">{pm.provider}</p>
                  </div>
                  <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-600">
                    {pm.is_default ? 'Default' : pm.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Tab 6: Billing Settings & History */}
      {tab === 'settings' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 text-xs">
          <div className="lg:col-span-5 rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Billing Preferences</h2>
            <div>
              <label className="text-[11px] text-[#718096]">Billing Contact Email</label>
              <input
                value={billingEmail}
                onChange={(e) => setBillingEmail(e.target.value)}
                placeholder="finance@company.com"
                className="mt-1 w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-3 py-2"
              />
            </div>
            <div>
              <label className="text-[11px] text-[#718096]">Usage Alert Threshold (%)</label>
              <input
                type="number"
                value={alertThreshold}
                onChange={(e) => setAlertThreshold(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-3 py-2"
              />
            </div>
            <button
              type="button"
              onClick={() => saveSettingsMut.mutate()}
              className="rounded-lg bg-[#0095D4] text-white px-4 py-2 font-semibold"
            >
              Save Settings
            </button>
          </div>

          <div className="lg:col-span-7 rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Billing Activity History</h2>
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {history.map((h) => (
                <div key={h.id} className="flex items-center justify-between rounded-lg bg-slate-50 dark:bg-white/5 px-3 py-2">
                  <div>
                    <p className="font-semibold">{h.event_type}</p>
                    <p className="text-[11px] text-[#718096]">{h.description}</p>
                  </div>
                  <span className="font-mono font-semibold">
                    {h.currency} {Number(h.amount).toLocaleString()}
                  </span>
                </div>
              ))}
              {history.length === 0 && <p className="py-6 text-center text-[#718096]">No billing events recorded yet.</p>}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default UsageBillingPage
