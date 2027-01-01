import { useEffect, useState } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'
import {
  PageHeader,
  DataTable,
  StatusIndicator,
} from '@/components/analytics/AnalyticsUI'
import ExploreWorkspace from '@/features/analytics/ExploreWorkspace'
import DashboardsWorkspace from '@/features/analytics/DashboardsWorkspace'
import MetricsWorkspace from '@/features/analytics/MetricsWorkspace'
import SqlWorkspace from '@/features/analytics/SqlWorkspace'
import ReportsWorkspace from '@/features/analytics/ReportsWorkspace'

type BiTab = 'explore' | 'datasets' | 'metrics' | 'sql' | 'dashboards' | 'reports' | 'models'

const TAB_META: Record<BiTab, { title: string; description: string }> = {
  explore: {
    title: 'Explore',
    description: 'Discover patterns, investigate performance and explore your business data.',
  },
  dashboards: {
    title: 'Dashboards',
    description: 'Build, publish, share, and monitor interactive executive and operational dashboards.',
  },
  metrics: {
    title: 'Metrics',
    description: 'Governed business metric definitions, formula validation, and approval workflows.',
  },
  sql: {
    title: 'SQL Workspace',
    description: 'Write, format, execute, and save read-only analytical SQL queries against tenant records.',
  },
  reports: {
    title: 'Reports',
    description: 'Save report definitions, schedule delivery, and export CSV, Excel, and PDF reports.',
  },
  models: {
    title: 'Semantic Models',
    description: 'Unified semantic layer linking datasets, dimensions, governed measures, and lineage.',
  },
  datasets: {
    title: 'Datasets',
    description: 'Dataset registry, column profiling, quality checks, immutable transformations, and lineage.',
  },
}

