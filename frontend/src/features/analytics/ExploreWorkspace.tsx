import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Search,
  Database,
  Layers,
  Hash,
  Plus,
  X,
  Save,
  SlidersHorizontal,
  Sparkles,
  FolderOpen,
  LayoutDashboard,
  ArrowUp,
  ArrowDown,
} from 'lucide-react'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'
import {
  DateRangePicker,
  SaveDialog,
  type DateRangePreset,
} from '@/components/analytics/AnalyticsUI'
import {
  CHART_PALETTES,
  suggestDefaultChart,
  type ChartDefinition,
  type NumberFormatMode,
} from './chartRegistry'
import { VisualChartPicker } from './VisualChartPicker'
import {
  ExploreChartCard,
  type ChartFilterItem,
  type ExploreChartConfig,
} from './ExploreChartCard'

function cleanMeasureLabel(displayName: string, agg: string): string {
  const aggLabel = agg === 'distinct_count' ? 'Distinct' : agg.toUpperCase()
  const base = displayName.trim()
  if (agg === 'sum' && /^total\b/i.test(base)) return base
  if (agg === 'avg' && /^(average|avg)\b/i.test(base)) return base
  return `${base} (${aggLabel})`
}

function makeDefaultCard(
  id: string,
  datasetId: string,
  dimension: string,
  measure: { field: string; agg: string; label: string }
): ExploreChartConfig {
  return {
    id,
    datasetId,
    chartType: dimension ? 'COLUMN' : 'KPI',
    dimension,
    breakdownDim: '',
    measures: [measure],
    dateGrain: 'month',
    dateRangeOverride: '',
    topN: 0,
    includeOther: false,
    sortOrder: 'DESC',
    filters: [],
    crossFilterEnabled: true,
    colSpan: 6,
    options: {
      title: '',
      xAxisLabel: '',
      yAxisLabel: '',
      showLegend: true,
      showDataLabels: false,
      paletteName: 'Aqivo Cyan',
      numberFormat: 'AUTO',
      targetLine: '',
    },
  }
}

