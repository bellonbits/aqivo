import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Database, Eye, GitBranch, Layers, RefreshCw, ShieldCheck, Table2 } from 'lucide-react'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'
import DataIngestionPage from './DataIngestionPage'
import PipelinesPage from './PipelinesPage'

type TabKey = 'sources' | 'datasets' | 'pipelines' | 'lineage'

export default function DataManagementPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const [tab, setTab] = useState<TabKey>('sources')
  const [dsForm, setDsForm] = useState({ name: '', description: '', record_type_filter: '' })
  const [previewId, setPreviewId] = useState<string | null>(null)

  const datasetsQ = useQuery({
    queryKey: ['analytics-bi-datasets'],
    queryFn: () => api.get<{ items: any[] }>('/analytics-bi/datasets'),
  })

  const previewQ = useQuery({
    queryKey: ['analytics-bi-dataset-preview', previewId],
    queryFn: () => api.get<any>(`/analytics-bi/datasets/${previewId}/preview`, { limit: 25 }),
    enabled: Boolean(previewId),
  })

  const createDsMut = useMutation({
    mutationFn: () =>
      api.post('/analytics-bi/datasets', {
        name: dsForm.name,
        description: dsForm.description,
        record_type_filter: dsForm.record_type_filter || null,
      }),
    onSuccess: () => {
      toast.ok('Dataset registered & profiled')
      setDsForm({ name: '', description: '', record_type_filter: '' })
      void qc.invalidateQueries({ queryKey: ['analytics-bi-datasets'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const refreshDsMut = useMutation({
    mutationFn: (id: string) => api.post(`/analytics-bi/datasets/${id}/refresh`, {}),
    onSuccess: (_, id) => {
      toast.ok('Dataset refreshed from latest ingested records')
      void qc.invalidateQueries({ queryKey: ['analytics-bi-datasets'] })
      if (previewId === id) void qc.invalidateQueries({ queryKey: ['analytics-bi-dataset-preview', id] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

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
  const datasets = datasetsQ.data?.items ?? []

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#172033] dark:text-white">
            Data Management &amp; Engineering
          </h1>
          <p className="text-xs text-[#718096] dark:text-slate-400">
            Connect sources, upload files, preview &amp; refresh datasets, prepare pipelines, and inspect data lineage.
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
            Sources &amp; Uploads
          </button>
          <button
            type="button"
            onClick={() => setTab('datasets')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium border ${
              tab === 'datasets'
                ? 'bg-[#0095D4] text-white border-[#0095D4]'
                : 'border-[#E7ECF2] dark:border-white/10 text-[#172033] dark:text-slate-200'
            }`}
          >
            <Table2 className="size-3.5" />
            Datasets &amp; Quality ({datasets.length})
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
            Preparation Pipelines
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
            Data Lineage
          </button>
          <Link
            to="/analytics-suite/bi?tab=datasets"
            className="rounded-lg border border-[#E7ECF2] dark:border-white/10 px-3 py-1.5 font-medium text-[#0095D4] hover:border-[#0095D4]"
          >
            BI Datasets &rarr;
          </Link>
        </div>
      </div>

      {tab === 'sources' && <DataIngestionPage />}

      {tab === 'datasets' && (
        <div className="space-y-4 text-xs">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              createDsMut.mutate()
            }}
            className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 grid grid-cols-1 md:grid-cols-4 gap-2.5"
          >
            <input
              required
              placeholder="Dataset name (e.g. Monthly Revenue)"
              value={dsForm.name}
              onChange={(e) => setDsForm({ ...dsForm, name: e.target.value })}
              className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2"
            />
            <input
              placeholder="Description"
              value={dsForm.description}
              onChange={(e) => setDsForm({ ...dsForm, description: e.target.value })}
              className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2"
            />
            <select
              value={dsForm.record_type_filter}
              onChange={(e) => setDsForm({ ...dsForm, record_type_filter: e.target.value })}
              className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-3 py-2"
            >
              <option value="">All Record Types</option>
              <option value="REVENUE">REVENUE</option>
              <option value="SALE">SALE</option>
              <option value="ORDER">ORDER</option>
              <option value="EXPENSE">EXPENSE</option>
            </select>
            <button
              type="submit"
              disabled={createDsMut.isPending}
              className="rounded-lg bg-[#0095D4] text-white px-4 py-2 font-semibold disabled:opacity-50"
            >
              {createDsMut.isPending ? 'Registering...' : 'Register & Profile Dataset'}
            </button>
          </form>

          <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3">
            <h2 className="text-sm font-semibold text-[#172033] dark:text-white">
              Registered Datasets ({datasets.length})
            </h2>
            {datasets.length === 0 ? (
              <p className="text-[#718096]">No datasets registered yet. Upload data in Sources &amp; Uploads or register one above.</p>
            ) : (
              <div className="divide-y divide-[#E7ECF2] dark:divide-white/10">
                {datasets.map((ds: any) => (
                  <div key={ds.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-semibold text-[#172033] dark:text-white">
                        {ds.name}{' '}
                        <span className="ml-1.5 rounded bg-slate-100 dark:bg-white/10 px-1.5 py-0.5 text-[10px]">
                          v{ds.version ?? 1}
                        </span>
                      </p>
                      <p className="text-[11px] text-[#718096]">
                        {ds.row_count} rows · Quality {ds.quality_score}% · Filter: {ds.record_type_filter || 'ALL'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPreviewId(ds.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#E7ECF2] dark:border-white/10 px-2.5 py-1.5 font-medium hover:border-[#0095D4]"
                      >
                        <Eye className="size-3.5" />
                        Preview &amp; Quality
                      </button>
                      <button
                        type="button"
                        disabled={refreshDsMut.isPending}
                        onClick={() => refreshDsMut.mutate(ds.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#E7ECF2] dark:border-white/10 px-2.5 py-1.5 font-medium hover:border-[#0095D4]"
                      >
                        <RefreshCw className="size-3.5" />
                        Refresh
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {previewId && previewQ.data && (
            <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-[#172033] dark:text-white">
                    Preview: {previewQ.data.dataset.name}
                  </h3>
                  <p className="text-[11px] text-[#718096]">
                    Showing {previewQ.data.rows.length} of {previewQ.data.quality.total_rows} records
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 text-[11px]">
                  <span className="rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 px-2.5 py-1 font-medium">
                    Completeness: {previewQ.data.quality.completeness_pct}%
                  </span>
                  <span className="rounded-md bg-sky-500/10 text-sky-600 dark:text-sky-400 px-2.5 py-1 font-medium">
                    Validity: {previewQ.data.quality.validity_pct}%
                  </span>
                  <span className="rounded-md bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 px-2.5 py-1 font-medium">
                    Uniqueness: {previewQ.data.quality.uniqueness_pct}%
                  </span>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E7ECF2] dark:border-white/10 text-[11px] text-[#718096]">
                      <th className="py-2 pr-3">Occurred</th>
                      <th className="py-2 pr-3">Type</th>
                      <th className="py-2 pr-3">Category</th>
                      <th className="py-2 pr-3">Amount</th>
                      <th className="py-2 pr-3">USD</th>
                      <th className="py-2 pr-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E7ECF2] dark:divide-white/10">
                    {previewQ.data.rows.map((r: any) => (
                      <tr key={r.id}>
                        <td className="py-2 pr-3 text-[#718096]">{r.occurred_at ? r.occurred_at.slice(0, 10) : '—'}</td>
                        <td className="py-2 pr-3 font-medium text-[#172033] dark:text-white">{r.record_type}</td>
                        <td className="py-2 pr-3">{r.category || '—'}</td>
                        <td className="py-2 pr-3">
                          {r.amount} {r.currency}
                        </td>
                        <td className="py-2 pr-3">${r.amount_usd}</td>
                        <td className="py-2 pr-3">{r.validation_status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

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
