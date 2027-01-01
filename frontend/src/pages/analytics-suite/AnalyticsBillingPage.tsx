import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts'
import {
  ArrowLeft,
  Bell,
  Building2,
  CreditCard,
  FileText,
  RefreshCw,
  Settings,
} from 'lucide-react'
import { useBusiness } from '@/hooks/useBusiness'
import { useToast } from '@/hooks/useToast'
import { fmtDate } from '@/lib/format'
import {
  PageHeader,
  MetricCard,
  ChartContainer,
  DataTable,
  StatusIndicator,
  ConfirmationModal,
  EmptyState,
} from '@/components/analytics/AnalyticsUI'
import type { BillingTab } from '@/features/billing/types'
import { billingApi } from '@/features/billing/services/billingApi'
import { BillingNotice } from '@/features/billing/components/BillingNotice'

const BILLING_NAV: Array<{ id: BillingTab; label: string; path: string }> = [
  { id: 'overview', label: 'Overview', path: '/analytics-suite/billing/overview' },
  { id: 'plans', label: 'Plans', path: '/analytics-suite/billing/plans' },
  { id: 'subscription', label: 'Subscription', path: '/analytics-suite/billing/subscription' },
  { id: 'usage', label: 'Usage', path: '/analytics-suite/billing/usage' },
  { id: 'usage-analytics', label: 'Usage Analytics', path: '/analytics-suite/billing/usage/analytics' },
  { id: 'usage-ai', label: 'AI Usage', path: '/analytics-suite/billing/usage/ai' },
  { id: 'usage-api', label: 'API Usage', path: '/analytics-suite/billing/usage/api' },
  { id: 'usage-data', label: 'Data Usage', path: '/analytics-suite/billing/usage/data' },
  { id: 'usage-storage', label: 'Storage', path: '/analytics-suite/billing/usage/storage' },
  { id: 'usage-seats', label: 'Seats', path: '/analytics-suite/billing/usage/seats' },
  { id: 'limits', label: 'Limits & Quotas', path: '/analytics-suite/billing/limits' },
  { id: 'invoices', label: 'Invoices', path: '/analytics-suite/billing/invoices' },
  { id: 'payments', label: 'Payments', path: '/analytics-suite/billing/payments' },
  { id: 'payment-methods', label: 'Payment Methods', path: '/analytics-suite/billing/payment-methods' },
  { id: 'billing-profile', label: 'Billing Profile', path: '/analytics-suite/billing/billing-profile' },
  { id: 'tax', label: 'Tax', path: '/analytics-suite/billing/tax' },
  { id: 'notifications', label: 'Notifications', path: '/analytics-suite/billing/notifications' },
  { id: 'settings', label: 'Settings', path: '/analytics-suite/billing/settings' },
]

function billingTabFromPath(pathname: string): BillingTab {
  if (/\/billing\/plans\/[^/]+$/.test(pathname)) return 'plan-detail'
  if (/\/billing\/invoices\/[^/]+$/.test(pathname)) return 'invoice-detail'
  if (pathname.endsWith('/plans')) return 'plans'
  if (pathname.endsWith('/subscription/change')) return 'sub-change'
  if (pathname.endsWith('/subscription/cancel')) return 'sub-cancel'
  if (pathname.endsWith('/subscription/history')) return 'sub-history'
  if (pathname.endsWith('/subscription')) return 'subscription'
  if (pathname.endsWith('/usage/analytics')) return 'usage-analytics'
  if (pathname.endsWith('/usage/ai')) return 'usage-ai'
  if (pathname.endsWith('/usage/api')) return 'usage-api'
  if (pathname.endsWith('/usage/data')) return 'usage-data'
  if (pathname.endsWith('/usage/storage')) return 'usage-storage'
  if (pathname.endsWith('/usage/seats')) return 'usage-seats'
  if (pathname.endsWith('/usage')) return 'usage'
  if (pathname.endsWith('/limits')) return 'limits'
  if (pathname.endsWith('/quotas')) return 'quotas'
  if (pathname.endsWith('/invoices')) return 'invoices'
  if (pathname.endsWith('/payments')) return 'payments'
  if (pathname.endsWith('/payment-methods')) return 'payment-methods'
  if (pathname.endsWith('/billing-profile')) return 'billing-profile'
  if (pathname.endsWith('/tax')) return 'tax'
  if (pathname.endsWith('/notifications')) return 'notifications'
  if (pathname.endsWith('/settings')) return 'settings'
  return 'overview'
}

