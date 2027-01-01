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
  PieChart,
  Pie,
  Cell,
  Treemap,
  ScatterChart,
  Scatter,
  ZAxis,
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
  KENYA_REGION_COORDS,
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
  histogramBins?: number
  scatterGroupLevel?: string
  gaugeTarget?: number
  funnelStages?: string[]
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
  onConfigure,
  onCrossFilter,
  onDragStart,
  onDragOver,
  onDrop,
  onSqlGenerated,
  showAddToDashboard = true,
  draggableCard = true,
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
  onDuplicate?: () => void
  onDelete: () => void
  onToggleSize: () => void
  onAddToDashboard?: () => void
  onConfigure?: () => void
  onCrossFilter: (column: string, value: string) => void
  onDragStart?: () => void
  onDragOver?: (e: React.DragEvent) => void
  onDrop?: () => void
  onSqlGenerated?: (sql: string) => void
  showAddToDashboard?: boolean
  draggableCard?: boolean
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
    const queryMode =
      card.chartType === 'HISTOGRAM'
        ? 'histogram'
        : card.chartType === 'BOX_PLOT'
          ? 'boxplot'
          : card.chartType === 'SCATTER' || card.chartType === 'BUBBLE'
            ? 'scatter'
            : card.chartType === 'PIVOT'
              ? 'pivot'
              : 'standard'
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
      limit: queryMode === 'scatter' ? 300 : 200,
      query_mode: queryMode,
      bins: card.histogramBins ?? 10,
      group_level: queryMode === 'scatter' ? (card.scatterGroupLevel || 'row') : null,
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
    card.histogramBins,
    card.scatterGroupLevel,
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
        sampled?: boolean
        sample_limit?: number
        pivot?: {
          row_dim: string
          col_dim: string
          row_keys: string[]
          col_keys: string[]
          cells: Record<string, Record<string, Record<string, number>>>
          row_totals: Record<string, Record<string, number>>
          col_totals: Record<string, Record<string, number>>
          grand_total: Record<string, number>
        } | null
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
  const primaryFieldText = `${card.measures[0]?.field || ''} ${card.measures[0]?.label || ''}`.toLowerCase()
  const detectedCurrency = primaryFieldText.includes('kes') || primaryFieldText.includes('ksh')
    ? 'KES'
    : primaryFieldText.includes('usd')
      ? 'USD'
      : ''
  const effectiveFmt: NumberFormatMode =
    card.chartType === 'STACKED_100_BAR'
      ? 'PCT'
      : card.options.numberFormat === 'AUTO' && detectedCurrency === 'KES' && card.chartType === 'KPI'
        ? 'KES'
        : card.options.numberFormat
  const fmtVal = (v: number) => formatChartValue(v, effectiveFmt, detectedCurrency || 'KES')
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
    if (!chartData.length || (queryQ.data && queryQ.data.filtered_row_count === 0)) {
      return <EmptyState title="No data for this period" description="Adjust filters or date range." />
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

    if (card.chartType === 'PIE' || card.chartType === 'DONUT') {
      const pieData = chartData.slice(0, 12).map((d: any) => ({
        name: String(d.label ?? '—'),
        value: Math.max(0, Number(d.m_0 ?? 0)),
      }))
      const totalSum = pieData.reduce((s, d) => s + d.value, 0)
      return (
        <div className="h-64 relative">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={pieData}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="50%"
                innerRadius={card.chartType === 'DONUT' ? 52 : 0}
                outerRadius={88}
                paddingAngle={card.chartType === 'DONUT' ? 2 : 0}
                onClick={(d: any) => d?.name && card.dimension && onCrossFilter(card.dimension, String(d.name))}
              >
                {pieData.map((_, idx) => (
                  <Cell key={idx} fill={palette[idx % palette.length]} />
                ))}
              </Pie>
              <Tooltip formatter={(v: any) => `${fmtVal(Number(v))} (${totalSum > 0 ? ((Number(v) / totalSum) * 100).toFixed(1) : 0}%)`} />
              {card.options.showLegend && <Legend />}
            </PieChart>
          </ResponsiveContainer>
          {card.chartType === 'DONUT' && (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-[10px] text-[#718096]">Total</span>
              <span className="text-sm font-bold text-[#172033] dark:text-white tabular-nums">{fmtVal(totalSum)}</span>
            </div>
          )}
        </div>
      )
    }

    if (card.chartType === 'TREEMAP') {
      const treeData = chartData.slice(0, 20).map((d: any, idx: number) => ({
        name: String(d.label ?? '—'),
        size: Math.max(0.01, Math.abs(Number(d.m_0 ?? 0))),
        fill: palette[idx % palette.length],
      }))
      return (
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <Treemap
              data={treeData}
              dataKey="size"
              nameKey="name"
              stroke="#ffffff"
              fill={palette[0]}
              onClick={(d: any) => d?.name && card.dimension && onCrossFilter(card.dimension, String(d.name))}
            >
              <Tooltip formatter={(v: any) => fmtVal(Number(v))} />
            </Treemap>
          </ResponsiveContainer>
        </div>
      )
    }

    if (card.chartType === 'HISTOGRAM') {
      const rawRows = queryQ.data?.rows || []
      return (
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={rawRows} margin={{ top: 8, right: 12, left: 8, bottom: 20 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.2)" />
              <XAxis dataKey="bin_label" tick={{ fontSize: 9, fill: '#718096' }} interval={0} angle={-18} textAnchor="end" height={42} />
              <YAxis width={44} tick={{ fontSize: 10, fill: '#718096' }} />
              <Tooltip formatter={(v: any) => [`${v} records`, 'Count']} />
              <Bar dataKey="count" name="Frequency" fill={palette[0]} radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )
    }

    if (card.chartType === 'BOX_PLOT') {
      const rawRows = (queryQ.data?.rows || []).slice(0, 12)
      const dimKey = card.dimension || 'group'
      const gMin = Math.min(...rawRows.map((r: any) => Number(r.min ?? 0)))
      const gMax = Math.max(...rawRows.map((r: any) => Number(r.max ?? 1)))
      const span = gMax - gMin || 1
      const w = 520
      const h = 230
      const padL = 44
      const padR = 16
      const padT = 16
      const padB = 34
      const plotW = w - padL - padR
      const plotH = h - padT - padB
      const toY = (v: number) => padT + plotH - ((v - gMin) / span) * plotH
      const step = plotW / Math.max(1, rawRows.length)

      return (
        <div className="h-64">
          <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-full">
            {[0, 0.25, 0.5, 0.75, 1].map((t) => {
              const val = gMin + t * span
              const y = toY(val)
              return (
                <g key={t}>
                  <line x1={padL} x2={w - padR} y1={y} y2={y} stroke="rgba(148,163,184,0.2)" strokeDasharray="3 3" />
                  <text x={padL - 4} y={y + 3} textAnchor="end" fontSize="9" fill="#718096">
                    {formatChartValue(val, 'COMPACT')}
                  </text>
                </g>
              )
            })}
            {rawRows.map((r: any, idx: number) => {
              const cx = padL + step * idx + step / 2
              const boxW = Math.min(28, step * 0.5)
              const yWhiskLo = toY(Number(r.whisker_low ?? r.min ?? 0))
              const yWhiskHi = toY(Number(r.whisker_high ?? r.max ?? 0))
              const yQ1 = toY(Number(r.q1 ?? 0))
              const yMed = toY(Number(r.median ?? 0))
              const yQ3 = toY(Number(r.q3 ?? 0))
              const color = palette[idx % palette.length]
              const outliers: number[] = Array.isArray(r.outliers) ? r.outliers : []
              return (
                <g key={idx}>
                  <title>{`${r[dimKey] ?? 'All'}: min=${fmtVal(r.min)}, Q1=${fmtVal(r.q1)}, med=${fmtVal(r.median)}, Q3=${fmtVal(r.q3)}, max=${fmtVal(r.max)} (${r.outlier_count ?? 0} outliers)`}</title>
                  <line x1={cx} x2={cx} y1={yWhiskHi} y2={yWhiskLo} stroke={color} strokeWidth={1.5} />
                  <line x1={cx - boxW / 3} x2={cx + boxW / 3} y1={yWhiskHi} y2={yWhiskHi} stroke={color} strokeWidth={1.5} />
                  <line x1={cx - boxW / 3} x2={cx + boxW / 3} y1={yWhiskLo} y2={yWhiskLo} stroke={color} strokeWidth={1.5} />
                  <rect
                    x={cx - boxW / 2}
                    y={Math.min(yQ3, yQ1)}
                    width={boxW}
                    height={Math.max(2, Math.abs(yQ1 - yQ3))}
                    fill={color}
                    fillOpacity={0.25}
                    stroke={color}
                    strokeWidth={1.5}
                    rx={2}
                  />
                  <line x1={cx - boxW / 2} x2={cx + boxW / 2} y1={yMed} y2={yMed} stroke="#172033" strokeWidth={2} />
                  {outliers.map((ov, oIdx) => (
                    <circle key={oIdx} cx={cx} cy={toY(ov)} r={2.2} fill="#EF4444" opacity={0.8} />
                  ))}
                  <text x={cx} y={h - 10} textAnchor="middle" fontSize="9" fill="#718096">
                    {String(r[dimKey] ?? 'All').slice(0, 10)}
                  </text>
                </g>
              )
            })}
          </svg>
        </div>
      )
    }

    if (card.chartType === 'SCATTER' || card.chartType === 'BUBBLE') {
      const rawRows = (queryQ.data?.rows || []).map((r: any, i: number) => ({
        x: Number(r.m_0 ?? 0),
        y: Number(r.m_1 ?? 0),
        z: card.chartType === 'BUBBLE' ? Math.max(1, Number(r.m_2 ?? 1)) : 60,
        label: String(r[card.scatterGroupLevel || card.dimension || '_row'] ?? `Point ${i + 1}`),
      }))
      return (
        <div className="space-y-1">
          {queryQ.data?.sampled && (
            <div className="text-[10px] text-amber-600 dark:text-amber-400">
              Showing {rawRows.length} sampled points of {queryQ.data.total_groups.toLocaleString()} total records
            </div>
          )}
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 10, right: 16, left: 8, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis type="number" dataKey="x" name={card.measures[0]?.label || 'X'} tick={{ fontSize: 10, fill: '#718096' }} tickFormatter={fmtVal} />
                <YAxis type="number" dataKey="y" name={card.measures[1]?.label || 'Y'} width={54} tick={{ fontSize: 10, fill: '#718096' }} tickFormatter={fmtVal} />
                {card.chartType === 'BUBBLE' && <ZAxis type="number" dataKey="z" range={[40, 420]} name={card.measures[2]?.label || 'Size'} />}
                <Tooltip cursor={{ strokeDasharray: '3 3' }} formatter={(v: any) => fmtVal(Number(v))} />
                <Scatter name={card.scatterGroupLevel || 'Records'} data={rawRows} fill={palette[0]} fillOpacity={0.75} />
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </div>
      )
    }

    if (card.chartType === 'HEATMAP') {
      const rawRows = queryQ.data?.rows || []
      const rowKeys = Array.from(new Set(rawRows.map((r: any) => String(r[card.dimension] ?? '—')))).slice(0, 14)
      const colKeys = Array.from(new Set(rawRows.map((r: any) => String(r[card.breakdownDim] ?? '—')))).slice(0, 10)
      const lookup = new Map<string, number>()
      let maxV = 0
      for (const r of rawRows) {
        const k = `${String(r[card.dimension] ?? '—')}::${String(r[card.breakdownDim] ?? '—')}`
        const v = Number(r.m_0 ?? 0)
        lookup.set(k, v)
        if (v > maxV) maxV = v
      }
      return (
        <div className="overflow-x-auto max-h-64">
          <table className="w-full text-[11px] border-collapse">
            <thead>
              <tr>
                <th className="p-1.5 text-left text-[#718096] border-b border-[#E7ECF2] dark:border-white/10">
                  {card.dimension} \ {card.breakdownDim}
                </th>
                {colKeys.map((ck) => (
                  <th key={ck} className="p-1.5 text-right text-[#718096] border-b border-[#E7ECF2] dark:border-white/10">
                    {ck}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rowKeys.map((rk) => (
                <tr key={rk}>
                  <td className="p-1.5 font-medium text-[#172033] dark:text-white border-b border-[#E7ECF2]/60 dark:border-white/5">
                    {rk}
                  </td>
                  {colKeys.map((ck) => {
                    const val = lookup.get(`${rk}::${ck}`) ?? 0
                    const intensity = maxV > 0 ? Math.max(0.06, val / maxV) : 0
                    return (
                      <td
                        key={ck}
                        onClick={(e) => {
                          e.stopPropagation()
                          onCrossFilter(card.dimension, rk)
                        }}
                        style={{ backgroundColor: `rgba(0, 149, 212, ${intensity.toFixed(2)})` }}
                        className={`p-1.5 text-right tabular-nums border border-white/40 dark:border-[#0B1220]/40 ${
                          intensity > 0.55 ? 'text-white font-semibold' : 'text-[#172033] dark:text-white'
                        }`}
                      >
                        {fmtVal(val)}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
    }

    if (card.chartType === 'PIVOT') {
      const piv = queryQ.data?.pivot
      if (!piv) {
        return <EmptyState title="Pivot requires 2 dimensions" description="Select a Dimension and Breakdown dimension." />
      }
      const primaryAlias = 'm_0'
      return (
        <div className="overflow-x-auto max-h-72">
          <table className="w-full text-[11px] border-collapse">
            <thead>
              <tr className="bg-[#F7F9FC] dark:bg-white/5">
                <th className="p-1.5 text-left font-semibold text-[#172033] dark:text-white border-b border-[#E7ECF2] dark:border-white/10">
                  {piv.row_dim} \ {piv.col_dim}
                </th>
                {piv.col_keys.map((ck) => (
                  <th key={ck} className="p-1.5 text-right font-semibold text-[#718096] border-b border-[#E7ECF2] dark:border-white/10">
                    {ck}
                  </th>
                ))}
                <th className="p-1.5 text-right font-bold text-[#0095D4] border-b border-[#E7ECF2] dark:border-white/10">
                  Subtotal
                </th>
              </tr>
            </thead>
            <tbody>
              {piv.row_keys.map((rk) => (
                <tr key={rk} className="hover:bg-[#F7F9FC]/60 dark:hover:bg-white/5">
                  <td className="p-1.5 font-medium text-[#172033] dark:text-white border-b border-[#E7ECF2]/60 dark:border-white/5">
                    {rk}
                  </td>
                  {piv.col_keys.map((ck) => {
                    const cellVal = piv.cells[rk]?.[ck]?.[primaryAlias]
                    return (
                      <td key={ck} className="p-1.5 text-right tabular-nums text-[#172033] dark:text-white border-b border-[#E7ECF2]/60 dark:border-white/5">
                        {cellVal !== undefined ? fmtVal(Number(cellVal)) : '—'}
                      </td>
                    )
                  })}
                  <td className="p-1.5 text-right font-semibold tabular-nums text-[#0095D4] border-b border-[#E7ECF2]/60 dark:border-white/5">
                    {fmtVal(Number(piv.row_totals[rk]?.[primaryAlias] ?? 0))}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-[#F7F9FC] dark:bg-white/5 font-bold">
                <td className="p-1.5 text-[#172033] dark:text-white">Grand Total</td>
                {piv.col_keys.map((ck) => (
                  <td key={ck} className="p-1.5 text-right tabular-nums text-[#172033] dark:text-white">
                    {fmtVal(Number(piv.col_totals[ck]?.[primaryAlias] ?? 0))}
                  </td>
                ))}
                <td className="p-1.5 text-right tabular-nums text-[#0095D4]">
                  {fmtVal(Number(piv.grand_total?.[primaryAlias] ?? 0))}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )
    }

    if (card.chartType === 'GAUGE' || card.chartType === 'BULLET') {
      const actual = chartData.reduce((s: number, r: any) => s + Number(r.m_0 ?? 0), 0)
      const target = card.gaugeTarget && card.gaugeTarget > 0 ? card.gaugeTarget : Math.max(1, actual * 1.2)
      const pct = Math.min(150, Math.round((actual / target) * 1000) / 10)
      if (card.chartType === 'GAUGE') {
        const clamped = Math.min(1, Math.max(0, actual / target))
        const r = 74
        const circ = Math.PI * r
        const dash = circ * clamped
        return (
          <div className="h-64 flex flex-col items-center justify-center">
            <svg viewBox="0 0 200 120" className="w-56 h-36">
              <path d="M 26 100 A 74 74 0 0 1 174 100" fill="none" stroke="rgba(148,163,184,0.25)" strokeWidth="14" strokeLinecap="round" />
              <path
                d="M 26 100 A 74 74 0 0 1 174 100"
                fill="none"
                stroke={pct >= 100 ? '#10B981' : palette[0]}
                strokeWidth="14"
                strokeLinecap="round"
                strokeDasharray={`${dash} ${circ}`}
              />
              <text x="100" y="84" textAnchor="middle" fontSize="18" fontWeight="700" fill="currentColor">
                {pct}%
              </text>
              <text x="100" y="102" textAnchor="middle" fontSize="10" fill="#718096">
                {fmtVal(actual)} / {fmtVal(target)}
              </text>
            </svg>
            <p className="text-[11px] text-[#718096]">
              Target: <strong className="text-[#172033] dark:text-white">{fmtVal(target)}</strong>
            </p>
          </div>
        )
      }
      // Bullet chart
      const maxScale = Math.max(target * 1.25, actual * 1.1, 1)
      const actualPct = Math.min(100, (actual / maxScale) * 100)
      const targetPct = Math.min(100, (target / maxScale) * 100)
      return (
        <div className="h-64 flex flex-col justify-center px-4 space-y-4">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[#172033] dark:text-white">{card.measures[0]?.label}</span>
            <span className="tabular-nums font-bold text-[#0095D4]">
              {fmtVal(actual)} <span className="text-[#718096] font-normal">/ Target {fmtVal(target)} ({pct}%)</span>
            </span>
          </div>
          <div className="relative h-8 rounded bg-slate-200/70 dark:bg-white/10 overflow-hidden">
            <div className="absolute inset-y-0 left-0 bg-slate-300/60 dark:bg-white/15" style={{ width: '60%' }} />
            <div className="absolute inset-y-0 left-0 bg-slate-300/35 dark:bg-white/10" style={{ width: '85%' }} />
            <div
              className="absolute top-2 bottom-2 left-0 rounded-r transition-all"
              style={{ width: `${actualPct}%`, backgroundColor: pct >= 100 ? '#10B981' : palette[0] }}
            />
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-rose-600"
              style={{ left: `${targetPct}%` }}
              title={`Target: ${fmtVal(target)}`}
            />
          </div>
          <div className="flex justify-between text-[10px] text-[#718096]">
            <span>0</span>
            <span>60% Band</span>
            <span>85% Band</span>
            <span>{fmtVal(maxScale)}</span>
          </div>
        </div>
      )
    }

    if (card.chartType === 'FUNNEL') {
      const byName = new Map(chartData.map((d: any) => [String(d.label), Number(d.m_0 ?? 0)]))
      const orderedLabels =
        card.funnelStages && card.funnelStages.length > 0
          ? card.funnelStages.filter((s) => byName.has(s)).concat(chartData.map((d: any) => String(d.label)).filter((l) => !card.funnelStages!.includes(l)))
          : chartData.map((d: any) => String(d.label))
      const stages = orderedLabels.slice(0, 10).map((lbl) => ({ label: lbl, value: byName.get(lbl) ?? 0 }))
      const topVal = Math.max(1, stages[0]?.value ?? 1)
      return (
        <div className="space-y-2 py-2 max-h-64 overflow-y-auto">
          {stages.map((st, idx) => {
            const widthPct = Math.max(8, Math.round((st.value / topVal) * 100))
            const prevVal = idx > 0 ? stages[idx - 1].value : st.value
            const stepConv = idx > 0 && prevVal > 0 ? ((st.value / prevVal) * 100).toFixed(1) : '100.0'
            return (
              <div
                key={st.label}
                onClick={(e) => {
                  e.stopPropagation()
                  if (card.dimension) onCrossFilter(card.dimension, st.label)
                }}
                className="flex items-center gap-3 text-xs cursor-pointer"
              >
                <div className="w-28 truncate font-medium text-[#172033] dark:text-white">{st.label}</div>
                <div className="flex-1 bg-[#F7F9FC] dark:bg-white/5 rounded h-6 overflow-hidden flex items-center">
                  <div
                    className="h-full rounded flex items-center px-2 text-[10px] font-semibold text-white transition-all"
                    style={{ width: `${widthPct}%`, backgroundColor: palette[idx % palette.length] }}
                  >
                    {fmtVal(st.value)}
                  </div>
                </div>
                <div className="w-14 text-right tabular-nums text-[11px] text-[#718096]">{stepConv}%</div>
              </div>
            )
          })}
        </div>
      )
    }

    if (card.chartType === 'WATERFALL') {
      const items = chartData.slice(0, 14)
      let running = 0
      const wfData: Array<{ label: string; base: number; delta: number; fill: string; displayVal: number }> = []
      for (const d of items) {
        const val = Number(d.m_0 ?? 0)
        const start = running
        running += val
        wfData.push({
          label: String(d.label),
          base: val >= 0 ? start : running,
          delta: Math.abs(val),
          fill: val >= 0 ? '#10B981' : '#EF4444',
          displayVal: val,
        })
      }
      wfData.push({
        label: 'Total',
        base: 0,
        delta: Math.abs(running),
        fill: palette[0],
        displayVal: running,
      })
      return (
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={wfData} margin={{ top: 8, right: 12, left: 8, bottom: 8 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.2)" />
              <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#718096' }} />
              <YAxis width={54} tick={{ fontSize: 10, fill: '#718096' }} tickFormatter={fmtVal} />
              <Tooltip
                formatter={(_v: any, _n: any, props: any) => [fmtVal(Number(props?.payload?.displayVal ?? 0)), 'Change / Total']}
              />
              <Bar dataKey="base" stackId="wf" fill="transparent" />
              <Bar dataKey="delta" stackId="wf" radius={[3, 3, 0, 0]}>
                {wfData.map((entry, idx) => (
                  <Cell key={idx} fill={entry.fill} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )
    }

    if (card.chartType === 'KENYA_MAP') {
      // Project Kenya bounds: lat [-4.7, 5.0], lng [33.9, 41.9]
      const minLat = -4.8
      const maxLat = 5.1
      const minLng = 33.8
      const maxLng = 42.0
      const w = 360
      const h = 250
      const proj = (lat: number, lng: number) => ({
        x: ((lng - minLng) / (maxLng - minLng)) * (w - 40) + 20,
        y: (1 - (lat - minLat) / (maxLat - minLat)) * (h - 30) + 15,
      })
      const mapped: Array<{ name: string; value: number; x: number; y: number }> = []
      const unmapped: Array<{ name: string; value: number }> = []
      for (const d of chartData) {
        const name = String(d.label ?? '')
        const val = Number(d.m_0 ?? 0)
        const coord = KENYA_REGION_COORDS[name.trim().toLowerCase()]
        if (coord) {
          const pt = proj(coord.lat, coord.lng)
          mapped.push({ name, value: val, x: pt.x, y: pt.y })
        } else {
          unmapped.push({ name, value: val })
        }
      }
      const maxVal = Math.max(1, ...mapped.map((m) => Math.abs(m.value)))
      return (
        <div className="space-y-2">
          <div className="h-56 flex items-center justify-center bg-[#F7F9FC] dark:bg-[#0B1220] rounded-md border border-[#E7ECF2] dark:border-white/10">
            <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-full max-w-[420px]">
              {/* Stylized Kenya outline */}
              <polygon
                points="65,40 135,28 245,42 305,65 295,120 335,175 265,232 215,210 155,192 82,165 48,110"
                fill="rgba(0, 149, 212, 0.08)"
                stroke="rgba(0, 149, 212, 0.35)"
                strokeWidth="1.5"
              />
              {mapped.map((m, idx) => {
                const radius = 6 + Math.sqrt(Math.abs(m.value) / maxVal) * 18
                return (
                  <g
                    key={m.name}
                    className="cursor-pointer"
                    onClick={(e) => {
                      e.stopPropagation()
                      if (card.dimension) onCrossFilter(card.dimension, m.name)
                    }}
                  >
                    <title>{`${m.name}: ${fmtVal(m.value)}`}</title>
                    <circle
                      cx={m.x}
                      cy={m.y}
                      r={radius}
                      fill={palette[idx % palette.length]}
                      fillOpacity={0.68}
                      stroke="#ffffff"
                      strokeWidth={1.5}
                    />
                    <text x={m.x} y={m.y - radius - 3} textAnchor="middle" fontSize="9" fontWeight="600" fill="currentColor">
                      {m.name}
                    </text>
                  </g>
                )
              })}
            </svg>
          </div>
          {unmapped.length > 0 && (
            <div className="text-[10px] text-amber-600 dark:text-amber-400">
              Unmapped regions (no coordinates): {unmapped.map((u) => `${u.name} (${fmtVal(u.value)})`).join(', ')}
            </div>
          )}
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

  const isSingleVal = card.chartType === 'KPI' || card.chartType === 'GAUGE' || card.chartType === 'BULLET'
  const rawTitle = card.options.title.trim()
  const displayTitle = isSingleVal
    ? (rawTitle ? rawTitle.replace(/\s+by\s+.+$/i, '') : card.measures.map((m) => m.label).join(' & '))
    : rawTitle || `${card.measures.map((m) => m.label).join(' & ')}${card.dimension ? ` by ${card.dimension}` : ''}`

  return (
    <div
      draggable={draggableCard}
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
          {onDuplicate && (
            <button type="button" onClick={onDuplicate} title="Duplicate chart" className="p-1 text-[#718096] hover:text-[#0095D4]">
              <Copy className="size-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onToggleSize}
            title={card.colSpan === 12 ? 'Half width' : 'Full width'}
            className="p-1 text-[#718096] hover:text-[#0095D4] hidden md:inline-flex"
          >
            <LayoutGrid className="size-3.5" />
          </button>
          {showAddToDashboard && onAddToDashboard && (
            <button type="button" onClick={onAddToDashboard} title="Add to Dashboard" className="px-1.5 py-0.5 rounded border border-[#E7ECF2] dark:border-white/10 text-[10px] font-medium text-[#0095D4] hover:border-[#0095D4]">
              +Dashboard
            </button>
          )}
          {onConfigure && (
            <button type="button" onClick={onConfigure} title="Configure widget" className="px-1.5 py-0.5 rounded border border-[#E7ECF2] dark:border-white/10 text-[10px] font-medium text-[#718096] hover:text-[#0095D4]">
              Configure
            </button>
          )}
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
