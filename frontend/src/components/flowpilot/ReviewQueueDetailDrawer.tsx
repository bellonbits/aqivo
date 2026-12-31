import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileText,
  HelpCircle,
  ShieldAlert,
  Sparkles,
  UserPlus,
  XCircle,
} from 'lucide-react'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'
import { ApprovalDrawer } from '@/components/automate/AutomateUI'

export function ReviewQueueDetailDrawer({
  reviewId,
  reviewers,
  onClose,
}: {
  reviewId: string | null
  reviewers: { id: string; name: string; email: string }[]
  onClose: () => void
}) {
  const qc = useQueryClient()
  const toast = useToast()

  const detailQ = useQuery({
    queryKey: ['rq-detail', reviewId],
    queryFn: () => api.get<any>(`/approvals/${reviewId}`),
    enabled: Boolean(reviewId),
  })
  const evidenceQ = useQuery({
    queryKey: ['rq-evidence', reviewId],
    queryFn: () => api.get<{ attachments: any[]; mismatches: string[] }>(`/approvals/${reviewId}/evidence`),
    enabled: Boolean(reviewId),
  })
  const historyQ = useQuery({
    queryKey: ['rq-history', reviewId],
    queryFn: () => api.get<{ items: any[] }>(`/approvals/${reviewId}/history`),
    enabled: Boolean(reviewId),
  })

  const [actionMode, setActionMode] = useState<'NONE' | 'APPROVE' | 'REJECT' | 'INFO' | 'ASSIGN' | 'ESCALATE'>('NONE')
  const [note, setNote] = useState('')
  const [reason, setReason] = useState('')
  const [assignee, setAssignee] = useState('')

  const invalidateAll = () => {
    setActionMode('NONE')
    setNote('')
    setReason('')
    void qc.invalidateQueries({ queryKey: ['rq-list'] })
    void qc.invalidateQueries({ queryKey: ['rq-summary'] })
    void qc.invalidateQueries({ queryKey: ['rq-detail', reviewId] })
    void qc.invalidateQueries({ queryKey: ['rq-history', reviewId] })
  }

  const approveMut = useMutation({
    mutationFn: () => api.post(`/approvals/${reviewId}/approve`, { comments: note }),
    onSuccess: () => {
      toast.ok('Action approved and recorded')
      invalidateAll()
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const rejectMut = useMutation({
    mutationFn: () => api.post(`/approvals/${reviewId}/reject`, { reason: reason || 'Policy mismatch', comments: note }),
    onSuccess: () => {
      toast.ok('Request rejected and recorded')
      invalidateAll()
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const infoMut = useMutation({
    mutationFn: () =>
      api.post(`/approvals/${reviewId}/request-information`, {
        missing_info: reason || note,
        assign_to_id: assignee || null,
      }),
    onSuccess: () => {
      toast.ok('Additional information requested')
      invalidateAll()
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const assignMut = useMutation({
    mutationFn: () => api.post(`/approvals/${reviewId}/assign`, { assigned_to_id: assignee, note }),
    onSuccess: () => {
      toast.ok('Review reassigned')
      invalidateAll()
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const escalateMut = useMutation({
    mutationFn: () => api.post(`/approvals/${reviewId}/escalate`, { reason: reason || 'FINANCIAL_EXPOSURE', comments: note }),
    onSuccess: () => {
      toast.ok('Review escalated')
      invalidateAll()
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const d = detailQ.data
  const s = d?.summary
  const biz = d?.business_context || {}
  const ai = d?.ai_context || {}
  const mismatches = evidenceQ.data?.mismatches || []
  const attachments = evidenceQ.data?.attachments || []
  const timeline = historyQ.data?.items || []
  const canDecide = s && ['PENDING', 'INFO_REQUESTED', 'ESCALATED'].includes(s.status)

  return (
    <ApprovalDrawer
      open={Boolean(reviewId)}
      title={s ? `${s.review_code} · ${s.request_type}` : 'Review Details'}
      subtitle={s ? `${s.counterparty} · Status: ${s.status} · Priority: ${s.priority}` : undefined}
      onClose={onClose}
    >
      {detailQ.isLoading && <p className="py-10 text-center text-xs text-[#718096]">Loading review context...</p>}

      {s && (
        <div className="space-y-5 text-xs">
          {/* Two-Column Business Context vs AI Recommendation */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Left: Business Context & Evidence */}
            <div className="space-y-3 rounded-xl border border-[#E7ECF2] dark:border-white/10 p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#718096]">
                Verified Business Context
              </p>

              {biz.type === 'SUPPLIER_INVOICE' ? (
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <span className="text-[#718096]">Invoice #</span>
                      <p className="font-mono font-semibold">{biz.invoice_number || '—'}</p>
                    </div>
                    <div>
                      <span className="text-[#718096]">PO Reference</span>
                      <p className="font-mono font-semibold">{biz.po_number || 'None'}</p>
                    </div>
                    <div>
                      <span className="text-[#718096]">Supplier</span>
                      <p className="font-semibold">{biz.supplier_name || '—'}</p>
                    </div>
                    <div>
                      <span className="text-[#718096]">Total Amount</span>
                      <p className="font-semibold text-[#0095D4]">
                        {biz.currency} {Number(biz.total_amount || 0).toLocaleString()}
                      </p>
                    </div>
                  </div>
                  {(biz.line_items || []).length > 0 && (
                    <div className="pt-2 border-t border-[#E7ECF2] dark:border-white/10">
                      <p className="text-[11px] font-medium text-[#718096] mb-1">Line Items</p>
                      <div className="space-y-1 max-h-28 overflow-y-auto">
                        {biz.line_items.map((li: any, i: number) => (
                          <div key={i} className="flex justify-between text-[11px]">
                            <span className="truncate pr-2">{li.description}</span>
                            <span className="font-mono shrink-0">{Number(li.total || 0).toLocaleString()}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <span className="text-[#718096]">Case #</span>
                      <p className="font-mono font-semibold">{biz.case_number || '—'}</p>
                    </div>
                    <div>
                      <span className="text-[#718096]">Requested Refund</span>
                      <p className="font-semibold text-[#0095D4]">
                        KSh {Number(biz.requested_refund_amount || 0).toLocaleString()}
                      </p>
                    </div>
                    <div>
                      <span className="text-[#718096]">Customer</span>
                      <p className="font-semibold">{biz.customer_name || biz.customer_email || '—'}</p>
                    </div>
                    <div>
                      <span className="text-[#718096]">Policy</span>
                      <p className="font-semibold">{biz.policy_name || 'Standard'}</p>
                    </div>
                  </div>
                  {biz.subject && (
                    <div className="rounded-lg bg-slate-50 dark:bg-white/5 p-2.5">
                      <p className="font-semibold">{biz.subject}</p>
                      {biz.messages?.[0]?.body && (
                        <p className="mt-1 text-[11px] text-[#718096] line-clamp-4">{biz.messages[0].body}</p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Evidence & Mismatches */}
              {mismatches.length > 0 && (
                <div className="rounded-lg border border-amber-200 dark:border-amber-500/30 bg-amber-50/70 dark:bg-amber-500/10 p-2.5 space-y-1">
                  <p className="font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1">
                    <AlertTriangle className="size-3.5" /> Evidence Discrepancies
                  </p>
                  {mismatches.map((m, i) => (
                    <p key={i} className="text-[11px] text-amber-700 dark:text-amber-200">
                      • {m}
                    </p>
                  ))}
                </div>
              )}

              {attachments.length > 0 && (
                <div className="space-y-1">
                  <p className="text-[11px] font-medium text-[#718096]">Attachments</p>
                  {attachments.map((att) => (
                    <div key={att.id} className="flex items-center gap-1.5 text-[11px] text-[#0095D4]">
                      <FileText className="size-3.5" /> {att.filename}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Right: AI Recommendation vs Verified Facts & Policy Checks */}
            <div className="space-y-3 rounded-xl border border-[#E7ECF2] dark:border-white/10 p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#0095D4] flex items-center gap-1">
                <Sparkles className="size-3.5" /> AI Recommendation &amp; Policy Checks
              </p>

              <div className="rounded-lg bg-[#0095D4]/5 border border-[#0095D4]/20 p-3 space-y-1">
                <p className="text-[10px] font-semibold uppercase text-[#0095D4]">AI Interpretation (Non-Authoritative)</p>
                <p className="text-[#172033] dark:text-white">{ai.recommendation || s.reason}</p>
                <div className="flex flex-wrap gap-2 pt-1 text-[10px] text-[#718096]">
                  <span>Confidence: {s.confidence_pct ?? 'N/A'}%</span>
                  {ai.model_version && <span>· Model: {ai.model_version}</span>}
                </div>
              </div>

              <div>
                <p className="text-[11px] font-medium text-[#718096] mb-1">Verified Source Facts</p>
                <ul className="space-y-1 text-[11px]">
                  {(ai.verified_facts || []).map((f: string, i: number) => (
                    <li key={i} className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300">
                      <CheckCircle2 className="size-3 shrink-0" /> {f}
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <p className="text-[11px] font-medium text-[#718096] mb-1">Deterministic Policy Evaluation</p>
                <pre className="rounded-lg bg-slate-50 dark:bg-white/5 p-2.5 font-mono text-[10px] overflow-x-auto">
                  {JSON.stringify(ai.policy_checks || {}, null, 2)}
                </pre>
              </div>
            </div>
          </div>

          {/* Decision Controls */}
          {canDecide && (
            <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 p-4 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActionMode('APPROVE')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 text-white px-3 py-1.5 font-semibold hover:bg-emerald-700"
                >
                  <CheckCircle2 className="size-3.5" /> Approve
                </button>
                <button
                  type="button"
                  onClick={() => setActionMode('REJECT')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 text-white px-3 py-1.5 font-semibold hover:bg-rose-700"
                >
                  <XCircle className="size-3.5" /> Reject
                </button>
                <button
                  type="button"
                  onClick={() => setActionMode('INFO')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7ECF2] dark:border-white/10 px-3 py-1.5 font-medium hover:bg-slate-50 dark:hover:bg-white/5"
                >
                  <HelpCircle className="size-3.5" /> Request Info
                </button>
                <button
                  type="button"
                  onClick={() => setActionMode('ASSIGN')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7ECF2] dark:border-white/10 px-3 py-1.5 font-medium hover:bg-slate-50 dark:hover:bg-white/5"
                >
                  <UserPlus className="size-3.5" /> Reassign
                </button>
                <button
                  type="button"
                  onClick={() => setActionMode('ESCALATE')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 text-amber-700 dark:text-amber-300 px-3 py-1.5 font-medium hover:bg-amber-50 dark:hover:bg-amber-500/10"
                >
                  <ShieldAlert className="size-3.5" /> Escalate
                </button>
              </div>

              {actionMode !== 'NONE' && (
                <div className="rounded-lg bg-slate-50 dark:bg-white/5 p-3 space-y-2.5 border border-[#E7ECF2] dark:border-white/10">
                  {actionMode === 'APPROVE' && (
                    <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                      Confirm authorizing <strong>{s.request_type}</strong>
                      {s.amount_kes ? ` (${s.currency} ${Number(s.amount_kes).toLocaleString()})` : ''}.
                    </p>
                  )}
                  {(actionMode === 'REJECT' || actionMode === 'INFO' || actionMode === 'ESCALATE') && (
                    <input
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder={
                        actionMode === 'REJECT'
                          ? 'Required rejection reason...'
                          : actionMode === 'INFO'
                          ? 'Specify missing information...'
                          : 'Escalation reason (e.g. FRAUD, POLICY_VIOLATION, SLA_BREACH)...'
                      }
                      className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-2.5 py-1.5"
                    />
                  )}
                  {(actionMode === 'ASSIGN' || actionMode === 'INFO') && (
                    <select
                      value={assignee}
                      onChange={(e) => setAssignee(e.target.value)}
                      className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-2.5 py-1.5"
                    >
                      <option value="">Select reviewer...</option>
                      {reviewers.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name} ({r.email})
                        </option>
                      ))}
                    </select>
                  )}
                  <textarea
                    rows={2}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Reviewer audit note..."
                    className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-2.5 py-1.5"
                  />
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => setActionMode('NONE')} className="rounded-lg border px-3 py-1">
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (actionMode === 'APPROVE') approveMut.mutate()
                        else if (actionMode === 'REJECT') rejectMut.mutate()
                        else if (actionMode === 'INFO') infoMut.mutate()
                        else if (actionMode === 'ASSIGN') assignMut.mutate()
                        else if (actionMode === 'ESCALATE') escalateMut.mutate()
                      }}
                      className="rounded-lg bg-[#0095D4] text-white px-3.5 py-1 font-semibold"
                    >
                      Confirm {actionMode}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Chronological Audit Timeline */}
          <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 p-4 space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#718096] flex items-center gap-1">
              <Clock className="size-3.5" /> Chronological Activity Timeline
            </p>
            <div className="space-y-1.5 max-h-40 overflow-y-auto">
              {timeline.map((ev: any, idx: number) => (
                <div key={idx} className="flex items-center justify-between rounded-lg bg-slate-50 dark:bg-white/5 px-3 py-1.5 text-[11px]">
                  <div>
                    <span className="font-mono font-semibold">{ev.action}</span>
                    <span className="ml-2 text-[#718096]">by {ev.actor_id}</span>
                  </div>
                  <span className="text-[10px] text-[#718096]">{ev.at ? new Date(ev.at).toLocaleString() : ''}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </ApprovalDrawer>
  )
}
