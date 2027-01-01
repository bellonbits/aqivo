import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  LayoutGrid,
  List,
  Plus,
  Search,
  Star,
  Copy,
  Trash2,
  Share2,
  Pencil,
  Check,
  RefreshCw,
  X,
} from 'lucide-react'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'
import {
  StatusIndicator,
  EmptyState,
  ConfigurationDrawer,
  ConfirmationModal,
  ShareDialog,
  DateRangePicker,
  ExportMenu,
  type DateRangePreset,
} from '@/components/analytics/AnalyticsUI'
import { CHART_REGISTRY, type ChartTypeId } from './chartRegistry'
import { VisualChartPicker } from './VisualChartPicker'
import { ExploreChartCard, type ExploreChartConfig } from './ExploreChartCard'

function hydrateWidgetToExploreConfig(w: any, fallbackDatasetId: string, wideOverride?: boolean): ExploreChartConfig {
  const cfg = w.config && typeof w.config === 'object' ? w.config : {}
  const chartType = ((cfg.chartType || w.chart_type || 'COLUMN') as ChartTypeId)
  const isSingleVal = chartType === 'KPI' || chartType === 'GAUGE' || chartType === 'BULLET'

  if (Array.isArray(cfg.measures) && cfg.measures.length > 0) {
    return {
      ...cfg,
      id: w.id,
      datasetId: cfg.datasetId || w.dataset_id || fallbackDatasetId,
      chartType,
      dimension: isSingleVal ? '' : (cfg.dimension ?? w.dimension ?? ''),
      breakdownDim: cfg.breakdownDim ?? '',
      dateGrain: cfg.dateGrain || 'month',
      dateRangeOverride: cfg.dateRangeOverride || '',
      topN: cfg.topN ?? 0,
      includeOther: Boolean(cfg.includeOther),
      sortOrder: cfg.sortOrder || 'DESC',
      filters: Array.isArray(cfg.filters) ? cfg.filters : [],
      crossFilterEnabled: cfg.crossFilterEnabled ?? true,
      colSpan: wideOverride !== undefined ? (wideOverride ? 12 : 6) : (cfg.colSpan || 6),
      options: {
        title: (cfg.options?.title || w.title || '').trim(),
        xAxisLabel: cfg.options?.xAxisLabel || '',
        yAxisLabel: cfg.options?.yAxisLabel || '',
        showLegend: cfg.options?.showLegend ?? true,
        showDataLabels: cfg.options?.showDataLabels ?? false,
        paletteName: cfg.options?.paletteName || 'Aqivo Cyan',
        numberFormat: cfg.options?.numberFormat || 'AUTO',
        targetLine: cfg.options?.targetLine || '',
      },
    }
  }

  // Legacy saved widget without full Explore config_json
  const rawMeasure = w.measure || '*'
  const cleanLabel = rawMeasure === '*' ? 'Record Count' : rawMeasure.replace(/_/g, ' ').replace(/\b\w/g, (ch: string) => ch.toUpperCase())
  return {
    id: w.id,
    datasetId: w.dataset_id || fallbackDatasetId,
    chartType,
    dimension: isSingleVal ? '' : (w.dimension || 'category'),
    breakdownDim: '',
    measures: [{ field: rawMeasure, agg: rawMeasure === '*' ? 'count' : 'sum', label: cleanLabel }],
    dateGrain: 'month',
    dateRangeOverride: '',
    topN: 0,
    includeOther: false,
    sortOrder: 'DESC',
    filters: [],
    crossFilterEnabled: true,
    colSpan: wideOverride ? 12 : 6,
    options: {
      title: w.title || '',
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

export default function DashboardsWorkspace() {
  const qc = useQueryClient()
  const toast = useToast()

  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid')
  const [search, setSearch] = useState('')
  const [filterTab, setFilterTab] = useState<'all' | 'shared' | 'favorites'>('all')
  const [favorites, setFavorites] = useState<string[]>([])

  const [dashName, setDashName] = useState('')
  const [activeDashId, setActiveDashId] = useState<string | null>(null)
  const [editMode, setEditMode] = useState(true)
  const [dateRange, setDateRange] = useState<DateRangePreset>('90D')
  const [crossFilters, setCrossFilters] = useState<Array<{ column: string; value: string }>>([])

  const [widgetTitle, setWidgetTitle] = useState('')
  const [widgetType, setWidgetType] = useState<ChartTypeId>('COLUMN')
  const [widgetDim, setWidgetDim] = useState('category')
  const [widgetMeasure, setWidgetMeasure] = useState('')
  const [configWidget, setConfigWidget] = useState<any | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<any | null>(null)
  const [renameOpen, setRenameOpen] = useState(false)
  const [renameVal, setRenameVal] = useState('')
  const [shareData, setShareData] = useState<{ url: string; snippet?: string } | null>(null)
  const [wideWidgets, setWideWidgets] = useState<Record<string, boolean>>({})

  const dashQ = useQuery({ queryKey: ['bi-dashboards'], queryFn: () => api.get<{ items: any[] }>('/analytics-bi/dashboards') })
  const dsQ = useQuery({ queryKey: ['bi-datasets'], queryFn: () => api.get<{ items: any[] }>('/analytics-bi/datasets') })
  const defaultDatasetId = dsQ.data?.items?.[0]?.id || ''

  const fieldsQ = useQuery({
    queryKey: ['field-registry', 'dashboards', defaultDatasetId],
    queryFn: () =>
      api.get<{ items: any[] }>('/analytics-bi/fields', defaultDatasetId ? { dataset_id: defaultDatasetId } : undefined),
    enabled: Boolean(defaultDatasetId),
  })

  const dashDetailQ = useQuery({
    queryKey: ['bi-dash-detail', activeDashId],
    queryFn: () => api.get<any>(`/analytics-bi/dashboards/${activeDashId}`),
    enabled: Boolean(activeDashId),
  })

  const dimFields = useMemo(
    () => (fieldsQ.data?.items || []).filter((f: any) => f.role === 'dimension'),
    [fieldsQ.data?.items]
  )
  const measureFields = useMemo(
    () => (fieldsQ.data?.items || []).filter((f: any) => f.role === 'measure'),
    [fieldsQ.data?.items]
  )

  const resolvedWidgetDim = widgetDim || dimFields[0]?.field_key || 'category'
  const resolvedWidgetMeasure = widgetMeasure || measureFields[0]?.field_key || '*'

  const pickerContext = useMemo(() => {
    const hasDateDim = /date|time|month|year|day|created/i.test(resolvedWidgetDim)
    const hasGeoDim = /region|county|city|location|branch|country/i.test(resolvedWidgetDim)
    return {
      dimCount: resolvedWidgetDim ? 1 : 0,
      measureCount: measureFields.length >= 3 ? 3 : measureFields.length >= 2 ? 2 : 1,
      hasDateDim,
      hasGeoDim,
    }
  }, [resolvedWidgetDim, measureFields.length])

  const createDash = useMutation({
    mutationFn: () => api.post<any>('/analytics-bi/dashboards', { name: dashName }),
    onSuccess: (res) => {
      toast.ok('Dashboard created')
      setDashName('')
      setActiveDashId(res.id)
      void qc.invalidateQueries({ queryKey: ['bi-dashboards'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const patchDash = useMutation({
    mutationFn: (payload: { id: string; body: any }) => api.patch(`/analytics-bi/dashboards/${payload.id}`, payload.body),
    onSuccess: () => {
      toast.ok('Dashboard updated')
      setRenameOpen(false)
      void qc.invalidateQueries({ queryKey: ['bi-dashboards'] })
      void qc.invalidateQueries({ queryKey: ['bi-dash-detail', activeDashId] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const duplicateDash = useMutation({
    mutationFn: (id: string) => api.post<any>(`/analytics-bi/dashboards/${id}/duplicate`, {}),
    onSuccess: (res) => {
      toast.ok('Dashboard duplicated')
      setActiveDashId(res.id)
      void qc.invalidateQueries({ queryKey: ['bi-dashboards'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const deleteDash = useMutation({
    mutationFn: (id: string) => api.del(`/analytics-bi/dashboards/${id}`),
    onSuccess: () => {
      toast.ok('Dashboard deleted')
      setDeleteTarget(null)
      setActiveDashId(null)
      void qc.invalidateQueries({ queryKey: ['bi-dashboards'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const addWidget = useMutation({
    mutationFn: () => {
      const mMeta = measureFields.find((f: any) => f.field_key === resolvedWidgetMeasure)
      const mLabel = mMeta?.display_name || (resolvedWidgetMeasure === '*' ? 'Record Count' : resolvedWidgetMeasure)
      const isSingle = widgetType === 'KPI' || widgetType === 'GAUGE' || widgetType === 'BULLET'
      const title =
        widgetTitle.trim() ||
        (isSingle ? mLabel : `${mLabel}${resolvedWidgetDim ? ` by ${resolvedWidgetDim}` : ''}`)
      const config: ExploreChartConfig = {
        id: `w-${Date.now()}`,
        datasetId: defaultDatasetId,
        chartType: widgetType,
        dimension: isSingle ? '' : resolvedWidgetDim,
        breakdownDim: '',
        measures: [{ field: resolvedWidgetMeasure, agg: resolvedWidgetMeasure === '*' ? 'count' : 'sum', label: mLabel }],
        dateGrain: 'month',
        dateRangeOverride: '',
        topN: 0,
        includeOther: false,
        sortOrder: 'DESC',
        filters: [],
        crossFilterEnabled: true,
        colSpan: 6,
        options: {
          title,
          xAxisLabel: '',
          yAxisLabel: '',
          showLegend: true,
          showDataLabels: false,
          paletteName: 'Aqivo Cyan',
          numberFormat: 'AUTO',
          targetLine: '',
        },
      }
      return api.post(`/analytics-bi/dashboards/${activeDashId}/widgets`, {
        title,
        chart_type: widgetType,
        dataset_id: defaultDatasetId || null,
        dimension: isSingle ? '' : resolvedWidgetDim,
        measure: resolvedWidgetMeasure,
        config_json: config,
      })
    },
    onSuccess: () => {
      toast.ok('Widget added')
      setWidgetTitle('')
      void qc.invalidateQueries({ queryKey: ['bi-dash-detail', activeDashId] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const deleteWidget = useMutation({
    mutationFn: (widgetId: string) => api.del(`/analytics-bi/dashboards/${activeDashId}/widgets/${widgetId}`),
    onSuccess: () => {
      toast.ok('Widget removed')
      setConfigWidget(null)
      void qc.invalidateQueries({ queryKey: ['bi-dash-detail', activeDashId] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const shareMut = useMutation({
    mutationFn: (id: string) => api.post<any>('/analytics-bi/enterprise/embed-token', { dashboard_id: id, ttl_minutes: 120 }),
    onSuccess: (res) => {
      setShareData({
        url: `${window.location.origin}/analytics-suite/bi?tab=dashboards`,
        snippet: res.iframe_snippet,
      })
    },
    onError: () => {
      setShareData({ url: `${window.location.origin}/analytics-suite/bi?tab=dashboards` })
    },
  })

  const dashboards = useMemo(() => {
    return (dashQ.data?.items || [])
      .filter((d) => (search.trim() ? d.name.toLowerCase().includes(search.toLowerCase()) : true))
      .filter((d) => (filterTab === 'shared' ? d.is_shared : filterTab === 'favorites' ? favorites.includes(d.id) : true))
  }, [dashQ.data?.items, search, filterTab, favorites])

  const activeDash = dashDetailQ.data?.dashboard
  const widgets = dashDetailQ.data?.widgets || []

  const toggleFav = (id: string) => {
    setFavorites((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  const toggleCrossFilter = (column: string, value: string) => {
    setCrossFilters((prev) => {
      const exists = prev.some((cf) => cf.column === column && cf.value === value)
      if (exists) return prev.filter((cf) => !(cf.column === column && cf.value === value))
      return [...prev.filter((cf) => cf.column !== column), { column, value }]
    })
  }

  return (
    <div className="space-y-4 text-xs">
      {/* Listing Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="size-3.5 text-[#718096] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search dashboards..."
              className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] pl-8 pr-3 py-1.5 w-48 outline-none focus:border-[#0095D4]"
            />
          </div>
          {(['all', 'shared', 'favorites'] as const).map((ft) => (
            <button
              key={ft}
              type="button"
              onClick={() => setFilterTab(ft)}
              className={`rounded-md px-2.5 py-1.5 capitalize font-medium ${
                filterTab === ft ? 'bg-[#0095D4] text-white' : 'text-[#718096] hover:bg-[#F7F9FC] dark:hover:bg-white/5'
              }`}
            >
              {ft}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              createDash.mutate()
            }}
            className="flex gap-1.5"
          >
            <input
              required
              placeholder="New dashboard name..."
              value={dashName}
              onChange={(e) => setDashName(e.target.value)}
              className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2.5 py-1.5 w-44 outline-none"
            />
            <button type="submit" className="inline-flex items-center gap-1 rounded-md bg-[#0095D4] text-white px-3 py-1.5 font-medium">
              <Plus className="size-3.5" /> Create
            </button>
          </form>
          <div className="inline-flex rounded-md border border-[#E7ECF2] dark:border-white/10 p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-label="Grid view"
              className={`p-1 rounded ${viewMode === 'grid' ? 'bg-[#00BFFF]/15 text-[#0095D4]' : 'text-[#718096]'}`}
            >
              <LayoutGrid className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              aria-label="List view"
              className={`p-1 rounded ${viewMode === 'list' ? 'bg-[#00BFFF]/15 text-[#0095D4]' : 'text-[#718096]'}`}
            >
              <List className="size-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Dashboard Directory + Active Canvas */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className={`lg:col-span-4 ${viewMode === 'grid' ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2.5' : 'space-y-2'} h-fit`}>
          {dashboards.map((d) => (
            <div
              key={d.id}
              onClick={() => {
                setActiveDashId(d.id)
                setCrossFilters([])
              }}
              className={`cursor-pointer rounded-lg border p-3.5 transition-colors ${
                activeDashId === d.id
                  ? 'border-[#0095D4] bg-[#00BFFF]/8'
                  : 'border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] hover:border-[#0095D4]/40'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-semibold text-[#172033] dark:text-white">{d.name}</p>
                  <p className="text-[10px] text-[#718096] mt-0.5">v{d.version} &middot; {d.is_shared ? 'Published' : 'Private'}</p>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    toggleFav(d.id)
                  }}
                  aria-label="Toggle favorite"
                  className={favorites.includes(d.id) ? 'text-amber-500' : 'text-[#718096]'}
                >
                  <Star className="size-3.5" />
                </button>
              </div>
            </div>
          ))}
          {dashboards.length === 0 && (
            <EmptyState title="No dashboards found" description="Create a dashboard above to start building KPIs and charts." />
          )}
        </div>

        {/* Full-Width Viewer / Editor */}
        <div className="lg:col-span-8 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-4">
          {!activeDashId ? (
            <EmptyState title="Select a dashboard" description="Choose a dashboard on the left or create a new one." />
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E7ECF2] dark:border-white/10 pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-semibold">{activeDash?.name || 'Dashboard'}</h2>
                    <StatusIndicator status={activeDash?.is_shared ? 'success' : 'neutral'} label={activeDash?.is_shared ? 'Published' : 'Draft'} />
                  </div>
                  <p className="text-[11px] text-[#718096]">Version {activeDash?.version ?? 1} &middot; Live tenant records</p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <DateRangePicker value={dateRange} onChange={setDateRange} />
                  <button
                    type="button"
                    onClick={() => setEditMode((m) => !m)}
                    className={`rounded-md border px-2.5 py-1.5 font-medium ${
                      editMode ? 'border-[#0095D4] text-[#0095D4]' : 'border-[#E7ECF2] dark:border-white/10 text-[#718096]'
                    }`}
                  >
                    {editMode ? 'Editing' : 'Edit Mode'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void qc.invalidateQueries({ queryKey: ['bi-explore-card'] })
                      void dashDetailQ.refetch()
                    }}
                    aria-label="Refresh dashboard"
                    className="rounded-md border border-[#E7ECF2] dark:border-white/10 p-1.5 text-[#718096]"
                  >
                    <RefreshCw className={`size-3.5 ${dashDetailQ.isFetching ? 'animate-spin' : ''}`} />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRenameVal(activeDash?.name || '')
                      setRenameOpen(true)
                    }}
                    aria-label="Rename dashboard"
                    className="rounded-md border border-[#E7ECF2] dark:border-white/10 p-1.5 text-[#718096]"
                  >
                    <Pencil className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => duplicateDash.mutate(activeDashId)}
                    aria-label="Duplicate dashboard"
                    className="rounded-md border border-[#E7ECF2] dark:border-white/10 p-1.5 text-[#718096]"
                  >
                    <Copy className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => patchDash.mutate({ id: activeDashId, body: { is_shared: !activeDash?.is_shared } })}
                    className="inline-flex items-center gap-1 rounded-md border border-[#E7ECF2] dark:border-white/10 px-2.5 py-1.5 font-medium"
                  >
                    <Check className="size-3.5 text-emerald-500" />
                    {activeDash?.is_shared ? 'Unpublish' : 'Publish'}
                  </button>
                  <button
                    type="button"
                    onClick={() => shareMut.mutate(activeDashId)}
                    className="inline-flex items-center gap-1 rounded-md bg-[#0095D4] text-white px-2.5 py-1.5 font-medium"
                  >
                    <Share2 className="size-3.5" /> Share
                  </button>
                  <ExportMenu onPrintPdf={() => window.print()} />
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(activeDash)}
                    aria-label="Delete dashboard"
                    className="rounded-md border border-[#E7ECF2] dark:border-white/10 p-1.5 text-rose-500"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              </div>

              {crossFilters.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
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
              )}

              {editMode && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    addWidget.mutate()
                  }}
                  className="flex flex-wrap items-center gap-2 rounded-md bg-[#F7F9FC] dark:bg-[#0B1220] p-2.5 border border-[#E7ECF2] dark:border-white/10"
                >
                  <input
                    placeholder="Add widget title (optional)..."
                    value={widgetTitle}
                    onChange={(e) => setWidgetTitle(e.target.value)}
                    className="flex-1 min-w-[140px] rounded border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2.5 py-1.5 outline-none"
                  />
                  {dimFields.length > 0 && (
                    <select
                      value={resolvedWidgetDim}
                      onChange={(e) => setWidgetDim(e.target.value)}
                      className="rounded border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2 py-1.5 text-[11px]"
                    >
                      {dimFields.map((d: any) => (
                        <option key={d.field_key} value={d.field_key}>{d.display_name}</option>
                      ))}
                    </select>
                  )}
                  {measureFields.length > 0 && (
                    <select
                      value={resolvedWidgetMeasure}
                      onChange={(e) => setWidgetMeasure(e.target.value)}
                      className="rounded border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2 py-1.5 text-[11px]"
                    >
                      {measureFields.map((m: any) => (
                        <option key={m.field_key} value={m.field_key}>{m.display_name}</option>
                      ))}
                      <option value="*">Record Count</option>
                    </select>
                  )}
                  <VisualChartPicker
                    value={widgetType}
                    onChange={(ct) => setWidgetType(ct)}
                    onPromptFields={(def) => {
                      const fallback = CHART_REGISTRY.find((c) => c.id === def.id)
                      if (fallback) setWidgetType(fallback.id)
                    }}
                    context={pickerContext}
                  />
                  <button type="submit" className="rounded bg-[#0095D4] text-white px-3 py-1.5 font-medium">
                    Add Widget
                  </button>
                </form>
              )}

              <div className="grid grid-cols-12 gap-3">
                {widgets.map((w: any) => {
                  if (w.chart_type === 'TEXT') {
                    return (
                      <div
                        key={w.id}
                        className={`rounded-lg border border-[#E7ECF2] dark:border-white/10 p-4 space-y-2 ${
                          wideWidgets[w.id] ? 'col-span-12' : 'col-span-12 md:col-span-6'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="font-semibold">{w.title}</p>
                          {editMode && (
                            <button
                              type="button"
                              onClick={() => setConfigWidget(w)}
                              className="rounded border border-[#E7ECF2] dark:border-white/10 px-2 py-0.5 text-[10px] text-[#718096]"
                            >
                              Configure
                            </button>
                          )}
                        </div>
                        <p className="text-[11px] text-[#718096]">Executive commentary &amp; dashboard annotations.</p>
                      </div>
                    )
                  }

                  const cardConfig = hydrateWidgetToExploreConfig(w, defaultDatasetId, wideWidgets[w.id])
                  const hasDateDim = /date|time|month|year|day|created/i.test(cardConfig.dimension)

                  return (
                    <ExploreChartCard
                      key={w.id}
                      card={cardConfig}
                      fallbackDatasetId={defaultDatasetId}
                      globalDateRange={dateRange}
                      globalFilters={[]}
                      crossFilters={crossFilters}
                      isSelected={false}
                      canDelete={editMode}
                      hasDateDim={hasDateDim}
                      showAddToDashboard={false}
                      draggableCard={false}
                      onSelect={() => {}}
                      onDelete={() => deleteWidget.mutate(w.id)}
                      onToggleSize={() => setWideWidgets((p) => ({ ...p, [w.id]: !p[w.id] }))}
                      onConfigure={editMode ? () => setConfigWidget(w) : undefined}
                      onCrossFilter={toggleCrossFilter}
                    />
                  )
                })}
                {widgets.length === 0 && (
                  <div className="col-span-12">
                    <EmptyState title="No widgets on this dashboard yet" description="Use the bar above to add KPIs, charts, or tables." />
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Widget Configuration Drawer */}
      <ConfigurationDrawer
        open={Boolean(configWidget)}
        title={configWidget ? `Configure — ${configWidget.title}` : 'Widget'}
        subtitle="Adjust layout span or remove widget."
        onClose={() => setConfigWidget(null)}
      >
        {configWidget && (
          <div className="space-y-4 text-xs">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={Boolean(wideWidgets[configWidget.id])}
                onChange={(e) => setWideWidgets((p) => ({ ...p, [configWidget.id]: e.target.checked }))}
              />
              Full width (2 columns)
            </label>
            <button
              type="button"
              onClick={() => deleteWidget.mutate(configWidget.id)}
              className="w-full rounded-md bg-rose-600 text-white py-2 font-medium"
            >
              Remove Widget
            </button>
          </div>
        )}
      </ConfigurationDrawer>

      <ConfirmationModal
        open={Boolean(deleteTarget)}
        title="Delete Dashboard"
        description={`Delete "${deleteTarget?.name}" and all its widgets?`}
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteDash.mutate(deleteTarget.id)}
      />

      {renameOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (activeDashId) patchDash.mutate({ id: activeDashId, body: { name: renameVal } })
            }}
            className="w-full max-w-sm rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3"
          >
            <h3 className="text-sm font-semibold">Rename Dashboard</h3>
            <input
              required
              value={renameVal}
              onChange={(e) => setRenameVal(e.target.value)}
              className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-3 py-2 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRenameOpen(false)} className="rounded border px-3 py-1.5">Cancel</button>
              <button type="submit" className="rounded bg-[#0095D4] text-white px-3 py-1.5 font-medium">Save</button>
            </div>
          </form>
        </div>
      )}

      <ShareDialog open={Boolean(shareData)} title="Share Dashboard" shareUrl={shareData?.url || ''} embedSnippet={shareData?.snippet} onClose={() => setShareData(null)} />
    </div>
  )
}
