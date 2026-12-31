import { useMemo, useState } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, RefreshCw } from 'lucide-react'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'
import { ApprovalDrawer } from '@/components/automate/AutomateUI'
import {
  ANALYTICS_TABS,
  AiPerformanceTab,
  AnalyticsOverviewTab,
  CostEfficiencyTab,
  CustomerOpsTab,
  InvoiceOpsTab,
  TrendsReportsTab,
  WorkflowPerformanceTab,
} from '@/components/flowpilot/FlowPilotAnalyticsComponents'

type TabId = (typeof ANALYTICS_TABS)[number]['id']

export default function FlowPilotAnalyticsPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const { pathname } = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const basePath = pathname.startsWith('/automate') ? '/automate' : '/flowpilot'

  const activeTab = (searchParams.get('tab') as TabId) || 'overview'
  const [days, setDays] = useState<number>(30)
  const [customMode, setCustomMode] = useState(false)
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [workflowId, setWorkflowId] = useState('')
  const [moduleFilter, setModuleFilter] = useState('ALL')
  const [environment, setEnvironment] = useState('production')
  const [outboxStatus, setOutboxStatus] = useState<string>('ALL')
  const [selectedEvent, setSelectedEvent] = useState<any | null>(null)

  const queryStr = useMemo(() => {
    const p = new URLSearchParams()
    p.set('days', String(days))
    if (customMode && startDate && endDate) {
      p.set('start_date', startDate)
      p.set('end_date', endDate)
    }
    if (workflowId) p.set('workflow_id', workflowId)
    if (moduleFilter !== 'ALL') p.set('module', moduleFilter)
    if (environment !== 'ALL') p.set('environment', environment)
    return p.toString()
  }, [days, customMode, startDate, endDate, workflowId, moduleFilter, environment])

  const workspaceQ = useQuery({
    queryKey: ['fp-analytics-workspace', queryStr],
    queryFn: () => api.get<any>(`/flowpilot/analytics/workspace?${queryStr}`),
  })

  const outboxQ = useQuery({
    queryKey: ['fp-outbox', outboxStatus],
    queryFn: () =>
      api.get<{ counts: any; items: any[] }>(
        outboxStatus === 'ALL' ? '/flowpilot/outbox' : `/flowpilot/outbox?status=${outboxStatus}`
      ),
  })

  const dispatchMut = useMutation({
    mutationFn: () =>
      api.post<{ dispatched: number; failed: number; dead_lettered: number }>('/flowpilot/outbox/dispatch', {}),
    onSuccess: (res) => {
      toast.ok(`Dispatched ${res.dispatched} · Failed ${res.failed} · Dead-letter ${res.dead_lettered}`)
      void qc.invalidateQueries({ queryKey: ['fp-outbox'] })
      void qc.invalidateQueries({ queryKey: ['fp-analytics-workspace'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const replayMut = useMutation({
    mutationFn: (id: string) => api.post<any>(`/flowpilot/outbox/${id}/replay`, {}),
    onSuccess: (res) => {
      toast.ok(`Event replayed (${res.status})`)
      setSelectedEvent((prev: any) => (prev ? { ...prev, ...res } : null))
      void qc.invalidateQueries({ queryKey: ['fp-outbox'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const setTab = (tab: TabId) => {
    const next = new URLSearchParams(searchParams)
    next.set('tab', tab)
    setSearchParams(next, { replace: true })
  }

  const handleExport = (format: 'csv' | 'json') => {
    const d = workspaceQ.data
    if (!d) return
    if (format === 'json') {
      const blob = new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `aqivo-automate-analytics-${days}d.json`
      a.click()
      URL.revokeObjectURL(url)
      return
    }
    const kpis = d?.overview?.kpis || {}
    const rows = [
      'section,metric,value,prev_value,delta_pct,kind',
      ...Object.entries(kpis).map(
        ([k, m]: [string, any]) => `overview,${k},${m.value ?? ''},${m.prev_value ?? ''},${m.delta_pct ?? ''},${m.kind}`
      ),
    ]
    const blob = new Blob([rows.join('\n')], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `aqivo-automate-analytics-${days}d.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const data = workspaceQ.data
  const availableWorkflows = data?.filters?.available_workflows || []
  const outboxItems = outboxQ.data?.items || []
  const outboxCounts = outboxQ.data?.counts || {}

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#172033] dark:text-white">Analytics</h1>
          <p className="text-xs text-[#718096] dark:text-slate-400">
            Understand automation performance, operational efficiency, AI usage, and business outcomes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {/* Date Range */}
          <div className="inline-flex rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] p-0.5">
            {[7, 14, 30, 90].map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => {
                  setCustomMode(false)
                  setDays(w)
                }}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  !customMode && days === w
                    ? 'bg-[#0095D4] text-white'
                    : 'text-[#718096] hover:text-[#172033] dark:hover:text-white'
                }`}
              >
                {w}d
              </button>
            ))}
            <button
              type="button"
              onClick={() => setCustomMode((v) => !v)}
              className={`rounded-md px-2.5 py-1 font-medium transition ${
                customMode ? 'bg-[#0095D4] text-white' : 'text-[#718096] hover:text-[#172033] dark:hover:text-white'
              }`}
            >
              Custom
            </button>
          </div>

          {customMode && (
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] px-2 py-1 text-xs"
              />
              <span className="text-[#718096]">to</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] px-2 py-1 text-xs"
              />
            </div>
          )}

          {/* Workflow Selector */}
          <select
            value={workflowId}
            onChange={(e) => setWorkflowId(e.target.value)}
            aria-label="Filter by workflow"
            className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] px-2.5 py-1.5 text-xs"
          >
            <option value="">All Workflows</option>
            {availableWorkflows.map((w: any) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>

          {/* Module Selector */}
          <select
            value={moduleFilter}
            onChange={(e) => setModuleFilter(e.target.value)}
            aria-label="Filter by business module"
            className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] px-2.5 py-1.5 text-xs"
          >
            <option value="ALL">All Modules</option>
            <option value="CUSTOMER_OPS">Customer Ops</option>
            <option value="INVOICE_OPS">Invoice Ops</option>
            <option value="WORKFLOWS">Workflows</option>
          </select>

          {/* Environment Selector */}
          <select
            value={environment}
            onChange={(e) => setEnvironment(e.target.value)}
            aria-label="Filter by environment"
            className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] px-2.5 py-1.5 text-xs"
          >
            <option value="production">Production</option>
            <option value="sandbox">Sandbox</option>
            <option value="ALL">All Environments</option>
          </select>

          <button
            type="button"
            onClick={() => void workspaceQ.refetch()}
            disabled={workspaceQ.isFetching}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] px-3 py-1.5 font-medium hover:bg-slate-50 dark:hover:bg-white/5"
          >
            <RefreshCw className={`size-3.5 ${workspaceQ.isFetching ? 'animate-spin' : ''}`} />
            Refresh
          </button>

          <button
            type="button"
            onClick={() => handleExport('csv')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0095D4] text-white px-3 py-1.5 font-semibold hover:bg-[#007fb5]"
          >
            <Download className="size-3.5" />
            Export Report
          </button>
        </div>
      </div>

      {/* Secondary Navigation (7 Tabs) */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-[#E7ECF2] dark:border-white/10 pb-px">
        {ANALYTICS_TABS.map((t) => {
          const Icon = t.icon
          const active = activeTab === t.id
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-medium transition ${
                active
                  ? 'border-[#0095D4] text-[#0095D4]'
                  : 'border-transparent text-[#718096] hover:text-[#172033] dark:hover:text-white'
              }`}
            >
              <Icon className="size-3.5" />
              {t.label}
            </button>
          )
        })}
      </div>

      {/* Loading / Error State */}
      {workspaceQ.isLoading && (
        <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] p-10 text-center text-xs text-[#718096]">
          Loading analytics workspace...
        </div>
      )}

      {workspaceQ.isError && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 p-4 text-xs text-rose-700 dark:text-rose-300">
          Failed to load analytics: {(workspaceQ.error as Error).message}
        </div>
      )}

      {/* Active Tab Content */}
      {data && (
        <>
          {activeTab === 'overview' && <AnalyticsOverviewTab data={data} basePath={basePath} />}
          {activeTab === 'workflows' && <WorkflowPerformanceTab data={data} basePath={basePath} />}
          {activeTab === 'customer-ops' && <CustomerOpsTab data={data} basePath={basePath} />}
          {activeTab === 'invoice-ops' && <InvoiceOpsTab data={data} basePath={basePath} />}
          {activeTab === 'ai' && <AiPerformanceTab data={data} basePath={basePath} />}
          {activeTab === 'costs' && <CostEfficiencyTab data={data} basePath={basePath} />}
          {activeTab === 'trends' && (
            <TrendsReportsTab
              data={data}
              outboxItems={outboxItems}
              outboxCounts={outboxCounts}
              outboxStatus={outboxStatus}
              onOutboxStatusChange={setOutboxStatus}
              onSelectOutboxEvent={setSelectedEvent}
              onDispatchOutbox={() => dispatchMut.mutate()}
              dispatchPending={dispatchMut.isPending}
              onExport={handleExport}
            />
          )}
        </>
      )}

      {/* Outbox Event Details & Replay Drawer */}
      <ApprovalDrawer
        open={Boolean(selectedEvent)}
        title={selectedEvent ? `Outbox Event — ${selectedEvent.event_type}` : 'Outbox Event'}
        subtitle={selectedEvent ? `Status: ${selectedEvent.status} · Attempts: ${selectedEvent.attempts}` : undefined}
        onClose={() => setSelectedEvent(null)}
      >
        {selectedEvent && (
          <div className="space-y-3 text-xs">
            {selectedEvent.last_error && (
              <div className="rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-500/10 p-3 text-rose-700 dark:text-rose-300">
                <p className="font-semibold">Last Error</p>
                <p className="mt-0.5">{selectedEvent.last_error}</p>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <p className="text-[11px] text-[#718096]">Entity</p>
                <p className="font-mono font-semibold">{selectedEvent.entity_type}</p>
              </div>
              <div>
                <p className="text-[11px] text-[#718096]">Processed At</p>
                <p className="font-mono">{selectedEvent.processed_at || 'Pending'}</p>
              </div>
            </div>
            <div>
              <p className="text-[11px] text-[#718096]">Payload</p>
              <pre className="mt-1 rounded-xl bg-slate-50 dark:bg-white/5 border border-[#E7ECF2] dark:border-white/10 p-3 font-mono text-[11px] overflow-x-auto">
                {JSON.stringify(selectedEvent.payload || {}, null, 2)}
              </pre>
            </div>
            {selectedEvent.status !== 'DISPATCHED' && (
              <button
                type="button"
                onClick={() => replayMut.mutate(selectedEvent.id)}
                disabled={replayMut.isPending}
                className="w-full rounded-xl bg-[#0095D4] text-white py-2 font-semibold hover:bg-[#007fb5] transition"
              >
                Replay Event Now
              </button>
            )}
          </div>
        )}
      </ApprovalDrawer>
    </div>
  )
}
