import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { PhoneForwarded, PhoneOff, Radio, RefreshCw, VolumeX } from 'lucide-react'
import { voiceApi } from '@/lib/voiceApi'
import { useToast } from '@/hooks/useToast'
import {
  CallDirectionBadge,
  ConnectionStatus,
  VoiceEmptyState,
  VoiceLoadingState,
  VoiceMetricCard,
  VoiceStatusBadge,
} from '@/components/voice/VoiceUI'

export default function VoiceLiveMonitorPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const [transferDest, setTransferDest] = useState('+254700111222')

  const liveQ = useQuery({
    queryKey: ['voice-live'],
    queryFn: () => voiceApi.getLiveMonitor(),
    refetchInterval: 5000,
  })

  const stateMut = useMutation({
    mutationFn: ({ id, status, barge_in }: { id: string; status: string; barge_in?: boolean }) =>
      voiceApi.updateCallState(id, { status, barge_in }),
    onSuccess: () => {
      toast.ok('Call state updated')
      void qc.invalidateQueries({ queryKey: ['voice-live'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const transferMut = useMutation({
    mutationFn: (id: string) =>
      voiceApi.transferCall(id, {
        destination_number: transferDest,
        reason: 'Live supervisor handoff',
      }),
    onSuccess: () => {
      toast.ok('Call transferred to human agent')
      void qc.invalidateQueries({ queryKey: ['voice-live'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const d = liveQ.data
  const activeCalls = d?.active_calls || []
  const conc = d?.concurrency || { active_count: 0, max_concurrent_calls: 10 }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#172033] dark:text-white">Live Monitor</h1>
          <p className="text-xs text-[#718096] dark:text-slate-400">
            Real-time call lifecycle states, agent concurrency, barge-in interruption, and human handoff control.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <ConnectionStatus connected={!liveQ.isError} label={liveQ.isError ? 'Disconnected' : 'Live Stream Ready'} />
          <button
            type="button"
            onClick={() => void liveQ.refetch()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7ECF2] dark:border-white/10 px-2.5 py-1.5 font-medium"
          >
            <RefreshCw className={`size-3.5 ${liveQ.isFetching ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <VoiceMetricCard
          label="Active Calls"
          value={conc.active_count}
          sub={`Concurrency cap: ${conc.max_concurrent_calls}`}
          icon={<Radio className="size-4" />}
        />
        <VoiceMetricCard
          label="Registered Agents"
          value={d?.agents?.length ?? 0}
          sub="Available for inbound/outbound"
        />
        <VoiceMetricCard
          label="Recent Diagnostic Events"
          value={d?.recent_events?.length ?? 0}
          sub="Lifecycle & transfer telemetry"
        />
      </div>

      <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Active Call Sessions</h2>
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-[#718096]">Default Transfer Dest:</span>
            <input
              value={transferDest}
              onChange={(e) => setTransferDest(e.target.value)}
              className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-2.5 py-1 text-[11px]"
            />
          </div>
        </div>

        {liveQ.isLoading ? (
          <VoiceLoadingState message="Checking active calls..." />
        ) : !activeCalls.length ? (
          <VoiceEmptyState
            title="No active calls right now"
            description="Live calls will appear here automatically as inbound or outbound sessions connect."
          />
        ) : (
          <div className="space-y-2.5">
            {activeCalls.map((c: any) => (
              <div
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E7ECF2] dark:border-white/10 p-3.5"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <CallDirectionBadge direction={c.direction} />
                    <VoiceStatusBadge status={c.status} />
                    <span className="font-semibold text-[#172033] dark:text-white">
                      {c.caller_number || c.destination_number}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#718096]">
                    Agent: {c.agent_name} · Provider: {c.provider_name} · {c.llm_ttft_ms ?? 0} ms TTFT
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => stateMut.mutate({ id: c.id, status: 'LISTENING', barge_in: true })}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#E7ECF2] dark:border-white/10 px-2.5 py-1.5 text-[11px] font-medium"
                  >
                    <VolumeX className="size-3.5" />
                    Barge-In
                  </button>
                  <button
                    type="button"
                    onClick={() => transferMut.mutate(c.id)}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#0095D4] text-white px-2.5 py-1.5 text-[11px] font-semibold"
                  >
                    <PhoneForwarded className="size-3.5" />
                    Transfer
                  </button>
                  <button
                    type="button"
                    onClick={() => stateMut.mutate({ id: c.id, status: 'COMPLETED' })}
                    className="inline-flex items-center gap-1 rounded-lg bg-rose-600 text-white px-2.5 py-1.5 text-[11px] font-semibold"
                  >
                    <PhoneOff className="size-3.5" />
                    End Call
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
