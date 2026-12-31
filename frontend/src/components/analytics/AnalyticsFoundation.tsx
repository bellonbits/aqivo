import type { ReactNode } from 'react'
import { LockClosedIcon, MagnifyingGlassIcon, ShieldExclamationIcon } from '@heroicons/react/24/outline'
import { AQIVO_SURFACE } from '@/theme/aqivoAnalyticsTokens'

export {
  PageHeader,
  MetricCard,
  ChartContainer,
  DataTable,
  StatusIndicator,
  DateRangePicker,
  ConfirmationModal,
  ConfigurationDrawer,
  NotificationCenter,
  EmptyState,
} from './AnalyticsUI'

export function PageContainer({ children }: { children: ReactNode }) {
  return <div className="space-y-5">{children}</div>
}

export function ContentSection({
  title,
  description,
  actions,
  children,
}: {
  title: string
  description?: string
  actions?: ReactNode
  children: ReactNode
}) {
  return (
    <section className={`${AQIVO_SURFACE.card} p-4 space-y-3`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-[#172033] dark:text-white">{title}</h2>
          {description && <p className="text-[11px] text-[#718096] dark:text-slate-400">{description}</p>}
        </div>
        {actions && <div className="flex items-center gap-2">{actions}</div>}
      </div>
      {children}
    </section>
  )
}

export function ResponsiveGrid({
  cols = 4,
  children,
}: {
  cols?: 2 | 3 | 4
  children: ReactNode
}) {
  const cls =
    cols === 2
      ? 'grid grid-cols-1 md:grid-cols-2 gap-4'
      : cols === 3
        ? 'grid grid-cols-1 md:grid-cols-3 gap-4'
        : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4'
  return <div className={cls}>{children}</div>
}

export function LoadingState({ label = 'Loading analytics data...' }: { label?: string }) {
  return (
    <div className={`${AQIVO_SURFACE.card} p-6 flex items-center justify-center gap-2 text-xs text-[#718096]`}>
      <span className="size-3.5 rounded-full border-2 border-[#0095D4] border-t-transparent animate-spin" />
      <span>{label}</span>
    </div>
  )
}

export function ErrorState({
  title = 'Unable to load data',
  message,
  onRetry,
}: {
  title?: string
  message?: string
  onRetry?: () => void
}) {
  return (
    <div className="rounded-lg border border-rose-200 dark:border-rose-500/30 bg-white dark:bg-[#101A2B] p-5 text-xs space-y-2">
      <p className="font-semibold text-rose-600 dark:text-rose-400">{title}</p>
      {message && <p className="text-[#718096] dark:text-slate-400">{message}</p>}
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="rounded-md bg-[#0095D4] text-white px-3 py-1.5 font-medium"
        >
          Retry
        </button>
      )}
    </div>
  )
}

export function PermissionDeniedState({
  resource = 'this resource',
}: {
  resource?: string
}) {
  return (
    <div className={`${AQIVO_SURFACE.card} p-6 text-center space-y-2`}>
      <ShieldExclamationIcon className="mx-auto size-7 text-amber-500" />
      <p className="text-sm font-semibold text-[#172033] dark:text-white">Permission Required</p>
      <p className="text-xs text-[#718096]">Your current role does not have access to {resource}.</p>
    </div>
  )
}

export function UnauthorizedState({ onLogin }: { onLogin?: () => void }) {
  return (
    <div className={`${AQIVO_SURFACE.card} p-6 text-center space-y-2`}>
      <LockClosedIcon className="mx-auto size-7 text-[#0095D4]" />
      <p className="text-sm font-semibold text-[#172033] dark:text-white">Authentication Required</p>
      <p className="text-xs text-[#718096]">Please sign in to access this Aqivo Analytics workspace.</p>
      {onLogin && (
        <button
          type="button"
          onClick={onLogin}
          className="rounded-md bg-[#0095D4] text-white px-4 py-1.5 text-xs font-medium"
        >
          Sign In
        </button>
      )}
    </div>
  )
}

export function CurrencyDisplay({
  amount,
  currency = 'KES',
}: {
  amount: number
  currency?: string
}) {
  const formatted = new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency,
    maximumFractionDigits: 2,
  }).format(amount)
  return <span className="tabular-nums font-medium">{formatted}</span>
}

export function PercentageDisplay({ value }: { value: number }) {
  const color = value > 0 ? 'text-emerald-600 dark:text-emerald-400' : value < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-[#718096]'
  return (
    <span className={`tabular-nums font-medium ${color}`}>
      {value > 0 ? '+' : ''}
      {value.toFixed(1)}%
    </span>
  )
}

export function VarianceIndicator({
  actual,
  planned,
}: {
  actual: number
  planned: number
}) {
  const diff = actual - planned
  const pct = planned !== 0 ? (diff / planned) * 100 : 0
  return (
    <span className="inline-flex items-center gap-1 text-xs tabular-nums">
      <span>{diff >= 0 ? `+${diff.toFixed(2)}` : diff.toFixed(2)}</span>
      <PercentageDisplay value={pct} />
    </span>
  )
}

export function SearchInput({
  value,
  onChange,
  placeholder = 'Search...',
}: {
  value: string
  onChange: (val: string) => void
  placeholder?: string
}) {
  return (
    <div className="relative flex items-center">
      <MagnifyingGlassIcon className="pointer-events-none absolute left-2.5 size-3.5 text-[#718096]" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] pl-8 pr-3 py-1.5 text-xs outline-none focus:border-[#0095D4]"
      />
    </div>
  )
}

export function Pagination({
  page,
  totalPages,
  onPageChange,
}: {
  page: number
  totalPages: number
  onPageChange: (next: number) => void
}) {
  return (
    <div className="flex items-center justify-between text-xs text-[#718096]">
      <span>
        Page {page} of {Math.max(1, totalPages)}
      </span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="rounded border border-[#E7ECF2] dark:border-white/10 px-2.5 py-1 disabled:opacity-40"
        >
          Prev
        </button>
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          className="rounded border border-[#E7ECF2] dark:border-white/10 px-2.5 py-1 disabled:opacity-40"
        >
          Next
        </button>
      </div>
    </div>
  )
}
