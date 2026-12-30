import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { PhoneForwarded } from 'lucide-react'
import { voiceApi } from '@/lib/voiceApi'
import { useToast } from '@/hooks/useToast'
import { VoiceEmptyState, VoiceStatusBadge } from '@/components/voice/VoiceUI'

export default function VoiceTransfersPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const [form, setForm] = useState({
    call_session_id: '',
    destination_number: '+254700111222',
    fallback_number: '',
    reason: 'Customer requested human specialist',
    context_summary: '',
  })

  const callsQ = useQuery({ queryKey: ['voice-calls'], queryFn: () => voiceApi.listCalls() })
  const trQ = useQuery({ queryKey: ['voice-transfers'], queryFn: () => voiceApi.listTransfers() })

  const createMut = useMutation({
    mutationFn: () =>
      voiceApi.transferCall(form.call_session_id, {
        destination_number: form.destination_number,
        fallback_number: form.fallback_number,
        reason: form.reason,
        context_summary: form.context_summary,
      }),
    onSuccess: () => {
      toast.ok('AI-to-human transfer initiated')
      setForm({ ...form, context_summary: '' })
      void qc.invalidateQueries({ queryKey: ['voice-transfers'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const statusMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => voiceApi.updateTransferStatus(id, status),
    onSuccess: () => {
      toast.ok('Transfer status updated')
      void qc.invalidateQueries({ queryKey: ['voice-transfers'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const calls = callsQ.data?.items || []
  const transfers = trQ.data?.items || []

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-[#172033] dark:text-white">Call Transfers</h1>
        <p className="text-xs text-[#718096] dark:text-slate-400">
          AI-to-human handoff with conversation context summaries, fallback routing, and transfer status tracking.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 text-xs">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            createMut.mutate()
          }}
          className="lg:col-span-5 rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3 h-fit"
        >
          <div className="flex items-center gap-2">
            <PhoneForwarded className="size-4 text-[#00BFFF]" />
            <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Initiate Human Handoff</h2>
          </div>
          <select
            required
            value={form.call_session_id}
            onChange={(e) => setForm({ ...form, call_session_id: e.target.value })}
            className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-3 py-2"
          >
            <option value="">Select call session...</option>
            {calls.map((c) => (
              <option key={c.id} value={c.id}>
                {c.direction} · {c.caller_number || c.destination_number} ({c.status})
              </option>
            ))}
          </select>
          <input
            required
            placeholder="Destination number (e.g. +254700111222)"
            value={form.destination_number}
            onChange={(e) => setForm({ ...form, destination_number: e.target.value })}
            className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2"
          />
          <input
            placeholder="Fallback number (optional)"
            value={form.fallback_number}
            onChange={(e) => setForm({ ...form, fallback_number: e.target.value })}
            className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2"
          />
          <input
            required
            placeholder="Transfer reason"
            value={form.reason}
            onChange={(e) => setForm({ ...form, reason: e.target.value })}
            className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2"
          />
          <textarea
            rows={2}
            placeholder="Handoff context summary (auto-generated from transcript if blank)"
            value={form.context_summary}
            onChange={(e) => setForm({ ...form, context_summary: e.target.value })}
            className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2"
          />
          <button type="submit" className="w-full rounded-lg bg-[#0095D4] text-white py-2 font-semibold">
            Transfer Call
          </button>
        </form>

        <div className="lg:col-span-7 rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#172033] dark:text-white">
            Transfer History ({transfers.length})
          </h2>
          {!transfers.length ? (
            <VoiceEmptyState title="No call transfers yet" description="Initiated AI-to-human handoffs appear here with context summaries." />
          ) : (
            <div className="space-y-2.5">
              {transfers.map((t: any) => (
                <div key={t.id} className="rounded-lg border border-[#E7ECF2] dark:border-white/10 p-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-[#172033] dark:text-white">
                        &rarr; {t.destination_number} {t.fallback_number ? `(Fallback: ${t.fallback_number})` : ''}
                      </p>
                      <p className="text-[11px] text-[#718096]">{t.reason}</p>
                    </div>
                    <VoiceStatusBadge status={t.status} />
                  </div>
                  <p className="text-[11px] bg-[#F7F9FC] dark:bg-white/5 rounded-md p-2 text-[#172033] dark:text-slate-300">
                    {t.context_summary}
                  </p>
                  {t.status === 'TRANSFERRING' && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => statusMut.mutate({ id: t.id, status: 'CONNECTED' })}
                        className="rounded-md bg-emerald-600 text-white px-2.5 py-1 text-[11px] font-semibold"
                      >
                        Mark Connected
                      </button>
                      <button
                        type="button"
                        onClick={() => statusMut.mutate({ id: t.id, status: 'FALLBACK' })}
                        className="rounded-md border border-[#E7ECF2] dark:border-white/10 px-2.5 py-1 text-[11px] font-medium"
                      >
                        Route to Fallback
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
