import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts'
import {
  Activity,
  Bot,
  CalendarClock,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Globe2,
  HelpCircle,
  Phone,
  PhoneForwarded,
  Play,
  RefreshCw,
  Sparkles,
  Trash2,
  TrendingUp,
} from 'lucide-react'
import { voiceApi } from '@/lib/voiceApi'
import { useToast } from '@/hooks/useToast'
import {
  VoiceErrorState,
  VoiceLoadingState,
  VoiceMetricCard,
  VoiceStatusBadge,
} from '@/components/voice/VoiceUI'

async function downloadExport(url: string, filename: string) {
  const token =
    localStorage.getItem('aqivo_prod_token_aqivo-voice') ||
    localStorage.getItem('access_token') ||
    ''
  const res = await fetch(url, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    credentials: 'include',
  })
  if (!res.ok) throw new Error(`Export failed (${res.status})`)
  const blob = await res.blob()
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  a.click()
  URL.revokeObjectURL(a.href)
}

export default function VoiceAnalyticsPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const [days, setDays] = useState(30)
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [agentId, setAgentId] = useState('')
  const [direction, setDirection] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [schedForm, setSchedForm] = useState({
    name: '',
    report_type: 'ANALYTICS_SUMMARY',
    cadence: 'WEEKLY',
    export_format: 'PDF',
    recipients: '',
  })

  const agentsQ = useQuery({
    queryKey: ['voice-agents'],
    queryFn: () => voiceApi.listAgents(),
  })

  const anaQ = useQuery({
    queryKey: ['voice-analytics-full', days, startDate, endDate, agentId, direction, statusFilter],
    queryFn: () =>
      voiceApi.getAnalytics({
        days,
        start_date: startDate || undefined,
        end_date: endDate || undefined,
        agent_id: agentId || undefined,
        direction: direction || undefined,
        status: statusFilter || undefined,
      }),
  })

  const schedQ = useQuery({
    queryKey: ['voice-report-schedules'],
    queryFn: () => voiceApi.listScheduledReports(),
  })

  const createSched = useMutation({
    mutationFn: () =>
      voiceApi.createScheduledReport({
        name: schedForm.name,
        report_type: schedForm.report_type,
        cadence: schedForm.cadence,
        export_format: schedForm.export_format,
        delivery_channel: 'EMAIL',
        recipients: schedForm.recipients
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        filters: { days, agent_id: agentId || null, direction: direction || null },
      }),
    onSuccess: () => {
      toast.ok('Scheduled report created')
      setSchedForm({ name: '', report_type: 'ANALYTICS_SUMMARY', cadence: 'WEEKLY', export_format: 'PDF', recipients: '' })
      void qc.invalidateQueries({ queryKey: ['voice-report-schedules'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const runSched = useMutation({
    mutationFn: (id: string) => voiceApi.runScheduledReport(id),
    onSuccess: () => {
      toast.ok('Report dispatched')
      void qc.invalidateQueries({ queryKey: ['voice-report-schedules'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const delSched = useMutation({
    mutationFn: (id: string) => voiceApi.deleteScheduledReport(id),
    onSuccess: () => {
      toast.ok('Schedule deleted')
      void qc.invalidateQueries({ queryKey: ['voice-report-schedules'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const handleExport = async (format: 'csv' | 'pdf') => {
    try {
      const url = voiceApi.getReportExportUrl({
        format,
        report_type: 'analytics',
        days,
        agent_id: agentId || undefined,
        direction: direction || undefined,
        status: statusFilter || undefined,
      })
      await downloadExport(url, `aqivo-voice-analytics.${format}`)
      toast.ok(`Exported ${format.toUpperCase()} report`)
    } catch (e: any) {
      toast.err(e?.message || 'Export failed')
    }
  }

  const d = anaQ.data
  const k = d?.kpis

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#172033] dark:text-white">
            Analytics &amp; Business Intelligence
          </h1>
          <p className="text-xs text-[#718096] dark:text-slate-400">
            Operational call metrics, agent comparison, customer intent/sentiment, cost efficiency, and scheduled reporting.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="inline-flex rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#101A2B] p-0.5">
            {[7, 14, 30, 90].map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => {
                  setDays(w)
                  setStartDate('')
                  setEndDate('')
                }}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  days === w && !startDate ? 'bg-white dark:bg-white/10 text-[#0095D4] shadow-2xs' : 'text-[#718096]'
                }`}
              >
                {w}d
              </button>
            ))}
          </div>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            aria-label="Start date"
            className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2 py-1.5"
          />
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            aria-label="End date"
            className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2 py-1.5"
          />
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
          <select
            value={direction}
            onChange={(e) => setDirection(e.target.value)}
            aria-label="Filter by direction"
            className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2.5 py-1.5"
          >
            <option value="">All Directions</option>
            <option value="INBOUND">Inbound</option>
            <option value="OUTBOUND">Outbound</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by status"
            className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2.5 py-1.5"
          >
            <option value="">All Statuses</option>
            <option value="COMPLETED">Completed</option>
            <option value="TRANSFERRED">Transferred</option>
            <option value="MISSED">Missed</option>
            <option value="FAILED">Failed</option>
          </select>
          <button
            type="button"
            onClick={() => void handleExport('csv')}
            className="inline-flex items-center gap-1 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2.5 py-1.5 font-medium hover:bg-slate-50 dark:hover:bg-white/5"
          >
            <Download className="size-3.5" /> CSV
          </button>
          <button
            type="button"
            onClick={() => void handleExport('pdf')}
            className="inline-flex items-center gap-1 rounded-lg bg-[#0095D4] hover:bg-[#0082ba] px-3 py-1.5 font-semibold text-white transition"
          >
            <FileText className="size-3.5" /> PDF
          </button>
          <button
            type="button"
            onClick={() => void anaQ.refetch()}
            aria-label="Refresh analytics"
            className="inline-flex items-center gap-1 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-1.5"
          >
            <RefreshCw className={`size-3.5 ${anaQ.isFetching ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {anaQ.isLoading ? (
        <VoiceLoadingState message="Computing operational analytics..." />
      ) : anaQ.isError ? (
        <VoiceErrorState message={(anaQ.error as Error)?.message || 'Failed to load analytics'} onRetry={() => void anaQ.refetch()} />
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <VoiceMetricCard
              label="Total Calls"
              value={k?.total_calls ?? 0}
              sub={`${k?.inbound_calls ?? 0} inbound · ${k?.outbound_calls ?? 0} outbound`}
              icon={<Phone className="size-4" />}
            />
            <VoiceMetricCard
              label="Call Completion Rate"
              value={`${k?.call_completion_rate ?? 0}%`}
              sub={`${k?.completed_calls ?? 0} completed · ${k?.missed_calls ?? 0} missed · ${k?.failed_calls ?? 0} failed`}
              trend="up"
              icon={<CheckCircle2 className="size-4" />}
            />
            <VoiceMetricCard
              label="AI Resolution Rate"
              value={`${k?.ai_resolution_rate ?? 0}%`}
              sub={`${k?.human_transfer_rate ?? 0}% transferred · ${k?.abandoned_calls ?? 0} abandoned`}
              icon={<Bot className="size-4" />}
            />
            <VoiceMetricCard
              label="Campaign Success Rate"
              value={`${k?.campaign_success_rate ?? 0}%`}
              sub={`${k?.transferred_calls ?? 0} human handoffs`}
              icon={<TrendingUp className="size-4" />}
            />
            <VoiceMetricCard
              label="Avg Call Duration"
              value={`${k?.avg_duration_sec ?? 0}s`}
              sub={`${k?.billable_minutes ?? 0} billable mins`}
              icon={<Clock className="size-4" />}
            />
            <VoiceMetricCard
              label="Avg Response Latency"
              value={`${k?.avg_llm_ttft_ms ?? 0} ms`}
              sub={`STT ${k?.avg_stt_latency_ms ?? 0}ms · TTS ${k?.avg_tts_ttfa_ms ?? 0}ms`}
              icon={<Activity className="size-4" />}
            />
            <VoiceMetricCard
              label="Cost per Call"
              value={`KSh ${Math.round((k?.cost_per_call_usd ?? 0) * 130).toLocaleString()}`}
              sub={`USD ${(k?.cost_per_call_usd ?? 0).toFixed(4)}`}
              icon={<PhoneForwarded className="size-4" />}
            />
            <VoiceMetricCard
              label="Cost per Minute"
              value={`KSh ${Math.round((k?.cost_per_minute_usd ?? 0) * 130).toLocaleString()}`}
              sub={`Total USD ${(k?.provider_cost_usd ?? 0).toFixed(4)}`}
              icon={<Globe2 className="size-4" />}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-6 rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3">
              <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Daily Call Volume Trend</h2>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={d?.trends?.by_day || []}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.2)" />
                    <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                    <Tooltip />
                    <Area type="monotone" dataKey="inbound" stroke="#0095D4" fill="#00BFFF" fillOpacity={0.2} />
                    <Area type="monotone" dataKey="outbound" stroke="#0F172A" fill="#64748B" fillOpacity={0.15} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-6 rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3">
              <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Call Volume by Hour (UTC)</h2>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={d?.trends?.by_hour || []}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.2)" />
                    <XAxis dataKey="hour" tick={{ fontSize: 9 }} interval={2} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                    <Tooltip />
                    <Bar dataKey="count" fill="#00BFFF" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-6 rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3">
              <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Duration Distribution</h2>
              <div className="h-48">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={d?.duration_distribution || []}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.2)" />
                    <XAxis dataKey="bucket" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="count" fill="#0095D4" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-6 rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3">
              <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Call Volume by Location</h2>
              <div className="space-y-2 text-xs max-h-48 overflow-y-auto">
                {(d?.trends?.by_location || []).map((loc) => (
                  <div key={loc.country} className="flex items-center justify-between rounded-lg bg-[#F7F9FC] dark:bg-white/5 px-3 py-2">
                    <span className="font-medium text-[#172033] dark:text-slate-100">{loc.country}</span>
                    <span className="font-semibold text-[#0095D4]">{loc.count} calls</span>
                  </div>
                ))}
                {!d?.trends?.by_location?.length && <p className="py-8 text-center text-xs text-[#718096]">No regional call data in selected window.</p>}
              </div>
            </div>
          </div>

          {/* Agent & Provider Performance */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 text-xs">
            <div className="lg:col-span-7 rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Agent Performance Comparison</h2>
                <Link to="/voice/calls" className="text-[#0095D4] hover:underline font-medium">Drill into calls &rarr;</Link>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="text-[11px] text-[#718096] border-b border-[#E7ECF2] dark:border-white/10">
                    <tr>
                      <th className="py-2 pr-3">Agent</th>
                      <th className="py-2 pr-3">Calls</th>
                      <th className="py-2 pr-3">Resolution</th>
                      <th className="py-2 pr-3">Transferred</th>
                      <th className="py-2 pr-3">Avg Duration</th>
                      <th className="py-2">Latency</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E7ECF2] dark:divide-white/10">
                    {(d?.agent_performance || []).map((a) => (
                      <tr key={a.agent_id}>
                        <td className="py-2 pr-3 font-semibold text-[#172033] dark:text-white">
                          <Link to={`/voice/calls?agent_id=${a.agent_id}`} className="hover:text-[#0095D4] hover:underline">
                            {a.agent_name}
                          </Link>
                        </td>
                        <td className="py-2 pr-3">{a.calls}</td>
                        <td className="py-2 pr-3 text-emerald-600 font-semibold">{a.resolution_rate}%</td>
                        <td className="py-2 pr-3">{a.transferred}</td>
                        <td className="py-2 pr-3">{a.avg_duration_sec}s</td>
                        <td className="py-2">{a.avg_latency_ms} ms</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!d?.agent_performance?.length && <p className="py-6 text-center text-[#718096]">No agent call metrics yet.</p>}
              </div>
            </div>

            <div className="lg:col-span-5 rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3">
              <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Provider Performance &amp; Failure Rates</h2>
              <div className="space-y-2">
                {(d?.provider_performance || []).map((p) => (
                  <div key={p.provider_name} className="flex items-center justify-between rounded-lg border border-[#E7ECF2] dark:border-white/10 p-3">
                    <div>
                      <p className="font-semibold text-[#172033] dark:text-white">{p.provider_name}</p>
                      <p className="text-[11px] text-[#718096]">{p.calls} calls · {p.avg_latency_ms} ms avg</p>
                    </div>
                    <VoiceStatusBadge status={p.failure_rate > 10 ? 'FAILED' : 'ACTIVE'} />
                  </div>
                ))}
                {!d?.provider_performance?.length && <p className="py-6 text-center text-[#718096]">No provider telemetry yet.</p>}
              </div>
            </div>
          </div>

          {/* Sentiment, Intents, FAQs, Common Issues */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs">
            <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3">
              <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Sentiment &amp; Top Intents</h2>
              <div className="flex flex-wrap gap-2">
                {(d?.sentiment_distribution || []).map((s) => (
                  <span key={s.sentiment} className="rounded-full border border-[#E7ECF2] dark:border-white/10 px-3 py-1 font-medium">
                    {s.sentiment}: <strong>{s.count}</strong>
                  </span>
                ))}
              </div>
              <div className="space-y-1.5 pt-2">
                {(d?.intent_distribution || []).map((it) => (
                  <div key={it.intent} className="flex justify-between rounded-lg bg-[#F7F9FC] dark:bg-white/5 px-3 py-1.5">
                    <span>{it.intent}</span>
                    <span className="font-semibold text-[#0095D4]">{it.count}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3">
              <h2 className="text-sm font-semibold text-[#172033] dark:text-white flex items-center gap-1.5">
                <HelpCircle className="size-4 text-[#0095D4]" /> Frequently Asked Questions &amp; Common Issues
              </h2>
              <div className="space-y-2 max-h-56 overflow-y-auto">
                {(d?.faqs || []).map((f, idx) => (
                  <div key={idx} className="flex justify-between gap-2 rounded-lg border border-[#E7ECF2] dark:border-white/10 px-3 py-2">
                    <span className="text-[#172033] dark:text-slate-100">{f.question}</span>
                    <span className="shrink-0 font-semibold text-[#0095D4]">{f.count}x</span>
                  </div>
                ))}
                {(d?.common_issues || []).map((iss, idx) => (
                  <div key={`iss-${idx}`} className="flex justify-between gap-2 rounded-lg bg-rose-50/60 dark:bg-rose-500/10 px-3 py-2">
                    <span className="text-rose-700 dark:text-rose-300">Issue: {iss.issue}</span>
                    <span className="shrink-0 font-semibold text-rose-700 dark:text-rose-300">{iss.count}</span>
                  </div>
                ))}
                {!d?.faqs?.length && !d?.common_issues?.length && (
                  <p className="py-6 text-center text-[#718096]">No caller questions or issues recorded yet.</p>
                )}
              </div>
            </div>
          </div>

          {/* Grounded AI Insights: Observations vs Predictions */}
          <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3 text-xs">
            <h2 className="text-sm font-semibold text-[#172033] dark:text-white flex items-center gap-1.5">
              <Sparkles className="size-4 text-[#00BFFF]" /> AI Intelligence: Verified Observations vs. Predictions
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-600">Observed Facts (Measured DB Records)</p>
                {(d?.ai_insights?.observations || []).map((o, i) => (
                  <div key={i} className="rounded-lg border border-emerald-200/70 dark:border-emerald-500/20 bg-emerald-50/40 dark:bg-emerald-500/5 p-3">
                    <p className="font-semibold text-[#172033] dark:text-white">{o.title}</p>
                    <p className="text-[#718096] dark:text-slate-300 mt-0.5">{o.detail}</p>
                  </div>
                ))}
                {!d?.ai_insights?.observations?.length && <p className="text-[#718096]">No observations yet.</p>}
              </div>
              <div className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-600">Predictions &amp; Forecasts (Extrapolated)</p>
                {(d?.ai_insights?.predictions || []).map((p, i) => (
                  <div key={i} className="rounded-lg border border-amber-200/70 dark:border-amber-500/20 bg-amber-50/40 dark:bg-amber-500/5 p-3">
                    <p className="font-semibold text-[#172033] dark:text-white">{p.title}</p>
                    <p className="text-[#718096] dark:text-slate-300 mt-0.5">{p.detail}</p>
                    {p.basis && <p className="text-[10px] text-amber-700 dark:text-amber-400 mt-1">Basis: {p.basis}</p>}
                  </div>
                ))}
                {!d?.ai_insights?.predictions?.length && <p className="text-[#718096]">Insufficient history for forecasts.</p>}
              </div>
            </div>
          </div>

          {/* Scheduled Reports */}
          <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-4 text-xs">
            <h2 className="text-sm font-semibold text-[#172033] dark:text-white flex items-center gap-1.5">
              <CalendarClock className="size-4 text-[#0095D4]" /> Scheduled Business Reports
            </h2>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                createSched.mutate()
              }}
              className="grid grid-cols-1 md:grid-cols-6 gap-2"
            >
              <input
                placeholder="Report name (e.g. Weekly Executive Digest)"
                value={schedForm.name}
                onChange={(e) => setSchedForm({ ...schedForm, name: e.target.value })}
                className="md:col-span-2 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-1.5"
                required
              />
              <select
                value={schedForm.report_type}
                onChange={(e) => setSchedForm({ ...schedForm, report_type: e.target.value })}
                className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-2.5 py-1.5"
              >
                <option value="ANALYTICS_SUMMARY">Analytics Summary</option>
                <option value="CALLS">Calls</option>
                <option value="CONVERSATIONS">Conversations</option>
                <option value="CAMPAIGNS">Campaigns</option>
              </select>
              <select
                value={schedForm.cadence}
                onChange={(e) => setSchedForm({ ...schedForm, cadence: e.target.value })}
                className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-2.5 py-1.5"
              >
                <option value="DAILY">Daily</option>
                <option value="WEEKLY">Weekly</option>
                <option value="MONTHLY">Monthly</option>
              </select>
              <input
                placeholder="Recipients (comma-separated emails)"
                value={schedForm.recipients}
                onChange={(e) => setSchedForm({ ...schedForm, recipients: e.target.value })}
                className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-1.5"
              />
              <button
                type="submit"
                disabled={createSched.isPending}
                className="rounded-lg bg-[#0095D4] hover:bg-[#0082ba] text-white font-semibold px-3 py-1.5"
              >
                Schedule
              </button>
            </form>

            <div className="space-y-2">
              {(schedQ.data?.items || []).map((r: any) => (
                <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#F7F9FC] dark:bg-white/5 px-3.5 py-2.5">
                  <div>
                    <p className="font-semibold text-[#172033] dark:text-white">{r.name}</p>
                    <p className="text-[11px] text-[#718096]">
                      {r.report_type} · {r.cadence} · {r.export_format} · {(r.recipients || []).join(', ') || 'No recipients'}
                      {r.last_sent_at ? ` · Last sent ${new Date(r.last_sent_at).toLocaleString()}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => runSched.mutate(r.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2.5 py-1 font-medium"
                    >
                      <Play className="size-3" /> Run Now
                    </button>
                    <button
                      type="button"
                      onClick={() => delSched.mutate(r.id)}
                      aria-label="Delete scheduled report"
                      className="rounded-lg border border-rose-200 dark:border-rose-500/30 p-1.5 text-rose-600"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
