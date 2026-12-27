import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'

export default function FlowPilotOverview() {
  const [days, setDays] = useState(30)
  const overviewQ = useQuery({
    queryKey: ['fp-overview', days],
    queryFn: () => api.get<any>('/flowpilot/overview', { days }),
  })

  const d = overviewQ.data
  const kpis = d?.kpis

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Operations Overview</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Live database metrics across customer complaint handling, invoice reconciliation, and AI execution.
          </p>
        </div>
        <select
          value={days}
          onChange={(e) => setDays(Number(e.target.value))}
          className="rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0e1629] px-3 py-1.5 text-xs font-semibold"
        >
          <option value={7}>Last 7 days</option>
          <option value={30}>Last 30 days</option>
          <option value={90}>Last 90 days</option>
        </select>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Customer Cases', value: kpis?.total_customer_cases ?? 0, sub: `${kpis?.cases_auto_resolved ?? 0} auto-resolved` },
          { label: 'Cases Needing Human Review', value: kpis?.cases_human_intervention ?? 0, sub: 'Policy / approval gated' },
          { label: 'Total Invoices Processed', value: kpis?.total_invoices_processed ?? 0, sub: `${kpis?.invoices_awaiting_approval ?? 0} awaiting approval` },
          { label: 'Invoice Discrepancies', value: kpis?.invoice_discrepancies ?? 0, sub: `${kpis?.automation_success_rate ?? 0}% automation rate` },
          { label: 'Avg Processing Latency', value: `${kpis?.avg_processing_ms ?? 0} ms`, sub: 'End-to-end pipeline' },
          { label: 'AI Executions & Cost', value: kpis?.ai_executions ?? 0, sub: `$${kpis?.ai_cost_usd ?? 0} USD logged` },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0e1629] p-4"
          >
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">{card.label}</p>
            <p className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-white">{card.value}</p>
            <p className="mt-1 text-[11px] text-[#0a74cc] dark:text-[#7fb7ff]">{card.sub}</p>
          </div>
        ))}
      </div>

      {/* Pending Approvals + Integration Health */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0e1629] p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold">Pending Human Approvals</h2>
            <Link to="/flowpilot/approvals" className="text-xs font-semibold text-[#0a74cc] hover:underline">View queue</Link>
          </div>
          <div className="space-y-2 text-xs">
            {(d?.pending_approvals || []).map((a: any) => (
              <div key={a.id} className="flex items-center justify-between rounded-lg bg-slate-50 dark:bg-white/5 px-3 py-2.5">
                <div>
                  <p className="font-semibold">{a.entity_type.replace('_', ' ')}</p>
                  <p className="text-slate-500 truncate max-w-xs">{a.reason}</p>
                </div>
                <span className="rounded bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-600">{a.priority}</span>
              </div>
            ))}
            {!d?.pending_approvals?.length && <p className="text-slate-400 py-4 text-center">No pending approvals.</p>}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0e1629] p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold">Integration Health</h2>
            <Link to="/flowpilot/automations" className="text-xs font-semibold text-[#0a74cc] hover:underline">Manage</Link>
          </div>
          <div className="space-y-2 text-xs">
            {(d?.integrations || []).map((i: any) => (
              <div key={i.id} className="flex items-center justify-between rounded-lg bg-slate-50 dark:bg-white/5 px-3 py-2.5">
                <span className="font-semibold">{i.name} ({i.provider})</span>
                <span className={`rounded px-2 py-0.5 text-[10px] font-bold ${i.status === 'CONNECTED' ? 'bg-emerald-500/15 text-emerald-600' : 'bg-amber-500/15 text-amber-600'}`}>
                  {i.status}
                </span>
              </div>
            ))}
            {!d?.integrations?.length && <p className="text-slate-400 py-4 text-center">No integrations connected yet.</p>}
          </div>
        </div>
      </div>
    </div>
  )
}
