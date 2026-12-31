import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, ShieldCheck, X } from 'lucide-react'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'

const STEPS = ['Select Connector', 'Authentication', 'Configure', 'Permissions', 'Test', 'Complete']

export function ConnectorSetupWizard({
  catalogue,
  initialProvider,
  onClose,
}: {
  catalogue: any[]
  initialProvider?: string | null
  onClose: () => void
}) {
  const qc = useQueryClient()
  const toast = useToast()
  const available = catalogue.filter((c) => c.availability === 'AVAILABLE')
  const [step, setStep] = useState(initialProvider ? 1 : 0)
  const [provider, setProvider] = useState(initialProvider || available[0]?.provider || 'GMAIL')
  const [name, setName] = useState('')
  const [endpoint, setEndpoint] = useState('')
  const [token, setToken] = useState('')
  const [createdId, setCreatedId] = useState<string | null>(null)
  const [testResult, setTestResult] = useState<any | null>(null)

  const selectedMeta = catalogue.find((c) => c.provider === provider) || available[0]

  const createAndTestMut = useMutation({
    mutationFn: async () => {
      const created = await api.post<any>('/connectors', {
        name: name || `${selectedMeta?.name || provider} Connection`,
        provider,
        category: selectedMeta?.category || 'Developer & Infrastructure',
        config: endpoint ? { endpoint, store_url: endpoint } : {},
        credentials: token ? { token } : {},
      })
      setCreatedId(created.id)
      const tested = await api.post<any>(`/connectors/${created.id}/test`, {})
      setTestResult(tested)
      if (tested.status === 'SYNCED') {
        await api.post(`/connectors/${created.id}/connect`, {})
      }
      return tested
    },
    onSuccess: (res) => {
      setStep(5)
      toast.ok(`Verification result: ${res.status}`)
      void qc.invalidateQueries({ queryKey: ['connectors-list'] })
      void qc.invalidateQueries({ queryKey: ['connectors-catalogue'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
      <div className="w-full max-w-2xl rounded-2xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] p-6 space-y-5 shadow-xl">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#172033] dark:text-white">Connection Setup Wizard</h2>
            <p className="text-xs text-[#718096]">
              Step {step + 1} of {STEPS.length}: {STEPS[step]}
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-[#718096] hover:bg-slate-100 dark:hover:bg-white/10">
            <X className="size-4" />
          </button>
        </div>

        {/* Stepper */}
        <div className="grid grid-cols-6 gap-1.5 text-[10px] font-medium">
          {STEPS.map((s, idx) => (
            <div
              key={s}
              className={`rounded px-2 py-1 text-center truncate ${
                idx <= step ? 'bg-[#0095D4] text-white' : 'bg-slate-100 dark:bg-white/10 text-[#718096]'
              }`}
            >
              {s}
            </div>
          ))}
        </div>

        <div className="min-h-[180px] text-xs space-y-3">
          {step === 0 && (
            <div className="space-y-2">
              <label className="text-[11px] font-medium text-[#718096]">Select Supported Connector</label>
              <select
                value={provider}
                onChange={(e) => setProvider(e.target.value)}
                className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-3 py-2"
              >
                {available.map((c) => (
                  <option key={c.provider} value={c.provider}>
                    {c.name} ({c.category})
                  </option>
                ))}
              </select>
              {selectedMeta && <p className="text-[#718096]">{selectedMeta.description}</p>}
            </div>
          )}

          {step === 1 && (
            <div className="space-y-3">
              <p className="text-[#718096]">
                Supported auth: <strong>{(selectedMeta?.auth_methods || []).join(', ')}</strong>
              </p>
              <div>
                <label className="text-[11px] text-[#718096]">Write-Only Token / API Key</label>
                <input
                  type="password"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder="Enter access token or API key..."
                  className="mt-1 w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-3 py-2 font-mono"
                />
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-3">
              <div>
                <label className="text-[11px] text-[#718096]">Connection Name</label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={`${selectedMeta?.name || provider} Production`}
                  className="mt-1 w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-3 py-2"
                />
              </div>
              <div>
                <label className="text-[11px] text-[#718096]">Endpoint / Store URL (Optional, SSRF-validated)</label>
                <input
                  value={endpoint}
                  onChange={(e) => setEndpoint(e.target.value)}
                  placeholder="https://api.example.com"
                  className="mt-1 w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-3 py-2"
                />
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-2 rounded-xl border border-[#E7ECF2] dark:border-white/10 p-4">
              <p className="font-semibold flex items-center gap-1.5">
                <ShieldCheck className="size-4 text-[#0095D4]" /> Requested Scopes &amp; Capabilities
              </p>
              <div className="flex flex-wrap gap-1.5">
                {(selectedMeta?.scopes || []).map((sc: string) => (
                  <span key={sc} className="rounded bg-[#0095D4]/10 text-[#0095D4] px-2 py-0.5 font-mono text-[10px]">
                    {sc}
                  </span>
                ))}
              </div>
              <p className="text-[11px] text-[#718096]">
                Capabilities: {(selectedMeta?.capabilities || []).join(', ')}
              </p>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-3 rounded-xl border border-[#E7ECF2] dark:border-white/10 p-4">
              <p className="font-semibold">Backend Connection Verification</p>
              <p className="text-[#718096]">
                Click &ldquo;Verify &amp; Save&rdquo; to seal credentials in the vault, run a live backend adapter check, and connect.
              </p>
            </div>
          )}

          {step === 5 && (
            <div className="space-y-2 rounded-xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/50 dark:bg-emerald-500/10 p-4">
              <p className="font-semibold flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="size-4" /> Setup Complete
              </p>
              <p className="text-[11px]">
                Connector ID: <span className="font-mono">{createdId}</span> · Test status:{' '}
                <strong>{testResult?.status}</strong> ({testResult?.latency_ms ?? 0} ms)
              </p>
              {testResult?.message && <p className="text-[11px] text-[#718096]">{testResult.message}</p>}
            </div>
          )}
        </div>

        <div className="flex justify-between pt-2 border-t border-[#E7ECF2] dark:border-white/10 text-xs">
          <button
            type="button"
            disabled={step === 0 || step === 5}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            className="rounded-lg border px-3 py-1.5 disabled:opacity-40"
          >
            Back
          </button>
          {step < 4 ? (
            <button
              type="button"
              onClick={() => setStep((s) => s + 1)}
              className="rounded-lg bg-[#0095D4] text-white px-4 py-1.5 font-semibold"
            >
              Next
            </button>
          ) : step === 4 ? (
            <button
              type="button"
              disabled={createAndTestMut.isPending}
              onClick={() => createAndTestMut.mutate()}
              className="rounded-lg bg-[#0095D4] text-white px-4 py-1.5 font-semibold disabled:opacity-50"
            >
              {createAndTestMut.isPending ? 'Verifying...' : 'Verify & Save'}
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
