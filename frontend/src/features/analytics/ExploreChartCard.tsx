import { useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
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
  Copy,
  Download,
  GripVertical,
  Image as ImageIcon,
  LayoutGrid,
  Maximize2,
  Minimize2,
  RefreshCw,
  Trash2,
} from 'lucide-react'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'
import {
  DataTable,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  type DateRangePreset,
} from '@/components/analytics/AnalyticsUI'
import {
  CHART_PALETTES,
  formatChartValue,
  type ChartTypeId,
  type NumberFormatMode,
} from './chartRegistry'

export interface MeasureSelection {
  field: string
  agg: string
  label: string
}

export interface ChartFilterItem {
  column: string
  op: string
  value: string
}

export interface ExploreChartConfig {
  id: string
  datasetId: string
  chartType: ChartTypeId
  dimension: string
  breakdownDim: string
  measures: MeasureSelection[]
  dateGrain: 'day' | 'week' | 'month' | 'quarter' | 'year'
  dateRangeOverride: DateRangePreset | ''
  topN: number
  includeOther: boolean
  sortOrder: 'DESC' | 'ASC'
  filters: ChartFilterItem[]
  crossFilterEnabled: boolean
  colSpan: 6 | 12
  options: {
    title: string
    xAxisLabel: string
    yAxisLabel: string
    showLegend: boolean
    showDataLabels: boolean
    paletteName: string
    numberFormat: NumberFormatMode
    targetLine: string
  }
}

