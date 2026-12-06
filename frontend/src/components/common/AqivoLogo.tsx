import { cn } from '@/lib/cn'
import { brand } from '@/config/brand'

export interface AqivoLogoProps {
  variant?: 'full' | 'mark' | 'wordmark'
  theme?: 'light' | 'dark'
  size?: 'sm' | 'md' | 'lg' | 'xl'
  className?: string
  showDomain?: boolean
}

export function AqivoLogo({
  variant = 'full',
  theme = 'light',
  size = 'md',
  className,
  showDomain = false,
}: AqivoLogoProps) {
  const markHeights = {
    sm: 'h-6 w-auto',
    md: 'h-8 w-auto',
    lg: 'h-10 w-auto',
    xl: 'h-12 w-auto',
  }

  const textSizes = {
    sm: 'text-base',
    md: 'text-xl',
    lg: 'text-2xl',
    xl: 'text-3xl',
  }

  const isDark = theme === 'dark'
  const markSrc = isDark ? brand.assets.markWhite : brand.assets.mark

  if (variant === 'mark') {
    return (
      <img
        src={markSrc}
        alt={brand.name}
        className={cn('inline-block object-contain select-none', markHeights[size], className)}
      />
    )
  }

  if (variant === 'full') {
    return (
      <span className={cn('inline-flex items-center gap-2.5 select-none shrink-0 whitespace-nowrap', className)}>
        <img
          src={markSrc}
          alt={brand.name}
          className={cn('inline-block object-contain select-none shrink-0', markHeights[size])}
        />
        <span className={cn('font-bold tracking-tight shrink-0 whitespace-nowrap', textSizes[size])}>
          <span className={isDark ? 'text-white' : 'text-[#0f172a]'}>Aqivo</span>
          {showDomain && (
            <span className={cn('font-extrabold text-[0.85em]', isDark ? 'text-[#d2ff3a]' : 'text-[#0a74cc]')}>
              .shop
            </span>
          )}
        </span>
      </span>
    )
  }

  // Variant === 'wordmark'
  return (
    <span className={cn('inline-flex items-center gap-1.5 font-bold tracking-tight select-none', textSizes[size], className)}>
      <span className={isDark ? 'text-white' : 'text-[#0f172a]'}>Aqivo</span>
      {showDomain && (
        <span className={cn('font-extrabold text-[0.85em]', isDark ? 'text-[#d2ff3a]' : 'text-[#0a74cc]')}>
          .shop
        </span>
      )}
    </span>
  )
}
