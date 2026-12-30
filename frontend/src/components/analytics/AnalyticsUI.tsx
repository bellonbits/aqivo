import { useState, type ReactNode } from 'react'
import { ExclamationTriangleIcon, ArrowPathIcon, XMarkIcon, BellIcon } from '@heroicons/react/24/outline'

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
    <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#E7ECF2] dark:border-white/10">
      <div>
        <h1 className="text-lg font-semibold tracking-tight text-[#172033] dark:text-white">{title}</h1>
        {description && (
          <p className="mt-0.5 text-xs text-[#718096] dark:text-slate-400">{description}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

export function MetricCard({
  label,
  value,
  comparison,
  status = 'neutral',
}: {
  label: string
  value: string | number
  comparison?: string
  status?: 'positive' | 'negative' | 'neutral'
}) {
  const badgeColor =
    status === 'positive'
      ? 'text-emerald-600 dark:text-emerald-400'
      : status === 'negative'
        ? 'text-rose-600 dark:text-rose-400'
        : 'text-[#0095D4] dark:text-[#02CCFE]'

  return (
    <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4">
      <p className="text-[11px] font-medium text-[#718096] dark:text-slate-400">{label}</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums text-[#172033] dark:text-white">
        {value}
      </p>
      {comparison && <p className={`mt-1 text-[11px] font-medium ${badgeColor}`}>{comparison}</p>}
    </div>
  )
}

export function ChartContainer({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string
  subtitle?: string
  actions?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-[#172033] dark:text-white">{title}</h2>
          {subtitle && <p className="text-[11px] text-[#718096] dark:text-slate-400">{subtitle}</p>}
        </div>
        {actions && <div className="flex items-center gap-2">{actions}</div>}
      </div>
      {children}
    </div>
  )
}

export function StatusIndicator({
  status,
  label,
}: {
  status: 'success' | 'warning' | 'failure' | 'neutral'
  label: string
}) {
  const styles = {
    success: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
    warning: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30',
    failure: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30',
    neutral: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-white/10 dark:text-slate-300 dark:border-white/10',
  }
  const dots = {
    success: 'bg-emerald-500',
    warning: 'bg-amber-500',
    failure: 'bg-rose-500',
    neutral: 'bg-slate-400',
  }
  return (
    <span className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[10px] font-semibold ${styles[status]}`}>
      <span className={`size-1.5 rounded-full ${dots[status]}`} />
      {label}
    </span>
  )
}

export function DataTable({
  columns,
  rows,
  emptyTitle = 'No records found',
  emptyDescription,
}: {
  columns: { key: string; label: string; align?: 'left' | 'right' }[]
  rows: Record<string, ReactNode>[]
  emptyTitle?: string
  emptyDescription?: string
}) {
  if (!rows.length) {
    return <EmptyState title={emptyTitle} description={emptyDescription} />
  }
  return (
    <div className="overflow-x-auto rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B]">
      <table className="w-full text-left text-xs">
        <thead>
          <tr className="border-b border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 text-[11px] font-medium text-[#718096]">
            {columns.map((c) => (
              <th key={c.key} className={`px-3.5 py-2.5 ${c.align === 'right' ? 'text-right' : ''}`}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#E7ECF2] dark:divide-white/5">
          {rows.map((r, idx) => (
            <tr key={idx} className="hover:bg-[#F7F9FC] dark:hover:bg-white/5 transition-colors">
              {columns.map((c) => (
                <td key={c.key} className={`px-3.5 py-2.5 text-[#172033] dark:text-slate-200 ${c.align === 'right' ? 'text-right' : ''}`}>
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
    <div className="rounded-lg border border-dashed border-[#E7ECF2] dark:border-white/15 bg-white dark:bg-[#101A2B] p-8 text-center">
      <p className="text-xs font-semibold text-[#172033] dark:text-white">{title}</p>
      {description && <p className="mt-1 text-[11px] text-[#718096] dark:text-slate-400">{description}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  )
}

export function LoadingState({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-2.5 animate-pulse">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-10 rounded-lg bg-slate-200/70 dark:bg-white/5" />
      ))}
    </div>
  )
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="rounded-lg border border-rose-200 dark:border-rose-500/30 bg-rose-50/70 dark:bg-rose-500/10 p-4 flex items-center justify-between gap-3 text-xs">
      <div className="flex items-center gap-2 text-rose-700 dark:text-rose-300">
        <ExclamationTriangleIcon className="size-4 shrink-0" />
        <span>{message}</span>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1 rounded border border-rose-300 dark:border-rose-500/40 px-2.5 py-1 font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-100"
        >
          <ArrowPathIcon className="size-3.5" />
          Retry
        </button>
      )}
    </div>
  )
}

export const AnalyticsPageHeader = PageHeader
export const GlobalFilterBar = FilterBar
export const ChartCard = ChartContainer
export const LoadingSkeleton = LoadingState

export type DateRangePreset = '7D' | '30D' | '90D' | '365D' | 'ALL'

