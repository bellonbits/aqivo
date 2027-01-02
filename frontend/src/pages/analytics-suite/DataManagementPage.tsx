import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Activity,
  ArrowLeft,
  Clock,
  Database,
  Eye,
  GitBranch,
  Layers,
  Play,
  RefreshCw,
  Settings,
  ShieldCheck,
  Table2,
  Trash2,
  Wrench,
} from 'lucide-react'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'
import { fmtDate } from '@/lib/format'
import DataIngestionPage from './DataIngestionPage'
import PipelinesPage from './PipelinesPage'
import {
  PageHeader,
  MetricCard,
  ChartContainer,
  DataTable,
  StatusIndicator,
  EmptyState,
} from '@/components/analytics/AnalyticsUI'
import type { DataTab } from '@/features/data/types'
import { dataApi } from '@/features/data/services/dataApi'

const DATA_NAV: Array<{ id: DataTab; label: string; path: string }> = [
  { id: 'overview', label: 'Overview', path: '/analytics-suite/data/overview' },
  { id: 'sources', label: 'Sources', path: '/analytics-suite/data/sources' },
  { id: 'connectors', label: 'Connectors', path: '/analytics-suite/data/connectors' },
  { id: 'ingestion', label: 'Ingestion', path: '/analytics-suite/data/ingestion' },
  { id: 'datasets', label: 'Datasets', path: '/analytics-suite/data/datasets' },
  { id: 'preparation', label: 'Preparation', path: '/analytics-suite/data/preparation' },
  { id: 'transformations', label: 'Transformations', path: '/analytics-suite/data/transformations' },
  { id: 'pipelines', label: 'Pipelines', path: '/analytics-suite/data/pipelines' },
  { id: 'orchestration', label: 'Orchestration', path: '/analytics-suite/data/orchestration' },
  { id: 'schedules', label: 'Schedules', path: '/analytics-suite/data/schedules' },
  { id: 'refresh', label: 'Refresh', path: '/analytics-suite/data/refresh' },
  { id: 'quality', label: 'Quality', path: '/analytics-suite/data/quality' },
  { id: 'quality-rules', label: 'Quality Rules', path: '/analytics-suite/data/quality/rules' },
  { id: 'quality-issues', label: 'Quality Issues', path: '/analytics-suite/data/quality/issues' },
  { id: 'lineage', label: 'Lineage', path: '/analytics-suite/data/lineage' },
  { id: 'monitoring', label: 'Monitoring', path: '/analytics-suite/data/monitoring' },
  { id: 'activity', label: 'Activity', path: '/analytics-suite/data/activity' },
  { id: 'settings', label: 'Settings', path: '/analytics-suite/data/settings' },
]

function dataTabFromPath(pathname: string): { tab: DataTab; dsSub?: 'overview' | 'schema' | 'preview' | 'profile' } {
  if (/\/data\/sources\/[^/]+$/.test(pathname)) return { tab: 'source-detail' }
  if (/\/data\/datasets\/[^/]+\/schema$/.test(pathname)) return { tab: 'dataset-detail', dsSub: 'schema' }
  if (/\/data\/datasets\/[^/]+\/preview$/.test(pathname)) return { tab: 'dataset-detail', dsSub: 'preview' }
  if (/\/data\/datasets\/[^/]+\/profile$/.test(pathname)) return { tab: 'dataset-detail', dsSub: 'profile' }
  if (/\/data\/datasets\/[^/]+$/.test(pathname)) return { tab: 'dataset-detail', dsSub: 'overview' }
  if (/\/data\/transformations\/[^/]+$/.test(pathname)) return { tab: 'transformation-detail' }
  if (/\/data\/pipelines\/[^/]+\/runs$/.test(pathname)) return { tab: 'pipeline-runs' }
  if (/\/data\/pipelines\/[^/]+$/.test(pathname)) return { tab: 'pipeline-detail' }
  if (pathname.endsWith('/sources')) return { tab: 'sources' }
  if (pathname.endsWith('/connectors')) return { tab: 'connectors' }
  if (pathname.endsWith('/ingestion')) return { tab: 'ingestion' }
  if (pathname.endsWith('/datasets')) return { tab: 'datasets' }
  if (pathname.endsWith('/preparation')) return { tab: 'preparation' }
  if (pathname.endsWith('/transformations')) return { tab: 'transformations' }
  if (pathname.endsWith('/pipelines')) return { tab: 'pipelines' }
  if (pathname.endsWith('/orchestration')) return { tab: 'orchestration' }
  if (pathname.endsWith('/schedules')) return { tab: 'schedules' }
  if (pathname.endsWith('/refresh')) return { tab: 'refresh' }
  if (pathname.endsWith('/quality/rules')) return { tab: 'quality-rules' }
  if (pathname.endsWith('/quality/issues')) return { tab: 'quality-issues' }
  if (pathname.endsWith('/quality')) return { tab: 'quality' }
  if (pathname.endsWith('/lineage')) return { tab: 'lineage' }
  if (pathname.endsWith('/monitoring')) return { tab: 'monitoring' }
  if (pathname.endsWith('/activity')) return { tab: 'activity' }
  if (pathname.endsWith('/settings')) return { tab: 'settings' }
  return { tab: 'overview' }
}

