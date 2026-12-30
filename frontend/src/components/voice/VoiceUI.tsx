import type { ReactNode } from 'react'
import { AlertCircle, CheckCircle2, PhoneIncoming, PhoneOutgoing, RefreshCw, Wifi, WifiOff } from 'lucide-react'

export function VoiceMetricCard({
  label,
  value,
  sub,
  trend,
  icon,
}: {
  label: string
  value: string | number
  sub?: string
  trend?: 'up' | 'down' | 'neutral'
  icon?: ReactNode
}) {
  const trendCls =
    trend === 'up'
      ? 'text-emerald-600 dark:text-emerald-400'
      : trend === 'down'
      ? 'text-rose-600 dark:text-rose-400'
      : 'text-[#0095D4] dark:text-[#02CCFE]'
  return (
    <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 shadow-2xs">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-medium text-[#718096] dark:text-slate-400">{label}</p>
        {icon && <span className="text-[#0095D4] dark:text-[#00BFFF]">{icon}</span>}
      </div>
      <p className="mt-1.5 text-2xl font-semibold tracking-tight text-[#172033] dark:text-white">{value}</p>
      {sub && <p className={`mt-1 text-[11px] font-medium ${trendCls}`}>{sub}</p>}
    </div>
  )
}

export function VoiceStatusBadge({ status }: { status: string }) {
  const s = (status || 'UNKNOWN').toUpperCase()
  const cls =
    s === 'ACTIVE' || s === 'COMPLETED' || s === 'CONNECTED' || s === 'ANSWERED' || s === 'PROD'
      ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-200/80 dark:border-emerald-500/20'
      : s === 'FAILED' || s === 'ERROR' || s === 'MISSED' || s === 'ARCHIVED'
      ? 'bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-200/80 dark:border-rose-500/20'
      : s === 'TESTING' || s === 'RINGING' || s === 'TRANSFERRING' || s === 'PAUSED'
      ? 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-200/80 dark:border-amber-500/20'
      : 'bg-sky-500/10 text-[#0095D4] dark:text-[#02CCFE] border-sky-200/80 dark:border-sky-500/20'
  return <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${cls}`}>{s}</span>
}

export function CallDirectionBadge({ direction }: { direction: string }) {
  const isInbound = (direction || '').toUpperCase() === 'INBOUND'
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-semibold ${
        isInbound
          ? 'bg-sky-50 text-[#0095D4] dark:bg-sky-500/15 dark:text-[#02CCFE]'
          : 'bg-slate-100 text-[#172033] dark:bg-white/10 dark:text-slate-200'
      }`}
    >
      {isInbound ? <PhoneIncoming className="size-3" /> : <PhoneOutgoing className="size-3" />}
      {isInbound ? 'Inbound' : 'Outbound'}
    </span>
  )
}

export function ConnectionStatus({ connected, label }: { connected: boolean; label?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
        connected
          ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
          : 'bg-slate-100 dark:bg-white/10 text-[#718096] dark:text-slate-400'
      }`}
    >
      {connected ? <Wifi className="size-3" /> : <WifiOff className="size-3" />}
      <span>{label || (connected ? 'Connected' : 'Disconnected')}</span>
    </span>
  )
}

export function VoiceLoadingState({ message = 'Loading voice operations...' }: { message?: string }) {
  return (
    <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-10 text-center text-xs text-[#718096]">
      <RefreshCw className="size-5 mx-auto mb-2 animate-spin text-[#00BFFF]" />
      {message}
    </div>
  )
}

export function VoiceErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50/70 dark:bg-rose-500/10 p-6 text-center text-xs space-y-2">
      <AlertCircle className="size-5 mx-auto text-rose-600 dark:text-rose-400" />
      <p className="font-medium text-rose-700 dark:text-rose-300">{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="rounded-lg border border-rose-300 dark:border-rose-500/40 px-3 py-1.5 text-[11px] font-semibold text-rose-700 dark:text-rose-300"
        >
          Retry
        </button>
      )}
    </div>
  )
}

export function VoiceEmptyState({
  title,
  description,
  action,
}: {
  title: string
  description: string
  action?: ReactNode
}) {
  return (
    <div className="rounded-xl border border-dashed border-[#E7ECF2] dark:border-white/10 bg-white/60 dark:bg-[#101A2B]/60 p-8 text-center space-y-2">
      <CheckCircle2 className="size-5 mx-auto text-[#0095D4]" />
      <p className="text-xs font-semibold text-[#172033] dark:text-white">{title}</p>
      <p className="text-[11px] text-[#718096] dark:text-slate-400 max-w-sm mx-auto">{description}</p>
      {action && <div className="pt-1">{action}</div>}
    </div>
  )
}
