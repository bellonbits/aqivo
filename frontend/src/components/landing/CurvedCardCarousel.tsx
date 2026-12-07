import { useEffect, useMemo, useRef, useState } from 'react'
import { motion, useMotionValue, useReducedMotion, useTransform } from 'framer-motion'
import { createTimeline, stagger } from 'animejs'
import {
  PlusIcon,
  SparklesIcon,
  BuildingOffice2Icon,
  ShoppingBagIcon,
  CpuChipIcon,
  StarIcon,
} from '@heroicons/react/24/outline'
import { StarIcon as StarSolidIcon } from '@heroicons/react/24/solid'
import { FloatingCard, type CylindricalSlot } from './FloatingCard'
import { AnalyticsCard } from './AnalyticsCard'
import { ProfileCard } from './ProfileCard'
import { StatsCard } from './StatsCard'
import { FloatingIcon } from './FloatingIcon'

interface CarouselItem {
  id: string
  widthClass?: string
  render: () => React.ReactNode
}

const CAROUSEL_ITEMS: CarouselItem[] = [
  {
    id: 'bar-analytics',
    widthClass: 'w-[148px] sm:w-[158px]',
    render: () => (
      <AnalyticsCard
        variant="bar"
        title="Intelligence in Every Decision"
        subtitle="Weekly throughput"
      />
    ),
  },
  {
    id: 'unitflow-product',
    widthClass: 'w-[156px] sm:w-[166px]',
    render: () => (
      <StatsCard
        tone="light"
        eyebrow="Aqivo Product"
        title="Unitflow"
        subtitle="Property Management"
        icon={
          <span className="grid size-7 place-items-center rounded-xl bg-[#0a74cc] text-white">
            <BuildingOffice2Icon className="size-4" />
          </span>
        }
        rows={[
          { label: 'Occupancy', value: '96.4%', accent: 'text-emerald-600' },
          { label: 'Portfolios', value: 'Active', accent: 'text-[#0a74cc]' },
        ]}
      />
    ),
  },
  {
    id: 'financial-balance',
    widthClass: 'w-[152px] sm:w-[164px]',
    render: () => (
      <StatsCard
        tone="light"
        eyebrow="Revenue Growth"
        metric="$4,900"
        rows={[
          { label: 'Margin', value: '+24%', accent: 'text-emerald-600' },
          { label: 'Automation', value: '98.4%', accent: 'text-[#0a74cc]' },
        ]}
      />
    ),
  },
  {
    id: 'client-profile',
    widthClass: 'w-[152px] sm:w-[164px]',
    render: () => (
      <ProfileCard
        imageSrc="/img/portrait-smile-sm.webp"
        alt="Aqivo client leader"
        leftLabel="Revenue"
        leftValue="$2,670"
        rightLabel="Saved"
        rightValue="$1,200"
      />
    ),
  },
  {
    id: 'area-analytics',
    widthClass: 'w-[164px] sm:w-[176px]',
    render: () => (
      <AnalyticsCard
        variant="area"
        title="Intelligence in Every Decision"
        subtitle="Real-time forecasting"
      />
    ),
  },
  {
    id: 'expertise-center',
    widthClass: 'w-[170px] sm:w-[184px]',
    render: () => (
      <div className="size-full rounded-2xl bg-[#090d12]/95 backdrop-blur-md p-4 shadow-[0_18px_40px_rgba(0,0,0,0.28)] border border-white/15 flex flex-col justify-between text-white">
        <p className="text-[12px] font-medium leading-snug text-white/95">
          Expertise{' '}
          <span className="inline-flex size-3.5 items-center justify-center rounded-full bg-[#d2ff3a] text-[#090d12] align-middle mx-0.5">
            <span className="size-1.5 rounded-full bg-[#090d12]" />
          </span>{' '}
          that Combines Strategy, Data, and Artificial Intelligence
        </p>
        <div className="flex items-center justify-between text-[10px] text-white/55 font-mono">
          <span>AQIVO CORE</span>
          <span className="text-[#d2ff3a]">ACTIVE</span>
        </div>
      </div>
    ),
  },
  {
    id: 'data-training',
    widthClass: 'w-[156px] sm:w-[166px]',
    render: () => (
      <div className="size-full rounded-2xl bg-[#1a8ae8]/90 backdrop-blur-md p-4 shadow-[0_14px_34px_rgba(10,116,204,0.28)] border border-white/35 flex flex-col items-center justify-center text-center text-white">
        <div className="grid size-9 place-items-center rounded-full bg-white text-[#0a74cc] shadow-sm mb-3">
          <PlusIcon className="size-4 stroke-[2.5]" />
        </div>
        <p className="text-xs font-bold">Data training</p>
        <p className="text-[10px] text-white/85 mt-0.5">Upload your content</p>
      </div>
    ),
  },
  {
    id: 'signals-520k',
    widthClass: 'w-[152px] sm:w-[164px]',
    render: () => (
      <StatsCard
        tone="light"
        eyebrow="Data Points"
        metric="520k+"
        tags={['Strategy', 'AI', 'Cloud']}
        subtitle="Signals processed"
      />
    ),
  },
  {
    id: 'rating-card',
    widthClass: 'w-[152px] sm:w-[162px]',
    render: () => (
      <div className="size-full rounded-2xl bg-white/95 backdrop-blur-md p-3.5 shadow-[0_14px_34px_rgba(15,23,42,0.14)] border border-white/80 flex flex-col justify-between text-[#0f172a]">
        <div className="flex items-center gap-0.5 text-[#facc15]">
          {Array.from({ length: 5 }).map((_, idx) => (
            <StarSolidIcon key={idx} className="size-3.5" />
          ))}
        </div>
        <div>
          <p className="text-2xl font-extrabold tracking-tight text-slate-900">4.9/5</p>
          <p className="text-[10px] text-slate-500 mt-0.5">4,900+ client reviews</p>
        </div>
      </div>
    ),
  },
  {
    id: 'aqivo-store',
    widthClass: 'w-[150px] sm:w-[160px]',
    render: () => (
      <StatsCard
        tone="lime"
        eyebrow="Commerce"
        title="Aqivo Store"
        subtitle="Online Storefronts"
        icon={
          <span className="grid size-7 place-items-center rounded-xl bg-[#0f172a] text-white">
            <ShoppingBagIcon className="size-4" />
          </span>
        }
        rows={[{ label: 'Checkout', value: 'M-Pesa STK', accent: 'text-[#0f172a]' }]}
      />
    ),
  },
  {
    id: 'roi-dark',
    widthClass: 'w-[146px] sm:w-[156px]',
    render: () => (
      <StatsCard
        tone="dark"
        eyebrow="Efficiency"
        metric="49%"
        subtitle="Faster delivery"
        footer="ROI"
        icon={<span className="size-2.5 rounded-full bg-[#d2ff3a] inline-block" />}
      />
    ),
  },
]

