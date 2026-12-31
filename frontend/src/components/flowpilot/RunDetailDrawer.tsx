import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, CheckCircle2, Clock, RotateCcw, XCircle } from 'lucide-react'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'
import { ApprovalDrawer } from '@/components/automate/AutomateUI'

export function RunDetailDrawer({
  runId,
  onClose,
}: {
  runId: string | null
  onClose: () => void
}) {
  const qc = useQueryClient()
  const toast = useToast()
  const { pathname } = useLocation()
  const basePath = pathname.startsWith('/automate') ? '/automate' : '/flowpilot'
  const [selectedStepIdx, setSelectedStepIdx] = useState(0)

  const detailQ = useQuery({
    queryKey: ['run-detail', runId],
    queryFn: () => api.get<any>(`/runs/${runId}`),
    enabled: Boolean(runId),
  })
  const stepsQ = useQuery({
    queryKey: ['run-steps', runId],
    queryFn: () => api.get<{ items: any[] }>(`/runs/${runId}/steps`),
    enabled: Boolean(runId),
  })
  const eventsQ = useQuery({
    queryKey: ['run-events', runId],
    queryFn: () => api.get<{ items: any[] }>(`/runs/${runId}/events`),
    enabled: Boolean(runId),
  })
  const logsQ = useQuery({
    queryKey: ['run-logs', runId],
    queryFn: () => api.get<{ items: any[] }>(`/runs/${runId}/logs`),
    enabled: Boolean(runId),
  })

  const retryMut = useMutation({
    mutationFn: () => api.post(`/runs/${runId}/retry`, {}),
    onSuccess: () => {
      toast.ok('Run retried')
      void qc.invalidateQueries({ queryKey: ['runs-list'] })
      void qc.invalidateQueries({ queryKey: ['runs-summary'] })
      void qc.invalidateQueries({ queryKey: ['run-detail', runId] })
      void qc.invalidateQueries({ queryKey: ['run-steps', runId] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const cancelMut = useMutation({
    mutationFn: () => api.post(`/runs/${runId}/cancel`, {}),
    onSuccess: () => {
      toast.ok('Run cancelled')
      void qc.invalidateQueries({ queryKey: ['runs-list'] })
      void qc.invalidateQueries({ queryKey: ['runs-summary'] })
      void qc.invalidateQueries({ queryKey: ['run-detail', runId] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const r = detailQ.data
  const steps = stepsQ.data?.items || []
  const activeStep = steps[selectedStepIdx] || steps[0] || null
  const events = eventsQ.data?.items || []
  const logs = logsQ.data?.items || []

  return (
    <ApprovalDrawer
      open={Boolean(runId)}
      title={r ? `${r.run_code} · ${r.workflow_name}` : 'Run Details'}
      subtitle={r ? `${r.trigger_type} → ${r.entity_type} · Status: ${r.status}` : undefined}
      onClose={onClose}
    >
      {detailQ.isLoading && <p className="py-10 text-center text-xs text-[#718096]">Loading execution trace...</p>}

      {r && (
        <div className="space-y-5 text-xs">
          {/* Metadata & Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E7ECF2] dark:border-white/10 p-3.5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 flex-1">
              <div>
                <p className="text-[10px] text-[#718096]">Started</p>
                <p className="font-mono">{r.started_at ? new Date(r.started_at).toLocaleString() : '—'}</p>
              </div>
              <div>
                <p className="text-[10px] text-[#718096]">Duration</p>
                <p className="font-mono font-semibold">{r.duration_ms} ms</p>
              </div>
              <div>
                <p className="text-[10px] text-[#718096]">Retries</p>
                <p className="font-mono">{r.retry_count}</p>
              </div>
              <div>
                <p className="text-[10px] text-[#718096]">Entity ID</p>
                <p className="font-mono truncate">{r.entity_id}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {['FAILED', 'CANCELLED'].includes(r.status) && (
                <button
                  type="button"
                  onClick={() => retryMut.mutate()}
                  disabled={retryMut.isPending}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#0095D4] text-white px-3 py-1.5 font-semibold"
                >
                  <RotateCcw className="size-3.5" /> Retry Run
                </button>
              )}
              {['PENDING', 'RUNNING', 'AWAITING_APPROVAL'].includes(r.status) && (
                <button
                  type="button"
                  onClick={() => cancelMut.mutate()}
                  disabled={cancelMut.isPending}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-300 text-rose-600 px-3 py-1.5 font-semibold"
                >
                  <XCircle className="size-3.5" /> Cancel
                </button>
              )}
              <Link
                to={`${basePath}/workflows`}
                className="rounded-lg border border-[#E7ECF2] dark:border-white/10 px-2.5 py-1.5 font-medium"
              >
                Workflow
              </Link>
              {r.status === 'FAILED' && (
                <Link
                  to={`${basePath}/exceptions`}
                  className="rounded-lg border border-amber-300 text-amber-700 px-2.5 py-1.5 font-medium"
                >
                  Exceptions
                </Link>
              )}
            </div>
          </div>

          {/* Failure Diagnosis */}
          {r.error_message && (
            <div className="rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50/70 dark:bg-rose-500/10 p-3.5 space-y-1">
              <p className="font-semibold text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
                <AlertTriangle className="size-4" /> Failure Diagnosis
              </p>
              <p className="font-mono text-[11px] text-rose-700 dark:text-rose-200">{r.error_message}</p>
            </div>
          )}

          {/* Visual Node Execution Timeline */}
          <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 p-4 space-y-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#718096]">
              Node Execution Timeline ({steps.length} steps)
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {steps.map((s, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setSelectedStepIdx(idx)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition ${
                    selectedStepIdx === idx
                      ? 'border-[#0095D4] bg-[#0095D4]/10 text-[#0095D4]'
                      : 'border-[#E7ECF2] dark:border-white/10 hover:bg-slate-50 dark:hover:bg-white/5'
                  }`}
                >
                  {s.status === 'FAILED' ? (
                    <XCircle className="size-3 text-rose-600" />
                  ) : s.status === 'AWAITING_APPROVAL' ? (
                    <Clock className="size-3 text-amber-600" />
                  ) : (
                    <CheckCircle2 className="size-3 text-emerald-600" />
                  )}
                  <span className="font-mono">{s.name}</span>
                  <span className="text-[10px] text-[#718096]">({s.duration_ms}ms)</span>
                </button>
              ))}
              {steps.length === 0 && <p className="text-[#718096]">No recorded steps.</p>}
            </div>

            {activeStep && (
              <div className="pt-2 border-t border-[#E7ECF2] dark:border-white/10">
                <p className="text-[11px] font-medium text-[#718096] mb-1">
                  Step #{activeStep.order}: <span className="font-mono">{activeStep.name}</span> (sensitive fields masked)
                </p>
                <pre className="rounded-lg bg-slate-50 dark:bg-white/5 p-3 font-mono text-[11px] overflow-x-auto">
                  {JSON.stringify(activeStep.payload, null, 2)}
                </pre>
              </div>
            )}
          </div>

          {/* Outbox Events & Run Logs */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 p-4 space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#718096]">Outbox Events</p>
              {events.map((ev) => (
                <div key={ev.id} className="flex justify-between rounded bg-slate-50 dark:bg-white/5 px-2.5 py-1.5">
                  <span className="font-mono">{ev.event_type}</span>
                  <span className="text-[10px] font-semibold">{ev.status}</span>
                </div>
              ))}
              {events.length === 0 && <p className="text-[#718096]">No linked outbox events.</p>}
            </div>

            <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 p-4 space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#718096]">AI &amp; Execution Logs</p>
              {logs.map((l) => (
                <div key={l.id} className="rounded bg-slate-50 dark:bg-white/5 px-2.5 py-1.5 space-y-0.5">
                  <p className="font-mono text-[11px]">{l.message}</p>
                  <p className="text-[10px] text-[#718096]">{l.level} · {l.timestamp}</p>
                </div>
              ))}
              {logs.length === 0 && <p className="text-[#718096]">No AI logs linked to this entity.</p>}
            </div>
          </div>
        </div>
      )}
    </ApprovalDrawer>
  )
}