export default function DataManagementPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const loc = useLocation()
  const navigate = useNavigate()
  const { sourceId, datasetId } = useParams<{
    sourceId?: string
    datasetId?: string
    transformationId?: string
    pipelineId?: string
  }>()

  const parsed = useMemo(() => dataTabFromPath(loc.pathname), [loc.pathname])
  const [tab, setTab] = useState<DataTab>(parsed.tab)
  const [dsSub, setDsSub] = useState<'overview' | 'schema' | 'preview' | 'profile'>(parsed.dsSub || 'overview')

  useEffect(() => {
    setTab(parsed.tab)
    if (parsed.dsSub) setDsSub(parsed.dsSub)
  }, [parsed])

  const [dsSearch, setDsSearch] = useState('')
  const [dsForm, setDsForm] = useState({ name: '', description: '', record_type_filter: '' })
  const [selectedDatasetId, setSelectedDatasetId] = useState<string>('')
  const [transformForm, setTransformForm] = useState({ name: '', operation: 'DEDUPLICATE' })
  const [schemaFilter, setSchemaFilter] = useState('')

  const connectorsQ = useQuery({ queryKey: ['data-connectors'], queryFn: () => dataApi.listConnectors() })
  const sourcesQ = useQuery({ queryKey: ['data-sources'], queryFn: () => dataApi.listSources() })
  const jobsQ = useQuery({ queryKey: ['data-jobs'], queryFn: () => dataApi.listJobs() })
  const datasetsQ = useQuery({ queryKey: ['analytics-bi-datasets'], queryFn: () => dataApi.listDatasets() })
  const lineageQ = useQuery({ queryKey: ['analytics-bi-lineage-dr'], queryFn: () => dataApi.getLineageAndDr() })
  const auditQ = useQuery({
    queryKey: ['data-audit-logs'],
    queryFn: () => dataApi.listAuditLogs(40),
    enabled: tab === 'activity' || tab === 'overview',
  })

  const datasets = useMemo(() => datasetsQ.data?.items || [], [datasetsQ.data?.items])
  const effectiveDatasetId = datasetId || selectedDatasetId || datasets[0]?.id || ''

  const previewQ = useQuery({
    queryKey: ['analytics-bi-dataset-preview', effectiveDatasetId],
    queryFn: () => dataApi.previewDataset(effectiveDatasetId, 50),
    enabled:
      Boolean(effectiveDatasetId) &&
      (tab === 'dataset-detail' || tab === 'preparation' || tab === 'quality' || tab === 'quality-issues'),
  })

  const sourceSchemaQ = useQuery({
    queryKey: ['data-source-schema', sourceId],
    queryFn: () => dataApi.getSourceSchema(sourceId!),
    enabled: Boolean(sourceId) && tab === 'source-detail',
  })

  const createDsMut = useMutation({
    mutationFn: () =>
      dataApi.createDataset({
        name: dsForm.name.trim(),
        description: dsForm.description.trim(),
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
    mutationFn: (id: string) => dataApi.refreshDataset(id),
    onSuccess: () => {
      toast.ok('Dataset refreshed from latest ingested records')
      void qc.invalidateQueries({ queryKey: ['analytics-bi-datasets'] })
      void qc.invalidateQueries({ queryKey: ['analytics-bi-dataset-preview'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const deleteDsMut = useMutation({
    mutationFn: (id: string) => dataApi.deleteDataset(id),
    onSuccess: () => {
      toast.ok('Dataset removed')
      void qc.invalidateQueries({ queryKey: ['analytics-bi-datasets'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const profileDsMut = useMutation({
    mutationFn: (id: string) => dataApi.profileDataset(id),
    onSuccess: () => {
      toast.ok('Dataset profile recomputed')
      void qc.invalidateQueries({ queryKey: ['analytics-bi-datasets'] })
      void qc.invalidateQueries({ queryKey: ['analytics-bi-dataset-preview'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const transformMut = useMutation({
    mutationFn: () =>
      dataApi.transformDataset(effectiveDatasetId, {
        name: transformForm.name.trim() || `${transformForm.operation}_STEP`,
        operation: transformForm.operation,
      }),
    onSuccess: () => {
      toast.ok('Transformation recorded & applied')
      setTransformForm({ name: '', operation: 'DEDUPLICATE' })
      void qc.invalidateQueries({ queryKey: ['analytics-bi-datasets'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const testSourceMut = useMutation({
    mutationFn: (id: string) => dataApi.testSource(id),
    onSuccess: (res) => toast.ok(res.ok ? `Connection healthy (${res.latency_ms ?? 0}ms)` : res.detail || 'Test failed'),
    onError: (e: Error) => toast.err(e.message),
  })

  const syncSourceMut = useMutation({
    mutationFn: (id: string) => dataApi.syncSource(id),
    onSuccess: () => {
      toast.ok('Synchronization job triggered')
      void qc.invalidateQueries({ queryKey: ['data-jobs'] })
      void qc.invalidateQueries({ queryKey: ['data-sources'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const deleteSourceMut = useMutation({
    mutationFn: (id: string) => dataApi.deleteSource(id),
    onSuccess: () => {
      toast.ok('Data source deleted')
      void qc.invalidateQueries({ queryKey: ['data-sources'] })
      navigate('/analytics-suite/data/sources')
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const [ruleForm, setRuleForm] = useState({
    name: '',
    column_name: '',
    rule_type: 'NOT_NULL' as 'NOT_NULL' | 'NUMERIC_RANGE' | 'REGEX' | 'ALLOWED_VALUES' | 'UNIQUE',
    severity: 'MEDIUM' as 'HIGH' | 'MEDIUM' | 'LOW',
    min: '',
    max: '',
    pattern: '',
    allowed_values: '',
  })

  const qualityRulesQ = useQuery({
    queryKey: ['ingestion-quality-rules'],
    queryFn: () => api.get<{ items: any[] }>('/ingestion/quality/rules'),
    enabled: tab === 'quality' || tab === 'quality-rules' || tab === 'quality-issues',
  })

  const qualityIssuesQ = useQuery({
    queryKey: ['ingestion-quality-issues'],
    queryFn: () => api.get<{ items: any[] }>('/ingestion/quality/issues'),
    enabled: tab === 'quality' || tab === 'quality-rules' || tab === 'quality-issues',
  })

  const createRuleMut = useMutation({
    mutationFn: () => {
      const params: Record<string, any> = {}
      if (ruleForm.rule_type === 'NUMERIC_RANGE') {
        if (ruleForm.min !== '') params.min = Number(ruleForm.min)
        if (ruleForm.max !== '') params.max = Number(ruleForm.max)
      } else if (ruleForm.rule_type === 'REGEX') {
        params.pattern = ruleForm.pattern
      } else if (ruleForm.rule_type === 'ALLOWED_VALUES') {
        params.allowed_values = ruleForm.allowed_values.split(',').map((s) => s.trim()).filter(Boolean)
      }
      return api.post('/ingestion/quality/rules', {
        dataset_id: effectiveDatasetId || null,
        name: ruleForm.name.trim(),
        column_name: ruleForm.column_name.trim(),
        rule_type: ruleForm.rule_type,
        severity: ruleForm.severity,
        params,
      })
    },
    onSuccess: () => {
      toast.ok('Quality rule created')
      setRuleForm({ name: '', column_name: '', rule_type: 'NOT_NULL', severity: 'MEDIUM', min: '', max: '', pattern: '', allowed_values: '' })
      void qc.invalidateQueries({ queryKey: ['ingestion-quality-rules'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const evaluateRuleMut = useMutation({
    mutationFn: (id: string) => api.post<any>(`/ingestion/quality/rules/${id}/evaluate`, {}),
    onSuccess: (res) => {
      toast.ok(`Evaluated: ${res.pass_rate}% pass (${res.violation_count} violations)`)
      void qc.invalidateQueries({ queryKey: ['ingestion-quality-rules'] })
      void qc.invalidateQueries({ queryKey: ['ingestion-quality-issues'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const deleteRuleMut = useMutation({
    mutationFn: (id: string) => api.del(`/ingestion/quality/rules/${id}`),
    onSuccess: () => {
      toast.ok('Quality rule deleted')
      void qc.invalidateQueries({ queryKey: ['ingestion-quality-rules'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const updateIssueMut = useMutation({
    mutationFn: (payload: { id: string; body: Record<string, any> }) =>
      api.patch(`/ingestion/quality/issues/${payload.id}`, payload.body),
    onSuccess: () => {
      toast.ok('Issue updated')
      void qc.invalidateQueries({ queryKey: ['ingestion-quality-issues'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const deleteIssueMut = useMutation({
    mutationFn: (id: string) => api.del(`/ingestion/quality/issues/${id}`),
    onSuccess: () => {
      toast.ok('Issue removed')
      void qc.invalidateQueries({ queryKey: ['ingestion-quality-issues'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const sources = useMemo(() => sourcesQ.data?.items || [], [sourcesQ.data?.items])
  const connectors = useMemo(() => connectorsQ.data?.items || [], [connectorsQ.data?.items])
  const jobs = useMemo(() => jobsQ.data?.items || [], [jobsQ.data?.items])
  const nodes = lineageQ.data?.lineage_nodes
  const dr = lineageQ.data?.disaster_recovery

  const succeededJobs = jobs.filter((j) => j.status === 'COMPLETED' || j.status === 'SUCCEEDED').length
  const failedJobs = jobs.filter((j) => j.status === 'FAILED').length
  const avgQuality =
    datasets.length > 0
      ? Math.round((datasets.reduce((acc, d) => acc + Number(d.quality_score || 0), 0) / datasets.length) * 10) / 10
      : 0
  const activeSource = sources.find((s) => s.id === sourceId)
  const filteredDatasets = datasets.filter(
    (d) => !dsSearch.trim() || d.name.toLowerCase().includes(dsSearch.toLowerCase())
  )

  return (
    <div className="space-y-5">
      <PageHeader
        title="Data Management & Engineering"
        description="Connect sources, ingest records, manage schemas & quality, orchestrate pipelines, and inspect end-to-end lineage."
        actions={
          <button
            type="button"
            onClick={() => {
              sourcesQ.refetch()
              datasetsQ.refetch()
              jobsQ.refetch()
            }}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-3 py-1.5 text-xs font-medium hover:bg-[#F7F9FC] dark:hover:bg-white/5"
          >
            <RefreshCw className={`size-3.5 ${jobsQ.isFetching ? 'animate-spin' : ''}`} /> Refresh
          </button>
        }
      />

      {/* Route-synced Data Engineering Navigation */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-[#E7ECF2] dark:border-white/10 pb-2">
        {DATA_NAV.map((item) => {
          const active =
            tab === item.id ||
            (tab === 'source-detail' && item.id === 'sources') ||
            (tab === 'dataset-detail' && item.id === 'datasets') ||
            (tab === 'transformation-detail' && item.id === 'transformations') ||
            ((tab === 'pipeline-detail' || tab === 'pipeline-runs') && item.id === 'pipelines')
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id)
                navigate(item.path)
              }}
              className={`shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? 'bg-[#00BFFF]/15 text-[#0095D4] dark:text-[#02CCFE]'
                  : 'text-[#718096] hover:text-[#172033] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/5'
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
            <MetricCard label="Data Sources" value={sources.length} comparison={`${connectors.length} connector types`} />
            <MetricCard label="Managed Datasets" value={datasets.length} comparison={`Avg quality ${avgQuality}%`} />
            <MetricCard label="Pipeline / Sync Runs" value={jobs.length} comparison={`${succeededJobs} succeeded · ${failedJobs} failed`} status={failedJobs > 0 ? 'negative' : 'positive'} />
            <MetricCard label="Lineage Nodes" value={(nodes?.datasets ?? 0) + (nodes?.transformations ?? 0) + (nodes?.semantic_metrics ?? 0)} comparison="Datasets, transforms & metrics" />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <ChartContainer title="Source Health" subtitle="Configured tenant data sources">
              <DataTable
                columns={[
                  { key: 'name', label: 'Source' },
                  { key: 'type', label: 'Type' },
                  { key: 'status', label: 'Status', align: 'right' },
                ]}
                rows={sources.slice(0, 6).map((s) => ({
                  name: (
                    <button type="button" onClick={() => navigate(`/analytics-suite/data/sources/${s.id}`)} className="font-medium text-[#0095D4] hover:underline">
                      {s.name}
                    </button>
                  ),
                  type: <span className="font-mono text-[11px]">{s.connector_type}</span>,
                  status: <StatusIndicator status={s.last_error ? 'failure' : 'success'} label={s.last_error ? 'Error' : s.status || 'Active'} />,
                }))}
                emptyTitle="No data sources configured"
              />
            </ChartContainer>

            <ChartContainer title="Recent Pipeline & Sync Jobs" subtitle="Latest ingestion executions">
              <DataTable
                columns={[
                  { key: 'source', label: 'Source' },
                  { key: 'records', label: 'Processed', align: 'right' },
                  { key: 'status', label: 'Status', align: 'right' },
                ]}
                rows={jobs.slice(0, 6).map((j) => ({
                  source: <span className="font-medium">{j.source_name || j.id.slice(0, 8)}</span>,
                  records: (j.records_processed ?? 0).toLocaleString(),
                  status: <StatusIndicator status={j.status === 'FAILED' ? 'failure' : 'success'} label={j.status} />,
                }))}
                emptyTitle="No ingestion jobs yet"
              />
            </ChartContainer>
          </div>
        </div>
      )}

      {/* 2. SOURCES & INGESTION */}
      {(tab === 'sources' || tab === 'ingestion') && <DataIngestionPage />}

      {/* 3. SOURCE DETAIL */}
      {tab === 'source-detail' && (
        <div className="space-y-4">
          <button type="button" onClick={() => navigate('/analytics-suite/data/sources')} className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0095D4] hover:underline">
            <ArrowLeft className="size-3.5" /> Back to Data Sources
          </button>
          {activeSource ? (
            <div className="space-y-4">
              <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-[#172033] dark:text-white">{activeSource.name}</h2>
                  <p className="text-xs text-[#718096]">{activeSource.connector_type} · Schedule: {activeSource.schedule_cron || 'Manual'}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <button type="button" onClick={() => testSourceMut.mutate(activeSource.id)} className="rounded-md border border-[#E7ECF2] dark:border-white/10 px-3 py-1.5 font-medium">
                    Test Connection
                  </button>
                  <button type="button" onClick={() => syncSourceMut.mutate(activeSource.id)} className="rounded-md bg-[#0095D4] text-white px-3 py-1.5 font-semibold">
                    Sync Now
                  </button>
                  <button type="button" onClick={() => deleteSourceMut.mutate(activeSource.id)} className="inline-flex items-center gap-1 rounded-md border border-rose-300 text-rose-600 px-3 py-1.5 font-medium">
                    <Trash2 className="size-3.5" /> Delete
                  </button>
                </div>
              </div>
              <ChartContainer title="Discovered Source Schema" subtitle="Inferred columns from /ingestion/sources/{id}/schema">
                <DataTable
                  columns={[
                    { key: 'col', label: 'Column' },
                    { key: 'type', label: 'Type' },
                    { key: 'sample', label: 'Sample' },
                  ]}
                  rows={(sourceSchemaQ.data?.columns || []).map((c) => ({
                    col: <span className="font-mono text-xs">{c.column}</span>,
                    type: <StatusIndicator status="neutral" label={c.inferred_type} />,
                    sample: <span className="text-[#718096] text-xs">{c.sample || '—'}</span>,
                  }))}
                  emptyTitle="Schema not inspected yet"
                />
              </ChartContainer>
            </div>
          ) : (
            <EmptyState title="Source not found" description="Return to Sources to select a valid data source." />
          )}
        </div>
      )}

      {/* 4. CONNECTORS */}
      {tab === 'connectors' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {connectors.map((c: any) => {
            const cType = c.connector_type || c.type || 'CUSTOM'
            const cName = c.display_name || c.name || cType
            return (
              <div key={cType} className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#172033] dark:text-white">{cName}</span>
                  <StatusIndicator status="success" label={c.status || 'Available'} />
                </div>
                <p className="text-[#718096]">{c.description || `Connector type: ${cType}`}</p>
                <button
                  type="button"
                  onClick={() => navigate('/analytics-suite/data/sources')}
                  className="text-[#0095D4] font-medium hover:underline"
                >
                  Configure in Sources →
                </button>
              </div>
            )
          })}
        </div>
      )}

      {/* 5. DATASETS LISTING */}
      {tab === 'datasets' && (
        <div className="space-y-4">
          <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#172033] dark:text-white flex items-center gap-1.5">
                <Table2 className="size-4 text-[#0095D4]" /> Register Managed Dataset
              </h2>
              <input
                value={dsSearch}
                onChange={(e) => setDsSearch(e.target.value)}
                placeholder="Search datasets..."
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-3 py-1.5 outline-none w-52"
              />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
              <input
                value={dsForm.name}
                onChange={(e) => setDsForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="Dataset name"
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-3 py-1.5 outline-none"
              />
              <input
                value={dsForm.description}
                onChange={(e) => setDsForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="Description"
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-3 py-1.5 outline-none"
              />
              <select
                value={dsForm.record_type_filter}
                onChange={(e) => setDsForm((f) => ({ ...f, record_type_filter: e.target.value }))}
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-3 py-1.5 outline-none"
              >
                <option value="">All Record Types</option>
                <option value="REVENUE">REVENUE</option>
                <option value="EXPENSE">EXPENSE</option>
                <option value="INVOICE">INVOICE</option>
              </select>
              <button
                type="button"
                disabled={!dsForm.name.trim() || createDsMut.isPending}
                onClick={() => createDsMut.mutate()}
                className="rounded-md bg-[#0095D4] hover:bg-[#007eb5] text-white px-4 py-1.5 font-semibold disabled:opacity-50"
              >
                {createDsMut.isPending ? 'Creating...' : 'Create Dataset'}
              </button>
            </div>
          </div>

          <DataTable
            columns={[
              { key: 'name', label: 'Dataset' },
              { key: 'rows', label: 'Rows', align: 'right' },
              { key: 'cols', label: 'Cols', align: 'right' },
              { key: 'quality', label: 'Quality', align: 'right' },
              { key: 'version', label: 'Version', align: 'right' },
              { key: 'actions', label: 'Actions', align: 'right' },
            ]}
            rows={filteredDatasets.map((d) => ({
              name: (
                <button type="button" onClick={() => navigate(`/analytics-suite/data/datasets/${d.id}`)} className="font-medium text-[#0095D4] hover:underline">
                  {d.name}
                </button>
              ),
              rows: d.row_count.toLocaleString(),
              cols: d.column_count,
              quality: <StatusIndicator status={d.quality_score >= 90 ? 'success' : 'warning'} label={`${d.quality_score}%`} />,
              version: <span className="font-mono">v{d.version ?? 1}</span>,
              actions: (
                <div className="inline-flex items-center gap-2">
                  <button type="button" onClick={() => navigate(`/analytics-suite/data/datasets/${d.id}/analyze`)} className="text-[#0095D4] hover:underline inline-flex items-center gap-1 font-semibold">
                    <Play className="size-3.5" /> Analyze
                  </button>
                  <button type="button" onClick={() => navigate(`/analytics-suite/data/datasets/${d.id}/preview`)} className="text-[#718096] hover:text-[#172033] inline-flex items-center gap-1">
                    <Eye className="size-3.5" /> Preview
                  </button>
                  <button type="button" onClick={() => refreshDsMut.mutate(d.id)} title="Refresh dataset" className="text-[#718096] hover:text-[#172033]">
                    <RefreshCw className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Delete dataset"
                    disabled={deleteDsMut.isPending}
                    onClick={() => {
                      if (window.confirm(`Delete dataset "${d.name}"?`)) {
                        deleteDsMut.mutate(d.id)
                      }
                    }}
                    className="text-rose-500 hover:text-rose-600 disabled:opacity-40"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              ),
            }))}
            emptyTitle="No datasets registered yet"
          />
        </div>
      )}

      {/* 6. DATASET DETAIL (Overview / Schema / Preview / Profile) */}
      {tab === 'dataset-detail' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button type="button" onClick={() => navigate('/analytics-suite/data/datasets')} className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0095D4] hover:underline">
              <ArrowLeft className="size-3.5" /> Back to Datasets
            </button>
            <div className="flex items-center gap-1 text-xs">
              {(['overview', 'schema', 'preview', 'profile'] as const).map((sub) => (
                <button
                  key={sub}
                  type="button"
                  onClick={() => {
                    setDsSub(sub)
                    navigate(sub === 'overview' ? `/analytics-suite/data/datasets/${effectiveDatasetId}` : `/analytics-suite/data/datasets/${effectiveDatasetId}/${sub}`)
                  }}
                  className={`rounded-md px-3 py-1 font-medium capitalize ${
                    dsSub === sub ? 'bg-[#0095D4] text-white' : 'bg-white dark:bg-[#101A2B] border border-[#E7ECF2] dark:border-white/10 text-[#718096]'
                  }`}
                >
                  {sub}
                </button>
              ))}
              <button
                type="button"
                onClick={() => navigate(`/analytics-suite/data/datasets/${effectiveDatasetId}/analyze`)}
                className="rounded-md bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1 font-semibold inline-flex items-center gap-1"
              >
                <Play className="size-3" /> Analyze
              </button>
            </div>
          </div>

          {previewQ.data ? (
            <>
              {dsSub === 'overview' && (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  <MetricCard label="Dataset" value={previewQ.data.dataset.name} comparison={`Version ${previewQ.data.dataset.version ?? 1}`} />
                  <MetricCard label="Row Count" value={previewQ.data.quality.total_rows} comparison={`${previewQ.data.columns.length} columns`} />
                  <MetricCard label="Quality Score" value={`${previewQ.data.dataset.quality_score}%`} comparison={`Validity ${previewQ.data.quality.validity_pct}%`} />
                  <MetricCard label="Last Updated" value={previewQ.data.dataset.updated_at ? fmtDate(previewQ.data.dataset.updated_at) : '—'} comparison="Server-profiled" />
                </div>
              )}

              {dsSub === 'schema' && (
                <ChartContainer
                  title="Dataset Schema"
                  subtitle={`${previewQ.data.columns.length} columns`}
                  actions={
                    <input
                      value={schemaFilter}
                      onChange={(e) => setSchemaFilter(e.target.value)}
                      placeholder="Filter columns..."
                      className="rounded-md border border-[#E7ECF2] dark:border-white/10 px-2.5 py-1 text-xs outline-none"
                    />
                  }
                >
                  <DataTable
                    columns={[
                      { key: 'name', label: 'Column' },
                      { key: 'type', label: 'Type', align: 'right' },
                    ]}
                    rows={previewQ.data.columns
                      .filter((c) => !schemaFilter.trim() || c.name.toLowerCase().includes(schemaFilter.toLowerCase()))
                      .map((c) => ({
                        name: <span className="font-mono text-xs">{c.name}</span>,
                        type: <StatusIndicator status="neutral" label={c.type} />,
                      }))}
                  />
                </ChartContainer>
              )}

              {dsSub === 'preview' && (
                <ChartContainer title="Authorized Record Preview" subtitle="Limited to 50 rows">
                  <DataTable
                    columns={[
                      { key: 'occurred_at', label: 'Occurred At' },
                      { key: 'record_type', label: 'Type' },
                      { key: 'category', label: 'Category' },
                      { key: 'amount', label: 'Amount', align: 'right' },
                      { key: 'status', label: 'Validation', align: 'right' },
                    ]}
                    rows={previewQ.data.rows.map((r) => ({
                      occurred_at: <span className="text-[#718096]">{r.occurred_at ? fmtDate(String(r.occurred_at)) : '—'}</span>,
                      record_type: <span className="font-mono text-[11px]">{String(r.record_type || '')}</span>,
                      category: String(r.category || 'General'),
                      amount: <span className="font-semibold tabular-nums">{Number(r.amount || 0).toLocaleString()}</span>,
                      status: <StatusIndicator status={r.validation_status === 'VALID' ? 'success' : 'warning'} label={String(r.validation_status || '')} />,
                    }))}
                  />
                </ChartContainer>
              )}

              {dsSub === 'profile' && (
                <div className="space-y-4">
                  <div className="flex justify-end">
                    <button type="button" onClick={() => profileDsMut.mutate(effectiveDatasetId)} className="rounded-md bg-[#0095D4] text-white px-3 py-1.5 text-xs font-semibold">
                      Recompute Profile
                    </button>
                  </div>
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    <MetricCard label="Completeness" value={`${previewQ.data.quality.completeness_pct}%`} />
                    <MetricCard label="Validity" value={`${previewQ.data.quality.validity_pct}%`} comparison={`${previewQ.data.quality.invalid_rows} invalid`} />
                    <MetricCard label="Uniqueness" value={`${previewQ.data.quality.uniqueness_pct}%`} comparison={`${previewQ.data.quality.duplicate_rows} duplicates`} />
                    <MetricCard label="Valid Rows" value={previewQ.data.quality.valid_rows} comparison={`of ${previewQ.data.quality.total_rows} total`} />
                  </div>
                </div>
              )}
            </>
          ) : (
            <EmptyState title="Select a dataset" description="Choose a dataset from the Datasets list." />
          )}
        </div>
      )}

      {/* 7. PREPARATION & TRANSFORMATIONS */}
      {(tab === 'preparation' || tab === 'transformations' || tab === 'transformation-detail') && (
        <div className="space-y-4">
          <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#172033] dark:text-white flex items-center gap-1.5">
                <Wrench className="size-4 text-[#0095D4]" /> Dataset Transformation &amp; Preparation
              </h2>
              <StatusIndicator status="neutral" label="POST /analytics-bi/datasets/{id}/transform" />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
              <select
                value={effectiveDatasetId}
                onChange={(e) => setSelectedDatasetId(e.target.value)}
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-3 py-1.5 outline-none"
              >
                {datasets.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
              <input
                value={transformForm.name}
                onChange={(e) => setTransformForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="Transformation step name"
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-3 py-1.5 outline-none"
              />
              <select
                value={transformForm.operation}
                onChange={(e) => setTransformForm((f) => ({ ...f, operation: e.target.value }))}
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-3 py-1.5 outline-none"
              >
                <option value="DEDUPLICATE">Remove Duplicate Records</option>
                <option value="NORMALIZE_CURRENCY">Normalize Currency</option>
                <option value="TRIM_CATEGORIES">Trim &amp; Standardize Categories</option>
                <option value="FILTER_VALID">Filter Validated Records Only</option>
              </select>
              <button
                type="button"
                disabled={!effectiveDatasetId || transformMut.isPending}
                onClick={() => transformMut.mutate()}
                className="inline-flex items-center justify-center gap-1.5 rounded-md bg-[#0095D4] hover:bg-[#007eb5] text-white px-4 py-1.5 font-semibold disabled:opacity-50"
              >
                <Play className="size-3.5" /> Apply Transform
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 8. PIPELINES, RUNS & ORCHESTRATION */}
      {(tab === 'pipelines' || tab === 'pipeline-detail' || tab === 'pipeline-runs' || tab === 'orchestration') && (
        <PipelinesPage />
      )}

      {/* 9. SCHEDULES */}
      {tab === 'schedules' && (
        <div className="space-y-4">
          <ChartContainer title="Configured Source Sync Schedules" subtitle="Cron schedules registered on /ingestion/sources">
            <DataTable
              columns={[
                { key: 'name', label: 'Source' },
                { key: 'type', label: 'Connector' },
                { key: 'cron', label: 'Schedule Cron' },
                { key: 'last', label: 'Last Synced', align: 'right' },
              ]}
              rows={sources.map((s) => ({
                name: <span className="font-medium">{s.name}</span>,
                type: <span className="font-mono text-[11px]">{s.connector_type}</span>,
                cron: <span className="font-mono text-xs text-[#0095D4]">{s.schedule_cron || 'Manual only'}</span>,
                last: <span className="text-[#718096]">{s.last_synced_at ? fmtDate(s.last_synced_at) : 'Never'}</span>,
              }))}
              emptyTitle="No scheduled sources"
            />
          </ChartContainer>
        </div>
      )}

      {/* 10. REFRESH MANAGEMENT */}
      {tab === 'refresh' && (
        <ChartContainer title="Dataset Refresh & Freshness" subtitle="Trigger manual dataset refresh via POST /analytics-bi/datasets/{id}/refresh">
          <DataTable
            columns={[
              { key: 'name', label: 'Dataset' },
              { key: 'rows', label: 'Rows', align: 'right' },
              { key: 'version', label: 'Version', align: 'right' },
              { key: 'action', label: 'Refresh', align: 'right' },
            ]}
            rows={datasets.map((d) => ({
              name: <span className="font-medium">{d.name}</span>,
              rows: d.row_count.toLocaleString(),
              version: <span className="font-mono">v{d.version ?? 1}</span>,
              action: (
                <button
                  type="button"
                  disabled={refreshDsMut.isPending}
                  onClick={() => refreshDsMut.mutate(d.id)}
                  className="inline-flex items-center gap-1 text-[#0095D4] hover:underline font-medium"
                >
                  <RefreshCw className="size-3.5" /> Refresh Now
                </button>
              ),
            }))}
            emptyTitle="No datasets registered"
          />
        </ChartContainer>
      )}

      {/* 11. DATA QUALITY, RULES & ISSUES */}
      {(tab === 'quality' || tab === 'quality-rules' || tab === 'quality-issues') && (
        <div className="space-y-4">
          {previewQ.data && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <MetricCard label="Completeness" value={`${previewQ.data.quality.completeness_pct}%`} />
              <MetricCard label="Validity" value={`${previewQ.data.quality.validity_pct}%`} comparison={`${previewQ.data.quality.invalid_rows} invalid rows`} status={previewQ.data.quality.invalid_rows > 0 ? 'negative' : 'positive'} />
              <MetricCard label="Uniqueness" value={`${previewQ.data.quality.uniqueness_pct}%`} comparison={`${previewQ.data.quality.duplicate_rows} duplicates`} />
              <MetricCard label="Overall Quality Score" value={`${previewQ.data.dataset.quality_score}%`} comparison={`${(qualityRulesQ.data?.items || []).length} rules · ${(qualityIssuesQ.data?.items || []).filter((i: any) => i.status === 'OPEN').length} open issues`} />
            </div>
          )}

          {(tab === 'quality' || tab === 'quality-rules') && (
            <div className="space-y-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  createRuleMut.mutate()
                }}
                className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3 text-xs"
              >
                <div className="font-semibold text-[#172033] dark:text-white">Create Column Quality Rule</div>
                <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
                  <input
                    required
                    placeholder="Rule name (e.g. Non-negative Sales)"
                    value={ruleForm.name}
                    onChange={(e) => setRuleForm((f) => ({ ...f, name: e.target.value }))}
                    className="rounded border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2.5 py-1.5 outline-none"
                  />
                  <input
                    required
                    placeholder="Column name (e.g. gross_sales_kes)"
                    value={ruleForm.column_name}
                    onChange={(e) => setRuleForm((f) => ({ ...f, column_name: e.target.value }))}
                    className="rounded border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2.5 py-1.5 outline-none"
                  />
                  <select
                    value={ruleForm.rule_type}
                    onChange={(e) => setRuleForm((f) => ({ ...f, rule_type: e.target.value as any }))}
                    className="rounded border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2.5 py-1.5"
                  >
                    <option value="NOT_NULL">Not Null</option>
                    <option value="NUMERIC_RANGE">Numeric Range</option>
                    <option value="REGEX">Regex Match</option>
                    <option value="ALLOWED_VALUES">Allowed Values</option>
                    <option value="UNIQUE">Unique</option>
                  </select>
                  <select
                    value={ruleForm.severity}
                    onChange={(e) => setRuleForm((f) => ({ ...f, severity: e.target.value as any }))}
                    className="rounded border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2.5 py-1.5"
                  >
                    <option value="HIGH">High Severity</option>
                    <option value="MEDIUM">Medium Severity</option>
                    <option value="LOW">Low Severity</option>
                  </select>
                </div>

                {ruleForm.rule_type === 'NUMERIC_RANGE' && (
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      placeholder="Min value (optional)"
                      value={ruleForm.min}
                      onChange={(e) => setRuleForm((f) => ({ ...f, min: e.target.value }))}
                      className="rounded border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2.5 py-1.5 outline-none"
                    />
                    <input
                      type="number"
                      placeholder="Max value (optional)"
                      value={ruleForm.max}
                      onChange={(e) => setRuleForm((f) => ({ ...f, max: e.target.value }))}
                      className="rounded border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2.5 py-1.5 outline-none"
                    />
                  </div>
                )}
                {ruleForm.rule_type === 'REGEX' && (
                  <input
                    required
                    placeholder="Regex pattern (e.g. ^AQV-\\d+$)"
                    value={ruleForm.pattern}
                    onChange={(e) => setRuleForm((f) => ({ ...f, pattern: e.target.value }))}
                    className="w-full rounded border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2.5 py-1.5 outline-none"
                  />
                )}
                {ruleForm.rule_type === 'ALLOWED_VALUES' && (
                  <input
                    required
                    placeholder="Comma-separated allowed values (e.g. Completed, Pending, Refunded)"
                    value={ruleForm.allowed_values}
                    onChange={(e) => setRuleForm((f) => ({ ...f, allowed_values: e.target.value }))}
                    className="w-full rounded border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2.5 py-1.5 outline-none"
                  />
                )}

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={createRuleMut.isPending}
                    className="rounded bg-[#0095D4] text-white px-3 py-1.5 font-semibold disabled:opacity-50"
                  >
                    {createRuleMut.isPending ? 'Saving...' : 'Add Quality Rule'}
                  </button>
                </div>
              </form>

              <ChartContainer title="Configured Quality Rules" subtitle="Evaluate rules against live tenant records">
                <DataTable
                  columns={[
                    { key: 'name', label: 'Rule' },
                    { key: 'column', label: 'Column' },
                    { key: 'type', label: 'Type' },
                    { key: 'pass', label: 'Pass Rate', align: 'right' },
                    { key: 'violations', label: 'Violations', align: 'right' },
                    { key: 'actions', label: 'Actions', align: 'right' },
                  ]}
                  rows={(qualityRulesQ.data?.items || []).map((r: any) => ({
                    name: <span className="font-medium">{r.name}</span>,
                    column: <span className="font-mono text-[11px]">{r.column_name}</span>,
                    type: <span className="text-[11px] text-[#718096]">{r.rule_type}</span>,
                    pass: (
                      <span className="tabular-nums font-semibold">
                        {r.last_pass_rate != null ? `${r.last_pass_rate}%` : '—'}
                      </span>
                    ),
                    violations: <span className="tabular-nums">{r.last_violation_count ?? 0}</span>,
                    actions: (
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => evaluateRuleMut.mutate(r.id)}
                          className="text-[#0095D4] hover:underline font-medium"
                        >
                          Run Check
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteRuleMut.mutate(r.id)}
                          className="text-rose-500 hover:underline"
                        >
                          Delete
                        </button>
                      </div>
                    ),
                  }))}
                  emptyTitle="No custom quality rules yet"
                  emptyDescription="Create a column rule above and click Run Check to evaluate it."
                />
              </ChartContainer>
            </div>
          )}

          {(tab === 'quality' || tab === 'quality-issues') && (
            <ChartContainer title="Quality Issues Workflow" subtitle="Track, assign, and resolve rule violations">
              <DataTable
                columns={[
                  { key: 'title', label: 'Issue' },
                  { key: 'column', label: 'Column' },
                  { key: 'affected', label: 'Affected Rows', align: 'right' },
                  { key: 'status', label: 'Status' },
                  { key: 'assignee', label: 'Assignee' },
                  { key: 'actions', label: 'Actions', align: 'right' },
                ]}
                rows={(qualityIssuesQ.data?.items || []).map((iss: any) => ({
                  title: <span className="font-medium">{iss.title}</span>,
                  column: <span className="font-mono text-[11px]">{iss.column_name}</span>,
                  affected: <span className="tabular-nums">{iss.affected_rows.toLocaleString()}</span>,
                  status: (
                    <select
                      value={iss.status}
                      onChange={(e) => updateIssueMut.mutate({ id: iss.id, body: { status: e.target.value } })}
                      className="rounded border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2 py-0.5 text-[11px]"
                    >
                      <option value="OPEN">OPEN</option>
                      <option value="IN_PROGRESS">IN_PROGRESS</option>
                      <option value="RESOLVED">RESOLVED</option>
                      <option value="DISMISSED">DISMISSED</option>
                    </select>
                  ),
                  assignee: (
                    <input
                      defaultValue={iss.assignee_email || ''}
                      placeholder="owner@company.com"
                      onBlur={(e) => {
                        if (e.target.value !== (iss.assignee_email || '')) {
                          updateIssueMut.mutate({ id: iss.id, body: { assignee_email: e.target.value } })
                        }
                      }}
                      className="rounded border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2 py-0.5 text-[11px] w-40 outline-none"
                    />
                  ),
                  actions: (
                    <button
                      type="button"
                      onClick={() => deleteIssueMut.mutate(iss.id)}
                      className="text-rose-500 hover:underline text-[11px]"
                    >
                      Remove
                    </button>
                  ),
                }))}
                emptyTitle="No quality issues open"
                emptyDescription="Issues appear automatically when a quality rule check detects violations."
              />
            </ChartContainer>
          )}
        </div>
      )}

      {/* 12. LINEAGE */}
      {tab === 'lineage' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <MetricCard label="Datasets" value={nodes?.datasets ?? 0} />
            <MetricCard label="Transformations" value={nodes?.transformations ?? 0} />
            <MetricCard label="Semantic Metrics" value={nodes?.semantic_metrics ?? 0} />
            <MetricCard label="Dashboards" value={nodes?.dashboards ?? 0} />
          </div>
          <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold flex items-center gap-1.5">
                <GitBranch className="size-4 text-[#0095D4]" /> End-to-End Platform Data Lineage
              </h2>
              <StatusIndicator status="success" label={dr?.immutable_raw_layer ? 'Immutable Raw Layer' : 'Tracked'} />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-5 gap-2">
              {[
                { title: '1. Sources', count: `${sources.length} configured` },
                { title: '2. Ingestion Jobs', count: `${jobs.length} runs` },
                { title: '3. Datasets', count: `${nodes?.datasets ?? 0} registered` },
                { title: '4. Transforms & Metrics', count: `${(nodes?.transformations ?? 0) + (nodes?.semantic_metrics ?? 0)} governed` },
                { title: '5. Dashboards & AI', count: `${nodes?.dashboards ?? 0} dashboards` },
              ].map((step) => (
                <div key={step.title} className="rounded-md border border-[#0095D4]/30 bg-[#F7F9FC] dark:bg-[#0B1220] p-3">
                  <div className="font-semibold text-[#0095D4]">{step.title}</div>
                  <div className="text-[#718096] mt-1">{step.count}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 13. MONITORING */}
      {tab === 'monitoring' && (
        <DataTable
          columns={[
            { key: 'id', label: 'Job ID' },
            { key: 'source', label: 'Source' },
            { key: 'processed', label: 'Processed', align: 'right' },
            { key: 'failed', label: 'Failed', align: 'right' },
            { key: 'status', label: 'Status', align: 'right' },
          ]}
          rows={jobs.map((j) => ({
            id: <span className="font-mono text-[11px]">{j.id.slice(0, 8)}…</span>,
            source: j.source_name || 'Upload / Sync',
            processed: (j.records_processed ?? 0).toLocaleString(),
            failed: (j.records_failed ?? 0).toLocaleString(),
            status: <StatusIndicator status={j.status === 'FAILED' ? 'failure' : 'success'} label={j.status} />,
          }))}
          emptyTitle="No monitoring events recorded"
        />
      )}

      {/* 14. ACTIVITY */}
      {tab === 'activity' && (
        <ChartContainer title="Data Engineering Activity Log" subtitle="Recent events from /org/audit-logs">
          <DataTable
            columns={[
              { key: 'action', label: 'Event' },
              { key: 'resource', label: 'Resource' },
              { key: 'date', label: 'Timestamp', align: 'right' },
            ]}
            rows={(auditQ.data?.items || []).map((a: any) => ({
              action: (
                <span className="inline-flex items-center gap-1.5 font-mono text-xs">
                  <Activity className="size-3.5 text-[#0095D4]" /> {a.action}
                </span>
              ),
              resource: <span className="text-[#718096]">{a.resource_type || 'data'}</span>,
              date: <span className="text-[#718096]">{a.created_at ? fmtDate(a.created_at) : '—'}</span>,
            }))}
            emptyTitle="No activity recorded yet"
          />
        </ChartContainer>
      )}

      {/* 15. SETTINGS */}
      {tab === 'settings' && (
        <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold flex items-center gap-1.5">
              <Settings className="size-4 text-[#0095D4]" /> Data Engineering Governance &amp; Isolation
            </h2>
            <StatusIndicator status="success" label="Enforced Server-Side" />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {[
              { icon: ShieldCheck, text: `Tenant isolation: ${dr?.tenant_isolation || 'business_id scoped'}` },
              { icon: Database, text: `Immutable raw layer: ${dr?.immutable_raw_layer ? 'Enabled' : 'Standard'}` },
              { icon: Layers, text: `Backup strategy: ${dr?.backup_strategy || 'Managed PostgreSQL'}` },
              { icon: Clock, text: `Audit trail: ${dr?.audit_trail || 'Append-only audit log'}` },
            ].map((item) => (
              <div key={item.text} className="flex items-center gap-2 rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] p-3">
                <item.icon className="size-4 text-[#0095D4] shrink-0" />
                <span>{item.text}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
