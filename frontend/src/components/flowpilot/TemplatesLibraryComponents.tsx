import { useState } from 'react'
import {
  ArrowPathIcon,
  BookmarkIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
  EyeIcon,
  PlusIcon,
  RocketLaunchIcon,
  Squares2X2Icon,
  ListBulletIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline'
import { BookmarkIcon as BookmarkSolidIcon } from '@heroicons/react/24/solid'
import type { WorkflowGraph } from './workflowTypes'

export interface WorkflowTemplateItem {
  id: string
  key: string
  name: string
  description: string
  business_problem: string
  category: string
  trigger_type: string
  complexity: string
  status: string
  visibility: string
  version: number
  author: string
  featured: boolean
  is_favorite: boolean
  requires_approval: boolean
  required_integrations: string[]
  required_data_sources: string[]
  required_permissions: string[]
  steps_count: number
  steps: Array<{
    id: string
    step_name: string
    purpose: string
    node_type: string
    category: string
    inputs: string[]
    outputs: string[]
    dependencies: string[]
  }>
  graph: WorkflowGraph
  config_fields: Array<{ key: string; label: string; type: string; default: string | number }>
  updated_at: string | null
  integration_readiness?: Array<{
    provider: string
    connected: boolean
    connection: { id: string; name: string; status: string } | null
  }>
}

export function TemplateLoadingState() {
  return (
    <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-10 text-center text-xs text-[#718096]">
      <ArrowPathIcon className="size-5 mx-auto mb-2 animate-spin text-[#00BFFF]" />
      Loading automation templates...
    </div>
  )
}

export function TemplateEmptyState({ onReset }: { onReset: () => void }) {
  return (
    <div className="rounded-lg border border-dashed border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-10 text-center space-y-2.5">
      <p className="text-sm font-semibold text-[#172033] dark:text-white">No matching templates</p>
      <p className="text-xs text-[#718096]">Try adjusting your search query, category, complexity, or favorites filter.</p>
      <button type="button" onClick={onReset} className="rounded-lg border border-[#E7ECF2] dark:border-white/10 px-3 py-1.5 text-xs font-medium text-[#0095D4]">
        Clear filters
      </button>
    </div>
  )
}

export function TemplatesPageHeader({
  total,
  search,
  sortBy,
  viewMode,
  isFetching,
  onSearch,
  onSort,
  onViewMode,
  onRefresh,
  onCreateCustom,
}: {
  total: number
  search: string
  sortBy: string
  viewMode: 'grid' | 'list'
  isFetching: boolean
  onSearch: (v: string) => void
  onSort: (v: string) => void
  onViewMode: (m: 'grid' | 'list') => void
  onRefresh: () => void
  onCreateCustom: () => void
}) {
  return (
    <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
      <div>
        <div className="flex items-center gap-2">
          <h1 className="text-xl font-semibold tracking-tight text-[#172033] dark:text-white">Templates</h1>
          <span className="rounded-full bg-[#00BFFF]/10 px-2 py-0.5 text-[11px] font-semibold text-[#0095D4]">
            {total} available
          </span>
        </div>
        <p className="text-xs text-[#718096] dark:text-slate-400">
          Discover and deploy ready-made automations for your business operations.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <input
          type="text"
          value={search}
          onChange={(e) => onSearch(e.target.value)}
          placeholder="Search templates, nodes, integrations..."
          className="w-56 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-3 py-1.5 focus:border-[#0095D4] focus:outline-none"
        />
        <select value={sortBy} onChange={(e) => onSort(e.target.value)} className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2.5 py-1.5">
          <option value="featured">Sort: Featured</option>
          <option value="name">Sort: Name</option>
          <option value="steps">Sort: Steps</option>
        </select>
        <div className="inline-flex rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-0.5">
          <button type="button" onClick={() => onViewMode('grid')} aria-label="Grid view" className={`rounded p-1 ${viewMode === 'grid' ? 'bg-[#00BFFF]/12 text-[#0095D4]' : 'text-[#718096]'}`}>
            <Squares2X2Icon className="size-4" />
          </button>
          <button type="button" onClick={() => onViewMode('list')} aria-label="List view" className={`rounded p-1 ${viewMode === 'list' ? 'bg-[#00BFFF]/12 text-[#0095D4]' : 'text-[#718096]'}`}>
            <ListBulletIcon className="size-4" />
          </button>
        </div>
        <button type="button" onClick={onRefresh} className="inline-flex items-center gap-1 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2.5 py-1.5 font-medium">
          <ArrowPathIcon className={`size-3.5 ${isFetching ? 'animate-spin text-[#00BFFF]' : ''}`} />
          Refresh
        </button>
        <button type="button" onClick={onCreateCustom} className="inline-flex items-center gap-1 rounded-lg bg-[#0095D4] hover:bg-[#0082ba] px-3 py-1.5 font-semibold text-white">
          <PlusIcon className="size-3.5" /> Create Custom Workflow
        </button>
      </div>
    </div>
  )
}

export function TemplateCategoryNavigation({
  categories,
  activeCategory,
  favoritesOnly,
  onSelectCategory,
  onToggleFavorites,
}: {
  categories: Array<{ name: string; count: number }>
  activeCategory: string
  favoritesOnly: boolean
  onSelectCategory: (cat: string) => void
  onToggleFavorites: () => void
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      <button
        type="button"
        onClick={() => onSelectCategory('All')}
        className={`rounded-full border px-3 py-1 font-medium transition ${
          activeCategory === 'All' && !favoritesOnly
            ? 'border-[#0095D4] bg-[#00BFFF]/10 text-[#0095D4] font-semibold'
            : 'border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] text-[#718096]'
        }`}
      >
        All
      </button>
      <button
        type="button"
        onClick={onToggleFavorites}
        className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 font-medium transition ${
          favoritesOnly
            ? 'border-amber-400 bg-amber-500/10 text-amber-700 dark:text-amber-300 font-semibold'
            : 'border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] text-[#718096]'
        }`}
      >
        <BookmarkIcon className="size-3.5" /> Favorites
      </button>
      {categories.map((c) => (
        <button
          key={c.name}
          type="button"
          onClick={() => onSelectCategory(c.name)}
          className={`rounded-full border px-3 py-1 font-medium transition ${
            activeCategory === c.name && !favoritesOnly
              ? 'border-[#0095D4] bg-[#00BFFF]/10 text-[#0095D4] font-semibold'
              : 'border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] text-[#718096] hover:border-[#0095D4]/50'
          }`}
        >
          {c.name} <span className="opacity-70">({c.count})</span>
        </button>
      ))}
    </div>
  )
}

export function TemplateCard({
  tpl,
  onPreview,
  onUse,
  onToggleFavorite,
}: {
  tpl: WorkflowTemplateItem
  onPreview: (t: WorkflowTemplateItem) => void
  onUse: (t: WorkflowTemplateItem) => void
  onToggleFavorite: (t: WorkflowTemplateItem) => void
}) {
  return (
    <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 flex flex-col justify-between gap-3 hover:border-[#0095D4]/60 transition">
      <div className="space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
              <span className="rounded bg-[#00BFFF]/10 px-1.5 py-0.5 font-semibold text-[#0095D4]">{tpl.category}</span>
              <span className="rounded bg-slate-100 dark:bg-white/10 px-1.5 py-0.5 text-[#718096]">{tpl.complexity}</span>
              <span className="rounded bg-emerald-500/10 px-1.5 py-0.5 font-semibold text-emerald-700 dark:text-emerald-400">{tpl.status}</span>
            </div>
            <h3 className="text-sm font-semibold text-[#172033] dark:text-white truncate">{tpl.name}</h3>
          </div>
          <button
            type="button"
            onClick={() => onToggleFavorite(tpl)}
            aria-label={tpl.is_favorite ? 'Remove favorite' : 'Save to favorites'}
            className="text-[#718096] hover:text-amber-500 shrink-0"
          >
            {tpl.is_favorite ? <BookmarkSolidIcon className="size-4 text-amber-500" /> : <BookmarkIcon className="size-4" />}
          </button>
        </div>

        <p className="text-xs text-[#718096] dark:text-slate-400 line-clamp-2">{tpl.description}</p>

        <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[10px] text-[#718096]">
          <span>{tpl.steps_count} steps</span>
          <span>•</span>
          <span>v{tpl.version}</span>
          <span>•</span>
          <span>{tpl.author}</span>
        </div>

        {tpl.required_integrations.length > 0 && (
          <div className="flex flex-wrap gap-1 pt-0.5">
            {tpl.required_integrations.map((intg) => (
              <span key={intg} className="rounded border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-1.5 py-0.5 text-[10px] font-mono text-[#172033] dark:text-slate-300">
                {intg}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E7ECF2] dark:border-white/10 text-xs">
        <button
          type="button"
          onClick={() => onPreview(tpl)}
          className="inline-flex items-center gap-1 rounded-md border border-[#E7ECF2] dark:border-white/10 px-2.5 py-1 font-medium text-[#172033] dark:text-slate-200 hover:border-[#0095D4]"
        >
          <EyeIcon className="size-3.5" /> Preview
        </button>
        <button
          type="button"
          onClick={() => onUse(tpl)}
          className="inline-flex items-center gap-1 rounded-md bg-[#0095D4] hover:bg-[#0082ba] px-3 py-1 font-semibold text-white"
        >
          <RocketLaunchIcon className="size-3.5" /> Use Template
        </button>
      </div>
    </div>
  )
}

export function TemplateWorkflowDiagram({ graph }: { graph: WorkflowGraph }) {
  return (
    <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] p-3 overflow-x-auto">
      <div className="flex items-center gap-2 min-w-max">
        {(graph.nodes || []).map((n, idx) => (
          <div key={n.id} className="flex items-center gap-2">
            <div className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-3 py-2 w-44">
              <p className="text-[9px] font-semibold uppercase text-[#0095D4]">{n.data.category}</p>
              <p className="text-xs font-semibold text-[#172033] dark:text-white truncate">{n.data.label}</p>
            </div>
            {idx < (graph.nodes || []).length - 1 && <span className="text-[#0095D4] font-bold">&rarr;</span>}
          </div>
        ))}
      </div>
    </div>
  )
}

export function TemplatePreviewDrawer({
  tpl,
  onClose,
  onUse,
}: {
  tpl: WorkflowTemplateItem | null
  onClose: () => void
  onUse: (t: WorkflowTemplateItem) => void
}) {
  if (!tpl) return null
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/40 backdrop-blur-xs">
      <div className="w-full max-w-2xl bg-white dark:bg-[#101A2B] h-full overflow-y-auto p-6 shadow-2xl space-y-5 text-xs">
        <div className="flex items-start justify-between gap-3 border-b border-[#E7ECF2] dark:border-white/10 pb-3">
          <div>
            <span className="rounded bg-[#00BFFF]/10 px-2 py-0.5 text-[10px] font-semibold text-[#0095D4]">{tpl.category}</span>
            <h2 className="mt-1.5 text-lg font-semibold text-[#172033] dark:text-white">{tpl.name}</h2>
            <p className="text-[#718096]">{tpl.description}</p>
          </div>
          <button type="button" onClick={onClose} className="text-[#718096] hover:text-[#172033]">
            <XMarkIcon className="size-5" />
          </button>
        </div>

        <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] p-3.5 space-y-1">
          <p className="font-semibold text-[#172033] dark:text-white">Business Problem Solved</p>
          <p className="text-[#718096]">{tpl.business_problem}</p>
        </div>

        <div className="space-y-2">
          <p className="font-semibold text-[#172033] dark:text-white">Workflow Diagram</p>
          <TemplateWorkflowDiagram graph={tpl.graph} />
        </div>

        <div className="space-y-2">
          <p className="font-semibold text-[#172033] dark:text-white">Workflow Steps ({tpl.steps.length})</p>
          <div className="space-y-1.5">
            {tpl.steps.map((s, i) => (
              <div key={s.id} className="rounded-md border border-[#E7ECF2] dark:border-white/10 p-2.5 flex items-start justify-between gap-3">
                <div>
                  <p className="font-semibold text-[#172033] dark:text-white">{i + 1}. {s.step_name}</p>
                  <p className="text-[11px] text-[#718096]">{s.purpose}</p>
                </div>
                <span className="rounded bg-slate-100 dark:bg-white/10 px-1.5 py-0.5 text-[10px] font-mono">{s.node_type}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 p-3 space-y-1.5">
            <p className="font-semibold text-[#172033] dark:text-white">Required Integrations</p>
            {(tpl.integration_readiness || tpl.required_integrations.map((p) => ({ provider: p, connected: false }))).map((r) => (
              <div key={r.provider} className="flex items-center justify-between">
                <span className="font-mono">{r.provider}</span>
                {r.connected ? (
                  <span className="inline-flex items-center gap-1 text-emerald-600 font-medium"><CheckCircleIcon className="size-3.5" /> Connected</span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-amber-600 font-medium"><ExclamationTriangleIcon className="size-3.5" /> Configure in wizard</span>
                )}
              </div>
            ))}
          </div>
          <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 p-3 space-y-1.5">
            <p className="font-semibold text-[#172033] dark:text-white">Permissions &amp; Data Sources</p>
            <p className="text-[#718096]">Permissions: {tpl.required_permissions.join(', ') || 'org:write'}</p>
            <p className="text-[#718096]">Data Sources: {tpl.required_data_sources.join(', ') || 'None'}</p>
            <p className="text-[#718096]">Approval: {tpl.requires_approval ? 'Human approval enabled' : 'Optional'}</p>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-3 border-t border-[#E7ECF2] dark:border-white/10">
          <button type="button" onClick={onClose} className="rounded-lg border border-[#E7ECF2] dark:border-white/10 px-3.5 py-2 font-medium text-[#718096]">Close</button>
          <button type="button" onClick={() => onUse(tpl)} className="rounded-lg bg-[#0095D4] hover:bg-[#0082ba] px-4 py-2 font-semibold text-white">
            Use Template &rarr;
          </button>
        </div>
      </div>
    </div>
  )
}

export function TemplateSetupWizard({
  tpl,
  integrations,
  submitting,
  onClose,
  onInstantiate,
}: {
  tpl: WorkflowTemplateItem | null
  integrations: Array<{ id: string; name: string; provider: string; status: string }>
  submitting: boolean
  onClose: () => void
  onInstantiate: (payload: {
    templateId: string
    name: string
    description: string
    category: string
    selected_integrations: Record<string, string>
    business_rules: Record<string, unknown>
    requires_approval: boolean
    approval_settings: Record<string, unknown>
  }) => void
}) {
  const [step, setStep] = useState(1)
  const [name, setName] = useState(tpl?.name || '')
  const [description, setDescription] = useState(tpl?.description || '')
  const [category, setCategory] = useState(tpl?.category || 'Custom')
  const [selectedIntg, setSelectedIntg] = useState<Record<string, string>>({})
  const [thresholdKes, setThresholdKes] = useState(25000)
  const [confidenceMin, setConfidenceMin] = useState(0.8)
  const [retryLimit, setRetryLimit] = useState(3)
  const [requiresApproval, setRequiresApproval] = useState(tpl?.requires_approval ?? true)
  const [approverRole, setApproverRole] = useState('FINANCE_APPROVER')
  const [slaHours, setSlaHours] = useState(24)

  if (!tpl) return null

  const stepLabels = ['Basic Info', 'Integrations', 'Business Rules', 'Approval', 'Review', 'Create Draft']

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4">
      <div className="w-full max-w-2xl rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 shadow-2xl text-xs space-y-4">
        <div className="flex items-center justify-between border-b border-[#E7ECF2] dark:border-white/10 pb-3">
          <div>
            <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Setup Wizard — {tpl.name}</h2>
            <p className="text-[11px] text-[#718096]">Step {step} of 6: {stepLabels[step - 1]}</p>
          </div>
          <button type="button" onClick={onClose} className="text-[#718096]"><XMarkIcon className="size-4" /></button>
        </div>

        <div className="grid grid-cols-6 gap-1">
          {stepLabels.map((lbl, idx) => (
            <div key={lbl} className={`h-1.5 rounded-full ${idx + 1 <= step ? 'bg-[#00BFFF]' : 'bg-slate-200 dark:bg-white/10'}`} title={lbl} />
          ))}
        </div>

        {step === 1 && (
          <div className="space-y-3">
            <div>
              <label className="block font-medium text-[#718096] mb-1">Workflow Name</label>
              <input type="text" value={name || tpl.name} onChange={(e) => setName(e.target.value)} className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-3 py-2" />
            </div>
            <div>
              <label className="block font-medium text-[#718096] mb-1">Description</label>
              <input type="text" value={description || tpl.description} onChange={(e) => setDescription(e.target.value)} className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-3 py-2" />
            </div>
            <div>
              <label className="block font-medium text-[#718096] mb-1">Category</label>
              <input type="text" value={category || tpl.category} onChange={(e) => setCategory(e.target.value)} className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-3 py-2" />
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-3">
            <p className="text-[#718096]">Select connected integrations for this workflow (secrets remain encrypted in the backend vault).</p>
            {tpl.required_integrations.length === 0 ? (
              <p className="rounded bg-[#F7F9FC] dark:bg-[#0B1220] p-3">No external integrations required for this template.</p>
            ) : (
              tpl.required_integrations.map((prov) => {
                const matching = integrations.filter((i) => i.provider.toUpperCase() === prov.toUpperCase())
                return (
                  <div key={prov} className="flex items-center justify-between gap-3 rounded-lg border border-[#E7ECF2] dark:border-white/10 p-3">
                    <div>
                      <p className="font-semibold text-[#172033] dark:text-white">{prov}</p>
                      <p className="text-[11px] text-[#718096]">{matching.length ? `${matching.length} connection(s) available` : 'No active connection (can skip for draft)'}</p>
                    </div>
                    <select
                      value={selectedIntg[prov] || ''}
                      onChange={(e) => setSelectedIntg((s) => ({ ...s, [prov]: e.target.value }))}
                      className="rounded border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2.5 py-1.5"
                    >
                      <option value="">Skip / Configure later</option>
                      {matching.map((m) => (
                        <option key={m.id} value={m.id}>{m.name} ({m.status})</option>
                      ))}
                    </select>
                  </div>
                )
              })
            )}
          </div>
        )}

        {step === 3 && (
          <div className="grid sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-[#718096] mb-1">Approval Threshold (KES)</label>
              <input type="number" value={thresholdKes} onChange={(e) => setThresholdKes(Number(e.target.value))} className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-3 py-2" />
            </div>
            <div>
              <label className="block font-medium text-[#718096] mb-1">AI Confidence Min</label>
              <input type="number" step="0.05" min="0" max="1" value={confidenceMin} onChange={(e) => setConfidenceMin(Number(e.target.value))} className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-3 py-2" />
            </div>
            <div>
              <label className="block font-medium text-[#718096] mb-1">Max Retries</label>
              <input type="number" min="0" max="10" value={retryLimit} onChange={(e) => setRetryLimit(Number(e.target.value))} className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-3 py-2" />
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-3">
            <label className="inline-flex items-center gap-2 font-medium">
              <input type="checkbox" checked={requiresApproval} onChange={(e) => setRequiresApproval(e.target.checked)} />
              Require human approval before financial or outbound actions
            </label>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-[#718096] mb-1">Approver Role</label>
                <select value={approverRole} onChange={(e) => setApproverRole(e.target.value)} className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2.5 py-2">
                  <option value="FINANCE_APPROVER">Finance Approver</option>
                  <option value="OPS_MANAGER">Operations Manager</option>
                  <option value="ORG_OWNER">Organization Owner</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-[#718096] mb-1">Approval SLA (hours)</label>
                <input type="number" value={slaHours} onChange={(e) => setSlaHours(Number(e.target.value))} className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-3 py-2" />
              </div>
            </div>
          </div>
        )}

        {step >= 5 && (
          <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] p-3.5 space-y-2">
            <p className="font-semibold text-[#172033] dark:text-white">Review Configuration</p>
            <p>Workflow: <strong>{name || tpl.name}</strong> ({tpl.steps_count} nodes)</p>
            <p>Threshold: <strong>KES {thresholdKes.toLocaleString()}</strong> · Confidence: <strong>{confidenceMin}</strong> · Retries: <strong>{retryLimit}</strong></p>
            <p>Approval: <strong>{requiresApproval ? `Required (${approverRole}, ${slaHours}h SLA)` : 'Disabled'}</strong></p>
            <p className="text-[11px] text-[#718096]">This will create a Draft workflow and open it in the Workflows Builder without auto-publishing.</p>
          </div>
        )}

        <div className="flex justify-between pt-3 border-t border-[#E7ECF2] dark:border-white/10">
          <button
            type="button"
            disabled={step === 1}
            onClick={() => setStep((s) => Math.max(1, s - 1))}
            className="rounded-lg border border-[#E7ECF2] dark:border-white/10 px-3 py-1.5 font-medium disabled:opacity-40"
          >
            Back
          </button>
          {step < 6 ? (
            <button
              type="button"
              onClick={() => setStep((s) => Math.min(6, s + 1))}
              className="rounded-lg bg-[#0095D4] hover:bg-[#0082ba] px-4 py-1.5 font-semibold text-white"
            >
              Next &rarr;
            </button>
          ) : (
            <button
              type="button"
              disabled={submitting}
              onClick={() =>
                onInstantiate({
                  templateId: tpl.id,
                  name: name.trim() || tpl.name,
                  description: description.trim() || tpl.description,
                  category: category || tpl.category,
                  selected_integrations: selectedIntg,
                  business_rules: { approval_threshold_kes: thresholdKes, confidence_min: confidenceMin, retry_limit: retryLimit },
                  requires_approval: requiresApproval,
                  approval_settings: { approver_role: approverRole, sla_hours: slaHours },
                })
              }
              className="rounded-lg bg-[#0095D4] hover:bg-[#0082ba] disabled:opacity-50 px-4 py-1.5 font-semibold text-white"
            >
              {submitting ? 'Creating Draft...' : 'Create Workflow Draft'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
