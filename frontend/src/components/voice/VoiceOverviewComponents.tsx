import type { ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from 'recharts'
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Bot,
  Calendar,
  CheckCircle2,
  Clock,
  Cpu,
  Info,
  Megaphone,
  MessageSquareText,
  Phone,
  PhoneCall,
  Plus,
  Radio,
  RefreshCw,
  Server,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
} from 'lucide-react'
import type { VoiceOverviewResponse } from '@/lib/voiceApi'
import { CallDirectionBadge, ConnectionStatus, VoiceStatusBadge } from './VoiceUI'

export type DatePreset = 'today' | 'yesterday' | '7d' | '30d' | '90d' | 'custom'

export function formatDuration(sec: number): string {
  if (!sec || sec <= 0) return '0s'
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return m > 0 ? `${m}m ${s}s` : `${s}s`
}

export function VoiceOverviewHeader({
  lastUpdated,
  isFetching,
  onRefresh,
  dateFilter,
}: {
  lastUpdated?: string
  isFetching: boolean
  onRefresh: () => void
  dateFilter: ReactNode
}) {
  return (
    <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
      <div>
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#718096] dark:text-slate-400">
          <span>Voice</span>
          <span>/</span>
          <span className="text-[#172033] dark:text-slate-200 font-semibold">Overview</span>
        </div>
        <h1 className="mt-1 text-xl font-semibold tracking-tight text-[#172033] dark:text-white">Voice Overview</h1>
        <p className="text-xs text-[#718096] dark:text-slate-400">
          Monitor your AI voice operations and performance.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {dateFilter}
        {lastUpdated && (
          <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-[#718096] dark:text-slate-400 px-2">
            <Clock className="size-3" />
            Updated {new Date(lastUpdated).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </span>
        )}
        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-3 py-1.5 font-medium text-[#172033] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 transition"
        >
          <RefreshCw className={`size-3.5 ${isFetching ? 'animate-spin text-[#00BFFF]' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>
    </div>
  )
}

export function OverviewDateFilter({
  preset,
  startDate,
  endDate,
  onPresetChange,
  onCustomChange,
}: {
  preset: DatePreset
  startDate: string
  endDate: string
  onPresetChange: (p: DatePreset) => void
  onCustomChange: (start: string, end: string) => void
}) {
  const presets: Array<{ id: DatePreset; label: string }> = [
    { id: 'today', label: 'Today' },
    { id: 'yesterday', label: 'Yesterday' },
    { id: '7d', label: 'Last 7d' },
    { id: '30d', label: 'Last 30d' },
    { id: '90d', label: 'Last 90d' },
    { id: 'custom', label: 'Custom' },
  ]
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="inline-flex items-center rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-0.5">
        {presets.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => onPresetChange(p.id)}
            className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
              preset === p.id
                ? 'bg-[#00BFFF]/12 text-[#0095D4] dark:text-[#02CCFE] font-semibold'
                : 'text-[#718096] dark:text-slate-400 hover:text-[#172033] dark:hover:text-white'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>
      {preset === 'custom' && (
        <div className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2.5 py-1">
          <Calendar className="size-3.5 text-[#718096]" />
          <input
            type="date"
            value={startDate}
            onChange={(e) => onCustomChange(e.target.value, endDate)}
            className="bg-transparent text-[11px] text-[#172033] dark:text-slate-200 focus:outline-none"
          />
          <span className="text-[#718096]">to</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => onCustomChange(startDate, e.target.value)}
            className="bg-transparent text-[11px] text-[#172033] dark:text-slate-200 focus:outline-none"
          />
        </div>
      )}
    </div>
  )
}

export function QuickActions({ permissions }: { permissions?: VoiceOverviewResponse['permissions'] }) {
  const actions = [
    {
      label: 'Create Voice Agent',
      to: '/voice/agents',
      Icon: Bot,
      allowed: permissions?.can_manage_agents ?? true,
      primary: true,
    },
    {
      label: 'Connect Phone Number',
      to: '/voice/numbers',
      Icon: Phone,
      allowed: permissions?.can_manage_agents ?? true,
      primary: false,
    },
    {
      label: 'Launch Campaign',
      to: '/voice/campaigns',
      Icon: Megaphone,
      allowed: permissions?.can_manage_agents ?? true,
      primary: false,
    },
    {
      label: 'View Live Monitor',
      to: '/voice/live',
      Icon: Radio,
      allowed: true,
      primary: false,
    },
  ].filter((a) => a.allowed)

  return (
    <div className="flex flex-wrap items-center gap-2">
      {actions.map((a) => (
        <Link
          key={a.label}
          to={a.to}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
            a.primary
              ? 'bg-[#0095D4] hover:bg-[#0082ba] text-white font-semibold'
              : 'border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] text-[#172033] dark:text-slate-200 hover:border-[#0095D4]'
          }`}
        >
          <a.Icon className="size-3.5" />
          <span>{a.label}</span>
        </Link>
      ))}
    </div>
  )
}

