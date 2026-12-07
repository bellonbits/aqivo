interface AnalyticsCardProps {
  variant: 'bar' | 'area'
  title: string
  subtitle?: string
}

export function AnalyticsCard({ variant, title, subtitle }: AnalyticsCardProps) {
  if (variant === 'bar') {
    return (
      <div className="size-full rounded-2xl bg-white/95 backdrop-blur-md p-3.5 shadow-[0_14px_34px_rgba(15,23,42,0.14)] border border-white/80 flex flex-col justify-between text-[#0f172a]">
        <div>
          <p className="text-[10px] font-bold leading-tight text-slate-900">{title}</p>
          {subtitle && <p className="text-[9px] text-slate-400 mt-0.5">{subtitle}</p>}
        </div>
        <div className="flex items-end gap-1.5 h-20 pt-2">
          {[36, 54, 44, 76, 62, 94].map((h, idx) => (
            <div
              key={idx}
              className="flex-1 rounded-t-sm bg-[#0a74cc]"
              style={{ height: `${h}%`, opacity: 0.4 + idx * 0.11 }}
            />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="size-full rounded-2xl bg-white/95 backdrop-blur-md p-4 shadow-[0_14px_34px_rgba(15,23,42,0.14)] border border-white/80 flex flex-col justify-between text-[#0f172a]">
      <div>
        <p className="text-[11px] font-bold leading-snug text-slate-900">{title}</p>
        {subtitle && <p className="text-[9px] text-slate-400 mt-0.5">{subtitle}</p>}
      </div>
      <svg viewBox="0 0 140 52" className="w-full h-14 overflow-visible" aria-hidden="true">
        <defs>
          <linearGradient id="aqivoAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0a74cc" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#0a74cc" stopOpacity="0.0" />
          </linearGradient>
        </defs>
        <path
          d="M0 44 C22 42, 34 26, 55 30 C76 34, 92 14, 114 16 C126 17, 134 8, 140 4 L140 52 L0 52 Z"
          fill="url(#aqivoAreaGrad)"
        />
        <path
          d="M0 44 C22 42, 34 26, 55 30 C76 34, 92 14, 114 16 C126 17, 134 8, 140 4"
          fill="none"
          stroke="#0a74cc"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
      </svg>
    </div>
  )
}
