import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import {
  UsersIcon,
  BellIcon,
  CreditCardIcon,
  Cog6ToothIcon,
  CheckCircleIcon,
} from '@heroicons/react/24/outline'
import { api } from '@/lib/api'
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
  const billQ = useQuery({
    queryKey: ['fp-billing'],
    queryFn: () => api.get<any>('/flowpilot/billing'),
  })

  const d = billQ.data
  const u = d?.usage
  const pct = u?.ai_actions_limit ? Math.min(100, Math.round((u.ai_actions_30d / u.ai_actions_limit) * 100)) : 0

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">Usage &amp; Billing</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          30-day AI action metering, token cost tracking, and workspace subscription status.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-2">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <CreditCardIcon className="size-4 text-[#1d7afc]" />
            <span>Current Plan</span>
          </div>
          <p className="text-2xl font-bold text-slate-900 dark:text-white">{d?.plan_name || 'Growth'}</p>
          <span className="inline-block rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-600">
            {d?.subscription_status || 'ACTIVE'}
          </span>
        </div>

        <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-2">
          <p className="text-xs text-slate-500">AI Actions (30 days)</p>
          <p className="text-2xl font-bold text-slate-900 dark:text-white">
            {u?.ai_actions_30d ?? 0} <span className="text-sm font-normal text-slate-400">/ {u?.ai_actions_limit ?? 500}</span>
          </p>
          <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-white/10 overflow-hidden">
            <div className="h-full rounded-full bg-[#1d7afc]" style={{ width: `${pct}%` }} />
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-2">
          <p className="text-xs text-slate-500">AI Compute Spend (30 days)</p>
          <p className="text-2xl font-bold text-slate-900 dark:text-white">${u?.ai_cost_usd_30d ?? 0}</p>
          <p className="text-[11px] text-slate-400">
            {u?.cases_30d ?? 0} cases · {u?.invoices_30d ?? 0} invoices · {u?.workflows_count ?? 0} workflows
          </p>
        </div>
      </div>
    </div>
  )
}

export function SystemSettingsPage() {
  const webMcpReady = isWebMCPAvailable()
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">System Settings</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Workspace security guardrails, human-in-the-loop defaults, and Google WebMCP browser integration.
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
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Google WebMCP</h2>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                webMcpReady ? 'bg-emerald-500/15 text-emerald-600' : 'bg-blue-500/10 text-[#1d7afc]'
              }`}
            >
              {webMcpReady ? 'Active in Browser' : '6 Tools Registered'}
            </span>
          </div>
          <p className="text-slate-500 dark:text-slate-400 leading-relaxed">
            FlowPilot registers structured tools on <code className="rounded bg-slate-100 dark:bg-white/10 px-1 py-0.5">document.modelContext</code> so Chrome AI assistants can inspect KPIs, navigate sections, and triage cases safely.
          </p>
        </div>
      </div>
    </div>
  )
}
