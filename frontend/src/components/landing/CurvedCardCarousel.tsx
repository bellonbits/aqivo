import { useRef, useState } from 'react'
import { useAnimationFrame } from 'framer-motion'
import { PlusIcon } from '@heroicons/react/24/outline'

interface CardDef {
  id: string
  render: () => React.ReactNode
}

const CARDS: CardDef[] = [
  {
    id: 'growth-preview',
    render: () => (
      <div className="relative size-full overflow-hidden rounded-2xl shadow-xl border border-white/60 bg-emerald-950">
        <img
          src="/img/retail-1.webp"
          alt="Storefront analytics"
          className="size-full object-cover"
        />
        <div className="absolute inset-0 bg-black/35" />
        <div className="absolute bottom-2.5 left-2.5 right-2.5 rounded-lg bg-white/95 px-2.5 py-1.5 text-[#0f172a]">
          <p className="text-[9px] font-bold uppercase tracking-wider text-emerald-700">Live Store</p>
          <p className="text-[11px] font-extrabold">+42% Orders</p>
        </div>
      </div>
    ),
  },
  {
    id: 'bar-chart',
    render: () => (
      <div className="size-full rounded-2xl bg-white p-3.5 shadow-xl border border-white/60 flex flex-col justify-between text-[#0f172a]">
        <p className="text-[10px] font-bold leading-tight text-slate-800">
          Intelligence in Every Decision
        </p>
        <div className="flex items-end gap-1.5 h-20 pt-2">
          {[35, 55, 45, 75, 60, 92].map((h, idx) => (
            <div
              key={idx}
              className="flex-1 rounded-t-sm bg-[#2d96ec]"
              style={{ height: `${h}%`, opacity: 0.45 + idx * 0.1 }}
            />
          ))}
        </div>
      </div>
    ),
  },
  {
    id: 'balance',
    render: () => (
      <div className="size-full rounded-2xl bg-white p-3.5 shadow-xl border border-white/60 flex flex-col justify-between text-[#0f172a]">
        <div>
          <span className="text-[9px] font-semibold uppercase tracking-wider text-slate-400">Balance</span>
          <p className="text-lg font-extrabold text-slate-900 mt-0.5">$4,900</p>
          <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
            <div className="h-full w-3/4 rounded-full bg-[#2d96ec]" />
          </div>
        </div>
        <div className="space-y-1">
          <div className="flex items-center justify-between rounded-lg bg-slate-50 px-2 py-1 text-[10px]">
            <span className="font-medium text-slate-500">Revenue</span>
            <span className="font-bold text-emerald-600">+24%</span>
          </div>
          <div className="flex items-center justify-between rounded-lg bg-slate-50 px-2 py-1 text-[10px]">
            <span className="font-medium text-slate-500">Automation</span>
            <span className="font-bold text-[#0a74cc]">98.4%</span>
          </div>
        </div>
      </div>
    ),
  },
  {
    id: 'portrait',
    render: () => (
      <div className="relative size-full overflow-hidden rounded-2xl shadow-xl border border-white/60 bg-slate-900">
        <img
          src="/img/portrait-smile-sm.webp"
          alt="Client partner"
          className="size-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
        <div className="absolute bottom-2.5 left-2.5 right-2.5 grid grid-cols-2 gap-1.5">
          <div className="rounded-lg bg-white/95 px-2 py-1 text-center">
            <span className="block text-[8px] text-slate-500">Income</span>
            <span className="text-[10px] font-extrabold text-slate-900">$2,670</span>
          </div>
          <div className="rounded-lg bg-white/95 px-2 py-1 text-center">
            <span className="block text-[8px] text-slate-500">Saved</span>
            <span className="text-[10px] font-extrabold text-slate-900">$1,200</span>
          </div>
        </div>
      </div>
    ),
  },
  {
    id: 'area-chart',
    render: () => (
      <div className="size-full rounded-2xl bg-white p-4 shadow-xl border border-white/60 flex flex-col justify-between text-[#0f172a]">
        <p className="text-[11px] font-bold leading-snug text-slate-900">
          Intelligence in Every Decision
        </p>
        <svg viewBox="0 0 140 52" className="w-full h-14 overflow-visible">
          <defs>
            <linearGradient id="skyAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1e88e5" stopOpacity="0.35" />
              <stop offset="100%" stopColor="#1e88e5" stopOpacity="0.0" />
            </linearGradient>
          </defs>
          <path
            d="M0 44 C22 42, 34 26, 55 30 C76 34, 92 14, 114 16 C126 17, 134 8, 140 4 L140 52 L0 52 Z"
            fill="url(#skyAreaGrad)"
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
    ),
  },
  {
    id: 'expertise',
    render: () => (
      <div className="size-full rounded-2xl bg-[#090d12] p-4 shadow-xl border border-white/15 flex flex-col justify-between text-white">
        <p className="text-[12px] font-medium leading-snug text-white/95">
          Expertise{' '}
          <span className="inline-flex size-3.5 items-center justify-center rounded-full bg-[#d2ff3a] text-[#090d12] align-middle mx-0.5">
            <span className="size-1.5 rounded-full bg-[#090d12]" />
          </span>{' '}
          that Combines Strategy, Data, and Artificial Intelligence
        </p>
        <div className="flex items-center justify-between text-[10px] text-white/50 font-mono">
          <span>AQIVO CORE</span>
          <span>v2.4</span>
        </div>
      </div>
    ),
  },
  {
    id: 'data-training',
    render: () => (
      <div className="size-full rounded-2xl bg-[#1a8ae8]/90 backdrop-blur-md p-4 shadow-xl border border-white/35 flex flex-col items-center justify-center text-center text-white">
        <div className="grid size-8 place-items-center rounded-full bg-white text-[#0a74cc] shadow-sm mb-3">
          <PlusIcon className="size-4 stroke-[2.5]" />
        </div>
        <p className="text-xs font-bold">Data training</p>
        <p className="text-[10px] text-white/80 mt-0.5">Upload your content</p>
      </div>
    ),
  },
  {
    id: 'signals',
    render: () => (
      <div className="size-full rounded-2xl bg-white p-4 shadow-xl border border-white/60 flex flex-col justify-between text-[#0f172a]">
        <div className="flex flex-wrap gap-1">
          <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[8px] font-semibold text-slate-600">Strategy</span>
          <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[8px] font-semibold text-slate-600">AI</span>
          <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[8px] font-semibold text-slate-600">Cloud</span>
        </div>
        <div>
          <span className="text-[9px] text-slate-400">Data Points</span>
          <p className="text-2xl font-extrabold tracking-tight text-slate-900">520k+</p>
        </div>
      </div>
    ),
  },
  {
    id: 'roi',
    render: () => (
      <div className="size-full rounded-2xl bg-[#0b1016] p-4 shadow-xl border border-white/15 flex flex-col justify-between text-white">
        <div className="flex items-center justify-between">
          <span className="size-2 rounded-full bg-[#d2ff3a]" />
          <span className="text-[9px] font-mono text-white/50">ROI</span>
        </div>
        <div>
          <p className="text-2xl font-extrabold text-white">49%</p>
          <p className="text-[10px] text-white/65 mt-0.5">Faster delivery</p>
        </div>
      </div>
    ),
  },
  {
    id: 'scale',
    render: () => (
      <div className="size-full rounded-2xl bg-white p-4 shadow-xl border border-white/60 flex flex-col justify-between text-[#0f172a]">
        <span className="inline-flex w-fit rounded-full bg-[#d2ff3a] px-2 py-0.5 text-[9px] font-bold text-[#0f172a]">
          GLOBAL
        </span>
        <div>
          <p className="text-2xl font-extrabold text-slate-900">20+</p>
          <p className="text-[10px] text-slate-500 mt-0.5">Continents & Markets</p>
        </div>
      </div>
    ),
  },
]

