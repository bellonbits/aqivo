import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  BoltIcon,
  LinkIcon,
  CalculatorIcon,
  PlusIcon,
  TrashIcon,
  LockClosedIcon,
} from '@heroicons/react/24/outline'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'

interface QuoteLine {
  id: string
  name: string
  qty: number
  unitPrice: number
  vatPct: number
}

export default function AutomationsIntegrationsPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const [wfForm, setWfForm] = useState({ name: '', trigger_type: 'EMAIL_RECEIVED', requires_approval: true })
  const [intForm, setIntForm] = useState({ name: '', provider: 'GMAIL', category: 'INBOX', token: '' })
  const [discountPct, setDiscountPct] = useState(10)
  const [lines, setLines] = useState<QuoteLine[]>([
    { id: '1', name: 'Onboarding & Workflow Setup', qty: 1, unitPrice: 1200, vatPct: 16 },
    { id: '2', name: 'Document OCR & Reconciliation Pack', qty: 4, unitPrice: 250, vatPct: 16 },
  ])

  const wfQ = useQuery({ queryKey: ['fp-workflows'], queryFn: () => api.get<any>('/flowpilot/workflows') })
  const intQ = useQuery({ queryKey: ['fp-integrations'], queryFn: () => api.get<{ items: any[] }>('/flowpilot/integrations') })

  const addWf = useMutation({
    mutationFn: () => api.post('/flowpilot/workflows', wfForm),
    onSuccess: () => {
      toast.ok('Workflow created')
      setWfForm({ name: '', trigger_type: 'EMAIL_RECEIVED', requires_approval: true })
      void qc.invalidateQueries({ queryKey: ['fp-workflows'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const addInt = useMutation({
    mutationFn: () =>
      api.post('/flowpilot/integrations', {
        name: intForm.name,
        provider: intForm.provider,
        category: intForm.category,
        credentials: intForm.token ? { token: intForm.token } : {},
      }),
    onSuccess: () => {
      toast.ok('Integration saved')
      setIntForm({ name: '', provider: 'GMAIL', category: 'INBOX', token: '' })
      void qc.invalidateQueries({ queryKey: ['fp-integrations'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const execWf = useMutation({
    mutationFn: (id: string) =>
      api.post<any>(`/flowpilot/workflows/${id}/execute`, {
        idempotency_key: `manual-${id}-${Math.floor(Date.now() / 5000)}`,
      }),
    onSuccess: (res) => {
      toast.ok(`Workflow executed (${res.status})`)
      void qc.invalidateQueries({ queryKey: ['fp-workflows'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const toggleWf = useMutation({
    mutationFn: (w: any) => api.patch(`/flowpilot/workflows/${w.id}`, { is_active: !w.is_active }),
    onSuccess: () => {
      toast.ok('Workflow status updated')
      void qc.invalidateQueries({ queryKey: ['fp-workflows'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const healthInt = useMutation({
    mutationFn: (id: string) => api.post<any>(`/flowpilot/integrations/${id}/health`, {}),
    onSuccess: (res) => {
      toast.ok(`${res.provider}: ${res.status}`)
      void qc.invalidateQueries({ queryKey: ['fp-integrations'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const syncInt = useMutation({
    mutationFn: (id: string) => api.post<any>(`/flowpilot/integrations/${id}/sync`, {}),
    onSuccess: (res) => {
      toast.ok(res.message || `${res.provider}: ${res.status}`)
      void qc.invalidateQueries({ queryKey: ['fp-integrations'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const delInt = useMutation({
    mutationFn: (id: string) => api.del(`/flowpilot/integrations/${id}`),
    onSuccess: () => {
      toast.ok('Integration disconnected')
      void qc.invalidateQueries({ queryKey: ['fp-integrations'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  // Deterministic quote math (calculated in code, never by LLM)
  const quoteSummary = useMemo(() => {
    const subtotal = lines.reduce((acc, l) => acc + l.qty * l.unitPrice, 0)
    const discount = subtotal * (Math.max(0, Math.min(100, discountPct)) / 100)
    const net = subtotal - discount
    const vat = lines.reduce((acc, l) => {
      const lineNet = l.qty * l.unitPrice * (1 - Math.max(0, Math.min(100, discountPct)) / 100)
      return acc + lineNet * (l.vatPct / 100)
    }, 0)
    return { subtotal, discount, net, vat, total: net + vat }
  }, [lines, discountPct])

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
          Workflows, Quotes &amp; Connectors
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          AI suggests the items; deterministic code does the maths. Connect inbox, commerce, and ERP systems.
        </p>
      </div>

      {/* Deterministic Quote Builder ("AI suggests the items. Code does the maths.") */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CalculatorIcon className="size-4 text-[#1d7afc]" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Deterministic Quote Calculator</h2>
            </div>
            <button
              type="button"
              onClick={() =>
                setLines((prev) => [
                  ...prev,
                  { id: String(Date.now()), name: 'Custom Service Line', qty: 1, unitPrice: 100, vatPct: 16 },
                ])
              }
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-white/10 px-2.5 py-1 text-[11px] font-medium hover:bg-slate-50 dark:hover:bg-white/5"
            >
              <PlusIcon className="size-3" />
              Add item
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 dark:border-white/10 text-[11px] font-medium text-slate-400">
                  <th className="py-2">Item</th>
                  <th className="py-2 w-20">Qty</th>
                  <th className="py-2 w-28">Unit Price</th>
                  <th className="py-2 w-20">VAT %</th>
                  <th className="py-2 text-right">Amount</th>
                  <th className="py-2 w-8" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                {lines.map((line) => (
                  <tr key={line.id}>
                    <td className="py-2 pr-2">
                      <input
                        value={line.name}
                        onChange={(e) =>
                          setLines((prev) => prev.map((x) => (x.id === line.id ? { ...x, name: e.target.value } : x)))
                        }
                        className="w-full rounded-lg border border-slate-200/80 dark:border-white/10 bg-transparent px-2.5 py-1 text-xs"
                      />
                    </td>
                    <td className="py-2 pr-2">
                      <input
                        type="number"
                        min={1}
                        value={line.qty}
                        onChange={(e) =>
                          setLines((prev) =>
                            prev.map((x) => (x.id === line.id ? { ...x, qty: Number(e.target.value) || 0 } : x))
                          )
                        }
                        className="w-full rounded-lg border border-slate-200/80 dark:border-white/10 bg-transparent px-2 py-1 text-xs"
                      />
                    </td>
                    <td className="py-2 pr-2">
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={line.unitPrice}
                        onChange={(e) =>
                          setLines((prev) =>
                            prev.map((x) => (x.id === line.id ? { ...x, unitPrice: Number(e.target.value) || 0 } : x))
                          )
                        }
                        className="w-full rounded-lg border border-slate-200/80 dark:border-white/10 bg-transparent px-2 py-1 text-xs"
                      />
                    </td>
                    <td className="py-2 pr-2">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={line.vatPct}
                        onChange={(e) =>
                          setLines((prev) =>
                            prev.map((x) => (x.id === line.id ? { ...x, vatPct: Number(e.target.value) || 0 } : x))
                          )
                        }
                        className="w-full rounded-lg border border-slate-200/80 dark:border-white/10 bg-transparent px-2 py-1 text-xs"
                      />
                    </td>
                    <td className="py-2 text-right font-semibold text-slate-900 dark:text-white">
                      KSh {(line.qty * line.unitPrice).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </td>
                    <td className="py-2 text-right">
                      <button
                        type="button"
                        onClick={() => setLines((prev) => prev.filter((x) => x.id !== line.id))}
                        className="text-slate-400 hover:text-rose-500 p-1"
                        aria-label="Remove line"
                      >
                        <TrashIcon className="size-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center gap-3 pt-1 text-xs">
            <label className="text-slate-500">Discount (%):</label>
            <input
              type="number"
              min={0}
              max={100}
              value={discountPct}
              onChange={(e) => setDiscountPct(Number(e.target.value) || 0)}
              className="w-20 rounded-lg border border-slate-200 dark:border-white/10 bg-transparent px-2.5 py-1 text-xs"
            />
          </div>
        </div>

        {/* Summary Card */}
        <div className="lg:col-span-4 rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-3 text-xs">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Summary</h3>
            <div className="space-y-2 border-b border-slate-100 dark:border-white/10 pb-3">
              <div className="flex justify-between">
                <span className="text-slate-500">Subtotal</span>
                <span className="font-medium">KSh {quoteSummary.subtotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Discount ({discountPct}%)</span>
                <span className="font-medium text-emerald-600">-KSh {quoteSummary.discount.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Net</span>
                <span className="font-medium">KSh {quoteSummary.net.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">VAT</span>
                <span className="font-medium">KSh {quoteSummary.vat.toFixed(2)}</span>
              </div>
            </div>
            <div className="flex justify-between items-baseline pt-1">
              <span className="text-sm font-semibold text-slate-900 dark:text-white">Total</span>
              <span className="text-xl font-bold text-slate-900 dark:text-white">KSh {quoteSummary.total.toFixed(2)}</span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 rounded-xl bg-slate-50 dark:bg-white/5 px-3 py-2 text-[11px] text-slate-500">
            <LockClosedIcon className="size-3.5 shrink-0" />
            <span>Calculated in code from your price list</span>
          </div>
        </div>
      </div>

      {/* Workflows & Integrations */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-4">
          <div className="flex items-center gap-2">
            <BoltIcon className="size-4 text-[#1d7afc]" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Workflow Definitions &amp; Visual Pipeline</h2>
          </div>

          {/* Visual Node Pipeline */}
          <div className="grid grid-cols-5 gap-1.5 text-center text-[10px]">
            {[
              { label: 'Trigger', sub: wfForm.trigger_type },
              { label: 'Condition', sub: 'Policy Gate' },
              { label: 'Approval', sub: wfForm.requires_approval ? 'Human' : 'Auto' },
              { label: 'Action', sub: 'Dispatch' },
              { label: 'End', sub: 'Audit Log' },
            ].map((node, idx) => (
              <div
                key={node.label}
                className={`rounded-lg border px-1.5 py-2 ${
                  idx === 2 && wfForm.requires_approval
                    ? 'border-[#1d7afc] bg-[#1d7afc]/10 text-[#1d7afc]'
                    : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-slate-700 dark:text-slate-200'
                }`}
              >
                <p className="font-semibold">{node.label}</p>
                <p className="text-[9px] text-slate-400 truncate">{node.sub}</p>
              </div>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault()
              addWf.mutate()
            }}
            className="flex flex-wrap gap-2"
          >
            <input
              placeholder="Workflow name"
              value={wfForm.name}
              onChange={(e) => setWfForm({ ...wfForm, name: e.target.value })}
              className="flex-1 rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-1.5 text-xs"
              required
            />
            <select
              value={wfForm.trigger_type}
              onChange={(e) => setWfForm({ ...wfForm, trigger_type: e.target.value })}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080d1a] px-3 py-1.5 text-xs"
            >
              <option value="EMAIL_RECEIVED">Email Received</option>
              <option value="INVOICE_UPLOADED">Invoice Uploaded</option>
            </select>
            <button type="submit" className="rounded-xl bg-[#1d7afc] text-white px-4 py-1.5 text-xs font-semibold">
              Add
            </button>
          </form>

          <div className="space-y-2 text-xs">
            {(wfQ.data?.definitions || []).map((w: any) => (
              <div key={w.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-white/5 px-3.5 py-2.5">
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  {w.name} <span className="text-slate-400 font-normal">({w.trigger_type})</span>
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => toggleWf.mutate(w)}
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      w.is_active ? 'bg-emerald-500/15 text-emerald-600' : 'bg-slate-200 dark:bg-white/10 text-slate-500'
                    }`}
                  >
                    {w.is_active ? 'ACTIVE' : 'PAUSED'}
                  </button>
                  <button
                    type="button"
                    disabled={!w.is_active || execWf.isPending}
                    onClick={() => execWf.mutate(w.id)}
                    className="rounded-lg bg-[#1d7afc] text-white px-2.5 py-1 text-[10px] font-semibold disabled:opacity-40"
                  >
                    Run
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="pt-2 border-t border-slate-100 dark:border-white/10">
            <h3 className="text-xs font-semibold text-slate-500 mb-2">
              Recent Executions ({wfQ.data?.executions?.length ?? 0})
            </h3>
            <div className="space-y-1.5 text-[11px] max-h-44 overflow-y-auto">
              {(wfQ.data?.executions || []).map((ex: any) => (
                <div key={ex.id} className="flex justify-between rounded-lg bg-slate-50 dark:bg-white/5 px-3 py-1.5">
                  <span>
                    {ex.trigger_type} &rarr; {ex.entity_type}
                  </span>
                  <span className="font-semibold text-[#1d7afc]">{ex.status}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-4">
          <div className="flex items-center gap-2">
            <LinkIcon className="size-4 text-[#1d7afc]" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Connect Integration</h2>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault()
              addInt.mutate()
            }}
            className="space-y-2.5"
          >
            <input
              placeholder="Connection label (e.g. Support Gmail)"
              value={intForm.name}
              onChange={(e) => setIntForm({ ...intForm, name: e.target.value })}
              className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2 text-xs"
              required
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={intForm.provider}
                onChange={(e) => setIntForm({ ...intForm, provider: e.target.value })}
                className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080d1a] px-3 py-2 text-xs"
              >
                <option value="GMAIL">Gmail API</option>
                <option value="OUTLOOK">Microsoft Graph</option>
                <option value="IMAP">IMAP</option>
                <option value="SHOPIFY">Shopify</option>
                <option value="WOOCOMMERCE">WooCommerce</option>
                <option value="ACCOUNTING">Accounting System</option>
                <option value="S3">S3 Object Storage</option>
              </select>
              <select
                value={intForm.category}
                onChange={(e) => setIntForm({ ...intForm, category: e.target.value })}
                className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080d1a] px-3 py-2 text-xs"
              >
                <option value="INBOX">Inbox</option>
                <option value="COMMERCE">Commerce</option>
                <option value="ACCOUNTING">Accounting</option>
                <option value="STORAGE">Storage</option>
              </select>
            </div>
            <input
              type="password"
              placeholder="API Key / OAuth Token (optional; encrypted at rest)"
              value={intForm.token}
              onChange={(e) => setIntForm({ ...intForm, token: e.target.value })}
              className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="w-full rounded-xl bg-slate-900 dark:bg-[#1d7afc] text-white py-2 text-xs font-semibold"
            >
              Save Connection
            </button>
          </form>

          <div className="space-y-2 text-xs">
            {(intQ.data?.items || []).map((i) => (
              <div key={i.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-white/5 px-3.5 py-2.5">
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  {i.name} <span className="text-slate-400 font-normal">({i.provider})</span>
                </span>
                <div className="flex items-center gap-1.5">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      i.status === 'CONNECTED'
                        ? 'bg-emerald-500/15 text-emerald-600'
                        : 'bg-amber-500/15 text-amber-600'
                    }`}
                  >
                    {i.status}
                  </span>
                  <button
                    type="button"
                    onClick={() => healthInt.mutate(i.id)}
                    className="rounded-lg border border-slate-200 dark:border-white/10 px-2 py-0.5 text-[10px] font-medium hover:border-[#1d7afc]"
                  >
                    Test
                  </button>
                  <button
                    type="button"
                    onClick={() => syncInt.mutate(i.id)}
                    className="rounded-lg bg-[#1d7afc] text-white px-2 py-0.5 text-[10px] font-medium"
                  >
                    Sync
                  </button>
                  <button
                    type="button"
                    onClick={() => delInt.mutate(i.id)}
                    className="rounded-lg border border-slate-200 dark:border-white/10 px-2 py-0.5 text-[10px] font-medium text-rose-500"
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
