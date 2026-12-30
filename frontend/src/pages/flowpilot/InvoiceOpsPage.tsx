import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowUpTrayIcon,
  PlusIcon,
  CheckIcon,
  XMarkIcon,
  SparklesIcon,
} from '@heroicons/react/24/outline'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'
import { ApprovalDrawer, StatusBadge } from '@/components/automate/AutomateUI'

function daysPastDue(dueDate?: string | null): number {
  if (!dueDate) return 0
  const d = new Date(dueDate)
  if (Number.isNaN(d.getTime())) return 0
  const diff = Math.floor((Date.now() - d.getTime()) / 86400000)
  return Math.max(0, diff)
}

export default function InvoiceOpsPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const [file, setFile] = useState<File | null>(null)
  const [showUpload, setShowUpload] = useState(false)
  const [selectedInvoice, setSelectedInvoice] = useState<any | null>(null)
  const [showPo, setShowPo] = useState(false)
  const [tab, setTab] = useState<'ALL' | 'AWAITING_APPROVAL' | 'DISCREPANCY' | 'APPROVED'>('ALL')
  const [poForm, setPoForm] = useState({ po_number: '', supplier_name: '', total_amount: '' })

  const invoicesQ = useQuery({
    queryKey: ['fp-invoices'],
    queryFn: () => api.get<{ items: any[] }>('/flowpilot/invoice-ops/invoices'),
  })
  const posQ = useQuery({
    queryKey: ['fp-pos'],
    queryFn: () => api.get<{ items: any[] }>('/flowpilot/invoice-ops/purchase-orders'),
  })

  const createPoMut = useMutation({
    mutationFn: () => api.post('/flowpilot/invoice-ops/purchase-orders', poForm),
    onSuccess: () => {
      toast.ok('Purchase Order created')
      setPoForm({ po_number: '', supplier_name: '', total_amount: '' })
      setShowPo(false)
      void qc.invalidateQueries({ queryKey: ['fp-pos'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const uploadMut = useMutation({
    mutationFn: () => {
      if (!file) throw new Error('Select a PDF or text invoice file')
      return api.upload<any>('/flowpilot/invoice-ops/invoices/upload', file)
    },
    onSuccess: (res) => {
      toast.ok(`Extracted ${res.invoice_number || 'invoice'} (${res.status})`)
      setFile(null)
      setShowUpload(false)
      void qc.invalidateQueries({ queryKey: ['fp-invoices'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const decideMut = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: 'APPROVE' | 'REJECT' }) =>
      api.post(`/flowpilot/invoice-ops/invoices/${id}/decide`, { decision }),
    onSuccess: () => {
      toast.ok('Invoice decision saved')
      void qc.invalidateQueries({ queryKey: ['fp-invoices'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const invoices = invoicesQ.data?.items || []

  const aging = useMemo(() => {
    const b = [
      { label: '1–30 days', amount: 0, count: 0, color: '#d97706' },
      { label: '31–60 days', amount: 0, count: 0, color: '#dc2626' },
      { label: '61–90 days', amount: 0, count: 0, color: '#94a3b8' },
      { label: '90+ days', amount: 0, count: 0, color: '#94a3b8' },
    ]
    let totalAtRisk = 0
    let atRiskCount = 0

    for (const inv of invoices) {
      if (inv.status === 'APPROVED') continue
      const amt = Number(inv.total_amount || 0)
      const d = daysPastDue(inv.due_date)
      totalAtRisk += amt
      atRiskCount += 1
      if (d <= 30) {
        b[0].amount += amt
        b[0].count += 1
      } else if (d <= 60) {
        b[1].amount += amt
        b[1].count += 1
      } else if (d <= 90) {
        b[2].amount += amt
        b[2].count += 1
      } else {
        b[3].amount += amt
        b[3].count += 1
      }
    }
    return { buckets: b, totalAtRisk, atRiskCount }
  }, [invoices])

  const filtered = useMemo(() => {
    if (tab === 'AWAITING_APPROVAL') return invoices.filter((i) => i.status === 'AWAITING_APPROVAL')
    if (tab === 'DISCREPANCY') return invoices.filter((i) => i.has_discrepancy || i.is_duplicate)
    if (tab === 'APPROVED') return invoices.filter((i) => i.status === 'APPROVED')
    return invoices
  }, [invoices, tab])

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">Invoices &amp; PO Reconciliation</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Field extraction, duplicate detection, arithmetic checks, and purchase order matching.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setShowPo((s) => !s)
              setShowUpload(false)
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50"
          >
            <PlusIcon className="size-3.5" />
            New PO ({posQ.data?.items?.length ?? 0})
          </button>
          <button
            type="button"
            onClick={() => {
              setShowUpload((s) => !s)
              setShowPo(false)
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-[#1d7afc] px-3.5 py-2 text-xs font-semibold text-white hover:opacity-90 transition"
          >
            <ArrowUpTrayIcon className="size-3.5" />
            Upload Invoice
          </button>
        </div>
      </div>

      {/* Collapsible Upload / PO Forms */}
      {showUpload && (
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-3">
          <h2 className="text-xs font-semibold text-slate-900 dark:text-white">Upload Supplier Invoice (PDF / Text / CSV)</h2>
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="file"
              accept=".pdf,.txt,.csv"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="text-xs text-slate-600 dark:text-slate-300"
            />
            <button
              type="button"
              onClick={() => uploadMut.mutate()}
              disabled={!file || uploadMut.isPending}
              className="rounded-xl bg-[#1d7afc] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
            >
              {uploadMut.isPending ? 'Extracting...' : 'Extract & Reconcile'}
            </button>
          </div>
        </div>
      )}

      {showPo && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            createPoMut.mutate()
          }}
          className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-3"
        >
          <h2 className="text-xs font-semibold text-slate-900 dark:text-white">Create Purchase Order</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              placeholder="PO-2026-01"
              value={poForm.po_number}
              onChange={(e) => setPoForm({ ...poForm, po_number: e.target.value })}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2 text-xs"
              required
            />
            <input
              placeholder="Supplier name"
              value={poForm.supplier_name}
              onChange={(e) => setPoForm({ ...poForm, supplier_name: e.target.value })}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2 text-xs"
              required
            />
            <input
              type="number"
              step="0.01"
              placeholder="Total amount"
              value={poForm.total_amount}
              onChange={(e) => setPoForm({ ...poForm, total_amount: e.target.value })}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2 text-xs"
              required
            />
          </div>
          <button type="submit" className="rounded-xl bg-slate-900 dark:bg-[#1d7afc] px-4 py-2 text-xs font-semibold text-white">
            Save Purchase Order
          </button>
        </form>
      )}

      {/* Cash at Risk + 4 Aging Buckets */}
      <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <p className="text-xs font-medium text-slate-400">Cash at risk / Open payables</p>
            <p className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white mt-0.5">
              KSh {aging.totalAtRisk.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </p>
            <p className="text-[11px] text-slate-400 mt-0.5">{aging.atRiskCount} open invoices awaiting approval or reconciliation</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {aging.buckets.map((bucket) => {
            const pct = aging.totalAtRisk > 0 ? Math.min(100, Math.round((bucket.amount / aging.totalAtRisk) * 100)) : 0
            return (
              <div
                key={bucket.label}
                className="rounded-xl border border-slate-200/80 dark:border-white/10 p-3.5 space-y-2"
              >
                <p className="text-[11px] font-medium text-slate-400">{bucket.label}</p>
                <p className="text-lg font-semibold text-slate-900 dark:text-white">
                  KSh {bucket.amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </p>
                <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-white/10 overflow-hidden">
                  <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: bucket.color }} />
                </div>
                <p className="text-[11px] text-slate-400">
                  {bucket.count > 0 ? `${bucket.count} invoice${bucket.count > 1 ? 's' : ''}` : 'Nothing in this band'}
                </p>
              </div>
            )
          })}
        </div>
      </div>

      {/* Tabs + Invoices Table */}
      <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-4">
        <div className="flex flex-wrap items-center gap-4 border-b border-slate-100 dark:border-white/10 pb-2.5 text-xs">
          {(
            [
              ['ALL', 'All', invoices.length],
              ['AWAITING_APPROVAL', 'Awaiting approval', invoices.filter((i) => i.status === 'AWAITING_APPROVAL').length],
              ['DISCREPANCY', 'Discrepancies', invoices.filter((i) => i.has_discrepancy || i.is_duplicate).length],
              ['APPROVED', 'Approved', invoices.filter((i) => i.status === 'APPROVED').length],
            ] as const
          ).map(([key, label, count]) => {
            const active = tab === key
            return (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`inline-flex items-center gap-1.5 pb-1 font-medium transition border-b-2 -mb-[11px] ${
                  active
                    ? 'border-slate-900 dark:border-white text-slate-900 dark:text-white font-semibold'
                    : 'border-transparent text-slate-400 hover:text-slate-700'
                }`}
              >
                <span>{label}</span>
                <span className="rounded-full bg-slate-100 dark:bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold">
                  {count}
                </span>
              </button>
            )
          })}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 dark:border-white/10 text-[11px] font-medium text-slate-400">
                <th className="py-2.5">Invoice</th>
                <th className="py-2.5">Supplier</th>
                <th className="py-2.5">PO #</th>
                <th className="py-2.5">Amount</th>
                <th className="py-2.5">Due</th>
                <th className="py-2.5">Checks</th>
                <th className="py-2.5">Status</th>
                <th className="py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/5">
              {filtered.map((inv) => {
                const overdue = daysPastDue(inv.due_date)
                return (
                  <tr
                    key={inv.id}
                    onClick={() => setSelectedInvoice(inv)}
                    className="cursor-pointer hover:bg-slate-50/70 dark:hover:bg-white/5 transition"
                  >
                    <td className="py-3 font-mono font-semibold text-slate-900 dark:text-white">
                      {inv.invoice_number || '—'}
                    </td>
                    <td className="py-3 font-medium text-slate-800 dark:text-slate-200">{inv.supplier_name || '—'}</td>
                    <td className="py-3 text-slate-500">{inv.po_number || '—'}</td>
                    <td className="py-3 font-semibold text-slate-900 dark:text-white">
                      {inv.currency} {Number(inv.total_amount || 0).toLocaleString()}
                    </td>
                    <td className="py-3 text-slate-500">
                      {inv.due_date || '—'}
                      {overdue > 0 && inv.status !== 'APPROVED' && (
                        <span className="ml-1.5 rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-medium text-rose-600">
                          {overdue}d
                        </span>
                      )}
                    </td>
                    <td className="py-3 max-w-xs truncate">
                      {inv.validation_warnings?.length ? (
                        <span className="text-amber-600 font-medium">{inv.validation_warnings[0]}</span>
                      ) : (
                        <span className="text-emerald-600 font-medium">Arithmetic &amp; PO clean</span>
                      )}
                    </td>
                    <td className="py-3">
                      <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 dark:border-white/10 px-2.5 py-0.5 text-[10px] font-semibold">
                        <SparklesIcon className="size-3 text-slate-400" />
                        {inv.status}
                      </span>
                    </td>
                    <td className="py-3 text-right space-x-1.5 whitespace-nowrap">
                      {inv.status === 'AWAITING_APPROVAL' && (
                        <>
                          <button
                            type="button"
                            onClick={() => decideMut.mutate({ id: inv.id, decision: 'APPROVE' })}
                            className="inline-flex items-center gap-1 rounded-lg bg-slate-900 dark:bg-[#1d7afc] px-2.5 py-1 text-[11px] font-semibold text-white"
                          >
                            <CheckIcon className="size-3" />
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => decideMut.mutate({ id: inv.id, decision: 'REJECT' })}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-white/10 px-2.5 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300"
                          >
                            <XMarkIcon className="size-3" />
                            Reject
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                )
              })}
              {!filtered.length && (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-xs text-slate-400">
                    No invoices in this view. Upload a PDF or text invoice to extract &amp; reconcile.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ApprovalDrawer
        open={Boolean(selectedInvoice)}
        title={selectedInvoice ? `Invoice ${selectedInvoice.invoice_number || 'Review'}` : 'Invoice Review'}
        subtitle={selectedInvoice?.supplier_name}
        onClose={() => setSelectedInvoice(null)}
      >
        {selectedInvoice && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 p-3.5">
              <div>
                <p className="text-[11px] text-slate-400">Amount</p>
                <p className="font-semibold text-sm">{selectedInvoice.currency} {Number(selectedInvoice.total_amount || 0).toLocaleString()}</p>
              </div>
              <div>
                <p className="text-[11px] text-slate-400">PO Number</p>
                <p className="font-mono font-semibold">{selectedInvoice.po_number || 'Unmatched'}</p>
              </div>
              <div>
                <p className="text-[11px] text-slate-400">Due Date</p>
                <p>{selectedInvoice.due_date || '—'}</p>
              </div>
              <div>
                <p className="text-[11px] text-slate-400">Status</p>
                <StatusBadge status={selectedInvoice.status} />
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="font-semibold text-slate-900 dark:text-white">Deterministic Validation Checks</p>
              {selectedInvoice.validation_warnings?.length ? (
                <ul className="space-y-1 text-amber-600 list-disc pl-4">
                  {selectedInvoice.validation_warnings.map((w: string, idx: number) => (
                    <li key={idx}>{w}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-emerald-600">All arithmetic, VAT, duplicate, and PO matching checks passed.</p>
              )}
            </div>

            {selectedInvoice.status === 'AWAITING_APPROVAL' && (
              <div className="flex gap-2 pt-3 border-t border-slate-200 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => {
                    decideMut.mutate({ id: selectedInvoice.id, decision: 'APPROVE' })
                    setSelectedInvoice(null)
                  }}
                  className="flex-1 rounded-xl bg-[#1d7afc] text-white py-2 font-semibold"
                >
                  Approve Invoice
                </button>
                <button
                  type="button"
                  onClick={() => {
                    decideMut.mutate({ id: selectedInvoice.id, decision: 'REJECT' })
                    setSelectedInvoice(null)
                  }}
                  className="flex-1 rounded-xl border border-slate-200 dark:border-white/10 py-2 font-semibold text-rose-600"
                >
                  Reject
                </button>
              </div>
            )}
          </div>
        )}
      </ApprovalDrawer>
    </div>
  )
}
