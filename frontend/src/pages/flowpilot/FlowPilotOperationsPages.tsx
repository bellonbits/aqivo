import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import {
  ClockIcon,
  ExclamationTriangleIcon,
  LinkIcon,
  CircleStackIcon,
  CheckCircleIcon,
} from '@heroicons/react/24/outline'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'
import { ApprovalDrawer } from '@/components/automate/AutomateUI'
import {
  TemplateCard,
  TemplateCategoryNavigation,
  TemplateEmptyState,
  TemplateLoadingState,
  TemplatePreviewDrawer,
  TemplateSetupWizard,
  TemplatesPageHeader,
  type WorkflowTemplateItem,
} from '@/components/flowpilot/TemplatesLibraryComponents'

export function TemplatesPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const navigate = useNavigate()
  const [category, setCategory] = useState('All')
  const [search, setSearch] = useState('')
  const [sortBy, setSortBy] = useState('featured')
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid')
  const [favoritesOnly, setFavoritesOnly] = useState(false)
  const [previewId, setPreviewId] = useState<string | null>(null)
  const [wizardTpl, setWizardTpl] = useState<WorkflowTemplateItem | null>(null)

  const tplQ = useQuery({
    queryKey: ['wf-templates', category, search, favoritesOnly],
    queryFn: () => {
      const qs = new URLSearchParams()
      if (category !== 'All') qs.set('category', category)
      if (search.trim()) qs.set('q', search.trim())
      if (favoritesOnly) qs.set('favorites_only', 'true')
      const suffix = qs.toString() ? `?${qs.toString()}` : ''
      return api.get<{ items: WorkflowTemplateItem[]; total: number }>(`/workflow-templates${suffix}`)
    },
  })

  const catsQ = useQuery({
    queryKey: ['wf-template-categories'],
    queryFn: () => api.get<{ categories: Array<{ name: string; count: number }> }>('/workflow-templates/categories'),
  })

  const detailQ = useQuery({
    queryKey: ['wf-template-detail', previewId],
    enabled: Boolean(previewId),
    queryFn: () => api.get<WorkflowTemplateItem>(`/workflow-templates/${previewId}`),
  })

  const intQ = useQuery({
    queryKey: ['fp-integrations'],
    queryFn: () => api.get<{ items: Array<{ id: string; name: string; provider: string; status: string }> }>('/flowpilot/integrations'),
  })

  const favMut = useMutation({
    mutationFn: (tpl: WorkflowTemplateItem) =>
      tpl.is_favorite
        ? api.del(`/workflow-templates/${tpl.id}/favorite`)
        : api.post(`/workflow-templates/${tpl.id}/favorite`, {}),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['wf-templates'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const instantiateMut = useMutation({
    mutationFn: (p: {
      templateId: string
      name: string
      description: string
      category: string
      selected_integrations: Record<string, string>
      business_rules: Record<string, unknown>
      requires_approval: boolean
      approval_settings: Record<string, unknown>
    }) =>
      api.post<{ workflow_id: string }>(`/workflow-templates/${p.templateId}/instantiate`, {
        name: p.name,
        description: p.description,
        category: p.category,
        selected_integrations: p.selected_integrations,
        business_rules: p.business_rules,
        requires_approval: p.requires_approval,
        approval_settings: p.approval_settings,
      }),
    onSuccess: (res) => {
      toast.ok('Draft workflow created from template')
      setWizardTpl(null)
      setPreviewId(null)
      void qc.invalidateQueries({ queryKey: ['fp-workflows'] })
      navigate(`/flowpilot/workflows/${res.workflow_id}`)
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const items = [...(tplQ.data?.items || [])].sort((a, b) => {
    if (sortBy === 'name') return a.name.localeCompare(b.name)
    if (sortBy === 'steps') return b.steps_count - a.steps_count
    return Number(b.featured) - Number(a.featured)
  })
  const featuredItems = items.filter((t) => t.featured)

  return (
    <div className="space-y-5">
      <TemplatesPageHeader
        total={tplQ.data?.total ?? items.length}
        search={search}
        sortBy={sortBy}
        viewMode={viewMode}
        isFetching={tplQ.isFetching}
        onSearch={setSearch}
        onSort={setSortBy}
        onViewMode={setViewMode}
        onRefresh={() => void tplQ.refetch()}
        onCreateCustom={() => navigate('/flowpilot/workflows')}
      />

      <TemplateCategoryNavigation
        categories={catsQ.data?.categories || []}
        activeCategory={category}
        favoritesOnly={favoritesOnly}
        onSelectCategory={(c) => {
          setCategory(c)
          setFavoritesOnly(false)
        }}
        onToggleFavorites={() => setFavoritesOnly((f) => !f)}
      />

      {category === 'All' && !search && !favoritesOnly && featuredItems.length > 0 && (
        <div className="space-y-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#718096]">Featured Templates</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {featuredItems.slice(0, 3).map((tpl) => (
              <TemplateCard
                key={`feat-${tpl.id}`}
                tpl={tpl}
                onPreview={(t) => setPreviewId(t.id)}
                onUse={(t) => setWizardTpl(t)}
                onToggleFavorite={(t) => favMut.mutate(t)}
              />
            ))}
          </div>
        </div>
      )}

      {tplQ.isLoading ? (
        <TemplateLoadingState />
      ) : items.length === 0 ? (
        <TemplateEmptyState
          onReset={() => {
            setCategory('All')
            setSearch('')
            setFavoritesOnly(false)
          }}
        />
      ) : (
        <div className={viewMode === 'grid' ? 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4' : 'space-y-3'}>
          {items.map((tpl) => (
            <TemplateCard
              key={tpl.id}
              tpl={tpl}
              onPreview={(t) => setPreviewId(t.id)}
              onUse={(t) => setWizardTpl(t)}
              onToggleFavorite={(t) => favMut.mutate(t)}
            />
          ))}
        </div>
      )}

      <TemplatePreviewDrawer
        tpl={detailQ.data || null}
        onClose={() => setPreviewId(null)}
        onUse={(t) => {
          setPreviewId(null)
          setWizardTpl(t)
        }}
      />

      <TemplateSetupWizard
        tpl={wizardTpl}
        integrations={intQ.data?.items || []}
        submitting={instantiateMut.isPending}
        onClose={() => setWizardTpl(null)}
        onInstantiate={(payload) => instantiateMut.mutate(payload)}
      />
    </div>
  )
}

export function RunsLogsPage() {
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'COMPLETED' | 'AWAITING_APPROVAL' | 'FAILED'>('ALL')
  const [selectedRun, setSelectedRun] = useState<any | null>(null)
  const wfQ = useQuery({ queryKey: ['fp-workflows'], queryFn: () => api.get<any>('/flowpilot/workflows') })
  const aiLogsQ = useQuery({ queryKey: ['fp-ai-logs'], queryFn: () => api.get<{ items: any[] }>('/flowpilot/ai/logs') })

  const executions: any[] = (wfQ.data?.executions || []).filter((ex: any) =>
    statusFilter === 'ALL' ? true : ex.status === statusFilter
  )
  const aiLogs: any[] = aiLogsQ.data?.items || []

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">Runs &amp; Logs</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Real-time workflow executions and AI model telemetry (latency, cost, confidence, and schema validation).
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5 text-xs">
          {(['ALL', 'COMPLETED', 'AWAITING_APPROVAL', 'FAILED'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-xl px-3 py-1.5 font-medium ${
                statusFilter === st
                  ? 'bg-slate-900 dark:bg-[#1d7afc] text-white'
                  : 'border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300'
              }`}
            >
              {st.replace('_', ' ')}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-3">
          <div className="flex items-center gap-2">
            <ClockIcon className="size-4 text-[#1d7afc]" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Workflow Executions ({executions.length})
            </h2>
          </div>
          <div className="space-y-2 text-xs max-h-[460px] overflow-y-auto">
            {executions.map((ex) => (
              <div
                key={ex.id}
                onClick={() => setSelectedRun(ex)}
                className="cursor-pointer flex items-center justify-between rounded-xl border border-slate-100 dark:border-white/10 px-3.5 py-2.5 hover:bg-slate-50 dark:hover:bg-white/5"
              >
                <div>
                  <p className="font-semibold text-slate-800 dark:text-slate-100">
                    {ex.trigger_type} &rarr; {ex.entity_type}
                  </p>
                  <p className="text-[11px] text-slate-400">{ex.created_at}</p>
                </div>
                <span className="rounded-full bg-slate-100 dark:bg-white/10 px-2.5 py-0.5 text-[10px] font-semibold">
                  {ex.status}
                </span>
              </div>
            ))}
            {!executions.length && <p className="py-10 text-center text-xs text-slate-400">No workflow runs recorded yet.</p>}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            AI Execution Telemetry ({aiLogs.length})
          </h2>
          <div className="space-y-2 text-xs max-h-[460px] overflow-y-auto">
            {aiLogs.map((l) => (
              <div
                key={l.id}
                className="flex items-center justify-between rounded-xl border border-slate-100 dark:border-white/10 px-3.5 py-2.5"
              >
                <div>
                  <p className="font-semibold text-slate-800 dark:text-slate-100">
                    {l.task_type} · {l.provider}/{l.model_name}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    {l.latency_ms} ms · KSh {l.cost_usd} · {Math.round((l.confidence_score || 0) * 100)}% conf
                  </p>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                    l.validation_passed ? 'bg-emerald-500/15 text-emerald-600' : 'bg-rose-500/15 text-rose-600'
                  }`}
                >
                  {l.validation_passed ? 'VALID' : 'FAILED'}
                </span>
              </div>
            ))}
            {!aiLogs.length && <p className="py-10 text-center text-xs text-slate-400">No AI execution logs yet.</p>}
          </div>
        </div>
      </div>

      <ApprovalDrawer
        open={Boolean(selectedRun)}
        title={selectedRun ? `Execution Trace — ${selectedRun.trigger_type}` : 'Execution Trace'}
        subtitle={selectedRun?.created_at}
        onClose={() => setSelectedRun(null)}
      >
        {selectedRun && (
          <div className="space-y-3 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-400">Entity</span>
              <span className="font-mono font-semibold">{selectedRun.entity_type}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Status</span>
              <span className="font-semibold text-[#1d7afc]">{selectedRun.status}</span>
            </div>
            <div>
              <p className="text-[11px] text-slate-400 mb-1">Step-by-Step Execution Log</p>
              <pre className="rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 p-3 font-mono text-[11px] overflow-x-auto">
                {JSON.stringify(selectedRun.steps_log || [], null, 2)}
              </pre>
            </div>
          </div>
        )}
      </ApprovalDrawer>
    </div>
  )
}

export function ExceptionsPage() {
  const navigate = useNavigate()
  const excQ = useQuery({
    queryKey: ['fp-exceptions'],
    queryFn: () => api.get<{ items: any[] }>('/flowpilot/exceptions'),
  })

  const items = excQ.data?.items || []

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">Exceptions</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Flagged customer escalations, invoice PO discrepancies, duplicates, and failed workflow runs.
        </p>
      </div>

      <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] divide-y divide-slate-100 dark:divide-white/5">
        {items.map((item) => (
          <div
            key={item.id}
            onClick={() =>
              navigate(
                item.source === 'CUSTOMER_CASE'
                  ? '/flowpilot/customer-ops'
                  : item.source === 'SUPPLIER_INVOICE'
                    ? '/flowpilot/invoice-ops'
                    : '/flowpilot/runs'
              )
            }
            className="flex flex-wrap items-center justify-between gap-3 p-4 cursor-pointer hover:bg-slate-50/70 dark:hover:bg-white/5 transition text-xs"
          >
            <div className="flex items-start gap-3">
              <ExclamationTriangleIcon
                className={`size-4 shrink-0 mt-0.5 ${item.severity === 'HIGH' ? 'text-rose-500' : 'text-amber-500'}`}
              />
              <div>
                <p className="font-semibold text-slate-900 dark:text-white">{item.title}</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{item.detail}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-slate-100 dark:bg-white/10 px-2.5 py-0.5 text-[10px] font-semibold">
                {item.source}
              </span>
              <span className="rounded-full bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400 px-2.5 py-0.5 text-[10px] font-semibold">
                {item.status}
              </span>
            </div>
          </div>
        ))}
        {!items.length && (
          <div className="p-12 text-center text-xs text-slate-400">
            <CheckCircleIcon className="size-6 mx-auto mb-1.5 text-emerald-500" />
            No active exceptions — all workflows and reconciliations are clean.
          </div>
        )}
      </div>
    </div>
  )
}

export function ConnectorsPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const [intForm, setIntForm] = useState({ name: '', provider: 'GMAIL', category: 'INBOX', endpoint: '', token: '', webhook_secret: '' })
  const [selectedIntId, setSelectedIntId] = useState<string | null>(null)
  const [reconnToken, setReconnToken] = useState('')
  const intQ = useQuery({ queryKey: ['fp-integrations'], queryFn: () => api.get<{ items: any[] }>('/flowpilot/integrations') })
  const docsQ = useQuery({ queryKey: ['fp-storage-docs'], queryFn: () => api.get<{ items: any[] }>('/flowpilot/storage/documents') })
  const histQ = useQuery({
    queryKey: ['fp-int-history', selectedIntId],
    queryFn: () => api.get<any>(`/flowpilot/integrations/${selectedIntId}/history`),
    enabled: Boolean(selectedIntId),
  })

  const addInt = useMutation({
    mutationFn: () => {
      const creds: Record<string, string> = {}
      if (intForm.token) creds.token = intForm.token
      if (intForm.webhook_secret) creds.webhook_secret = intForm.webhook_secret
      return api.post<any>('/flowpilot/integrations', {
        name: intForm.name,
        provider: intForm.provider,
        category: intForm.category,
        config: intForm.endpoint ? { endpoint: intForm.endpoint, store_url: intForm.endpoint } : {},
        credentials: creds,
      })
    },
    onSuccess: (res) => {
      toast.ok(`Connector saved (${res.status})`)
      setIntForm({ name: '', provider: 'GMAIL', category: 'INBOX', endpoint: '', token: '', webhook_secret: '' })
      void qc.invalidateQueries({ queryKey: ['fp-integrations'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const healthInt = useMutation({
    mutationFn: (id: string) => api.post<any>(`/flowpilot/integrations/${id}/health`, {}),
    onSuccess: (res) => {
      toast.ok(`${res.provider}: ${res.status}`)
      void qc.invalidateQueries({ queryKey: ['fp-integrations'] })
      void qc.invalidateQueries({ queryKey: ['fp-int-history', selectedIntId] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const syncInt = useMutation({
    mutationFn: (id: string) => api.post<any>(`/flowpilot/integrations/${id}/sync`, {}),
    onSuccess: (res) => {
      toast.ok(res.message || `${res.provider}: ${res.status}`)
      void qc.invalidateQueries({ queryKey: ['fp-integrations'] })
      void qc.invalidateQueries({ queryKey: ['fp-int-history', selectedIntId] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const reconnInt = useMutation({
    mutationFn: (id: string) =>
      api.post<any>(`/flowpilot/integrations/${id}/reconnect`, {
        credentials: reconnToken ? { token: reconnToken } : {},
      }),
    onSuccess: (res) => {
      toast.ok(`Reconnect: ${res.status}`)
      setReconnToken('')
      void qc.invalidateQueries({ queryKey: ['fp-integrations'] })
      void qc.invalidateQueries({ queryKey: ['fp-int-history', selectedIntId] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const delInt = useMutation({
    mutationFn: (id: string) => api.del(`/flowpilot/integrations/${id}`),
    onSuccess: () => {
      toast.ok('Connector disconnected')
      setSelectedIntId(null)
      void qc.invalidateQueries({ queryKey: ['fp-integrations'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const uploadDoc = useMutation({
    mutationFn: async (file: File) => {
      const fd = new FormData()
      fd.append('file', file)
      return api.upload('/flowpilot/storage/documents/upload', fd)
    },
    onSuccess: () => {
      toast.ok('Document uploaded to S3 storage')
      void qc.invalidateQueries({ queryKey: ['fp-storage-docs'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const openSignedUrl = async (docId: string) => {
    try {
      const res = await api.get<{ signed_url: string }>(`/flowpilot/storage/documents/${docId}/signed-url`)
      window.open(res.signed_url, '_blank', 'noopener,noreferrer')
    } catch (e: any) {
      toast.err(e.message || 'Failed to generate signed URL')
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">Connectors</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Connect email inboxes, e-commerce stores, accounting ledgers, and S3-compatible document storage.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            addInt.mutate()
          }}
          className="lg:col-span-5 rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-3 text-xs h-fit"
        >
          <div className="flex items-center gap-2">
            <LinkIcon className="size-4 text-[#1d7afc]" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Add Connector</h2>
          </div>
          <input
            placeholder="Connection label (e.g. Support Gmail)"
            value={intForm.name}
            onChange={(e) => setIntForm({ ...intForm, name: e.target.value })}
            className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2"
            required
          />
          <div className="grid grid-cols-2 gap-2">
            <select
              value={intForm.provider}
              onChange={(e) => setIntForm({ ...intForm, provider: e.target.value })}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080d1a] px-3 py-2"
            >
              <option value="GMAIL">Gmail API</option>
              <option value="OUTLOOK">Microsoft Graph</option>
              <option value="IMAP">IMAP</option>
              <option value="SHOPIFY">Shopify</option>
              <option value="WOOCOMMERCE">WooCommerce</option>
              <option value="REST_API">Custom REST API</option>
              <option value="ACCOUNTING">Accounting System</option>
              <option value="CRM">CRM Platform</option>
              <option value="S3">S3 Object Storage</option>
            </select>
            <select
              value={intForm.category}
              onChange={(e) => setIntForm({ ...intForm, category: e.target.value })}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080d1a] px-3 py-2"
            >
              <option value="INBOX">Inbox</option>
              <option value="COMMERCE">Commerce</option>
              <option value="ACCOUNTING">Accounting</option>
              <option value="CRM">CRM</option>
              <option value="STORAGE">Storage</option>
            </select>
          </div>
          <input
            placeholder="Endpoint / Store URL (optional)"
            value={intForm.endpoint}
            onChange={(e) => setIntForm({ ...intForm, endpoint: e.target.value })}
            className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2"
          />
          <input
            type="password"
            placeholder="API Key / OAuth Token (encrypted at rest)"
            value={intForm.token}
            onChange={(e) => setIntForm({ ...intForm, token: e.target.value })}
            className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2"
          />
          <input
            type="password"
            placeholder="Webhook HMAC Secret (optional)"
            value={intForm.webhook_secret}
            onChange={(e) => setIntForm({ ...intForm, webhook_secret: e.target.value })}
            className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2"
          />
          <button
            type="submit"
            className="w-full rounded-xl bg-slate-900 dark:bg-[#1d7afc] text-white py-2 font-semibold"
          >
            Save &amp; Verify Connector
          </button>
        </form>

        <div className="lg:col-span-7 rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-2.5 text-xs">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-2">
            Configured Connections ({intQ.data?.items?.length ?? 0})
          </h2>
          {(intQ.data?.items || []).map((i) => (
            <div
              key={i.id}
              className="flex items-center justify-between rounded-xl border border-slate-100 dark:border-white/10 px-4 py-3"
            >
              <div>
                <p className="font-semibold text-slate-900 dark:text-white">{i.name}</p>
                <p className="text-[11px] text-slate-400">
                  {i.provider} · {i.category}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                    i.status === 'CONNECTED'
                      ? 'bg-emerald-500/15 text-emerald-600'
                      : i.status === 'ERROR'
                      ? 'bg-rose-500/15 text-rose-600'
                      : 'bg-amber-500/15 text-amber-600'
                  }`}
                >
                  {i.status}
                </span>
                <button
                  type="button"
                  onClick={() => healthInt.mutate(i.id)}
                  className="rounded-lg border border-slate-200 dark:border-white/10 px-2 py-1 text-[10px] font-medium hover:bg-slate-50 dark:hover:bg-white/5"
                >
                  Test
                </button>
                <button
                  type="button"
                  onClick={() => syncInt.mutate(i.id)}
                  className="rounded-lg border border-slate-200 dark:border-white/10 px-2 py-1 text-[10px] font-medium hover:bg-slate-50 dark:hover:bg-white/5"
                >
                  Sync
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIntId(i.id)}
                  className="rounded-lg border border-slate-200 dark:border-white/10 px-2 py-1 text-[10px] font-medium hover:bg-slate-50 dark:hover:bg-white/5"
                >
                  Details
                </button>
                <button
                  type="button"
                  onClick={() => delInt.mutate(i.id)}
                  className="rounded-lg border border-slate-200 dark:border-white/10 px-2 py-1 text-[10px] font-medium text-rose-500"
                >
                  Remove
                </button>
              </div>
            </div>
          ))}
          {!intQ.data?.items?.length && (
            <p className="py-10 text-center text-slate-400">No connectors configured yet.</p>
          )}
        </div>
      </div>

      {/* Document Storage (S3) */}
      <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Document Storage (S3-Compatible)
            </h2>
            <p className="text-[11px] text-slate-400">
              Tenant-isolated document storage with SHA-256 checksums and signed download URLs.
            </p>
          </div>
          <label className="cursor-pointer rounded-xl bg-[#1d7afc] text-white px-3.5 py-1.5 font-semibold hover:bg-[#1668db] transition">
            Upload Document
            <input
              type="file"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) uploadDoc.mutate(f)
                e.currentTarget.value = ''
              }}
            />
          </label>
        </div>
        <div className="space-y-1.5">
          {(docsQ.data?.items || []).map((d) => (
            <div key={d.id} className="flex items-center justify-between rounded-xl bg-slate-50 dark:bg-white/5 px-3.5 py-2">
              <div>
                <p className="font-semibold text-slate-900 dark:text-white">{d.filename}</p>
                <p className="text-[10px] font-mono text-slate-400">
                  {d.size_bytes} bytes · sha256:{String(d.checksum || '').slice(0, 12)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => openSignedUrl(d.id)}
                className="rounded-lg border border-slate-200 dark:border-white/10 px-2.5 py-1 text-[11px] font-medium hover:bg-white dark:hover:bg-white/10"
              >
                Signed Download
              </button>
            </div>
          ))}
          {!docsQ.data?.items?.length && <p className="py-4 text-center text-slate-400">No stored documents yet.</p>}
        </div>
      </div>

      {/* Connector Details & Sync History Drawer */}
      <ApprovalDrawer
        open={Boolean(selectedIntId)}
        title={histQ.data?.integration?.name || 'Connector Details'}
        subtitle={histQ.data?.integration ? `${histQ.data.integration.provider} · ${histQ.data.integration.status}` : undefined}
        onClose={() => setSelectedIntId(null)}
      >
        {histQ.data?.integration && (
          <div className="space-y-4 text-xs">
            {histQ.data.integration.last_error && (
              <div className="rounded-xl bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 p-3 text-rose-700 dark:text-rose-300">
                {histQ.data.integration.last_error}
              </div>
            )}
            <div className="space-y-2">
              <p className="text-[11px] font-semibold text-slate-500">Reconnect / Rotate Credentials</p>
              <div className="flex gap-2">
                <input
                  type="password"
                  placeholder="New API Key / Token"
                  value={reconnToken}
                  onChange={(e) => setReconnToken(e.target.value)}
                  className="flex-1 rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-1.5"
                />
                <button
                  type="button"
                  onClick={() => reconnInt.mutate(histQ.data.integration.id)}
                  className="rounded-xl bg-[#1d7afc] text-white px-3 py-1.5 font-semibold"
                >
                  Reconnect
                </button>
              </div>
            </div>
            <div>
              <p className="text-[11px] font-semibold text-slate-500 mb-1.5">
                Synchronization &amp; Health History ({histQ.data.history?.length ?? 0})
              </p>
              <div className="space-y-1.5 max-h-64 overflow-y-auto">
                {(histQ.data.history || []).map((h: any) => (
                  <div key={h.id} className="rounded-xl bg-slate-50 dark:bg-white/5 px-3 py-2">
                    <div className="flex justify-between font-semibold">
                      <span>{h.action}</span>
                      <span>{h.status}</span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">{h.message}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </ApprovalDrawer>
    </div>
  )
}

export function DataSourcesPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const [supForm, setSupForm] = useState({ name: '', tax_id: '', email: '', payment_terms_days: 30 })
  const [poForm, setPoForm] = useState({ po_number: '', supplier_name: '', total_amount: '', tolerance_pct: '2.00' })
  const [docForm, setDocForm] = useState({ title: '', doc_type: 'SOP', content_text: '', source_uri: '', is_verified: false })
  const [inspectForm, setInspectForm] = useState({ operation_type: 'INVOICE_RECONCILIATION', query_text: '', supplier_name: '', po_number: '' })
  const [selectedSupplierId, setSelectedSupplierId] = useState<string | null>(null)

  const supQ = useQuery({ queryKey: ['fp-suppliers'], queryFn: () => api.get<{ items: any[] }>('/flowpilot/invoice-ops/suppliers') })
  const poQ = useQuery({ queryKey: ['fp-pos'], queryFn: () => api.get<{ items: any[] }>('/flowpilot/invoice-ops/purchase-orders') })
  const polQ = useQuery({ queryKey: ['fp-policies'], queryFn: () => api.get<{ items: any[] }>('/flowpilot/customer-ops/policies') })
  const docsQ = useQuery({ queryKey: ['fp-kdocs'], queryFn: () => api.get<{ items: any[] }>('/flowpilot/knowledge/documents') })
  const supDetailQ = useQuery({
    queryKey: ['fp-supplier-detail', selectedSupplierId],
    queryFn: () => api.get<any>(`/flowpilot/invoice-ops/suppliers/${selectedSupplierId}`),
    enabled: Boolean(selectedSupplierId),
  })

  const addSup = useMutation({
    mutationFn: () => api.post('/flowpilot/invoice-ops/suppliers', { ...supForm, currency: 'KES' }),
    onSuccess: () => {
      toast.ok('Supplier added to directory')
      setSupForm({ name: '', tax_id: '', email: '', payment_terms_days: 30 })
      void qc.invalidateQueries({ queryKey: ['fp-suppliers'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const verifySup = useMutation({
    mutationFn: ({ id, verification_status }: { id: string; verification_status: string }) =>
      api.post(`/flowpilot/invoice-ops/suppliers/${id}/verify`, { verification_status }),
    onSuccess: () => {
      toast.ok('Supplier verification updated')
      void qc.invalidateQueries({ queryKey: ['fp-suppliers'] })
      void qc.invalidateQueries({ queryKey: ['fp-supplier-detail', selectedSupplierId] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const addPo = useMutation({
    mutationFn: () => api.post('/flowpilot/invoice-ops/purchase-orders', { ...poForm, currency: 'KES' }),
    onSuccess: () => {
      toast.ok('Purchase order created')
      setPoForm({ po_number: '', supplier_name: '', total_amount: '', tolerance_pct: '2.00' })
      void qc.invalidateQueries({ queryKey: ['fp-pos'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const addDoc = useMutation({
    mutationFn: () => api.post('/flowpilot/knowledge/documents', docForm),
    onSuccess: () => {
      toast.ok('Knowledge document version published')
      setDocForm({ title: '', doc_type: 'SOP', content_text: '', source_uri: '', is_verified: false })
      void qc.invalidateQueries({ queryKey: ['fp-kdocs'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const verifyDoc = useMutation({
    mutationFn: (id: string) => api.post(`/flowpilot/knowledge/documents/${id}/verify`, {}),
    onSuccess: () => {
      toast.ok('Knowledge document verified')
      void qc.invalidateQueries({ queryKey: ['fp-kdocs'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const inspectMut = useMutation({
    mutationFn: () => api.post<any>('/flowpilot/knowledge/grounding/inspect', inspectForm),
    onError: (e: Error) => toast.err(e.message),
  })

  const suppliers = supQ.data?.items || []
  const verifiedSuppliersCount = suppliers.filter((s) => s.verification_status === 'VERIFIED').length
  const docs = docsQ.data?.items || []
  const verifiedDocsCount = docs.filter((d) => d.is_verified).length

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">Data Sources &amp; Knowledge</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Verified suppliers, purchase orders, refund policies, and versioned knowledge documents for AI grounding.
        </p>
      </div>

      {/* Knowledge Dashboard Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-4">
          <p className="text-[11px] text-slate-400">Verified Suppliers</p>
          <p className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
            {verifiedSuppliersCount} <span className="text-xs font-normal text-slate-400">/ {suppliers.length}</span>
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-4">
          <p className="text-[11px] text-slate-400">Purchase Orders</p>
          <p className="mt-1 text-xl font-bold text-slate-900 dark:text-white">{poQ.data?.items?.length ?? 0}</p>
        </div>
        <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-4">
          <p className="text-[11px] text-slate-400">Policy Versions</p>
          <p className="mt-1 text-xl font-bold text-slate-900 dark:text-white">{polQ.data?.items?.length ?? 0}</p>
        </div>
        <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-4">
          <p className="text-[11px] text-slate-400">Verified Knowledge Docs</p>
          <p className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
            {verifiedDocsCount} <span className="text-xs font-normal text-slate-400">/ {docs.length}</span>
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 text-xs">
        {/* Supplier Directory */}
        <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-3">
          <div className="flex items-center gap-2">
            <CircleStackIcon className="size-4 text-[#1d7afc]" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Supplier Directory ({suppliers.length})
            </h2>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              addSup.mutate()
            }}
            className="space-y-2"
          >
            <input
              placeholder="Supplier name"
              value={supForm.name}
              onChange={(e) => setSupForm({ ...supForm, name: e.target.value })}
              className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-1.5"
              required
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                placeholder="Tax ID / KRA PIN"
                value={supForm.tax_id}
                onChange={(e) => setSupForm({ ...supForm, tax_id: e.target.value })}
                className="rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-1.5"
              />
              <input
                placeholder="Billing email"
                value={supForm.email}
                onChange={(e) => setSupForm({ ...supForm, email: e.target.value })}
                className="rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-1.5"
              />
            </div>
            <button type="submit" className="w-full rounded-xl bg-slate-900 dark:bg-[#1d7afc] text-white py-1.5 font-semibold">
              Add Supplier
            </button>
          </form>
          <div className="space-y-1.5 max-h-56 overflow-y-auto pt-1">
            {suppliers.map((s) => (
              <div
                key={s.id}
                onClick={() => setSelectedSupplierId(s.id)}
                className="flex items-center justify-between rounded-xl bg-slate-50 dark:bg-white/5 px-3 py-2 cursor-pointer hover:bg-slate-100 dark:hover:bg-white/10 transition"
              >
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white">{s.name}</p>
                  <p className="text-[11px] text-slate-400">{s.tax_id || 'No tax ID'}</p>
                </div>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    s.verification_status === 'VERIFIED'
                      ? 'bg-emerald-500/15 text-emerald-600'
                      : s.verification_status === 'FLAGGED'
                      ? 'bg-rose-500/15 text-rose-600'
                      : 'bg-amber-500/15 text-amber-600'
                  }`}
                >
                  {s.verification_status || 'UNVERIFIED'}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Purchase Order Management */}
        <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Purchase Orders ({poQ.data?.items?.length ?? 0})
          </h2>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              addPo.mutate()
            }}
            className="space-y-2"
          >
            <div className="grid grid-cols-2 gap-2">
              <input
                placeholder="PO-2026-001"
                value={poForm.po_number}
                onChange={(e) => setPoForm({ ...poForm, po_number: e.target.value })}
                className="rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-1.5"
                required
              />
              <input
                type="number"
                placeholder="Amount (KES)"
                value={poForm.total_amount}
                onChange={(e) => setPoForm({ ...poForm, total_amount: e.target.value })}
                className="rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-1.5"
                required
              />
            </div>
            <input
              placeholder="Supplier name"
              value={poForm.supplier_name}
              onChange={(e) => setPoForm({ ...poForm, supplier_name: e.target.value })}
              className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-1.5"
              required
            />
            <button type="submit" className="w-full rounded-xl bg-slate-900 dark:bg-[#1d7afc] text-white py-1.5 font-semibold">
              Create Purchase Order
            </button>
          </form>
          <div className="space-y-2 max-h-56 overflow-y-auto">
            {(poQ.data?.items || []).map((po) => (
              <div key={po.id} className="flex justify-between rounded-xl bg-slate-50 dark:bg-white/5 px-3 py-2.5">
                <div>
                  <p className="font-mono font-semibold text-slate-900 dark:text-white">{po.po_number}</p>
                  <p className="text-[11px] text-slate-400">{po.supplier_name}</p>
                </div>
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  {po.currency} {Number(po.total_amount || 0).toLocaleString()}
                </span>
              </div>
            ))}
            {!poQ.data?.items?.length && <p className="py-6 text-center text-slate-400">No purchase orders yet.</p>}
          </div>
        </div>

        {/* Policy Knowledge Base */}
        <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Policy Knowledge Library ({polQ.data?.items?.length ?? 0})
          </h2>
          <div className="space-y-2 max-h-80 overflow-y-auto">
            {(polQ.data?.items || []).map((p) => (
              <div key={p.id} className="rounded-xl bg-slate-50 dark:bg-white/5 px-3 py-2.5 space-y-1">
                <p className="font-semibold text-slate-900 dark:text-white">
                  v{p.version ?? 1} · {p.name}
                </p>
                <p className="text-[11px] text-slate-400">
                  {p.return_window_days}d window · Max auto-refund KSh {Number(p.max_auto_refund_amount || 0).toLocaleString()}
                </p>
              </div>
            ))}
            {!polQ.data?.items?.length && <p className="py-8 text-center text-slate-400">No refund policies configured.</p>}
          </div>
        </div>
      </div>

      {/* Document Management + Knowledge Source Inspection */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs">
        <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Document Management ({docs.length})</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              addDoc.mutate()
            }}
            className="space-y-2"
          >
            <div className="grid grid-cols-3 gap-2">
              <input
                placeholder="Document title"
                value={docForm.title}
                onChange={(e) => setDocForm({ ...docForm, title: e.target.value })}
                className="col-span-2 rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-1.5"
                required
              />
              <select
                value={docForm.doc_type}
                onChange={(e) => setDocForm({ ...docForm, doc_type: e.target.value })}
                className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080d1a] px-2.5 py-1.5"
              >
                <option value="SOP">SOP</option>
                <option value="POLICY">POLICY</option>
                <option value="CONTRACT">CONTRACT</option>
                <option value="PRICE_LIST">PRICE_LIST</option>
                <option value="FAQ">FAQ</option>
              </select>
            </div>
            <textarea
              rows={2}
              placeholder="Verified business knowledge content..."
              value={docForm.content_text}
              onChange={(e) => setDocForm({ ...docForm, content_text: e.target.value })}
              className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-1.5"
              required
            />
            <button type="submit" className="w-full rounded-xl bg-[#1d7afc] text-white py-1.5 font-semibold">
              Publish Knowledge Document
            </button>
          </form>
          <div className="space-y-1.5 max-h-48 overflow-y-auto">
            {docs.map((d) => (
              <div key={d.id} className="flex items-center justify-between rounded-xl bg-slate-50 dark:bg-white/5 px-3 py-2">
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white">
                    {d.title} <span className="font-mono text-[10px] text-slate-400">v{d.version}</span>
                  </p>
                  <p className="text-[10px] text-slate-400 font-mono">
                    {d.doc_type} · sha256:{String(d.checksum || '').slice(0, 10)}
                  </p>
                </div>
                {d.is_verified ? (
                  <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-600">
                    VERIFIED
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => verifyDoc.mutate(d.id)}
                    className="rounded-lg border border-slate-200 dark:border-white/10 px-2 py-0.5 text-[10px] font-medium"
                  >
                    Verify
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Grounding Inspector */}
        <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Knowledge Source Inspection</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              inspectMut.mutate()
            }}
            className="space-y-2"
          >
            <div className="grid grid-cols-2 gap-2">
              <select
                value={inspectForm.operation_type}
                onChange={(e) => setInspectForm({ ...inspectForm, operation_type: e.target.value })}
                className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080d1a] px-2.5 py-1.5"
              >
                <option value="INVOICE_RECONCILIATION">Invoice Reconciliation</option>
                <option value="CUSTOMER_CASE">Customer Case</option>
                <option value="GENERAL">General Knowledge</option>
              </select>
              <input
                placeholder="Supplier name (optional)"
                value={inspectForm.supplier_name}
                onChange={(e) => setInspectForm({ ...inspectForm, supplier_name: e.target.value })}
                className="rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-1.5"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                placeholder="PO number (optional)"
                value={inspectForm.po_number}
                onChange={(e) => setInspectForm({ ...inspectForm, po_number: e.target.value })}
                className="rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-1.5"
              />
              <input
                placeholder="Query text"
                value={inspectForm.query_text}
                onChange={(e) => setInspectForm({ ...inspectForm, query_text: e.target.value })}
                className="rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-1.5"
              />
            </div>
            <button type="submit" className="w-full rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 py-1.5 font-semibold">
              Inspect Grounding Sources
            </button>
          </form>

          {inspectMut.data && (
            <div className="space-y-2 pt-1">
              <p className="text-[11px] font-semibold text-emerald-600">
                Verified Sources ({inspectMut.data.verified_count})
              </p>
              <div className="space-y-1">
                {(inspectMut.data.verified_sources || []).map((vs: any, idx: number) => (
                  <div key={idx} className="rounded-lg bg-emerald-500/10 px-2.5 py-1.5 text-[11px]">
                    [{vs.source_type}] {vs.label}
                  </div>
                ))}
              </div>
              {Boolean(inspectMut.data.missing_or_unverified?.length) && (
                <div>
                  <p className="text-[11px] font-semibold text-amber-600">Missing / Unverified Flags</p>
                  {(inspectMut.data.missing_or_unverified || []).map((m: string, idx: number) => (
                    <div key={idx} className="mt-1 rounded-lg bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-700 dark:text-amber-300">
                      {m}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Supplier Details & Verification Drawer */}
      <ApprovalDrawer
        open={Boolean(selectedSupplierId)}
        title={supDetailQ.data?.supplier?.name || 'Supplier Details'}
        subtitle={supDetailQ.data?.supplier ? `Status: ${supDetailQ.data.supplier.verification_status}` : undefined}
        onClose={() => setSelectedSupplierId(null)}
      >
        {supDetailQ.data?.supplier && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <p className="text-[11px] text-slate-400">Tax ID</p>
                <p className="font-mono font-semibold">{supDetailQ.data.supplier.tax_id || '—'}</p>
              </div>
              <div>
                <p className="text-[11px] text-slate-400">Payment Terms</p>
                <p className="font-semibold">{supDetailQ.data.supplier.payment_terms_days} days</p>
              </div>
            </div>
            <div>
              <p className="text-[11px] text-slate-400 mb-1">Linked Purchase Orders ({supDetailQ.data.purchase_orders?.length ?? 0})</p>
              {(supDetailQ.data.purchase_orders || []).map((po: any) => (
                <div key={po.id} className="rounded-lg bg-slate-50 dark:bg-white/5 px-2.5 py-1.5 mb-1 flex justify-between">
                  <span className="font-mono font-semibold">{po.po_number}</span>
                  <span>{po.currency} {Number(po.total_amount || 0).toLocaleString()}</span>
                </div>
              ))}
            </div>
            <div className="flex gap-2 pt-2 border-t border-slate-100 dark:border-white/10">
              <button
                type="button"
                onClick={() => verifySup.mutate({ id: supDetailQ.data.supplier.id, verification_status: 'VERIFIED' })}
                className="flex-1 rounded-xl bg-emerald-600 text-white py-2 text-xs font-semibold"
              >
                Verify Supplier
              </button>
              <button
                type="button"
                onClick={() => verifySup.mutate({ id: supDetailQ.data.supplier.id, verification_status: 'FLAGGED' })}
                className="flex-1 rounded-xl bg-rose-600 text-white py-2 text-xs font-semibold"
              >
                Flag Supplier
              </button>
            </div>
          </div>
        )}
      </ApprovalDrawer>
    </div>
  )
}
