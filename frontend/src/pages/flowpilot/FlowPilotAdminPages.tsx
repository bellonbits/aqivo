import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import {
  UsersIcon,
  BellIcon,
  CreditCardIcon,
  Cog6ToothIcon,
  CheckCircleIcon,
  KeyIcon,
  ExclamationTriangleIcon,
} from '@heroicons/react/24/outline'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'
import { isWebMCPAvailable } from '@/lib/webmcp'

export function TeamPermissionsPage() {
  const teamQ = useQuery({
    queryKey: ['fp-team'],
    queryFn: () => api.get<{ items: any[] }>('/flowpilot/team'),
  })

  const members = teamQ.data?.items || []

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">Team &amp; Permissions</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Role-based access control across workspace operators, finance reviewers, and admins.
        </p>
      </div>

      <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 overflow-x-auto">
        <div className="flex items-center gap-2 mb-4">
          <UsersIcon className="size-4 text-[#1d7afc]" />
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Workspace Members ({members.length})</h2>
        </div>
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-100 dark:border-white/10 text-[11px] font-medium text-slate-400">
              <th className="py-2.5">Name</th>
              <th className="py-2.5">Email</th>
              <th className="py-2.5">Role</th>
              <th className="py-2.5 text-right">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-white/5">
            {members.map((m) => (
              <tr key={m.id}>
                <td className="py-3 font-semibold text-slate-900 dark:text-white">{m.full_name}</td>
                <td className="py-3 text-slate-500">{m.email}</td>
                <td className="py-3">
                  <span className="rounded-full bg-slate-100 dark:bg-white/10 px-2.5 py-0.5 text-[10px] font-semibold">
                    {m.role}
                  </span>
                </td>
                <td className="py-3 text-right">
                  <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-600">
                    {m.is_active ? 'Active' : 'Inactive'}
                  </span>
                </td>
              </tr>
            ))}
            {!members.length && (
              <tr>
                <td colSpan={4} className="py-8 text-center text-slate-400">
                  No team members found for this workspace.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export function NotificationsPage() {
  const notifQ = useQuery({
    queryKey: ['fp-notifications'],
    queryFn: () => api.get<{ items: any[]; unread_count: number }>('/flowpilot/notifications'),
  })

  const items = notifQ.data?.items || []

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">Notifications</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Live alerts for pending approvals, disconnected integrations, and policy escalations.
          </p>
        </div>
        <span className="rounded-full bg-slate-100 dark:bg-white/10 px-3 py-1 text-xs font-semibold">
          {notifQ.data?.unread_count ?? 0} active
        </span>
      </div>

      <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] divide-y divide-slate-100 dark:divide-white/5">
        {items.map((n) => (
          <Link
            key={n.id}
            to={n.route || '/flowpilot/approvals'}
            className="flex items-center justify-between gap-3 p-4 hover:bg-slate-50/70 dark:hover:bg-white/5 transition text-xs"
          >
            <div className="flex items-start gap-3">
              <BellIcon className="size-4 text-[#1d7afc] shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-slate-900 dark:text-white">{n.title}</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{n.subtitle}</p>
              </div>
            </div>
            <span className="rounded-full bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400 px-2.5 py-0.5 text-[10px] font-semibold">
              {n.severity}
            </span>
          </Link>
        ))}
        {!items.length && (
          <div className="p-12 text-center text-xs text-slate-400">
            <CheckCircleIcon className="size-6 mx-auto mb-1.5 text-emerald-500" />
            All caught up — no pending alerts.
          </div>
        )}
      </div>
    </div>
  )
}

export function UsageBillingPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const billQ = useQuery({
    queryKey: ['fp-billing'],
    queryFn: () => api.get<any>('/flowpilot/billing'),
  })

  const planMut = useMutation({
    mutationFn: (plan_tier: string) => api.post<any>('/flowpilot/billing/plan', { plan_tier }),
    onSuccess: (res) => {
      toast.ok(`Switched to ${res.plan_name} plan`)
      void qc.invalidateQueries({ queryKey: ['fp-billing'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const d = billQ.data
  const u = d?.usage
  const pct = u?.ai_actions_limit ? Math.min(100, Math.round((u.ai_actions_30d / u.ai_actions_limit) * 100)) : 0
  const wfPct = u?.workflow_runs_limit ? Math.min(100, Math.round(((u.workflow_runs_30d ?? 0) / u.workflow_runs_limit) * 100)) : 0

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">Usage &amp; Billing</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          30-day AI action metering, token cost tracking, plan entitlements, and workspace billing history.
        </p>
      </div>

      {Boolean(d?.warnings?.length) && (
        <div className="rounded-2xl border border-amber-300 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 p-4 space-y-1 text-xs">
          <div className="flex items-center gap-2 font-semibold text-amber-800 dark:text-amber-300">
            <ExclamationTriangleIcon className="size-4" />
            <span>Usage Warnings</span>
          </div>
          {(d.warnings as string[]).map((w, idx) => (
            <p key={idx} className="text-amber-700 dark:text-amber-200">{w}</p>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-2">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <CreditCardIcon className="size-4 text-[#1d7afc]" />
            <span>Current Plan</span>
          </div>
          <p className="text-2xl font-bold text-slate-900 dark:text-white">{d?.plan_name || 'Growth'}</p>
          <p className="text-[11px] text-slate-400">
            KSh {Number(d?.monthly_price ?? 15000).toLocaleString()} / mo ·{' '}
            <span className="font-semibold text-emerald-600">{d?.subscription_status || 'ACTIVE'}</span>
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-2">
          <p className="text-xs text-slate-500">AI Actions (30 days)</p>
          <p className="text-2xl font-bold text-slate-900 dark:text-white">
            {u?.ai_actions_30d ?? 0} <span className="text-sm font-normal text-slate-400">/ {u?.ai_actions_limit ?? 500}</span>
          </p>
          <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-white/10 overflow-hidden">
            <div className="h-full rounded-full bg-[#1d7afc]" style={{ width: `${pct}%` }} />
          </div>
          <p className="text-[11px] text-slate-400">
            {(u?.total_tokens_30d ?? 0).toLocaleString()} tokens ({(u?.input_tokens_30d ?? 0).toLocaleString()} in / {(u?.output_tokens_30d ?? 0).toLocaleString()} out)
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-2">
          <p className="text-xs text-slate-500">Workflow Runs (30 days)</p>
          <p className="text-2xl font-bold text-slate-900 dark:text-white">
            {u?.workflow_runs_30d ?? 0} <span className="text-sm font-normal text-slate-400">/ {u?.workflow_runs_limit ?? 1000}</span>
          </p>
          <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-white/10 overflow-hidden">
            <div className="h-full rounded-full bg-emerald-500" style={{ width: `${wfPct}%` }} />
          </div>
          <p className="text-[11px] text-slate-400">
            {u?.cases_30d ?? 0}/{u?.cases_limit ?? 1000} cases &middot; {u?.invoices_30d ?? 0}/{u?.invoices_limit ?? 500} invoices
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-2">
          <p className="text-xs text-slate-500">AI Compute Spend (30 days)</p>
          <p className="text-2xl font-bold text-slate-900 dark:text-white">KSh {Number(u?.ai_cost_kes_30d ?? u?.ai_cost_usd_30d ?? 0).toLocaleString()}</p>
          <p className="text-[11px] text-slate-400">
            Cap: KSh {Number(d?.monthly_spend_cap ?? 50000).toLocaleString()}
          </p>
          <p className="text-[11px] text-slate-400">
            {u?.workflows_count ?? 0}/{u?.workflows_limit ?? 20} workflows &middot; {u?.integrations_count ?? 0}/{u?.integrations_limit ?? 10} integrations
          </p>
        </div>
      </div>

      {/* 30-Day Usage Chart + Provider Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 text-xs">
        <div className="lg:col-span-7 rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">30-Day Metered Activity</h2>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={d?.daily_series || []}>
                <XAxis dataKey="date" tickFormatter={(v) => String(v).slice(5)} tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} allowDecimals={false} />
                <Tooltip />
                <Area type="monotone" dataKey="actions" stroke="#1d7afc" fill="#1d7afc" fillOpacity={0.15} strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-3 overflow-x-auto">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Provider Cost Breakdown</h2>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 dark:border-white/10 text-[11px] text-slate-400">
                <th className="py-2">Provider / Model</th>
                <th className="py-2 text-right">Actions</th>
                <th className="py-2 text-right">Tokens</th>
                <th className="py-2 text-right">Cost</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/5">
              {(d?.provider_breakdown || []).map((p: any, idx: number) => (
                <tr key={idx}>
                  <td className="py-2.5 font-medium text-slate-900 dark:text-white">
                    {p.provider} <span className="text-[10px] text-slate-400">{p.model_name}</span>
                  </td>
                  <td className="py-2.5 text-right">{p.actions}</td>
                  <td className="py-2.5 text-right">{(p.input_tokens + p.output_tokens).toLocaleString()}</td>
                  <td className="py-2.5 text-right font-semibold">KSh {Number(p.cost_kes || 0).toLocaleString()}</td>
                </tr>
              ))}
              {!(d?.provider_breakdown || []).length && (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-slate-400">No metered actions recorded in the last 30 days.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Plan Entitlements & Billing History */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 text-xs">
        <div className="lg:col-span-6 rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Plan Tiers &amp; Entitlements</h2>
          <div className="grid grid-cols-2 gap-2.5">
            {(d?.plans || []).map((pl: any) => {
              const isCurrent = pl.tier === d?.plan_name
              return (
                <div
                  key={pl.tier}
                  className={`rounded-xl border p-3.5 space-y-1.5 ${
                    isCurrent ? 'border-[#1d7afc] bg-blue-500/5' : 'border-slate-200 dark:border-white/10'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900 dark:text-white">{pl.tier}</span>
                    <span className="font-bold">KSh {Number(pl.monthly_price).toLocaleString()}</span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    {pl.ai_actions_limit.toLocaleString()} AI actions · {pl.workflow_runs_limit.toLocaleString()} runs
                  </p>
                  <button
                    type="button"
                    disabled={isCurrent || planMut.isPending}
                    onClick={() => planMut.mutate(pl.tier)}
                    className={`w-full rounded-lg py-1.5 text-[11px] font-semibold transition ${
                      isCurrent
                        ? 'bg-slate-100 dark:bg-white/10 text-slate-400 cursor-default'
                        : 'bg-[#1d7afc] text-white hover:bg-[#1668db]'
                    }`}
                  >
                    {isCurrent ? 'Current Plan' : `Switch to ${pl.tier}`}
                  </button>
                </div>
              )
            })}
          </div>
        </div>

        <div className="lg:col-span-6 rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Billing History</h2>
          <div className="divide-y divide-slate-100 dark:divide-white/5 max-h-64 overflow-y-auto">
            {(d?.billing_events || []).map((ev: any) => (
              <div key={ev.id} className="flex items-center justify-between py-2.5">
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white">{ev.event_type}</p>
                  <p className="text-[11px] text-slate-400">{ev.description}</p>
                </div>
                <span className="font-semibold text-slate-900 dark:text-white">
                  {ev.currency} {Number(ev.amount || 0).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

export function SystemSettingsPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const webMcpReady = isWebMCPAvailable()
  const [keyName, setKeyName] = useState('')
  const [rawKey, setRawKey] = useState<string | null>(null)

  const keysQ = useQuery({ queryKey: ['fp-api-keys'], queryFn: () => api.get<{ items: any[] }>('/flowpilot/api-keys') })
  const healthQ = useQuery({ queryKey: ['fp-health'], queryFn: () => api.get<any>('/flowpilot/health') })

  const createKeyMut = useMutation({
    mutationFn: () => api.post<{ raw_key: string }>('/flowpilot/api-keys', { name: keyName }),
    onSuccess: (res) => {
      setRawKey(res.raw_key)
      setKeyName('')
      toast.ok('API key issued')
      void qc.invalidateQueries({ queryKey: ['fp-api-keys'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const revokeKeyMut = useMutation({
    mutationFn: (id: string) => api.del(`/flowpilot/api-keys/${id}`),
    onSuccess: () => {
      toast.ok('API key revoked')
      void qc.invalidateQueries({ queryKey: ['fp-api-keys'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">System Settings</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Workspace security guardrails, API keys, circuit-breaker health, and Google WebMCP browser integration.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-xs">
        <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Cog6ToothIcon className="size-4 text-[#1d7afc]" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Operational Guardrails</h2>
          </div>
          <div className="space-y-2 text-slate-600 dark:text-slate-300">
            <p>✓ Inbound emails are parsed as untrusted data (prompt-injection defense active).</p>
            <p>✓ Financial approvals and outbound customer replies require human authorization.</p>
            <p>✓ Append-only audit trail enabled for all workflow and AI decisions.</p>
          </div>
          <Link to="/flowpilot/ai-config" className="inline-block font-semibold text-[#1d7afc] hover:underline">
            Configure AI Provider &amp; Refund Policies &rarr;
          </Link>
        </div>

        <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Resilience &amp; WebMCP</h2>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                webMcpReady ? 'bg-emerald-500/15 text-emerald-600' : 'bg-blue-500/10 text-[#1d7afc]'
              }`}
            >
              {webMcpReady ? 'WebMCP Active' : '6 Tools Registered'}
            </span>
          </div>
          <p className="text-slate-500 dark:text-slate-400">
            Circuit Breakers: {Object.entries(healthQ.data?.circuit_breakers || {}).map(([k, v]) => `${k}:${v}`).join(' · ') || 'CLOSED'}
          </p>
          <p className="text-slate-500 dark:text-slate-400">
            Pending Outbox Events: <span className="font-semibold">{healthQ.data?.pending_outbox_events ?? 0}</span>
          </p>
        </div>
      </div>

      {/* API Key Lifecycle */}
      <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-3 text-xs">
        <div className="flex items-center gap-2">
          <KeyIcon className="size-4 text-[#1d7afc]" />
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Scoped API Keys</h2>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            createKeyMut.mutate()
          }}
          className="flex flex-wrap gap-2"
        >
          <input
            required
            placeholder="Key label (e.g. ERP Webhook Client)"
            value={keyName}
            onChange={(e) => setKeyName(e.target.value)}
            className="flex-1 min-w-[200px] rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2"
          />
          <button type="submit" className="rounded-xl bg-[#1d7afc] text-white px-4 py-2 font-semibold">
            Generate Key
          </button>
        </form>
        {rawKey && (
          <div className="rounded-xl border border-emerald-300 bg-emerald-50 dark:bg-emerald-500/10 p-3 font-mono text-[11px] break-all">
            Copy this key once: {rawKey}
          </div>
        )}
        <div className="space-y-1.5">
          {(keysQ.data?.items || []).map((k) => (
            <div key={k.id} className="flex items-center justify-between rounded-xl bg-slate-50 dark:bg-white/5 px-3.5 py-2">
              <div>
                <span className="font-semibold text-slate-900 dark:text-white">{k.name}</span>
                <span className="ml-2 font-mono text-[11px] text-slate-400">{k.key_prefix}...</span>
              </div>
              <button type="button" onClick={() => revokeKeyMut.mutate(k.id)} className="text-rose-500 font-medium">
                Revoke
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
