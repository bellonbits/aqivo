import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ResponsiveContainer, BarChart, Bar, LineChart, Line, XAxis, Tooltip } from 'recharts'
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

  const [widgetTitle, setWidgetTitle] = useState('')
  const [widgetType, setWidgetType] = useState<'BAR' | 'LINE' | 'KPI' | 'TABLE' | 'TEXT'>('BAR')
  const [configWidget, setConfigWidget] = useState<any | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<any | null>(null)
  const [renameOpen, setRenameOpen] = useState(false)
  const [renameVal, setRenameVal] = useState('')
  const [shareData, setShareData] = useState<{ url: string; snippet?: string } | null>(null)
  const [wideWidgets, setWideWidgets] = useState<Record<string, boolean>>({})

  const dashQ = useQuery({ queryKey: ['bi-dashboards'], queryFn: () => api.get<{ items: any[] }>('/analytics-bi/dashboards') })
  const dashDetailQ = useQuery({
    queryKey: ['bi-dash-detail', activeDashId],
    queryFn: () => api.get<any>(`/analytics-bi/dashboards/${activeDashId}`),
    enabled: Boolean(activeDashId),
  })
  const liveDataQ = useQuery({
    queryKey: ['bi-dash-live-data', dateRange],
    queryFn: () =>
      api.post<any>('/analytics-bi/queries/execute', {
        sql: 'SELECT category AS label, SUM(amount_usd) AS total_usd FROM tenant_records GROUP BY category ORDER BY total_usd DESC',
      }),
  })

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
    mutationFn: () => api.post(`/analytics-bi/dashboards/${activeDashId}/widgets`, { title: widgetTitle, chart_type: widgetType }),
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
  const liveRows = liveDataQ.data?.rows || []
  const totalLive = liveRows.reduce((acc: number, r: any) => acc + (Number(r.total_usd) || 0), 0)

  const toggleFav = (id: string) => {
    setFavorites((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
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
              onClick={() => setActiveDashId(d.id)}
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
                    onClick={() => liveDataQ.refetch()}
                    aria-label="Refresh dashboard"
                    className="rounded-md border border-[#E7ECF2] dark:border-white/10 p-1.5 text-[#718096]"
                  >
                    <RefreshCw className="size-3.5" />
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

              {editMode && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    addWidget.mutate()
                  }}
                  className="flex flex-wrap items-center gap-2 rounded-md bg-[#F7F9FC] dark:bg-[#0B1220] p-2.5 border border-[#E7ECF2] dark:border-white/10"
                >
                  <input
                    required
                    placeholder="Add widget title..."
                    value={widgetTitle}
                    onChange={(e) => setWidgetTitle(e.target.value)}
                    className="flex-1 min-w-[160px] rounded border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2.5 py-1.5 outline-none"
                  />
                  <select
                    value={widgetType}
                    onChange={(e) => setWidgetType(e.target.value as any)}
                    className="rounded border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2.5 py-1.5"
                  >
                    <option value="BAR">Bar Chart</option>
                    <option value="LINE">Line Chart</option>
                    <option value="KPI">KPI Card</option>
                    <option value="TABLE">Table</option>
                    <option value="TEXT">Text Note</option>
                  </select>
                  <button type="submit" className="rounded bg-[#0095D4] text-white px-3 py-1.5 font-medium">
                    Add Widget
                  </button>
                </form>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {widgets.map((w: any) => (
                  <div
                    key={w.id}
                    className={`rounded-lg border border-[#E7ECF2] dark:border-white/10 p-4 space-y-2 ${
                      wideWidgets[w.id] ? 'sm:col-span-2' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold">{w.title}</p>
                      <div className="flex items-center gap-1.5">
                        <StatusIndicator status="neutral" label={w.chart_type} />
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
                    </div>

                    {w.chart_type === 'KPI' ? (
                      <p className="text-2xl font-bold tabular-nums text-[#0095D4]">{totalLive.toLocaleString()} USD</p>
                    ) : w.chart_type === 'TEXT' ? (
                      <p className="text-[11px] text-[#718096]">Executive commentary &amp; dashboard annotations.</p>
                    ) : w.chart_type === 'LINE' ? (
                      <div className="h-32">
                        <ResponsiveContainer width="100%" height="100%">
                          <LineChart data={liveRows.slice(0, 6)}>
                            <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#718096' }} />
                            <Tooltip />
                            <Line type="monotone" dataKey="total_usd" stroke="#00BFFF" strokeWidth={2} />
                          </LineChart>
                        </ResponsiveContainer>
                      </div>
                    ) : (
                      <div className="h-32">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={liveRows.slice(0, 6)}>
                            <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#718096' }} />
                            <Tooltip />
                            <Bar dataKey="total_usd" fill="#0095D4" radius={[3, 3, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    )}
                  </div>
                ))}
                {widgets.length === 0 && (
                  <div className="sm:col-span-2">
                    <EmptyState title="No widgets on this dashboard yet" description="Use the bar above to add KPIs, charts, tables, or text blocks." />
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
              Full-width (2-column span)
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

      {/* Rename Modal */}
      {renameOpen && activeDashId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" onClick={() => setRenameOpen(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              patchDash.mutate({ id: activeDashId, body: { name: renameVal } })
            }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3"
          >
            <h3 className="text-sm font-semibold">Rename Dashboard</h3>
            <input
              required
              value={renameVal}
              onChange={(e) => setRenameVal(e.target.value)}
              className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-3 py-2 text-xs"
            />
            <div className="flex justify-end gap-2 text-xs">
              <button type="button" onClick={() => setRenameOpen(false)} className="px-3 py-1.5 text-[#718096]">Cancel</button>
              <button type="submit" className="rounded-md bg-[#0095D4] text-white px-3 py-1.5 font-medium">Save</button>
            </div>
          </form>
        </div>
      )}

      <ConfirmationModal
        open={Boolean(deleteTarget)}
        title="Delete Dashboard?"
        description={`This will permanently delete "${deleteTarget?.name || ''}" and all of its widgets.`}
        confirmLabel="Delete"
        destructive
        onConfirm={() => deleteTarget && deleteDash.mutate(deleteTarget.id)}
        onCancel={() => setDeleteTarget(null)}
      />

      <ShareDialog
        open={Boolean(shareData)}
        title="Share & Embed Dashboard"
        shareUrl={shareData?.url || ''}
        embedSnippet={shareData?.snippet}
        onClose={() => setShareData(null)}
      />
    </div>
  )
}
