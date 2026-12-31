import { useQuery } from '@tanstack/react-query'
import { CreditCard, Database, KeyRound, Layers, ShieldCheck, Users } from 'lucide-react'
import { Link } from 'react-router-dom'
import { api } from '@/lib/api'
import { useBusiness } from '@/hooks/useBusiness'
import { MetricCard, PageHeader, StatusIndicator } from '@/components/analytics/AnalyticsUI'

export default function AnalyticsBillingPage() {
  const { business } = useBusiness()
  const readinessQ = useQuery({
    queryKey: ['ent-readiness', 'billing'],
    queryFn: () => api.get<any>('/enterprise/readiness'),
  })

  const m = readinessQ.data?.metering
  const g = readinessQ.data?.governance

  return (
    <div className="space-y-5 text-xs">
      <PageHeader
        title="Usage & Billing"
        description="Monitor workspace consumption, metered analytics resources, and enterprise plan posture."
        actions={
          <Link
            to="/analytics-suite/enterprise"
            className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-3 py-1.5 font-medium text-[#172033] dark:text-slate-200 hover:border-[#0095D4]"
          >
            Open Governance &rarr;
          </Link>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard
          label="Workspace"
          value={business?.name || 'Aqivo Analytics'}
          comparison={`Currency: ${business?.currency ?? 'KES'}`}
          status="positive"
        />
        <MetricCard
          label="Ingested Records"
          value={m?.ingested_records ?? 0}
          comparison={`${m?.datasets ?? 0} governed datasets`}
        />
        <MetricCard
          label="Dashboards & Queries"
          value={`${m?.dashboards ?? 0} / ${m?.saved_queries ?? 0}`}
          comparison={`${m?.ml_models ?? 0} trained ML models`}
        />
        <MetricCard
          label="Members & API Keys"
          value={`${m?.members ?? 0} / ${m?.active_api_keys ?? 0}`}
          comparison={`${m?.audit_events ?? 0} audited events`}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CreditCard className="size-4 text-[#00BFFF]" />
              <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Metered Resource Summary</h2>
            </div>
            <StatusIndicator status="success" label="Live Metering" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-md border border-[#E7ECF2] dark:border-white/10 p-3 flex items-center gap-3">
              <Database className="size-4 text-[#0095D4]" />
              <div>
                <p className="text-[#718096]">Datasets &amp; Records</p>
                <p className="font-semibold text-[#172033] dark:text-white">
                  {m?.datasets ?? 0} datasets · {m?.ingested_records ?? 0} rows
                </p>
              </div>
            </div>
            <div className="rounded-md border border-[#E7ECF2] dark:border-white/10 p-3 flex items-center gap-3">
              <Layers className="size-4 text-[#0095D4]" />
              <div>
                <p className="text-[#718096]">BI &amp; Predictive Assets</p>
                <p className="font-semibold text-[#172033] dark:text-white">
                  {m?.dashboards ?? 0} dashboards · {m?.ml_models ?? 0} models
                </p>
              </div>
            </div>
            <div className="rounded-md border border-[#E7ECF2] dark:border-white/10 p-3 flex items-center gap-3">
              <Users className="size-4 text-[#0095D4]" />
              <div>
                <p className="text-[#718096]">Active Seats</p>
                <p className="font-semibold text-[#172033] dark:text-white">{m?.members ?? 0} workspace members</p>
              </div>
            </div>
            <div className="rounded-md border border-[#E7ECF2] dark:border-white/10 p-3 flex items-center gap-3">
              <KeyRound className="size-4 text-[#0095D4]" />
              <div>
                <p className="text-[#718096]">Scoped API Keys</p>
                <p className="font-semibold text-[#172033] dark:text-white">{m?.active_api_keys ?? 0} active keys</p>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="size-4 text-[#00BFFF]" />
            <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Enterprise Entitlements &amp; Retention</h2>
          </div>
          <div className="space-y-2 text-[11px]">
            <div className="flex items-center justify-between py-1.5 border-b border-[#E7ECF2] dark:border-white/10">
              <span className="text-[#718096]">Tenant Isolation</span>
              <span className="font-semibold text-emerald-600 dark:text-emerald-400">{g?.tenant_isolation ?? 'ENFORCED'}</span>
            </div>
            <div className="flex items-center justify-between py-1.5 border-b border-[#E7ECF2] dark:border-white/10">
              <span className="text-[#718096]">RBAC Enforcement</span>
              <span className="font-semibold text-[#172033] dark:text-white">{g?.rbac_enforced ? 'Server-Side' : 'Pending'}</span>
            </div>
            <div className="flex items-center justify-between py-1.5 border-b border-[#E7ECF2] dark:border-white/10">
              <span className="text-[#718096]">Audit Retention</span>
              <span className="font-semibold text-[#172033] dark:text-white">{g?.audit_retention_days ?? 365} days</span>
            </div>
            <div className="flex items-center justify-between py-1.5">
              <span className="text-[#718096]">Backup Strategy</span>
              <span className="font-semibold text-[#172033] dark:text-white">{g?.backup_strategy ?? 'PostgreSQL PITR + Redis RDB'}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