export function CurvedCardCarousel() {
  const cardRefs = useRef<(HTMLDivElement | null)[]>([])
  const phaseRef = useRef(0)
  const [paused, setPaused] = useState(false)

  // Continuous smooth 3D concave arc rotation matching the cylindrical perspective curve
  useAnimationFrame((_, delta) => {
    if (!paused) {
      phaseRef.current = (phaseRef.current + delta * 0.00028) % CARDS.length
    }

    const total = CARDS.length
    const half = total / 2

    for (let i = 0; i < total; i++) {
      const el = cardRefs.current[i]
      if (!el) continue

      // Normalized position along the arc in [-half, +half]
      let rel = (i - phaseRef.current) % total
      if (rel < -half) rel += total
      if (rel > half) rel -= total

      // Map rel in [-5, +5] to angle in [-72deg, +72deg]
      const t = rel / half // -1 .. +1
      const angleDeg = -t * 72
      const angleRad = (t * 72 * Math.PI) / 180

      // Concave cylindrical arc: edges come forward & curve upward (smile curve)
      const x = Math.sin(angleRad) * 610
      const z = (1 - Math.cos(angleRad)) * 220
      const y = -Math.pow(t, 2) * 34 + 6
      const scale = 0.88 + (1 - Math.abs(t)) * 0.12
      const zIndex = Math.round((1 - Math.abs(t)) * 40) + 10

      // Fade smoothly only as a card wraps around the very outer edge
      const absT = Math.abs(t)
      const opacity = absT > 0.88 ? Math.max(0, (1 - absT) / 0.12) : 1

      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, ${z.toFixed(1)}px) rotateY(${angleDeg.toFixed(2)}deg) scale(${scale.toFixed(3)})`
      el.style.opacity = opacity.toFixed(3)
      el.style.zIndex = String(zIndex)
    }
  })

  return (
    <>
      {/* Desktop 3D Concave Rotating Ribbon */}
      <div
        className="hidden md:flex relative mx-auto h-[220px] w-full max-w-[1440px] items-center justify-center overflow-visible select-none"
        style={{ perspective: '1050px', perspectiveOrigin: '50% 25%' }}
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
      >
        <div
          className="relative flex items-center justify-center w-full h-full"
          style={{ transformStyle: 'preserve-3d' }}
        >
          {CARDS.map((card, i) => (
            <div
              key={card.id}
              ref={(el) => {
                cardRefs.current[i] = el
              }}
              className="absolute w-[154px] h-[168px] will-change-transform cursor-pointer transition-[filter] duration-200 hover:brightness-105"
              style={{ transformStyle: 'preserve-3d' }}
            >
              {card.render()}
            </div>
          ))}
        </div>
      </div>

      {/* Mobile Horizontal Scroll Strip */}
      <div className="flex md:hidden gap-3 overflow-x-auto px-4 pb-2 snap-x snap-mandatory scrollbar-none">
        {CARDS.slice(1, 9).map((card) => (
          <div key={card.id} className="w-[158px] h-[168px] shrink-0 snap-center">
            {card.render()}
          </div>
        ))}
      </div>
    </>
  )
}