export default function BiExplorerPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const loc = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const paramTab = searchParams.get('tab') as BiTab | null
  const routeDefaultTab: BiTab = loc.pathname.endsWith('/bi/builder')
    ? 'dashboards'
    : loc.pathname.endsWith('/bi/reports/builder')
      ? 'reports'
      : 'explore'
  const [tab, setTab] = useState<BiTab>(paramTab || routeDefaultTab)

  useEffect(() => {
    if (paramTab && ['explore', 'datasets', 'metrics', 'sql', 'dashboards', 'reports', 'models'].includes(paramTab)) {
      setTab(paramTab)
    } else if (!paramTab) {
      setTab(routeDefaultTab)
    }
  }, [paramTab, routeDefaultTab])

  const metricsQ = useQuery({
    queryKey: ['bi-metrics', 'models-tab'],
    queryFn: () => api.get<{ items: any[] }>('/analytics-bi/metrics'),
    enabled: tab === 'models',
  })

  const switchTab = (next: BiTab) => {
    setTab(next)
    setSearchParams(next === 'explore' ? {} : { tab: next })
  }

  const [dsForm, setDsForm] = useState({ name: '', description: '', record_type_filter: '' })
  const [selectedDs, setSelectedDs] = useState<any | null>(null)
  const [transformForm, setTransformForm] = useState({ name: '', operation: 'FILTER_VALID', target_column: 'amount_usd' })

  const dsQ = useQuery({ queryKey: ['bi-datasets'], queryFn: () => api.get<{ items: any[] }>('/analytics-bi/datasets') })
  const fieldsQ = useQuery({ queryKey: ['field-registry', 'bi'], queryFn: () => api.get<{ items: any[] }>('/analytics-bi/fields') })

  const createDs = useMutation({
    mutationFn: () => api.post('/analytics-bi/datasets', { ...dsForm, record_type_filter: dsForm.record_type_filter || null }),
    onSuccess: () => {
      toast.ok('Dataset registered & profiled')
      setDsForm({ name: '', description: '', record_type_filter: '' })
      void qc.invalidateQueries({ queryKey: ['bi-datasets'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const reprofileDs = useMutation({
    mutationFn: (id: string) => api.post<any>(`/analytics-bi/datasets/${id}/profile`, {}),
    onSuccess: (res) => {
      toast.ok(`Re-profiled (${res.row_count} rows · ${res.quality_score}% quality)`)
      setSelectedDs((prev: any) => (prev && prev.id === res.id ? { ...prev, ...res } : prev))
      void qc.invalidateQueries({ queryKey: ['bi-datasets'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const addTransform = useMutation({
    mutationFn: () =>
      api.post<any>(`/analytics-bi/datasets/${selectedDs.id}/transform`, {
        name: transformForm.name,
        steps: [{ op: transformForm.operation, column: transformForm.target_column }],
      }),
    onSuccess: (res) => {
      toast.ok(`Transformation applied (Dataset v${res.dataset_version})`)
      setTransformForm({ name: '', operation: 'FILTER_VALID', target_column: 'amount_usd' })
      void qc.invalidateQueries({ queryKey: ['bi-datasets'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const meta = TAB_META[tab]

  return (
    <div className="space-y-5">
      <PageHeader
        title={meta.title}
        description={meta.description}
        actions={
          <div className="flex flex-wrap gap-1.5 text-xs">
            {(
              [
                ['explore', 'Explore'],
                ['dashboards', 'Dashboards'],
                ['metrics', 'Metrics'],
                ['sql', 'SQL Workspace'],
                ['reports', 'Reports'],
                ['models', 'Semantic Models'],
                ['datasets', 'Datasets'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => switchTab(k)}
                className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
                  tab === k
                    ? 'bg-[#0095D4] text-white'
                    : 'border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] text-[#718096] hover:text-[#172033] dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        }
      />

      {tab === 'explore' && <ExploreWorkspace />}
      {tab === 'dashboards' && <DashboardsWorkspace />}
      {tab === 'metrics' && <MetricsWorkspace />}
      {tab === 'sql' && <SqlWorkspace />}
      {tab === 'reports' && <ReportsWorkspace />}
      {tab === 'models' && (
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-2">
              <h3 className="text-sm font-semibold text-[#172033] dark:text-white">Authorized Datasets ({dsQ.data?.items?.length ?? 0})</h3>
              <ul className="space-y-1 text-[#718096]">
                {(dsQ.data?.items || []).map((ds: any) => (
                  <li key={ds.id} className="flex items-center justify-between py-1 border-b border-[#E7ECF2] dark:border-white/5">
                    <span className="font-medium text-[#172033] dark:text-slate-200">{ds.name}</span>
                    <span>{ds.row_count} rows</span>
                  </li>
                ))}
                {(dsQ.data?.items?.length ?? 0) === 0 && <li>No datasets registered yet.</li>}
              </ul>
            </div>
            <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-2">
              <h3 className="text-sm font-semibold text-[#172033] dark:text-white">
                Discovered Dataset Fields ({fieldsQ.data?.items?.length ?? 0})
              </h3>
              <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto">
                {(fieldsQ.data?.items?.length
                  ? fieldsQ.data.items.map((f: any) => `${f.name} (${f.data_type})`)
                  : ['occurred_at (time)', 'record_type', 'category', 'currency', 'validation_status']
                ).map((dim: string, idx: number) => (
                  <span key={`${dim}-${idx}`} className="rounded bg-[#F7F9FC] dark:bg-white/10 px-2.5 py-1 font-mono text-[11px]">
                    {dim}
                  </span>
                ))}
              </div>
            </div>
            <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-2">
              <h3 className="text-sm font-semibold text-[#172033] dark:text-white">Governed Measures ({metricsQ.data?.items?.length ?? 0})</h3>
              <ul className="space-y-1 text-[#718096]">
                {(metricsQ.data?.items || []).map((m: any) => (
                  <li key={m.id} className="flex items-center justify-between py-1 border-b border-[#E7ECF2] dark:border-white/5">
                    <span className="font-medium text-[#172033] dark:text-slate-200">{m.name}</span>
                    <span className="font-mono text-[10px] text-[#0095D4]">{m.aggregation}</span>
                  </li>
                ))}
                {(metricsQ.data?.items?.length ?? 0) === 0 && <li>No semantic metrics defined yet.</li>}
              </ul>
            </div>
          </div>
        </div>
      )}

      {tab === 'datasets' && (
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <form
              onSubmit={(e) => {
                e.preventDefault()
                createDs.mutate()
              }}
              className="lg:col-span-4 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3 h-fit"
            >
              <h2 className="text-sm font-semibold">Register &amp; Profile Dataset</h2>
              <input
                placeholder="Dataset name"
                value={dsForm.name}
                onChange={(e) => setDsForm({ ...dsForm, name: e.target.value })}
                className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2"
                required
              />
              <input
                placeholder="Description (optional)"
                value={dsForm.description}
                onChange={(e) => setDsForm({ ...dsForm, description: e.target.value })}
                className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2"
              />
              <select
                value={dsForm.record_type_filter}
                onChange={(e) => setDsForm({ ...dsForm, record_type_filter: e.target.value })}
                className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-3 py-2"
              >
                <option value="">All ingested records</option>
                <option value="REVENUE">Revenue records only</option>
                <option value="EXPENSE">Expense records only</option>
              </select>
              <button type="submit" className="w-full rounded-md bg-[#0095D4] text-white py-2 font-semibold">
                Create &amp; Profile
              </button>
            </form>

            <div className="lg:col-span-8">
              <DataTable
                columns={[
                  { key: 'name', label: 'Dataset' },
                  { key: 'rows', label: 'Rows', align: 'right' },
                  { key: 'quality', label: 'Quality Score', align: 'right' },
                  { key: 'version', label: 'Version', align: 'right' },
                  { key: 'actions', label: 'Prepare', align: 'right' },
                ]}
                rows={(dsQ.data?.items || []).map((d) => ({
                  name: (
                    <div>
                      <p className="font-semibold">{d.name}</p>
                      <p className="text-[10px] text-[#718096]">{d.record_type_filter || 'ALL_RECORDS'}</p>
                    </div>
                  ),
                  rows: d.row_count,
                  quality: <StatusIndicator status={d.quality_score >= 90 ? 'success' : 'warning'} label={`${d.quality_score}%`} />,
                  version: <span className="font-mono">v{d.version}</span>,
                  actions: (
                    <div className="inline-flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => reprofileDs.mutate(d.id)}
                        className="rounded border border-[#E7ECF2] dark:border-white/10 px-2 py-1 text-[11px] hover:bg-[#F7F9FC] dark:hover:bg-white/5"
                      >
                        Re-profile
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedDs(d)}
                        className="rounded bg-[#0095D4] text-white px-2.5 py-1 text-[11px] font-medium"
                      >
                        Transform &amp; Profile
                      </button>
                    </div>
                  ),
                }))}
                emptyTitle="No datasets registered yet"
                emptyDescription="Create a dataset on the left to profile your ingested records."
              />
            </div>
          </div>

          {selectedDs && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 rounded-lg border border-[#0095D4]/40 bg-white dark:bg-[#101A2B] p-4">
              <div className="lg:col-span-6 space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold">Profile &amp; Lineage — {selectedDs.name} (v{selectedDs.version})</h3>
                  <button type="button" onClick={() => setSelectedDs(null)} className="text-[11px] text-[#718096]">
                    Close
                  </button>
                </div>
                <p className="text-[11px] text-[#718096]">
                  Lineage: <span className="font-mono">ingested_records &rarr; bi_datasets ({selectedDs.name}) &rarr; semantic_metrics</span>
                </p>
                <pre className="rounded-md bg-[#F7F9FC] dark:bg-[#0B1220] border border-[#E7ECF2] dark:border-white/10 p-3 text-[11px] font-mono overflow-x-auto max-h-48">
                  {JSON.stringify(selectedDs.profile || { row_count: selectedDs.row_count, quality_score: selectedDs.quality_score }, null, 2)}
                </pre>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  addTransform.mutate()
                }}
                className="lg:col-span-6 space-y-2.5"
              >
                <h3 className="text-sm font-semibold">Add Immutable Transformation Step</h3>
                <input
                  required
                  placeholder="Step name (e.g. Normalize USD & Deduplicate)"
                  value={transformForm.name}
                  onChange={(e) => setTransformForm({ ...transformForm, name: e.target.value })}
                  className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2"
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={transformForm.operation}
                    onChange={(e) => setTransformForm({ ...transformForm, operation: e.target.value })}
                    className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-3 py-2"
                  >
                    <option value="FILTER_VALID">Filter Valid Rows</option>
                    <option value="DEDUPLICATE">Deduplicate Records</option>
                    <option value="CAST_CURRENCY">Normalize Currency (USD)</option>
                    <option value="DROP_NULLS">Drop Missing Values</option>
                  </select>
                  <input
                    placeholder="Target column"
                    value={transformForm.target_column}
                    onChange={(e) => setTransformForm({ ...transformForm, target_column: e.target.value })}
                    className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2 font-mono"
                  />
                </div>
                <button
                  type="submit"
                  disabled={addTransform.isPending}
                  className="rounded-md bg-[#172033] dark:bg-white text-white dark:text-[#172033] px-4 py-2 font-semibold"
                >
                  Apply &amp; Bump Version
                </button>
              </form>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