export function ExploreChartCard({
  card,
  fallbackDatasetId,
  globalDateRange,
  globalFilters,
  crossFilters,
  isSelected,
  canDelete,
  hasDateDim,
  onSelect,
  onDuplicate,
  onDelete,
  onToggleSize,
  onAddToDashboard,
  onCrossFilter,
  onDragStart,
  onDragOver,
  onDrop,
  onSqlGenerated,
}: {
  card: ExploreChartConfig
  fallbackDatasetId: string
  globalDateRange: DateRangePreset
  globalFilters: ChartFilterItem[]
  crossFilters: Array<{ column: string; value: string }>
  isSelected: boolean
  canDelete: boolean
  hasDateDim: boolean
  onSelect: () => void
  onDuplicate: () => void
  onDelete: () => void
  onToggleSize: () => void
  onAddToDashboard: () => void
  onCrossFilter: (column: string, value: string) => void
  onDragStart: () => void
  onDragOver: (e: React.DragEvent) => void
  onDrop: () => void
  onSqlGenerated?: (sql: string) => void
}) {
  const toast = useToast()
  const svgWrapRef = useRef<HTMLDivElement>(null)
  const [hiddenSeries, setHiddenSeries] = useState<Record<string, boolean>>({})
  const [fullscreen, setFullscreen] = useState(false)

  const effectiveDatasetId = card.datasetId || fallbackDatasetId
  const effectiveDateRange = card.dateRangeOverride || globalDateRange
  const isAdditivePrimary = card.measures[0]?.agg === 'sum' || card.measures[0]?.agg === 'count'

  const queryPayload = useMemo(() => {
    const dims = [card.dimension, card.breakdownDim].filter(Boolean)
    const activeCross = card.crossFilterEnabled
      ? crossFilters
          .filter((cf) => cf.column !== card.dimension)
          .map((cf) => ({ column: cf.column, op: 'eq', value: cf.value }))
      : []
    const mergedFilters = [
      ...globalFilters.filter((f) => f.column && f.value.trim()),
      ...card.filters.filter((f) => f.column && f.value.trim()),
      ...activeCross,
    ]
    return {
      dimensions: dims,
      measures: card.measures.map((m, idx) => ({
        column: m.field,
        aggregation: m.agg,
        alias: `m_${idx}`,
      })),
      filters: mergedFilters,
      date_grain: card.dateGrain,
      date_range: effectiveDateRange,
      top_n: card.topN > 0 ? card.topN : null,
      include_other: card.topN > 0 && isAdditivePrimary ? card.includeOther : false,
      compare_previous: card.chartType === 'KPI',
      sort_by: hasDateDim ? undefined : 'm_0',
      sort_dir: card.sortOrder.toLowerCase(),
      limit: 200,
    }
  }, [
    card.dimension,
    card.breakdownDim,
    card.crossFilterEnabled,
    card.filters,
    card.measures,
    card.dateGrain,
    card.topN,
    card.includeOther,
    card.chartType,
    card.sortOrder,
    crossFilters,
    globalFilters,
    effectiveDateRange,
    isAdditivePrimary,
    hasDateDim,
  ])

  const queryQ = useQuery({
    queryKey: ['bi-explore-card', effectiveDatasetId, queryPayload],
    queryFn: async () => {
      const res = await api.post<{
        columns: string[]
        rows: any[]
        total_groups: number
        filtered_row_count: number
        comparison?: { previous_value: number; current_value: number; delta_pct: number | null } | null
        generated_sql?: { sql: string; params: Record<string, unknown> } | null
        execution_ms: number
      }>(`/analytics-bi/datasets/${effectiveDatasetId}/query`, queryPayload)
      if (res.generated_sql?.sql && isSelected && onSqlGenerated) {
        onSqlGenerated(res.generated_sql.sql)
      }
      return res
    },
    enabled: Boolean(effectiveDatasetId),
  })

  const { chartData, seriesKeys } = useMemo(() => {
    const rawRows = queryQ.data?.rows || []
    if (!card.dimension) {
      return { chartData: rawRows, seriesKeys: card.measures.map((m, i) => ({ key: `m_${i}`, label: m.label })) }
    }
    if (!card.breakdownDim) {
      const normalized = rawRows.map((r: any) => {
        const out: Record<string, any> = { label: String(r[card.dimension] ?? '(Blank)') }
        card.measures.forEach((_, idx) => {
          out[`m_${idx}`] = Number(r[`m_${idx}`] ?? 0)
        })
        if (card.chartType === 'STACKED_100_BAR') {
          const sum = card.measures.reduce((s, _, idx) => s + Math.abs(Number(out[`m_${idx}`] || 0)), 0)
          if (sum > 0) {
            card.measures.forEach((_, idx) => {
              out[`m_${idx}`] = Math.round((Number(out[`m_${idx}`]) / sum) * 1000) / 10
            })
          }
        }
        return out
      })
      return {
        chartData: normalized,
        seriesKeys: card.measures.map((m, i) => ({ key: `m_${i}`, label: m.label })),
      }
    }

    const byAxis = new Map<string, Record<string, any>>()
    const breakdownSet = new Set<string>()
    for (const r of rawRows) {
      const ax = String(r[card.dimension] ?? '(Blank)')
      const br = String(r[card.breakdownDim] ?? '(Blank)')
      breakdownSet.add(br)
      if (!byAxis.has(ax)) byAxis.set(ax, { label: ax })
      byAxis.get(ax)![br] = Number(r.m_0 ?? 0)
    }
    const keys = Array.from(breakdownSet).slice(0, 12)
    const pivoted = Array.from(byAxis.values()).map((row) => {
      for (const k of keys) if (row[k] === undefined) row[k] = 0
      if (card.chartType === 'STACKED_100_BAR') {
        const sum = keys.reduce((s, k) => s + Math.abs(Number(row[k] || 0)), 0)
        if (sum > 0) for (const k of keys) row[k] = Math.round((Number(row[k]) / sum) * 1000) / 10
      }
      return row
    })
    return { chartData: pivoted, seriesKeys: keys.map((k) => ({ key: k, label: k })) }
  }, [queryQ.data?.rows, card.dimension, card.breakdownDim, card.measures, card.chartType])

  const palette = CHART_PALETTES[card.options.paletteName] || CHART_PALETTES['Aqivo Cyan']
  const effectiveFmt: NumberFormatMode = card.chartType === 'STACKED_100_BAR' ? 'PCT' : card.options.numberFormat
  const fmtVal = (v: number) => formatChartValue(v, effectiveFmt)
  const targetNum =
    card.options.targetLine.trim() !== '' && !Number.isNaN(Number(card.options.targetLine))
      ? Number(card.options.targetLine)
      : null

  const exportCsv = () => {
    const raw = queryQ.data?.rows || []
    if (!raw.length) return
    const cols = Object.keys(raw[0])
    const csv = [cols.join(','), ...raw.map((r: any) => cols.map((c) => JSON.stringify(r[c] ?? '')).join(','))].join('\n')
    const blob = new Blob([csv], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `aqivo-chart-${card.dimension || 'kpi'}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const exportPng = () => {
    const svg = svgWrapRef.current?.querySelector('svg')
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
        a.download = `aqivo-chart-${card.chartType.toLowerCase()}.png`
        a.click()
      }
      URL.revokeObjectURL(url)
    }
    img.src = url
  }

  const renderBody = () => {
    if (!effectiveDatasetId) {
      return <EmptyState title="No dataset" description="Select or upload a dataset." />
    }
    if (queryQ.isLoading) return <LoadingSkeleton rows={4} />
    if (queryQ.isError) return <ErrorState message={(queryQ.error as Error).message} onRetry={() => queryQ.refetch()} />
    if (!chartData.length) {
      return <EmptyState title="No matching rows" description="Adjust filters or date range." />
    }

    if (card.chartType === 'KPI') {
      const totalVal = chartData.reduce((s: number, r: any) => s + Number(r.m_0 ?? 0), 0)
      const cmp = queryQ.data?.comparison
      return (
        <div className="h-64 flex flex-col items-center justify-center text-center space-y-2">
          <p className="text-xs font-medium text-[#718096] uppercase tracking-wider">{card.measures[0]?.label}</p>
          <p className="text-3xl font-bold tabular-nums text-[#0095D4]">{fmtVal(totalVal)}</p>
          {cmp && cmp.delta_pct !== null && (
            <p className={`text-xs font-semibold ${cmp.delta_pct >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
              {cmp.delta_pct >= 0 ? '+' : ''}
              {cmp.delta_pct}% vs prior {effectiveDateRange} ({fmtVal(cmp.previous_value)})
            </p>
          )}
          <p className="text-[11px] text-[#718096]">
            {(queryQ.data?.filtered_row_count ?? 0).toLocaleString()} matching records
          </p>
        </div>
      )
    }

    if (card.chartType === 'TABLE') {
      const raw = queryQ.data?.rows || []
      const cols = queryQ.data?.columns || Object.keys(raw[0] || {})
      const labelFor = (c: string) => (c.startsWith('m_') ? card.measures[Number(c.slice(2))]?.label || c : c.replace(/_/g, ' '))
      return (
        <div className="overflow-x-auto max-h-72">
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
                    onClick={(e) => {
                      e.stopPropagation()
                      if (card.dimension) onCrossFilter(card.dimension, String(r[c]))
                    }}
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
    const handleLegendClick = (e: any) => {
      const key = e?.dataKey || e?.value
      if (key) setHiddenSeries((prev) => ({ ...prev, [key]: !prev[key] }))
    }

    if (card.chartType === 'BAR') {
      return (
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData.slice(0, 25)} layout="vertical" margin={{ top: 8, right: 16, left: 12, bottom: 8 }}>
              <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="rgba(148,163,184,0.2)" />
              <XAxis type="number" tick={{ fontSize: 10, fill: '#718096' }} tickFormatter={fmtVal} />
              <YAxis type="category" dataKey="label" width={100} tick={{ fontSize: 10, fill: '#718096' }} />
              <Tooltip formatter={(v: any) => fmtVal(Number(v))} />
              {card.options.showLegend && <Legend onClick={handleLegendClick} />}
              {targetNum !== null && <ReferenceLine x={targetNum} stroke="#EF4444" strokeDasharray="4 4" label="Target" />}
              {visibleSeries.map((s, idx) => (
                <Bar
                  key={s.key}
                  dataKey={s.key}
                  name={s.label}
                  fill={palette[idx % palette.length]}
                  radius={[0, 4, 4, 0]}
                  onClick={(d: any) => d?.label && card.dimension && onCrossFilter(card.dimension, d.label)}
                >
                  {card.options.showDataLabels && (
                    <LabelList dataKey={s.key} position="right" formatter={(v: any) => fmtVal(Number(v))} fontSize={10} />
                  )}
                </Bar>
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      )
    }

    if (card.chartType === 'LINE' || card.chartType === 'MULTI_LINE') {
      return (
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 8, right: 12, left: 8, bottom: 8 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.2)" />
              <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#718096' }} />
              <YAxis width={54} tick={{ fontSize: 10, fill: '#718096' }} tickFormatter={fmtVal} />
              <Tooltip formatter={(v: any) => fmtVal(Number(v))} />
              {card.options.showLegend && <Legend onClick={handleLegendClick} />}
              {targetNum !== null && <ReferenceLine y={targetNum} stroke="#EF4444" strokeDasharray="4 4" label="Target" />}
              {visibleSeries.map((s, idx) => (
                <Line
                  key={s.key}
                  type="monotone"
                  dataKey={s.key}
                  name={s.label}
                  stroke={palette[idx % palette.length]}
                  strokeWidth={2}
                  dot={{ r: 2.5 }}
                >
                  {card.options.showDataLabels && (
                    <LabelList dataKey={s.key} position="top" formatter={(v: any) => fmtVal(Number(v))} fontSize={10} />
                  )}
                </Line>
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )
    }

    if (card.chartType === 'AREA' || card.chartType === 'STACKED_AREA') {
      return (
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData} margin={{ top: 8, right: 12, left: 8, bottom: 8 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.2)" />
              <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#718096' }} />
              <YAxis width={54} tick={{ fontSize: 10, fill: '#718096' }} tickFormatter={fmtVal} />
              <Tooltip formatter={(v: any) => fmtVal(Number(v))} />
              {card.options.showLegend && <Legend onClick={handleLegendClick} />}
              {targetNum !== null && <ReferenceLine y={targetNum} stroke="#EF4444" strokeDasharray="4 4" label="Target" />}
              {visibleSeries.map((s, idx) => (
                <Area
                  key={s.key}
                  type="monotone"
                  dataKey={s.key}
                  name={s.label}
                  stackId={card.chartType === 'STACKED_AREA' ? 'stack' : undefined}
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

    if (card.chartType === 'COMBO') {
      const m0 = visibleSeries[0]
      const m1 = visibleSeries[1]
      return (
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartData.slice(0, 30)} margin={{ top: 8, right: 12, left: 8, bottom: 8 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.2)" />
              <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#718096' }} />
              <YAxis yAxisId="left" width={54} tick={{ fontSize: 10, fill: '#718096' }} tickFormatter={fmtVal} />
              <YAxis yAxisId="right" orientation="right" width={48} tick={{ fontSize: 10, fill: '#718096' }} tickFormatter={fmtVal} />
              <Tooltip formatter={(v: any) => fmtVal(Number(v))} />
              {card.options.showLegend && <Legend />}
              {m0 && <Bar yAxisId="left" dataKey={m0.key} name={m0.label} fill={palette[0]} radius={[4, 4, 0, 0]} />}
              {m1 && <Line yAxisId="right" type="monotone" dataKey={m1.key} name={m1.label} stroke={palette[1]} strokeWidth={2.5} />}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )
    }

    const isStacked = card.chartType === 'STACKED_BAR' || card.chartType === 'STACKED_100_BAR'
    return (
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData.slice(0, 30)} margin={{ top: 8, right: 12, left: 8, bottom: 8 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.2)" />
            <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#718096' }} />
            <YAxis width={54} tick={{ fontSize: 10, fill: '#718096' }} tickFormatter={fmtVal} />
            <Tooltip formatter={(v: any) => fmtVal(Number(v))} />
            {card.options.showLegend && <Legend onClick={handleLegendClick} />}
            {targetNum !== null && <ReferenceLine y={targetNum} stroke="#EF4444" strokeDasharray="4 4" label="Target" />}
            {visibleSeries.map((s, idx) => (
              <Bar
                key={s.key}
                dataKey={s.key}
                name={s.label}
                stackId={isStacked ? 'stack' : undefined}
                fill={palette[idx % palette.length]}
                radius={isStacked ? [0, 0, 0, 0] : [4, 4, 0, 0]}
                onClick={(d: any) => d?.label && card.dimension && onCrossFilter(card.dimension, d.label)}
              >
                {card.options.showDataLabels && (
                  <LabelList dataKey={s.key} position="top" formatter={(v: any) => fmtVal(Number(v))} fontSize={10} />
                )}
              </Bar>
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    )
  }

  const displayTitle =
    card.options.title.trim() ||
    `${card.measures.map((m) => m.label).join(' & ')}${card.dimension ? ` by ${card.dimension}` : ''}`

  return (
    <div
      draggable
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onClick={onSelect}
      className={`rounded-lg border bg-white dark:bg-[#101A2B] p-3.5 transition cursor-pointer ${
        fullscreen ? 'fixed inset-4 z-50 overflow-y-auto shadow-2xl' : card.colSpan === 12 ? 'col-span-12' : 'col-span-12 md:col-span-6'
      } ${
        isSelected
          ? 'border-[#0095D4] ring-2 ring-[#0095D4]/20'
          : 'border-[#E7ECF2] dark:border-white/10 hover:border-[#0095D4]/50'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2 mb-2">
        <div className="flex items-start gap-1.5 min-w-0">
          <GripVertical className="size-4 text-[#718096] mt-0.5 shrink-0 cursor-grab" />
          <div className="min-w-0">
            <h3 className="text-xs font-semibold text-[#172033] dark:text-white truncate">{displayTitle}</h3>
            <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-[#718096]">
              <span>
                {queryQ.data
                  ? `${queryQ.data.total_groups} groups · ${queryQ.data.execution_ms} ms`
                  : 'Loading...'}
              </span>
              {card.dateRangeOverride && (
                <span className="rounded bg-[#0095D4]/10 text-[#0095D4] px-1">Range: {card.dateRangeOverride}</span>
              )}
              {card.filters.length > 0 && (
                <span className="rounded bg-amber-500/10 text-amber-700 dark:text-amber-300 px-1">
                  {card.filters.length} card filter(s)
                </span>
              )}
              {!card.crossFilterEnabled && (
                <span className="rounded bg-slate-200/70 dark:bg-white/10 px-1">Cross-filter off</span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          <button type="button" onClick={() => queryQ.refetch()} title="Refresh chart" className="p-1 text-[#718096] hover:text-[#0095D4]">
            <RefreshCw className={`size-3.5 ${queryQ.isFetching ? 'animate-spin' : ''}`} />
          </button>
          <button type="button" onClick={onDuplicate} title="Duplicate chart" className="p-1 text-[#718096] hover:text-[#0095D4]">
            <Copy className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={onToggleSize}
            title={card.colSpan === 12 ? 'Half width' : 'Full width'}
            className="p-1 text-[#718096] hover:text-[#0095D4] hidden md:inline-flex"
          >
            <LayoutGrid className="size-3.5" />
          </button>
          <button type="button" onClick={onAddToDashboard} title="Add to Dashboard" className="px-1.5 py-0.5 rounded border border-[#E7ECF2] dark:border-white/10 text-[10px] font-medium text-[#0095D4] hover:border-[#0095D4]">
            +Dashboard
          </button>
          <button type="button" onClick={exportCsv} title="Export CSV" className="p-1 text-[#718096] hover:text-[#172033]">
            <Download className="size-3.5" />
          </button>
          <button type="button" onClick={exportPng} title="Export PNG" className="p-1 text-[#718096] hover:text-[#172033]">
            <ImageIcon className="size-3.5" />
          </button>
          <button type="button" onClick={() => setFullscreen((f) => !f)} title="Fullscreen" className="p-1 text-[#718096] hover:text-[#172033]">
            {fullscreen ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
          </button>
          {canDelete && (
            <button type="button" onClick={onDelete} title="Delete chart" className="p-1 text-[#718096] hover:text-rose-600">
              <Trash2 className="size-3.5" />
            </button>
          )}
        </div>
      </div>

      <div ref={svgWrapRef}>{renderBody()}</div>
    </div>
  )
}
