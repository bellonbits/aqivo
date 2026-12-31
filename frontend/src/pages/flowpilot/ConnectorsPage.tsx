import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Blocks, ExternalLink, Plus, RefreshCw, Search, Upload } from 'lucide-react'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'
import { ConnectorDetailDrawer } from '@/components/flowpilot/ConnectorDetailDrawer'
import { ConnectorSetupWizard } from '@/components/flowpilot/ConnectorSetupWizard'

const CATEGORIES = [
  'ALL',
  'Communication',
  'E-commerce',
  'Accounting & Finance',
  'CRM',
  'Storage & Documents',
  'Databases',
  'Developer & Infrastructure',
] as const

export function ConnectorsPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const [view, setView] = useState<'installed' | 'catalogue'>('installed')
  const [category, setCategory] = useState<string>('ALL')
  const [statusFilter, setStatusFilter] = useState<string>('ALL')
  const [search, setSearch] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [wizardProvider, setWizardProvider] = useState<string | null | undefined>(undefined)

  const listQ = useQuery({
    queryKey: ['connectors-list', category, statusFilter, search],
    queryFn: () => {
      const p = new URLSearchParams({ category, status: statusFilter, search })
      return api.get<{ summary: any; items: any[] }>(`/connectors?${p.toString()}`)
    },
  })

  const catQ = useQuery({
    queryKey: ['connectors-catalogue', category, search],
    queryFn: () => {
      const p = new URLSearchParams({ category, search })
      return api.get<{ items: any[] }>(`/connectors/catalogue?${p.toString()}`)
    },
  })

  const docsQ = useQuery({
    queryKey: ['fp-storage-docs'],
    queryFn: () => api.get<{ items: any[] }>('/flowpilot/storage/documents'),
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

  const s = listQ.data?.summary || {}
  const installed = listQ.data?.items || []
  const catalogue = catQ.data?.items || []
  const docs = docsQ.data?.items || []

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#172033] dark:text-white">Connectors</h1>
          <p className="text-xs text-[#718096] dark:text-slate-400">
            Connect and manage the applications and services powering your business automation.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => setView('catalogue')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] px-3 py-1.5 font-medium"
          >
            <Blocks className="size-3.5" /> Browse Integrations
          </button>
          <button
            type="button"
            onClick={() => {
              void listQ.refetch()
              void catQ.refetch()
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] px-3 py-1.5 font-medium"
          >
            <RefreshCw className={`size-3.5 ${listQ.isFetching ? 'animate-spin' : ''}`} /> Refresh
          </button>
          <button
            type="button"
            onClick={() => setWizardProvider(null)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0095D4] text-white px-3.5 py-1.5 font-semibold hover:bg-[#007fb5]"
          >
            <Plus className="size-3.5" /> Add Connector
          </button>
        </div>
      </div>

      {/* Summary Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
        {[
          { label: 'Total Connectors', value: s.total ?? 0 },
          { label: 'Connected', value: s.connected ?? 0 },
          { label: 'Disconnected', value: s.disconnected ?? 0 },
          { label: 'Connection Errors', value: s.errors ?? 0, warn: (s.errors ?? 0) > 0 },
          { label: 'Auth Required', value: s.auth_required ?? 0 },
          { label: 'Active Integrations', value: s.active_integrations ?? 0 },
        ].map((k) => (
          <div key={k.label} className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] p-3.5">
            <p className="text-[11px] text-[#718096]">{k.label}</p>
            <p className={`mt-1 text-lg font-semibold ${k.warn ? 'text-rose-600' : 'text-[#172033] dark:text-white'}`}>
              {k.value}
            </p>
          </div>
        ))}
      </div>

      {/* View Switcher & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E7ECF2] dark:border-white/10 pb-3 text-xs">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setView('installed')}
            className={`rounded-lg px-3 py-1.5 font-semibold ${
              view === 'installed' ? 'bg-[#0095D4] text-white' : 'text-[#718096] hover:text-[#172033] dark:hover:text-white'
            }`}
          >
            Connected Integrations ({s.total ?? installed.length})
          </button>
          <button
            type="button"
            onClick={() => setView('catalogue')}
            className={`rounded-lg px-3 py-1.5 font-semibold ${
              view === 'catalogue' ? 'bg-[#0095D4] text-white' : 'text-[#718096] hover:text-[#172033] dark:hover:text-white'
            }`}
          >
            Connector Catalogue ({catalogue.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="size-3.5 text-[#718096] absolute left-2.5 top-2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search connectors..."
              className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] pl-8 pr-3 py-1.5 w-48"
            />
          </div>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] px-2.5 py-1.5"
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c === 'ALL' ? 'All Categories' : c}
              </option>
            ))}
          </select>
          {view === 'installed' && (
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] px-2.5 py-1.5"
            >
              <option value="ALL">All Statuses</option>
              <option value="CONNECTED">Connected</option>
              <option value="AWAITING_CREDENTIALS">Auth Required</option>
              <option value="DISCONNECTED">Disconnected</option>
              <option value="ERROR">Error</option>
            </select>
          )}
        </div>
      </div>

      {/* Installed Connectors Table */}
      {view === 'installed' && (
        <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] overflow-x-auto text-xs">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-[#E7ECF2] dark:border-white/10 text-[11px] text-[#718096]">
                <th className="py-2.5 px-4">Connector</th>
                <th className="py-2.5 px-3">Category</th>
                <th className="py-2.5 px-3">Auth / Hint</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3">Last Health Check</th>
                <th className="py-2.5 px-3">Webhooks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E7ECF2] dark:divide-white/5">
              {installed.map((c) => (
                <tr
                  key={c.id}
                  onClick={() => setSelectedId(c.id)}
                  className="cursor-pointer hover:bg-slate-50 dark:hover:bg-white/5 transition"
                >
                  <td className="py-2.5 px-4 font-semibold text-[#172033] dark:text-white">
                    {c.name} <span className="ml-1 font-mono text-[10px] text-[#718096]">({c.provider})</span>
                  </td>
                  <td className="py-2.5 px-3 text-[#718096]">{c.category}</td>
                  <td className="py-2.5 px-3 font-mono text-[11px]">{c.credential_hint || 'Awaiting credentials'}</td>
                  <td className="py-2.5 px-3">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        c.status === 'CONNECTED'
                          ? 'bg-emerald-500/15 text-emerald-600'
                          : c.status === 'ERROR'
                          ? 'bg-rose-500/15 text-rose-600'
                          : 'bg-amber-500/15 text-amber-600'
                      }`}
                    >
                      {c.status}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-[#718096]">
                    {c.last_health_check_at ? new Date(c.last_health_check_at).toLocaleString() : 'Never'}
                  </td>
                  <td className="py-2.5 px-3 font-mono">{c.webhooks_count}</td>
                </tr>
              ))}
              {installed.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-[#718096]">
                    No connectors configured yet. Click &ldquo;Add Connector&rdquo; or browse the catalogue.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Connector Catalogue Grid */}
      {view === 'catalogue' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          {catalogue.map((item) => (
            <div
              key={item.provider}
              className="flex flex-col justify-between rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] p-4 space-y-3"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-semibold text-sm text-[#172033] dark:text-white">{item.name}</h3>
                    <p className="text-[11px] text-[#718096]">{item.category}</p>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      item.availability === 'AVAILABLE'
                        ? 'bg-emerald-500/15 text-emerald-600'
                        : 'bg-slate-100 text-slate-500 dark:bg-white/10 dark:text-slate-400'
                    }`}
                  >
                    {item.availability}
                  </span>
                </div>
                <p className="text-[#718096] leading-relaxed">{item.description}</p>
                <div className="flex flex-wrap gap-1">
                  {(item.capabilities || []).map((cap: string) => (
                    <span key={cap} className="rounded bg-slate-100 dark:bg-white/10 px-1.5 py-0.5 font-mono text-[10px]">
                      {cap}
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-[#E7ECF2] dark:border-white/10">
                <span className="text-[10px] text-[#718096]">{(item.auth_methods || []).join(' · ')}</span>
                {item.availability === 'AVAILABLE' ? (
                  <button
                    type="button"
                    onClick={() =>
                      item.installed_connector_id
                        ? setSelectedId(item.installed_connector_id)
                        : setWizardProvider(item.provider)
                    }
                    className="rounded-lg bg-[#0095D4] text-white px-3 py-1 font-semibold hover:bg-[#007fb5]"
                  >
                    {item.installed_connector_id ? 'Manage' : 'Connect'}
                  </button>
                ) : (
                  <span className="text-[10px] font-medium text-[#718096]">Planned Adapter</span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* S3 Document Storage Panel */}
      <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Document Storage &amp; Signed Access</h2>
            <p className="text-[11px] text-[#718096]">Upload encrypted documents and generate signed download URLs.</p>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E7ECF2] dark:border-white/10 px-3 py-1.5 font-medium hover:bg-slate-50 dark:hover:bg-white/5">
            <Upload className="size-3.5" /> Upload Document
            <input
              type="file"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) uploadDoc.mutate(f)
              }}
            />
          </label>
        </div>

        <div className="space-y-1.5 max-h-40 overflow-y-auto">
          {docs.map((doc) => (
            <div key={doc.id} className="flex items-center justify-between rounded-lg bg-slate-50 dark:bg-white/5 px-3 py-2">
              <span className="font-medium truncate pr-2">{doc.filename}</span>
              <button
                type="button"
                onClick={() => void openSignedUrl(doc.id)}
                className="inline-flex items-center gap-1 text-[#0095D4] font-semibold shrink-0"
              >
                Signed URL <ExternalLink className="size-3" />
              </button>
            </div>
          ))}
          {docs.length === 0 && <p className="text-[#718096]">No documents stored yet.</p>}
        </div>
      </div>

      <ConnectorDetailDrawer connectorId={selectedId} onClose={() => setSelectedId(null)} />
      {wizardProvider !== undefined && (
        <ConnectorSetupWizard
          catalogue={catalogue}
          initialProvider={wizardProvider}
          onClose={() => setWizardProvider(undefined)}
        />
      )}
    </div>
  )
}

export default ConnectorsPage
