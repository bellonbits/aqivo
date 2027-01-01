import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useMutation, useQuery } from '@tanstack/react-query'
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts'
import {
  Activity,
  Archive,
  BookmarkPlus,
  CheckCircle2,
  Database,
  FileSpreadsheet,
  Filter,
  FolderKanban,
  History,
  Play,
  RefreshCw,
  Search,
  Trash2,
  TrendingUp,
  Users,
} from 'lucide-react'
import { useToast } from '@/hooks/useToast'
import { fmtDate } from '@/lib/format'
import {
  PageHeader,
  MetricCard,
  ChartContainer,
  DataTable,
  StatusIndicator,
  EmptyState,
  DateRangePicker,
  SaveDialog,
  type DateRangePreset,
} from '@/components/analytics/AnalyticsUI'
import type {
  AdvancedAnalyzeResponse,
  AdvancedTab,
  AnalysisRunHistoryItem,
  AnalyticalWorkspaceItem,
} from '@/features/advanced/types'
import {
  advancedApi,
  appendLocalHistory,
  loadLocalHistory,
  loadLocalWorkspaces,
  saveLocalWorkspaces,
} from '@/features/advanced/services/advancedApi'
import { UnavailableMethodNotice } from '@/features/advanced/components/UnavailableMethodNotice'

const ADV_TABS: Array<{ id: AdvancedTab; label: string; path: string }> = [
  { id: 'overview', label: 'Overview', path: '/analytics-suite/advanced' },
  { id: 'explore', label: 'Explore (EDA)', path: '/analytics-suite/advanced/explore' },
  { id: 'statistics', label: 'Statistics', path: '/analytics-suite/advanced/statistics' },
  { id: 'distributions', label: 'Distributions', path: '/analytics-suite/advanced/distributions' },
  { id: 'correlation', label: 'Correlation', path: '/analytics-suite/advanced/correlation' },
  { id: 'regression', label: 'Regression', path: '/analytics-suite/advanced/regression' },
  { id: 'hypothesis-testing', label: 'Hypothesis Testing', path: '/analytics-suite/advanced/hypothesis-testing' },
  { id: 'time-series', label: 'Time Series', path: '/analytics-suite/advanced/time-series' },
  { id: 'cohorts', label: 'Cohorts & Funnels', path: '/analytics-suite/advanced/cohorts' },
  { id: 'anomalies', label: 'Anomalies', path: '/analytics-suite/advanced/anomalies' },
  { id: 'outliers', label: 'Outliers', path: '/analytics-suite/advanced/outliers' },
  { id: 'comparisons', label: 'Comparisons', path: '/analytics-suite/advanced/comparisons' },
  { id: 'workspaces', label: 'Workspaces', path: '/analytics-suite/advanced/workspaces' },
  { id: 'history', label: 'History', path: '/analytics-suite/advanced/history' },
]

function advTabFromPath(pathname: string): AdvancedTab {
  if (pathname.endsWith('/explore')) return 'explore'
  if (pathname.endsWith('/statistics')) return 'statistics'
  if (pathname.endsWith('/distributions')) return 'distributions'
  if (pathname.endsWith('/correlation')) return 'correlation'
  if (pathname.endsWith('/regression')) return 'regression'
  if (pathname.endsWith('/hypothesis-testing')) return 'hypothesis-testing'
  if (pathname.endsWith('/time-series')) return 'time-series'
  if (pathname.endsWith('/cohorts')) return 'cohorts'
  if (pathname.endsWith('/anomalies')) return 'anomalies'
  if (pathname.endsWith('/outliers')) return 'outliers'
  if (pathname.endsWith('/comparisons')) return 'comparisons'
  if (pathname.endsWith('/workspaces')) return 'workspaces'
  if (pathname.endsWith('/history')) return 'history'
  return 'overview'
}