export default function ExploreWorkspace() {
  const qc = useQueryClient()
  const toast = useToast()

  const [fieldSearch, setFieldSearch] = useState('')
  const [globalDateRange, setGlobalDateRange] = useState<DateRangePreset>('ALL')
  const [globalFilters, setGlobalFilters] = useState<ChartFilterItem[]>([])
  const [crossFilters, setCrossFilters] = useState<Array<{ column: string; value: string }>>([])
  const [gFilterCol, setGFilterCol] = useState('')
  const [gFilterOp, setGFilterOp] = useState('eq')
  const [gFilterVal, setGFilterVal] = useState('')

  const [cards, setCards] = useState<ExploreChartConfig[]>([
    makeDefaultCard('chart-1', '', '', { field: '*', agg: 'count', label: 'Record Count' }),
  ])
  const [selectedCardId, setSelectedCardId] = useState<string>('chart-1')
  const [dragCardId, setDragCardId] = useState<string | null>(null)
  const [selectedSql, setSelectedSql] = useState<string>('')
  const [optionsOpen, setOptionsOpen] = useState(false)
  const [saveOpen, setSaveOpen] = useState(false)
  const [dashModalOpen, setDashModalOpen] = useState(false)
  const [dashTargetMode, setDashTargetMode] = useState<'single' | 'canvas'>('single')
  const [selectedDashId, setSelectedDashId] = useState<string>('')
  const [newDashName, setNewDashName] = useState<string>('')

  const [cFilterCol, setCFilterCol] = useState('')
  const [cFilterOp, setCFilterOp] = useState('eq')
  const [cFilterVal, setCFilterVal] = useState('')
  const [promptChartDef, setPromptChartDef] = useState<ChartDefinition | null>(null)
  const [promptDim, setPromptDim] = useState('')
  const [promptBreakdown, setPromptBreakdown] = useState('')
  const [promptMeasures, setPromptMeasures] = useState<Array<{ field: string; agg: string; label: string }>>([])
  const [newFunnelStage, setNewFunnelStage] = useState('')

  const dsQ = useQuery({ queryKey: ['bi-datasets'], queryFn: () => api.get<{ items: any[] }>('/analytics-bi/datasets') })
  const savedQ = useQuery({ queryKey: ['bi-saved-queries'], queryFn: () => api.get<{ items: any[] }>('/analytics-bi/queries') })
  const dashesQ = useQuery({ queryKey: ['bi-dashboards'], queryFn: () => api.get<{ items: any[] }>('/analytics-bi/dashboards') })

  const defaultDatasetId = dsQ.data?.items?.[0]?.id || ''
  const selectedCard = useMemo(
    () => cards.find((c) => c.id === selectedCardId) || cards[0],
    [cards, selectedCardId]
  )
  const activeDatasetId = selectedCard?.datasetId || defaultDatasetId

  const fieldsQ = useQuery({
    queryKey: ['field-registry', 'explore', activeDatasetId],
    queryFn: () =>
      api.get<{ items: any[] }>('/analytics-bi/fields', activeDatasetId ? { dataset_id: activeDatasetId } : undefined),
    enabled: Boolean(activeDatasetId),
  })

  const allFields = useMemo(() => fieldsQ.data?.items || [], [fieldsQ.data?.items])
  const activeDimensions = useMemo(
    () =>
      allFields
        .filter((f: any) => f.role === 'dimension' || f.role === 'date' || f.role === 'identifier')
        .map((f: any) => ({
          key: f.name as string,
          label: (f.display_name || f.name) as string,
          type: f.data_type as string,
          role: f.role as string,
          semantic: (f.semantic_type || '') as string,
        })),
    [allFields]
  )

  const activeMeasureFields = useMemo(
    () =>
      allFields
        .filter((f: any) => f.role === 'measure')
        .map((f: any) => ({
          key: f.name as string,
          label: (f.display_name || f.name) as string,
          defaultAgg: (f.default_aggregation || 'sum') as string,
          allowedAggs: (f.allowed_aggregations || ['sum', 'avg', 'count', 'distinct_count', 'min', 'max']) as string[],
        })),
    [allFields]
  )

  const defaultDim = activeDimensions.find((d) => d.key === 'category')?.key || activeDimensions[0]?.key || ''
  const defaultMeasure = useMemo(() => {
    const pref = ['recognized_revenue', 'net_order_value', 'gross_sales', 'gross_sales_kes', 'gross_profit'].find((k) =>
      activeMeasureFields.some((f) => f.key === k)
    )
    const first = activeMeasureFields.find((f) => f.key === pref) || activeMeasureFields[0]
    return first
      ? { field: first.key, agg: first.defaultAgg, label: cleanMeasureLabel(first.label, first.defaultAgg) }
      : { field: '*', agg: 'count', label: 'Record Count' }
  }, [activeMeasureFields])

  // Resolve effective dimension/measure for each card when newly initialized
  const resolvedCards = useMemo(
    () =>
      cards.map((c) => {
        const dim = c.dimension === '__NONE__' ? '' : c.dimension || defaultDim
        const meas =
          c.measures.length === 1 && c.measures[0].field === '*' && defaultMeasure.field !== '*' && c.id === 'chart-1'
            ? [defaultMeasure]
            : c.measures
        return { ...c, dimension: dim, measures: meas }
      }),
    [cards, defaultDim, defaultMeasure]
  )

  const activeCard = useMemo(
    () => resolvedCards.find((c) => c.id === selectedCardId) || resolvedCards[0],
    [resolvedCards, selectedCardId]
  )

  const updateSelectedCard = (updater: (c: ExploreChartConfig) => ExploreChartConfig) => {
    setCards((prev) =>
      prev.map((c) => {
        if (c.id !== activeCard.id) return c
        return updater({ ...activeCard, ...c, dimension: c.dimension || activeCard.dimension, measures: activeCard.measures })
      })
    )
  }

  const dimObj = activeDimensions.find((d) => d.key === activeCard?.dimension)
  const hasDateDim = Boolean(dimObj?.role === 'date' || dimObj?.type === 'date' || dimObj?.type === 'datetime')
  const hasGeoDim = activeDimensions.some(
    (d) => (d.key === activeCard?.dimension || d.key === activeCard?.breakdownDim) && d.semantic.includes('geographic')
  )
  const selectionContext = {
    dimCount: (activeCard?.dimension ? 1 : 0) + (activeCard?.breakdownDim ? 1 : 0),
    measureCount: activeCard?.measures.length || 1,
    hasDateDim,
    hasGeoDim,
  }

  const addChart = () => {
    const id = `chart-${Date.now().toString(36)}`
    const next = makeDefaultCard(id, activeDatasetId, defaultDim, defaultMeasure)
    setCards((prev) => [...prev, next])
    setSelectedCardId(id)
  }

  const duplicateCard = (card: ExploreChartConfig) => {
    const id = `chart-${Date.now().toString(36)}`
    setCards((prev) => [...prev, { ...card, id, options: { ...card.options, title: card.options.title ? `${card.options.title} (Copy)` : '' } }])
    setSelectedCardId(id)
  }

  const deleteCard = (id: string) => {
    setCards((prev) => {
      const next = prev.filter((c) => c.id !== id)
      if (selectedCardId === id && next[0]) setSelectedCardId(next[0].id)
      return next
    })
  }

  const handleDropCard = (targetId: string) => {
    if (!dragCardId || dragCardId === targetId) return
    setCards((prev) => {
      const fromIdx = prev.findIndex((c) => c.id === dragCardId)
      const toIdx = prev.findIndex((c) => c.id === targetId)
      if (fromIdx < 0 || toIdx < 0) return prev
      const copy = [...prev]
      const [moved] = copy.splice(fromIdx, 1)
      copy.splice(toIdx, 0, moved)
      return copy
    })
    setDragCardId(null)
  }

  const toggleCrossFilter = (column: string, value: string) => {
    setCrossFilters((prev) => {
      const exists = prev.some((f) => f.column === column && f.value === value)
      if (exists) return prev.filter((f) => !(f.column === column && f.value === value))
      return [...prev.filter((f) => f.column !== column), { column, value }]
    })
  }

  const saveCanvasMut = useMutation({
    mutationFn: (name: string) =>
      api.post('/analytics-bi/explorations', {
        name,
        dataset_id: activeDatasetId || null,
        sql_text: selectedSql || `SELECT ${activeCard.dimension || '1'}, COUNT(*) FROM tenant_records`,
        parameters: {
          canvas_version: 2,
          dateRange: globalDateRange,
          globalFilters,
          charts: resolvedCards,
        },
      }),
    onSuccess: () => {
      toast.ok('Explore canvas saved')
      setSaveOpen(false)
      void qc.invalidateQueries({ queryKey: ['bi-saved-queries'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const addToDashboardMut = useMutation({
    mutationFn: async () => {
      let dashId = selectedDashId
      if (!dashId) {
        if (!newDashName.trim()) throw new Error('Select a dashboard or enter a new dashboard name')
        const created = await api.post<{ id: string }>('/analytics-bi/dashboards', {
          name: newDashName.trim(),
          description: 'Created from BI Explore Canvas',
        })
        dashId = created.id
      }
      const toAdd = dashTargetMode === 'canvas' ? resolvedCards : [activeCard]
      for (let i = 0; i < toAdd.length; i++) {
        const c = toAdd[i]
        await api.post(`/analytics-bi/dashboards/${dashId}/widgets`, {
          title:
            c.options.title.trim() ||
            (c.chartType === 'KPI' || c.chartType === 'GAUGE' || c.chartType === 'BULLET'
              ? c.measures.map((m) => m.label).join(' & ')
              : `${c.measures.map((m) => m.label).join(' & ')}${c.dimension ? ` by ${c.dimension}` : ''}`),
          chart_type: c.chartType,
          dataset_id: c.datasetId || activeDatasetId || null,
          dimension: c.dimension || 'month',
          measure: c.measures[0]?.field || 'amount',
          config_json: c,
          position_order: i,
        })
      }
      return { dashId, count: toAdd.length }
    },
    onSuccess: (res) => {
      toast.ok(`Added ${res.count} chart(s) to dashboard`)
      setDashModalOpen(false)
      setNewDashName('')
      void qc.invalidateQueries({ queryKey: ['bi-dashboards'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const loadSavedExploration = (item: any) => {
    const p = item.parameters || {}
    if (p.canvas_version === 2 && Array.isArray(p.charts) && p.charts.length > 0) {
      setCards(p.charts)
      setSelectedCardId(p.charts[0].id)
      if (p.dateRange) setGlobalDateRange(p.dateRange)
      if (Array.isArray(p.globalFilters)) setGlobalFilters(p.globalFilters)
      toast.ok(`Loaded canvas "${item.name}" (${p.charts.length} charts)`)
    } else {
      // Legacy single-chart saved query -> open as 1-card canvas
      const single = makeDefaultCard('chart-legacy', item.dataset_id || defaultDatasetId, defaultDim, defaultMeasure)
      single.options.title = item.name
      setCards([single])
      setSelectedCardId(single.id)
      toast.ok(`Loaded "${item.name}" as 1-card canvas`)
    }
  }

  const filteredDims = activeDimensions.filter((d) => d.label.toLowerCase().includes(fieldSearch.toLowerCase()))
  const filteredMeasureFields = activeMeasureFields.filter((m) => m.label.toLowerCase().includes(fieldSearch.toLowerCase()))
  const isAdditivePrimary = activeCard?.measures[0]?.agg === 'sum' || activeCard?.measures[0]?.agg === 'count'

  return (
    <div className="space-y-4">
      {/* Top Canvas Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <DateRangePicker value={globalDateRange} onChange={setGlobalDateRange} />
          {hasDateDim && (
            <select
              aria-label="Date granularity"
              value={activeCard.dateGrain}
              onChange={(e) => updateSelectedCard((c) => ({ ...c, dateGrain: e.target.value as any }))}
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
            onClick={addChart}
            className="inline-flex items-center gap-1 rounded-md border border-[#0095D4] bg-[#0095D4]/10 px-2.5 py-1.5 text-xs font-semibold text-[#0095D4] hover:bg-[#0095D4]/20"
          >
            <Plus className="size-3.5" /> Add Chart
          </button>
          <button
            type="button"
            onClick={() => updateSelectedCard((c) => ({ ...c, chartType: suggestDefaultChart(selectionContext) }))}
            className="inline-flex items-center gap-1 rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2.5 py-1.5 text-xs font-medium text-[#0095D4] hover:border-[#0095D4]"
          >
            <Sparkles className="size-3.5" /> Auto-Suggest
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {(savedQ.data?.items || []).length > 0 && (
            <div className="inline-flex items-center gap-1">
              <FolderOpen className="size-3.5 text-[#718096]" />
              <select
                value=""
                onChange={(e) => {
                  const found = (savedQ.data?.items || []).find((q: any) => q.id === e.target.value)
                  if (found) loadSavedExploration(found)
                }}
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2 py-1.5 text-xs outline-none"
              >
                <option value="">Load Saved...</option>
                {(savedQ.data?.items || []).map((q: any) => (
                  <option key={q.id} value={q.id}>
                    {q.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              setDashTargetMode('canvas')
              setDashModalOpen(true)
            }}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-3 py-1.5 font-medium hover:border-[#0095D4]"
          >
            <LayoutDashboard className="size-3.5 text-[#0095D4]" />
            Add Canvas to Dashboard
          </button>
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

      {/* Global Filters & Cross-Filter Chips */}
      <div className="flex flex-wrap items-center gap-2 text-[11px]">
        <div className="inline-flex items-center gap-1 rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2 py-1">
          <span className="text-[#718096]">Global Filter:</span>
          <select value={gFilterCol} onChange={(e) => setGFilterCol(e.target.value)} className="bg-transparent outline-none">
            <option value="">Field...</option>
            {allFields.map((f: any) => (
              <option key={f.name} value={f.name}>
                {f.display_name || f.name}
              </option>
            ))}
          </select>
          {gFilterCol && (
            <>
              <select value={gFilterOp} onChange={(e) => setGFilterOp(e.target.value)} className="bg-transparent outline-none">
                {['eq', 'neq', 'contains', 'gt', 'lt'].map((op) => (
                  <option key={op} value={op}>{op}</option>
                ))}
              </select>
              <input
                value={gFilterVal}
                onChange={(e) => setGFilterVal(e.target.value)}
                placeholder="Value"
                className="w-24 rounded border border-[#E7ECF2] dark:border-white/10 px-1.5 py-0.5 outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  if (gFilterCol && gFilterVal.trim()) {
                    setGlobalFilters((prev) => [...prev, { column: gFilterCol, op: gFilterOp, value: gFilterVal.trim() }])
                    setGFilterVal('')
                  }
                }}
                className="rounded bg-[#0095D4] text-white px-2 py-0.5 font-semibold"
              >
                Apply
              </button>
            </>
          )}
        </div>

        {globalFilters.map((gf, i) => (
          <button
            key={`${gf.column}-${i}`}
            type="button"
            onClick={() => setGlobalFilters((prev) => prev.filter((_, idx) => idx !== i))}
            className="inline-flex items-center gap-1 rounded-full bg-slate-100 dark:bg-white/10 px-2.5 py-0.5 font-medium"
          >
            {gf.column} {gf.op} &ldquo;{gf.value}&rdquo; <X className="size-3" />
          </button>
        ))}

        {crossFilters.map((cf) => (
          <button
            key={`${cf.column}:${cf.value}`}
            type="button"
            onClick={() => toggleCrossFilter(cf.column, cf.value)}
            className="inline-flex items-center gap-1 rounded-full bg-[#00BFFF]/15 text-[#0095D4] px-2.5 py-0.5 font-semibold"
          >
            Cross-filter: {cf.column} = {cf.value} <X className="size-3" />
          </button>
        ))}
      </div>

      {/* Main 3-Column Workspace: Fields | Multi-Chart Grid | Selected Chart Configuration */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
        {/* LEFT PANEL — FIELD PICKER (edits selected chart) */}
        <div className="lg:col-span-2 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-3 space-y-3 h-fit">
          <div className="relative">
            <Search className="size-3.5 text-[#718096] absolute left-2 top-1/2 -translate-y-1/2" />
            <input
              value={fieldSearch}
              onChange={(e) => setFieldSearch(e.target.value)}
              placeholder="Search fields..."
              className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] pl-7 pr-2 py-1 text-xs outline-none"
            />
          </div>

          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#718096] mb-1 flex items-center gap-1">
              <Database className="size-3" /> Datasets ({(dsQ.data?.items || []).length})
            </p>
            <div className="space-y-1 max-h-24 overflow-y-auto">
              {(dsQ.data?.items || []).map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => updateSelectedCard((c) => ({ ...c, datasetId: d.id }))}
                  className={`flex w-full items-center justify-between rounded px-2 py-1 text-[11px] text-left ${
                    activeDatasetId === d.id
                      ? 'bg-[#00BFFF]/15 text-[#0095D4] font-semibold'
                      : 'bg-[#F7F9FC] dark:bg-white/5'
                  }`}
                >
                  <span className="truncate">{d.name}</span>
                  <span className="text-[10px] text-[#718096]">{d.row_count}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#718096] mb-1 flex items-center gap-1">
              <Layers className="size-3" /> Dimensions ({filteredDims.length})
            </p>
            <div className="space-y-1 max-h-40 overflow-y-auto">
              {filteredDims.map((d) => (
                <div
                  key={d.key}
                  className={`flex items-center justify-between rounded px-1.5 py-1 text-[11px] ${
                    activeCard.dimension === d.key || activeCard.breakdownDim === d.key
                      ? 'bg-[#00BFFF]/15 text-[#0095D4] font-semibold'
                      : 'hover:bg-[#F7F9FC] dark:hover:bg-white/5'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => updateSelectedCard((c) => ({ ...c, dimension: d.key }))}
                    className="truncate text-left flex-1"
                  >
                    {d.label}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateSelectedCard((c) => ({ ...c, breakdownDim: c.breakdownDim === d.key ? '' : d.key }))
                    }
                    className="text-[9px] text-[#718096] hover:text-[#0095D4] ml-1"
                  >
                    {activeCard.breakdownDim === d.key ? 'Series ✓' : '+Ser'}
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#718096] mb-1 flex items-center gap-1">
              <Hash className="size-3" /> Measures ({filteredMeasureFields.length})
            </p>
            <div className="space-y-1 max-h-40 overflow-y-auto">
              {filteredMeasureFields.map((m) => (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => {
                    if (activeCard.measures.length >= 4) {
                      toast.err('Max 4 measures per chart')
                      return
                    }
                    updateSelectedCard((c) => ({
                      ...c,
                      measures: [...c.measures, { field: m.key, agg: m.defaultAgg, label: cleanMeasureLabel(m.label, m.defaultAgg) }],
                    }))
                  }}
                  className="flex w-full items-center justify-between rounded px-1.5 py-1 text-[11px] hover:bg-[#F7F9FC] dark:hover:bg-white/5 text-left"
                >
                  <span className="truncate">{m.label}</span>
                  <Plus className="size-3 text-[#0095D4] shrink-0" />
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* CENTER — MULTI-CHART RESPONSIVE GRID */}
        <div className="lg:col-span-7 grid grid-cols-12 gap-4 content-start">
          {resolvedCards.map((card) => (
            <ExploreChartCard
              key={card.id}
              card={card}
              fallbackDatasetId={defaultDatasetId}
              globalDateRange={globalDateRange}
              globalFilters={globalFilters}
              crossFilters={crossFilters}
              isSelected={card.id === activeCard.id}
              canDelete={resolvedCards.length > 1}
              hasDateDim={hasDateDim}
              onSelect={() => setSelectedCardId(card.id)}
              onDuplicate={() => duplicateCard(card)}
              onDelete={() => deleteCard(card.id)}
              onToggleSize={() =>
                setCards((prev) => prev.map((x) => (x.id === card.id ? { ...x, colSpan: x.colSpan === 12 ? 6 : 12 } : x)))
              }
              onAddToDashboard={() => {
                setSelectedCardId(card.id)
                setDashTargetMode('single')
                setDashModalOpen(true)
              }}
              onCrossFilter={toggleCrossFilter}
              onDragStart={() => setDragCardId(card.id)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => handleDropCard(card.id)}
              onSqlGenerated={(sql) => setSelectedSql(sql)}
            />
          ))}
        </div>

        {/* RIGHT PANEL — SELECTED CHART CONFIGURATION */}
        <div className="lg:col-span-3 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-3.5 space-y-3 h-fit">
          <div className="flex items-center justify-between">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#718096]">
              Selected Chart Config
            </p>
            <button
              type="button"
              onClick={() => setOptionsOpen((o) => !o)}
              className={`inline-flex items-center gap-1 text-[11px] ${optionsOpen ? 'text-[#0095D4] font-semibold' : 'text-[#718096]'}`}
            >
              <SlidersHorizontal className="size-3" /> Options
            </button>
          </div>

          <div className="space-y-1">
            <label className="block text-[11px] font-medium text-[#718096]">Visualization</label>
            <VisualChartPicker
              value={activeCard.chartType}
              onChange={(ct) => updateSelectedCard((c) => ({ ...c, chartType: ct }))}
              onPromptFields={(def) => {
                setPromptDim(activeCard.dimension)
                setPromptBreakdown(activeCard.breakdownDim)
                const neededM = Math.max(def.minMeasures, activeCard.measures.length)
                const seeded = [...activeCard.measures]
                while (seeded.length < neededM && activeMeasureFields.length > 0) {
                  const candidate =
                    activeMeasureFields.find((f) => !seeded.some((s) => s.field === f.key)) || activeMeasureFields[0]
                  seeded.push({
                    field: candidate.key,
                    agg: candidate.defaultAgg,
                    label: cleanMeasureLabel(candidate.label, candidate.defaultAgg),
                  })
                }
                setPromptMeasures(seeded)
                setPromptChartDef(def)
              }}
              context={selectionContext}
            />
          </div>

          {optionsOpen && (
            <div className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 p-2.5 space-y-2 text-[11px]">
              <input
                value={activeCard.options.title}
                onChange={(e) => updateSelectedCard((c) => ({ ...c, options: { ...c.options, title: e.target.value } }))}
                placeholder="Chart title..."
                className="w-full rounded border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2 py-1 outline-none"
              />
              <div className="grid grid-cols-2 gap-1.5">
                <select
                  value={activeCard.options.paletteName}
                  onChange={(e) =>
                    updateSelectedCard((c) => ({ ...c, options: { ...c.options, paletteName: e.target.value } }))
                  }
                  className="rounded border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-1.5 py-1"
                >
                  {Object.keys(CHART_PALETTES).map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
                <select
                  value={activeCard.options.numberFormat}
                  onChange={(e) =>
                    updateSelectedCard((c) => ({
                      ...c,
                      options: { ...c.options, numberFormat: e.target.value as NumberFormatMode },
                    }))
                  }
                  className="rounded border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-1.5 py-1"
                >
                  <option value="AUTO">Format: Auto</option>
                  <option value="KES">Format: KES</option>
                  <option value="COMPACT">Format: K/M</option>
                  <option value="PCT">Format: %</option>
                  <option value="RAW">Format: Raw</option>
                </select>
              </div>
              <input
                value={activeCard.options.targetLine}
                onChange={(e) =>
                  updateSelectedCard((c) => ({ ...c, options: { ...c.options, targetLine: e.target.value } }))
                }
                placeholder="Target reference line..."
                className="w-full rounded border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2 py-1 outline-none"
              />
              <div className="flex items-center gap-3">
                <label className="inline-flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={activeCard.options.showLegend}
                    onChange={(e) =>
                      updateSelectedCard((c) => ({ ...c, options: { ...c.options, showLegend: e.target.checked } }))
                    }
                  />
                  Legend
                </label>
                <label className="inline-flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={activeCard.options.showDataLabels}
                    onChange={(e) =>
                      updateSelectedCard((c) => ({ ...c, options: { ...c.options, showDataLabels: e.target.checked } }))
                    }
                  />
                  Labels
                </label>
              </div>
            </div>
          )}

          <div className="space-y-1">
            <label className="block text-[11px] font-medium text-[#718096]">Primary Dimension</label>
            <select
              value={activeCard.dimension || '__NONE__'}
              onChange={(e) => updateSelectedCard((c) => ({ ...c, dimension: e.target.value }))}
              className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-2 py-1.5"
            >
              <option value="__NONE__">(None — KPI)</option>
              {activeDimensions.map((d) => (
                <option key={d.key} value={d.key}>{d.label}</option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="block text-[11px] font-medium text-[#718096]">2nd Dimension (Breakdown Series)</label>
            <select
              value={activeCard.breakdownDim}
              onChange={(e) => updateSelectedCard((c) => ({ ...c, breakdownDim: e.target.value }))}
              className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-2 py-1.5"
            >
              <option value="">(None — add 2nd dimension)</option>
              {activeDimensions
                .filter((d) => d.key !== activeCard.dimension)
                .map((d) => (
                  <option key={d.key} value={d.key}>{d.label}</option>
                ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="block text-[11px] font-medium text-[#718096]">Measures ({activeCard.measures.length}/4)</label>
              {activeCard.measures.length < 4 && activeMeasureFields.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const nextField =
                      activeMeasureFields.find((f) => !activeCard.measures.some((m) => m.field === f.key)) ||
                      activeMeasureFields[0]
                    updateSelectedCard((c) => ({
                      ...c,
                      measures: [
                        ...c.measures,
                        { field: nextField.key, agg: nextField.defaultAgg, label: cleanMeasureLabel(nextField.label, nextField.defaultAgg) },
                      ],
                    }))
                  }}
                  className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#0095D4] hover:underline"
                >
                  <Plus className="size-3" /> Add Measure
                </button>
              )}
            </div>
            {activeCard.measures.map((m, idx) => {
              const fieldMeta = activeMeasureFields.find((f) => f.key === m.field)
              const allowedAggs = fieldMeta?.allowedAggs || ['count', 'distinct_count']
              return (
                <div key={`${m.field}-${idx}`} className="flex items-center gap-1 rounded border border-[#E7ECF2] dark:border-white/10 p-1">
                  <select
                    value={m.field}
                    onChange={(e) => {
                      const f = activeMeasureFields.find((x) => x.key === e.target.value)
                      if (!f) return
                      const next = [...activeCard.measures]
                      next[idx] = { field: f.key, agg: f.defaultAgg, label: cleanMeasureLabel(f.label, f.defaultAgg) }
                      updateSelectedCard((c) => ({ ...c, measures: next }))
                    }}
                    className="flex-1 min-w-0 bg-transparent text-[11px] outline-none"
                  >
                    {activeMeasureFields.map((f) => (
                      <option key={f.key} value={f.key}>{f.label}</option>
                    ))}
                    <option value="*">Record Count</option>
                  </select>
                  <select
                    value={m.agg}
                    onChange={(e) => {
                      const next = [...activeCard.measures]
                      next[idx] = { ...m, agg: e.target.value, label: cleanMeasureLabel(fieldMeta?.label || 'Records', e.target.value) }
                      updateSelectedCard((c) => ({ ...c, measures: next }))
                    }}
                    className="rounded border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-1 py-0.5 text-[10px] uppercase"
                  >
                    {allowedAggs.map((a) => (
                      <option key={a} value={a}>{a === 'distinct_count' ? 'DISTINCT' : a.toUpperCase()}</option>
                    ))}
                  </select>
                  {activeCard.measures.length > 1 && (
                    <button
                      type="button"
                      onClick={() => updateSelectedCard((c) => ({ ...c, measures: c.measures.filter((_, i) => i !== idx) }))}
                      className="text-[#718096] hover:text-rose-600"
                    >
                      <X className="size-3.5" />
                    </button>
                  )}
                </div>
              )
            })}
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <select
              value={activeCard.dateRangeOverride}
              onChange={(e) => updateSelectedCard((c) => ({ ...c, dateRangeOverride: e.target.value as any }))}
              className="rounded border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-2 py-1 text-[11px]"
            >
              <option value="">Range: Global ({globalDateRange})</option>
              {(['7D', '30D', '90D', '365D', 'ALL'] as const).map((r) => (
                <option key={r} value={r}>Override: {r}</option>
              ))}
            </select>
            <select
              value={activeCard.topN}
              onChange={(e) => updateSelectedCard((c) => ({ ...c, topN: Number(e.target.value) }))}
              className="rounded border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-2 py-1 text-[11px]"
            >
              <option value={0}>Top N: All</option>
              <option value={5}>Top 5</option>
              <option value={10}>Top 10</option>
              <option value={15}>Top 15</option>
            </select>
          </div>

          {activeCard.topN > 0 && isAdditivePrimary && (
            <label className="inline-flex items-center gap-1.5 text-[11px] text-[#718096] cursor-pointer">
              <input
                type="checkbox"
                checked={activeCard.includeOther}
                onChange={(e) => updateSelectedCard((c) => ({ ...c, includeOther: e.target.checked }))}
              />
              Group remaining into &ldquo;Other&rdquo;
            </label>
          )}

          {activeCard.chartType === 'HISTOGRAM' && (
            <div className="space-y-1 pt-1 border-t border-[#E7ECF2] dark:border-white/10">
              <label className="block text-[11px] font-medium text-[#718096]">Histogram Bins ({activeCard.histogramBins ?? 10})</label>
              <select
                value={activeCard.histogramBins ?? 10}
                onChange={(e) => updateSelectedCard((c) => ({ ...c, histogramBins: Number(e.target.value) }))}
                className="w-full rounded border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-2 py-1 text-[11px]"
              >
                {[5, 8, 10, 12, 15, 20].map((b) => (
                  <option key={b} value={b}>{b} bins</option>
                ))}
              </select>
            </div>
          )}

          {(activeCard.chartType === 'SCATTER' || activeCard.chartType === 'BUBBLE') && (
            <div className="space-y-1 pt-1 border-t border-[#E7ECF2] dark:border-white/10">
              <label className="block text-[11px] font-medium text-[#718096]">Grouping Level</label>
              <select
                value={activeCard.scatterGroupLevel || 'row'}
                onChange={(e) => updateSelectedCard((c) => ({ ...c, scatterGroupLevel: e.target.value }))}
                className="w-full rounded border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-2 py-1 text-[11px]"
              >
                <option value="row">Row / Order Level (Sampled 300)</option>
                {activeDimensions.map((d) => (
                  <option key={d.key} value={d.key}>Group by {d.label}</option>
                ))}
              </select>
            </div>
          )}

          {(activeCard.chartType === 'GAUGE' || activeCard.chartType === 'BULLET') && (
            <div className="space-y-1 pt-1 border-t border-[#E7ECF2] dark:border-white/10">
              <label className="block text-[11px] font-medium text-[#718096]">Saved Target Value</label>
              <input
                type="number"
                value={activeCard.gaugeTarget ?? ''}
                onChange={(e) =>
                  updateSelectedCard((c) => ({
                    ...c,
                    gaugeTarget: e.target.value === '' ? undefined : Number(e.target.value),
                  }))
                }
                placeholder="e.g. 5000000"
                className="w-full rounded border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-2 py-1 text-[11px]"
              />
            </div>
          )}

          {activeCard.chartType === 'FUNNEL' && (
            <div className="space-y-1.5 pt-1 border-t border-[#E7ECF2] dark:border-white/10">
              <label className="block text-[11px] font-medium text-[#718096]">Ordered Funnel Stages</label>
              <div className="flex gap-1">
                <input
                  value={newFunnelStage}
                  onChange={(e) => setNewFunnelStage(e.target.value)}
                  placeholder="Add stage name..."
                  className="flex-1 rounded border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-2 py-1 text-[11px]"
                />
                <button
                  type="button"
                  onClick={() => {
                    const s = newFunnelStage.trim()
                    if (!s) return
                    updateSelectedCard((c) => ({
                      ...c,
                      funnelStages: [...(c.funnelStages || []), s],
                    }))
                    setNewFunnelStage('')
                  }}
                  className="rounded bg-[#0095D4] text-white px-2 py-1 text-[10px] font-semibold"
                >
                  Add
                </button>
              </div>
              <div className="space-y-1 max-h-28 overflow-y-auto">
                {(activeCard.funnelStages || []).map((st, idx) => (
                  <div key={`${st}-${idx}`} className="flex items-center justify-between rounded bg-[#F7F9FC] dark:bg-white/5 px-2 py-1 text-[11px]">
                    <span className="truncate">{idx + 1}. {st}</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() =>
                          updateSelectedCard((c) => {
                            const arr = [...(c.funnelStages || [])]
                            ;[arr[idx - 1], arr[idx]] = [arr[idx], arr[idx - 1]]
                            return { ...c, funnelStages: arr }
                          })
                        }
                        className="text-[#718096] hover:text-[#0095D4] disabled:opacity-30"
                      >
                        <ArrowUp className="size-3" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === (activeCard.funnelStages || []).length - 1}
                        onClick={() =>
                          updateSelectedCard((c) => {
                            const arr = [...(c.funnelStages || [])]
                            ;[arr[idx], arr[idx + 1]] = [arr[idx + 1], arr[idx]]
                            return { ...c, funnelStages: arr }
                          })
                        }
                        className="text-[#718096] hover:text-[#0095D4] disabled:opacity-30"
                      >
                        <ArrowDown className="size-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateSelectedCard((c) => ({
                            ...c,
                            funnelStages: (c.funnelStages || []).filter((_, i) => i !== idx),
                          }))
                        }
                        className="text-[#718096] hover:text-rose-600"
                      >
                        <X className="size-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <label className="inline-flex items-center gap-1.5 text-[11px] text-[#718096] cursor-pointer">
            <input
              type="checkbox"
              checked={activeCard.crossFilterEnabled}
              onChange={(e) => updateSelectedCard((c) => ({ ...c, crossFilterEnabled: e.target.checked }))}
            />
            Respond to cross-filters
          </label>

          {/* Per-card filter */}
          <div className="space-y-1">
            <label className="block text-[11px] font-medium text-[#718096]">Per-Chart Filter</label>
            <div className="flex gap-1">
              <select value={cFilterCol} onChange={(e) => setCFilterCol(e.target.value)} className="flex-1 min-w-0 rounded border border-[#E7ECF2] dark:border-white/10 px-1.5 py-1 text-[11px]">
                <option value="">Field...</option>
                {allFields.map((f: any) => (
                  <option key={f.name} value={f.name}>{f.display_name || f.name}</option>
                ))}
              </select>
              <select value={cFilterOp} onChange={(e) => setCFilterOp(e.target.value)} className="rounded border border-[#E7ECF2] dark:border-white/10 px-1 py-1 text-[11px]">
                {['eq', 'neq', 'contains', 'gt', 'lt'].map((op) => (
                  <option key={op} value={op}>{op}</option>
                ))}
              </select>
            </div>
            {cFilterCol && (
              <div className="flex gap-1">
                <input
                  value={cFilterVal}
                  onChange={(e) => setCFilterVal(e.target.value)}
                  placeholder="Value..."
                  className="flex-1 rounded border border-[#E7ECF2] dark:border-white/10 px-2 py-1 text-[11px] outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (cFilterCol && cFilterVal.trim()) {
                      updateSelectedCard((c) => ({ ...c, filters: [...c.filters, { column: cFilterCol, op: cFilterOp, value: cFilterVal.trim() }] }))
                      setCFilterVal('')
                    }
                  }}
                  className="rounded bg-[#0095D4] text-white px-2 py-1 text-[11px]"
                >
                  Add
                </button>
              </div>
            )}
            {activeCard.filters.map((cf, i) => (
              <button
                key={`${cf.column}-${i}`}
                type="button"
                onClick={() => updateSelectedCard((c) => ({ ...c, filters: c.filters.filter((_, idx) => idx !== i) }))}
                className="inline-flex items-center gap-1 rounded bg-amber-500/10 text-amber-700 dark:text-amber-300 px-2 py-0.5 text-[10px] mr-1"
              >
                {cf.column} {cf.op} {cf.value} <X className="size-3" />
              </button>
            ))}
          </div>

          {selectedSql && (
            <div className="space-y-1">
              <label className="block text-[11px] font-medium text-[#718096]">Generated SQL</label>
              <pre className="rounded bg-[#F7F9FC] dark:bg-[#0B1220] p-2 font-mono text-[10px] text-[#718096] overflow-x-auto whitespace-pre-wrap">
                {selectedSql}
              </pre>
            </div>
          )}
        </div>
      </div>

      {/* Save Exploration Canvas Dialog */}
      <SaveDialog
        open={saveOpen}
        title="Save Explore Canvas"
        initialValue={activeCard.options.title.trim() || `${activeCard.measures[0]?.label || 'Metric'} Exploration`}
        onClose={() => setSaveOpen(false)}
        onSave={(name) => saveCanvasMut.mutate(name)}
      />

      {/* Add to Dashboard Modal */}
      {dashModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">
                {dashTargetMode === 'canvas' ? `Add All ${resolvedCards.length} Charts to Dashboard` : 'Add Selected Chart to Dashboard'}
              </h3>
              <button type="button" onClick={() => setDashModalOpen(false)} className="text-[#718096] hover:text-[#172033]">
                <X className="size-4" />
              </button>
            </div>
            <select
              value={selectedDashId}
              onChange={(e) => setSelectedDashId(e.target.value)}
              className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2.5 py-2"
            >
              <option value="">Create new dashboard...</option>
              {(dashesQ.data?.items || []).map((d: any) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
            {!selectedDashId && (
              <input
                value={newDashName}
                onChange={(e) => setNewDashName(e.target.value)}
                placeholder="New dashboard name..."
                className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2.5 py-2 outline-none"
              />
            )}
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setDashModalOpen(false)} className="rounded-md border px-3 py-1.5">
                Cancel
              </button>
              <button
                type="button"
                disabled={addToDashboardMut.isPending}
                onClick={() => addToDashboardMut.mutate()}
                className="rounded-md bg-[#0095D4] text-white px-3 py-1.5 font-semibold disabled:opacity-50"
              >
                {addToDashboardMut.isPending ? 'Adding...' : 'Add to Dashboard'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Field Prompt Modal when clicking a chart that needs more fields */}
      {promptChartDef && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Pick fields for {promptChartDef.name}</h3>
              <button type="button" onClick={() => setPromptChartDef(null)} className="text-[#718096] hover:text-[#172033]">
                <X className="size-4" />
              </button>
            </div>
            <p className="text-[11px] text-[#718096]">{promptChartDef.description}</p>

            {promptChartDef.minDims >= 1 && (
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-[#718096]">
                  Primary Dimension {promptChartDef.requiresGeo ? '(Region / County)' : ''}
                </label>
                <select
                  value={promptDim}
                  onChange={(e) => setPromptDim(e.target.value)}
                  className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2.5 py-1.5"
                >
                  <option value="">Select dimension...</option>
                  {activeDimensions.map((d) => (
                    <option key={d.key} value={d.key}>{d.label}</option>
                  ))}
                </select>
              </div>
            )}

            {promptChartDef.minDims >= 2 && (
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-[#718096]">2nd Dimension (Breakdown)</label>
                <select
                  value={promptBreakdown}
                  onChange={(e) => setPromptBreakdown(e.target.value)}
                  className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2.5 py-1.5"
                >
                  <option value="">Select 2nd dimension...</option>
                  {activeDimensions
                    .filter((d) => d.key !== promptDim)
                    .map((d) => (
                      <option key={d.key} value={d.key}>{d.label}</option>
                    ))}
                </select>
              </div>
            )}

            {promptMeasures.map((m, idx) => (
              <div key={idx} className="space-y-1">
                <label className="block text-[11px] font-medium text-[#718096]">Measure {idx + 1}</label>
                <select
                  value={m.field}
                  onChange={(e) => {
                    const f = activeMeasureFields.find((x) => x.key === e.target.value)
                    if (!f) return
                    const next = [...promptMeasures]
                    next[idx] = { field: f.key, agg: f.defaultAgg, label: cleanMeasureLabel(f.label, f.defaultAgg) }
                    setPromptMeasures(next)
                  }}
                  className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2.5 py-1.5"
                >
                  {activeMeasureFields.map((f) => (
                    <option key={f.key} value={f.key}>{f.label}</option>
                  ))}
                </select>
              </div>
            ))}

            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setPromptChartDef(null)} className="rounded-md border px-3 py-1.5">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const effDim = promptChartDef.maxDims === 0 ? '' : promptDim
                  const effBreak = promptChartDef.maxDims >= 2 ? promptBreakdown : ''
                  updateSelectedCard((c) => ({
                    ...c,
                    chartType: promptChartDef.id,
                    dimension: effDim || c.dimension,
                    breakdownDim: effBreak,
                    measures: promptMeasures.slice(0, promptChartDef.maxMeasures),
                  }))
                  setPromptChartDef(null)
                }}
                className="rounded-md bg-[#0095D4] text-white px-3 py-1.5 font-semibold"
              >
                Apply & Switch to {promptChartDef.name}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
