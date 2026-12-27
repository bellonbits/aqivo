import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  CheckIcon,
  XMarkIcon,
  SparklesIcon,
  ClipboardDocumentCheckIcon,
} from '@heroicons/react/24/outline'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'

export default function ApprovalsPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const [tab, setTab] = useState<'PENDING' | 'APPROVED' | 'REJECTED'>('PENDING')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [checkedIds, setCheckedIds] = useState<string[]>([])
  const [comments, setComments] = useState('')

  const approvalsQ = useQuery({
    queryKey: ['fp-approvals'],
    queryFn: () => api.get<{ items: any[] }>('/flowpilot/approvals'),
  })

  const decideMut = useMutation({
    mutationFn: ({ id, decision, note }: { id: string; decision: 'APPROVE' | 'REJECT'; note?: string }) =>
      api.post(`/flowpilot/approvals/${id}/decide`, { decision, comments: note || '' }),
    onSuccess: () => {
      toast.ok('Approval decision recorded in audit log')
      setComments('')
      void qc.invalidateQueries({ queryKey: ['fp-approvals'] })
      void qc.invalidateQueries({ queryKey: ['fp-overview'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const allItems = approvalsQ.data?.items || []
  const waitingItems = useMemo(() => allItems.filter((a) => a.status === 'PENDING'), [allItems])
  const approvedItems = useMemo(() => allItems.filter((a) => a.status === 'APPROVED'), [allItems])
  const rejectedItems = useMemo(() => allItems.filter((a) => a.status === 'REJECTED'), [allItems])

  const visibleItems = tab === 'PENDING' ? waitingItems : tab === 'APPROVED' ? approvedItems : rejectedItems
  const activeItem = visibleItems.find((a) => a.id === selectedId) || visibleItems[0] || null

  const toggleCheck = (id: string) => {
    setCheckedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  const batchApprove = async () => {
    for (const id of checkedIds) {
      await decideMut.mutateAsync({ id, decision: 'APPROVE' })
    }
    setCheckedIds([])
  }

  const priorityPill = (prio: string) => {
    const p = (prio || 'MEDIUM').toUpperCase()
    if (p === 'HIGH') return 'bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400'
    if (p === 'LOW') return 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300'
    return 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400'
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">Approval Inbox</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Nothing leaves the business until it&apos;s approved here. Every decision is recorded in the audit log.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-4 border-b border-slate-200/80 dark:border-white/10 pb-2.5 text-xs">
        {(
          [
            ['PENDING', 'Waiting', waitingItems.length],
            ['APPROVED', 'Approved', approvedItems.length],
            ['REJECTED', 'Rejected', rejectedItems.length],
          ] as const
        ).map(([key, label, count]) => {
          const active = tab === key
          return (
            <button
              key={key}
              type="button"
              onClick={() => {
                setTab(key)
                setSelectedId(null)
              }}
              className={`inline-flex items-center gap-1.5 pb-1 font-medium transition border-b-2 -mb-[11px] ${
                active
                  ? 'border-slate-900 dark:border-white text-slate-900 dark:text-white font-semibold'
                  : 'border-transparent text-slate-400 hover:text-slate-700'
              }`}
            >
              <span>{label}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                  active
                    ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                    : 'bg-slate-100 dark:bg-white/10 text-slate-500'
                }`}
              >
                {count}
              </span>
            </button>
          )
        })}
      </div>

      {/* Split-Pane Master Detail */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left List */}
        <div className="lg:col-span-5 space-y-3">
          {tab === 'PENDING' && checkedIds.length > 0 && (
            <div className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 px-3.5 py-2.5 text-xs">
              <span className="flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-200">
                <SparklesIcon className="size-3.5 text-[#1d7afc]" />
                {checkedIds.length} selected for approval
              </span>
              <button
                type="button"
                onClick={batchApprove}
                disabled={decideMut.isPending}
                className="rounded-lg bg-slate-900 dark:bg-[#1d7afc] px-3 py-1.5 text-[11px] font-semibold text-white"
              >
                Approve {checkedIds.length}
              </button>
            </div>
          )}

          <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] divide-y divide-slate-100 dark:divide-white/5 overflow-hidden">
            {visibleItems.map((a) => {
              const isSelected = activeItem?.id === a.id
              return (
                <div
                  key={a.id}
                  onClick={() => setSelectedId(a.id)}
                  className={`flex items-start justify-between gap-3 p-3.5 cursor-pointer transition ${
                    isSelected
                      ? 'bg-slate-50 dark:bg-white/10'
                      : 'hover:bg-slate-50/70 dark:hover:bg-white/5'
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    {tab === 'PENDING' && (
                      <input
                        type="checkbox"
                        checked={checkedIds.includes(a.id)}
                        onClick={(e) => e.stopPropagation()}
                        onChange={() => toggleCheck(a.id)}
                        className="mt-1 rounded border-slate-300"
                      />
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                        {a.entity_type?.replace('_', ' ') || 'Approval Item'}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">{a.reason}</p>
                    </div>
                  </div>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold shrink-0 ${priorityPill(a.priority)}`}>
                    ● {a.priority}
                  </span>
                </div>
              )
            })}
            {!visibleItems.length && (
              <div className="p-10 text-center text-xs text-slate-400">
                <ClipboardDocumentCheckIcon className="size-6 mx-auto mb-1.5 text-slate-300" />
                No items in {tab.toLowerCase()}.
              </div>
            )}
          </div>
        </div>

        {/* Right Detail */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5">
          {!activeItem ? (
            <div className="py-16 text-center text-xs text-slate-400">
              Select an item from the list to inspect its policy rule, AI recommendation, and approve or reject.
            </div>
          ) : (
            <div className="space-y-4 text-xs">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-white/10">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    {activeItem.entity_type?.replace('_', ' ')}
                  </h2>
                  <p className="mt-0.5 text-[11px] text-amber-600 dark:text-amber-400 font-medium">
                    ● Rule: {activeItem.reason}
                  </p>
                </div>
                <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${priorityPill(activeItem.priority)}`}>
                  {activeItem.priority}
                </span>
              </div>

              <div className="rounded-xl border border-slate-200/80 dark:border-white/10 divide-y divide-slate-100 dark:divide-white/5">
                <div className="flex justify-between px-3.5 py-2.5">
                  <span className="text-slate-400">Entity ID</span>
                  <span className="font-mono text-slate-800 dark:text-slate-200">{activeItem.entity_id}</span>
                </div>
                <div className="flex justify-between px-3.5 py-2.5">
                  <span className="text-slate-400">Status</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">{activeItem.status}</span>
                </div>
                <div className="px-3.5 py-3 space-y-1">
                  <span className="text-slate-400 block">AI Recommendation</span>
                  <p className="text-slate-800 dark:text-slate-100 leading-relaxed">
                    {activeItem.ai_recommendation || 'Human review required before execution.'}
                  </p>
                </div>
              </div>

              {activeItem.status === 'PENDING' && (
                <div className="space-y-3 pt-1">
                  <textarea
                    rows={2}
                    value={comments}
                    onChange={(e) => setComments(e.target.value)}
                    placeholder="Optional reviewer note or rejection reason..."
                    className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/50 dark:bg-white/5 p-3 text-xs focus:outline-none focus:border-[#1d7afc]"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => decideMut.mutate({ id: activeItem.id, decision: 'REJECT', note: comments })}
                      disabled={decideMut.isPending}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/10 px-3.5 py-2 font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5"
                    >
                      <XMarkIcon className="size-3.5" />
                      Reject with reason
                    </button>
                    <button
                      type="button"
                      onClick={() => decideMut.mutate({ id: activeItem.id, decision: 'APPROVE', note: comments })}
                      disabled={decideMut.isPending}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-[#1d7afc] px-4 py-2 font-semibold text-white hover:opacity-90 transition"
                    >
                      <CheckIcon className="size-3.5" />
                      Approve and execute
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-400 text-right">
                    This decision is permanently recorded in the workspace audit log.
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