function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const esc = (v: string | number) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const csv = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export default function AdvancedAnalyticsPage() {
  const toast = useToast()
  const loc = useLocation()
  const navigate = useNavigate()
  const [tab, setTab] = useState<AdvancedTab>(() => advTabFromPath(loc.pathname))

  useEffect(() => {
    setTab(advTabFromPath(loc.pathname))
  }, [loc.pathname])

  const [selectedDatasetId, setSelectedDatasetId] = useState<string>('')
  const [datasetSearch, setDatasetSearch] = useState('')
  const [dateRange, setDateRange] = useState<DateRangePreset>('90D')
  const [cohortType, setCohortType] = useState<'RETENTION' | 'ACQUISITION' | 'BEHAVIORAL' | 'CUSTOM'>('RETENTION')
  const [segmentFilter, setSegmentFilter] = useState<string>('ALL')
  const [anomalySeverity, setAnomalySeverity] = useState<'ALL' | 'HIGH' | 'MEDIUM'>('ALL')
  const [analysisResult, setAnalysisResult] = useState<AdvancedAnalyzeResponse | null>(null)

  const [selectedColumn, setSelectedColumn] = useState<string>('')
  const [corrMethod, setCorrMethod] = useState<'pearson' | 'spearman' | 'kendall'>('pearson')
  const [regModelType, setRegModelType] = useState<'ols' | 'polynomial' | 'ridge' | 'lasso' | 'logistic'>('ols')
  const [hypTestType, setHypTestType] = useState<'anova' | 'welch_t' | 'chi_square' | 'mann_whitney' | 'wilcoxon' | 'kruskal_wallis'>('anova')
  const [anomMethod, setAnomMethod] = useState<'zscore' | 'mad' | 'lof' | 'isolation' | 'seasonal'>('zscore')

  const [savedCohorts, setSavedCohorts] = useState<{ name: string; type: string }[]>([])
  const [saveCohortOpen, setSaveCohortOpen] = useState(false)
  const [workspaces, setWorkspaces] = useState<AnalyticalWorkspaceItem[]>(() => loadLocalWorkspaces())
  const [history, setHistory] = useState<AnalysisRunHistoryItem[]>(() => loadLocalHistory())
  const [wsForm, setWsForm] = useState({ name: '', description: '', notes: '' })
  const [historySearch, setHistorySearch] = useState('')

  const datasetsQ = useQuery({
    queryKey: ['bi-datasets', 'advanced'],
    queryFn: () => advancedApi.listDatasets(),
  })

  const datasets = useMemo(() => datasetsQ.data?.items || [], [datasetsQ.data?.items])
  const effectiveDatasetId = selectedDatasetId || datasets[0]?.id || ''

  const summaryQ = useQuery({
    queryKey: ['bi-advanced', dateRange, effectiveDatasetId, selectedColumn],
    queryFn: () => advancedApi.getSummary(effectiveDatasetId || null, selectedColumn || null),
  })

  const distQ = useQuery({
    queryKey: ['bi-adv-dist', effectiveDatasetId, selectedColumn],
    queryFn: () => advancedApi.runDistributions({ dataset_id: effectiveDatasetId || null, column: selectedColumn || null }),
    enabled: tab === 'distributions',
  })

  const corrQ = useQuery({
    queryKey: ['bi-adv-corr', effectiveDatasetId, corrMethod],
    queryFn: () => advancedApi.runCorrelation({ dataset_id: effectiveDatasetId || null, method: corrMethod }),
    enabled: tab === 'correlation',
  })

  const regQ = useQuery({
    queryKey: ['bi-adv-reg', effectiveDatasetId, regModelType, selectedColumn],
    queryFn: () =>
      advancedApi.runRegression({
        dataset_id: effectiveDatasetId || null,
        target_column: selectedColumn || null,
        model_type: regModelType,
      }),
    enabled: tab === 'regression',
  })

  const hypQ = useQuery({
    queryKey: ['bi-adv-hyp', effectiveDatasetId, hypTestType, selectedColumn],
    queryFn: () =>
      advancedApi.runHypothesisTest({
        dataset_id: effectiveDatasetId || null,
        test_type: hypTestType,
        value_column: selectedColumn || null,
      }),
    enabled: tab === 'hypothesis-testing',
  })

  const anomQ = useQuery({
    queryKey: ['bi-adv-anom', effectiveDatasetId, anomMethod, selectedColumn],
    queryFn: () =>
      advancedApi.runAnomalies({
        dataset_id: effectiveDatasetId || null,
        column: selectedColumn || null,
        method: anomMethod,
      }),
    enabled: tab === 'anomalies',
  })

  const previewQ = useQuery({
    queryKey: ['bi-dataset-preview', effectiveDatasetId],
    queryFn: () => advancedApi.previewDataset(effectiveDatasetId, 50),
    enabled: Boolean(effectiveDatasetId) && (tab === 'explore' || tab === 'outliers' || tab === 'distributions'),
  })

  const profileMut = useMutation({
    mutationFn: (id: string) => advancedApi.profileDataset(id),
    onSuccess: () => {
      toast.ok('Dataset profile recomputed')
      datasetsQ.refetch()
      previewQ.refetch()
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const analyzeMut = useMutation({
    mutationFn: (dsId?: string) =>
      advancedApi.runAnalyze({
        dataset_id: (dsId !== undefined ? dsId : selectedDatasetId) || null,
        column: selectedColumn || null,
      }),
    onSuccess: (res, dsId) => {
      setAnalysisResult(res)
      const next = appendLocalHistory({
        id: `run-${Date.now()}`,
        name: `${res.dataset_name} — Statistical Run`,
        analysisType: tab,
        datasetId: (dsId !== undefined ? dsId : selectedDatasetId) || '',
        datasetName: res.dataset_name,
        status: 'COMPLETED',
        executedAt: new Date().toISOString(),
        sampleSize: res.sample_size,
        summary: `n=${res.sample_size}, mean=${res.descriptive.mean}, R²=${res.regression.r_squared}, t=${res.hypothesis_test.t_stat}`,
      })
      setHistory(next)
      toast.ok(`Statistical analysis completed (${res.sample_size} records)`)
    },
    onError: (e: Error) => {
      const next = appendLocalHistory({
        id: `run-${Date.now()}`,
        name: `Statistical Run`,
        analysisType: tab,
        datasetId: selectedDatasetId || '',
        datasetName: selectedDatasetId || 'All Tenant Records',
        status: 'FAILED',
        executedAt: new Date().toISOString(),
        sampleSize: 0,
        summary: e.message,
      })
      setHistory(next)
      toast.err(e.message)
    },
  })

  const d = summaryQ.data
  const stats = d?.statistics
  const cohorts = d?.cohorts || []
  const segments = (d?.segments || []).filter((s) => (segmentFilter === 'ALL' ? true : s.segment === segmentFilter))
  const anomalies = useMemo(() => {
    const raw = d?.anomalies || []
    return anomalySeverity === 'ALL' ? raw : raw.filter((a) => a.severity === anomalySeverity)
  }, [d?.anomalies, anomalySeverity])

  const funnelSteps = useMemo(() => {
    const raw = d?.funnel || []
    return raw.map((step, idx) => {
      const prev = idx === 0 ? step.count : raw[idx - 1].count
      const convPct = prev > 0 ? Math.round((step.count / prev) * 1000) / 10 : 0
      const dropOff = Math.max(0, prev - step.count)
      const dropPct = prev > 0 ? Math.round((dropOff / prev) * 1000) / 10 : 0
      return { ...step, convPct, dropOff, dropPct }
    })
  }, [d?.funnel])

  const filteredDatasets = useMemo(() => {
    if (!datasetSearch.trim()) return datasets
    const q = datasetSearch.toLowerCase()
    return datasets.filter(
      (ds) =>
        ds.name.toLowerCase().includes(q) ||
        String(ds.description || '').toLowerCase().includes(q)
    )
  }, [datasets, datasetSearch])

  const previewRows = previewQ.data?.rows || []
  const categoryFreqs = useMemo(() => {
    const counts = new Map<string, number>()
    for (const r of previewRows) {
      const cat = String(r.category || 'Uncategorized')
      counts.set(cat, (counts.get(cat) || 0) + 1)
    }
    return Array.from(counts.entries())
      .map(([category, count]) => ({
        category,
        count,
        pct: previewRows.length > 0 ? Math.round((count / previewRows.length) * 1000) / 10 : 0,
      }))
      .sort((a, b) => b.count - a.count)
  }, [previewRows])

  const createWorkspace = () => {
    if (!wsForm.name.trim()) {
      toast.err('Workspace name is required')
      return
    }
    const dsObj = datasets.find((x) => x.id === selectedDatasetId)
    const item: AnalyticalWorkspaceItem = {
      id: `ws-${Date.now()}`,
      name: wsForm.name.trim(),
      description: wsForm.description.trim() || 'Saved analytical configuration',
      datasetId: selectedDatasetId,
      datasetName: dsObj?.name || 'All Validated Tenant Records',
      method: tab === 'workspaces' ? 'statistics' : tab,
      notes: wsForm.notes.trim(),
      archived: false,
      updatedAt: new Date().toISOString(),
    }
    const next = [item, ...workspaces]
    setWorkspaces(next)
    saveLocalWorkspaces(next)
    setWsForm({ name: '', description: '', notes: '' })
    toast.ok(`Saved workspace "${item.name}"`)
  }

  const toggleArchiveWorkspace = (id: string) => {
    const next = workspaces.map((w) => (w.id === id ? { ...w, archived: !w.archived, updatedAt: new Date().toISOString() } : w))
    setWorkspaces(next)
    saveLocalWorkspaces(next)
  }

  const deleteWorkspace = (id: string) => {
    const next = workspaces.filter((w) => w.id !== id)
    setWorkspaces(next)
    saveLocalWorkspaces(next)
    toast.ok('Workspace removed')
  }

  const openWorkspace = (w: AnalyticalWorkspaceItem) => {
    setSelectedDatasetId(w.datasetId)
    const target = ADV_TABS.find((t) => t.id === w.method) || ADV_TABS[2]
    setTab(target.id)
    navigate(target.path)
  }

  const filteredHistory = useMemo(() => {
    if (!historySearch.trim()) return history
    const q = historySearch.toLowerCase()
    return history.filter(
      (h) =>
        h.name.toLowerCase().includes(q) ||
        h.analysisType.toLowerCase().includes(q) ||
        h.datasetName.toLowerCase().includes(q)
    )
  }, [history, historySearch])

  const renderDatasetRunner = (actionLabel = 'Run Server-Side Analysis') => (
    <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
      <div className="space-y-0.5">
        <div className="font-semibold text-[#172033] dark:text-white">Dataset &amp; Execution Target</div>
        <div className="text-[11px] text-[#718096]">
          Computations run server-side via Python statistics on validated tenant records.
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <select
          value={selectedDatasetId}
          onChange={(e) => setSelectedDatasetId(e.target.value)}
          className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-3 py-1.5"
        >
          <option value="">All Validated Tenant Records</option>
          {datasets.map((ds) => (
            <option key={ds.id} value={ds.id}>
              {ds.name} ({ds.row_count} rows)
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={analyzeMut.isPending}
          onClick={() => analyzeMut.mutate(selectedDatasetId)}
          className="inline-flex items-center gap-1.5 rounded-md bg-[#0095D4] hover:bg-[#007eb5] text-white px-4 py-1.5 font-semibold disabled:opacity-50"
        >
          <Play className="size-3.5" />
          {analyzeMut.isPending ? 'Analyzing...' : actionLabel}
        </button>
      </div>
    </div>
  )

  return (
    <div className="space-y-5">
      <PageHeader
        title="Advanced Analytics"
        description="Exploratory data analysis, descriptive statistics, regression, hypothesis testing, time-series, cohorts, and anomaly detection."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <DateRangePicker value={dateRange} onChange={setDateRange} />
            <button
              type="button"
              onClick={() => {
                summaryQ.refetch()
                datasetsQ.refetch()
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2.5 py-1.5 text-xs font-medium text-[#172033] dark:text-white hover:bg-[#F7F9FC] dark:hover:bg-white/5"
            >
              <RefreshCw className={`size-3.5 ${summaryQ.isFetching ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        }
      />

      {/* Route-synced Advanced Analytics Sub-Navigation */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-[#E7ECF2] dark:border-white/10 pb-2">
        {ADV_TABS.map((t) => {
          const active = tab === t.id
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id)
                navigate(t.path)
              }}
              className={`shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? 'bg-[#00BFFF]/15 text-[#0095D4] dark:text-[#02CCFE]'
                  : 'text-[#718096] hover:text-[#172033] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/5'
              }`}
            >
              {t.label}
            </button>
          )
        })}
      </div>

      {/* 1. OVERVIEW */}
      {tab === 'overview' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <MetricCard label="Authorized Datasets" value={datasets.length} comparison="Available for EDA & modeling" />
            <MetricCard
              label="Validated Sample Size"
              value={stats?.sample_size ?? 0}
              comparison={`Mean ${(stats?.mean ?? 0).toLocaleString()} · SD ${(stats?.std_dev ?? 0).toLocaleString()}`}
            />
            <MetricCard
              label="Z-Score Anomalies"
              value={(d?.anomalies || []).length}
              comparison="|z| >= 2.0 flagged records"
              status={(d?.anomalies || []).length > 0 ? 'negative' : 'positive'}
            />
            <MetricCard
              label="Saved Workspaces / Runs"
              value={`${workspaces.filter((w) => !w.archived).length} / ${history.length}`}
              comparison="Reproducible local configs"
            />
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {[
              { id: 'explore' as AdvancedTab, title: 'Exploratory Analysis', desc: 'Dataset profiling, schema & quality checks', Icon: Database },
              { id: 'statistics' as AdvancedTab, title: 'Descriptive Statistics', desc: 'Mean, median, quartiles, variance & SD', Icon: Activity },
              { id: 'correlation' as AdvancedTab, title: 'Correlation', desc: 'Pearson r association & limitations', Icon: TrendingUp },
              { id: 'regression' as AdvancedTab, title: 'Regression', desc: 'OLS linear fit, R² & RMSE', Icon: TrendingUp },
              { id: 'hypothesis-testing' as AdvancedTab, title: 'Hypothesis Testing', desc: "Welch's t-test & significance", Icon: CheckCircle2 },
              { id: 'time-series' as AdvancedTab, title: 'Time-Series', desc: 'Actuals vs 3-period moving average', Icon: Activity },
              { id: 'cohorts' as AdvancedTab, title: 'Cohort & Funnels', desc: 'Retention cohorts & funnel drop-off', Icon: Users },
              { id: 'anomalies' as AdvancedTab, title: 'Anomaly Detection', desc: 'Z-score outlier & severity inspection', Icon: Filter },
            ].map((card) => {
              const route = ADV_TABS.find((t) => t.id === card.id)?.path || '/analytics-suite/advanced'
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => {
                    setTab(card.id)
                    navigate(route)
                  }}
                  className="text-left rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 hover:border-[#00BFFF] transition-colors space-y-1.5"
                >
                  <card.Icon className="size-4 text-[#0095D4]" />
                  <div className="text-xs font-semibold text-[#172033] dark:text-white">{card.title}</div>
                  <div className="text-[11px] text-[#718096]">{card.desc}</div>
                </button>
              )
            })}
          </div>

          <ChartContainer title="Recent Analysis Activity" subtitle="Executed statistical runs in this workspace">
            <DataTable
              columns={[
                { key: 'name', label: 'Analysis' },
                { key: 'type', label: 'Method' },
                { key: 'dataset', label: 'Dataset' },
                { key: 'status', label: 'Status' },
                { key: 'date', label: 'Executed', align: 'right' },
              ]}
              rows={history.slice(0, 8).map((h) => ({
                name: <span className="font-medium">{h.name}</span>,
                type: <span className="font-mono text-[11px]">{h.analysisType}</span>,
                dataset: <span className="text-[#718096]">{h.datasetName}</span>,
                status: <StatusIndicator status={h.status === 'COMPLETED' ? 'success' : 'failure'} label={h.status} />,
                date: <span className="text-[#718096]">{fmtDate(h.executedAt)}</span>,
              }))}
              emptyTitle="No analysis runs recorded yet"
              emptyDescription="Run an analysis in Statistics, Regression, or Hypothesis Testing to log execution history."
            />
          </ChartContainer>
        </div>
      )}

      {/* 2. EXPLORATORY DATA ANALYSIS (EDA) */}
      {tab === 'explore' && (
        <div className="space-y-5">
          <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Dataset Explorer &amp; Schema Profiler</h2>
                <p className="text-[11px] text-[#718096]">Select an authorized dataset to inspect schema, quality metrics, and sample records.</p>
              </div>
              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="size-3.5 text-[#718096] absolute left-2.5 top-2" />
                  <input
                    value={datasetSearch}
                    onChange={(e) => setDatasetSearch(e.target.value)}
                    placeholder="Search datasets..."
                    className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] pl-8 pr-3 py-1.5 text-xs outline-none"
                  />
                </div>
                {effectiveDatasetId && (
                  <button
                    type="button"
                    disabled={profileMut.isPending}
                    onClick={() => profileMut.mutate(effectiveDatasetId)}
                    className="inline-flex items-center gap-1 rounded-md border border-[#E7ECF2] dark:border-white/10 px-3 py-1.5 font-medium hover:bg-[#F7F9FC] dark:hover:bg-white/5"
                  >
                    <RefreshCw className={`size-3.5 ${profileMut.isPending ? 'animate-spin' : ''}`} /> Recompute Profile
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              {filteredDatasets.map((ds) => (
                <button
                  key={ds.id}
                  type="button"
                  onClick={() => setSelectedDatasetId(ds.id)}
                  className={`text-left rounded-md border p-3 transition-colors ${
                    effectiveDatasetId === ds.id
                      ? 'border-[#00BFFF] bg-[#00BFFF]/5'
                      : 'border-[#E7ECF2] dark:border-white/10 hover:border-[#0095D4]/50'
                  }`}
                >
                  <div className="font-semibold text-[#172033] dark:text-white">{ds.name}</div>
                  <div className="text-[11px] text-[#718096] line-clamp-1">{ds.description || 'Authorized BI Dataset'}</div>
                  <div className="mt-1.5 flex items-center justify-between text-[11px] text-[#0095D4]">
                    <span>{ds.row_count} rows · {ds.column_count} cols</span>
                    <span>Quality {ds.quality_score}%</span>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {previewQ.data ? (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <MetricCard label="Total Rows" value={previewQ.data.quality.total_rows} comparison={`Version ${previewQ.data.dataset.version ?? 1}`} />
                <MetricCard label="Completeness" value={`${previewQ.data.quality.completeness_pct}%`} comparison="Non-empty category coverage" />
                <MetricCard label="Validity" value={`${previewQ.data.quality.validity_pct}%`} comparison={`${previewQ.data.quality.invalid_rows} invalid rows`} status={previewQ.data.quality.invalid_rows > 0 ? 'negative' : 'positive'} />
                <MetricCard label="Uniqueness" value={`${previewQ.data.quality.uniqueness_pct}%`} comparison={`${previewQ.data.quality.duplicate_rows} duplicate rows`} />
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <ChartContainer title="Dataset Schema" subtitle="Authoritative column definitions">
                  <DataTable
                    columns={[
                      { key: 'name', label: 'Column' },
                      { key: 'type', label: 'Data Type', align: 'right' },
                    ]}
                    rows={previewQ.data.columns.map((c) => ({
                      name: <span className="font-mono text-[11px]">{c.name}</span>,
                      type: <StatusIndicator status="neutral" label={c.type} />,
                    }))}
                  />
                </ChartContainer>

                <ChartContainer title="Category Frequency (Sample Preview)" subtitle={`Top categories across ${previewRows.length} previewed rows`}>
                  <div className="h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={categoryFreqs.slice(0, 8)}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                        <XAxis dataKey="category" tick={{ fontSize: 11, fill: '#718096' }} />
                        <YAxis tick={{ fontSize: 11, fill: '#718096' }} />
                        <Tooltip />
                        <Bar dataKey="count" name="Rows" fill="#00BFFF" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </ChartContainer>
              </div>

              <ChartContainer title="Authorized Record Preview" subtitle="Showing up to 50 most recent records">
                <DataTable
                  columns={[
                    { key: 'occurred_at', label: 'Date' },
                    { key: 'record_type', label: 'Type' },
                    { key: 'category', label: 'Category' },
                    { key: 'amount', label: 'Amount', align: 'right' },
                    { key: 'status', label: 'Validation', align: 'right' },
                  ]}
                  rows={previewRows.slice(0, 20).map((r) => ({
                    occurred_at: <span className="text-[#718096]">{r.occurred_at ? fmtDate(String(r.occurred_at)) : '—'}</span>,
                    record_type: <span className="font-mono text-[11px]">{String(r.record_type || '')}</span>,
                    category: <span className="font-medium">{String(r.category || 'General')}</span>,
                    amount: <span className="font-semibold tabular-nums">{Number(r.amount || 0).toLocaleString()}</span>,
                    status: <StatusIndicator status={r.validation_status === 'VALID' ? 'success' : 'warning'} label={String(r.validation_status || '')} />,
                  }))}
                />
              </ChartContainer>
            </>
          ) : (
            <EmptyState title="Select a dataset to explore" description="Create or select an authorized BI dataset to view schema, quality scores, and sample records." />
          )}
        </div>
      )}

      {/* 3. DESCRIPTIVE STATISTICS */}
      {tab === 'statistics' && (
        <div className="space-y-4">
          {renderDatasetRunner('Run Descriptive Statistics')}
          {analysisResult ? (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <MetricCard label="Sample Size (n)" value={analysisResult.sample_size} comparison={analysisResult.dataset_name} />
                <MetricCard label="Mean & Std Dev" value={analysisResult.descriptive.mean.toLocaleString()} comparison={`SD ${analysisResult.descriptive.std_dev.toLocaleString()} · Var ${analysisResult.descriptive.variance.toLocaleString()}`} />
                <MetricCard label="Median & IQR" value={analysisResult.descriptive.median.toLocaleString()} comparison={`IQR ${(analysisResult.descriptive.p75 - analysisResult.descriptive.p25).toLocaleString()}`} />
                <MetricCard label="Min / Max Range" value={`${analysisResult.descriptive.min.toLocaleString()} – ${analysisResult.descriptive.max.toLocaleString()}`} comparison={`P95: ${analysisResult.descriptive.p95.toLocaleString()}`} />
              </div>

              <DataTable
                columns={[
                  { key: 'measure', label: 'Statistical Measure' },
                  { key: 'value', label: 'Value', align: 'right' },
                  { key: 'note', label: 'Method & Interpretation' },
                ]}
                rows={[
                  { measure: 'Sample Mean', value: analysisResult.descriptive.mean.toLocaleString(), note: 'Arithmetic average of validated records' },
                  { measure: 'Sample Median (P50)', value: analysisResult.descriptive.median.toLocaleString(), note: '50th percentile; robust to extreme outliers' },
                  { measure: 'Sample Standard Deviation', value: analysisResult.descriptive.std_dev.toLocaleString(), note: 'Sample stdev (n-1 degrees of freedom)' },
                  { measure: 'Sample Variance', value: analysisResult.descriptive.variance.toLocaleString(), note: 'Squared dispersion around the sample mean' },
                  { measure: '25th / 75th Percentile', value: `${analysisResult.descriptive.p25.toLocaleString()} / ${analysisResult.descriptive.p75.toLocaleString()}`, note: 'Lower and upper quartiles' },
                  { measure: '95th Percentile', value: analysisResult.descriptive.p95.toLocaleString(), note: 'Upper tail threshold' },
                  { measure: 'Minimum / Maximum', value: `${analysisResult.descriptive.min.toLocaleString()} / ${analysisResult.descriptive.max.toLocaleString()}`, note: 'Observed bounds in sample' },
                ]}
              />
            </>
          ) : (
            <EmptyState title="No statistical run executed yet" description="Select a dataset above and click Run Descriptive Statistics to compute server-side metrics." />
          )}
        </div>
      )}

      {/* 4. DISTRIBUTION ANALYSIS */}
      {tab === 'distributions' && (
        <div className="space-y-4">
          {renderDatasetRunner('Compute Quantiles & Distribution')}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <ChartContainer title="Segment Revenue Distribution" subtitle="Observed validated revenue across segments">
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={d?.segments || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                    <XAxis dataKey="segment" tick={{ fontSize: 11, fill: '#718096' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#718096' }} />
                    <Tooltip />
                    <Bar dataKey="revenue" name="Revenue" fill="#00BFFF" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartContainer>

            <ChartContainer title="Quantile Summary" subtitle="From latest server-side analysis">
              {analysisResult ? (
                <div className="space-y-2 text-xs">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded border border-[#E7ECF2] dark:border-white/10 p-3">
                      <div className="text-[#718096]">P25 (Q1)</div>
                      <div className="text-base font-semibold">{analysisResult.descriptive.p25.toLocaleString()}</div>
                    </div>
                    <div className="rounded border border-[#E7ECF2] dark:border-white/10 p-3">
                      <div className="text-[#718096]">P50 (Median)</div>
                      <div className="text-base font-semibold">{analysisResult.descriptive.median.toLocaleString()}</div>
                    </div>
                    <div className="rounded border border-[#E7ECF2] dark:border-white/10 p-3">
                      <div className="text-[#718096]">P75 (Q3)</div>
                      <div className="text-base font-semibold">{analysisResult.descriptive.p75.toLocaleString()}</div>
                    </div>
                    <div className="rounded border border-[#E7ECF2] dark:border-white/10 p-3">
                      <div className="text-[#718096]">P95</div>
                      <div className="text-base font-semibold">{analysisResult.descriptive.p95.toLocaleString()}</div>
                    </div>
                  </div>
                </div>
              ) : (
                <EmptyState title="Run analysis for quantiles" description="Click Compute Quantiles & Distribution above." />
              )}
            </ChartContainer>
          </div>
          <ChartContainer
            title="Kernel Density Estimate (KDE), Skewness & Kurtosis"
            subtitle={distQ.data?.column ? `Column: ${distQ.data.column} (n = ${distQ.data.sample_size})` : 'Server-side distribution shape'}
          >
            {distQ.data?.reason ? (
              <EmptyState title="Distribution unavailable" description={distQ.data.reason} />
            ) : distQ.data ? (
              <div className="space-y-4">
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <MetricCard label="Skewness" value={String(distQ.data.skewness ?? 0)} comparison="Asymmetry (>0 right-skewed)" />
                  <MetricCard label="Excess Kurtosis" value={String(distQ.data.excess_kurtosis ?? 0)} comparison="Tail heaviness vs Normal" />
                  <MetricCard label="Median" value={(distQ.data.median ?? 0).toLocaleString()} comparison={`Mean: ${(distQ.data.mean ?? 0).toLocaleString()}`} />
                  <MetricCard label="IQR (Q3 - Q1)" value={((distQ.data.quantiles?.q3 ?? 0) - (distQ.data.quantiles?.q1 ?? 0)).toLocaleString()} comparison={`P05–P95: ${(distQ.data.quantiles?.p05 ?? 0).toLocaleString()} – ${(distQ.data.quantiles?.p95 ?? 0).toLocaleString()}`} />
                </div>
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={distQ.data.kde || []}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.2)" />
                      <XAxis dataKey="x" tick={{ fontSize: 10, fill: '#718096' }} />
                      <YAxis tick={{ fontSize: 10, fill: '#718096' }} />
                      <Tooltip />
                      <Area type="monotone" dataKey="density" name="KDE Density" stroke="#0095D4" fill="#00BFFF" fillOpacity={0.22} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>
            ) : null}
          </ChartContainer>
        </div>
      )}

      {/* 5. CORRELATION ANALYSIS */}
      {tab === 'correlation' && (
        <div className="space-y-4">
          {renderDatasetRunner('Compute Pearson Correlation')}
          {analysisResult ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
                <MetricCard
                  label="Pearson r (Time vs Amount)"
                  value={String(analysisResult.regression.correlation_r)}
                  comparison={`Sample size n = ${analysisResult.sample_size}`}
                  status={Math.abs(analysisResult.regression.correlation_r) >= 0.5 ? 'positive' : 'neutral'}
                />
                <MetricCard
                  label="Association Strength"
                  value={
                    Math.abs(analysisResult.regression.correlation_r) >= 0.7
                      ? 'Strong'
                      : Math.abs(analysisResult.regression.correlation_r) >= 0.3
                        ? 'Moderate'
                        : 'Weak'
                  }
                  comparison={analysisResult.regression.correlation_r >= 0 ? 'Positive direction' : 'Negative direction'}
                />
                <MetricCard label="Explained Variance (R²)" value={String(analysisResult.regression.r_squared)} comparison="Linear fit proportion" />
              </div>
              <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-4 py-3 text-xs text-[#718096]">
                Statistical note: Correlation measures linear association only and does not prove causation. Sample size: {analysisResult.sample_size}.
              </div>
            </div>
          ) : (
            <EmptyState title="Run correlation analysis" description="Execute server-side analysis to compute Pearson r." />
          )}
          <ChartContainer
            title="Multi-Variable Correlation Matrix"
            subtitle="Pairwise associations across all numeric columns"
            actions={
              <select
                value={corrMethod}
                onChange={(e) => setCorrMethod(e.target.value as 'pearson' | 'spearman' | 'kendall')}
                className="rounded border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2 py-1 text-xs"
              >
                <option value="pearson">Pearson r</option>
                <option value="spearman">Spearman ρ</option>
                <option value="kendall">Kendall τ</option>
              </select>
            }
          >
            {corrQ.data?.reason ? (
              <EmptyState title="Correlation unavailable" description={corrQ.data.reason} />
            ) : (
              <DataTable
                columns={[
                  { key: 'pair', label: 'Variable Pair' },
                  { key: 'pearson', label: 'Pearson r', align: 'right' },
                  { key: 'spearman', label: 'Spearman ρ', align: 'right' },
                  { key: 'kendall', label: 'Kendall τ', align: 'right' },
                  { key: 'strength', label: 'Strength', align: 'right' },
                ]}
                rows={(corrQ.data?.pairs || []).slice(0, 15).map((p: any) => ({
                  pair: <span className="font-medium">{p.col_x} × {p.col_y}</span>,
                  pearson: <span className="font-mono">{p.pearson}</span>,
                  spearman: <span className="font-mono">{p.spearman}</span>,
                  kendall: <span className="font-mono">{p.kendall}</span>,
                  strength: <StatusIndicator status={p.strength === 'strong' ? 'success' : 'neutral'} label={p.strength} />,
                }))}
                emptyTitle="No numeric pairs available"
              />
            )}
          </ChartContainer>
        </div>
      )}

      {/* 6. REGRESSION ANALYSIS */}
      {tab === 'regression' && (
        <div className="space-y-4">
          {renderDatasetRunner('Fit OLS Linear Regression')}
          {analysisResult ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <MetricCard label="R-Squared (R²)" value={String(analysisResult.regression.r_squared)} comparison={`Trend: ${analysisResult.regression.trend}`} />
                <MetricCard label="Slope (β₁)" value={String(analysisResult.regression.slope)} comparison="Per time-step change" />
                <MetricCard label="Intercept (β₀)" value={analysisResult.regression.intercept.toLocaleString()} comparison="Baseline level" />
                <MetricCard label="RMSE" value={analysisResult.regression.rmse.toLocaleString()} comparison={`n = ${analysisResult.sample_size}`} />
              </div>
              <ChartContainer title="Observed Series vs Moving Average Baseline" subtitle={`OLS: y = ${analysisResult.regression.slope}t + ${analysisResult.regression.intercept}`}>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={analysisResult.time_series}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.2)" />
                      <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#718096' }} />
                      <YAxis tick={{ fontSize: 11, fill: '#718096' }} />
                      <Tooltip />
                      <Line type="monotone" dataKey="actual" name="Observed" stroke="#00BFFF" strokeWidth={2} dot={false} />
                      <Line type="monotone" dataKey="moving_avg_3" name="3-Period SMA" stroke="#172033" strokeWidth={2} dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </ChartContainer>
            </div>
          ) : (
            <EmptyState title="No regression model fitted yet" description="Run OLS Linear Regression above to view R², slope, intercept, and RMSE." />
          )}
          <ChartContainer
            title="Multi-Feature Regression & Classification"
            subtitle={regQ.data?.target_column ? `Target: ${regQ.data.target_column} (n = ${regQ.data.sample_size})` : 'OLS, Polynomial, Ridge, Lasso & Logistic'}
            actions={
              <select
                value={regModelType}
                onChange={(e) => setRegModelType(e.target.value as any)}
                className="rounded border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2 py-1 text-xs"
              >
                <option value="ols">Multiple OLS</option>
                <option value="polynomial">Polynomial (deg 2)</option>
                <option value="ridge">Ridge (L2)</option>
                <option value="lasso">Lasso (L1)</option>
                <option value="logistic">Logistic (Binary)</option>
              </select>
            }
          >
            {regQ.data?.reason ? (
              <EmptyState title="Regression unavailable" description={regQ.data.reason} />
            ) : regQ.data ? (
              <div className="space-y-4">
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <MetricCard label={regModelType === 'logistic' ? 'Accuracy' : 'R²'} value={String(regQ.data.r_squared ?? 0)} comparison={`Adj R²: ${regQ.data.adj_r_squared ?? 0}`} />
                  <MetricCard label="RMSE" value={(regQ.data.rmse ?? 0).toLocaleString()} comparison={`n = ${regQ.data.sample_size}`} />
                  <MetricCard label="Intercept" value={String(regQ.data.intercept ?? 0)} comparison={regQ.data.model_type?.toUpperCase()} />
                  <MetricCard label="Features" value={String((regQ.data.feature_columns || []).length)} comparison={(regQ.data.feature_columns || []).join(', ')} />
                </div>
                <DataTable
                  columns={[
                    { key: 'feature', label: 'Feature' },
                    { key: 'weight', label: 'Coefficient', align: 'right' },
                  ]}
                  rows={(regQ.data.coefficients || []).map((c: any) => ({
                    feature: <span className="font-mono text-xs">{c.feature}</span>,
                    weight: <span className="font-mono font-semibold">{c.weight}</span>,
                  }))}
                />
              </div>
            ) : null}
          </ChartContainer>
        </div>
      )}

      {/* 7. HYPOTHESIS TESTING */}
      {tab === 'hypothesis-testing' && (
        <div className="space-y-4">
          {renderDatasetRunner("Run Welch's Two-Sample t-Test")}
          {analysisResult ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <MetricCard
                  label="Test Statistic (t)"
                  value={String(analysisResult.hypothesis_test.t_stat)}
                  comparison={`${analysisResult.hypothesis_test.group_a} vs ${analysisResult.hypothesis_test.group_b}`}
                  status={analysisResult.hypothesis_test.significant_at_05 ? 'positive' : 'neutral'}
                />
                <MetricCard
                  label="Result at α = 0.05"
                  value={analysisResult.hypothesis_test.significant_at_05 ? 'Reject H₀' : 'Fail to Reject H₀'}
                  comparison="Threshold |t| >= 1.96"
                />
                <MetricCard
                  label={`${analysisResult.hypothesis_test.group_a} Mean`}
                  value={(analysisResult.hypothesis_test.group_a_mean ?? 0).toLocaleString()}
                  comparison={`n = ${analysisResult.hypothesis_test.group_a_n ?? 0}`}
                />
                <MetricCard
                  label={`${analysisResult.hypothesis_test.group_b} Mean`}
                  value={(analysisResult.hypothesis_test.group_b_mean ?? 0).toLocaleString()}
                  comparison={`n = ${analysisResult.hypothesis_test.group_b_n ?? 0}`}
                />
              </div>
              <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-4 py-3 text-xs text-[#718096]">
                {analysisResult.hypothesis_test.note} Statistical significance does not automatically imply practical importance, and hypotheses are never described as proven.
              </div>
            </div>
          ) : (
            <EmptyState title="No hypothesis test executed yet" description="Run Welch's Two-Sample t-Test above." />
          )}
          <ChartContainer
            title="Parametric & Non-Parametric Hypothesis Tests"
            subtitle={hypQ.data?.test_name || 'ANOVA, Chi-Square, Mann–Whitney U, Wilcoxon & Kruskal–Wallis'}
            actions={
              <select
                value={hypTestType}
                onChange={(e) => setHypTestType(e.target.value as any)}
                className="rounded border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2 py-1 text-xs"
              >
                <option value="anova">One-Way ANOVA</option>
                <option value="welch_t">Welch&apos;s t-Test</option>
                <option value="chi_square">Chi-Square</option>
                <option value="mann_whitney">Mann-Whitney U</option>
                <option value="wilcoxon">Wilcoxon Signed-Rank</option>
                <option value="kruskal_wallis">Kruskal-Wallis H</option>
              </select>
            }
          >
            {hypQ.data?.reason ? (
              <EmptyState title="Hypothesis test unavailable" description={hypQ.data.reason} />
            ) : hypQ.data ? (
              <div className="space-y-4">
                <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
                  <MetricCard label="Test Statistic" value={String(hypQ.data.statistic ?? 0)} comparison={hypQ.data.df ? `df = ${hypQ.data.df}` : hypQ.data.test_type} />
                  <MetricCard label="p-value" value={String(hypQ.data.p_value ?? 1)} comparison={hypQ.data.significant_at_05 ? 'Significant (p < 0.05)' : 'Not significant (p >= 0.05)'} status={hypQ.data.significant_at_05 ? 'positive' : 'neutral'} />
                  <MetricCard label="Groups Compared" value={String((hypQ.data.groups || []).length)} comparison={hypQ.data.test_name} />
                </div>
                {hypQ.data.conclusion && (
                  <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-4 py-3 text-xs text-[#172033] dark:text-white">
                    {hypQ.data.conclusion}
                  </div>
                )}
                <DataTable
                  columns={[
                    { key: 'name', label: 'Group' },
                    { key: 'n', label: 'n', align: 'right' },
                    { key: 'mean', label: 'Mean', align: 'right' },
                    { key: 'median', label: 'Median', align: 'right' },
                    { key: 'std', label: 'Std Dev', align: 'right' },
                  ]}
                  rows={(hypQ.data.groups || []).map((g: any) => ({
                    name: <span className="font-medium">{g.name}</span>,
                    n: g.n,
                    mean: Number(g.mean || 0).toLocaleString(),
                    median: Number(g.median || 0).toLocaleString(),
                    std: Number(g.std_dev || 0).toLocaleString(),
                  }))}
                />
              </div>
            ) : null}
          </ChartContainer>
        </div>
      )}

      {/* 8. TIME-SERIES ANALYSIS */}
      {tab === 'time-series' && (
        <div className="space-y-4">
          {renderDatasetRunner('Run Time-Series Moving Average')}
          {analysisResult ? (
            <ChartContainer title="Observed Time-Series & 3-Period Moving Average" subtitle={analysisResult.dataset_name}>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={analysisResult.time_series}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.2)" />
                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#718096' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#718096' }} />
                    <Tooltip />
                    <Line type="monotone" dataKey="actual" name="Actual" stroke="#00BFFF" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="moving_avg_3" name="3-Period SMA" stroke="#172033" strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </ChartContainer>
          ) : (
            <EmptyState title="No time-series run executed yet" description="Execute server-side analysis to inspect actuals vs 3-period SMA." />
          )}
          <UnavailableMethodNotice
            title="ACF / PACF, Stationarity (ADF) & Seasonal Decomposition"
            description="Autocorrelation, partial autocorrelation, stationarity tests, and seasonal decomposition require a dedicated statsmodels time-series endpoint."
            requiredContract="Requires backend endpoint: POST /api/v1/analytics-bi/advanced/time-series"
          />
        </div>
      )}

      {/* 9. COHORT & FUNNEL ANALYSIS */}
      {tab === 'cohorts' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-4 py-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-[#172033] dark:text-white">Cohort Model:</span>
              {(['RETENTION', 'ACQUISITION', 'BEHAVIORAL', 'CUSTOM'] as const).map((ct) => (
                <button
                  key={ct}
                  type="button"
                  onClick={() => setCohortType(ct)}
                  className={`rounded-md px-2.5 py-1 font-medium ${
                    cohortType === ct ? 'bg-[#0095D4] text-white' : 'bg-[#F7F9FC] dark:bg-[#0B1220] text-[#718096]'
                  }`}
                >
                  {ct}
                </button>
              ))}
              <select
                value={segmentFilter}
                onChange={(e) => setSegmentFilter(e.target.value)}
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2.5 py-1"
              >
                <option value="ALL">All Segments</option>
                {(d?.segments || []).map((s) => (
                  <option key={s.segment} value={s.segment}>{s.segment}</option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() => setSaveCohortOpen(true)}
              className="inline-flex items-center gap-1 rounded-md border border-[#E7ECF2] dark:border-white/10 px-3 py-1 font-medium hover:bg-[#F7F9FC] dark:hover:bg-white/5"
            >
              <BookmarkPlus className="size-3.5 text-[#0095D4]" /> Save Cohort ({savedCohorts.length})
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <ChartContainer title="Conversion Funnel" subtitle="Stage progression and drop-off">
              <DataTable
                columns={[
                  { key: 'stage', label: 'Stage' },
                  { key: 'count', label: 'Count', align: 'right' },
                  { key: 'conv', label: 'Step Conv %', align: 'right' },
                  { key: 'drop', label: 'Drop-off', align: 'right' },
                ]}
                rows={funnelSteps.map((s) => ({
                  stage: <span className="font-medium">{s.stage}</span>,
                  count: s.count.toLocaleString(),
                  conv: <span className="text-[#0095D4]">{s.convPct}%</span>,
                  drop: <span className="text-[#718096]">{s.dropOff.toLocaleString()} ({s.dropPct}%)</span>,
                }))}
                emptyTitle="No funnel events recorded yet"
              />
            </ChartContainer>

            <ChartContainer title="Cohort Retention Curve" subtitle={`${cohortType} cohort retention %`}>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={cohorts}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                    <XAxis dataKey="cohort" tick={{ fontSize: 11, fill: '#718096' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#718096' }} />
                    <Tooltip />
                    <Area type="monotone" dataKey="retention_pct" name="Retention %" stroke="#00BFFF" fill="#00BFFF" fillOpacity={0.18} strokeWidth={2} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </ChartContainer>
          </div>

          <DataTable
            columns={[
              { key: 'cohort', label: 'Cohort Month' },
              { key: 'records', label: 'Records', align: 'right' },
              { key: 'retention', label: 'Retention %', align: 'right' },
            ]}
            rows={cohorts.map((c) => ({
              cohort: <span className="font-mono">{c.cohort}</span>,
              records: c.records,
              retention: <StatusIndicator status={c.retention_pct >= 70 ? 'success' : 'warning'} label={`${c.retention_pct}%`} />,
            }))}
            emptyTitle="No cohort history yet"
          />
        </div>
      )}

      {/* 10. ANOMALY DETECTION */}
      {tab === 'anomalies' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-[#718096]">
              Z-Score Anomaly Detection (|z| &gt;= 2.0). Statistical outliers do not automatically represent business errors.
            </div>
            <div className="flex items-center gap-2 text-xs">
              {(['ALL', 'HIGH', 'MEDIUM'] as const).map((sev) => (
                <button
                  key={sev}
                  type="button"
                  onClick={() => setAnomalySeverity(sev)}
                  className={`rounded-md px-2.5 py-1 font-medium ${
                    anomalySeverity === sev ? 'bg-[#0095D4] text-white' : 'bg-white dark:bg-[#101A2B] border border-[#E7ECF2] dark:border-white/10 text-[#718096]'
                  }`}
                >
                  {sev}
                </button>
              ))}
            </div>
          </div>

          <DataTable
            columns={[
              { key: 'category', label: 'Category & Type' },
              { key: 'amount', label: 'Observed Value', align: 'right' },
              { key: 'z', label: 'Z-Score', align: 'right' },
              { key: 'date', label: 'Detected At', align: 'right' },
              { key: 'severity', label: 'Severity', align: 'right' },
            ]}
            rows={anomalies.map((a) => ({
              category: <span className="font-medium">{a.category} ({a.record_type})</span>,
              amount: <span className="font-semibold tabular-nums">{a.amount.toLocaleString()}</span>,
              z: <span className="font-mono">{a.z_score}</span>,
              date: <span className="text-[#718096]">{a.occurred_at ? fmtDate(a.occurred_at) : '—'}</span>,
              severity: <StatusIndicator status={a.severity === 'HIGH' ? 'failure' : 'warning'} label={a.severity} />,
            }))}
            emptyTitle="No statistical anomalies detected"
            emptyDescription="All validated records fall within 2 standard deviations of the mean."
          />

          <ChartContainer
            title="Anomaly Detector Engine"
            subtitle={anomQ.data?.column ? `Column: ${anomQ.data.column} · ${anomQ.data.anomaly_count ?? 0} flagged (${anomQ.data.anomaly_rate_pct ?? 0}%)` : 'Select detector method'}
            actions={
              <select
                value={anomMethod}
                onChange={(e) => setAnomMethod(e.target.value as any)}
                className="rounded border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2 py-1 text-xs"
              >
                <option value="zscore">Z-Score</option>
                <option value="mad">Robust MAD</option>
                <option value="lof">Local Outlier Factor (LOF)</option>
                <option value="isolation">IQR Isolation</option>
                <option value="seasonal">Seasonal Residual</option>
              </select>
            }
          >
            {anomQ.data?.reason ? (
              <EmptyState title="Anomaly detection unavailable" description={anomQ.data.reason} />
            ) : (
              <DataTable
                columns={[
                  { key: 'category', label: 'Category' },
                  { key: 'value', label: 'Observed Value', align: 'right' },
                  { key: 'score', label: 'Score', align: 'right' },
                  { key: 'reason', label: 'Reason' },
                  { key: 'severity', label: 'Severity', align: 'right' },
                ]}
                rows={(anomQ.data?.items || []).map((item: any) => ({
                  category: <span className="font-medium">{item.category || '—'}</span>,
                  value: <span className="font-semibold tabular-nums">{Number(item.value || 0).toLocaleString()}</span>,
                  score: <span className="font-mono">{item.score}</span>,
                  reason: <span className="text-xs text-[#718096]">{item.reason}</span>,
                  severity: <StatusIndicator status={item.severity === 'HIGH' ? 'failure' : 'warning'} label={item.severity} />,
                }))}
                emptyTitle="No anomalies flagged by this detector"
              />
            )}
          </ChartContainer>
        </div>
      )}

      {/* 11. OUTLIER ANALYSIS */}
      {tab === 'outliers' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-4 py-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-[#172033] dark:text-white">Numeric Column:</span>
              <select
                value={stats?.column || selectedColumn || ''}
                onChange={(e) => setSelectedColumn(e.target.value)}
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2.5 py-1.5 text-xs"
              >
                {(stats?.available_columns || []).map((col) => (
                  <option key={col} value={col}>{col}</option>
                ))}
              </select>
              {stats?.column && (
                <span className="rounded bg-[#00BFFF]/15 text-[#0095D4] px-2 py-0.5 font-medium">
                  In use: {stats.column} (n = {stats.sample_size})
                </span>
              )}
            </div>
          </div>

          {stats?.reason ? (
            <EmptyState title="No valid numeric data for Outliers" description={stats.reason} />
          ) : (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <MetricCard label="Population Mean" value={(stats?.mean ?? 0).toLocaleString()} comparison={`Column: ${stats?.column || '—'} · n = ${stats?.sample_size ?? 0}`} />
              <MetricCard label="Std Dev (σ)" value={(stats?.std_dev ?? 0).toLocaleString()} comparison="±2σ threshold for flagging" />
              <MetricCard label="Flagged Outliers" value={(d?.anomalies || []).length} comparison="Never silently deleted" />
              <MetricCard label="Observed Range" value={`${(stats?.min ?? 0).toLocaleString()} – ${(stats?.max ?? 0).toLocaleString()}`} comparison="Min to Max" />
            </div>
          )}

          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Outlier Inspection Table</h2>
            <button
              type="button"
              onClick={() =>
                downloadCsv(
                  'outliers-zscore.csv',
                  ['ID', 'Category', 'Type', 'Amount', 'Z-Score', 'Severity'],
                  (d?.anomalies || []).map((a) => [a.id, a.category, a.record_type, a.amount, a.z_score, a.severity])
                )
              }
              className="inline-flex items-center gap-1 rounded-md border border-[#E7ECF2] dark:border-white/10 px-3 py-1.5 text-xs font-medium hover:bg-[#F7F9FC] dark:hover:bg-white/5"
            >
              <FileSpreadsheet className="size-3.5" /> Export Outliers CSV
            </button>
          </div>

          <DataTable
            columns={[
              { key: 'id', label: 'Record ID' },
              { key: 'category', label: 'Category' },
              { key: 'amount', label: 'Amount', align: 'right' },
              { key: 'z', label: 'Z-Score', align: 'right' },
            ]}
            rows={(d?.anomalies || []).map((a) => ({
              id: <span className="font-mono text-[11px]">{a.id.slice(0, 8)}…</span>,
              category: `${a.category} (${a.record_type})`,
              amount: <span className="font-semibold tabular-nums">{a.amount.toLocaleString()}</span>,
              z: <span className="font-mono">{a.z_score}</span>,
            }))}
            emptyTitle="No outliers flagged"
            emptyDescription="Records are preserved unmodified; no outliers exceed |z| >= 2.0."
          />
        </div>
      )}

      {/* 12. STATISTICAL COMPARISONS */}
      {tab === 'comparisons' && (
        <div className="space-y-4">
          {renderDatasetRunner('Compare Groups (Welch t-Test)')}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <ChartContainer title="Segment Comparison" subtitle="Revenue & share across observed segments">
              <DataTable
                columns={[
                  { key: 'segment', label: 'Segment' },
                  { key: 'revenue', label: 'Revenue', align: 'right' },
                  { key: 'share', label: 'Share %', align: 'right' },
                ]}
                rows={segments.map((s) => ({
                  segment: <span className="font-medium">{s.segment}</span>,
                  revenue: s.revenue.toLocaleString(),
                  share: <span className="text-[#0095D4]">{s.share_pct}%</span>,
                }))}
                emptyTitle="No segments to compare"
              />
            </ChartContainer>

            <ChartContainer title="Group Mean Comparison" subtitle="Two-group Welch's t-test result">
              {analysisResult ? (
                <div className="space-y-3 text-xs">
                  <div className="flex justify-between border-b border-[#E7ECF2] dark:border-white/10 pb-2">
                    <span>{analysisResult.hypothesis_test.group_a} (n={analysisResult.hypothesis_test.group_a_n ?? 0})</span>
                    <span className="font-semibold">{(analysisResult.hypothesis_test.group_a_mean ?? 0).toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between border-b border-[#E7ECF2] dark:border-white/10 pb-2">
                    <span>{analysisResult.hypothesis_test.group_b} (n={analysisResult.hypothesis_test.group_b_n ?? 0})</span>
                    <span className="font-semibold">{(analysisResult.hypothesis_test.group_b_mean ?? 0).toLocaleString()}</span>
                  </div>
                  <div className="text-[11px] text-[#718096]">
                    {((analysisResult.hypothesis_test.group_a_n ?? 0) < 30 || (analysisResult.hypothesis_test.group_b_n ?? 0) < 30)
                      ? 'Warning: One or more comparison groups have fewer than 30 observations.'
                      : 'Sample sizes satisfy normal approximation threshold (n >= 30).'}
                  </div>
                </div>
              ) : (
                <EmptyState title="Run comparison above" description="Click Compare Groups to compute Welch's t-test." />
              )}
            </ChartContainer>
          </div>
        </div>
      )}

      {/* 13. ANALYTICAL WORKSPACES */}
      {tab === 'workspaces' && (
        <div className="space-y-4">
          <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#172033] dark:text-white flex items-center gap-1.5">
                <FolderKanban className="size-4 text-[#0095D4]" /> Save Analytical Workspace Configuration
              </h2>
              <StatusIndicator status="neutral" label="Browser-Local Persistence" />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input
                value={wsForm.name}
                onChange={(e) => setWsForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="Workspace name (e.g. Q4 Revenue OLS)"
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-3 py-1.5 outline-none"
              />
              <input
                value={wsForm.description}
                onChange={(e) => setWsForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="Description"
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-3 py-1.5 outline-none"
              />
              <div className="flex gap-2">
                <input
                  value={wsForm.notes}
                  onChange={(e) => setWsForm((f) => ({ ...f, notes: e.target.value }))}
                  placeholder="Findings / notes"
                  className="flex-1 rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-3 py-1.5 outline-none"
                />
                <button
                  type="button"
                  onClick={createWorkspace}
                  className="rounded-md bg-[#0095D4] hover:bg-[#007eb5] text-white px-4 py-1.5 font-semibold"
                >
                  Save
                </button>
              </div>
            </div>
          </div>

          <DataTable
            columns={[
              { key: 'name', label: 'Workspace' },
              { key: 'dataset', label: 'Dataset' },
              { key: 'notes', label: 'Notes' },
              { key: 'status', label: 'Status' },
              { key: 'actions', label: 'Actions', align: 'right' },
            ]}
            rows={workspaces.map((w) => ({
              name: <span className="font-medium">{w.name}</span>,
              dataset: <span className="text-[#718096]">{w.datasetName}</span>,
              notes: <span className="text-[#718096]">{w.notes || w.description}</span>,
              status: <StatusIndicator status={w.archived ? 'neutral' : 'success'} label={w.archived ? 'Archived' : 'Active'} />,
              actions: (
                <div className="inline-flex items-center gap-2">
                  <button type="button" onClick={() => openWorkspace(w)} className="text-[#0095D4] hover:underline font-medium">
                    Open
                  </button>
                  <button type="button" onClick={() => toggleArchiveWorkspace(w.id)} className="text-[#718096] hover:text-[#172033]">
                    <Archive className="size-3.5" />
                  </button>
                  <button type="button" onClick={() => deleteWorkspace(w.id)} className="text-rose-500 hover:text-rose-600">
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              ),
            }))}
            emptyTitle="No saved analytical workspaces"
            emptyDescription="Save a workspace configuration above to preserve dataset selection and notes."
          />
        </div>
      )}

      {/* 14. ANALYSIS HISTORY */}
      {tab === 'history' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[#172033] dark:text-white flex items-center gap-1.5">
              <History className="size-4 text-[#0095D4]" /> Analysis Execution History
            </h2>
            <input
              value={historySearch}
              onChange={(e) => setHistorySearch(e.target.value)}
              placeholder="Filter history..."
              className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-3 py-1.5 text-xs outline-none w-56"
            />
          </div>

          <DataTable
            columns={[
              { key: 'name', label: 'Analysis' },
              { key: 'dataset', label: 'Dataset' },
              { key: 'summary', label: 'Result Summary' },
              { key: 'status', label: 'Status' },
              { key: 'date', label: 'Executed At', align: 'right' },
              { key: 'action', label: 'Re-run', align: 'right' },
            ]}
            rows={filteredHistory.map((h) => ({
              name: <span className="font-medium">{h.name}</span>,
              dataset: <span className="text-[#718096]">{h.datasetName}</span>,
              summary: <span className="font-mono text-[11px] text-[#718096]">{h.summary}</span>,
              status: <StatusIndicator status={h.status === 'COMPLETED' ? 'success' : 'failure'} label={h.status} />,
              date: <span className="text-[#718096]">{fmtDate(h.executedAt)}</span>,
              action: (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDatasetId(h.datasetId)
                    analyzeMut.mutate(h.datasetId)
                  }}
                  className="text-[#0095D4] hover:underline font-medium"
                >
                  Re-run
                </button>
              ),
            }))}
            emptyTitle="No analysis runs recorded yet"
            emptyDescription="Execute any statistical analysis to record its parameters and outcome here."
          />
        </div>
      )}

      <SaveDialog
        open={saveCohortOpen}
        title="Save Cohort Definition"
        placeholder="e.g. Q4 Active Revenue Cohort"
        onSave={(name) => {
          setSavedCohorts((prev) => [...prev, { name, type: cohortType }])
          setSaveCohortOpen(false)
          toast.ok(`Saved cohort "${name}"`)
        }}
        onClose={() => setSaveCohortOpen(false)}
      />
    </div>
  )
}
