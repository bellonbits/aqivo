import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'

export default function ApprovalsPage() {
  const qc = useQueryClient()
  const toast = useToast()

  const approvalsQ = useQuery({
    queryKey: ['fp-approvals'],
    queryFn: () => api.get<{ items: any[] }>('/flowpilot/approvals'),
  })

  const decideMut = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: string }) =>
      api.post(`/flowpilot/approvals/${id}/decide`, { decision }),
    onSuccess: () => {
      toast.ok('Approval decision recorded')
      void qc.invalidateQueries({ queryKey: ['fp-approvals'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold">Human Approval Queue</h1>
        <p className="text-xs text-slate-500">Centralized review queue for customer refunds, escalations, and supplier invoice exceptions.</p>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0e1629] p-5 space-y-3">
        {(approvalsQ.data?.items || []).map((a) => (
          <div key={a.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-100 dark:border-white/10 p-4 text-xs">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="font-bold">{a.entity_type.replace('_', ' ')}</span>
                <span className="rounded bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-600">{a.priority}</span>
                <span className="rounded bg-slate-100 dark:bg-white/10 px-2 py-0.5 text-[10px] font-bold">{a.status}</span>
              </div>
              <p className="text-slate-600 dark:text-slate-300">{a.reason}</p>
              <p className="text-[11px] text-[#0a74cc]">AI Recommendation: {a.ai_recommendation}</p>
            </div>
            {a.status === 'PENDING' && (
              <div className="flex gap-2">
                <button onClick={() => decideMut.mutate({ id: a.id, decision: 'APPROVE' })} className="rounded-lg bg-emerald-600 text-white px-3 py-1.5 font-semibold">Approve</button>
                <button onClick={() => decideMut.mutate({ id: a.id, decision: 'REJECT' })} className="rounded-lg bg-rose-600 text-white px-3 py-1.5 font-semibold">Reject</button>
              </div>
            )}
          </div>
        ))}
        {!approvalsQ.data?.items?.length && <p className="text-xs text-slate-400 py-8 text-center">No approval items in queue.</p>}
      </div>
    </div>
  )
}
