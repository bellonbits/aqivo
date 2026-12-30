import { useState, type ReactNode } from 'react'
import { AlertTriangle, RefreshCw, Search, X } from 'lucide-react'

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string
  description?: string
  actions?: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200/80 dark:border-white/10">
      <div>
        <h1 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-white">{title}</h1>
        {description && <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

export function StatCard({
  label,
  value,
  hint,
  tone = 'neutral',
}: {
  label: string
  value: string | number
  hint?: string
  tone?: 'positive' | 'negative' | 'warning' | 'neutral'
}) {
  const hintCls =
    tone === 'positive'
      ? 'text-emerald-600 dark:text-emerald-400'
      : tone === 'negative'
        ? 'text-rose-600 dark:text-rose-400'
        : tone === 'warning'
          ? 'text-amber-600 dark:text-amber-400'
          : 'text-[#1d7afc] dark:text-[#60a5fa]'
  return (
    <div className="rounded-xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-4">
      <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{label}</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums text-slate-900 dark:text-white">{value}</p>
      {hint && <p className={`mt-1 text-[11px] font-medium ${hintCls}`}>{hint}</p>}
    </div>
  )
}

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  const s = status.toUpperCase()
  const cls =
    s.includes('APPROV') || s.includes('RESOLVED') || s.includes('CONNECTED') || s.includes('ACTIVE') || s.includes('MATCH') || s.includes('DISPATCHED') || s.includes('COMPLETED')
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30'
      : s.includes('REJECT') || s.includes('FAIL') || s.includes('ERROR') || s.includes('DISCREP') || s.includes('HIGH')
        ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30'
        : s.includes('PEND') || s.includes('AWAIT') || s.includes('ESCALAT') || s.includes('WARN')
          ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30'
          : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-white/10 dark:text-slate-300 dark:border-white/10'
  return (
    <span className={`inline-flex items-center rounded border px-2 py-0.5 text-[10px] font-semibold ${cls}`}>
      {label || status}
    </span>
  )
}

export function PriorityBadge({ priority }: { priority: string }) {
  const p = (priority || 'MEDIUM').toUpperCase()
  const cls =
    p === 'URGENT' || p === 'HIGH'
      ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30'
      : p === 'MEDIUM'
        ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30'
        : 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-white/10 dark:text-slate-300 dark:border-white/10'
  return <span className={`inline-flex items-center rounded border px-2 py-0.5 text-[10px] font-semibold ${cls}`}>{p}</span>
}

export function SearchInput({
  value,
  onChange,
  placeholder = 'Search...',
}: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
}) {
  return (
    <div className="relative">
      <Search className="size-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0B1220] pl-8 pr-3 py-1.5 text-xs outline-none focus:border-[#1d7afc]"
      />
    </div>
  )
}

export function FilterBar({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] px-3.5 py-2.5">
      {children}
    </div>
  )
}

