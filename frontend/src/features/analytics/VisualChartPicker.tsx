import { useState } from 'react'
import {
  BarChart3,
  TrendingUp,
  PieChart,
  Activity,
  ScatterChart,
  Hash,
  GitBranch,
  Table2,
  MapPin,
  ChevronDown,
} from 'lucide-react'
import {
  CHART_GROUPS,
  CHART_REGISTRY,
  type ChartDefinition,
  type ChartGroup,
  type ChartTypeId,
  type FieldSelectionContext,
} from './chartRegistry'

const GROUP_ICONS: Record<ChartGroup, typeof BarChart3> = {
  Comparison: BarChart3,
  Trend: TrendingUp,
  'Part of Whole': PieChart,
  Distribution: Activity,
  Relationship: ScatterChart,
  'Single Value': Hash,
  'Process & Change': GitBranch,
  Tabular: Table2,
  Geographic: MapPin,
}

export function VisualChartPicker({
  value,
  onChange,
  onPromptFields,
  context,
}: {
  value: ChartTypeId
  onChange: (id: ChartTypeId) => void
  onPromptFields?: (def: ChartDefinition) => void
  context: FieldSelectionContext
}) {
  const [open, setOpen] = useState(false)
  const active = CHART_REGISTRY.find((c) => c.id === value) || CHART_REGISTRY[0]
  const ActiveIcon = GROUP_ICONS[active.group]

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="inline-flex items-center gap-2 rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-2.5 py-1 text-[11px] font-semibold text-[#172033] dark:text-white hover:border-[#0095D4]"
      >
        <ActiveIcon className="size-3.5 text-[#0095D4]" />
        <span>{active.name}</span>
        <ChevronDown className="size-3 text-[#718096]" />
      </button>

      {open && (
        <div className="absolute right-0 z-40 mt-1.5 w-[520px] max-w-[92vw] rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-3 shadow-xl space-y-3 max-h-[70vh] overflow-y-auto">
          <div className="flex items-center justify-between border-b border-[#E7ECF2] dark:border-white/10 pb-2">
            <span className="text-xs font-semibold text-[#172033] dark:text-white">Choose Visualization</span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-[11px] text-[#718096] hover:text-[#172033] dark:hover:text-white"
            >
              Close
            </button>
          </div>
          {CHART_GROUPS.map((grp) => {
            const items = CHART_REGISTRY.filter((c) => c.group === grp)
            const GrpIcon = GROUP_ICONS[grp]
            return (
              <div key={grp} className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#718096]">
                  <GrpIcon className="size-3 text-[#0095D4]" />
                  <span>{grp}</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  {items.map((item) => {
                    const elig = item.checkEligibility(context)
                    const selected = item.id === value
                    return (
                      <button
                        key={item.id}
                        type="button"
                        title={elig.reason || item.description}
                        onClick={() => {
                          if (elig.eligible) {
                            onChange(item.id)
                            setOpen(false)
                          } else if (onPromptFields) {
                            onPromptFields(item)
                            setOpen(false)
                          }
                        }}
                        className={`rounded-md border p-2 text-left transition ${
                          selected
                            ? 'border-[#0095D4] bg-[#0095D4]/10 text-[#0095D4]'
                            : elig.eligible
                              ? 'border-[#E7ECF2] dark:border-white/10 hover:border-[#0095D4]/50 text-[#172033] dark:text-white'
                              : 'border-dashed border-[#E7ECF2] dark:border-white/15 opacity-75 hover:opacity-100 hover:border-[#0095D4]/60 text-[#718096]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[11px] font-semibold truncate">{item.name}</span>
                          {!elig.eligible && (
                            <span className="text-[9px] rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 px-1 shrink-0">
                              + Fields
                            </span>
                          )}
                        </div>
                        <p className="text-[10px] text-[#718096] truncate mt-0.5">
                          {elig.eligible ? item.description : `${elig.reason} — click to pick`}
                        </p>
                      </button>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
