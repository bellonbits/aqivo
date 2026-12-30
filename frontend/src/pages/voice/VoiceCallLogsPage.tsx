import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { FileText } from 'lucide-react'
import { voiceApi } from '@/lib/voiceApi'
import { VoiceEmptyState, VoiceLoadingState } from '@/components/voice/VoiceUI'

export default function VoiceCallLogsPage() {
  const [eventFilter, setEventFilter] = useState('')
  const logsQ = useQuery({
    queryKey: ['voice-logs', eventFilter],
    queryFn: () => voiceApi.listCallLogs(eventFilter || undefined),
  })

  const items = logsQ.data?.items || []

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#172033] dark:text-white">Call Logs</h1>
          <p className="text-xs text-[#718096] dark:text-slate-400">
            Technical event history, state transitions, provider responses, retries, and diagnostics.
          </p>
        </div>
        <select
          value={eventFilter}
          onChange={(e) => setEventFilter(e.target.value)}
          className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-3 py-1.5 text-xs"
        >
          <option value="">All Event Types</option>
          <option value="CALL_STATE_CHANGED">State Changes</option>
          <option value="CALL_TRANSFER_INITIATED">Transfer Initiated</option>
          <option value="CALL_TRANSFER_CONNECTED">Transfer Connected</option>
          <option value="CALL_TRANSFER_FALLBACK">Transfer Fallback</option>
        </select>
      </div>

      {logsQ.isLoading ? (
        <VoiceLoadingState message="Loading diagnostic call logs..." />
      ) : !items.length ? (
        <VoiceEmptyState
          title="No call events recorded"
          description="Call lifecycle transitions, transfers, and provider diagnostics will appear here."
        />
      ) : (
        <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] divide-y divide-[#E7ECF2] dark:divide-white/10 text-xs">
          {items.map((ev: any) => (
            <div key={ev.id} className="p-4 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <FileText className="size-3.5 text-[#00BFFF]" />
                  <span className="font-mono font-semibold text-[#172033] dark:text-white">{ev.event_type}</span>
                </div>
                <span className="text-[11px] text-[#718096]">
                  {ev.created_at ? new Date(ev.created_at).toLocaleString() : ''}
                </span>
              </div>
              <pre className="rounded-lg bg-[#F7F9FC] dark:bg-white/5 p-2.5 font-mono text-[11px] overflow-x-auto text-[#172033] dark:text-slate-300">
                {JSON.stringify(ev.payload || {}, null, 2)}
              </pre>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
