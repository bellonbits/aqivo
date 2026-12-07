import type { ReactNode } from 'react'

interface StatsCardProps {
  tone?: 'light' | 'dark' | 'blue' | 'lime'
  eyebrow?: string
  metric?: string
  title?: string
  subtitle?: string
  rows?: { label: string; value: string; accent?: string }[]
  tags?: string[]
  icon?: ReactNode
  footer?: string
}

export function StatsCard({
  tone = 'light',
  eyebrow,
  metric,
  title,
  subtitle,
  rows,
  tags,
  icon,
  footer,
}: StatsCardProps) {
  const surface =
    tone === 'dark'
      ? 'bg-[#0b1016]/95 text-white border-white/15'
      : tone === 'blue'
      ? 'bg-[#1a8ae8]/90 backdrop-blur-md text-white border-white/35'
      : tone === 'lime'
      ? 'bg-[#d2ff3a] text-[#0f172a] border-white/60'
      : 'bg-white/95 backdrop-blur-md text-[#0f172a] border-white/80'

  return (
    <div
      className={`size-full rounded-2xl p-3.5 shadow-[0_14px_34px_rgba(15,23,42,0.14)] border flex flex-col justify-between ${surface}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          {eyebrow && (
            <span
              className={`block text-[9px] font-bold uppercase tracking-wider ${
                tone === 'dark'
                  ? 'text-white/55'
                  : tone === 'blue'
                  ? 'text-white/80'
                  : 'text-slate-400'
              }`}
            >
              {eyebrow}
            </span>
          )}
          {metric && <p className="text-2xl font-extrabold tracking-tight mt-0.5">{metric}</p>}
          {title && <p className="text-[11px] font-bold leading-snug mt-0.5">{title}</p>}
        </div>
        {icon && <div className="shrink-0">{icon}</div>}
      </div>

      {tags && (
        <div className="flex flex-wrap gap-1 my-1">
          {tags.map((t) => (
            <span
              key={t}
              className={`rounded-md px-1.5 py-0.5 text-[8px] font-semibold ${
                tone === 'dark' ? 'bg-white/10 text-white/85' : 'bg-slate-100 text-slate-600'
              }`}
            >
              {t}
            </span>
          ))}
        </div>
      )}

      {rows && (
        <div className="space-y-1">
          {rows.map((r) => (
            <div
              key={r.label}
              className={`flex items-center justify-between rounded-lg px-2 py-1 text-[10px] ${
                tone === 'dark' ? 'bg-white/10' : 'bg-slate-50'
              }`}
            >
              <span className={tone === 'dark' ? 'text-white/70' : 'text-slate-500'}>{r.label}</span>
              <span className={`font-bold ${r.accent ?? ''}`}>{r.value}</span>
            </div>
          ))}
        </div>
      )}

      {(subtitle || footer) && (
        <div className="flex items-center justify-between text-[10px]">
          {subtitle && (
            <span
              className={
                tone === 'dark'
                  ? 'text-white/70'
                  : tone === 'blue'
                  ? 'text-white/85'
                  : 'text-slate-500'
              }
            >
              {subtitle}
            </span>
          )}
          {footer && <span className="font-mono text-[9px] opacity-60">{footer}</span>}
        </div>
      )}
    </div>
  )
}