export default function AnalyticsBillingPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const loc = useLocation()
  const navigate = useNavigate()
  const { business } = useBusiness()
  const { planId, invoiceId } = useParams<{ planId?: string; invoiceId?: string }>()

  const [tab, setTab] = useState<BillingTab>(() => billingTabFromPath(loc.pathname))
  useEffect(() => {
    setTab(billingTabFromPath(loc.pathname))
  }, [loc.pathname])

  const [cancelOpen, setCancelOpen] = useState(false)
  const [spendCap, setSpendCap] = useState('')
  const [pmProvider, setPmProvider] = useState('MPESA')
  const [pmLabel, setPmLabel] = useState('')
  const [invSearch, setInvSearch] = useState('')

  const overviewQ = useQuery({ queryKey: ['billing-overview'], queryFn: () => billingApi.getOverview() })
  const subQ = useQuery({ queryKey: ['billing-sub'], queryFn: () => billingApi.getSubscription() })
  const plansQ = useQuery({ queryKey: ['billing-plans'], queryFn: () => billingApi.listPlans() })
  const usageQ = useQuery({ queryKey: ['billing-usage'], queryFn: () => billingApi.getUsage() })
  const breakdownQ = useQuery({ queryKey: ['billing-breakdown'], queryFn: () => billingApi.getUsageBreakdown() })
  const entQ = useQuery({ queryKey: ['billing-entitlements'], queryFn: () => billingApi.getEntitlements() })
  const invQ = useQuery({ queryKey: ['billing-invoices'], queryFn: () => billingApi.listInvoices() })
  const invDetailQ = useQuery({
    queryKey: ['billing-invoice-detail', invoiceId],
    queryFn: () => billingApi.getInvoiceDetail(invoiceId!),
    enabled: Boolean(invoiceId) && tab === 'invoice-detail',
  })
  const pmQ = useQuery({ queryKey: ['billing-pms'], queryFn: () => billingApi.listPaymentMethods() })
  const histQ = useQuery({ queryKey: ['billing-history'], queryFn: () => billingApi.getHistory() })
  const readinessQ = useQuery({ queryKey: ['ent-readiness', 'billing'], queryFn: () => billingApi.getReadiness() })

  const invalidateBilling = () => {
    void qc.invalidateQueries({ queryKey: ['billing-overview'] })
    void qc.invalidateQueries({ queryKey: ['billing-sub'] })
    void qc.invalidateQueries({ queryKey: ['billing-entitlements'] })
    void qc.invalidateQueries({ queryKey: ['billing-invoices'] })
    void qc.invalidateQueries({ queryKey: ['billing-history'] })
  }

  const upgradeMut = useMutation({
    mutationFn: (tier: string) => billingApi.upgradePlan(tier),
    onSuccess: () => {
      toast.ok('Subscription upgraded')
      invalidateBilling()
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const downgradeMut = useMutation({
    mutationFn: (tier: string) => billingApi.downgradePlan(tier),
    onSuccess: () => {
      toast.ok('Subscription downgraded')
      invalidateBilling()
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const cancelMut = useMutation({
    mutationFn: () => billingApi.cancelSubscription('User requested cancellation'),
    onSuccess: () => {
      toast.ok('Subscription cancelled')
      setCancelOpen(false)
      invalidateBilling()
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const reactivateMut = useMutation({
    mutationFn: () => billingApi.reactivateSubscription(),
    onSuccess: () => {
      toast.ok('Subscription reactivated')
      invalidateBilling()
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const pmMut = useMutation({
    mutationFn: () => billingApi.setupPaymentMethod({ provider: pmProvider, label: pmLabel || pmProvider }),
    onSuccess: () => {
      toast.ok('Payment method configured')
      setPmLabel('')
      void qc.invalidateQueries({ queryKey: ['billing-pms'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const settingsMut = useMutation({
    mutationFn: () => billingApi.updateSettings({ monthly_spend_cap: Number(spendCap) }),
    onSuccess: () => {
      toast.ok('Billing settings updated')
      setSpendCap('')
      invalidateBilling()
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const ov = overviewQ.data
  const sub = subQ.data
  const plans = plansQ.data?.items || []
  const entitlements = entQ.data?.items || []
  const invoices = useMemo(() => {
    const raw = invQ.data?.items || []
    if (!invSearch.trim()) return raw
    const q = invSearch.toLowerCase()
    return raw.filter((i) => i.invoice_number.toLowerCase().includes(q) || String(i.description || '').toLowerCase().includes(q))
  }, [invQ.data?.items, invSearch])
  const readinessM = readinessQ.data?.metering
  const selectedPlan = plans.find((p) => p.plan_tier.toLowerCase() === String(planId || '').toLowerCase())

  return (
    <div className="space-y-5">
      <PageHeader
        title="Usage & Billing"
        description="Transparent usage metering, subscription lifecycle, quota limits, invoices, and payment methods."
        actions={
          <button
            type="button"
            onClick={() => {
              invalidateBilling()
              void qc.invalidateQueries({ queryKey: ['billing-usage'] })
            }}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-3 py-1.5 text-xs font-medium hover:bg-[#F7F9FC] dark:hover:bg-white/5"
          >
            <RefreshCw className={`size-3.5 ${overviewQ.isFetching ? 'animate-spin' : ''}`} /> Refresh
          </button>
        }
      />

      {/* Route-synced Billing Navigation */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-[#E7ECF2] dark:border-white/10 pb-2">
        {BILLING_NAV.map((item) => {
          const active =
            tab === item.id ||
            (tab === 'plan-detail' && item.id === 'plans') ||
            (tab === 'invoice-detail' && item.id === 'invoices') ||
            ((tab === 'sub-change' || tab === 'sub-cancel' || tab === 'sub-history') && item.id === 'subscription') ||
            (tab === 'quotas' && item.id === 'limits')
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id)
                navigate(item.path)
              }}
              className={`shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                active ? 'bg-[#00BFFF]/15 text-[#0095D4] dark:text-[#02CCFE]' : 'text-[#718096] hover:text-[#172033] dark:hover:text-white'
              }`}
            >
              {item.label}
            </button>
          )
        })}
      </div>

      {/* 1. OVERVIEW */}
      {tab === 'overview' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <MetricCard
              label="Current Plan"
              value={ov?.plan_name || sub?.plan_tier || 'Growth'}
              comparison={`Status: ${ov?.subscription_status || sub?.status || 'ACTIVE'}`}
              status="positive"
            />
            <MetricCard
              label={`Period Charges (${ov?.currency || 'KES'})`}
              value={Number(ov?.current_period_charges_kes ?? 0).toLocaleString()}
              comparison={`Spend cap: ${Number(ov?.monthly_spend_cap_kes ?? 0).toLocaleString()} ${ov?.currency || 'KES'}`}
            />
            <MetricCard
              label="30d AI Expenditure"
              value={`${ov?.currency || 'KES'} ${Number(ov?.provider_expenditure_kes ?? 0).toLocaleString()}`}
              comparison={`${ov?.usage?.ai_actions_30d ?? 0} AI actions`}
            />
            <MetricCard
              label="Analytics Assets & Seats"
              value={`${readinessM?.datasets ?? 0} datasets / ${readinessM?.members ?? 0} seats`}
              comparison={`${readinessM?.ingested_records ?? 0} ingested records`}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <ChartContainer title="30-Day Metered Usage Trend" subtitle="Persisted daily usage records">
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={usageQ.data?.daily_series || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#718096' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#718096' }} />
                    <Tooltip />
                    <Area type="monotone" dataKey="ai_actions" name="AI Actions" stroke="#00BFFF" fill="#00BFFF" fillOpacity={0.18} strokeWidth={2} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </ChartContainer>

            <ChartContainer title="Quota Utilization" subtitle="Live entitlements from /billing/entitlements">
              <div className="space-y-2.5 text-xs">
                {entitlements.slice(0, 5).map((e) => (
                  <div key={e.label} className="space-y-1">
                    <div className="flex justify-between">
                      <span className="font-medium">{e.label}</span>
                      <span className="text-[#718096] tabular-nums">{e.used.toLocaleString()} / {e.limit.toLocaleString()} ({e.pct}%)</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-[#E7ECF2] dark:bg-white/10 overflow-hidden">
                      <div className={`h-full ${e.status === 'REACHED' ? 'bg-rose-500' : e.status === 'APPROACHING' ? 'bg-amber-500' : 'bg-[#00BFFF]'}`} style={{ width: `${Math.min(100, e.pct)}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </ChartContainer>
          </div>
        </div>
      )}

      {/* 2. PLANS & PLAN DETAIL */}
      {tab === 'plans' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {plans.map((p) => {
            const isCurrent = p.plan_tier === (sub?.plan_tier || ov?.plan_name)
            return (
              <div key={p.plan_tier} className={`rounded-lg border p-5 space-y-3 text-xs bg-white dark:bg-[#101A2B] ${isCurrent ? 'border-[#00BFFF]' : 'border-[#E7ECF2] dark:border-white/10'}`}>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold">{p.plan_tier}</span>
                  {isCurrent && <StatusIndicator status="success" label="Current Plan" />}
                </div>
                <div className="text-xl font-bold tabular-nums">
                  {p.currency} {Number(p.monthly_price).toLocaleString()} <span className="text-xs font-normal text-[#718096]">/ mo</span>
                </div>
                <div className="space-y-1 text-[#718096]">
                  <div>AI Actions: {p.ai_actions_limit.toLocaleString()} / mo</div>
                  <div>Workflow Runs: {(p.workflow_runs_limit ?? 0).toLocaleString()} / mo</div>
                  <div>Spend Cap: {p.currency} {Number(p.monthly_spend_cap ?? 0).toLocaleString()}</div>
                </div>
                <div className="flex gap-2 pt-2">
                  <button type="button" onClick={() => navigate(`/analytics-suite/billing/plans/${p.plan_tier}`)} className="rounded-md border border-[#E7ECF2] dark:border-white/10 px-3 py-1.5 font-medium">
                    Details
                  </button>
                  {!isCurrent && (
                    <button
                      type="button"
                      disabled={upgradeMut.isPending || downgradeMut.isPending}
                      onClick={() => (Number(p.monthly_price) >= Number(sub?.monthly_price ?? 0) ? upgradeMut.mutate(p.plan_tier) : downgradeMut.mutate(p.plan_tier))}
                      className="rounded-md bg-[#0095D4] text-white px-3 py-1.5 font-semibold disabled:opacity-50"
                    >
                      {Number(p.monthly_price) >= Number(sub?.monthly_price ?? 0) ? 'Upgrade' : 'Downgrade'}
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {tab === 'plan-detail' && (
        <div className="space-y-4">
          <button type="button" onClick={() => navigate('/analytics-suite/billing/plans')} className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0095D4] hover:underline">
            <ArrowLeft className="size-3.5" /> Back to Plans
          </button>
          {selectedPlan ? (
            <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3 text-xs">
              <h2 className="text-base font-semibold">{selectedPlan.plan_tier} Plan</h2>
              <p className="text-lg font-bold">{selectedPlan.currency} {Number(selectedPlan.monthly_price).toLocaleString()} / month</p>
              <p className="text-[#718096]">Includes {selectedPlan.ai_actions_limit.toLocaleString()} AI actions and {(selectedPlan.workflow_runs_limit ?? 0).toLocaleString()} workflow executions per month.</p>
            </div>
          ) : (
            <EmptyState title="Plan not found" description="Select a plan from the catalogue." />
          )}
        </div>
      )}

      {/* 3. SUBSCRIPTION MANAGEMENT */}
      {(tab === 'subscription' || tab === 'sub-change' || tab === 'sub-cancel') && (
        <div className="space-y-4">
          <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold">{sub?.plan_tier || 'Growth'} Subscription</h2>
                <p className="text-[#718096]">
                  Period: {sub?.current_period_start ? fmtDate(sub.current_period_start) : '—'} – {sub?.current_period_end ? fmtDate(sub.current_period_end) : '—'}
                </p>
              </div>
              <StatusIndicator status={sub?.status === 'ACTIVE' ? 'success' : 'warning'} label={sub?.status || 'ACTIVE'} />
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => navigate('/analytics-suite/billing/plans')} className="rounded-md bg-[#0095D4] text-white px-3 py-1.5 font-semibold">
                Change Plan
              </button>
              <button type="button" onClick={() => navigate('/analytics-suite/billing/subscription/history')} className="rounded-md border border-[#E7ECF2] dark:border-white/10 px-3 py-1.5 font-medium">
                View History
              </button>
              {sub?.status === 'CANCELLED' ? (
                <button type="button" onClick={() => reactivateMut.mutate()} className="rounded-md bg-emerald-600 text-white px-3 py-1.5 font-semibold">
                  Reactivate Subscription
                </button>
              ) : (
                <button type="button" onClick={() => setCancelOpen(true)} className="rounded-md border border-rose-300 text-rose-600 px-3 py-1.5 font-medium">
                  Cancel Subscription
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {tab === 'sub-history' && (
        <ChartContainer title="Subscription & Billing Event History" subtitle="Persisted events from /billing/history">
          <DataTable
            columns={[
              { key: 'type', label: 'Event' },
              { key: 'desc', label: 'Details' },
              { key: 'amount', label: 'Amount', align: 'right' },
              { key: 'date', label: 'Date', align: 'right' },
            ]}
            rows={(histQ.data?.items || []).map((h: any) => ({
              type: <span className="font-mono text-xs">{h.event_type}</span>,
              desc: <span className="text-[#718096]">{h.description}</span>,
              amount: `${h.currency || 'KES'} ${Number(h.amount || 0).toLocaleString()}`,
              date: <span className="text-[#718096]">{h.created_at ? fmtDate(h.created_at) : '—'}</span>,
            }))}
            emptyTitle="No subscription events recorded"
          />
        </ChartContainer>
      )}

      {/* 4. USAGE OVERVIEW & ANALYTICS */}
      {(tab === 'usage' || tab === 'usage-analytics') && (
        <div className="space-y-4">
          <ChartContainer title="Daily Metered Consumption (30d)" subtitle="Authoritative records from /billing/usage">
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={usageQ.data?.daily_series || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#718096' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#718096' }} />
                  <Tooltip />
                  <Bar dataKey="ai_actions" name="AI Actions" fill="#00BFFF" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartContainer>
        </div>
      )}

      {tab === 'usage-ai' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <MetricCard label="AI Actions (30d)" value={usageQ.data?.usage?.ai_actions_30d ?? 0} comparison={`Limit: ${usageQ.data?.usage?.ai_actions_limit ?? 0}`} />
            <MetricCard label="AI Cost (30d)" value={`${ov?.currency || 'KES'} ${Number(usageQ.data?.usage?.ai_cost_kes_30d ?? 0).toLocaleString()}`} />
            <MetricCard label="Providers Metered" value={(breakdownQ.data?.provider_breakdown || []).length} />
            <MetricCard label="Features Metered" value={(breakdownQ.data?.module_breakdown || []).length} />
          </div>
          <DataTable
            columns={[
              { key: 'action', label: 'AI Action Type' },
              { key: 'qty', label: 'Quantity', align: 'right' },
              { key: 'cost', label: 'Provider Cost (KES)', align: 'right' },
            ]}
            rows={(breakdownQ.data?.module_breakdown || []).map((m: any) => ({
              action: <span className="font-mono text-xs">{m.action_type}</span>,
              qty: m.quantity,
              cost: Number(m.provider_cost_kes || 0).toLocaleString(),
            }))}
            emptyTitle="No AI usage metered in the last 30 days"
          />
        </div>
      )}

      {tab === 'usage-api' && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <MetricCard label="Active API Keys" value={readinessM?.active_api_keys ?? 0} comparison="Scoped enterprise keys" />
          <MetricCard label="Audited API Events" value={readinessM?.audit_events ?? 0} />
          <MetricCard label="Saved Queries" value={readinessM?.saved_queries ?? 0} />
          <MetricCard label="Dashboards" value={readinessM?.dashboards ?? 0} />
        </div>
      )}

      {tab === 'usage-data' && (
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
          <MetricCard label="Ingested Records" value={readinessM?.ingested_records ?? 0} comparison="Validated & raw rows" />
          <MetricCard label="Governed Datasets" value={readinessM?.datasets ?? 0} />
          <MetricCard label="Trained ML Models" value={readinessM?.ml_models ?? 0} />
        </div>
      )}

      {tab === 'usage-storage' && (
        <BillingNotice
          title="Object & Warehouse Storage Metering"
          description="Dataset row counts are metered in Data Usage. Byte-level storage billing (GB used vs allowance) awaits a dedicated storage metering endpoint."
          requiredContract="Requires backend endpoint: GET /api/v1/billing/usage/storage"
        />
      )}

      {tab === 'usage-seats' && (
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
          <MetricCard label="Active Workspace Members" value={readinessM?.members ?? 0} comparison="From organization membership" />
          <MetricCard label="Seat Allowance" value={entitlements.find((e) => e.label === 'Team Members')?.limit ?? 50} />
          <MetricCard label="Seat Utilization" value={`${entitlements.find((e) => e.label === 'Team Members')?.pct ?? 0}%`} />
        </div>
      )}

      {/* 5. LIMITS & QUOTAS */}
      {(tab === 'limits' || tab === 'quotas') && (
        <ChartContainer title="Resource Quotas & Entitlements" subtitle="Live usage vs plan allowances">
          <DataTable
            columns={[
              { key: 'label', label: 'Resource' },
              { key: 'used', label: 'Used', align: 'right' },
              { key: 'limit', label: 'Allowance', align: 'right' },
              { key: 'pct', label: 'Utilization', align: 'right' },
              { key: 'status', label: 'Status', align: 'right' },
            ]}
            rows={entitlements.map((e) => ({
              label: <span className="font-medium">{e.label}</span>,
              used: e.used.toLocaleString(),
              limit: e.limit.toLocaleString(),
              pct: `${e.pct}%`,
              status: <StatusIndicator status={e.status === 'REACHED' ? 'failure' : e.status === 'APPROACHING' ? 'warning' : 'success'} label={e.status} />,
            }))}
          />
        </ChartContainer>
      )}

      {/* 6. INVOICES & INVOICE DETAIL */}
      {tab === 'invoices' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold flex items-center gap-1.5"><FileText className="size-4 text-[#0095D4]" /> Billing Invoices</h2>
            <input value={invSearch} onChange={(e) => setInvSearch(e.target.value)} placeholder="Search invoice..." className="rounded-md border border-[#E7ECF2] dark:border-white/10 px-3 py-1.5 text-xs outline-none w-52" />
          </div>
          <DataTable
            columns={[
              { key: 'num', label: 'Invoice #' },
              { key: 'period', label: 'Period' },
              { key: 'amount', label: 'Total', align: 'right' },
              { key: 'status', label: 'Status', align: 'right' },
            ]}
            rows={invoices.map((i) => ({
              num: (
                <button type="button" onClick={() => navigate(`/analytics-suite/billing/invoices/${i.id}`)} className="font-mono text-xs text-[#0095D4] hover:underline">
                  {i.invoice_number}
                </button>
              ),
              period: i.billing_period,
              amount: <span className="font-semibold tabular-nums">{i.currency} {i.amount.toLocaleString()}</span>,
              status: <StatusIndicator status={i.status === 'PAID' ? 'success' : 'warning'} label={i.status} />,
            }))}
            emptyTitle="No invoices issued yet"
          />
        </div>
      )}

      {tab === 'invoice-detail' && (
        <div className="space-y-4">
          <button type="button" onClick={() => navigate('/analytics-suite/billing/invoices')} className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0095D4] hover:underline">
            <ArrowLeft className="size-3.5" /> Back to Invoices
          </button>
          {invDetailQ.data ? (
            <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3 text-xs">
              <div className="flex justify-between">
                <h2 className="text-base font-semibold">{invDetailQ.data.invoice_number}</h2>
                <StatusIndicator status={invDetailQ.data.status === 'PAID' ? 'success' : 'warning'} label={invDetailQ.data.status} />
              </div>
              <div className="text-[#718096]">Issued: {invDetailQ.data.issue_date ? fmtDate(invDetailQ.data.issue_date) : '—'}</div>
              <DataTable
                columns={[
                  { key: 'desc', label: 'Line Item' },
                  { key: 'amt', label: 'Amount', align: 'right' },
                ]}
                rows={(invDetailQ.data.line_items || []).map((li: any) => ({
                  desc: li.description,
                  amt: `${invDetailQ.data.currency} ${Number(li.amount).toLocaleString()}`,
                }))}
              />
              <div className="text-right font-bold text-sm">
                Total: {invDetailQ.data.currency} {Number(invDetailQ.data.total).toLocaleString()}
              </div>
            </div>
          ) : (
            <EmptyState title="Invoice not found" description="Select an invoice from the list." />
          )}
        </div>
      )}

      {/* 7. PAYMENTS & PAYMENT METHODS */}
      {tab === 'payments' && (
        <DataTable
          columns={[
            { key: 'type', label: 'Payment Event' },
            { key: 'amount', label: 'Amount', align: 'right' },
            { key: 'date', label: 'Date', align: 'right' },
          ]}
          rows={(histQ.data?.items || []).filter((h: any) => Number(h.amount || 0) > 0).map((h: any) => ({
            type: h.description || h.event_type,
            amount: `${h.currency || 'KES'} ${Number(h.amount).toLocaleString()}`,
            date: h.created_at ? fmtDate(h.created_at) : '—',
          }))}
          emptyTitle="No payment transactions recorded"
        />
      )}

      {tab === 'payment-methods' && (
        <div className="space-y-4">
          <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3 text-xs">
            <h2 className="text-sm font-semibold flex items-center gap-1.5"><CreditCard className="size-4 text-[#0095D4]" /> Configure Payment Method (Tokenized)</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
              <select value={pmProvider} onChange={(e) => setPmProvider(e.target.value)} className="rounded-md border border-[#E7ECF2] dark:border-white/10 px-3 py-1.5 outline-none">
                <option value="MPESA">M-Pesa</option>
                <option value="CARD">Card (Tokenized)</option>
                <option value="BANK_TRANSFER">Bank Transfer</option>
              </select>
              <input value={pmLabel} onChange={(e) => setPmLabel(e.target.value)} placeholder="Label (e.g. Corporate Till)" className="rounded-md border border-[#E7ECF2] dark:border-white/10 px-3 py-1.5 outline-none" />
              <button type="button" disabled={pmMut.isPending} onClick={() => pmMut.mutate()} className="rounded-md bg-[#0095D4] text-white px-4 py-1.5 font-semibold">
                Save Method
              </button>
            </div>
          </div>
          <DataTable
            columns={[
              { key: 'provider', label: 'Provider' },
              { key: 'label', label: 'Label' },
              { key: 'status', label: 'Status', align: 'right' },
            ]}
            rows={(pmQ.data?.items || []).map((pm: any) => ({
              provider: <span className="font-semibold">{pm.provider || pm.type}</span>,
              label: pm.label || pm.masked_reference || '—',
              status: <StatusIndicator status="success" label={pm.status || 'Verified'} />,
            }))}
            emptyTitle="No payment methods configured"
          />
        </div>
      )}

      {/* 8. BILLING PROFILE, TAX, NOTIFICATIONS & SETTINGS */}
      {tab === 'billing-profile' && (
        <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-2 text-xs">
          <h2 className="text-sm font-semibold flex items-center gap-1.5"><Building2 className="size-4 text-[#0095D4]" /> Organization Billing Profile</h2>
          <div>Organization: <span className="font-semibold">{business?.name || 'Aqivo Workspace'}</span></div>
          <div>Billing Currency: <span className="font-semibold">{business?.currency || ov?.currency || 'KES'}</span></div>
          <div>Subscription Status: <span className="font-semibold">{sub?.status || 'ACTIVE'}</span></div>
        </div>
      )}

      {tab === 'tax' && (
        <BillingNotice
          title="Tax & KRA PIN Configuration"
          description="Tax rates and invoice tax amounts remain authoritative on the backend. Dedicated KRA PIN / VAT registration editing awaits a backend tax profile endpoint."
          requiredContract="Requires backend endpoint: /api/v1/billing/tax-profile"
        />
      )}

      {tab === 'notifications' && (
        <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-2 text-xs">
          <h2 className="text-sm font-semibold flex items-center gap-1.5"><Bell className="size-4 text-[#0095D4]" /> Quota &amp; Spend Warnings</h2>
          {(ov?.warnings || []).length > 0 ? (
            ov.warnings.map((w: string, idx: number) => <div key={idx} className="text-amber-600 font-medium">• {w}</div>)
          ) : (
            <div className="text-[#718096]">No active billing or quota warnings.</div>
          )}
        </div>
      )}

      {tab === 'settings' && (
        <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3 text-xs">
          <h2 className="text-sm font-semibold flex items-center gap-1.5"><Settings className="size-4 text-[#0095D4]" /> Billing Spend Cap Settings</h2>
          <div className="flex gap-2 max-w-md">
            <input
              type="number"
              value={spendCap}
              onChange={(e) => setSpendCap(e.target.value)}
              placeholder={`Current cap: ${ov?.monthly_spend_cap_kes ?? 0} ${ov?.currency || 'KES'}`}
              className="flex-1 rounded-md border border-[#E7ECF2] dark:border-white/10 px-3 py-1.5 outline-none"
            />
            <button type="button" disabled={!spendCap || settingsMut.isPending} onClick={() => settingsMut.mutate()} className="rounded-md bg-[#0095D4] text-white px-4 py-1.5 font-semibold disabled:opacity-50">
              Update Cap
            </button>
          </div>
        </div>
      )}

      <ConfirmationModal
        open={cancelOpen}
        title="Cancel Subscription"
        description="Cancel the active subscription? Existing organization data is preserved according to backend retention policy."
        confirmLabel="Confirm Cancellation"
        destructive
        onConfirm={() => cancelMut.mutate()}
        onCancel={() => setCancelOpen(false)}
      />
    </div>
  )
}
