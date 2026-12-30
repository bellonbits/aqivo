import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Download, MessageSquareText, Search } from 'lucide-react'
import { voiceApi } from '@/lib/voiceApi'
import { useToast } from '@/hooks/useToast'
import { CallDirectionBadge, VoiceEmptyState, VoiceLoadingState, VoiceStatusBadge } from '@/components/voice/VoiceUI'

export default function VoiceConversationsPage() {
  const toast = useToast()
  const [search, setSearch] = useState('')
  const [sentiment, setSentiment] = useState('')
  const [intent, setIntent] = useState('')
  const [days, setDays] = useState(30)
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const convQ = useQuery({
    queryKey: ['voice-conversations', search, sentiment, intent, days],
    queryFn: () => voiceApi.listConversations({ q: search, sentiment: sentiment || undefined, intent: intent || undefined, days }),
  })

  const items = convQ.data?.items || []
  const summary = convQ.data?.quality_summary
  const active = items.find((c: any) => c.id === selectedId) || items[0] || null

  const exportCsv = async () => {
    try {
      const token = localStorage.getItem('aqivo_prod_token_aqivo-voice') || localStorage.getItem('access_token') || ''
      const res = await fetch(voiceApi.getReportExportUrl({ format: 'csv', report_type: 'conversations', days }), {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        credentials: 'include',
      })
      if (!res.ok) throw new Error(`Export failed (${res.status})`)
      const blob = await res.blob()
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = 'aqivo-voice-conversations.csv'
      a.click()
      URL.revokeObjectURL(a.href)
      toast.ok('Conversations exported')
    } catch (e: any) {
      toast.err(e?.message || 'Export failed')
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#172033] dark:text-white">Conversations</h1>
          <p className="text-xs text-[#718096] dark:text-slate-400">
            Analyze conversation quality, customer intent, sentiment, AI summaries, and verified transcripts.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="flex items-center gap-2 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-3 py-1.5 w-full sm:w-56">
            <Search className="size-3.5 text-[#718096]" />
            <input
              placeholder="Search caller, intent, transcript..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="flex-1 bg-transparent outline-none"
            />
          </div>
          <select
            value={sentiment}
            onChange={(e) => setSentiment(e.target.value)}
            aria-label="Filter by sentiment"
            className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2.5 py-1.5"
          >
            <option value="">All Sentiments</option>
            <option value="POSITIVE">Positive</option>
            <option value="NEUTRAL">Neutral</option>
            <option value="NEGATIVE">Negative</option>
          </select>
          <select
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            aria-label="Date range"
            className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2.5 py-1.5"
          >
            <option value={7}>Last 7d</option>
            <option value={30}>Last 30d</option>
            <option value={90}>Last 90d</option>
          </select>
          <button
            type="button"
            onClick={() => void exportCsv()}
            className="inline-flex items-center gap-1 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2.5 py-1.5 font-medium"
          >
            <Download className="size-3.5" /> CSV
          </button>
        </div>
      </div>

      {summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-3.5">
            <p className="text-[11px] text-[#718096]">Analyzed Conversations</p>
            <p className="text-lg font-semibold text-[#172033] dark:text-white mt-0.5">{summary.total_conversations}</p>
          </div>
          <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-3.5">
            <p className="text-[11px] text-[#718096]">Avg Turns / Call</p>
            <p className="text-lg font-semibold text-[#172033] dark:text-white mt-0.5">{summary.avg_turns}</p>
          </div>
          <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-3.5">
            <p className="text-[11px] text-[#718096]">Sentiment Breakdown</p>
            <div className="flex flex-wrap gap-1.5 mt-1">
              {(summary.sentiment_distribution || []).map((s: any) => (
                <span key={s.sentiment} className="rounded bg-[#F7F9FC] dark:bg-white/10 px-1.5 py-0.5 text-[10px] font-medium">
                  {s.sentiment}: {s.count}
                </span>
              ))}
            </div>
          </div>
          <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-3.5">
            <p className="text-[11px] text-[#718096]">Top Topics / Intents</p>
            <div className="flex flex-wrap gap-1.5 mt-1">
              {(summary.intent_distribution || []).slice(0, 3).map((it: any) => (
                <button
                  key={it.intent}
                  type="button"
                  onClick={() => setIntent(intent === it.intent ? '' : it.intent)}
                  className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                    intent === it.intent ? 'bg-[#0095D4] text-white' : 'bg-[#F7F9FC] dark:bg-white/10 text-[#0095D4]'
                  }`}
                >
                  {it.intent} ({it.count})
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {convQ.isLoading ? (
        <VoiceLoadingState message="Loading conversations..." />
      ) : !items.length ? (
        <VoiceEmptyState
          title="No conversations found"
          description="Inbound and outbound call transcripts will appear here once calls are completed."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 text-xs">
          <div className="lg:col-span-5 rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] divide-y divide-[#E7ECF2] dark:divide-white/10 max-h-[540px] overflow-y-auto">
            {items.map((c: any) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setSelectedId(c.id)}
                className={`w-full text-left p-4 transition ${
                  active?.id === c.id ? 'bg-sky-50/70 dark:bg-sky-500/10' : 'hover:bg-slate-50 dark:hover:bg-white/5'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <CallDirectionBadge direction={c.direction} />
                  <VoiceStatusBadge status={c.status} />
                </div>
                <p className="font-semibold text-[#172033] dark:text-white mt-2">
                  {c.caller_number || c.destination_number || 'Test Call'}
                </p>
                <p className="text-[11px] text-[#718096] mt-0.5 line-clamp-2">{c.summary}</p>
                <p className="text-[10px] text-[#718096] mt-1">
                  {c.sentiment || 'NEUTRAL'} · {c.intent || 'general_inquiry'} · {c.turn_count} turns · {c.duration_seconds ?? 0}s
                </p>
              </button>
            ))}
          </div>

          <div className="lg:col-span-7 rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-4">
            {active && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E7ECF2] dark:border-white/10 pb-3">
                  <div className="flex items-center gap-2">
                    <MessageSquareText className="size-4 text-[#00BFFF]" />
                    <h2 className="text-sm font-semibold text-[#172033] dark:text-white">
                      {active.caller_number || active.destination_number || 'Call Transcript'}
                    </h2>
                  </div>
                  <span className="text-[11px] text-[#718096]">
                    {active.provider_name} · {active.duration_seconds ?? 0}s · conf {active.avg_confidence ?? 0}
                  </span>
                </div>

                <div className="rounded-lg bg-[#F7F9FC] dark:bg-white/5 p-3 space-y-1">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#0095D4]">AI Summary</p>
                  <p className="text-[#172033] dark:text-slate-200">{active.summary}</p>
                </div>

                <div className="space-y-2 max-h-96 overflow-y-auto">
                  {(active.transcripts || []).map((t: any) => (
                    <div key={t.id} className="rounded-lg border border-[#E7ECF2] dark:border-white/10 p-3">
                      <div className="flex justify-between text-[10px] text-[#718096]">
                        <span className="font-bold text-[#0095D4]">{t.speaker}</span>
                        <span>{t.created_at ? new Date(t.created_at).toLocaleTimeString() : ''}</span>
                      </div>
                      <p className="mt-1 text-[#172033] dark:text-slate-100">{t.text}</p>
                    </div>
                  ))}
                  {!active.transcripts?.length && (
                    <p className="py-8 text-center text-[#718096]">No transcript turns recorded for this session.</p>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
