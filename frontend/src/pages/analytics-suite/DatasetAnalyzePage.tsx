import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  Database,
  Download,
  GitFork,
  Layers,
  Play,
  RefreshCw,
  Save,
  Sparkles,
  Table2,
  XCircle,
} from 'lucide-react'
import { useToast } from '@/hooks/useToast'
import { dataApi } from '@/features/data/services/dataApi'
import {
  ChartContainer,
  DataTable,
  ErrorState,
  LoadingState,
  MetricCard,
  PageHeader,
  StatusIndicator,
} from '@/components/analytics/AnalyticsUI'

type AnalyzeTab = 'overview' | 'schema' | 'query' | 'statistics' | 'ai'

const CHART_COLORS = ['#0095D4', '#00BFFF', '#0E9F6E', '#F59E0B', '#6366F1', '#EC4899', '#14B8A6', '#8B5CF6']
const DATA_TYPES = ['string', 'integer', 'decimal', 'currency', 'percentage', 'boolean', 'date', 'datetime', 'email', 'url', 'phone', 'identifier', 'categorical', 'json']
const ROLES = ['dimension', 'measure', 'date', 'identifier']

export default function DatasetAnalyzePage() {
  const { datasetId = '' } = useParams<{ datasetId: string }>()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const toast = useToast()

  const [tab, setTab] = useState<AnalyzeTab>('overview')
  const [schemaEdits, setSchemaEdits] = useState<Record<string, { data_type?: string; role?: string }>>({})

  // Query builder state
  const [selectedDim, setSelectedDim] = useState<string>('')
  const [selectedMeasure, setSelectedMeasure] = useState<string>('*')
  const [agg, setAgg] = useState<string>('sum')
  const [dateGrain, setDateGrain] = useState<string>('month')
  const [chartType, setChartType] = useState<'BAR' | 'LINE' | 'AREA' | 'PIE' | 'SCATTER' | 'TABLE'>('BAR')
  const [filterCol, setFilterCol] = useState<string>('')
  const [filterOp, setFilterOp] = useState<string>('eq')
  const [filterVal, setFilterVal] = useState<string>('')

  // AI Analyst state
  const [question, setQuestion] = useState<string>('')
  const [aiResult, setAiResult] = useState<any | null>(null)

  const intelQ = useQuery({
    queryKey: ['dataset-intelligence', datasetId],
    queryFn: () => dataApi.getDatasetIntelligence(datasetId),
    enabled: Boolean(datasetId),
  })

  const statsQ = useQuery({
    queryKey: ['dataset-statistics', datasetId],
    queryFn: () => dataApi.getDatasetStatistics(datasetId),
    enabled: Boolean(datasetId) && tab === 'statistics',
  })

  const queryMut = useMutation({
    mutationFn: (overrideSpec?: Record<string, unknown>) => {
      const dim = overrideSpec?.dimension !== undefined ? String(overrideSpec.dimension) : selectedDim
      const meas = overrideSpec?.measure !== undefined ? String(overrideSpec.measure) : selectedMeasure
      const ag = overrideSpec?.aggregation !== undefined ? String(overrideSpec.aggregation) : agg
      const dg = overrideSpec?.date_grain !== undefined ? String(overrideSpec.date_grain) : dateGrain
      const effectiveAgg = meas === '*' ? 'count' : ag === 'raw' ? 'sum' : ag
      const filters =
        filterCol && filterVal.trim()
          ? [{ column: filterCol, op: filterOp, value: filterVal.trim() }]
          : []
      return dataApi.queryDataset(datasetId, {
        dimensions: dim ? [dim] : [],
        measures: [
          {
            column: meas || '*',
            aggregation: effectiveAgg,
            alias: meas === '*' ? 'record_count' : `${effectiveAgg}_${meas}`,
          },
        ],
        filters,
        date_grain: dg,
        limit: 50,
      })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const saveSchemaMut = useMutation({
    mutationFn: () => dataApi.updateDatasetSchema(datasetId, { columns: schemaEdits }),
    onSuccess: () => {
      toast.ok('Schema & semantic overrides saved')
      setSchemaEdits({})
      void qc.invalidateQueries({ queryKey: ['dataset-intelligence', datasetId] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const aiMut = useMutation({
    mutationFn: (qText: string) => dataApi.askDatasetAi(datasetId, qText),
    onSuccess: (res) => setAiResult(res),
    onError: (e: Error) => toast.err(e.message),
  })

  const intel = intelQ.data
  const columns: any[] = useMemo(() => intel?.columns ?? [], [intel?.columns])
  const dimensions = useMemo(() => columns.filter((c) => c.role === 'dimension' || c.role === 'date'), [columns])
  const measures = useMemo(() => columns.filter((c) => c.role === 'measure'), [columns])

  const suggestedQuestions = useMemo(() => {
    const out = ['Analyze this dataset and summarize key metrics']
    const d0 = dimensions[0]?.name
    const m0 = measures[0]?.name
    const dateCol = columns.find((c) => c.role === 'date')?.name
    if (dateCol && m0) out.push(`Show monthly ${m0.replace(/_/g, ' ')} trends`)
    if (d0 && m0) out.push(`Compare ${m0.replace(/_/g, ' ')} by ${d0.replace(/_/g, ' ')}`)
    if (measures.length >= 2) out.push(`Summarize ${measures[1].name.replace(/_/g, ' ')} across groups`)
    return out
  }, [columns, dimensions, measures])

  if (intelQ.isLoading) return <LoadingState rows={5} />
  if (intelQ.isError || !intel) {
    return (
      <ErrorState
        message={(intelQ.error as Error)?.message || 'Unable to load dataset intelligence'}
        onRetry={() => void intelQ.refetch()}
      />
    )
  }

  const ds = intel.dataset
  const quality = intel.quality || {}
  const caps = intel.capabilities || {}
  const recs: any[] = intel.recommended_charts || []
  const finInterp = intel.financial_interpretation
  const relationships: any[] = intel.relationships || []

  const qRows: any[] = queryMut.data?.rows ?? []
  const qCols: string[] = queryMut.data?.columns ?? []
  const xKey = qCols[0] || selectedDim || 'group'
  const yKey = qCols[1] || qCols[0] || 'record_count'

  const downloadCsv = (rowsToExport: any[], filename: string) => {
    if (!rowsToExport.length) return
    const keys = Object.keys(rowsToExport[0])
    const csv = [
      keys.join(','),
      ...rowsToExport.map((r) => keys.map((k) => JSON.stringify(r[k] ?? '')).join(',')),
    ].join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => navigate('/analytics-suite/data/datasets')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0095D4] hover:underline"
        >
          <ArrowLeft className="size-3.5" /> Back to Datasets
        </button>
        <div className="flex items-center gap-2">
          {(intel.domains || []).map((d: string) => (
            <span
              key={d}
              className="rounded-full bg-[#0095D4]/10 px-2.5 py-0.5 text-[11px] font-medium text-[#0095D4] capitalize"
            >
              {d.replace(/_/g, ' ')}
            </span>
          ))}
        </div>
      </div>

      <PageHeader
        title={`${ds.name} — Universal Analysis`}
        description={ds.description || 'Schema-aware profiling, querying, visualizations, statistics, and AI insights.'}
        actions={
          <button
            type="button"
            onClick={() => void intelQ.refetch()}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-3 py-1.5 text-xs font-medium hover:bg-[#F7F9FC]"
          >
            <RefreshCw className="size-3.5" /> Re-profile
          </button>
        }
      />

      {/* Tabs */}
      <div className="flex flex-wrap gap-1 border-b border-[#E7ECF2] dark:border-white/10 pb-2">
        {(
          [
            ['overview', 'Overview & Capabilities', Layers],
            ['schema', 'Schema & Semantics', Table2],
            ['query', 'Explore, Query & Charts', BarChart3],
            ['statistics', 'Statistics & Correlations', Database],
            ['ai', 'AI Dataset Analyst', Sparkles],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
              tab === id
                ? 'bg-[#0095D4] text-white'
                : 'text-[#718096] hover:bg-white dark:hover:bg-white/5 hover:text-[#172033] dark:hover:text-white'
            }`}
          >
            <Icon className="size-3.5" />
            {label}
          </button>
        ))}
      </div>

      {/* 1. OVERVIEW */}
      {tab === 'overview' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <MetricCard label="Total Rows" value={(intel.row_count ?? 0).toLocaleString()} comparison={`Version v${ds.version ?? 1}`} />
            <MetricCard label="Inferred Columns" value={intel.column_count ?? 0} comparison={`${measures.length} measures · ${dimensions.length} dims`} />
            <MetricCard
              label="Data Quality Score"
              value={`${quality.overall_score ?? 100}%`}
              comparison={`Completeness ${quality.completeness_pct ?? 100}%`}
              status={(quality.overall_score ?? 100) >= 90 ? 'positive' : 'negative'}
            />
            <MetricCard
              label="Duplicate Rows"
              value={quality.duplicate_rows ?? 0}
              comparison={`Uniqueness ${quality.uniqueness_pct ?? 100}%`}
            />
          </div>

          {/* Financial Status Interpretation when present */}
          {finInterp && (
            <ChartContainer
              title="Financial & Order Lifecycle Interpretation"
              subtitle="Cancelled/Returned and Pending orders are separated from recognized revenue."
            >
              <div className="grid gap-3 sm:grid-cols-3 text-xs mb-3">
                <div className="rounded-md border border-[#E7ECF2] dark:border-white/10 p-3">
                  <div className="text-[#718096]">Completed / Recognized</div>
                  <div className="text-base font-bold text-emerald-600 tabular-nums">
                    {Number(finInterp.completed_recognized_revenue || 0).toLocaleString()}
                  </div>
                </div>
                <div className="rounded-md border border-[#E7ECF2] dark:border-white/10 p-3">
                  <div className="text-[#718096]">Pending Order Value</div>
                  <div className="text-base font-bold text-amber-600 tabular-nums">
                    {Number(finInterp.pending_order_value || 0).toLocaleString()}
                  </div>
                </div>
                <div className="rounded-md border border-[#E7ECF2] dark:border-white/10 p-3">
                  <div className="text-[#718096]">Cancelled / Returned</div>
                  <div className="text-base font-bold text-rose-600 tabular-nums">
                    {Number(finInterp.cancelled_or_returned_value || 0).toLocaleString()}
                  </div>
                </div>
              </div>
              <ul className="list-disc pl-5 text-xs text-[#718096] space-y-1">
                {(finInterp.assumptions || []).map((a: string, i: number) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            </ChartContainer>
          )}

          {/* Capability Readiness */}
          <ChartContainer title="Analytical Capability Readiness" subtitle="Automatically detected from the dataset's actual schema and row count">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {Object.entries(caps).map(([k, v]: [string, any]) => (
                <div key={k} className="rounded-md border border-[#E7ECF2] dark:border-white/10 p-3 space-y-1 text-xs">
                  <div className="flex items-center justify-between font-semibold capitalize">
                    <span>{k.replace(/_/g, ' ')}</span>
                    {v.available ? (
                      <CheckCircle2 className="size-4 text-emerald-500" />
                    ) : (
                      <XCircle className="size-4 text-amber-500" />
                    )}
                  </div>
                  <p className="text-[#718096] text-[11px]">{v.reason}</p>
                </div>
              ))}
            </div>
          </ChartContainer>

          {/* Relationships */}
          <ChartContainer title="Detected Dataset Relationships" subtitle="Candidate joins across your organization's datasets">
            {relationships.length === 0 ? (
              <p className="text-xs text-[#718096]">No cross-dataset key relationships detected yet. Upload another related dataset (e.g. Customers or Products) to discover links.</p>
            ) : (
              <DataTable
                columns={[
                  { key: 'source', label: 'Source Column' },
                  { key: 'target', label: 'Target Dataset & Column' },
                  { key: 'card', label: 'Cardinality' },
                  { key: 'conf', label: 'Confidence', align: 'right' },
                ]}
                rows={relationships.map((rel) => ({
                  source: <span className="font-mono text-xs">{rel.source_column}</span>,
                  target: (
                    <span className="text-xs">
                      {rel.target_dataset_name} (<span className="font-mono">{rel.target_column}</span>)
                    </span>
                  ),
                  card: <span className="text-xs capitalize">{String(rel.cardinality).replace(/_/g, ' ')}</span>,
                  conf: <StatusIndicator status="success" label={`${Math.round(rel.confidence * 100)}%`} />,
                }))}
              />
            )}
          </ChartContainer>
        </div>
      )}

      {/* 2. SCHEMA & SEMANTICS */}
      {tab === 'schema' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-xs text-[#718096]">Review or override inferred data types and analytical roles. Source values are never altered.</p>
            <button
              type="button"
              disabled={!Object.keys(schemaEdits).length || saveSchemaMut.isPending}
              onClick={() => saveSchemaMut.mutate()}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#0095D4] hover:bg-[#007eb5] text-white px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
            >
              <Save className="size-3.5" />
              {saveSchemaMut.isPending ? 'Saving...' : 'Save Schema Overrides'}
            </button>
          </div>
          <DataTable
            columns={[
              { key: 'col', label: 'Column' },
              { key: 'dtype', label: 'Data Type' },
              { key: 'role', label: 'Role' },
              { key: 'sem', label: 'Semantic Type' },
              { key: 'nulls', label: 'Null %', align: 'right' },
              { key: 'distinct', label: 'Distinct', align: 'right' },
              { key: 'stats', label: 'Min / Max / Mean' },
            ]}
            rows={columns.map((c) => {
              const edit = schemaEdits[c.name] || {}
              return {
                col: (
                  <div>
                    <div className="font-mono text-xs font-semibold">{c.name}</div>
                    <div className="text-[10px] text-[#718096] truncate max-w-[160px]">
                      {(c.sample_values || []).slice(0, 2).join(', ')}
                    </div>
                  </div>
                ),
                dtype: (
                  <select
                    value={edit.data_type || c.data_type}
                    onChange={(e) =>
                      setSchemaEdits((prev) => ({
                        ...prev,
                        [c.name]: { ...prev[c.name], data_type: e.target.value },
                      }))
                    }
                    className="rounded border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2 py-1 text-[11px]"
                  >
                    {DATA_TYPES.map((dt) => (
                      <option key={dt} value={dt}>{dt}</option>
                    ))}
                  </select>
                ),
                role: (
                  <select
                    value={edit.role || c.role}
                    onChange={(e) =>
                      setSchemaEdits((prev) => ({
                        ...prev,
                        [c.name]: { ...prev[c.name], role: e.target.value },
                      }))
                    }
                    className="rounded border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2 py-1 text-[11px]"
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                  </select>
                ),
                sem: <span className="text-[11px] text-[#718096]">{String(c.semantic_type).replace(/_/g, ' ')}</span>,
                nulls: <span className="font-mono text-[11px]">{c.null_pct}%</span>,
                distinct: <span className="font-mono text-[11px]">{c.distinct_count}</span>,
                stats: (
                  <span className="font-mono text-[11px] text-[#718096]">
                    {c.min !== null ? `${c.min} / ${c.max}${c.mean !== null ? ` / μ=${c.mean}` : ''}` : '—'}
                  </span>
                ),
              }
            })}
          />
        </div>
      )}

      {/* 3. EXPLORE, QUERY & CHARTS */}
      {tab === 'query' && (
        <div className="space-y-4">
          {recs.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold text-[#718096]">Recommended Charts:</span>
              {recs.map((rec, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => {
                    setSelectedDim(rec.dimension || '')
                    setSelectedMeasure(rec.measure || '*')
                    setAgg(rec.aggregation === 'raw' ? 'sum' : rec.aggregation || 'sum')
                    setDateGrain(rec.date_grain || 'month')
                    setChartType(rec.chart_type || 'BAR')
                    queryMut.mutate({
                      dimension: rec.dimension || '',
                      measure: rec.measure || '*',
                      aggregation: rec.aggregation === 'raw' ? 'sum' : rec.aggregation || 'sum',
                      date_grain: rec.date_grain || 'month',
                    })
                  }}
                  className="rounded-full border border-[#0095D4]/30 bg-[#0095D4]/5 px-2.5 py-1 text-[11px] font-medium text-[#0095D4] hover:bg-[#0095D4]/15"
                >
                  {rec.title}
                </button>
              ))}
            </div>
          )}

          <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs">
              <label className="space-y-1">
                <span className="text-[11px] text-[#718096]">Group By (Dimension)</span>
                <select value={selectedDim} onChange={(e) => setSelectedDim(e.target.value)} className="w-full rounded border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-2 py-1.5">
                  <option value="">(No Grouping)</option>
                  {columns.map((c) => (
                    <option key={c.name} value={c.name}>{c.name}</option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-[#718096]">Measure</span>
                <select value={selectedMeasure} onChange={(e) => setSelectedMeasure(e.target.value)} className="w-full rounded border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-2 py-1.5">
                  <option value="*">Row Count (*)</option>
                  {measures.map((m) => (
                    <option key={m.name} value={m.name}>{m.name}</option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-[#718096]">Aggregation</span>
                <select value={agg} onChange={(e) => setAgg(e.target.value)} className="w-full rounded border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-2 py-1.5">
                  {['sum', 'avg', 'count', 'distinct_count', 'min', 'max', 'median'].map((a) => (
                    <option key={a} value={a}>{a.toUpperCase()}</option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-[#718096]">Date Grain</span>
                <select value={dateGrain} onChange={(e) => setDateGrain(e.target.value)} className="w-full rounded border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-2 py-1.5">
                  {['day', 'week', 'month', 'quarter', 'year'].map((g) => (
                    <option key={g} value={g}>{g}</option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-[#718096]">Chart Type</span>
                <select value={chartType} onChange={(e) => setChartType(e.target.value as any)} className="w-full rounded border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-2 py-1.5">
                  {['BAR', 'LINE', 'AREA', 'PIE', 'SCATTER', 'TABLE'].map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </label>
              <div className="flex items-end gap-1.5">
                <button
                  type="button"
                  disabled={queryMut.isPending}
                  onClick={() => queryMut.mutate(undefined)}
                  className="w-full inline-flex items-center justify-center gap-1 rounded bg-[#0095D4] hover:bg-[#007eb5] text-white px-3 py-1.5 font-semibold disabled:opacity-50"
                >
                  <Play className="size-3.5" /> Run
                </button>
              </div>
            </div>

            {/* Optional Filter */}
            <div className="flex flex-wrap items-center gap-2 text-xs pt-1">
              <span className="text-[11px] text-[#718096]">Filter:</span>
              <select value={filterCol} onChange={(e) => setFilterCol(e.target.value)} className="rounded border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-2 py-1">
                <option value="">None</option>
                {columns.map((c) => (
                  <option key={c.name} value={c.name}>{c.name}</option>
                ))}
              </select>
              {filterCol && (
                <>
                  <select value={filterOp} onChange={(e) => setFilterOp(e.target.value)} className="rounded border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-2 py-1">
                    {['eq', 'neq', 'contains', 'gt', 'lt'].map((op) => (
                      <option key={op} value={op}>{op}</option>
                    ))}
                  </select>
                  <input
                    value={filterVal}
                    onChange={(e) => setFilterVal(e.target.value)}
                    placeholder="Filter value..."
                    className="rounded border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-2 py-1 outline-none"
                  />
                </>
              )}
              {qRows.length > 0 && (
                <button
                  type="button"
                  onClick={() => downloadCsv(qRows, `${ds.name.replace(/\s+/g, '_')}_query.csv`)}
                  className="ml-auto inline-flex items-center gap-1 rounded border border-[#E7ECF2] dark:border-white/10 px-2.5 py-1 text-[11px] hover:bg-[#F7F9FC]"
                >
                  <Download className="size-3" /> Export CSV
                </button>
              )}
            </div>
          </div>

          {qRows.length > 0 && (
            <ChartContainer
              title={`Query Results (${queryMut.data?.total_groups ?? qRows.length} groups)`}
              subtitle={`Executed in ${queryMut.data?.execution_ms ?? 1} ms over ${queryMut.data?.filtered_row_count ?? 0} matching rows`}
            >
              {chartType !== 'TABLE' && (
                <div className="h-72 mb-4">
                  <ResponsiveContainer width="100%" height="100%">
                    {chartType === 'LINE' ? (
                      <LineChart data={qRows.slice(0, 30)}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E7ECF2" />
                        <XAxis dataKey={xKey} tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Line type="monotone" dataKey={yKey} stroke="#0095D4" strokeWidth={2} />
                      </LineChart>
                    ) : chartType === 'AREA' ? (
                      <AreaChart data={qRows.slice(0, 30)}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E7ECF2" />
                        <XAxis dataKey={xKey} tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Area type="monotone" dataKey={yKey} stroke="#0095D4" fill="#0095D4" fillOpacity={0.2} />
                      </AreaChart>
                    ) : chartType === 'PIE' ? (
                      <PieChart>
                        <Pie data={qRows.slice(0, 10)} dataKey={yKey} nameKey={xKey} cx="50%" cy="50%" outerRadius={95} label>
                          {qRows.slice(0, 10).map((_, idx) => (
                            <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip />
                      </PieChart>
                    ) : chartType === 'SCATTER' ? (
                      <ScatterChart>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E7ECF2" />
                        <XAxis dataKey={xKey} name={xKey} tick={{ fontSize: 11 }} />
                        <YAxis dataKey={yKey} name={yKey} tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Scatter data={qRows.slice(0, 50)} fill="#0095D4" />
                      </ScatterChart>
                    ) : (
                      <BarChart data={qRows.slice(0, 20)}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E7ECF2" />
                        <XAxis dataKey={xKey} tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar dataKey={yKey} fill="#0095D4" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    )}
                  </ResponsiveContainer>
                </div>
              )}

              <DataTable
                columns={qCols.map((c) => ({ key: c, label: c }))}
                rows={qRows.slice(0, 50).map((r) => {
                  const out: Record<string, string> = {}
                  for (const c of qCols) out[c] = String(r[c] ?? '—')
                  return out
                })}
              />
            </ChartContainer>
          )}
        </div>
      )}

      {/* 4. STATISTICS */}
      {tab === 'statistics' && (
        <div className="space-y-4">
          {statsQ.isLoading ? (
            <LoadingState rows={4} />
          ) : statsQ.data ? (
            <>
              <ChartContainer title="Descriptive Statistics" subtitle={`Computed across ${statsQ.data.row_count} rows`}>
                <DataTable
                  columns={[
                    { key: 'col', label: 'Measure' },
                    { key: 'min', label: 'Min', align: 'right' },
                    { key: 'max', label: 'Max', align: 'right' },
                    { key: 'mean', label: 'Mean', align: 'right' },
                    { key: 'median', label: 'Median', align: 'right' },
                    { key: 'std', label: 'Std Dev', align: 'right' },
                    { key: 'outliers', label: 'IQR Outliers', align: 'right' },
                  ]}
                  rows={(statsQ.data.descriptive || []).map((s: any) => ({
                    col: <span className="font-mono text-xs">{s.column}</span>,
                    min: s.min ?? '—',
                    max: s.max ?? '—',
                    mean: s.mean ?? '—',
                    median: s.median ?? '—',
                    std: s.stddev ?? '—',
                    outliers: s.outlier_count ?? 0,
                  }))}
                  emptyTitle="No numeric measure columns in this dataset"
                />
              </ChartContainer>

              <ChartContainer title="Variable Correlations (Pearson r)" subtitle="Linear association strength (does not imply causation)">
                <DataTable
                  columns={[
                    { key: 'pair', label: 'Variable Pair' },
                    { key: 'r', label: 'Pearson r', align: 'right' },
                    { key: 'strength', label: 'Strength' },
                    { key: 'n', label: 'Sample Size', align: 'right' },
                  ]}
                  rows={(statsQ.data.correlations || []).map((c: any) => ({
                    pair: <span className="font-mono text-xs">{c.col_x} × {c.col_y}</span>,
                    r: <span className="font-mono font-semibold">{c.pearson_r}</span>,
                    strength: <StatusIndicator status={c.strength === 'strong' ? 'success' : 'neutral'} label={c.strength} />,
                    n: c.sample_size,
                  }))}
                  emptyTitle="Need >= 2 numeric measures and >= 3 rows for correlation"
                />
                <ul className="mt-3 list-disc pl-5 text-[11px] text-[#718096] space-y-0.5">
                  {(statsQ.data.limitations || []).map((l: string, i: number) => (
                    <li key={i}>{l}</li>
                  ))}
                </ul>
              </ChartContainer>
            </>
          ) : null}
        </div>
      )}

      {/* 5. AI DATASET ANALYST */}
      {tab === 'ai' && (
        <div className="space-y-4">
          <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {suggestedQuestions.map((sq) => (
                <button
                  key={sq}
                  type="button"
                  onClick={() => {
                    setQuestion(sq)
                    aiMut.mutate(sq)
                  }}
                  className="rounded-full border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-3 py-1 text-[11px] hover:border-[#0095D4]"
                >
                  {sq}
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && question.trim()) aiMut.mutate(question.trim())
                }}
                placeholder="Ask a question about this dataset..."
                className="flex-1 rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-3 py-2 text-xs outline-none"
              />
              <button
                type="button"
                disabled={!question.trim() || aiMut.isPending}
                onClick={() => aiMut.mutate(question.trim())}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#0095D4] hover:bg-[#007eb5] text-white px-4 py-2 text-xs font-semibold disabled:opacity-50"
              >
                <GitFork className="size-3.5" />
                {aiMut.isPending ? 'Analyzing...' : 'Ask AI Analyst'}
              </button>
            </div>
          </div>

          {aiResult && (
            <ChartContainer
              title="Evidence-Based Answer"
              subtitle={`Cited fields: ${(aiResult.cited_fields || []).join(', ') || 'All records'}`}
            >
              <p className="text-sm text-[#172033] dark:text-white mb-3">{aiResult.answer}</p>
              {aiResult.query_result?.rows?.length > 0 && (
                <DataTable
                  columns={(aiResult.query_result.columns || []).map((c: string) => ({ key: c, label: c }))}
                  rows={aiResult.query_result.rows.map((r: any) => {
                    const out: Record<string, string> = {}
                    for (const c of aiResult.query_result.columns) out[c] = String(r[c] ?? '—')
                    return out
                  })}
                />
              )}
            </ChartContainer>
          )}
        </div>
      )}
    </div>
  )
}
