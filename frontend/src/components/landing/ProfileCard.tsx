interface ProfileCardProps {
  imageSrc: string
  alt: string
  leftLabel: string
  leftValue: string
  rightLabel: string
  rightValue: string
}

export function ProfileCard({
  imageSrc,
  alt,
  leftLabel,
  leftValue,
  rightLabel,
  rightValue,
}: ProfileCardProps) {
  return (
    <div className="relative size-full overflow-hidden rounded-2xl shadow-[0_14px_34px_rgba(15,23,42,0.16)] border border-white/75 bg-slate-900">
      <img src={imageSrc} alt={alt} className="size-full object-cover" loading="eager" />
      <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
      <div className="absolute bottom-2.5 left-2.5 right-2.5 grid grid-cols-2 gap-1.5">
        <div className="rounded-lg bg-white/95 backdrop-blur-xs px-2 py-1 text-center">
          <span className="block text-[8px] font-medium text-slate-500">{leftLabel}</span>
          <span className="text-[10px] font-extrabold text-slate-900">{leftValue}</span>
        </div>
        <div className="rounded-lg bg-white/95 backdrop-blur-xs px-2 py-1 text-center">
          <span className="block text-[8px] font-medium text-slate-500">{rightLabel}</span>
          <span className="text-[10px] font-extrabold text-slate-900">{rightValue}</span>
        </div>
      </div>
    </div>
  )
}
