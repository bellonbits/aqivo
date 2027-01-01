import { ExclamationTriangleIcon } from '@heroicons/react/24/outline'
import { StatusIndicator } from '@/components/analytics/AnalyticsUI'

export function UnavailableMethodNotice({
  title,
  description,
  requiredContract,
}: {
  title: string
  description: string
  requiredContract?: string
}) {
  return (
    <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-2">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <ExclamationTriangleIcon className="size-4 text-amber-500 shrink-0" />
          <h3 className="text-xs font-semibold text-[#172033] dark:text-white">{title}</h3>
        </div>
        <StatusIndicator status="warning" label="Awaiting Backend Engine" />
      </div>
      <p className="text-xs text-[#718096] leading-relaxed">{description}</p>
      {requiredContract && (
        <p className="text-[11px] font-mono text-[#0095D4]">{requiredContract}</p>
      )}
    </div>
  )
}
