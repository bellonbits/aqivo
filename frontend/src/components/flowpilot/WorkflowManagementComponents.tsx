import { useState } from 'react'
import {
  ArrowPathIcon,
  CheckCircleIcon,
  ClipboardIcon,
  DocumentDuplicateIcon,
  PlayIcon,
  PlusIcon,
  TrashIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline'
import {
  WORKFLOW_TEMPLATES,
  type WorkflowCategory,
  type WorkflowDefinitionItem,
  type WorkflowExecutionItem,
  type WorkflowGraph,
  type WorkflowVersionEntry,
} from './workflowTypes'

export function WorkflowStatusBadge({ status }: { status: string }) {
  const s = (status || 'DRAFT').toUpperCase()
  const cls =
    s === 'ACTIVE' || s === 'COMPLETED' || s === 'PUBLISHED'
      ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/30'
      : s === 'FAILED' || s === 'CANCELLED'
      ? 'bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-500/30'
      : s === 'PAUSED' || s === 'AWAITING_APPROVAL' || s === 'QUEUED' || s === 'RUNNING'
      ? 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-500/30'
      : s === 'ARCHIVED'
      ? 'bg-slate-200/70 dark:bg-white/10 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-white/10'
      : 'bg-sky-500/10 text-[#0095D4] dark:text-[#02CCFE] border-sky-200 dark:border-sky-500/30'
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${cls}`}>
      {s}
    </span>
  )
}

export function WorkflowLoadingState() {
  return (
    <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-10 text-center text-xs text-[#718096]">
      <ArrowPathIcon className="size-5 mx-auto mb-2 animate-spin text-[#00BFFF]" />
      Loading workflows...
    </div>
  )
}

export function WorkflowEmptyState({ onCreate }: { onCreate: () => void }) {
  return (
    <div className="rounded-lg border border-dashed border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-10 text-center space-y-2.5">
      <p className="text-sm font-semibold text-[#172033] dark:text-white">No workflows found</p>
      <p className="text-xs text-[#718096] max-w-md mx-auto">
        Create your first automated workflow from scratch or start with a verified Aqivo Automate blueprint.
      </p>
      <button
        type="button"
        onClick={onCreate}
        className="inline-flex items-center gap-1.5 rounded-lg bg-[#0095D4] hover:bg-[#0082ba] px-3.5 py-2 text-xs font-semibold text-white"
      >
        <PlusIcon className="size-4" /> Create Workflow
      </button>
    </div>
  )
}

export function WorkflowPageHeader({
  search,
  statusFilter,
  sortBy,
  isFetching,
  onSearch,
  onStatus,
  onSort,
  onRefresh,
  onCreate,
}: {
  search: string
  statusFilter: string
  sortBy: string
  isFetching: boolean
  onSearch: (v: string) => void
  onStatus: (v: string) => void
  onSort: (v: string) => void
  onRefresh: () => void
  onCreate: () => void
}) {
  return (
    <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-[#172033] dark:text-white">Workflows</h1>
        <p className="text-xs text-[#718096] dark:text-slate-400">
          Build, automate and monitor your business processes.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <input
          type="text"
          value={search}
          onChange={(e) => onSearch(e.target.value)}
          placeholder="Search workflows..."
          className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-3 py-1.5 focus:border-[#0095D4] focus:outline-none"
        />
        <select
          value={statusFilter}
          onChange={(e) => onStatus(e.target.value)}
          className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2.5 py-1.5"
        >
          <option value="">All Statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="DRAFT">Draft</option>
          <option value="PAUSED">Paused</option>
          <option value="FAILED">Failed</option>
          <option value="ARCHIVED">Archived</option>
        </select>
        <select
          value={sortBy}
          onChange={(e) => onSort(e.target.value)}
          className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2.5 py-1.5"
        >
          <option value="updated">Sort: Last modified</option>
          <option value="name">Sort: Name</option>
          <option value="executions">Sort: Executions</option>
        </select>
        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex items-center gap-1 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2.5 py-1.5 font-medium hover:bg-slate-50 dark:hover:bg-white/5"
        >
          <ArrowPathIcon className={`size-3.5 ${isFetching ? 'animate-spin text-[#00BFFF]' : ''}`} />
          Refresh
        </button>
        <button
          type="button"
          onClick={onCreate}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#0095D4] hover:bg-[#0082ba] px-3.5 py-1.5 font-semibold text-white"
        >
          <PlusIcon className="size-4" /> Create Workflow
        </button>
      </div>
    </div>
  )
}

export function WorkflowSummaryCards({
  summary,
  onFilterStatus,
}: {
  summary?: {
    total_workflows: number
    active_workflows: number
    draft_workflows: number
    executions_today: number
    successful_executions: number
    failed_executions: number
  }
  onFilterStatus: (status: string) => void
}) {
  const cards = [
    { label: 'Total Workflows', value: summary?.total_workflows ?? 0, filter: '', tooltip: 'All active, draft, and paused workflows in this workspace.' },
    { label: 'Active Workflows', value: summary?.active_workflows ?? 0, filter: 'ACTIVE', tooltip: 'Published workflows currently accepting triggers.' },
    { label: 'Draft Workflows', value: summary?.draft_workflows ?? 0, filter: 'DRAFT', tooltip: 'Unpublished workflows in configuration or testing.' },
    { label: 'Executions Today', value: summary?.executions_today ?? 0, filter: '', tooltip: 'Workflow runs recorded since 00:00 UTC today.' },
    { label: 'Successful Executions', value: summary?.successful_executions ?? 0, filter: '', tooltip: 'Completed or policy-gated runs.' },
    { label: 'Failed Executions', value: summary?.failed_executions ?? 0, filter: 'FAILED', tooltip: 'Runs that failed and require inspection or retry.' },
  ]
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
      {cards.map((c) => (
        <button
          key={c.label}
          type="button"
          title={c.tooltip}
          onClick={() => onFilterStatus(c.filter)}
          className="text-left rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-3.5 hover:border-[#0095D4]/60 transition"
        >
          <p className="text-[11px] font-medium text-[#718096] truncate">{c.label}</p>
          <p className="mt-1 text-2xl font-semibold text-[#172033] dark:text-white">{c.value}</p>
        </button>
      ))}
    </div>
  )
}

export function WorkflowTable({
  items,
  selectedIds,
  onToggleSelect,
  onToggleSelectAll,
  onOpen,
  onRun,
  onToggleActive,
  onDuplicate,
  onArchive,
  onDelete,
  onBulkStatus,
}: {
  items: WorkflowDefinitionItem[]
  selectedIds: string[]
  onToggleSelect: (id: string) => void
  onToggleSelectAll: () => void
  onOpen: (w: WorkflowDefinitionItem) => void
  onRun: (id: string) => void
  onToggleActive: (w: WorkflowDefinitionItem) => void
  onDuplicate: (id: string) => void
  onArchive: (id: string) => void
  onDelete: (w: WorkflowDefinitionItem) => void
  onBulkStatus: (active: boolean) => void
}) {
  const [showOwner, setShowOwner] = useState(true)
  const [page, setPage] = useState(1)
  const pageSize = 10
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize))
  const paged = items.slice((page - 1) * pageSize, page * pageSize)

  return (
    <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-[#172033] dark:text-white">Workflow Definitions ({items.length})</span>
          {selectedIds.length > 0 && (
            <div className="flex items-center gap-1.5 rounded-md bg-[#00BFFF]/10 px-2.5 py-1">
              <span className="font-semibold text-[#0095D4]">{selectedIds.length} selected</span>
              <button type="button" onClick={() => onBulkStatus(true)} className="underline text-emerald-700 dark:text-emerald-400">
                Activate
              </button>
              <button type="button" onClick={() => onBulkStatus(false)} className="underline text-amber-700 dark:text-amber-400">
                Pause
              </button>
            </div>
          )}
        </div>
        <label className="inline-flex items-center gap-1.5 text-[11px] text-[#718096] cursor-pointer">
          <input type="checkbox" checked={showOwner} onChange={(e) => setShowOwner(e.target.checked)} />
          Show Owner column
        </label>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[#E7ECF2] dark:border-white/10 text-[11px] text-[#718096]">
            <tr>
              <th className="pb-2 pr-2">
                <input
                  type="checkbox"
                  checked={items.length > 0 && selectedIds.length === items.length}
                  onChange={onToggleSelectAll}
                />
              </th>
              <th className="pb-2 font-medium">Workflow</th>
              <th className="pb-2 font-medium">Category</th>
              <th className="pb-2 font-medium">Trigger</th>
              <th className="pb-2 font-medium">Status</th>
              <th className="pb-2 font-medium">Executions</th>
              <th className="pb-2 font-medium">Success Rate</th>
              {showOwner && <th className="pb-2 font-medium">Owner</th>}
              <th className="pb-2 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E7ECF2] dark:divide-white/5">
            {paged.map((w) => (
              <tr key={w.id} className="hover:bg-[#F7F9FC]/60 dark:hover:bg-white/5">
                <td className="py-2.5 pr-2">
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(w.id)}
                    onChange={() => onToggleSelect(w.id)}
                  />
                </td>
                <td className="py-2.5">
                  <button type="button" onClick={() => onOpen(w)} className="text-left font-semibold text-[#172033] dark:text-white hover:text-[#0095D4]">
                    {w.name}
                  </button>
                  {w.description && <p className="text-[11px] text-[#718096] truncate max-w-xs">{w.description}</p>}
                </td>
                <td className="py-2.5 text-[#718096]">{w.category}</td>
                <td className="py-2.5 font-mono text-[11px] text-[#718096]">{w.trigger_type}</td>
                <td className="py-2.5"><WorkflowStatusBadge status={w.lifecycle_status} /></td>
                <td className="py-2.5">{w.executions_count}</td>
                <td className="py-2.5">{w.success_rate !== null ? `${w.success_rate}%` : '—'}</td>
                {showOwner && <td className="py-2.5 text-[#718096]">{w.owner_name}</td>}
                <td className="py-2.5 text-right space-x-2 whitespace-nowrap">
                  <button type="button" onClick={() => onOpen(w)} className="text-[#0095D4] font-medium hover:underline">
                    Open
                  </button>
                  <button type="button" onClick={() => onRun(w.id)} title="Execute" className="text-emerald-600 hover:underline inline-flex items-center gap-0.5">
                    <PlayIcon className="size-3" /> Run
                  </button>
                  <button type="button" onClick={() => onToggleActive(w)} className="text-[#718096] hover:underline">
                    {w.is_active ? 'Pause' : 'Activate'}
                  </button>
                  <button type="button" onClick={() => onDuplicate(w.id)} title="Duplicate" className="text-[#718096] hover:text-[#172033]">
                    <DocumentDuplicateIcon className="size-3.5 inline" />
                  </button>
                  <button type="button" onClick={() => onArchive(w.id)} className="text-[#718096] hover:underline">
                    Archive
                  </button>
                  <button type="button" onClick={() => onDelete(w)} title="Delete" className="text-rose-600 hover:text-rose-700">
                    <TrashIcon className="size-3.5 inline" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-[11px] text-[#718096]">
          <span>Page {page} of {totalPages}</span>
          <div className="space-x-1.5">
            <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="rounded border px-2 py-0.5 disabled:opacity-40">Prev</button>
            <button type="button" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="rounded border px-2 py-0.5 disabled:opacity-40">Next</button>
          </div>
        </div>
      )}
    </div>
  )
}

export function WorkflowCreateDialog({
  open,
  existingWorkflows,
  onClose,
  onSubmit,
}: {
  open: boolean
  existingWorkflows: WorkflowDefinitionItem[]
  onClose: () => void
  onSubmit: (payload: {
    name: string
    description: string
    category: WorkflowCategory
    trigger_type: string
    requires_approval: boolean
    graph?: WorkflowGraph
    duplicateFromId?: string
  }) => void
}) {
  const [mode, setMode] = useState<'scratch' | 'template' | 'duplicate'>('scratch')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState<WorkflowCategory>('Customer Support')
  const [triggerType, setTriggerType] = useState('EMAIL_RECEIVED')
  const [requiresApproval, setRequiresApproval] = useState(true)
  const [templateId, setTemplateId] = useState(WORKFLOW_TEMPLATES[0].id)
  const [dupId, setDupId] = useState(existingWorkflows[0]?.id || '')

  if (!open) return null

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (mode === 'template') {
      const tpl = WORKFLOW_TEMPLATES.find((t) => t.id === templateId) || WORKFLOW_TEMPLATES[0]
      onSubmit({
        name: name.trim() || tpl.name,
        description: description.trim() || tpl.description,
        category: tpl.category,
        trigger_type: tpl.trigger_type,
        requires_approval: requiresApproval,
        graph: tpl.graph,
      })
      return
    }
    if (mode === 'duplicate' && dupId) {
      onSubmit({
        name: name.trim() || 'Duplicated Workflow',
        description,
        category,
        trigger_type: triggerType,
        requires_approval: requiresApproval,
        duplicateFromId: dupId,
      })
      return
    }
    onSubmit({
      name: name.trim(),
      description: description.trim(),
      category,
      trigger_type: triggerType,
      requires_approval: requiresApproval,
      graph: {
        nodes: [
          {
            id: 'n1',
            x: 80,
            y: 120,
            data: {
              label: triggerType.replace(/_/g, ' '),
              category: 'trigger',
              nodeType: triggerType,
              description: 'Initial workflow trigger',
              config: {},
            },
          },
        ],
        edges: [],
      },
    })
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4">
      <div className="w-full max-w-lg rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 shadow-2xl text-xs">
        <div className="flex items-center justify-between border-b border-[#E7ECF2] dark:border-white/10 pb-3 mb-4">
          <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Create Workflow (Draft)</h2>
          <button type="button" onClick={onClose} className="text-[#718096] hover:text-[#172033]">
            <XMarkIcon className="size-4" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-[#F7F9FC] dark:bg-[#0B1220] p-1 mb-4">
          {([['scratch', 'From Scratch'], ['template', 'From Template'], ['duplicate', 'Duplicate']] as const).map(([m, lbl]) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`rounded-md py-1.5 font-medium transition ${
                mode === m ? 'bg-white dark:bg-white/10 text-[#0095D4] font-semibold shadow-2xs' : 'text-[#718096]'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          {mode === 'template' && (
            <div>
              <label className="block text-[11px] font-medium text-[#718096] mb-1">Blueprint Template</label>
              <select value={templateId} onChange={(e) => setTemplateId(e.target.value)} className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-3 py-2">
                {WORKFLOW_TEMPLATES.map((t) => (
                  <option key={t.id} value={t.id}>{t.name} ({t.category})</option>
                ))}
              </select>
            </div>
          )}

          {mode === 'duplicate' && (
            <div>
              <label className="block text-[11px] font-medium text-[#718096] mb-1">Source Workflow</label>
              <select value={dupId} onChange={(e) => setDupId(e.target.value)} className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-3 py-2">
                {existingWorkflows.map((w) => (
                  <option key={w.id} value={w.id}>{w.name}</option>
                ))}
              </select>
            </div>
          )}

          {mode !== 'duplicate' && (
            <>
              <div>
                <label className="block text-[11px] font-medium text-[#718096] mb-1">Workflow Name</label>
                <input
                  type="text"
                  required={mode === 'scratch'}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Supplier Invoice Approval Flow"
                  className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#718096] mb-1">Description</label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="What does this workflow automate?"
                  className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-3 py-2"
                />
              </div>
              {mode === 'scratch' && (
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-[#718096] mb-1">Category</label>
                    <select value={category} onChange={(e) => setCategory(e.target.value as WorkflowCategory)} className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-2.5 py-2">
                      {['Customer Support', 'Invoice Processing', 'Finance', 'Operations', 'Data Processing', 'Custom'].map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#718096] mb-1">Trigger Type</label>
                    <select value={triggerType} onChange={(e) => setTriggerType(e.target.value)} className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-2.5 py-2">
                      <option value="EMAIL_RECEIVED">Incoming Email</option>
                      <option value="CUSTOMER_COMPLAINT">New Customer Complaint</option>
                      <option value="INVOICE_UPLOADED">New Invoice Received</option>
                      <option value="SCHEDULED">Scheduled Execution</option>
                      <option value="WEBHOOK">Webhook Received</option>
                      <option value="MANUAL">Manual Execution</option>
                      <option value="EXTERNAL_EVENT">External Application Event</option>
                    </select>
                  </div>
                </div>
              )}
              <label className="inline-flex items-center gap-2 text-xs text-[#172033] dark:text-slate-200">
                <input type="checkbox" checked={requiresApproval} onChange={(e) => setRequiresApproval(e.target.checked)} />
                Require human approval before financial/outbound actions
              </label>
            </>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-[#E7ECF2] dark:border-white/10">
            <button type="button" onClick={onClose} className="rounded-lg border border-[#E7ECF2] dark:border-white/10 px-3 py-1.5 font-medium text-[#718096]">Cancel</button>
            <button type="submit" className="rounded-lg bg-[#0095D4] hover:bg-[#0082ba] px-4 py-1.5 font-semibold text-white">Create Draft</button>
          </div>
        </form>
      </div>
    </div>
  )
}

export function WorkflowExecutionTable({
  executions,
  onInspect,
  onRetry,
  onCancel,
}: {
  executions: WorkflowExecutionItem[]
  onInspect: (ex: WorkflowExecutionItem) => void
  onRetry: (id: string) => void
  onCancel: (id: string) => void
}) {
  return (
    <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3">
      <h3 className="text-sm font-semibold text-[#172033] dark:text-white">Execution History</h3>
      {executions.length === 0 ? (
        <p className="text-xs text-[#718096]">No workflow executions recorded yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E7ECF2] dark:border-white/10 text-[11px] text-[#718096]">
              <tr>
                <th className="pb-2 font-medium">Execution ID</th>
                <th className="pb-2 font-medium">Workflow</th>
                <th className="pb-2 font-medium">Trigger</th>
                <th className="pb-2 font-medium">Status</th>
                <th className="pb-2 font-medium">Started</th>
                <th className="pb-2 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E7ECF2] dark:divide-white/5">
              {executions.map((ex) => (
                <tr key={ex.id}>
                  <td className="py-2 font-mono text-[11px]">{ex.id.slice(0, 8)}…</td>
                  <td className="py-2 font-medium">{ex.workflow_name}</td>
                  <td className="py-2 text-[#718096]">{ex.trigger_type}</td>
                  <td className="py-2"><WorkflowStatusBadge status={ex.status} /></td>
                  <td className="py-2 text-[#718096]">{ex.created_at ? new Date(ex.created_at).toLocaleString() : '—'}</td>
                  <td className="py-2 text-right space-x-2">
                    <button type="button" onClick={() => onInspect(ex)} className="text-[#0095D4] hover:underline">Inspect</button>
                    {(ex.status === 'FAILED' || ex.status === 'CANCELLED') && (
                      <button type="button" onClick={() => onRetry(ex.id)} className="text-emerald-600 hover:underline">Retry</button>
                    )}
                    {['PENDING', 'RUNNING', 'AWAITING_APPROVAL'].includes(ex.status) && (
                      <button type="button" onClick={() => onCancel(ex.id)} className="text-rose-600 hover:underline">Cancel</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

export function ExecutionTimeline({
  execution,
  onClose,
}: {
  execution: WorkflowExecutionItem | null
  onClose: () => void
}) {
  if (!execution) return null
  return (
    <div className="rounded-lg border border-[#0095D4]/40 bg-white dark:bg-[#101A2B] p-4 space-y-3 text-xs">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h4 className="font-semibold text-[#172033] dark:text-white">Execution Trace: {execution.id.slice(0, 12)}</h4>
          <WorkflowStatusBadge status={execution.status} />
          <button
            type="button"
            onClick={() => void navigator.clipboard?.writeText(execution.id)}
            title="Copy execution ID"
            className="text-[#718096] hover:text-[#172033]"
          >
            <ClipboardIcon className="size-3.5" />
          </button>
        </div>
        <button type="button" onClick={onClose} className="text-[#718096]">Close</button>
      </div>
      {execution.error_message && (
        <p className="rounded bg-rose-500/10 px-3 py-2 text-rose-700 dark:text-rose-300">{execution.error_message}</p>
      )}
      <div className="space-y-2">
        {(execution.steps_log || []).map((step, idx) => (
          <div key={idx} className="flex items-start gap-2.5 rounded border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] p-2.5">
            <CheckCircleIcon className="size-4 text-[#0095D4] shrink-0 mt-0.5" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-[#172033] dark:text-white">{String(step.step || `Step ${idx + 1}`)}</p>
              <pre className="mt-1 text-[10px] text-[#718096] overflow-x-auto">{JSON.stringify(step, null, 2)}</pre>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

export function WorkflowLogs({ executions }: { executions: WorkflowExecutionItem[] }) {
  return (
    <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-2 text-xs">
      <h3 className="text-sm font-semibold text-[#172033] dark:text-white">Node Execution Logs</h3>
      {executions.length === 0 ? (
        <p className="text-[#718096]">No execution logs recorded.</p>
      ) : (
        <div className="space-y-2">
          {executions.map((ex) => (
            <div key={ex.id} className="rounded border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] p-2.5">
              <div className="flex items-center justify-between mb-1">
                <span className="font-mono text-[11px]">{ex.id}</span>
                <WorkflowStatusBadge status={ex.status} />
              </div>
              <pre className="text-[10px] text-[#718096] overflow-x-auto">{JSON.stringify(ex.steps_log || [], null, 2)}</pre>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export function WorkflowVersionHistory({
  versions,
  onRestore,
}: {
  versions: WorkflowVersionEntry[]
  onRestore: (v: WorkflowVersionEntry) => void
}) {
  return (
    <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3 text-xs">
      <h3 className="text-sm font-semibold text-[#172033] dark:text-white">Version History</h3>
      {versions.length === 0 ? (
        <p className="text-[#718096]">No saved versions yet.</p>
      ) : (
        <div className="divide-y divide-[#E7ECF2] dark:divide-white/10">
          {[...versions].reverse().map((v) => (
            <div key={v.version} className="flex items-center justify-between py-2.5">
              <div>
                <p className="font-semibold text-[#172033] dark:text-white">v{v.version} — {v.summary}</p>
                <p className="text-[11px] text-[#718096]">{v.author} · {new Date(v.created_at).toLocaleString()}</p>
              </div>
              <button type="button" onClick={() => onRestore(v)} className="rounded border border-[#E7ECF2] dark:border-white/10 px-2.5 py-1 font-medium hover:border-[#0095D4]">
                Restore
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
