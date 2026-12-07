import type { ReactNode } from 'react'

interface FloatingIconProps {
  children: ReactNode
  className?: string
}

/**
 * Decorative ambient badge element targeted by Anime.js timelines.
 * Kept separate from Framer Motion transform elements to avoid animation conflicts.
 */
export function FloatingIcon({ children, className = '' }: FloatingIconProps) {
  return (
    <div
      className={`anime-ambient-icon pointer-events-none select-none ${className}`}
      aria-hidden="true"
    >
      {children}
    </div>
  )
}
