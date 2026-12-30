import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts'
import { Activity, Clock, Phone, PhoneForwarded, PhoneMissed, RefreshCw, ShieldCheck, Timer } from 'lucide-react'
import { voiceApi } from '@/lib/voiceApi'
import {
  CallDirectionBadge,
  VoiceEmptyState,
  VoiceErrorState,
  VoiceLoadingState,
  VoiceMetricCard,
  VoiceStatusBadge,
} from '@/components/voice/VoiceUI'

export default function VoiceDashboard() {
  const [days, setDays] = useState(30)
  const [agentId, setAgentId] = useState('')

  const agentsQ = useQuery({
    queryKey: ['voice-agents'],
    queryFn: () => voiceApi.listAgents(),
  })

  const anaQ = useQuery({
    queryKey: ['voice-analytics', days, agentId],
    queryFn: () => voiceApi.getAnalytics({ days, agent_id: agentId || undefined }),
  })

  const d = anaQ.data
  const k = d?.kpis

  const outcomeData = [
    { name: 'Connected', count: k?.connected_calls ?? 0 },
    { name: 'Completed', count: k?.completed_calls ?? k?.connected_calls ?? 0 },
    { name: 'Missed', count: k?.missed_calls ?? 0 },
    { name: 'Transferred', count: k?.transferred_calls ?? 0 },
  ]

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#172033] dark:text-white">Overview</h1>
          <p className="text-xs text-[#718096] dark:text-slate-400">
            Monitor your AI voice operations across inbound, outbound, and human handoffs.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="inline-flex rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#101A2B] p-0.5">
            {[7, 14, 30].map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setDays(w)}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  days === w ? 'bg-white dark:bg-white/10 text-[#0095D4] shadow-2xs' : 'text-[#718096]'
                }`}
              >
                {w}d
              </button>
            ))}
          </div>
          <select
            value={agentId}
            onChange={(e) => setAgentId(e.target.value)}
            aria-label="Filter by agent"
            className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2.5 py-1.5"
          >
            <option value="">All Agents</option>
            {(agentsQ.data?.items || []).map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void anaQ.refetch()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2.5 py-1.5 font-medium hover:bg-slate-50 dark:hover:bg-white/5"
          >
            <RefreshCw className={`size-3.5 ${anaQ.isFetching ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <Link
            to="/voice/agents"
            className="rounded-lg bg-[#0095D4] hover:bg-[#0082ba] px-3.5 py-1.5 font-semibold text-white transition"
          >
            Open Agent Studio
          </Link>
        </div>
      </div>

      {anaQ.isLoading ? (
        <VoiceLoadingState />
      ) : anaQ.isError ? (
        <VoiceErrorState message={(anaQ.error as Error)?.message || 'Failed to load voice analytics'} onRetry={() => void anaQ.refetch()} />
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <VoiceMetricCard
              label="Total Calls"
              value={k?.total_calls ?? 0}
              sub={`${k?.active_agents ?? 0} active agents`}
              icon={<Phone className="size-4" />}
            />
            <VoiceMetricCard
              label="Answered / Connected"
              value={k?.connected_calls ?? 0}
              sub={`${k?.completed_calls ?? k?.connected_calls ?? 0} completed`}
              trend="up"
              icon={<ShieldCheck className="size-4" />}
            />
            <VoiceMetricCard
              label="Missed Calls"
              value={k?.missed_calls ?? 0}
              sub={`${k?.transferred_calls ?? 0} human transfers`}
              trend={(k?.missed_calls ?? 0) > 0 ? 'down' : 'neutral'}
              icon={<PhoneMissed className="size-4" />}
            />
            <VoiceMetricCard
              label="Avg Response Latency"
              value={`${k?.avg_llm_ttft_ms ?? 0} ms`}
              sub={`${k?.avg_duration_sec ?? 0}s avg duration`}
              icon={<Timer className="size-4" />}
            />
            <VoiceMetricCard
              label="Billable Minutes"
              value={k?.billable_minutes ?? 0}
              sub={`KSh ${Math.round((k?.customer_charge_usd ?? 0) * 130).toLocaleString()} billed`}
              icon={<Clock className="size-4" />}
            />
            <VoiceMetricCard
              label="Active Agents"
              value={k?.active_agents ?? 0}
              sub="Multi-tenant isolated"
              icon={<Activity className="size-4" />}
            />
            <VoiceMetricCard
              label="Human Transfers"
              value={k?.transferred_calls ?? 0}
              sub="Supervisor handoff ready"
              icon={<PhoneForwarded className="size-4" />}
            />
            <VoiceMetricCard
              label="Provider Cost"
              value={`KSh ${Math.round((k?.provider_cost_usd ?? 0) * 130).toLocaleString()}`}
              sub="Measured telephony + AI"
              icon={<Clock className="size-4" />}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-6 rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3">
              <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Call Outcome Distribution</h2>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={outcomeData}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.2)" />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="count" fill="#00BFFF" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-6 rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3">
              <h2 className="text-sm font-semibold text-[#172033] dark:text-white">African &amp; Global Language Matrix</h2>
              <div className="grid grid-cols-2 gap-2 text-xs max-h-56 overflow-y-auto">
                {(d?.languages || []).map((lang) => (
                  <div
                    key={lang.code}
                    className="flex items-center justify-between rounded-lg border border-[#E7ECF2] dark:border-white/10 px-3 py-2"
                  >
                    <div>
                      <p className="font-semibold text-[#172033] dark:text-slate-100">{lang.name}</p>
                      <p className="text-[10px] text-[#718096]">{lang.country}</p>
                    </div>
                    <VoiceStatusBadge status={lang.production_ready ? 'PROD' : 'TESTING'} />
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Recent Call Sessions</h2>
              <Link to="/voice/calls" className="text-xs font-medium text-[#0095D4] hover:underline">
                View all calls &rarr;
              </Link>
            </div>
            {d?.recent_calls?.length ? (
              <div className="space-y-2 text-xs">
                {d.recent_calls.map((c) => (
                  <div
                    key={c.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#F7F9FC] dark:bg-white/5 px-3.5 py-2.5"
                  >
                    <div className="flex items-center gap-2.5">
                      <CallDirectionBadge direction={c.direction} />
                      <div>
                        <p className="font-semibold text-[#172033] dark:text-white">
                          {c.caller_number || c.destination_number || 'Test Session'}
                        </p>
                        <p className="text-[11px] text-[#718096]">
                          {c.provider_name} · {c.llm_ttft_ms ?? 0} ms TTFT
                        </p>
                      </div>
                    </div>
                    <VoiceStatusBadge status={c.status} />
                  </div>
                ))}
              </div>
            ) : (
              <VoiceEmptyState
                title="No calls recorded yet"
                description="Create a voice agent or run the guided onboarding to test your first conversation."
                action={
                  <Link
                    to="/voice/onboarding"
                    className="inline-block rounded-lg bg-[#0095D4] px-3.5 py-1.5 text-xs font-semibold text-white"
                  >
                    Start Onboarding
                  </Link>
                }
              />
            )}
          </div>
        </>
      )}
    </div>
  )
}