type Breakpoint = 'mobile' | 'tablet' | 'desktop'

function getBreakpoint(width: number): Breakpoint {
  if (width < 640) return 'mobile'
  if (width < 1024) return 'tablet'
  return 'desktop'
}

function computeCylindricalSlot(
  distance: number,
  bp: Breakpoint
): CylindricalSlot & { visible: boolean } {
  const maxVisible = bp === 'mobile' ? 1 : bp === 'tablet' ? 3 : 5
  const absD = Math.abs(distance)
  if (absD > maxVisible) {
    return {
      x: distance * (bp === 'mobile' ? 160 : 220),
      y: 20,
      z: -420,
      rotateY: distance > 0 ? 78 : -78,
      scale: 0.68,
      opacity: 0,
      zIndex: 1,
      distance,
      visible: false,
    }
  }

  const radius = bp === 'mobile' ? 245 : bp === 'tablet' ? 600 : 860
  const angleStep = bp === 'mobile' ? 28 : bp === 'tablet' ? 17 : 14.2
  const thetaDeg = distance * angleStep
  const thetaRad = (thetaDeg * Math.PI) / 180

  // True 3D convex cylinder front arc:
  // Center card (d=0) sits forward facing straight ahead (rotateY=0deg).
  // Outer cards curve smoothly backward (-Z) and rotate progressively outward.
  const zOffset = bp === 'mobile' ? 28 : 50
  const x = Math.sin(thetaRad) * radius
  const z = (Math.cos(thetaRad) - 1) * radius + zOffset
  const y = Math.pow(absD, 1.5) * (bp === 'mobile' ? 6 : 3) - 4
  const scale =
    bp === 'mobile'
      ? absD === 0
        ? 0.92
        : 0.76
      : Math.max(0.78, 1.03 - absD * 0.048)
  const opacity =
    bp === 'mobile'
      ? absD === 0
        ? 1
        : 0.92
      : absD === maxVisible && bp === 'desktop'
        ? 0.85
        : 1 - absD * 0.04
  const zIndex = 50 - absD * 6

  return {
    x,
    y,
    z,
    rotateY: thetaDeg,
    scale,
    opacity,
    zIndex,
    distance,
    visible: true,
  }
}

