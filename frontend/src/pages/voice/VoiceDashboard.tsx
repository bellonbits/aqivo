import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { CheckCircle2, Coins, Phone, PhoneForwarded, ShieldCheck, Timer } from 'lucide-react'
import { voiceApi } from '@/lib/voiceApi'
import { resolveActiveToken } from '@/lib/api'
import { VoiceErrorState } from '@/components/voice/VoiceUI'
import {
  AgentOverviewTable,
  CallActivityChart,
  CallOutcomeChart,
  formatDuration,
  LiveOperationsPanel,
  OperationalAlerts,
  OverviewDateFilter,
  OverviewKPICard,
  ProviderHealthPanel,
  QuickActions,
  RecentCallsTable,
  RecentConversations,
  UsageOverview,
  VoiceOverviewHeader,
  type DatePreset,
} from '@/components/voice/VoiceOverviewComponents'

function presetToDates(preset: DatePreset, customStart: string, customEnd: string) {
  const now = new Date()
  const startOfToday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  if (preset === 'today') {
    return { days: 1, start_date: startOfToday.toISOString(), end_date: now.toISOString() }
  }
  if (preset === 'yesterday') {
    const yStart = new Date(startOfToday.getTime() - 86400_000)
    return { days: 1, start_date: yStart.toISOString(), end_date: startOfToday.toISOString() }
  }
  if (preset === '7d') return { days: 7 }
  if (preset === '90d') return { days: 90 }
  if (preset === 'custom' && customStart && customEnd) {
    return {
      days: 30,
      start_date: `${customStart}T00:00:00Z`,
      end_date: `${customEnd}T23:59:59Z`,
    }
  }
  return { days: 30 }
}

