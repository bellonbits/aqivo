import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Search, ShieldCheck } from 'lucide-react'
import { voiceApi } from '@/lib/voiceApi'
import { VoiceEmptyState, VoiceLoadingState } from '@/components/voice/VoiceUI'

export default function VoiceAuditLogsPage() {
  const [actionFilter, setActionFilter] = useState('')
  const [search, setSearch] = useState('')

  const auditQ = useQuery({
    queryKey: ['voice-audit-logs', actionFilter, search],
    queryFn: () => voiceApi.listAuditLogs({ action: actionFilter || undefined, q: search || undefined }),
  })

  const items = auditQ.data?.items || []
  const consent = auditQ.data?.consent_summary

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#172033] dark:text-white">Audit Logs &amp; Compliance</h1>
          <p className="text-xs text-[#718096] dark:text-slate-400">
            Append-only administrative, security, API key, configuration, and consent access records.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="flex items-center gap-2 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-3 py-1.5 w-56">
            <Search className="size-3.5 text-[#718096]" />
            <input
              placeholder="Search action or resource..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="flex-1 bg-transparent outline-none"
            />
          </div>
          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            aria-label="Filter by action"
            className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2.5 py-1.5"
          >
            <option value="">All Actions</option>
            <option value="voice.team">Team Events</option>
            <option value="voice.api_key">API Key Events</option>
            <option value="voice.governance">Governance Changes</option>
            <option value="voice.billing">Billing Events</option>
            <option value="voice.data_request">Data Requests</option>
          </select>
        </div>
      </div>

      {consent && (
        <div className="flex flex-wrap items-center gap-4 rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 text-xs">
          <ShieldCheck className="size-4 text-emerald-600" />
          <span>
            Consented Contacts: <strong>{consent.consented_contacts}</strong>
          </span>
          <span>
            Opted-Out / Suppressed: <strong>{consent.opted_out_contacts}</strong>
          </span>
          <span className="text-[#718096]">Append-only audit trail active for tenant isolation.</span>
        </div>
      )}

      {auditQ.isLoading ? (
        <VoiceLoadingState message="Loading append-only audit logs..." />
      ) : !items.length ? (
        <VoiceEmptyState title="No audit events recorded" description="Administrative, security, and configuration events will appear here." />
      ) : (
        <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] divide-y divide-[#E7ECF2] dark:divide-white/10 text-xs">
          {items.map((ev: any) => (
            <div key={ev.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
              <div>
                <p className="font-semibold text-[#172033] dark:text-white">{ev.action}</p>
                <p className="text-[11px] text-[#718096]">
                  {ev.resource_type || 'system'} · {ev.resource_id || '—'} · IP {ev.ip || 'internal'}
                </p>
              </div>
              <span className="text-[11px] text-[#718096]">
                {ev.created_at ? new Date(ev.created_at).toLocaleString() : ''}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