export function CurvedCardCarousel() {
  const [centerIndex, setCenterIndex] = useState(5)
  const [paused, setPaused] = useState(false)
  const [bp, setBp] = useState<Breakpoint>(() =>
    typeof window !== 'undefined' ? getBreakpoint(window.innerWidth) : 'desktop'
  )
  const ambientScopeRef = useRef<HTMLDivElement>(null)
  const prefersReduced = useReducedMotion()

  // Subtle Framer Motion stage parallax with useMotionValue + useTransform
  const pointerX = useMotionValue(0)
  const stageRotateY = useTransform(pointerX, [-1, 1], [-2.5, 2.5])

  useEffect(() => {
    const onResize = () => setBp(getBreakpoint(window.innerWidth))
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  // Smooth carousel rotation (3.4s interval, 950ms spring transition)
  useEffect(() => {
    if (paused || prefersReduced) return
    const timer = window.setInterval(() => {
      setCenterIndex((prev) => (prev + 1) % CAROUSEL_ITEMS.length)
    }, 3400)
    return () => window.clearInterval(timer)
  }, [paused, prefersReduced])

  // Anime.js ambient decorative timeline (strictly separate from Framer Motion card nodes)
  useEffect(() => {
    if (prefersReduced || !ambientScopeRef.current) return

    const icons = ambientScopeRef.current.querySelectorAll('.anime-ambient-icon')
    const particles = ambientScopeRef.current.querySelectorAll('.anime-particle')

    const tl = createTimeline({
      loop: true,
      alternate: true,
      defaults: { ease: 'inOutSine' },
    })

    if (icons.length) {
      tl.add(
        icons,
        {
          translateY: [-8, 8],
          rotate: [-4, 4],
          opacity: [0.65, 1],
          duration: 3800,
          delay: stagger(280),
        },
        0
      )
    }

    if (particles.length) {
      tl.add(
        particles,
        {
          translateY: [-10, 10],
          scale: [0.85, 1.25],
          opacity: [0.3, 0.85],
          duration: 3200,
          delay: stagger(180),
        },
        0
      )
    }

    return () => {
      tl.revert()
    }
  }, [prefersReduced])

  const total = CAROUSEL_ITEMS.length
  const half = Math.floor(total / 2)

  const slots = useMemo(() => {
    return CAROUSEL_ITEMS.map((item, idx) => {
      let d = (idx - centerIndex + total + half) % total
      d = d - half
      return {
        item,
        idx,
        slot: computeCylindricalSlot(d, bp),
      }
    })
  }, [centerIndex, total, half, bp])

  const perspective = bp === 'mobile' ? '680px' : bp === 'tablet' ? '960px' : '1150px'

  return (
    <div
      ref={ambientScopeRef}
      className="relative mx-auto w-full max-w-[1440px] h-[205px] sm:h-[240px] flex items-center justify-center overflow-hidden"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => {
        setPaused(false)
        pointerX.set(0)
      }}
      onMouseMove={(e) => {
        if (prefersReduced) return
        const rect = e.currentTarget.getBoundingClientRect()
        const norm = ((e.clientX - rect.left) / rect.width) * 2 - 1
        pointerX.set(norm)
      }}
    >
      {/* Anime.js Decorative Ambient Icons & Glowing Particles */}
      <FloatingIcon className="hidden lg:grid absolute left-10 top-5 size-9 place-items-center rounded-full bg-white/15 backdrop-blur-md border border-white/25 text-white">
        <SparklesIcon className="size-4" />
      </FloatingIcon>
      <FloatingIcon className="hidden lg:grid absolute right-10 top-5 size-9 place-items-center rounded-full bg-white/15 backdrop-blur-md border border-white/25 text-[#d2ff3a]">
        <CpuChipIcon className="size-4" />
      </FloatingIcon>
      <FloatingIcon className="hidden md:grid absolute left-[18%] bottom-4 size-7 place-items-center rounded-full bg-white/15 backdrop-blur-md border border-white/20 text-[#d2ff3a]">
        <StarIcon className="size-3.5" />
      </FloatingIcon>

      <span className="anime-particle absolute left-[12%] top-12 size-1.5 rounded-full bg-white/70 pointer-events-none" />
      <span className="anime-particle absolute right-[15%] top-10 size-2 rounded-full bg-[#d2ff3a]/80 pointer-events-none" />
      <span className="anime-particle absolute right-[22%] bottom-6 size-1.5 rounded-full bg-white/60 pointer-events-none" />

      {/* 3D Cylindrical Carousel Stage */}
      <motion.div
        style={{
          perspective,
          perspectiveOrigin: '50% 42%',
          rotateY: prefersReduced ? 0 : stageRotateY,
          transformStyle: 'preserve-3d',
        }}
        className="relative flex size-full items-center justify-center"
      >
        {slots.map(({ item, idx, slot }) => (
          <FloatingCard
            key={item.id}
            index={idx}
            slot={slot}
            widthClass={item.widthClass}
            onSelect={() => setCenterIndex(idx)}
          >
            {item.render()}
          </FloatingCard>
        ))}
      </motion.div>
    </div>
  )
}