export function OverviewKPICard({
  label,
  value,
  subtitle,
  deltaPct,
  tooltip,
  to,
  icon,
  loading,
}: {
  label: string
  value: string | number
  subtitle: string
  deltaPct?: number | null
  tooltip: string
  to: string
  icon: ReactNode
  loading?: boolean
}) {
  if (loading) {
    return (
      <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 animate-pulse space-y-2.5">
        <div className="h-3 w-24 rounded bg-slate-200 dark:bg-white/10" />
        <div className="h-7 w-16 rounded bg-slate-200 dark:bg-white/10" />
        <div className="h-3 w-32 rounded bg-slate-100 dark:bg-white/5" />
      </div>
    )
  }

  return (
    <Link
      to={to}
      className="group rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 hover:border-[#0095D4]/60 transition flex flex-col justify-between"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[11px] font-medium text-[#718096] dark:text-slate-400 truncate">{label}</span>
          <span title={tooltip} className="text-[#718096]/70 hover:text-[#0095D4] shrink-0">
            <Info className="size-3" />
          </span>
        </div>
        <span className="text-[#0095D4] dark:text-[#02CCFE] shrink-0">{icon}</span>
      </div>

      <div className="mt-2 flex items-baseline justify-between gap-2">
        <p className="text-2xl font-semibold tracking-tight text-[#172033] dark:text-white">{value}</p>
        {deltaPct !== undefined && deltaPct !== null && (
          <span
            className={`inline-flex items-center gap-0.5 text-[11px] font-semibold ${
              deltaPct >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {deltaPct >= 0 ? <TrendingUp className="size-3" /> : <TrendingDown className="size-3" />}
            {deltaPct >= 0 ? `+${deltaPct}%` : `${deltaPct}%`}
          </span>
        )}
      </div>

      <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-[#718096] dark:text-slate-400">
        <span className="truncate">{subtitle}</span>
        <ArrowUpRight className="size-3 opacity-0 group-hover:opacity-100 text-[#0095D4] shrink-0 transition" />
      </div>
    </Link>
  )
}

export function CallActivityChart({
  data,
  granularity,
  onGranularityChange,
}: {
  data: VoiceOverviewResponse['call_activity']['series']
  granularity: 'hourly' | 'daily' | 'weekly'
  onGranularityChange: (g: 'hourly' | 'daily' | 'weekly') => void
}) {
  return (
    <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Call Activity</h2>
          <p className="text-[11px] text-[#718096] dark:text-slate-400">
            Inbound, outbound, answered, and failed call volume
          </p>
        </div>
        <div className="inline-flex rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] p-0.5 text-[11px]">
          {(['hourly', 'daily', 'weekly'] as const).map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => onGranularityChange(g)}
              className={`rounded px-2.5 py-1 font-medium capitalize transition ${
                granularity === g
                  ? 'bg-white dark:bg-white/10 text-[#0095D4] dark:text-[#02CCFE] font-semibold'
                  : 'text-[#718096]'
              }`}
            >
              {g}
            </button>
          ))}
        </div>
      </div>

      {data.length === 0 ? (
        <div className="h-60 flex items-center justify-center text-xs text-[#718096]">
          No call activity recorded in this period.
        </div>
      ) : (
        <div className="h-60 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E7ECF2" />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#718096' }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#718096' }} />
              <Tooltip />
              <Area type="monotone" dataKey="inbound" name="Inbound" stroke="#00BFFF" fill="#00BFFF" fillOpacity={0.14} strokeWidth={2} />
              <Area type="monotone" dataKey="outbound" name="Outbound" stroke="#0095D4" fill="#0095D4" fillOpacity={0.1} strokeWidth={2} />
              <Area type="monotone" dataKey="answered" name="Answered" stroke="#10B981" fill="#10B981" fillOpacity={0.08} strokeWidth={2} />
              <Area type="monotone" dataKey="failed" name="Failed" stroke="#EF4444" fill="#EF4444" fillOpacity={0.08} strokeWidth={1.5} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  )
}

const OUTCOME_COLORS = ['#10B981', '#F59E0B', '#EF4444', '#6366F1', '#94A3B8', '#0095D4']

export function CallOutcomeChart({ outcomes }: { outcomes: VoiceOverviewResponse['call_outcomes'] }) {
  const navigate = useNavigate()
  const nonZero = outcomes.filter((o) => o.count > 0)

  return (
    <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3">
      <div>
        <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Call Outcomes</h2>
        <p className="text-[11px] text-[#718096] dark:text-slate-400">Click an outcome to filter call logs</p>
      </div>

      {nonZero.length === 0 ? (
        <div className="h-52 flex items-center justify-center text-xs text-[#718096]">
          No completed or failed call outcomes yet.
        </div>
      ) : (
        <div className="h-44 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={nonZero}
                dataKey="count"
                nameKey="label"
                innerRadius={44}
                outerRadius={68}
                paddingAngle={2}
                onClick={(_entry, index) => {
                  const item = nonZero[index]
                  if (item) navigate(`/voice/calls?status=${encodeURIComponent(item.outcome)}`)
                }}
              >
                {nonZero.map((entry, idx) => (
                  <Cell key={entry.outcome} fill={OUTCOME_COLORS[idx % OUTCOME_COLORS.length]} className="cursor-pointer" />
                ))}
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
        </div>
      )}

      <div className="space-y-1.5 text-xs">
        {outcomes.map((o, idx) => (
          <button
            key={o.outcome}
            type="button"
            onClick={() => navigate(`/voice/calls?status=${encodeURIComponent(o.outcome)}`)}
            className="flex w-full items-center justify-between rounded px-2 py-1 hover:bg-[#F7F9FC] dark:hover:bg-white/5 transition"
          >
            <span className="flex items-center gap-2 text-[#172033] dark:text-slate-200">
              <span className="size-2 rounded-full" style={{ backgroundColor: OUTCOME_COLORS[idx % OUTCOME_COLORS.length] }} />
              {o.label}
            </span>
            <span className="font-medium text-[#718096] dark:text-slate-400">
              {o.count} ({o.percentage}%)
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}

export function LiveOperationsPanel({
  live,
  sseState,
}: {
  live: VoiceOverviewResponse['live_operations']
  sseState: 'connected' | 'reconnecting' | 'disconnected'
}) {
  return (
    <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Live Operations</h2>
          <p className="text-[11px] text-[#718096] dark:text-slate-400">Verified active call concurrency and events</p>
        </div>
        <div className="flex items-center gap-2">
          <ConnectionStatus
            connected={sseState === 'connected'}
            label={sseState === 'connected' ? 'Connected' : sseState === 'reconnecting' ? 'Reconnecting' : 'Disconnected'}
          />
          <Link
            to="/voice/live"
            className="inline-flex items-center gap-1 rounded-md bg-[#0095D4] hover:bg-[#0082ba] px-2.5 py-1 text-[11px] font-semibold text-white transition"
          >
            Open Live Monitor
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2.5 text-center">
        <div className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] p-2.5">
          <p className="text-[10px] text-[#718096]">Active Calls</p>
          <p className="mt-0.5 text-lg font-semibold text-[#172033] dark:text-white">
            {live.active_calls} <span className="text-[11px] font-normal text-[#718096]">/ {live.max_concurrent_calls}</span>
          </p>
        </div>
        <div className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] p-2.5">
          <p className="text-[10px] text-[#718096]">Agents Handling</p>
          <p className="mt-0.5 text-lg font-semibold text-[#172033] dark:text-white">{live.agents_handling}</p>
        </div>
        <div className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] p-2.5">
          <p className="text-[10px] text-[#718096]">Waiting / Ringing</p>
          <p className="mt-0.5 text-lg font-semibold text-[#172033] dark:text-white">{live.waiting_calls}</p>
        </div>
      </div>

      {live.active_calls === 0 && live.recent_events.length === 0 ? (
        <div className="rounded-md border border-dashed border-[#E7ECF2] dark:border-white/10 p-4 text-center text-[11px] text-[#718096]">
          No active calls right now. Inbound or outbound sessions will appear here in real time.
        </div>
      ) : (
        <div className="space-y-1.5 max-h-40 overflow-y-auto text-[11px]">
          {live.recent_events.map((ev) => (
            <div key={ev.id} className="flex items-center justify-between rounded bg-[#F7F9FC] dark:bg-white/5 px-2.5 py-1.5">
              <span className="font-medium text-[#172033] dark:text-slate-200">{ev.event_type}</span>
              <span className="text-[#718096]">
                {ev.created_at ? new Date(ev.created_at).toLocaleTimeString() : '—'}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export function ProviderHealthPanel({ items }: { items: VoiceOverviewResponse['provider_health'] }) {
  const pill = (st: string) => {
    if (st === 'OPERATIONAL') return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
    if (st === 'DEGRADED') return 'bg-amber-500/10 text-amber-700 dark:text-amber-400'
    if (st === 'DISCONNECTED') return 'bg-rose-500/10 text-rose-700 dark:text-rose-400'
    return 'bg-slate-100 dark:bg-white/10 text-[#718096]'
  }
  return (
    <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Infrastructure Health</h2>
          <p className="text-[11px] text-[#718096] dark:text-slate-400">Verified connection test status</p>
        </div>
        <Link to="/voice/integrations" className="text-[11px] font-semibold text-[#0095D4] hover:underline">
          Configure
        </Link>
      </div>
      <div className="divide-y divide-[#E7ECF2] dark:divide-white/10 text-xs">
        {items.map((item) => (
          <div key={item.component} className="flex items-center justify-between py-2">
            <div className="min-w-0">
              <p className="font-medium text-[#172033] dark:text-slate-200 truncate">{item.component}</p>
              <p className="text-[10px] text-[#718096] truncate">{item.provider_name}</p>
            </div>
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${pill(item.status)}`}>
              {item.status}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

export function UsageOverview({
  usage,
  canViewBilling,
}: {
  usage: VoiceOverviewResponse['usage_summary']
  canViewBilling: boolean
}) {
  return (
    <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Usage Overview</h2>
          <p className="text-[11px] text-[#718096] dark:text-slate-400">Plan: {usage.plan_tier}</p>
        </div>
        {canViewBilling && (
          <Link to="/voice/billing" className="text-[11px] font-semibold text-[#0095D4] hover:underline">
            View Usage
          </Link>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2.5 text-xs">
        <div className="rounded-md bg-[#F7F9FC] dark:bg-[#0B1220] p-2.5">
          <p className="text-[10px] text-[#718096]">Minutes Consumed</p>
          <p className="font-semibold text-[#172033] dark:text-white">
            {usage.billable_minutes} <span className="text-[10px] font-normal text-[#718096]">/ {usage.included_minutes}m</span>
          </p>
        </div>
        <div className="rounded-md bg-[#F7F9FC] dark:bg-[#0B1220] p-2.5">
          <p className="text-[10px] text-[#718096]">Calls Processed</p>
          <p className="font-semibold text-[#172033] dark:text-white">{usage.calls_processed}</p>
        </div>
        <div className="rounded-md bg-[#F7F9FC] dark:bg-[#0B1220] p-2.5">
          <p className="text-[10px] text-[#718096]">AI Tokens</p>
          <p className="font-semibold text-[#172033] dark:text-white">{usage.llm_tokens.toLocaleString()}</p>
        </div>
        <div className="rounded-md bg-[#F7F9FC] dark:bg-[#0B1220] p-2.5">
          <p className="text-[10px] text-[#718096]">Recording Storage</p>
          <p className="font-semibold text-[#172033] dark:text-white">{usage.storage_mb_used} MB</p>
        </div>
      </div>
      <div>
        <div className="flex justify-between text-[10px] text-[#718096] mb-1">
          <span>Spend Limit Utilization</span>
          <span>{usage.utilization_pct}%</span>
        </div>
        <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-white/10 overflow-hidden">
          <div
            className={`h-full rounded-full ${usage.utilization_pct >= 80 ? 'bg-amber-500' : 'bg-[#00BFFF]'}`}
            style={{ width: `${Math.min(100, usage.utilization_pct)}%` }}
          />
        </div>
      </div>
    </div>
  )
}

export function OperationalAlerts({ alerts }: { alerts: VoiceOverviewResponse['alerts'] }) {
  const sevCls = (sev: string) => {
    if (sev === 'CRITICAL') return 'bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-500/30'
    if (sev === 'WARNING') return 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-500/30'
    return 'bg-sky-500/10 text-[#0095D4] dark:text-[#02CCFE] border-sky-200 dark:border-sky-500/30'
  }
  return (
    <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Operational Alerts</h2>
        <span className="text-[11px] text-[#718096]">{alerts.length} active</span>
      </div>
      {alerts.length === 0 ? (
        <div className="flex items-center gap-2 rounded-md bg-emerald-500/10 px-3 py-2.5 text-xs text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="size-4 shrink-0" />
          <span>No operational alerts detected.</span>
        </div>
      ) : (
        <div className="space-y-2">
          {alerts.map((a) => (
            <div key={a.id} className={`rounded-md border p-2.5 text-xs ${sevCls(a.severity)}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase">
                  {a.severity === 'CRITICAL' ? <ShieldAlert className="size-3" /> : <AlertTriangle className="size-3" />}
                  {a.severity}
                </span>
                <Link to={a.action_path} className="text-[11px] font-semibold underline">
                  Investigate &rarr;
                </Link>
              </div>
              <p className="mt-1 text-[11px]">{a.description}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export function AgentOverviewTable({
  agents,
  search,
  statusFilter,
  onSearchChange,
  onStatusChange,
  onPageChange,
  canManage,
  onToggleStatus,
}: {
  agents: VoiceOverviewResponse['agents']
  search: string
  statusFilter: string
  onSearchChange: (v: string) => void
  onStatusChange: (v: string) => void
  onPageChange: (p: number) => void
  canManage: boolean
  onToggleStatus: (id: string, nextStatus: string) => void
}) {
  const totalPages = Math.max(1, Math.ceil(agents.total / agents.page_size))
  return (
    <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Voice Agents</h2>
          <p className="text-[11px] text-[#718096] dark:text-slate-400">Configured AI voice agents and assigned numbers</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <input
            type="text"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search agents..."
            className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2.5 py-1 text-xs focus:outline-none"
          />
          <select
            value={statusFilter}
            onChange={(e) => onStatusChange(e.target.value)}
            className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2 py-1 text-xs"
          >
            <option value="">All Statuses</option>
            <option value="DRAFT">Draft</option>
            <option value="PUBLISHED">Published</option>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
          </select>
          <Link to="/voice/agents" className="text-[11px] font-semibold text-[#0095D4] hover:underline">
            View all
          </Link>
        </div>
      </div>

      {agents.items.length === 0 ? (
        <div className="rounded-md border border-dashed border-[#E7ECF2] dark:border-white/10 p-6 text-center space-y-2">
          <p className="text-xs font-medium text-[#172033] dark:text-white">No voice agents found</p>
          {canManage && (
            <Link
              to="/voice/agents"
              className="inline-flex items-center gap-1 rounded-md bg-[#0095D4] px-3 py-1.5 text-[11px] font-semibold text-white"
            >
              <Plus className="size-3.5" /> Create Agent
            </Link>
          )}
        </div>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E7ECF2] dark:border-white/10 text-[11px] text-[#718096]">
                <tr>
                  <th className="pb-2 font-medium">Agent</th>
                  <th className="pb-2 font-medium">Status</th>
                  <th className="pb-2 font-medium">Phone Number</th>
                  <th className="pb-2 font-medium">Language</th>
                  <th className="pb-2 font-medium">Calls</th>
                  <th className="pb-2 font-medium">Resolution</th>
                  <th className="pb-2 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7ECF2] dark:divide-white/5">
                {agents.items.map((a) => (
                  <tr key={a.id}>
                    <td className="py-2.5 font-medium text-[#172033] dark:text-white">{a.name}</td>
                    <td className="py-2.5"><VoiceStatusBadge status={a.status} /></td>
                    <td className="py-2.5 text-[#718096]">{a.phone_number || 'Unassigned'}</td>
                    <td className="py-2.5 text-[#718096]">{a.language}</td>
                    <td className="py-2.5">{a.calls_handled}</td>
                    <td className="py-2.5">{a.resolution_rate !== null ? `${a.resolution_rate}%` : '—'}</td>
                    <td className="py-2.5 text-right space-x-2">
                      <Link to={`/voice/agents?agent=${a.id}`} className="text-[#0095D4] hover:underline">
                        Open
                      </Link>
                      <Link to={`/voice/calls?agent_id=${a.id}`} className="text-[#718096] hover:underline">
                        Calls
                      </Link>
                      {canManage && (
                        <button
                          type="button"
                          onClick={() => onToggleStatus(a.id, a.status === 'INACTIVE' ? 'PUBLISHED' : 'INACTIVE')}
                          className="text-[#718096] hover:text-[#172033] dark:hover:text-white"
                        >
                          {a.status === 'INACTIVE' ? 'Activate' : 'Deactivate'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {totalPages > 1 && (
            <div className="flex items-center justify-between text-[11px] text-[#718096]">
              <span>Page {agents.page} of {totalPages}</span>
              <div className="space-x-1.5">
                <button
                  type="button"
                  disabled={agents.page <= 1}
                  onClick={() => onPageChange(agents.page - 1)}
                  className="rounded border border-[#E7ECF2] dark:border-white/10 px-2 py-0.5 disabled:opacity-40"
                >
                  Prev
                </button>
                <button
                  type="button"
                  disabled={agents.page >= totalPages}
                  onClick={() => onPageChange(agents.page + 1)}
                  className="rounded border border-[#E7ECF2] dark:border-white/10 px-2 py-0.5 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}

export function RecentCallsTable({
  calls,
  search,
  statusFilter,
  directionFilter,
  onSearchChange,
  onStatusChange,
  onDirectionChange,
  onPageChange,
}: {
  calls: VoiceOverviewResponse['recent_calls']
  search: string
  statusFilter: string
  directionFilter: string
  onSearchChange: (v: string) => void
  onStatusChange: (v: string) => void
  onDirectionChange: (v: string) => void
  onPageChange: (p: number) => void
}) {
  const totalPages = Math.max(1, Math.ceil(calls.total / calls.page_size))
  return (
    <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Recent Calls</h2>
          <p className="text-[11px] text-[#718096] dark:text-slate-400">Latest call sessions and outcomes</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <input
            type="text"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search calls..."
            className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2.5 py-1 text-xs focus:outline-none"
          />
          <select
            value={directionFilter}
            onChange={(e) => onDirectionChange(e.target.value)}
            className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2 py-1 text-xs"
          >
            <option value="">All Directions</option>
            <option value="INBOUND">Inbound</option>
            <option value="OUTBOUND">Outbound</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => onStatusChange(e.target.value)}
            className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2 py-1 text-xs"
          >
            <option value="">All Statuses</option>
            <option value="COMPLETED">Completed</option>
            <option value="FAILED">Failed</option>
            <option value="MISSED">Missed</option>
            <option value="TRANSFERRED">Transferred</option>
          </select>
        </div>
      </div>

      {calls.items.length === 0 ? (
        <div className="rounded-md border border-dashed border-[#E7ECF2] dark:border-white/10 p-6 text-center text-xs text-[#718096]">
          No calls match the selected filters.
        </div>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E7ECF2] dark:border-white/10 text-[11px] text-[#718096]">
                <tr>
                  <th className="pb-2 font-medium">Caller / Recipient</th>
                  <th className="pb-2 font-medium">Direction</th>
                  <th className="pb-2 font-medium">Agent</th>
                  <th className="pb-2 font-medium">Status</th>
                  <th className="pb-2 font-medium">Duration</th>
                  <th className="pb-2 font-medium">Time</th>
                  <th className="pb-2 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7ECF2] dark:divide-white/5">
                {calls.items.map((c) => (
                  <tr key={c.id}>
                    <td className="py-2.5 font-medium text-[#172033] dark:text-white">{c.phone_number}</td>
                    <td className="py-2.5"><CallDirectionBadge direction={c.direction} /></td>
                    <td className="py-2.5 text-[#718096]">{c.agent_name}</td>
                    <td className="py-2.5"><VoiceStatusBadge status={c.status} /></td>
                    <td className="py-2.5">{formatDuration(c.duration_seconds)}</td>
                    <td className="py-2.5 text-[#718096]">
                      {c.started_at ? new Date(c.started_at).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'}
                    </td>
                    <td className="py-2.5 text-right space-x-2">
                      <Link to={`/voice/calls?call=${c.id}`} className="text-[#0095D4] hover:underline">
                        Details
                      </Link>
                      <Link to={`/voice/conversations?call=${c.id}`} className="text-[#718096] hover:underline">
                        Transcript
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {totalPages > 1 && (
            <div className="flex items-center justify-between text-[11px] text-[#718096]">
              <span>Page {calls.page} of {totalPages}</span>
              <div className="space-x-1.5">
                <button
                  type="button"
                  disabled={calls.page <= 1}
                  onClick={() => onPageChange(calls.page - 1)}
                  className="rounded border border-[#E7ECF2] dark:border-white/10 px-2 py-0.5 disabled:opacity-40"
                >
                  Prev
                </button>
                <button
                  type="button"
                  disabled={calls.page >= totalPages}
                  onClick={() => onPageChange(calls.page + 1)}
                  className="rounded border border-[#E7ECF2] dark:border-white/10 px-2 py-0.5 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}

export function RecentConversations({ items }: { items: VoiceOverviewResponse['recent_conversations'] }) {
  return (
    <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Recent Conversations</h2>
          <p className="text-[11px] text-[#718096] dark:text-slate-400">Latest transcripts and AI-generated summaries</p>
        </div>
        <Link to="/voice/conversations" className="text-[11px] font-semibold text-[#0095D4] hover:underline">
          View all
        </Link>
      </div>
      {items.length === 0 ? (
        <div className="rounded-md border border-dashed border-[#E7ECF2] dark:border-white/10 p-6 text-center text-xs text-[#718096]">
          No conversation transcripts recorded yet.
        </div>
      ) : (
        <div className="space-y-2.5">
          {items.map((c) => (
            <div key={c.id} className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] p-3 space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#172033] dark:text-white">{c.contact_masked}</span>
                <VoiceStatusBadge status={c.outcome} />
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[10px] text-[#718096]">
                <span>Agent: {c.agent_name}</span>
                <span>•</span>
                <span>{formatDuration(c.duration_seconds)}</span>
                {c.detected_intent && (
                  <>
                    <span>•</span>
                    <span className="rounded bg-sky-500/10 px-1.5 py-0.5 text-[#0095D4] font-medium">
                      Intent: {c.detected_intent}
                    </span>
                  </>
                )}
              </div>
              {c.ai_summary && (
                <p className="text-[11px] text-[#172033]/90 dark:text-slate-300">
                  <span className="mr-1.5 rounded bg-slate-200/80 dark:bg-white/10 px-1 py-0.5 text-[9px] font-semibold uppercase text-[#718096]">
                    AI Summary
                  </span>
                  {c.ai_summary}
                </p>
              )}
              <div className="flex items-center gap-3 pt-0.5 text-[11px] font-medium">
                <Link to={`/voice/conversations?call=${c.call_id}`} className="text-[#0095D4] hover:underline">
                  Read Transcript
                </Link>
                <Link to={`/voice/calls?call=${c.call_id}`} className="text-[#718096] hover:underline">
                  View Call
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export const _voiceOverviewIcons = { Activity, Cpu, MessageSquareText, PhoneCall, Server }
