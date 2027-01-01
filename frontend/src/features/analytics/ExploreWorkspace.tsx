import { useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  AreaChart,
  Area,
  ComposedChart,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
  LabelList,
} from 'recharts'
import {
  Search,
  Database,
  Layers,
  Hash,
  Plus,
  X,
  Maximize2,
  Minimize2,
  Save,
  Download,
  Image as ImageIcon,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'
import {
  ChartCard,
  DataTable,
  DateRangePicker,
  EmptyState,
  LoadingSkeleton,
  ErrorState,
  SaveDialog,
  type DateRangePreset,
} from '@/components/analytics/AnalyticsUI'
import {
  CHART_PALETTES,
  formatChartValue,
  suggestDefaultChart,
  type ChartTypeId,
  type NumberFormatMode,
} from './chartRegistry'
import { VisualChartPicker } from './VisualChartPicker'

interface MeasureSelection {
  field: string
  agg: string
  label: string
}

function cleanMeasureLabel(displayName: string, agg: string): string {
  const aggLabel = agg === 'distinct_count' ? 'Distinct' : agg.toUpperCase()
  const base = displayName.trim()
  if (agg === 'sum' && /^total\b/i.test(base)) return base
  if (agg === 'avg' && /^(average|avg)\b/i.test(base)) return base
  return `${base} (${aggLabel})`
}

export default function ExploreWorkspace() {
  const qc = useQueryClient()
  const toast = useToast()
  const chartContainerRef = useRef<HTMLDivElement>(null)

  const [fieldSearch, setFieldSearch] = useState('')
  const [dateRange, setDateRange] = useState<DateRangePreset>('ALL')
  const [selectedDatasetId, setSelectedDatasetId] = useState<string>('')

  // Query model: up to 2 dimensions + multiple measures
  const [dimension, setDimension] = useState<string>('')
  const [breakdownDim, setBreakdownDim] = useState<string>('')
  const [measures, setMeasures] = useState<MeasureSelection[]>([])
  const [dateGrain, setDateGrain] = useState<'day' | 'week' | 'month' | 'quarter' | 'year'>('month')
  const [topN, setTopN] = useState<number>(0)
  const [includeOther, setIncludeOther] = useState<boolean>(false)
  const [sortOrder, setSortOrder] = useState<'DESC' | 'ASC'>('DESC')
  const [filterCol, setFilterCol] = useState<string>('')
  const [filterOp, setFilterOp] = useState<string>('eq')
  const [filterVal, setFilterVal] = useState<string>('')
  const [drillFilter, setDrillFilter] = useState<string | null>(null)

  // Visualization & chart options
  const [chartType, setChartType] = useState<ChartTypeId>('COLUMN')
  const [chartTitle, setChartTitle] = useState<string>('')
  const [xAxisLabel, setXAxisLabel] = useState<string>('')
  const [yAxisLabel, setYAxisLabel] = useState<string>('')
  const [showLegend, setShowLegend] = useState<boolean>(true)
  const [showDataLabels, setShowDataLabels] = useState<boolean>(false)
  const [paletteName, setPaletteName] = useState<string>('Aqivo Cyan')
  const [numberFormat, setNumberFormat] = useState<NumberFormatMode>('AUTO')
  const [targetLine, setTargetLine] = useState<string>('')
  const [hiddenSeries, setHiddenSeries] = useState<Record<string, boolean>>({})
  const [optionsOpen, setOptionsOpen] = useState<boolean>(false)
  const [fullscreen, setFullscreen] = useState(false)
  const [saveOpen, setSaveOpen] = useState(false)

  const dsQ = useQuery({ queryKey: ['bi-datasets'], queryFn: () => api.get<{ items: any[] }>('/analytics-bi/datasets') })
  const activeDatasetId = selectedDatasetId || dsQ.data?.items?.[0]?.id || ''
  const fieldsQ = useQuery({
    queryKey: ['field-registry', 'explore', activeDatasetId],
    queryFn: () =>
      api.get<{ items: any[] }>('/analytics-bi/fields', activeDatasetId ? { dataset_id: activeDatasetId } : undefined),
    enabled: Boolean(activeDatasetId),
  })

  const allFields = useMemo(() => fieldsQ.data?.items || [], [fieldsQ.data?.items])
  const activeDimensions = useMemo(() => {
    const dims = allFields.filter((f: any) => f.role === 'dimension' || f.role === 'date' || f.role === 'identifier')
    return dims.map((f: any) => ({
      key: f.name as string,
      label: (f.display_name || f.name) as string,
      type: f.data_type as string,
      role: f.role as string,
      semantic: (f.semantic_type || '') as string,
    }))
  }, [allFields])

  const activeMeasureFields = useMemo(() => {
    return allFields
      .filter((f: any) => f.role === 'measure')
      .map((f: any) => ({
        key: f.name as string,
        label: (f.display_name || f.name) as string,
        defaultAgg: (f.default_aggregation || 'sum') as string,
        allowedAggs: (f.allowed_aggregations || ['sum', 'avg', 'count', 'distinct_count', 'min', 'max']) as string[],
      }))
  }, [allFields])

  const effectiveDim = useMemo(() => {
    if (dimension === '__NONE__') return ''
    if (dimension && activeDimensions.some((d) => d.key === dimension)) return dimension
    return activeDimensions.find((d) => d.key === 'category')?.key || activeDimensions[0]?.key || ''
  }, [dimension, activeDimensions])

  const effectiveBreakdown = useMemo(() => {
    if (!breakdownDim || breakdownDim === effectiveDim) return ''
    return activeDimensions.some((d) => d.key === breakdownDim) ? breakdownDim : ''
  }, [breakdownDim, effectiveDim, activeDimensions])

  const effectiveMeasures = useMemo<MeasureSelection[]>(() => {
    if (measures.length > 0) {
      const valid = measures.filter(
        (m) => m.field === '*' || activeMeasureFields.some((f) => f.key === m.field)
      )
      if (valid.length > 0) return valid
    }
    const pref = ['recognized_revenue', 'net_order_value', 'gross_sales', 'gross_sales_kes', 'gross_profit'].find((k) =>
      activeMeasureFields.some((f) => f.key === k)
    )
    const first = activeMeasureFields.find((f) => f.key === pref) || activeMeasureFields[0]
    if (first) {
      return [{ field: first.key, agg: first.defaultAgg, label: cleanMeasureLabel(first.label, first.defaultAgg) }]
    }
    return [{ field: '*', agg: 'count', label: 'Record Count' }]
  }, [measures, activeMeasureFields])

  const dimObj = activeDimensions.find((d) => d.key === effectiveDim)
  const hasDateDim = dimObj?.role === 'date' || dimObj?.type === 'date' || dimObj?.type === 'datetime'
  const hasGeoDim = activeDimensions.some(
    (d) => (d.key === effectiveDim || d.key === effectiveBreakdown) && d.semantic.includes('geographic')
  )
  const selectionContext = {
    dimCount: (effectiveDim ? 1 : 0) + (effectiveBreakdown ? 1 : 0),
    measureCount: effectiveMeasures.length,
    hasDateDim: Boolean(hasDateDim),
    hasGeoDim,
  }

  const isAdditivePrimary = effectiveMeasures[0]?.agg === 'sum' || effectiveMeasures[0]?.agg === 'count'

  const queryPayload = useMemo(() => {
    const dims = [effectiveDim, effectiveBreakdown].filter(Boolean)
    const filters: Array<{ column: string; op: string; value: string }> = []
    if (drillFilter && effectiveDim) filters.push({ column: effectiveDim, op: 'eq', value: drillFilter })
    if (filterCol && filterVal.trim()) filters.push({ column: filterCol, op: filterOp, value: filterVal.trim() })
    return {
      dimensions: dims,
      measures: effectiveMeasures.map((m, idx) => ({
        column: m.field,
        aggregation: m.agg,
        alias: `m_${idx}`,
      })),
      filters,
      date_grain: dateGrain,
      date_range: dateRange,
      top_n: topN > 0 ? topN : null,
      include_other: topN > 0 && isAdditivePrimary ? includeOther : false,
      compare_previous: chartType === 'KPI',
      sort_by: hasDateDim ? undefined : 'm_0',
      sort_dir: sortOrder.toLowerCase(),
      limit: 200,
    }
  }, [
    effectiveDim,
    effectiveBreakdown,
    drillFilter,
    filterCol,
    filterOp,
    filterVal,
    effectiveMeasures,
    dateGrain,
    dateRange,
    topN,
    isAdditivePrimary,
    includeOther,
    chartType,
    hasDateDim,
    sortOrder,
  ])

  const exploreQ = useQuery({
    queryKey: ['bi-explore-phase1', activeDatasetId, queryPayload],
    queryFn: () =>
      api.post<{
        columns: string[]
        rows: any[]
        total_groups: number
        filtered_row_count: number
        comparison?: { previous_value: number; current_value: number; delta_pct: number | null } | null
        generated_sql?: { sql: string; params: Record<string, unknown> } | null
        execution_ms: number
      }>(`/analytics-bi/datasets/${activeDatasetId}/query`, queryPayload),
    enabled: Boolean(activeDatasetId),
  })

  const saveMut = useMutation({
    mutationFn: (name: string) =>
      api.post('/analytics-bi/queries/execute', {
        sql:
          exploreQ.data?.generated_sql?.sql ||
          `SELECT ${effectiveDim || 'record_type'}, COUNT(*) FROM tenant_records GROUP BY 1`,
        save_name: name,
        dataset_id: activeDatasetId || undefined,
      }),
    onSuccess: () => {
      toast.ok('Exploration saved to Saved Queries')
      setSaveOpen(false)
      void qc.invalidateQueries({ queryKey: ['bi-saved-queries'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  // Pivot 2nd dimension into series columns when breakdownDim is selected
  const { chartData, seriesKeys } = useMemo(() => {
    const rawRows = exploreQ.data?.rows || []
    if (!effectiveDim) {
      return { chartData: rawRows, seriesKeys: effectiveMeasures.map((m, i) => ({ key: `m_${i}`, label: m.label })) }
    }
    if (!effectiveBreakdown) {
      const normalized = rawRows.map((r: any) => {
        const out: Record<string, any> = { label: String(r[effectiveDim] ?? '(Blank)') }
        effectiveMeasures.forEach((_, idx) => {
          out[`m_${idx}`] = Number(r[`m_${idx}`] ?? 0)
        })
        if (chartType === 'STACKED_100_BAR') {
          const sum = effectiveMeasures.reduce((s, _, idx) => s + Math.abs(Number(out[`m_${idx}`] || 0)), 0)
          if (sum > 0) {
            effectiveMeasures.forEach((_, idx) => {
              out[`m_${idx}`] = Math.round((Number(out[`m_${idx}`]) / sum) * 1000) / 10
            })
          }
        }
        return out
      })
      return {
        chartData: normalized,
        seriesKeys: effectiveMeasures.map((m, i) => ({ key: `m_${i}`, label: m.label })),
      }
    }

    // 2 dimensions: pivot breakdownDim values into separate series for m_0
    const byAxis = new Map<string, Record<string, any>>()
    const breakdownSet = new Set<string>()
    for (const r of rawRows) {
      const ax = String(r[effectiveDim] ?? '(Blank)')
      const br = String(r[effectiveBreakdown] ?? '(Blank)')
      breakdownSet.add(br)
      if (!byAxis.has(ax)) byAxis.set(ax, { label: ax })
      byAxis.get(ax)![br] = Number(r.m_0 ?? 0)
    }
    const keys = Array.from(breakdownSet).slice(0, 12)
    const pivoted = Array.from(byAxis.values()).map((row) => {
      for (const k of keys) if (row[k] === undefined) row[k] = 0
      if (chartType === 'STACKED_100_BAR') {
        const sum = keys.reduce((s, k) => s + Math.abs(Number(row[k] || 0)), 0)
        if (sum > 0) for (const k of keys) row[k] = Math.round((Number(row[k]) / sum) * 1000) / 10
      }
      return row
    })
    return {
      chartData: pivoted,
      seriesKeys: keys.map((k) => ({ key: k, label: k })),
    }
  }, [exploreQ.data?.rows, effectiveDim, effectiveBreakdown, effectiveMeasures, chartType])

  const palette = CHART_PALETTES[paletteName] || CHART_PALETTES['Aqivo Cyan']
  const effectiveFmt: NumberFormatMode = chartType === 'STACKED_100_BAR' ? 'PCT' : numberFormat
  const fmtVal = (v: number) => formatChartValue(v, effectiveFmt)
  const targetNum = targetLine.trim() !== '' && !Number.isNaN(Number(targetLine)) ? Number(targetLine) : null

  const exportCsv = () => {
    const raw = exploreQ.data?.rows || []
    if (!raw.length) return
    const cols = Object.keys(raw[0])
    const csv = [cols.join(','), ...raw.map((r: any) => cols.map((c) => JSON.stringify(r[c] ?? '')).join(','))].join('\n')
    const blob = new Blob([csv], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `aqivo-explore-${effectiveDim || 'kpi'}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const exportPng = () => {
    const svg = chartContainerRef.current?.querySelector('svg')
    if (!svg) {
      toast.err('No chart SVG available to export')
      return
    }
    const xml = new XMLSerializer().serializeToString(svg)
    const img = new Image()
    const svgBlob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' })
    const url = URL.createObjectURL(svgBlob)
    img.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = svg.clientWidth * 2 || 1200
      canvas.height = svg.clientHeight * 2 || 600
      const ctx = canvas.getContext('2d')
      if (ctx) {
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
        const pngUrl = canvas.toDataURL('image/png')
        const a = document.createElement('a')
        a.href = pngUrl
        a.download = `aqivo-chart-${chartType.toLowerCase()}.png`
        a.click()
      }
      URL.revokeObjectURL(url)
    }
    img.src = url
  }

  const addMeasure = (f: { key: string; label: string; defaultAgg: string }) => {
    if (effectiveMeasures.length >= 4) {
      toast.err('Maximum 4 measures per exploration')
      return
    }
    if (effectiveMeasures.some((m) => m.field === f.key && m.agg === f.defaultAgg)) return
    setMeasures([...effectiveMeasures, { field: f.key, agg: f.defaultAgg, label: cleanMeasureLabel(f.label, f.defaultAgg) }])
  }

  const renderChart = () => {
    if (!activeDatasetId) {
      return <EmptyState title="No dataset registered" description="Upload a CSV or Excel dataset in Data Management first." />
    }
    if (exploreQ.isLoading) return <LoadingSkeleton rows={5} />
    if (exploreQ.isError) return <ErrorState message={(exploreQ.error as Error).message} onRetry={() => exploreQ.refetch()} />
    if (!chartData.length) {
      return (
        <EmptyState
          title="No analytical records match these parameters"
          description="Try switching Date Range to All or clearing active filters."
        />
      )
    }

    if (chartType === 'KPI') {
      const totalVal = chartData.reduce((s: number, r: any) => s + Number(r.m_0 ?? 0), 0)
      const cmp = exploreQ.data?.comparison
      return (
        <div className="h-72 flex flex-col items-center justify-center text-center space-y-2">
          <p className="text-xs font-medium text-[#718096] uppercase tracking-wider">{effectiveMeasures[0]?.label}</p>
          <p className="text-4xl font-bold tabular-nums text-[#0095D4]">{fmtVal(totalVal)}</p>
          {cmp && cmp.delta_pct !== null && (
            <p className={`text-xs font-semibold ${cmp.delta_pct >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
              {cmp.delta_pct >= 0 ? '+' : ''}
              {cmp.delta_pct}% vs previous {dateRange} period ({fmtVal(cmp.previous_value)})
            </p>
          )}
          <p className="text-[11px] text-[#718096]">
            Across {(exploreQ.data?.filtered_row_count ?? 0).toLocaleString()} matching records
          </p>
        </div>
      )
    }

    if (chartType === 'TABLE') {
      const raw = exploreQ.data?.rows || []
      const cols = exploreQ.data?.columns || Object.keys(raw[0] || {})
      const labelFor = (c: string) => {
        if (c.startsWith('m_')) {
          const idx = Number(c.slice(2))
          return effectiveMeasures[idx]?.label || c
        }
        return c.replace(/_/g, ' ')
      }
      return (
        <div className="overflow-x-auto max-h-96">
          <DataTable
            columns={cols.map((c) => ({
              key: c,
              label: labelFor(c),
              align: c.startsWith('m_') ? ('right' as const) : ('left' as const),
            }))}
            rows={raw.map((r: any) => {
              const out: Record<string, any> = {}
              for (const c of cols) {
                out[c] = c.startsWith('m_') ? (
                  <span className="font-semibold tabular-nums">{fmtVal(Number(r[c] ?? 0))}</span>
                ) : (
                  <button
                    type="button"
                    onClick={() => effectiveDim && setDrillFilter(drillFilter === String(r[c]) ? null : String(r[c]))}
                    className="font-medium hover:text-[#0095D4]"
                  >
                    {String(r[c] ?? '—')}
                  </button>
                )
              }
              return out
            })}
          />
        </div>
      )
    }

    const visibleSeries = seriesKeys.filter((s) => !hiddenSeries[s.key])
    const commonAxisProps = {
      xLabel: xAxisLabel ? { value: xAxisLabel, position: 'insideBottom' as const, offset: -4, fontSize: 11 } : undefined,
      yLabel: yAxisLabel ? { value: yAxisLabel, angle: -90, position: 'insideLeft' as const, fontSize: 11 } : undefined,
    }

    const handleLegendClick = (e: any) => {
      const key = e?.dataKey || e?.value
      if (key) setHiddenSeries((prev) => ({ ...prev, [key]: !prev[key] }))
    }

    if (chartType === 'BAR') {
      return (
        <div className="h-80">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData.slice(0, 25)} layout="vertical" margin={{ top: 8, right: 20, left: 20, bottom: 8 }}>
              <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="rgba(148,163,184,0.2)" />
              <XAxis type="number" tick={{ fontSize: 11, fill: '#718096' }} tickFormatter={fmtVal} />
              <YAxis type="category" dataKey="label" width={120} tick={{ fontSize: 11, fill: '#718096' }} />
              <Tooltip formatter={(v: any) => fmtVal(Number(v))} />
              {showLegend && <Legend onClick={handleLegendClick} />}
              {targetNum !== null && <ReferenceLine x={targetNum} stroke="#EF4444" strokeDasharray="4 4" label="Target" />}
              {visibleSeries.map((s, idx) => (
                <Bar
                  key={s.key}
                  dataKey={s.key}
                  name={s.label}
                  fill={palette[idx % palette.length]}
                  radius={[0, 4, 4, 0]}
                  onClick={(d: any) => d?.label && setDrillFilter(drillFilter === d.label ? null : d.label)}
                >
                  {showDataLabels && <LabelList dataKey={s.key} position="right" formatter={(v: any) => fmtVal(Number(v))} fontSize={10} />}
                </Bar>
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      )
    }

    if (chartType === 'LINE' || chartType === 'MULTI_LINE') {
      return (
        <div className="h-80">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 8, right: 16, left: 10, bottom: 16 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.2)" />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#718096' }} label={commonAxisProps.xLabel} />
              <YAxis width={60} tick={{ fontSize: 11, fill: '#718096' }} tickFormatter={fmtVal} label={commonAxisProps.yLabel} />
              <Tooltip formatter={(v: any) => fmtVal(Number(v))} />
              {showLegend && <Legend onClick={handleLegendClick} />}
              {targetNum !== null && <ReferenceLine y={targetNum} stroke="#EF4444" strokeDasharray="4 4" label="Target" />}
              {visibleSeries.map((s, idx) => (
                <Line
                  key={s.key}
                  type="monotone"
                  dataKey={s.key}
                  name={s.label}
                  stroke={palette[idx % palette.length]}
                  strokeWidth={2}
                  dot={{ r: 3 }}
                >
                  {showDataLabels && <LabelList dataKey={s.key} position="top" formatter={(v: any) => fmtVal(Number(v))} fontSize={10} />}
                </Line>
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )
    }

    if (chartType === 'AREA' || chartType === 'STACKED_AREA') {
      return (
        <div className="h-80">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData} margin={{ top: 8, right: 16, left: 10, bottom: 16 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.2)" />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#718096' }} />
              <YAxis width={60} tick={{ fontSize: 11, fill: '#718096' }} tickFormatter={fmtVal} />
              <Tooltip formatter={(v: any) => fmtVal(Number(v))} />
              {showLegend && <Legend onClick={handleLegendClick} />}
              {targetNum !== null && <ReferenceLine y={targetNum} stroke="#EF4444" strokeDasharray="4 4" label="Target" />}
              {visibleSeries.map((s, idx) => (
                <Area
                  key={s.key}
                  type="monotone"
                  dataKey={s.key}
                  name={s.label}
                  stackId={chartType === 'STACKED_AREA' ? 'stack' : undefined}
                  stroke={palette[idx % palette.length]}
                  fill={palette[idx % palette.length]}
                  fillOpacity={0.22}
                />
              ))}
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )
    }

    if (chartType === 'COMBO') {
      const m0 = visibleSeries[0]
      const m1 = visibleSeries[1]
      return (
        <div className="h-80">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartData.slice(0, 30)} margin={{ top: 8, right: 16, left: 10, bottom: 16 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.2)" />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#718096' }} />
              <YAxis yAxisId="left" width={60} tick={{ fontSize: 11, fill: '#718096' }} tickFormatter={fmtVal} />
              <YAxis yAxisId="right" orientation="right" width={56} tick={{ fontSize: 11, fill: '#718096' }} tickFormatter={fmtVal} />
              <Tooltip formatter={(v: any) => fmtVal(Number(v))} />
              {showLegend && <Legend />}
              {m0 && <Bar yAxisId="left" dataKey={m0.key} name={m0.label} fill={palette[0]} radius={[4, 4, 0, 0]} />}
              {m1 && <Line yAxisId="right" type="monotone" dataKey={m1.key} name={m1.label} stroke={palette[1]} strokeWidth={2.5} />}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )
    }

    // COLUMN, GROUPED_BAR, STACKED_BAR, STACKED_100_BAR
    const isStacked = chartType === 'STACKED_BAR' || chartType === 'STACKED_100_BAR'
    return (
      <div className="h-80">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData.slice(0, 30)} margin={{ top: 8, right: 16, left: 10, bottom: 16 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.2)" />
            <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#718096' }} label={commonAxisProps.xLabel} />
            <YAxis
              width={60}
              tick={{ fontSize: 11, fill: '#718096' }}
              tickFormatter={fmtVal}
              label={commonAxisProps.yLabel}
            />
            <Tooltip formatter={(v: any) => fmtVal(Number(v))} />
            {showLegend && <Legend onClick={handleLegendClick} />}
            {targetNum !== null && <ReferenceLine y={targetNum} stroke="#EF4444" strokeDasharray="4 4" label="Target" />}
            {visibleSeries.map((s, idx) => (
              <Bar
                key={s.key}
                dataKey={s.key}
                name={s.label}
                stackId={isStacked ? 'stack' : undefined}
                fill={palette[idx % palette.length]}
                radius={isStacked ? [0, 0, 0, 0] : [4, 4, 0, 0]}
                onClick={(d: any) => d?.label && setDrillFilter(drillFilter === d.label ? null : d.label)}
              >
                {showDataLabels && <LabelList dataKey={s.key} position="top" formatter={(v: any) => fmtVal(Number(v))} fontSize={10} />}
              </Bar>
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    )
  }

  const filteredDims = activeDimensions.filter((d) => d.label.toLowerCase().includes(fieldSearch.toLowerCase()))
  const filteredMeasureFields = activeMeasureFields.filter((m) => m.label.toLowerCase().includes(fieldSearch.toLowerCase()))

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <DateRangePicker value={dateRange} onChange={setDateRange} />
          {hasDateDim && (
            <select
              aria-label="Date granularity"
              value={dateGrain}
              onChange={(e) => setDateGrain(e.target.value as any)}
              className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2.5 py-1.5 text-xs font-medium outline-none"
            >
              {(['day', 'week', 'month', 'quarter', 'year'] as const).map((g) => (
                <option key={g} value={g}>
                  Grain: {g}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => setChartType(suggestDefaultChart(selectionContext))}
            className="inline-flex items-center gap-1 rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2.5 py-1.5 text-xs font-medium text-[#0095D4] hover:border-[#0095D4]"
          >
            <Sparkles className="size-3.5" /> Auto-Suggest
          </button>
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
        {/* LEFT PANEL — FIELD PICKER */}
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
                    onClick={() => {
                      setSelectedDatasetId(d.id)
                      setMeasures([])
                      setDimension('')
                      setBreakdownDim('')
                      setDrillFilter(null)
                    }}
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
              </div>
            </div>

            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#718096] mb-1.5 flex items-center gap-1">
                <Layers className="size-3" /> Dimensions ({filteredDims.length})
              </p>
              <div className="space-y-1 max-h-44 overflow-y-auto">
                {filteredDims.map((d) => (
                  <div
                    key={d.key}
                    className={`flex items-center justify-between rounded px-2 py-1 text-[11px] ${
                      effectiveDim === d.key || effectiveBreakdown === d.key
                        ? 'bg-[#00BFFF]/15 text-[#0095D4] font-semibold'
                        : 'hover:bg-[#F7F9FC] dark:hover:bg-white/5'
                    }`}
                  >
                    <button type="button" onClick={() => setDimension(d.key)} className="truncate text-left flex-1">
                      {d.label}
                    </button>
                    <button
                      type="button"
                      title="Use as Breakdown / Series"
                      onClick={() => setBreakdownDim(effectiveBreakdown === d.key ? '' : d.key)}
                      className="text-[10px] text-[#718096] hover:text-[#0095D4] ml-1"
                    >
                      {effectiveBreakdown === d.key ? 'Series ✓' : '+Series'}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#718096] mb-1.5 flex items-center gap-1">
                <Hash className="size-3" /> Measures ({filteredMeasureFields.length})
              </p>
              <div className="space-y-1 max-h-44 overflow-y-auto">
                {filteredMeasureFields.map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => addMeasure(m)}
                    className="flex w-full items-center justify-between rounded px-2 py-1 text-[11px] hover:bg-[#F7F9FC] dark:hover:bg-white/5 text-left"
                  >
                    <span className="truncate">{m.label}</span>
                    <Plus className="size-3 text-[#0095D4] shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* CENTER — VISUALIZATION */}
        <div className={fullscreen ? 'col-span-1' : 'lg:col-span-6'}>
          <ChartCard
            title={chartTitle.trim() || `${effectiveMeasures.map((m) => m.label).join(' & ')}${effectiveDim ? ` by ${effectiveDim}` : ''}`}
            subtitle={
              exploreQ.data
                ? `${exploreQ.data.total_groups} groups · ${exploreQ.data.filtered_row_count} rows · ${exploreQ.data.execution_ms} ms`
                : 'Configure dimensions & measures'
            }
            actions={
              <div className="flex flex-wrap items-center gap-1.5">
                <VisualChartPicker value={chartType} onChange={setChartType} context={selectionContext} />
                <button
                  type="button"
                  onClick={() => setOptionsOpen((o) => !o)}
                  title="Chart Options"
                  className={`rounded-md border p-1 ${optionsOpen ? 'border-[#0095D4] text-[#0095D4]' : 'border-[#E7ECF2] dark:border-white/10 text-[#718096]'}`}
                >
                  <SlidersHorizontal className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={exportCsv}
                  title="Export CSV"
                  className="rounded-md border border-[#E7ECF2] dark:border-white/10 p-1 text-[#718096] hover:text-[#172033]"
                >
                  <Download className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={exportPng}
                  title="Export PNG"
                  className="rounded-md border border-[#E7ECF2] dark:border-white/10 p-1 text-[#718096] hover:text-[#172033]"
                >
                  <ImageIcon className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setFullscreen((f) => !f)}
                  aria-label="Toggle fullscreen"
                  className="rounded-md border border-[#E7ECF2] dark:border-white/10 p-1 text-[#718096] hover:text-[#172033]"
                >
                  {fullscreen ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
                </button>
              </div>
            }
          >
            {optionsOpen && (
              <div className="mb-3 rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 p-3 grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                <input
                  value={chartTitle}
                  onChange={(e) => setChartTitle(e.target.value)}
                  placeholder="Custom title..."
                  className="rounded border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2 py-1 outline-none"
                />
                <input
                  value={xAxisLabel}
                  onChange={(e) => setXAxisLabel(e.target.value)}
                  placeholder="X-axis label..."
                  className="rounded border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2 py-1 outline-none"
                />
                <input
                  value={yAxisLabel}
                  onChange={(e) => setYAxisLabel(e.target.value)}
                  placeholder="Y-axis label..."
                  className="rounded border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2 py-1 outline-none"
                />
                <input
                  value={targetLine}
                  onChange={(e) => setTargetLine(e.target.value)}
                  placeholder="Target line (e.g. 500000)"
                  className="rounded border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2 py-1 outline-none"
                />
                <select
                  value={paletteName}
                  onChange={(e) => setPaletteName(e.target.value)}
                  className="rounded border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2 py-1 outline-none"
                >
                  {Object.keys(CHART_PALETTES).map((p) => (
                    <option key={p} value={p}>
                      Palette: {p}
                    </option>
                  ))}
                </select>
                <select
                  value={numberFormat}
                  onChange={(e) => setNumberFormat(e.target.value as NumberFormatMode)}
                  className="rounded border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2 py-1 outline-none"
                >
                  <option value="AUTO">Format: Auto</option>
                  <option value="KES">Format: KES</option>
                  <option value="COMPACT">Format: K / M</option>
                  <option value="PCT">Format: %</option>
                  <option value="RAW">Format: Raw</option>
                </select>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={showLegend} onChange={(e) => setShowLegend(e.target.checked)} />
                  Show Legend
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={showDataLabels} onChange={(e) => setShowDataLabels(e.target.checked)} />
                  Data Labels
                </label>
              </div>
            )}

            {(exploreQ.data?.total_groups ?? 0) > 30 && chartType !== 'TABLE' && (
              <div className="mb-2 rounded border border-amber-200 bg-amber-50 dark:bg-amber-500/10 px-2.5 py-1 text-[11px] text-amber-800 dark:text-amber-200">
                Showing top 30 of {exploreQ.data?.total_groups} categories. Use Top N in Configuration to group smaller items into Other.
              </div>
            )}

            <div ref={chartContainerRef}>{renderChart()}</div>
          </ChartCard>
        </div>

        {/* RIGHT PANEL — CONFIGURATION */}
        {!fullscreen && (
          <div className="lg:col-span-3 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3.5 h-fit">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#718096]">Configuration</p>

            <div className="space-y-1">
              <label className="block text-[11px] font-medium text-[#718096]">Primary Dimension (Axis)</label>
              <select
                value={effectiveDim || '__NONE__'}
                onChange={(e) => {
                  setDimension(e.target.value)
                  setDrillFilter(null)
                }}
                className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-2.5 py-1.5"
              >
                <option value="__NONE__">(None — Single Value / KPI)</option>
                {activeDimensions.map((d) => (
                  <option key={d.key} value={d.key}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-medium text-[#718096]">Breakdown Dimension (Series)</label>
              <select
                value={effectiveBreakdown}
                onChange={(e) => setBreakdownDim(e.target.value)}
                className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-2.5 py-1.5"
              >
                <option value="">(None)</option>
                {activeDimensions
                  .filter((d) => d.key !== effectiveDim)
                  .map((d) => (
                    <option key={d.key} value={d.key}>
                      {d.label}
                    </option>
                  ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-medium text-[#718096]">Selected Measures ({effectiveMeasures.length}/4)</label>
              {effectiveMeasures.map((m, idx) => {
                const fieldMeta = activeMeasureFields.find((f) => f.key === m.field)
                const allowedAggs = fieldMeta?.allowedAggs || ['count', 'distinct_count']
                return (
                  <div key={`${m.field}-${idx}`} className="flex items-center gap-1 rounded border border-[#E7ECF2] dark:border-white/10 p-1.5">
                    <select
                      value={m.field}
                      onChange={(e) => {
                        const f = activeMeasureFields.find((x) => x.key === e.target.value)
                        if (!f) return
                        const next = [...effectiveMeasures]
                        next[idx] = { field: f.key, agg: f.defaultAgg, label: cleanMeasureLabel(f.label, f.defaultAgg) }
                        setMeasures(next)
                      }}
                      className="flex-1 min-w-0 bg-transparent text-[11px] outline-none"
                    >
                      {activeMeasureFields.map((f) => (
                        <option key={f.key} value={f.key}>
                          {f.label}
                        </option>
                      ))}
                      <option value="*">Record Count (*)</option>
                    </select>
                    <select
                      value={m.agg}
                      onChange={(e) => {
                        const next = [...effectiveMeasures]
                        const baseLabel = fieldMeta?.label || 'Records'
                        next[idx] = { ...m, agg: e.target.value, label: cleanMeasureLabel(baseLabel, e.target.value) }
                        setMeasures(next)
                      }}
                      className="rounded border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-1.5 py-0.5 text-[10px] uppercase outline-none"
                    >
                      {allowedAggs.map((a) => (
                        <option key={a} value={a}>
                          {a === 'distinct_count' ? 'DISTINCT' : a.toUpperCase()}
                        </option>
                      ))}
                    </select>
                    {effectiveMeasures.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setMeasures(effectiveMeasures.filter((_, i) => i !== idx))}
                        className="text-[#718096] hover:text-rose-600"
                      >
                        <X className="size-3.5" />
                      </button>
                    )}
                  </div>
                )
              })}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-[#718096]">Top N</label>
                <select
                  value={topN}
                  onChange={(e) => setTopN(Number(e.target.value))}
                  className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-2 py-1 text-[11px]"
                >
                  <option value={0}>All</option>
                  <option value={5}>Top 5</option>
                  <option value={10}>Top 10</option>
                  <option value={15}>Top 15</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-[#718096]">Sort</label>
                <button
                  type="button"
                  onClick={() => setSortOrder((s) => (s === 'DESC' ? 'ASC' : 'DESC'))}
                  className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 px-2 py-1 text-[11px] font-medium"
                >
                  {sortOrder === 'DESC' ? 'Highest First' : 'Lowest First'}
                </button>
              </div>
            </div>

            {topN > 0 && isAdditivePrimary && (
              <label className="inline-flex items-center gap-1.5 text-[11px] text-[#718096] cursor-pointer">
                <input type="checkbox" checked={includeOther} onChange={(e) => setIncludeOther(e.target.checked)} />
                Group remaining into &ldquo;Other&rdquo;
              </label>
            )}

            <div className="space-y-1">
              <label className="block text-[11px] font-medium text-[#718096]">Filter</label>
              <div className="grid grid-cols-[1fr_64px] gap-1">
                <select
                  value={filterCol}
                  onChange={(e) => setFilterCol(e.target.value)}
                  className="rounded border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-2 py-1 text-[11px]"
                >
                  <option value="">No filter</option>
                  {allFields.map((f: any) => (
                    <option key={f.name} value={f.name}>
                      {f.display_name || f.name}
                    </option>
                  ))}
                </select>
                <select
                  value={filterOp}
                  onChange={(e) => setFilterOp(e.target.value)}
                  className="rounded border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-1 py-1 text-[11px]"
                >
                  {['eq', 'neq', 'contains', 'gt', 'lt'].map((op) => (
                    <option key={op} value={op}>
                      {op}
                    </option>
                  ))}
                </select>
              </div>
              {filterCol && (
                <input
                  value={filterVal}
                  onChange={(e) => setFilterVal(e.target.value)}
                  placeholder="Value..."
                  className="w-full rounded border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-2 py-1 text-[11px] outline-none"
                />
              )}
            </div>

            {exploreQ.data?.generated_sql?.sql && (
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-[#718096]">Server Parameterised SQL</label>
                <pre className="rounded bg-[#F7F9FC] dark:bg-[#0B1220] p-2 font-mono text-[10px] text-[#718096] overflow-x-auto whitespace-pre-wrap">
                  {exploreQ.data.generated_sql.sql}
                </pre>
              </div>
            )}
          </div>
        )}
      </div>

      <SaveDialog
        open={saveOpen}
        title="Save Exploration"
        initialValue={chartTitle.trim() || `${effectiveMeasures[0]?.label || 'Metric'} by ${effectiveDim || 'All'}`}
        onClose={() => setSaveOpen(false)}
        onSave={(name) => saveMut.mutate(name)}
      />
    </div>
  )
}
