import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useParams } from 'react-router-dom'
import { ArrowLeftIcon } from '@heroicons/react/24/outline'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'
import { WorkflowBuilder, WorkflowValidationPanel } from '@/components/flowpilot/WorkflowBuilder'
import {
  ExecutionTimeline,
  WorkflowCreateDialog,
  WorkflowEmptyState,
  WorkflowExecutionTable,
  WorkflowLoadingState,
  WorkflowLogs,
  WorkflowPageHeader,
  WorkflowStatusBadge,
  WorkflowSummaryCards,
  WorkflowTable,
  WorkflowVersionHistory,
} from '@/components/flowpilot/WorkflowManagementComponents'
import type {
  WorkflowDefinitionItem,
  WorkflowExecutionItem,
  WorkflowGraph,
} from '@/components/flowpilot/workflowTypes'

type DetailTab = 'overview' | 'builder' | 'executions' | 'logs' | 'versions' | 'settings'

export default function AutomationsIntegrationsPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const { workflowId } = useParams<{ workflowId?: string }>()

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [sortBy, setSortBy] = useState('updated')
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [createOpen, setCreateOpen] = useState(false)
  const [activeWorkflowId, setActiveWorkflowId] = useState<string | null>(workflowId || null)

  useEffect(() => {
    if (workflowId) setActiveWorkflowId(workflowId)
  }, [workflowId])
  const [detailTab, setDetailTab] = useState<DetailTab>('builder')
  const [draftGraph, setDraftGraph] = useState<WorkflowGraph | null>(null)
  const [validationResult, setValidationResult] = useState<{ valid: boolean; errors: string[]; warnings: string[] } | null>(null)
  const [testResult, setTestResult] = useState<{ mode: string; node_results: Array<{ node_id: string; label: string; status: string; note: string }> } | null>(null)
  const [inspectedExecution, setInspectedExecution] = useState<WorkflowExecutionItem | null>(null)

  const wfQ = useQuery({
    queryKey: ['fp-workflows'],
    queryFn: () =>
      api.get<{
        summary?: {
          total_workflows: number
          active_workflows: number
          draft_workflows: number
          executions_today: number
          successful_executions: number
          failed_executions: number
        }
        definitions: WorkflowDefinitionItem[]
        executions: WorkflowExecutionItem[]
      }>('/flowpilot/workflows'),
  })

  const detailQ = useQuery({
    queryKey: ['fp-workflow-detail', activeWorkflowId],
    enabled: Boolean(activeWorkflowId),
    queryFn: () =>
      api.get<{ workflow: WorkflowDefinitionItem; executions: WorkflowExecutionItem[] }>(
        `/flowpilot/workflows/${activeWorkflowId}`
      ),
  })

  const invalidateAll = () => {
    void qc.invalidateQueries({ queryKey: ['fp-workflows'] })
    if (activeWorkflowId) void qc.invalidateQueries({ queryKey: ['fp-workflow-detail', activeWorkflowId] })
  }

  const createMut = useMutation({
    mutationFn: async (payload: {
      name: string
      description: string
      category: string
      trigger_type: string
      requires_approval: boolean
      graph?: WorkflowGraph
      duplicateFromId?: string
    }) => {
      if (payload.duplicateFromId) {
        return api.post<WorkflowDefinitionItem>(`/flowpilot/workflows/${payload.duplicateFromId}/duplicate`, {})
      }
      return api.post<WorkflowDefinitionItem>('/flowpilot/workflows', {
        name: payload.name,
        description: payload.description,
        category: payload.category,
        trigger_type: payload.trigger_type,
        lifecycle_status: 'DRAFT',
        requires_approval: payload.requires_approval,
        graph: payload.graph,
      })
    },
    onSuccess: (created) => {
      toast.ok('Draft workflow created')
      setCreateOpen(false)
      invalidateAll()
      if (created?.id) {
        setActiveWorkflowId(created.id)
        setDraftGraph(created.graph || { nodes: [], edges: [] })
        setDetailTab('builder')
      }
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const saveMut = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Record<string, unknown> }) =>
      api.patch<WorkflowDefinitionItem>(`/flowpilot/workflows/${id}`, payload),
    onSuccess: () => {
      toast.ok('Workflow saved')
      invalidateAll()
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const validateMut = useMutation({
    mutationFn: (id: string) =>
      api.post<{ valid: boolean; errors: string[]; warnings: string[] }>(`/flowpilot/workflows/${id}/validate`, {}),
    onSuccess: (res) => setValidationResult(res),
    onError: (e: Error) => toast.err(e.message),
  })

  const testMut = useMutation({
    mutationFn: (id: string) =>
      api.post<{ mode: string; validation: { valid: boolean; errors: string[]; warnings: string[] }; node_results: Array<{ node_id: string; label: string; status: string; note: string }> }>(
        `/flowpilot/workflows/${id}/test`,
        {}
      ),
    onSuccess: (res) => {
      setValidationResult(res.validation)
      setTestResult({ mode: res.mode, node_results: res.node_results })
      toast.ok('Dry-run test completed')
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const publishMut = useMutation({
    mutationFn: (id: string) => api.post<WorkflowDefinitionItem>(`/flowpilot/workflows/${id}/publish`, {}),
    onSuccess: () => {
      toast.ok('Workflow published')
      invalidateAll()
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const runMut = useMutation({
    mutationFn: (id: string) =>
      api.post<{ id: string; status: string }>(`/flowpilot/workflows/${id}/execute`, {
        idempotency_key: `manual-${id}-${Math.floor(Date.now() / 5000)}`,
      }),
    onSuccess: (res) => {
      toast.ok(`Execution ${res.status}`)
      invalidateAll()
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const dupMut = useMutation({
    mutationFn: (id: string) => api.post(`/flowpilot/workflows/${id}/duplicate`, {}),
    onSuccess: () => {
      toast.ok('Workflow duplicated as Draft')
      invalidateAll()
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const delMut = useMutation({
    mutationFn: (id: string) => api.del(`/flowpilot/workflows/${id}`),
    onSuccess: () => {
      toast.ok('Workflow deleted')
      invalidateAll()
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const retryExecMut = useMutation({
    mutationFn: (id: string) => api.post(`/flowpilot/workflow-executions/${id}/retry`, {}),
    onSuccess: () => {
      toast.ok('Execution retried')
      invalidateAll()
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const cancelExecMut = useMutation({
    mutationFn: (id: string) => api.post(`/flowpilot/workflow-executions/${id}/cancel`, {}),
    onSuccess: () => {
      toast.ok('Execution cancelled')
      invalidateAll()
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const definitions = useMemo(() => wfQ.data?.definitions || [], [wfQ.data])
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const rows = definitions.filter((w) => {
      if (statusFilter && w.lifecycle_status.toUpperCase() !== statusFilter.toUpperCase()) return false
      if (q && !w.name.toLowerCase().includes(q) && !(w.description || '').toLowerCase().includes(q)) return false
      return true
    })
    return [...rows].sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name)
      if (sortBy === 'executions') return b.executions_count - a.executions_count
      return (b.updated_at || '').localeCompare(a.updated_at || '')
    })
  }, [definitions, search, statusFilter, sortBy])

  const openWorkflow = (w: WorkflowDefinitionItem) => {
    setActiveWorkflowId(w.id)
    setDraftGraph(w.graph || { nodes: [], edges: [] })
    setValidationResult(null)
    setTestResult(null)
    setInspectedExecution(null)
    setDetailTab('builder')
  }

  const activeWf = detailQ.data?.workflow
  const activeExecs = detailQ.data?.executions || []
  const currentGraph = draftGraph || activeWf?.graph || { nodes: [], edges: [] }

  if (activeWorkflowId && activeWf) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                setActiveWorkflowId(null)
                setDraftGraph(null)
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2.5 py-1.5 text-xs font-medium hover:border-[#0095D4]"
            >
              <ArrowLeftIcon className="size-3.5" /> Workflows
            </button>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-semibold text-[#172033] dark:text-white">{activeWf.name}</h1>
                <WorkflowStatusBadge status={activeWf.lifecycle_status} />
              </div>
              <p className="text-xs text-[#718096]">{activeWf.category} · Trigger: {activeWf.trigger_type}</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] p-0.5 text-xs">
            {(['overview', 'builder', 'executions', 'logs', 'versions', 'settings'] as DetailTab[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setDetailTab(t)}
                className={`rounded-md px-3 py-1 capitalize font-medium transition ${
                  detailTab === t ? 'bg-white dark:bg-white/10 text-[#0095D4] font-semibold' : 'text-[#718096]'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        {detailTab === 'overview' && (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
            <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-1.5">
              <p className="text-[#718096]">Status &amp; Approval</p>
              <p className="font-semibold text-[#172033] dark:text-white">{activeWf.lifecycle_status}</p>
              <p className="text-[#718096]">{activeWf.requires_approval ? 'Human approval required' : 'Auto-execute enabled'}</p>
            </div>
            <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-1.5">
              <p className="text-[#718096]">Execution Summary</p>
              <p className="font-semibold text-[#172033] dark:text-white">{activeWf.executions_count} total runs</p>
              <p className="text-[#718096]">Success rate: {activeWf.success_rate !== null ? `${activeWf.success_rate}%` : '—'}</p>
            </div>
            <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-1.5">
              <p className="text-[#718096]">Owner &amp; Modified</p>
              <p className="font-semibold text-[#172033] dark:text-white">{activeWf.owner_name}</p>
              <p className="text-[#718096]">{activeWf.updated_at ? new Date(activeWf.updated_at).toLocaleString() : '—'}</p>
            </div>
          </div>
        )}

        {detailTab === 'builder' && (
          <div className="space-y-3">
            <WorkflowBuilder
              workflowName={activeWf.name}
              graph={currentGraph}
              saving={saveMut.isPending}
              canEdit={true}
              canPublish={true}
              onChange={setDraftGraph}
              onSave={() => saveMut.mutate({ id: activeWf.id, payload: { graph: currentGraph } })}
              onValidate={async () => {
                await saveMut.mutateAsync({ id: activeWf.id, payload: { graph: currentGraph } })
                validateMut.mutate(activeWf.id)
              }}
              onTest={async () => {
                await saveMut.mutateAsync({ id: activeWf.id, payload: { graph: currentGraph } })
                testMut.mutate(activeWf.id)
              }}
              onPublish={async () => {
                await saveMut.mutateAsync({ id: activeWf.id, payload: { graph: currentGraph } })
                publishMut.mutate(activeWf.id)
              }}
            />
            <WorkflowValidationPanel validation={validationResult} testResult={testResult} />
          </div>
        )}

        {detailTab === 'executions' && (
          <div className="space-y-3">
            <WorkflowExecutionTable
              executions={activeExecs}
              onInspect={setInspectedExecution}
              onRetry={(id) => retryExecMut.mutate(id)}
              onCancel={(id) => cancelExecMut.mutate(id)}
            />
            <ExecutionTimeline execution={inspectedExecution} onClose={() => setInspectedExecution(null)} />
          </div>
        )}

        {detailTab === 'logs' && <WorkflowLogs executions={activeExecs} />}

        {detailTab === 'versions' && (
          <WorkflowVersionHistory
            versions={activeWf.versions || []}
            onRestore={(v) => {
              setDraftGraph(v.graph)
              saveMut.mutate({ id: activeWf.id, payload: { graph: v.graph, change_summary: `Restored v${v.version}` } })
              setDetailTab('builder')
            }}
          />
        )}

        {detailTab === 'settings' && (
          <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3 max-w-xl text-xs">
            <h3 className="text-sm font-semibold text-[#172033] dark:text-white">Reliability &amp; Governance Settings</h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[#718096] mb-1">Retry Limit</label>
                <input
                  type="number"
                  defaultValue={activeWf.settings?.retry_limit ?? activeWf.retry_limit}
                  onBlur={(e) => saveMut.mutate({ id: activeWf.id, payload: { retry_limit: Number(e.target.value) } })}
                  className="w-full rounded border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="block text-[#718096] mb-1">Timeout (seconds)</label>
                <input
                  type="number"
                  defaultValue={activeWf.settings?.timeout_seconds ?? 120}
                  onBlur={(e) =>
                    saveMut.mutate({
                      id: activeWf.id,
                      payload: { settings: { ...activeWf.settings, timeout_seconds: Number(e.target.value) } },
                    })
                  }
                  className="w-full rounded border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2.5 py-1.5"
                />
              </div>
            </div>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={activeWf.requires_approval}
                onChange={(e) => saveMut.mutate({ id: activeWf.id, payload: { requires_approval: e.target.checked } })}
              />
              Require human approval gate before outbound/financial execution
            </label>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <WorkflowPageHeader
        search={search}
        statusFilter={statusFilter}
        sortBy={sortBy}
        isFetching={wfQ.isFetching}
        onSearch={setSearch}
        onStatus={setStatusFilter}
        onSort={setSortBy}
        onRefresh={() => void wfQ.refetch()}
        onCreate={() => setCreateOpen(true)}
      />

      <WorkflowSummaryCards summary={wfQ.data?.summary} onFilterStatus={setStatusFilter} />

      {wfQ.isLoading ? (
        <WorkflowLoadingState />
      ) : filtered.length === 0 ? (
        <WorkflowEmptyState onCreate={() => setCreateOpen(true)} />
      ) : (
        <WorkflowTable
          items={filtered}
          selectedIds={selectedIds}
          onToggleSelect={(id) =>
            setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
          }
          onToggleSelectAll={() =>
            setSelectedIds((prev) => (prev.length === filtered.length ? [] : filtered.map((w) => w.id)))
          }
          onOpen={openWorkflow}
          onRun={(id) => runMut.mutate(id)}
          onToggleActive={(w) =>
            saveMut.mutate({
              id: w.id,
              payload: { is_active: !w.is_active, lifecycle_status: !w.is_active ? 'ACTIVE' : 'PAUSED' },
            })
          }
          onDuplicate={(id) => dupMut.mutate(id)}
          onArchive={(id) => saveMut.mutate({ id, payload: { is_active: false, lifecycle_status: 'ARCHIVED' } })}
          onDelete={(w) => {
            if (window.confirm(`Delete workflow "${w.name}"?`)) delMut.mutate(w.id)
          }}
          onBulkStatus={(active) => {
            selectedIds.forEach((id) =>
              saveMut.mutate({ id, payload: { is_active: active, lifecycle_status: active ? 'ACTIVE' : 'PAUSED' } })
            )
            setSelectedIds([])
          }}
        />
      )}

      <WorkflowExecutionTable
        executions={wfQ.data?.executions || []}
        onInspect={setInspectedExecution}
        onRetry={(id) => retryExecMut.mutate(id)}
        onCancel={(id) => cancelExecMut.mutate(id)}
      />
      <ExecutionTimeline execution={inspectedExecution} onClose={() => setInspectedExecution(null)} />

      <WorkflowCreateDialog
        open={createOpen}
        existingWorkflows={definitions}
        onClose={() => setCreateOpen(false)}
        onSubmit={(payload) => createMut.mutate(payload)}
      />
    </div>
  )
}
