import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'

export default function CustomerOpsPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [replyDraft, setReplyDraft] = useState('')
  const [form, setForm] = useState({ customer_name: '', customer_email: '', subject: '', body: '' })

  const casesQ = useQuery({
    queryKey: ['fp-cases'],
    queryFn: () => api.get<{ items: any[] }>('/flowpilot/customer-ops/cases'),
  })

  const detailQ = useQuery({
    queryKey: ['fp-case-detail', selectedId],
    queryFn: () => api.get<any>(`/flowpilot/customer-ops/cases/${selectedId}`),
    enabled: Boolean(selectedId),
  })

  const ingestMut = useMutation({
    mutationFn: () => api.post<any>('/flowpilot/customer-ops/cases', form),
    onSuccess: (res) => {
      toast.ok(`Case ${res.case_number} ingested (${res.status})`)
      setForm({ customer_name: '', customer_email: '', subject: '', body: '' })
      setSelectedId(res.id)
      setReplyDraft(res.suggested_reply || '')
      void qc.invalidateQueries({ queryKey: ['fp-cases'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const decideMut = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: string }) =>
      api.post(`/flowpilot/customer-ops/cases/${id}/decide`, {
        decision,
        reply_override: replyDraft || undefined,
      }),
    onSuccess: () => {
      toast.ok('Decision recorded')
      void qc.invalidateQueries({ queryKey: ['fp-cases'] })
      void qc.invalidateQueries({ queryKey: ['fp-case-detail', selectedId] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const detail = detailQ.data
  const activeCase = detail?.case

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold">Customer Operations</h1>
        <p className="text-xs text-slate-500">AI complaint classification, order matching, refund policy evaluation, and human-approved replies.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Ingest + List */}
        <div className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              ingestMut.mutate()
            }}
            className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0e1629] p-4 space-y-2.5"
          >
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">Simulate / Ingest Inbound Email</h2>
            <input placeholder="Customer name" value={form.customer_name} onChange={(e) => setForm({ ...form, customer_name: e.target.value })} className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-transparent px-3 py-1.5 text-xs" />
            <input type="email" placeholder="Customer email" value={form.customer_email} onChange={(e) => setForm({ ...form, customer_email: e.target.value })} className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-transparent px-3 py-1.5 text-xs" required />
            <input placeholder="Subject (e.g. Damaged item ORD-1001)" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-transparent px-3 py-1.5 text-xs" required />
            <textarea rows={3} placeholder="Email body..." value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-transparent px-3 py-1.5 text-xs" required />
            <button type="submit" disabled={ingestMut.isPending} className="w-full rounded-lg bg-[#0a74cc] text-white py-2 text-xs font-semibold">Ingest &amp; Analyze</button>
          </form>

          <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0e1629] p-4 space-y-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">Cases ({casesQ.data?.items?.length ?? 0})</h2>
            <div className="space-y-1.5 max-h-96 overflow-y-auto">
              {(casesQ.data?.items || []).map((c) => (
                <button
                  key={c.id}
                  onClick={() => {
                    setSelectedId(c.id)
                    setReplyDraft(c.suggested_reply || '')
                  }}
                  className={`w-full text-left rounded-lg p-2.5 text-xs border transition ${
                    selectedId === c.id
                      ? 'border-[#0a74cc] bg-[#0a74cc]/5'
                      : 'border-slate-100 dark:border-white/5 hover:bg-slate-50 dark:hover:bg-white/5'
                  }`}
                >
                  <div className="flex justify-between font-bold">
                    <span>{c.case_number}</span>
                    <span className="text-[10px] text-[#0a74cc]">{c.status}</span>
                  </div>
                  <p className="truncate font-medium mt-0.5">{c.subject}</p>
                  <p className="text-[11px] text-slate-400">{c.category} · {(c.confidence_score * 100).toFixed(0)}% conf</p>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Workspace */}
        <div className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0e1629] p-5">
          {!activeCase ? (
            <p className="text-xs text-slate-400 py-16 text-center">Select a case or ingest an email to open the case workspace.</p>
          ) : (
            <div className="space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-white/10">
                <div>
                  <h2 className="text-base font-bold">{activeCase.case_number}: {activeCase.subject}</h2>
                  <p className="text-slate-500">{activeCase.customer_email} · Category: <strong>{activeCase.category}</strong></p>
                </div>
                <span className="rounded bg-slate-900 text-white dark:bg-white dark:text-slate-900 px-2.5 py-1 text-[10px] font-bold">{activeCase.status}</span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-lg bg-slate-50 dark:bg-white/5 p-3">
                  <p className="font-bold text-slate-500 mb-1">Policy Evaluation</p>
                  <p>Auto-resolve: <strong>{activeCase.policy_evaluation?.auto_resolve_permitted ? 'Yes' : 'No (Human Required)'}</strong></p>
                  {(activeCase.policy_evaluation?.reasons || []).map((r: string, idx: number) => (
                    <p key={idx} className="text-amber-600 mt-0.5">• {r}</p>
                  ))}
                </div>
                <div className="rounded-lg bg-slate-50 dark:bg-white/5 p-3">
                  <p className="font-bold text-slate-500 mb-1">Matched Order &amp; Confidence</p>
                  <p>Order: <strong>{detail?.matched_order?.order_number || 'Not matched'}</strong></p>
                  <p>Confidence: <strong>{(activeCase.confidence_score * 100).toFixed(1)}%</strong></p>
                </div>
              </div>

              <div className="space-y-2">
                <p className="font-bold text-slate-500">Conversation</p>
                {(detail?.messages || []).map((m: any) => (
                  <div key={m.id} className="rounded-lg border border-slate-100 dark:border-white/10 p-3">
                    <p className="font-semibold text-[11px] text-slate-400">{m.direction} · {m.sender}</p>
                    <p className="mt-1 whitespace-pre-wrap">{m.body}</p>
                  </div>
                ))}
              </div>

              <div className="space-y-2">
                <p className="font-bold text-slate-500">Suggested Reply (Edit before approving)</p>
                <textarea
                  rows={4}
                  value={replyDraft}
                  onChange={(e) => setReplyDraft(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-transparent p-3 text-xs"
                />
                {activeCase.status !== 'RESOLVED' && activeCase.status !== 'REJECTED' && (
                  <div className="flex flex-wrap gap-2">
                    <button onClick={() => decideMut.mutate({ id: activeCase.id, decision: 'APPROVE' })} className="rounded-lg bg-emerald-600 text-white px-4 py-2 font-semibold">Approve &amp; Send Reply</button>
                    <button onClick={() => decideMut.mutate({ id: activeCase.id, decision: 'ESCALATE' })} className="rounded-lg bg-amber-500 text-white px-4 py-2 font-semibold">Escalate</button>
                    <button onClick={() => decideMut.mutate({ id: activeCase.id, decision: 'REJECT' })} className="rounded-lg bg-rose-600 text-white px-4 py-2 font-semibold">Reject</button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