export function DateRangePicker({
  value,
  onChange,
}: {
  value: DateRangePreset
  onChange: (next: DateRangePreset) => void
}) {
  return (
    <div className="inline-flex rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-0.5 text-[11px] font-medium">
      {(['7D', '30D', '90D', '365D', 'ALL'] as const).map((r) => (
        <button
          key={r}
          type="button"
          onClick={() => onChange(r)}
          className={`px-2.5 py-1 rounded transition-colors ${
            value === r
              ? 'bg-[#0095D4] text-white'
              : 'text-[#718096] hover:text-[#172033] dark:hover:text-white'
          }`}
        >
          {r === 'ALL' ? 'All' : r}
        </button>
      ))}
    </div>
  )
}

export const VIZ_TYPES = [
  'BAR',
  'HORIZONTAL_BAR',
  'LINE',
  'AREA',
  'PIE',
  'DONUT',
  'SCATTER',
  'BUBBLE',
  'TREEMAP',
  'FUNNEL',
  'WATERFALL',
  'HEATMAP',
  'TABLE',
  'PIVOT',
  'KPI',
] as const

export type VizType = (typeof VIZ_TYPES)[number]

export function VisualizationSelector({
  value,
  onChange,
}: {
  value: VizType
  onChange: (v: VizType) => void
}) {
  return (
    <select
      aria-label="Visualization type"
      value={value}
      onChange={(e) => onChange(e.target.value as VizType)}
      className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-2.5 py-1 text-[11px] font-medium outline-none focus:border-[#0095D4]"
    >
      {VIZ_TYPES.map((t) => (
        <option key={t} value={t}>
          {t.replace('_', ' ')}
        </option>
      ))}
    </select>
  )
}

export function ChartToolbar({
  vizType,
  onVizChange,
  onRefresh,
  onExportCsv,
  onToggleFullscreen,
  onConfigure,
}: {
  vizType?: VizType
  onVizChange?: (v: VizType) => void
  onRefresh?: () => void
  onExportCsv?: () => void
  onToggleFullscreen?: () => void
  onConfigure?: () => void
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
      {vizType && onVizChange && <VisualizationSelector value={vizType} onChange={onVizChange} />}
      {onRefresh && (
        <button
          type="button"
          onClick={onRefresh}
          className="rounded-md border border-[#E7ECF2] dark:border-white/10 px-2 py-1 text-[#718096] hover:text-[#172033] dark:hover:text-white"
        >
          Refresh
        </button>
      )}
      {onExportCsv && (
        <button
          type="button"
          onClick={onExportCsv}
          className="rounded-md border border-[#E7ECF2] dark:border-white/10 px-2 py-1 text-[#718096] hover:text-[#172033] dark:hover:text-white"
        >
          Export CSV
        </button>
      )}
      {onConfigure && (
        <button
          type="button"
          onClick={onConfigure}
          className="rounded-md border border-[#E7ECF2] dark:border-white/10 px-2 py-1 text-[#718096] hover:text-[#172033] dark:hover:text-white"
        >
          Configure
        </button>
      )}
      {onToggleFullscreen && (
        <button
          type="button"
          onClick={onToggleFullscreen}
          className="rounded-md border border-[#E7ECF2] dark:border-white/10 px-2 py-1 text-[#718096] hover:text-[#172033] dark:hover:text-white"
        >
          Fullscreen
        </button>
      )}
    </div>
  )
}

export function ExportMenu({
  onExportCsv,
  onPrintPdf,
}: {
  onExportCsv?: () => void
  onPrintPdf?: () => void
}) {
  return (
    <div className="inline-flex items-center gap-1.5">
      {onExportCsv && (
        <button
          type="button"
          onClick={onExportCsv}
          className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2.5 py-1.5 text-xs font-medium text-[#172033] dark:text-slate-200 hover:bg-[#F7F9FC] dark:hover:bg-white/5"
        >
          Export CSV
        </button>
      )}
      {onPrintPdf && (
        <button
          type="button"
          onClick={onPrintPdf}
          className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2.5 py-1.5 text-xs font-medium text-[#172033] dark:text-slate-200 hover:bg-[#F7F9FC] dark:hover:bg-white/5"
        >
          Print / PDF
        </button>
      )}
    </div>
  )
}

export function SaveDialog({
  open,
  title,
  placeholder = 'Name...',
  initialValue = '',
  onSave,
  onClose,
}: {
  open: boolean
  title: string
  placeholder?: string
  initialValue?: string
  onSave: (name: string) => void
  onClose: () => void
}) {
  const [val, setVal] = useState(initialValue)
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" onClick={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (val.trim()) onSave(val.trim())
        }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3 shadow-xl"
      >
        <h3 className="text-sm font-semibold text-[#172033] dark:text-white">{title}</h3>
        <input
          required
          autoFocus
          value={val}
          onChange={(e) => setVal(e.target.value)}
          placeholder={placeholder}
          className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-3 py-2 text-xs outline-none focus:border-[#0095D4]"
        />
        <div className="flex justify-end gap-2 text-xs">
          <button type="button" onClick={onClose} className="rounded-md border border-[#E7ECF2] dark:border-white/10 px-3 py-1.5 text-[#718096]">
            Cancel
          </button>
          <button type="submit" className="rounded-md bg-[#0095D4] text-white px-3 py-1.5 font-medium">
            Save
          </button>
        </div>
      </form>
    </div>
  )
}

export function ShareDialog({
  open,
  title,
  shareUrl,
  embedSnippet,
  onClose,
}: {
  open: boolean
  title: string
  shareUrl: string
  embedSnippet?: string
  onClose: () => void
}) {
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3 shadow-xl text-xs"
      >
        <h3 className="text-sm font-semibold text-[#172033] dark:text-white">{title}</h3>
        <div>
          <p className="text-[11px] font-medium text-[#718096] mb-1">Direct Workspace Link</p>
          <input
            readOnly
            value={shareUrl}
            onClick={(e) => (e.target as HTMLInputElement).select()}
            className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-3 py-2 font-mono text-[11px]"
          />
        </div>
        {embedSnippet && (
          <div>
            <p className="text-[11px] font-medium text-[#718096] mb-1">Signed Embed Iframe</p>
            <textarea
              readOnly
              rows={3}
              value={embedSnippet}
              className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] p-2 font-mono text-[11px]"
            />
          </div>
        )}
        <div className="flex justify-end">
          <button type="button" onClick={onClose} className="rounded-md bg-[#0095D4] text-white px-3 py-1.5 font-medium">
            Done
          </button>
        </div>
      </div>
    </div>
  )
}

