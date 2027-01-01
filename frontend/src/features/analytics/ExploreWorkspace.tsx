import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
  ScatterChart,
  Scatter,
  ZAxis,
  Treemap,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts'
import { Search, Database, Layers, Hash, Calculator, Plus, Maximize2, Minimize2, Save } from 'lucide-react'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'
import {
  ChartCard,
  ChartToolbar,
  DataTable,
  DateRangePicker,
  EmptyState,
  LoadingSkeleton,
  ErrorState,
  SaveDialog,
  type DateRangePreset,
  type VizType,
} from '@/components/analytics/AnalyticsUI'

const CHART_PALETTE = ['#00BFFF', '#0095D4', '#172033', '#02CCFE', '#0EA5E9', '#64748B']

const DIMENSIONS = [
  { key: 'category', label: 'Category', type: 'string' },
  { key: 'record_type', label: 'Record Type', type: 'string' },
  { key: 'currency', label: 'Currency', type: 'string' },
] as const

const MEASURES = [
  { key: 'SUM(amount_usd)', label: 'Total Amount (USD)', agg: 'SUM', field: 'amount_usd' },
  { key: 'AVG(amount_usd)', label: 'Average Amount (USD)', agg: 'AVG', field: 'amount_usd' },
  { key: 'COUNT(*)', label: 'Record Count', agg: 'COUNT', field: '*' },
  { key: 'MAX(amount_usd)', label: 'Max Transaction (USD)', agg: 'MAX', field: 'amount_usd' },
] as const