export default function VoiceDashboard() {
  const [searchParams, setSearchParams] = useSearchParams()
  const qc = useQueryClient()

  const initialPreset = (searchParams.get('range') as DatePreset) || '30d'
  const [preset, setPreset] = useState<DatePreset>(initialPreset)
  const [customStart, setCustomStart] = useState(searchParams.get('start') || '')
  const [customEnd, setCustomEnd] = useState(searchParams.get('end') || '')
  const [granularity, setGranularity] = useState<'hourly' | 'daily' | 'weekly'>(
    (searchParams.get('granularity') as 'hourly' | 'daily' | 'weekly') || 'daily'
  )

  const [agentSearch, setAgentSearch] = useState('')
  const [agentStatus, setAgentStatus] = useState('')
  const [agentsPage, setAgentsPage] = useState(1)

  const [callSearch, setCallSearch] = useState('')
  const [callStatus, setCallStatus] = useState('')
  const [callDirection, setCallDirection] = useState('')
  const [callsPage, setCallsPage] = useState(1)

  const [sseState, setSseState] = useState<'connected' | 'reconnecting' | 'disconnected'>('disconnected')
  const [liveOverride, setLiveOverride] = useState<{
    active_calls: number
    agents_handling: number
    waiting_calls: number
    max_concurrent_calls: number
    recent_events: Array<{ id: string; call_session_id: string; event_type: string; created_at: string | null }>
  } | null>(null)

  const dateParams = useMemo(() => presetToDates(preset, customStart, customEnd), [preset, customStart, customEnd])

  useEffect(() => {
    const next = new URLSearchParams()
    next.set('range', preset)
    next.set('granularity', granularity)
    if (preset === 'custom' && customStart) next.set('start', customStart)
    if (preset === 'custom' && customEnd) next.set('end', customEnd)
    setSearchParams(next, { replace: true })
  }, [preset, granularity, customStart, customEnd, setSearchParams])

  const overviewQ = useQuery({
    queryKey: [
      'voice-overview',
      dateParams,
      granularity,
      agentSearch,
      agentStatus,
      agentsPage,
      callSearch,
      callStatus,
      callDirection,
      callsPage,
    ],
    queryFn: () =>
      voiceApi.getOverview({
        ...dateParams,
        granularity,
        agent_q: agentSearch || undefined,
        agent_status: agentStatus || undefined,
        agents_page: agentsPage,
        q: callSearch || undefined,
        status: callStatus || undefined,
        direction: callDirection || undefined,
        calls_page: callsPage,
        page_size: 8,
      }),
    refetchInterval: 60_000,
  })

  // Real-time SSE live operations listener
  useEffect(() => {
    const tok = resolveActiveToken()
    if (!tok) return
    let active = true
    let timer: ReturnType<typeof setTimeout> | undefined

    const pollLive = async () => {
      if (!active) return
      try {
        setSseState((prev) => (prev === 'connected' ? 'connected' : 'reconnecting'))
        const res = await fetch('/api/v1/voice/live', {
          headers: { Authorization: `Bearer ${tok}` },
          credentials: 'include',
        })
        if (!res.ok) throw new Error('Live stream unavailable')
        const data = await res.json()
        if (!active) return
        setSseState('connected')
        setLiveOverride({
          active_calls: data.concurrency?.active_count ?? data.active_calls?.length ?? 0,
          agents_handling: new Set((data.active_calls || []).map((c: any) => c.agent_id).filter(Boolean)).size,
          waiting_calls: (data.active_calls || []).filter((c: any) =>
            ['QUEUED', 'RINGING'].includes(String(c.status || '').toUpperCase())
          ).length,
          max_concurrent_calls: data.concurrency?.max_concurrent_calls ?? 10,
          recent_events: data.recent_events || [],
        })
      } catch {
        if (active) setSseState('disconnected')
      } finally {
        if (active) timer = setTimeout(pollLive, 15_000)
      }
    }

    void pollLive()
    return () => {
      active = false
      if (timer) clearTimeout(timer)
    }
  }, [])

  const toggleAgentMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => voiceApi.updateAgent(id, { status }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['voice-overview'] }),
  })

  const d = overviewQ.data
  const k = d?.kpis
  const isLoading = overviewQ.isLoading

  return (
    <div className="space-y-5">
      <VoiceOverviewHeader
        lastUpdated={d?.period.generated_at}
        isFetching={overviewQ.isFetching}
        onRefresh={() => void overviewQ.refetch()}
        dateFilter={
          <OverviewDateFilter
            preset={preset}
            startDate={customStart}
            endDate={customEnd}
            onPresetChange={(p) => {
              setPreset(p)
              setAgentsPage(1)
              setCallsPage(1)
            }}
            onCustomChange={(s, e) => {
              setCustomStart(s)
              setCustomEnd(e)
            }}
          />
        }
      />

      <QuickActions permissions={d?.permissions} />

      {overviewQ.isError ? (
        <VoiceErrorState
          message={(overviewQ.error as Error)?.message || 'Failed to load Voice Overview'}
          onRetry={() => void overviewQ.refetch()}
        />
      ) : (
        <>
          {/* 6 KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3.5">
            <OverviewKPICard
              loading={isLoading}
              label="Total Calls"
              value={k?.total_calls ?? 0}
              subtitle={`Prev period: ${k?.prev_total_calls ?? 0}`}
              deltaPct={k?.total_calls_delta_pct}
              tooltip="Total inbound and outbound calls created within the selected period compared to the previous equivalent period."
              to="/voice/calls"
              icon={<Phone className="size-4" />}
            />
            <OverviewKPICard
              loading={isLoading}
              label="Answered Calls"
              value={k?.answered_calls ?? 0}
              subtitle={`${k?.answer_rate_pct ?? 0}% answer rate`}
              deltaPct={k?.answer_rate_delta_pct}
              tooltip="Calls that reached connected, answered, completed, or transferred state divided by total calls."
              to="/voice/calls?status=COMPLETED"
              icon={<CheckCircle2 className="size-4" />}
            />
            <OverviewKPICard
              loading={isLoading}
              label="AI Resolution Rate"
              value={`${k?.ai_resolution_rate_pct ?? 0}%`}
              subtitle={`${k?.ai_resolved_calls ?? 0} / ${k?.eligible_conversations ?? 0} eligible`}
              deltaPct={k?.ai_resolution_delta_pct}
              tooltip="Percentage of eligible conversations resolved by AI without human transfer. Excludes queued, ringing, busy, and no-answer calls."
              to="/voice/conversations"
              icon={<ShieldCheck className="size-4" />}
            />
            <OverviewKPICard
              loading={isLoading}
              label="Avg Call Duration"
              value={formatDuration(k?.avg_duration_sec ?? 0)}
              subtitle={`Connected: ${formatDuration(k?.total_connected_seconds ?? 0)}`}
              deltaPct={k?.avg_duration_delta_pct}
              tooltip="Average duration across answered calls and total connected call time in this period."
              to="/voice/analytics"
              icon={<Timer className="size-4" />}
            />
            <OverviewKPICard
              loading={isLoading}
              label="Human Transfers"
              value={k?.human_transfers ?? 0}
              subtitle={`${k?.transfer_rate_pct ?? 0}% (${k?.successful_transfers ?? 0} ok / ${k?.failed_transfers ?? 0} fail)`}
              tooltip="Calls handed off from AI agents to human operators, showing successful vs failed transfers."
              to="/voice/transfers"
              icon={<PhoneForwarded className="size-4" />}
            />
            <OverviewKPICard
              loading={isLoading}
              label="Est. Usage Cost"
              value={`$${(k?.estimated_usage_cost.total_usd ?? 0).toFixed(2)}`}
              subtitle={`Est. · Tel $${(k?.estimated_usage_cost.telephony_usd ?? 0).toFixed(2)} · AI $${((k?.estimated_usage_cost.llm_usd ?? 0) + (k?.estimated_usage_cost.stt_usd ?? 0) + (k?.estimated_usage_cost.tts_usd ?? 0)).toFixed(2)}`}
              deltaPct={k?.estimated_usage_cost.delta_pct}
              tooltip="Estimated provider expenditure (telephony, STT, LLM, TTS) from usage records—distinct from finalized invoices."
              to={d?.permissions.can_view_billing ? '/voice/billing' : '/voice/analytics'}
              icon={<Coins className="size-4" />}
            />
          </div>

          {/* Call Activity + Call Outcomes */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2">
              <CallActivityChart
                data={d?.call_activity.series || []}
                granularity={granularity}
                onGranularityChange={setGranularity}
              />
            </div>
            <CallOutcomeChart outcomes={d?.call_outcomes || []} />
          </div>

          {/* Live Operations + Usage + Infrastructure Health */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <LiveOperationsPanel
              live={
                liveOverride ||
                d?.live_operations || {
                  active_calls: 0,
                  agents_handling: 0,
                  waiting_calls: 0,
                  max_concurrent_calls: 10,
                  recent_events: [],
                }
              }
              sseState={sseState}
            />
            <UsageOverview
              usage={
                d?.usage_summary || {
                  billable_minutes: 0,
                  calls_processed: 0,
                  llm_tokens: 0,
                  storage_mb_used: 0,
                  included_minutes: 0,
                  monthly_spend_limit_usd: 0,
                  utilization_pct: 0,
                  currency: 'USD',
                  plan_tier: 'STANDARD',
                }
              }
              canViewBilling={d?.permissions.can_view_billing ?? false}
            />
            <ProviderHealthPanel items={d?.provider_health || []} />
          </div>

          {/* Voice Agents + Operational Alerts */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2">
              <AgentOverviewTable
                agents={d?.agents || { items: [], total: 0, page: 1, page_size: 8 }}
                search={agentSearch}
                statusFilter={agentStatus}
                onSearchChange={(v) => {
                  setAgentSearch(v)
                  setAgentsPage(1)
                }}
                onStatusChange={(v) => {
                  setAgentStatus(v)
                  setAgentsPage(1)
                }}
                onPageChange={setAgentsPage}
                canManage={d?.permissions.can_manage_agents ?? false}
                onToggleStatus={(id, nextStatus) => toggleAgentMut.mutate({ id, status: nextStatus })}
              />
            </div>
            <OperationalAlerts alerts={d?.alerts || []} />
          </div>

          {/* Recent Calls + Recent Conversations */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2">
              <RecentCallsTable
                calls={d?.recent_calls || { items: [], total: 0, page: 1, page_size: 8 }}
                search={callSearch}
                statusFilter={callStatus}
                directionFilter={callDirection}
                onSearchChange={(v) => {
                  setCallSearch(v)
                  setCallsPage(1)
                }}
                onStatusChange={(v) => {
                  setCallStatus(v)
                  setCallsPage(1)
                }}
                onDirectionChange={(v) => {
                  setCallDirection(v)
                  setCallsPage(1)
                }}
                onPageChange={setCallsPage}
              />
            </div>
            <RecentConversations items={d?.recent_conversations || []} />
          </div>
        </>
      )}
    </div>
  )
}