export function DataTable({
  columns,
  rows,
  emptyTitle = 'No records found',
  emptyDescription,
  onRowClick,
}: {
  columns: { key: string; label: string; align?: 'left' | 'right' }[]
  rows: Record<string, ReactNode>[]
  emptyTitle?: string
  emptyDescription?: string
  onRowClick?: (index: number) => void
}) {
  if (!rows.length) return <EmptyState title={emptyTitle} description={emptyDescription} />
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e]">
      <table className="w-full text-left text-xs">
        <thead>
          <tr className="border-b border-slate-200/80 dark:border-white/10 bg-slate-50/80 dark:bg-white/5 text-[11px] font-medium text-slate-500">
            {columns.map((c) => (
              <th key={c.key} className={`px-3.5 py-2.5 ${c.align === 'right' ? 'text-right' : ''}`}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-white/5">
          {rows.map((r, idx) => (
            <tr
              key={idx}
              onClick={onRowClick ? () => onRowClick(idx) : undefined}
              className={`hover:bg-slate-50/80 dark:hover:bg-white/5 transition-colors ${onRowClick ? 'cursor-pointer' : ''}`}
            >
              {columns.map((c) => (
                <td key={c.key} className={`px-3.5 py-2.5 text-slate-800 dark:text-slate-200 ${c.align === 'right' ? 'text-right' : ''}`}>
                  {r[c.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string
  description?: string
  action?: ReactNode
}) {
  return (
    <div className="rounded-xl border border-dashed border-slate-200 dark:border-white/15 bg-white dark:bg-[#11192e] p-8 text-center">
      <p className="text-xs font-semibold text-slate-900 dark:text-white">{title}</p>
      {description && <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{description}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  )
}

export function LoadingSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-2.5 animate-pulse">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-10 rounded-xl bg-slate-200/70 dark:bg-white/5" />
      ))}
    </div>
  )
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50/70 dark:bg-rose-500/10 p-4 flex items-center justify-between gap-3 text-xs">
      <div className="flex items-center gap-2 text-rose-700 dark:text-rose-300">
        <AlertTriangle className="size-4 shrink-0" />
        <span>{message}</span>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1 rounded-lg border border-rose-300 dark:border-rose-500/40 px-2.5 py-1 font-medium text-rose-700 dark:text-rose-300"
        >
          <RefreshCw className="size-3.5" /> Retry
        </button>
      )}
    </div>
  )
}

export function ApprovalDrawer({
  open,
  title,
  subtitle,
  onClose,
  children,
}: {
  open: boolean
  title: string
  subtitle?: string
  onClose: () => void
  children: ReactNode
}) {
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/40 backdrop-blur-[1px]" onClick={onClose}>
      <div
        className="w-full max-w-lg h-full bg-white dark:bg-[#11192e] border-l border-slate-200 dark:border-white/10 p-5 flex flex-col gap-4 overflow-y-auto shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-white/10 pb-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{title}</h3>
            {subtitle && <p className="text-[11px] text-slate-500 mt-0.5">{subtitle}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close drawer" className="rounded p-1 text-slate-400 hover:text-slate-900 dark:hover:text-white">
            <X className="size-4" />
          </button>
        </div>
        <div className="flex-1 space-y-4">{children}</div>
      </div>
    </div>
  )
}

export function ConfirmActionModal({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  destructive = false,
  onConfirm,
  onCancel,
}: {
  open: boolean
  title: string
  description: string
  confirmLabel?: string
  destructive?: boolean
  onConfirm: (comment?: string) => void
  onCancel: () => void
}) {
  const [comment, setComment] = useState('')
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4" onClick={onCancel}>
      <div
        className="w-full max-w-sm rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-4 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{title}</h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{description}</p>
        </div>
        <input
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder="Optional reviewer note..."
          className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B1220] px-3 py-2 text-xs outline-none focus:border-[#1d7afc]"
        />
        <div className="flex justify-end gap-2 text-xs">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-slate-200 dark:border-white/10 px-3 py-1.5 font-medium text-slate-600 dark:text-slate-300"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onConfirm(comment)
              setComment('')
            }}
            className={`rounded-lg px-3 py-1.5 font-medium text-white ${
              destructive ? 'bg-rose-600 hover:bg-rose-700' : 'bg-[#1d7afc] hover:bg-[#1565d8]'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}

export function ActivityTimeline({
  items,
}: {
  items: { id: string; title: string; meta: string; status?: string }[]
}) {
  if (!items.length) return <EmptyState title="No recent activity" />
  return (
    <div className="space-y-2.5">
      {items.map((item) => (
        <div key={item.id} className="flex items-start justify-between gap-3 rounded-xl border border-slate-200/80 dark:border-white/10 bg-slate-50/60 dark:bg-white/5 px-3.5 py-2.5 text-xs">
          <div className="min-w-0">
            <p className="font-medium text-slate-900 dark:text-white truncate">{item.title}</p>
            <p className="text-[11px] text-slate-500 mt-0.5">{item.meta}</p>
          </div>
          {item.status && <StatusBadge status={item.status} />}
        </div>
      ))}
    </div>
  )
}