export default function ExploreWorkspace() {
  const qc = useQueryClient()
  const toast = useToast()

  const [fieldSearch, setFieldSearch] = useState('')
  const [dateRange, setDateRange] = useState<DateRangePreset>('ALL')
  const [selectedDatasetId, setSelectedDatasetId] = useState<string>('')
  const [dimension, setDimension] = useState<string>('category')
  const [measureExpr, setMeasureExpr] = useState<string>('')
  const [vizType, setVizType] = useState<VizType>('BAR')
  const [sortOrder, setSortOrder] = useState<'DESC' | 'ASC'>('DESC')
  const [typeFilter, setTypeFilter] = useState<string>('ALL')
  const [drillFilter, setDrillFilter] = useState<string | null>(null)
  const [fullscreen, setFullscreen] = useState(false)
  const [saveOpen, setSaveOpen] = useState(false)

  const dsQ = useQuery({ queryKey: ['bi-datasets'], queryFn: () => api.get<{ items: any[] }>('/analytics-bi/datasets') })
  const activeDatasetId = selectedDatasetId || dsQ.data?.items?.[0]?.id || ''
  const fieldsQ = useQuery({
    queryKey: ['field-registry', 'explore', activeDatasetId],
    queryFn: () => api.get<{ items: any[] }>('/analytics-bi/fields', activeDatasetId ? { dataset_id: activeDatasetId } : undefined),
    enabled: Boolean(activeDatasetId) || (dsQ.data?.items?.length ?? 0) === 0,
  })
  const mQ = useQuery({ queryKey: ['bi-metrics'], queryFn: () => api.get<{ items: any[] }>('/analytics-bi/metrics') })

  const activeDimensions = useMemo(() => {
    const items = fieldsQ.data?.items || []
    const dims = items.filter((f: any) => f.role === 'dimension' || f.role === 'date' || f.role === 'identifier')
    if (dims.length > 0) {
      return dims.map((f: any) => ({ key: f.name, label: f.display_name || f.name, type: f.data_type }))
    }
    return [...DIMENSIONS]
  }, [fieldsQ.data?.items])

  const activeMeasures = useMemo(() => {
    const items = fieldsQ.data?.items || []
    const meas = items.filter((f: any) => f.role === 'measure')
    if (meas.length > 0) {
      const out: Array<{ key: string; label: string; agg: string; field: string }> = []
      for (const f of meas) {
        out.push({ key: `SUM(${f.name})`, label: `Total ${f.display_name || f.name}`, agg: 'sum', field: f.name })
        out.push({ key: `AVG(${f.name})`, label: `Avg ${f.display_name || f.name}`, agg: 'avg', field: f.name })
      }
      out.push({ key: 'COUNT(*)', label: 'Record Count', agg: 'count', field: '*' })
      return out
    }
    return [...MEASURES].map((m) => ({ ...m, agg: m.agg.toLowerCase() }))
  }, [fieldsQ.data?.items])

  const effectiveMeasureExpr = useMemo(() => {
    if (measureExpr && activeMeasures.some((m) => m.key === measureExpr)) return measureExpr
    const pref = ['SUM(recognized_revenue)', 'SUM(net_order_value)', 'SUM(gross_sales)', 'SUM(gross_sales_kes)', 'SUM(gross_profit)'].find((k) =>
      activeMeasures.some((m) => m.key === k)
    )
    return pref || activeMeasures[0]?.key || 'COUNT(*)'
  }, [measureExpr, activeMeasures])

  const effectiveDimension = useMemo(() => {
    if (dimension && activeDimensions.some((d) => d.key === dimension)) return dimension
    return activeDimensions[0]?.key || 'category'
  }, [dimension, activeDimensions])

  const whereClause = useMemo(() => {
    const clauses: string[] = []
    if (typeFilter !== 'ALL') clauses.push(`record_type = '${typeFilter}'`)
    if (drillFilter) clauses.push(`${effectiveDimension} = '${drillFilter.replace(/'/g, "''")}'`)
    return clauses.length ? `WHERE ${clauses.join(' AND ')}` : ''
  }, [typeFilter, drillFilter, effectiveDimension])

  const generatedSql = useMemo(() => {
    return `SELECT ${effectiveDimension} AS label, ${effectiveMeasureExpr} AS value FROM tenant_records ${whereClause} GROUP BY ${effectiveDimension} ORDER BY value ${sortOrder}`
  }, [effectiveDimension, effectiveMeasureExpr, whereClause, sortOrder])

  const selectedMeasureObj = useMemo(
    () => activeMeasures.find((m) => m.key === effectiveMeasureExpr) || activeMeasures[0],
    [activeMeasures, effectiveMeasureExpr]
  )

  const exploreQ = useQuery({
    queryKey: ['bi-explore-v3', activeDatasetId, effectiveDimension, effectiveMeasureExpr, sortOrder, drillFilter, typeFilter, dateRange],
    queryFn: async () => {
      if (activeDatasetId) {
        const filters: Array<{ column: string; op: string; value: string }> = []
        if (drillFilter) filters.push({ column: effectiveDimension, op: 'eq', value: drillFilter })
        const res = await api.post<{ columns: string[]; rows: any[]; total_groups: number; execution_ms: number }>(
          `/analytics-bi/datasets/${activeDatasetId}/query`,
          {
            dimensions: [effectiveDimension],
            measures: [
              {
                column: selectedMeasureObj?.field || '*',
                aggregation: selectedMeasureObj?.agg || 'count',
                alias: 'value',
              },
            ],
            filters,
            sort_by: 'value',
            sort_dir: sortOrder.toLowerCase(),
            limit: 50,
          }
        )
        return {
          columns: res.columns,
          rows: (res.rows || []).map((r: any) => ({
            label: r[effectiveDimension] ?? '(Blank)',
            value: r.value ?? 0,
          })),
          row_count: res.total_groups ?? res.rows?.length ?? 0,
          duration_ms: res.execution_ms ?? 1,
        }
      }
      return api.post<{ columns: string[]; rows: any[]; row_count: number; duration_ms: number }>('/analytics-bi/queries/execute', {
        sql: generatedSql,
      })
    },
  })

  const saveMut = useMutation({
    mutationFn: (name: string) =>
      api.post('/analytics-bi/queries/execute', {
        sql: generatedSql,
        save_name: name,
      }),
    onSuccess: () => {
      toast.ok('Exploration saved to Saved Queries')
      setSaveOpen(false)
      void qc.invalidateQueries({ queryKey: ['bi-saved-queries'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const rows = useMemo(() => {
    return (exploreQ.data?.rows || []).map((r: any, idx: number) => ({
      label: String(r.label || 'Uncategorized'),
      value: Number(r.value) || 0,
      size: Math.max(10, Number(r.value) || 10),
      index: idx + 1,
    }))
  }, [exploreQ.data?.rows])

  const totalValue = useMemo(() => rows.reduce((s, r) => s + r.value, 0), [rows])

  const exportCsv = () => {
    if (!rows.length) return
    const csv = ['label,value', ...rows.map((r) => `${JSON.stringify(r.label)},${r.value}`)].join('\n')
    const blob = new Blob([csv], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `aqivo-explore-${dimension}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const filteredDims = activeDimensions.filter((d) => d.label.toLowerCase().includes(fieldSearch.toLowerCase()))
  const filteredMeasures = activeMeasures.filter((m) => m.label.toLowerCase().includes(fieldSearch.toLowerCase()))

  const renderChart = () => {
    if (exploreQ.isLoading) return <LoadingSkeleton rows={5} />
    if (exploreQ.isError) return <ErrorState message={(exploreQ.error as Error).message} onRetry={() => exploreQ.refetch()} />
    if (!rows.length) {
      return (
        <EmptyState
          title="No analytical records match these parameters"
          description="Upload a CSV or sync a data source in Data sources, or clear active cross-filters."
        />
      )
    }

    if (vizType === 'KPI') {
      return (
        <div className="h-72 flex flex-col items-center justify-center text-center">
          <p className="text-xs font-medium text-[#718096] uppercase tracking-wider">{measureExpr}</p>
          <p className="mt-2 text-4xl font-bold tabular-nums text-[#0095D4]">{totalValue.toLocaleString()}</p>
          <p className="mt-1 text-xs text-[#718096]">Across {rows.length} {dimension} groups</p>
        </div>
      )
    }

    if (vizType === 'TABLE' || vizType === 'PIVOT') {
      return (
        <DataTable
          columns={[
            { key: 'label', label: dimension.toUpperCase() },
            { key: 'value', label: measureExpr, align: 'right' },
            { key: 'share', label: 'Share %', align: 'right' },
          ]}
          rows={rows.map((r) => ({
            label: (
              <button
                type="button"
                onClick={() => setDrillFilter(drillFilter === r.label ? null : r.label)}
                className="font-medium text-left hover:text-[#0095D4]"
              >
                {r.label}
              </button>
            ),
            value: <span className="font-semibold tabular-nums">{r.value.toLocaleString()}</span>,
            share: totalValue > 0 ? `${((r.value / totalValue) * 100).toFixed(1)}%` : '0%',
          }))}
        />
      )
    }

    if (vizType === 'PIE' || vizType === 'DONUT') {
      return (
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={rows}
                dataKey="value"
                nameKey="label"
                innerRadius={vizType === 'DONUT' ? 56 : 0}
                outerRadius={96}
                paddingAngle={2}
              >
                {rows.map((_, i) => (
                  <Cell key={i} fill={CHART_PALETTE[i % CHART_PALETTE.length]} />
                ))}
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
        </div>
      )
    }

    if (vizType === 'SCATTER' || vizType === 'BUBBLE') {
      return (
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <ScatterChart>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
              <XAxis dataKey="index" name="Group #" tick={{ fontSize: 11, fill: '#718096' }} />
              <YAxis dataKey="value" name={measureExpr} tick={{ fontSize: 11, fill: '#718096' }} />
              {vizType === 'BUBBLE' && <ZAxis dataKey="size" range={[80, 600]} />}
              <Tooltip cursor={{ strokeDasharray: '3 3' }} />
              <Scatter data={rows} fill="#00BFFF" />
            </ScatterChart>
          </ResponsiveContainer>
        </div>
      )
    }

    if (vizType === 'TREEMAP') {
      return (
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <Treemap data={rows} dataKey="value" nameKey="label" stroke="#fff" fill="#0095D4" />
          </ResponsiveContainer>
        </div>
      )
    }

    if (vizType === 'HORIZONTAL_BAR' || vizType === 'FUNNEL') {
      return (
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={rows} layout="vertical" margin={{ left: 24 }}>
              <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="rgba(148,163,184,0.2)" />
              <XAxis type="number" tick={{ fontSize: 11, fill: '#718096' }} />
              <YAxis dataKey="label" type="category" width={120} tick={{ fontSize: 11, fill: '#718096' }} />
              <Tooltip />
              <Bar dataKey="value" fill="#0095D4" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )
    }

    if (vizType === 'LINE') {
      return (
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={rows}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.2)" />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#718096' }} />
              <YAxis tick={{ fontSize: 11, fill: '#718096' }} />
              <Tooltip />
              <Line type="monotone" dataKey="value" stroke="#00BFFF" strokeWidth={2.5} dot={{ r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )
    }

    if (vizType === 'AREA') {
      return (
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={rows}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.2)" />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#718096' }} />
              <YAxis tick={{ fontSize: 11, fill: '#718096' }} />
              <Tooltip />
              <Area type="monotone" dataKey="value" stroke="#00BFFF" fill="#00BFFF" fillOpacity={0.2} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )
    }

    // Default BAR, WATERFALL, HEATMAP fallback to crisp bar chart
    return (
      <div className="h-72">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 8, right: 12, left: 10, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.2)" />
            <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#718096' }} />
            <YAxis
              width={56}
              tick={{ fontSize: 11, fill: '#718096' }}
              tickFormatter={(v: number) =>
                v >= 1_000_000 ? `${(v / 1_000_000).toFixed(1)}M` : v >= 1_000 ? `${(v / 1_000).toFixed(0)}K` : String(v)
              }
            />
            <Tooltip />
            <Bar
              dataKey="value"
              fill="#0095D4"
              radius={[4, 4, 0, 0]}
              onClick={(d: any) => d?.label && setDrillFilter(drillFilter === d.label ? null : d.label)}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <DateRangePicker value={dateRange} onChange={setDateRange} />
          {drillFilter && (
            <button
              type="button"
              onClick={() => setDrillFilter(null)}
              className="rounded-md bg-[#00BFFF]/15 text-[#0095D4] px-2.5 py-1 text-[11px] font-medium"
            >
              Filter: {drillFilter} &times;
            </button>
          )}
        </div>
        <div className="flex items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => setSaveOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#0095D4] hover:bg-[#007eb5] text-white px-3 py-1.5 font-medium"
          >
            <Save className="size-3.5" />
            Save Exploration
          </button>
        </div>
      </div>

      <div className={`grid grid-cols-1 ${fullscreen ? '' : 'lg:grid-cols-12'} gap-4 text-xs`}>
        {/* LEFT PANEL — DATA EXPLORER */}
        {!fullscreen && (
          <div className="lg:col-span-3 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-3.5 space-y-4 h-fit">
            <div className="relative">
              <Search className="size-3.5 text-[#718096] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                value={fieldSearch}
                onChange={(e) => setFieldSearch(e.target.value)}
                placeholder="Search fields & datasets..."
                className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] pl-8 pr-2.5 py-1.5 text-xs outline-none focus:border-[#0095D4]"
              />
            </div>

            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#718096] mb-1.5 flex items-center gap-1">
                <Database className="size-3" /> Datasets ({(dsQ.data?.items || []).length})
              </p>
              <div className="space-y-1 max-h-28 overflow-y-auto">
                {(dsQ.data?.items || []).map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setSelectedDatasetId(d.id)}
                    className={`flex w-full items-center justify-between rounded px-2 py-1 text-[11px] text-left ${
                      activeDatasetId === d.id
                        ? 'bg-[#00BFFF]/15 text-[#0095D4] font-semibold'
                        : 'bg-[#F7F9FC] dark:bg-white/5 hover:bg-[#E7ECF2]/50'
                    }`}
                  >
                    <span className="truncate font-medium">{d.name}</span>
                    <span className="text-[10px] text-[#718096]">{d.row_count}</span>
                  </button>
                ))}
                {(dsQ.data?.items || []).length === 0 && (
                  <p className="text-[11px] text-[#718096] px-1">tenant_records (default)</p>
                )}
              </div>
            </div>

            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#718096] mb-1.5 flex items-center gap-1">
                <Layers className="size-3" /> Dimensions
              </p>
              <div className="space-y-1">
                {filteredDims.map((dim) => (
                  <button
                    key={dim.key}
                    type="button"
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData('dimension', dim.key)}
                    onClick={() => setDimension(dim.key)}
                    className={`flex w-full items-center justify-between rounded px-2.5 py-1.5 text-left ${
                      dimension === dim.key
                        ? 'bg-[#00BFFF]/12 text-[#0095D4] font-semibold'
                        : 'hover:bg-[#F7F9FC] dark:hover:bg-white/5'
                    }`}
                  >
                    <span>{dim.label}</span>
                    <Plus className="size-3 opacity-60" />
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#718096] mb-1.5 flex items-center gap-1">
                <Hash className="size-3" /> Measures
              </p>
              <div className="space-y-1">
                {filteredMeasures.map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData('measure', m.key)}
                    onClick={() => setMeasureExpr(m.key)}
                    className={`flex w-full items-center justify-between rounded px-2.5 py-1.5 text-left ${
                      measureExpr === m.key
                        ? 'bg-[#00BFFF]/12 text-[#0095D4] font-semibold'
                        : 'hover:bg-[#F7F9FC] dark:hover:bg-white/5'
                    }`}
                  >
                    <span>{m.label}</span>
                    <Plus className="size-3 opacity-60" />
                  </button>
                ))}
              </div>
            </div>

            {(mQ.data?.items || []).length > 0 && (
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#718096] mb-1.5 flex items-center gap-1">
                  <Calculator className="size-3" /> Governed Metrics
                </p>
                <div className="space-y-1">
                  {(mQ.data?.items || []).slice(0, 5).map((gm) => (
                    <button
                      key={gm.id}
                      type="button"
                      onClick={() => setMeasureExpr(gm.formula)}
                      className="block w-full text-left rounded px-2 py-1 text-[11px] hover:bg-[#F7F9FC] dark:hover:bg-white/5 truncate"
                    >
                      {gm.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* CENTER PANEL — ANALYSIS CANVAS */}
        <div
          className={fullscreen ? 'col-span-1' : 'lg:col-span-6'}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            const d = e.dataTransfer.getData('dimension')
            const m = e.dataTransfer.getData('measure')
            if (d) setDimension(d)
            if (m) setMeasureExpr(m)
          }}
        >
          <ChartCard
            title={`${effectiveMeasureExpr} by ${effectiveDimension}`}
            subtitle={exploreQ.data ? `${exploreQ.data.row_count} groups · ${exploreQ.data.duration_ms} ms` : 'Drop dimensions or measures here'}
            actions={
              <div className="flex items-center gap-1.5">
                <ChartToolbar
                  vizType={vizType}
                  onVizChange={setVizType}
                  onRefresh={() => exploreQ.refetch()}
                  onExportCsv={exportCsv}
                />
                <button
                  type="button"
                  onClick={() => setFullscreen((f) => !f)}
                  aria-label="Toggle fullscreen"
                  className="rounded-md border border-[#E7ECF2] dark:border-white/10 p-1 text-[#718096] hover:text-[#172033] dark:hover:text-white"
                >
                  {fullscreen ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
                </button>
              </div>
            }
          >
            {renderChart()}
          </ChartCard>
        </div>

        {/* RIGHT PANEL — CONFIGURATION */}
        {!fullscreen && (
          <div className="lg:col-span-3 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-4 h-fit">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#718096]">Configuration</p>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-medium text-[#718096]">Dimension (Group By)</label>
              <select
                value={effectiveDimension}
                onChange={(e) => setDimension(e.target.value)}
                className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-2.5 py-1.5"
              >
                {activeDimensions.map((d) => (
                  <option key={d.key} value={d.key}>{d.label}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-medium text-[#718096]">Measure / Aggregation</label>
              <select
                value={effectiveMeasureExpr}
                onChange={(e) => setMeasureExpr(e.target.value)}
                className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-2.5 py-1.5"
              >
                {activeMeasures.map((m) => (
                  <option key={m.key} value={m.key}>{m.label}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-medium text-[#718096]">Record Type Filter</label>
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-2.5 py-1.5"
              >
                <option value="ALL">All Records</option>
                <option value="REVENUE">Revenue Only</option>
                <option value="EXPENSE">Expenses Only</option>
                <option value="INVOICE">Invoices Only</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-medium text-[#718096]">Sort Order</label>
              <div className="grid grid-cols-2 gap-1.5">
                {(['DESC', 'ASC'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSortOrder(s)}
                    className={`rounded-md py-1.5 font-medium border ${
                      sortOrder === s
                        ? 'border-[#0095D4] bg-[#00BFFF]/10 text-[#0095D4]'
                        : 'border-[#E7ECF2] dark:border-white/10 text-[#718096]'
                    }`}
                  >
                    {s === 'DESC' ? 'Highest First' : 'Lowest First'}
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-2 border-t border-[#E7ECF2] dark:border-white/10">
              <p className="text-[10px] font-medium text-[#718096] mb-1">Generated SQL</p>
              <pre className="rounded bg-[#F7F9FC] dark:bg-[#0B1220] p-2 text-[10px] font-mono overflow-x-auto text-[#718096]">
                {generatedSql}
              </pre>
            </div>
          </div>
        )}
      </div>

      <SaveDialog
        open={saveOpen}
        title="Save Exploration"
        placeholder="e.g. Revenue by Category (90D)"
        onSave={(name) => saveMut.mutate(name)}
        onClose={() => setSaveOpen(false)}
      />
    </div>
  )
}
