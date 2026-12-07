import type { ReactNode } from 'react'
import { motion, useReducedMotion } from 'framer-motion'

export interface CylindricalSlot {
  x: number
  y: number
  z: number
  rotateY: number
  scale: number
  opacity: number
  zIndex: number
  distance: number
}

interface FloatingCardProps {
  slot: CylindricalSlot
  index: number
  onSelect?: () => void
  widthClass?: string
  children: ReactNode
}

/**
 * 3D cylindrical slot wrapper managed by Framer Motion.
 * Outer motion.div handles cylindrical 3D transforms (x, y, z, rotateY, scale, opacity)
 * and center-outward staggered entrance + hover lift.
 * Inner motion.div handles subtle independent vertical floating.
 */
export function FloatingCard({
  slot,
  index,
  onSelect,
  widthClass = 'w-[156px] sm:w-[166px]',
  children,
}: FloatingCardProps) {
  const prefersReduced = useReducedMotion()
  const absD = Math.abs(slot.distance)
  const floatDuration = 3.2 + (index % 4) * 0.45
  const floatOffset = index % 2 === 0 ? -5 : 5

  return (
    <motion.div
      onClick={onSelect}
      initial={
        prefersReduced
          ? { opacity: 1, x: slot.x, y: slot.y, z: slot.z, rotateY: slot.rotateY, scale: slot.scale }
          : {
              opacity: 0,
              x: slot.x * 0.75,
              y: slot.y + 36,
              z: slot.z - 160,
              rotateY: slot.rotateY * 0.6,
              scale: slot.scale * 0.85,
            }
      }
      animate={{
        opacity: slot.opacity,
        x: slot.x,
        y: slot.y,
        z: slot.z,
        rotateY: slot.rotateY,
        scale: slot.scale,
        zIndex: slot.zIndex,
      }}
      whileHover={
        prefersReduced
          ? undefined
          : {
              z: slot.z + 32,
              scale: slot.scale * 1.06,
              zIndex: 80,
              transition: { duration: 0.35, ease: [0.22, 1, 0.36, 1] },
            }
      }
      transition={{
        type: 'spring',
        stiffness: 110,
        damping: 20,
        mass: 0.95,
        delay: absD * 0.09,
        opacity: { duration: 0.85, delay: absD * 0.09 },
      }}
      style={{
        transformStyle: 'preserve-3d',
        backfaceVisibility: 'hidden',
      }}
      className={`absolute h-[176px] ${widthClass} cursor-pointer select-none will-change-transform`}
    >
      <motion.div
        animate={
          prefersReduced
            ? undefined
            : {
                y: [0, floatOffset, 0],
              }
        }
        transition={{
          duration: floatDuration,
          repeat: Infinity,
          ease: 'easeInOut',
          delay: (index % 5) * 0.25,
        }}
        className="size-full"
      >
        {children}
      </motion.div>
    </motion.div>
  )
}
