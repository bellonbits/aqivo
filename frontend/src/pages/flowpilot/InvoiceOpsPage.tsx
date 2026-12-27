import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'

export default function InvoiceOpsPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const [file, setFile] = useState<File | null>(null)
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

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold">Invoice Operations &amp; PO Reconciliation</h1>
        <p className="text-xs text-slate-500">Upload supplier invoices for field extraction, duplicate detection, arithmetic checks, and PO matching.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0e1629] p-5 space-y-3">
          <h2 className="text-sm font-bold">Upload Supplier Invoice (PDF / Text)</h2>
          <input type="file" accept=".pdf,.txt,.csv" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="block w-full text-xs" />
          <button onClick={() => uploadMut.mutate()} disabled={!file || uploadMut.isPending} className="rounded-lg bg-[#0a74cc] text-white px-4 py-2 text-xs font-semibold">
            Extract &amp; Reconcile
          </button>
        </div>

        <form onSubmit={(e) => { e.preventDefault(); createPoMut.mutate() }} className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0e1629] p-5 space-y-3">
          <h2 className="text-sm font-bold">Create Purchase Order ({posQ.data?.items?.length ?? 0})</h2>
          <div className="grid grid-cols-3 gap-2">
            <input placeholder="PO-2026-01" value={poForm.po_number} onChange={(e) => setPoForm({ ...poForm, po_number: e.target.value })} className="rounded-lg border border-slate-200 dark:border-white/10 bg-transparent px-3 py-1.5 text-xs" required />
            <input placeholder="Supplier name" value={poForm.supplier_name} onChange={(e) => setPoForm({ ...poForm, supplier_name: e.target.value })} className="rounded-lg border border-slate-200 dark:border-white/10 bg-transparent px-3 py-1.5 text-xs" required />
            <input type="number" step="0.01" placeholder="Total" value={poForm.total_amount} onChange={(e) => setPoForm({ ...poForm, total_amount: e.target.value })} className="rounded-lg border border-slate-200 dark:border-white/10 bg-transparent px-3 py-1.5 text-xs" required />
          </div>
          <button type="submit" className="rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-4 py-2 text-xs font-semibold">Save PO</button>
        </form>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0e1629] p-5 overflow-x-auto">
        <h2 className="text-sm font-bold mb-3">Supplier Invoices</h2>
        <table className="w-full text-xs">
          <thead className="text-left text-slate-400 border-b border-slate-100 dark:border-white/10">
            <tr><th className="py-2">Invoice #</th><th>Supplier</th><th>PO #</th><th>Total</th><th>Warnings</th><th>Status</th><th>Action</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-white/5">
            {(invoicesQ.data?.items || []).map((inv) => (
              <tr key={inv.id}>
                <td className="py-2.5 font-mono font-semibold">{inv.invoice_number || '—'}</td>
                <td>{inv.supplier_name || '—'}</td>
                <td>{inv.po_number || '—'}</td>
                <td>{inv.currency} {inv.total_amount.toLocaleString()}</td>
                <td className="max-w-xs text-amber-600">{inv.validation_warnings?.length ? inv.validation_warnings[0] : 'Clean'}</td>
                <td><span className="rounded bg-slate-100 dark:bg-white/10 px-2 py-0.5 text-[10px] font-bold">{inv.status}</span></td>
                <td className="space-x-1.5">
                  {inv.status === 'AWAITING_APPROVAL' && (
                    <>
                      <button onClick={() => decideMut.mutate({ id: inv.id, decision: 'APPROVE' })} className="rounded bg-emerald-600 text-white px-2.5 py-1 text-[10px] font-semibold">Approve</button>
                      <button onClick={() => decideMut.mutate({ id: inv.id, decision: 'REJECT' })} className="rounded bg-rose-600 text-white px-2.5 py-1 text-[10px] font-semibold">Reject</button>
                    </>
                  )}
                </td>
              </tr>
            ))}
            {!invoicesQ.data?.items?.length && <tr><td colSpan={7} className="py-6 text-center text-slate-400">No supplier invoices ingested yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  )
}
