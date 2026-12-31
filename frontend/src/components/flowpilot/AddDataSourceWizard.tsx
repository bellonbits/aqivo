import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, X } from 'lucide-react'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'

const WIZARD_STEPS = [
  'Source Type',
  'Connection',
  'Configure',
  'Data Selection',
  'Sync Strategy',
  'Validate',
  'Save & Ingest',
]

export function AddDataSourceWizard({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [step, setStep] = useState(0)
  const [name, setName] = useState('')
  const [connectorType, setConnectorType] = useState('REST_API')
  const [sourceCategory, setSourceCategory] = useState('APIs & Events')
  const [connectorId, setConnectorId] = useState('')
  const [endpointUrl, setEndpointUrl] = useState('')
  const [entityTarget, setEntityTarget] = useState('orders')
  const [syncStrategy, setSyncStrategy] = useState('MANUAL')
  const [freshnessHours, setFreshnessHours] = useState(24)
  const [createdSource, setCreatedSource] = useState<any | null>(null)

  const connsQ = useQuery({
    queryKey: ['connectors-list-wizard'],
    queryFn: () => api.get<{ items: any[] }>('/connectors'),
  })

  const createAndIngestMut = useMutation({
    mutationFn: async () => {
      const ds = await api.post<any>('/data-sources', {
        name: name || `${connectorType} Dataset`,
        connector_type: connectorType,
        source_category: sourceCategory,
        connector_id: connectorId || null,
        sync_strategy: syncStrategy,
        expected_freshness_hours: freshnessHours,
        config: endpointUrl ? { endpoint: endpointUrl } : {},
        mapping_schema: { target_entity: entityTarget },
      })
      await api.post(`/data-sources/${ds.id}/sync`, {})
      return ds
    },
    onSuccess: (ds) => {
      setCreatedSource(ds)
      setStep(6)
      toast.ok('Data source registered & initial sync triggered')
      void qc.invalidateQueries({ queryKey: ['ds-list'] })
      void qc.invalidateQueries({ queryKey: ['ds-jobs'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const connectors = connsQ.data?.items || []

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
      <div className="w-full max-w-2xl rounded-2xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] p-6 space-y-5 shadow-xl">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#172033] dark:text-white">Add Data Source Wizard</h2>
            <p className="text-xs text-[#718096]">
              Step {step + 1} of {WIZARD_STEPS.length}: {WIZARD_STEPS[step]}
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-[#718096] hover:bg-slate-100 dark:hover:bg-white/10">
            <X className="size-4" />
          </button>
        </div>

        <div className="grid grid-cols-7 gap-1 text-[10px] font-medium">
          {WIZARD_STEPS.map((s, idx) => (
            <div
              key={s}
              className={`rounded px-1.5 py-1 text-center truncate ${
                idx <= step ? 'bg-[#0095D4] text-white' : 'bg-slate-100 dark:bg-white/10 text-[#718096]'
              }`}
            >
              {s}
            </div>
          ))}
        </div>

        <div className="min-h-[170px] text-xs space-y-3">
          {step === 0 && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] text-[#718096]">Source Category</label>
                <select
                  value={sourceCategory}
                  onChange={(e) => setSourceCategory(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-2.5 py-2"
                >
                  <option value="Business Applications">Business Applications</option>
                  <option value="Files & Documents">Files &amp; Documents</option>
                  <option value="APIs & Events">APIs &amp; Events</option>
                  <option value="Communication Data">Communication Data</option>
                </select>
              </div>
              <div>
                <label className="text-[11px] text-[#718096]">Source Adapter Type</label>
                <select
                  value={connectorType}
                  onChange={(e) => setConnectorType(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-2.5 py-2"
                >
                  <option value="REST_API">REST API</option>
                  <option value="CSV">CSV Upload</option>
                  <option value="EXCEL">Excel Upload</option>
                  <option value="S3">S3 Object Storage</option>
                  <option value="GMAIL">Gmail Mailbox</option>
                  <option value="SHOPIFY">Shopify Orders</option>
                </select>
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-2">
              <label className="text-[11px] text-[#718096]">Authorized Connector (Optional for direct uploads)</label>
              <select
                value={connectorId}
                onChange={(e) => setConnectorId(e.target.value)}
                className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-3 py-2"
              >
                <option value="">Direct / No Connector</option>
                {connectors.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.provider} · {c.status})
                  </option>
                ))}
              </select>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-3">
              <div>
                <label className="text-[11px] text-[#718096]">Data Source Name</label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Support Inbox / Shopify Orders"
                  className="mt-1 w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-3 py-2"
                />
              </div>
              <div>
                <label className="text-[11px] text-[#718096]">Endpoint URL (SSRF-validated, optional)</label>
                <input
                  value={endpointUrl}
                  onChange={(e) => setEndpointUrl(e.target.value)}
                  placeholder="https://api.example.com/v1/orders"
                  className="mt-1 w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-3 py-2"
                />
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-2">
              <label className="text-[11px] text-[#718096]">Target Entity / Folder / Resource</label>
              <input
                value={entityTarget}
                onChange={(e) => setEntityTarget(e.target.value)}
                className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-3 py-2 font-mono"
              />
            </div>
          )}

          {step === 4 && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] text-[#718096]">Synchronization Strategy</label>
                <select
                  value={syncStrategy}
                  onChange={(e) => setSyncStrategy(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-2.5 py-2"
                >
                  <option value="MANUAL">Manual</option>
                  <option value="SCHEDULED">Scheduled</option>
                  <option value="INCREMENTAL">Incremental (cursor-based)</option>
                  <option value="FULL_REFRESH">Full Refresh</option>
                </select>
              </div>
              <div>
                <label className="text-[11px] text-[#718096]">Expected Freshness (Hours)</label>
                <input
                  type="number"
                  value={freshnessHours}
                  onChange={(e) => setFreshnessHours(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-2.5 py-2"
                />
              </div>
            </div>
          )}

          {step === 5 && (
            <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 p-4 space-y-1.5">
              <p className="font-semibold">Ready to Register &amp; Ingest</p>
              <p className="text-[#718096]">
                Source: <strong>{name || `${connectorType} Dataset`}</strong> · Type: <strong>{connectorType}</strong> · Strategy:{' '}
                <strong>{syncStrategy}</strong>
              </p>
            </div>
          )}

          {step === 6 && createdSource && (
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/50 dark:bg-emerald-500/10 p-4 space-y-1">
              <p className="font-semibold flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="size-4" /> Data Source Registered
              </p>
              <p className="text-[11px]">
                ID: <span className="font-mono">{createdSource.id}</span> · Status: {createdSource.status}
              </p>
            </div>
          )}
        </div>

        <div className="flex justify-between pt-2 border-t border-[#E7ECF2] dark:border-white/10 text-xs">
          <button
            type="button"
            disabled={step === 0 || step === 6}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            className="rounded-lg border px-3 py-1.5 disabled:opacity-40"
          >
            Back
          </button>
          {step < 5 ? (
            <button
              type="button"
              onClick={() => setStep((s) => s + 1)}
              className="rounded-lg bg-[#0095D4] text-white px-4 py-1.5 font-semibold"
            >
              Next
            </button>
          ) : step === 5 ? (
            <button
              type="button"
              disabled={createAndIngestMut.isPending}
              onClick={() => createAndIngestMut.mutate()}
              className="rounded-lg bg-[#0095D4] text-white px-4 py-1.5 font-semibold disabled:opacity-50"
            >
              {createAndIngestMut.isPending ? 'Saving...' : 'Save & Ingest'}
            </button>
          ) : (
            <button type="button" onClick={onClose} className="rounded-lg bg-[#0095D4] text-white px-4 py-1.5 font-semibold">
              Done
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
