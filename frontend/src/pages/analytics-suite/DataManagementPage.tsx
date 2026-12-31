import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Database, GitBranch, Layers, ShieldCheck } from 'lucide-react'
import { api } from '@/lib/api'
import DataIngestionPage from './DataIngestionPage'
import PipelinesPage from './PipelinesPage'

type TabKey = 'sources' | 'pipelines' | 'lineage'

export default function DataManagementPage() {
  const [tab, setTab] = useState<TabKey>('sources')

  const lineageQ = useQuery({
    queryKey: ['analytics-bi-lineage-dr'],
    queryFn: () =>
      api.get<{
        lineage_nodes: {
          datasets: number
          transformations: number
          semantic_metrics: number
          dashboards: number
        }
        disaster_recovery: {
          tenant_isolation: string
          immutable_raw_layer: boolean
          backup_strategy: string
          audit_trail: string
        }
      }>('/analytics-bi/enterprise/lineage-and-dr'),
  })

  const nodes = lineageQ.data?.lineage_nodes
  const dr = lineageQ.data?.disaster_recovery

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#172033] dark:text-white">
            Data Management &amp; Engineering
          </h1>
          <p className="text-xs text-[#718096] dark:text-slate-400">
            Connect sources, ingest records, prepare transformation pipelines, and inspect end-to-end data lineage.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => setTab('sources')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium border ${
              tab === 'sources'
                ? 'bg-[#0095D4] text-white border-[#0095D4]'
                : 'border-[#E7ECF2] dark:border-white/10 text-[#172033] dark:text-slate-200'
            }`}
          >
            <Database className="size-3.5" />
            Sources &amp; Ingestion
          </button>
          <button
            type="button"
            onClick={() => setTab('pipelines')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium border ${
              tab === 'pipelines'
                ? 'bg-[#0095D4] text-white border-[#0095D4]'
                : 'border-[#E7ECF2] dark:border-white/10 text-[#172033] dark:text-slate-200'
            }`}
          >
            <Layers className="size-3.5" />
            Transformation Pipelines
          </button>
          <button
            type="button"
            onClick={() => setTab('lineage')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium border ${
              tab === 'lineage'
                ? 'bg-[#0095D4] text-white border-[#0095D4]'
                : 'border-[#E7ECF2] dark:border-white/10 text-[#172033] dark:text-slate-200'
            }`}
          >
            <GitBranch className="size-3.5" />
            Data Lineage &amp; Quality
          </button>
          <Link
            to="/analytics-suite/bi?tab=datasets"
            className="rounded-lg border border-[#E7ECF2] dark:border-white/10 px-3 py-1.5 font-medium text-[#0095D4] hover:border-[#0095D4]"
          >
            Open Datasets &rarr;
          </Link>
        </div>
      </div>

      {tab === 'sources' && <DataIngestionPage />}
      {tab === 'pipelines' && <PipelinesPage />}
      {tab === 'lineage' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-4">
            <h2 className="text-sm font-semibold text-[#172033] dark:text-white">
              End-to-End Analytics Lineage
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
              <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 p-4">
                <p className="text-[#718096]">1. Datasets</p>
                <p className="mt-1 text-2xl font-bold text-[#172033] dark:text-white">{nodes?.datasets ?? 0}</p>
                <p className="mt-1 text-[11px] text-[#718096]">Curated &amp; profiled tables</p>
              </div>
              <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 p-4">
                <p className="text-[#718096]">2. Transformations</p>
                <p className="mt-1 text-2xl font-bold text-[#172033] dark:text-white">{nodes?.transformations ?? 0}</p>
                <p className="mt-1 text-[11px] text-[#718096]">Versioned preparation steps</p>
              </div>
              <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 p-4">
                <p className="text-[#718096]">3. Semantic Metrics</p>
                <p className="mt-1 text-2xl font-bold text-[#172033] dark:text-white">{nodes?.semantic_metrics ?? 0}</p>
                <p className="mt-1 text-[11px] text-[#718096]">Governed KPI definitions</p>
              </div>
              <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 p-4">
                <p className="text-[#718096]">4. Dashboards</p>
                <p className="mt-1 text-2xl font-bold text-[#172033] dark:text-white">{nodes?.dashboards ?? 0}</p>
                <p className="mt-1 text-[11px] text-[#718096]">Executive &amp; BI views</p>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3 text-xs">
            <div className="flex items-center gap-2">
              <ShieldCheck className="size-4 text-[#00BFFF]" />
              <h2 className="text-sm font-semibold text-[#172033] dark:text-white">
                Data Integrity &amp; Disaster Recovery Controls
              </h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-lg bg-[#F7F9FC] dark:bg-[#0B1220] p-3">
                <p className="text-[#718096]">Tenant Isolation</p>
                <p className="mt-1 font-semibold text-emerald-600 dark:text-emerald-400">
                  {dr?.tenant_isolation ?? 'ENFORCED'}
                </p>
              </div>
              <div className="rounded-lg bg-[#F7F9FC] dark:bg-[#0B1220] p-3">
                <p className="text-[#718096]">Immutable Raw Layer</p>
                <p className="mt-1 font-semibold text-[#172033] dark:text-white">
                  {dr?.immutable_raw_layer ? 'Enabled' : 'Disabled'}
                </p>
              </div>
              <div className="rounded-lg bg-[#F7F9FC] dark:bg-[#0B1220] p-3">
                <p className="text-[#718096]">Backup Strategy</p>
                <p className="mt-1 font-semibold text-[#172033] dark:text-white">
                  {dr?.backup_strategy ?? 'PostgreSQL PITR'}
                </p>
              </div>
              <div className="rounded-lg bg-[#F7F9FC] dark:bg-[#0B1220] p-3">
                <p className="text-[#718096]">Audit Trail</p>
                <p className="mt-1 font-semibold text-[#172033] dark:text-white">
                  {dr?.audit_trail ?? 'Append-only AuditLog'}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