export function FilterBar({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-3.5 py-2.5">
      {children}
    </div>
  )
}

export function ConfigurationDrawer({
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
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/35 backdrop-blur-[1px]" onClick={onClose}>
      <div
        className="w-full max-w-md h-full bg-white dark:bg-[#101A2B] border-l border-[#E7ECF2] dark:border-white/10 p-5 flex flex-col gap-4 overflow-y-auto shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#E7ECF2] dark:border-white/10 pb-3">
          <div>
            <h3 className="text-sm font-semibold text-[#172033] dark:text-white">{title}</h3>
            {subtitle && <p className="text-[11px] text-[#718096] mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="rounded p-1 text-[#718096] hover:bg-[#F7F9FC] dark:hover:bg-white/5"
          >
            <XMarkIcon className="size-4" />
          </button>
        </div>
        <div className="flex-1 space-y-4">{children}</div>
      </div>
    </div>
  )
}

export function ConfirmationModal({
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
  onConfirm: () => void
  onCancel: () => void
}) {
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" onClick={onCancel}>
      <div
        className="w-full max-w-sm rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-4 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div>
          <h3 className="text-sm font-semibold text-[#172033] dark:text-white">{title}</h3>
          <p className="mt-1 text-xs text-[#718096]">{description}</p>
        </div>
        <div className="flex justify-end gap-2 text-xs">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-md border border-[#E7ECF2] dark:border-white/10 px-3 py-1.5 font-medium text-[#718096] hover:text-[#172033] dark:hover:text-white"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`rounded-md px-3 py-1.5 font-medium text-white ${
              destructive ? 'bg-rose-600 hover:bg-rose-700' : 'bg-[#0095D4] hover:bg-[#007eb5]'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}

export function NotificationCenter({
  items,
}: {
  items: { id: string; title: string; detail: string; severity?: 'info' | 'warning' | 'error' }[]
}) {
  const [open, setOpen] = useState(false)
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="Notifications"
        className="relative rounded-md border border-[#E7ECF2] dark:border-white/10 p-1.5 text-[#718096] hover:text-[#172033] dark:hover:text-white"
      >
        <BellIcon className="size-4" />
        {items.length > 0 && (
          <span className="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-[#00BFFF]" />
        )}
      </button>
      {open && (
        <div className="absolute right-0 mt-2 w-80 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-3 shadow-lg z-40 space-y-2">
          <div className="flex items-center justify-between border-b border-[#E7ECF2] dark:border-white/10 pb-2">
            <span className="text-xs font-semibold text-[#172033] dark:text-white">Activity &amp; Alerts</span>
            <button type="button" onClick={() => setOpen(false)} className="text-[11px] text-[#718096]">
              Close
            </button>
          </div>
          {items.length === 0 ? (
            <p className="py-4 text-center text-[11px] text-[#718096]">All systems nominal.</p>
          ) : (
            <div className="max-h-64 overflow-y-auto space-y-1.5">
              {items.map((n) => (
                <div
                  key={n.id}
                  className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 p-2.5 text-[11px]"
                >
                  <p className="font-semibold text-[#172033] dark:text-white">{n.title}</p>
                  <p className="text-[#718096] mt-0.5">{n.detail}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
