import { useState } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  ArrowUpRightIcon as ArrowUpRight,
  ChartPieIcon as PieChart,
  LightBulbIcon as Lightbulb,
  ChartBarIcon as BarChart2,
  CodeBracketIcon as Code2,
  CircleStackIcon as Database,
  CpuChipIcon as Bot,
  CloudIcon as Cloud,
  MapIcon as Compass,
  BoltIcon as Zap,
  GlobeAltIcon as Globe,
  Square3Stack3DIcon as Layers,
  CpuChipIcon as Cpu,
  ShieldCheckIcon as ShieldCheck,
  SparklesIcon as Sparkles,
  RocketLaunchIcon as Rocket,
  BuildingOffice2Icon as Building2,
  BriefcaseIcon as Briefcase,
} from '@heroicons/react/24/outline'
import { StarIcon as Star } from '@heroicons/react/24/solid'
import { SkyNavbar } from '@/components/layout/SkyHeader'
import { CurvedCardCarousel } from '@/components/landing/CurvedCardCarousel'
import { useTheme } from '@/context/ThemeContext'
import { cn } from '@/lib/cn'

const PARTNER_LOGOS = [
  { name: 'Aqivo Cloud', Icon: Layers },
  { name: 'Vertex Core', Icon: Zap },
  { name: 'KubeScale', Icon: Globe },
  { name: 'DataMesh', Icon: Cpu },
  { name: 'ShieldOps', Icon: ShieldCheck },
  { name: 'NexaFlow', Icon: Sparkles },
]

const SERVICES = [
  {
    title: 'Software Engineering',
    desc: 'Custom web applications, business platforms, enterprise systems and digital products designed around your operations.',
    icon: Code2,
    tone: 'bg-[#f4f5f7] dark:bg-[#0e1629] text-slate-900 dark:text-white',
    iconTone: 'bg-[#0a74cc] text-white',
    link: '/services#software',
  },
  {
    title: 'Data & Business Intelligence',
    desc: 'Turn business data into actionable insights through analytics, reporting, data engineering and intelligent dashboards.',
    icon: Database,
    tone: 'bg-[#0a74cc] text-white',
    iconTone: 'bg-white text-[#0a74cc]',
    link: '/services#data',
  },
  {
    title: 'Artificial Intelligence & Automation',
    desc: 'Integrate AI, intelligent workflows and automation to reduce repetitive work and improve decision-making.',
    icon: Bot,
    tone: 'bg-[#d2ff3a] text-[#0f172a]',
    iconTone: 'bg-[#0f172a] text-white',
    link: '/services#ai',
  },
  {
    title: 'Technology Infrastructure',
    desc: 'Cloud infrastructure, deployment, system architecture, cybersecurity and ongoing technical management.',
    icon: Cloud,
    tone: 'bg-[#111315] text-white',
    iconTone: 'bg-[#d2ff3a] text-[#0f172a]',
    link: '/services#cloud',
  },
  {
    title: 'Technology Consulting',
    desc: 'Strategic technology planning, digital transformation, technical assessments and technology team development.',
    icon: Compass,
    tone: 'bg-[#f4f5f7] dark:bg-[#0e1629] text-slate-900 dark:text-white lg:col-span-2',
    iconTone: 'bg-[#4db8ff] text-white',
    link: '/services#strategy',
  },
]

const WHY_AQIVO = [
  {
    title: 'Business-first thinking',
    desc: 'Every solution starts with understanding your business.',
  },
  {
    title: 'End-to-end delivery',
    desc: 'From planning and architecture to development and deployment.',
  },
  {
    title: 'Scalable solutions',
    desc: 'Technology designed to grow with your organisation.',
  },
  {
    title: 'Practical innovation',
    desc: 'We apply AI and emerging technologies where they create real value.',
  },
  {
    title: 'Long-term partnership',
    desc: 'We support your technology beyond initial delivery.',
  },
]

const PROCESS_STEPS = [
  {
    num: '01',
    title: 'Understand',
    desc: 'We learn about your business, challenges and objectives.',
  },
  {
    num: '02',
    title: 'Strategise',
    desc: 'We develop the right technology approach and implementation plan.',
  },
  {
    num: '03',
    title: 'Build',
    desc: 'We engineer, integrate and implement your solution.',
  },
  {
    num: '04',
    title: 'Optimise',
    desc: 'We monitor, improve and support your technology as your business grows.',
  },
]

const AUDIENCE = [
  {
    label: 'Startups',
    desc: 'Startups building their first digital products.',
    icon: Rocket,
  },
  {
    label: 'SMEs',
    desc: 'SMEs looking to modernise their operations.',
    icon: Briefcase,
  },
  {
    label: 'Enterprises',
    desc: 'Enterprises improving technology infrastructure.',
    icon: Building2,
  },
  {
    label: 'Data & AI Teams',
    desc: 'Organisations adopting AI and data-driven decision-making.',
    icon: Sparkles,
  },
]

function StarRow() {
  return (
    <div className="flex items-center justify-center gap-1 text-[#facc15]" aria-label="5 out of 5 stars">
      {Array.from({ length: 5 }).map((_, i) => (
        <Star key={i} className="size-3.5 fill-current" />
      ))}
    </div>
  )
}

export default function Home() {
  const { theme } = useTheme()
  const isDark = theme === 'dark'
  const [activePhase, setActivePhase] = useState(2)
  const [activeUnitStep, setActiveUnitStep] = useState(0)

  return (
    <div className="w-full overflow-x-clip bg-white dark:bg-[#080d1a] transition-colors duration-200">
      {/* =========================================================================
          SECTION 1 — FULL-WIDTH SKY HERO WITH INTEGRATED NAV & CURVED ROTATING CARDS
          ========================================================================= */}
      <section className="relative w-full overflow-hidden min-h-[760px] sm:min-h-[840px] flex flex-col justify-between bg-[#0a74cc] dark:bg-[#04111f] transition-colors duration-300">
        <img
          src={isDark ? '/img/theme/sky-clouds-dark.jpg' : '/img/theme/sky-clouds-hero.jpg'}
          alt=""
          aria-hidden="true"
          fetchPriority="high"
          decoding="async"
          className="absolute inset-0 size-full object-cover object-bottom select-none pointer-events-none transition-opacity duration-300"
        />
        <div
          aria-hidden="true"
          className={cn(
            'absolute inset-x-0 top-0 h-[55%] pointer-events-none transition-colors duration-300',
            isDark
              ? 'bg-gradient-to-b from-[#020813]/75 via-[#04111f]/35 to-transparent'
              : 'bg-gradient-to-b from-[#034f96]/55 via-[#0766bc]/20 to-transparent'
          )}
        />

        <SkyNavbar />

        {/* Center Hero Copy & CTAs */}
        <div className="relative z-20 mx-auto max-w-4xl px-5 pt-6 sm:pt-10 text-center">
          <motion.h1
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            className="text-4xl sm:text-6xl md:text-[62px] font-medium tracking-[-0.03em] text-white leading-[1.06]"
          >
            Build Smarter. Operate Better.
            <br />
            Scale Faster.
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.1 }}
            className="mx-auto mt-4 max-w-2xl text-xs sm:text-[15px] text-white/95 leading-relaxed font-normal"
          >
            Aqivo helps businesses transform ideas into powerful digital solutions through software engineering, data
            intelligence, AI and technology infrastructure. We design, build and manage the technology that moves
            businesses forward.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.18 }}
            className="mt-7 flex flex-wrap items-center justify-center gap-3"
          >
            <Link
              to="/services"
              className="inline-flex items-center justify-center rounded-full bg-[#094e87]/75 hover:bg-[#094e87]/90 backdrop-blur-md border border-white/20 px-6 py-3 text-[11px] font-bold uppercase tracking-[0.12em] text-white transition active:scale-95"
            >
              Explore Our Services
            </Link>
            <Link
              to="/products"
              className="inline-flex items-center justify-center rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-md border border-white/25 px-6 py-3 text-[11px] font-bold uppercase tracking-[0.12em] text-white transition active:scale-95"
            >
              Products
            </Link>
            <Link
              to="/contact"
              className="inline-flex items-center gap-3 rounded-full bg-[#d2ff3a] hover:bg-[#dcff63] pl-6 pr-1.5 py-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-[#0f172a] shadow-lg transition active:scale-95"
            >
              <span>Get Started</span>
              <span className="grid size-8 place-items-center rounded-full bg-[#0f172a] text-white">
                <ArrowUpRight className="size-4" />
              </span>
            </Link>
          </motion.div>
        </div>

        {/* 3D Curved Rotating Cards & Rating */}
        <div className="relative z-20 mt-8 sm:mt-10 pb-8 sm:pb-10">
          <CurvedCardCarousel />

          <div className="mt-5 text-center space-y-1.5">
            <p className="text-[11px] sm:text-xs font-medium text-white/95 drop-shadow-xs">
              Aqivo — Technology. Intelligence. Growth.
            </p>
            <StarRow />
          </div>
        </div>
      </section>

      {/* =========================================================================
          SECTION 2 — LOGO MARQUEE STRIP
          ========================================================================= */}
      <section className="py-10 sm:py-12 border-b border-slate-100 dark:border-white/5 overflow-hidden">
        <div className="mx-auto max-w-6xl px-4">
          <div className="flex flex-wrap items-center justify-center sm:justify-between gap-8 sm:gap-10">
            {PARTNER_LOGOS.map(({ name, Icon }) => (
              <div
                key={name}
                className="flex items-center gap-2 text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 transition-colors select-none"
              >
                <Icon className="size-5 shrink-0" />
                <span className="text-sm sm:text-base font-bold tracking-tight">{name}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* =========================================================================
          SECTION 3 — INTRODUCTION & 3-COLUMN BENTO GRID
          ========================================================================= */}
      <section className="mx-auto max-w-6xl px-4 sm:px-6 py-16 sm:py-24">
        <div className="text-center max-w-3xl mx-auto">
          <div className="inline-flex items-center gap-2 text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.18em] text-slate-600 dark:text-slate-400">
            <span className="size-1.5 rounded-full bg-slate-900 dark:bg-white" />
            <span>Introduction</span>
          </div>

          <h2 className="mt-5 text-3xl sm:text-5xl md:text-[52px] font-medium tracking-[-0.03em] leading-[1.12] text-slate-900 dark:text-white">
            Technology That Moves
            <br className="hidden sm:inline" /> Business{' '}
            <span className="inline-flex size-8 sm:size-10 items-center justify-center rounded-full bg-[#4db8ff] text-white align-middle mx-1 shadow-xs">
              <PieChart className="size-4 sm:size-5" />
            </span>{' '}
            Forward{' '}
            <span className="inline-flex size-8 sm:size-10 items-center justify-center rounded-full bg-[#d2ff3a] text-[#0f172a] align-middle mx-1 shadow-xs">
              <Lightbulb className="size-4 sm:size-5" />
            </span>
          </h2>

          <p className="mt-5 text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed max-w-2xl mx-auto">
            Businesses need more than software. They need technology that solves real problems, improves operations and
            creates opportunities for growth. Aqivo partners with startups, SMEs and established organisations to design,
            implement and manage technology solutions that deliver measurable business value.
          </p>
        </div>

        {/* 3-Column Bento Grid */}
        <div className="mt-12 sm:mt-16 grid gap-5 lg:grid-cols-3">
          {/* Column 1: Sky Portrait Card */}
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-60px' }}
            transition={{ duration: 0.45 }}
            whileHover={{ y: -6 }}
            className="relative overflow-hidden rounded-[24px] min-h-[340px] sm:min-h-[370px] p-4 flex flex-col justify-between shadow-lg bg-[#2990e6]"
          >
            <img
              src="/img/theme/founder-sky.jpg"
              alt="Aqivo technology partner"
              loading="lazy"
              decoding="async"
              className="absolute inset-0 size-full object-cover object-top"
            />
            <div className="relative z-10 flex items-center justify-between p-1.5">
              <span className="text-base font-extrabold tracking-tight text-white drop-shadow-xs">
                AQIVO
              </span>
              <span className="grid size-8 place-items-center rounded-lg bg-white text-[#0f172a] shadow-sm">
                <BarChart2 className="size-4" />
              </span>
            </div>

            <div className="relative z-10 rounded-2xl bg-white dark:bg-[#0e1629] p-5 shadow-xl border border-slate-100 dark:border-white/10">
              <p className="text-4xl font-medium tracking-tight text-slate-900 dark:text-white">
                5 Pillars
              </p>
              <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Software, data intelligence, AI automation, cloud infrastructure, and consulting.
              </p>
            </div>
          </motion.div>

          {/* Column 2: Measurable Business Value */}
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-60px' }}
            transition={{ duration: 0.45, delay: 0.08 }}
            whileHover={{ y: -6 }}
            className="rounded-[24px] bg-[#f4f5f7] dark:bg-[#0e1629] p-7 flex flex-col justify-between min-h-[340px] sm:min-h-[370px]"
          >
            <div>
              <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Commitment to measurable value
              </p>
              <p className="mt-2 text-4xl sm:text-5xl font-medium tracking-tight text-slate-900 dark:text-white">
                100%
              </p>
            </div>

            <div className="pt-8">
              <div className="flex -space-x-2.5">
                {[
                  '/img/portrait-smile-sm.webp',
                  '/img/portrait-makeup-sm.webp',
                  '/img/professional-1-sm.webp',
                  '/img/professional-2-sm.webp',
                ].map((src, i) => (
                  <img
                    key={i}
                    src={src}
                    alt="Client avatar"
                    loading="lazy"
                    className="size-9 rounded-full object-cover ring-2 ring-[#f4f5f7] dark:ring-[#0e1629]"
                  />
                ))}
              </div>
              <p className="mt-4 text-xs sm:text-[13px] text-slate-700 dark:text-slate-300 leading-relaxed font-normal">
                “Aqivo turns complex operational bottlenecks into clean, scalable systems that deliver real growth.”
              </p>
            </div>
          </motion.div>

          {/* Column 3: Stacked Lime + Matte Black Cards */}
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-60px' }}
            transition={{ duration: 0.45, delay: 0.16 }}
            className="flex flex-col gap-5 min-h-[340px] sm:min-h-[370px]"
          >
            <motion.div
              whileHover={{ y: -4, scale: 1.01 }}
              className="flex-1 rounded-[24px] bg-[#d2ff3a] p-7 text-[#0f172a] flex flex-col justify-between shadow-sm"
            >
              <div>
                <p className="text-xs font-semibold text-[#0f172a]/80">Data & AI Intelligence</p>
                <p className="mt-3 text-4xl sm:text-5xl font-medium tracking-tight text-[#0f172a]">
                  520k+
                </p>
              </div>
              <p className="mt-6 text-xs text-[#0f172a]/80 leading-relaxed max-w-[230px]">
                Signals processed to automate workflows and sharpen business decisions.
              </p>
            </motion.div>

            <motion.div
              whileHover={{ y: -4, scale: 1.01 }}
              className="rounded-[24px] bg-[#111315] px-7 py-6 text-white flex items-center justify-between shadow-md"
            >
              <span className="text-xs font-medium text-white/85">End-to-End Delivery</span>
              <span className="text-3xl sm:text-4xl font-medium tracking-tight text-white">
                4 Phases
              </span>
            </motion.div>
          </motion.div>
        </div>
      </section>

      {/* =========================================================================
          SECTION 4 — OUR SERVICES (BENTO GRID)
          ========================================================================= */}
      <section className="mx-auto max-w-6xl px-4 sm:px-6 py-10 sm:py-16">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
          <div>
            <div className="inline-flex items-center gap-2 text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.18em] text-slate-600 dark:text-slate-400">
              <span className="size-1.5 rounded-full bg-[#0a74cc]" />
              <span>Our Services</span>
            </div>
            <h2 className="mt-3 text-3xl sm:text-4xl font-medium tracking-[-0.03em] text-slate-900 dark:text-white">
              End-to-End Technology Capabilities
            </h2>
          </div>
            <div className="flex flex-wrap items-center gap-4">
              <Link
                to="/products"
                className="inline-flex items-center gap-1.5 rounded-full bg-[#f4f5f7] dark:bg-[#0e1629] px-4 py-2 text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-white hover:bg-[#d2ff3a] hover:text-[#0f172a] transition"
              >
                <span>View Products</span>
                <ArrowUpRight className="size-3.5" />
              </Link>
              <Link
                to="/services"
                className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#0a74cc] dark:text-[#7fb7ff] hover:underline"
              >
                <span>Explore All Services</span>
                <ArrowUpRight className="size-4" />
              </Link>
            </div>
        </div>

        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {SERVICES.map((srv, idx) => {
            const Icon = srv.icon
            return (
              <motion.div
                key={srv.title}
                initial={{ opacity: 0, y: 22 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: '-50px' }}
                transition={{ duration: 0.4, delay: idx * 0.06 }}
                whileHover={{ y: -6, scale: 1.01 }}
                whileTap={{ scale: 0.99 }}
                className={idx === 4 ? 'lg:col-span-2' : undefined}
              >
                <Link
                  to={srv.link}
                  className={`group rounded-[24px] p-7 flex flex-col justify-between min-h-[230px] h-full ${srv.tone.replace('lg:col-span-2', '')}`}
                >
                  <div className="flex items-center justify-between">
                    <span className={`grid size-11 place-items-center rounded-2xl ${srv.iconTone}`}>
                      <Icon className="size-5" />
                    </span>
                    <ArrowUpRight className="size-5 opacity-50 group-hover:opacity-100 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
                  </div>
                  <div className="mt-8">
                    <h3 className="text-xl font-medium tracking-tight">{srv.title}</h3>
                    <p className="mt-2 text-xs sm:text-sm opacity-80 leading-relaxed font-normal">{srv.desc}</p>
                  </div>
                </Link>
              </motion.div>
            )
          })}
        </div>
      </section>

      {/* =========================================================================
          SECTION 5 — WHY AQIVO?
          ========================================================================= */}
      <section className="mx-auto max-w-6xl px-4 sm:px-6 py-16 sm:py-20">
        <div className="rounded-[28px] bg-[#f4f5f7] dark:bg-[#0e1629] p-7 sm:p-12">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.18em] text-slate-600 dark:text-slate-400">
              <span className="size-1.5 rounded-full bg-slate-900 dark:bg-white" />
              <span>Why Aqivo?</span>
            </div>
            <h2 className="mt-4 text-3xl sm:text-4xl font-medium tracking-[-0.03em] text-slate-900 dark:text-white leading-tight">
              A Technology Partner, Not Just a Service Provider.
            </h2>
          </div>

          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {WHY_AQIVO.map((item, idx) => (
              <div
                key={item.title}
                className="rounded-2xl bg-white dark:bg-[#080d1a] p-5 flex flex-col justify-between"
              >
                <span className="text-xs font-bold text-[#0a74cc] dark:text-[#7fb7ff]">0{idx + 1}</span>
                <div className="mt-6">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">{item.title}</h3>
                  <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{item.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* =========================================================================
          SECTION 6 — HOW WE WORK (4 PHASES)
          ========================================================================= */}
      <section className="mx-auto max-w-6xl px-4 sm:px-6 py-10 sm:py-16">
        <div className="text-center max-w-2xl mx-auto mb-12">
          <div className="inline-flex items-center gap-2 text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.18em] text-slate-600 dark:text-slate-400">
            <span className="size-1.5 rounded-full bg-[#0a74cc]" />
            <span>How We Work</span>
          </div>
          <h2 className="mt-3 text-3xl sm:text-4xl font-medium tracking-[-0.03em] text-slate-900 dark:text-white">
            From Challenge to Scalable Execution
          </h2>
        </div>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {PROCESS_STEPS.map((step, i) => {
            const isActive = activePhase === i
            return (
              <motion.button
                type="button"
                key={step.num}
                onClick={() => setActivePhase(i)}
                onMouseEnter={() => setActivePhase(i)}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: '-40px' }}
                transition={{ duration: 0.35, delay: i * 0.07 }}
                whileHover={{ y: -6 }}
                whileTap={{ scale: 0.98 }}
                className="relative text-left rounded-[24px] p-7 flex flex-col justify-between min-h-[200px] cursor-pointer overflow-hidden bg-[#f4f5f7] dark:bg-[#0e1629] text-slate-900 dark:text-white"
              >
                {isActive && (
                  <motion.div
                    layoutId="phase-active-bg"
                    transition={{ type: 'spring', stiffness: 260, damping: 26 }}
                    className="absolute inset-0 bg-[#111315] rounded-[24px]"
                  />
                )}
                <span
                  className={
                    isActive
                      ? 'relative z-10 inline-flex w-fit rounded-full bg-[#d2ff3a] px-3 py-1 text-[11px] font-bold text-[#0f172a]'
                      : 'relative z-10 inline-flex w-fit rounded-full bg-white dark:bg-white/10 px-3 py-1 text-[11px] font-bold text-[#0a74cc] dark:text-[#7fb7ff]'
                  }
                >
                  {step.num}
                </span>
                <div className="relative z-10 mt-8">
                  <h3 className={isActive ? 'text-xl font-medium tracking-tight text-white' : 'text-xl font-medium tracking-tight'}>
                    {step.title}
                  </h3>
                  <p className={isActive ? 'mt-2 text-xs text-white/80 leading-relaxed' : 'mt-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed'}>
                    {step.desc}
                  </p>
                </div>
              </motion.button>
            )
          })}
        </div>
      </section>

      {/* =========================================================================
          SECTION 7 — WHO WE WORK WITH
          ========================================================================= */}
      <section className="mx-auto max-w-6xl px-4 sm:px-6 py-10 sm:py-16">
        <div className="max-w-2xl mb-10">
          <div className="inline-flex items-center gap-2 text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.18em] text-slate-600 dark:text-slate-400">
            <span className="size-1.5 rounded-full bg-slate-900 dark:bg-white" />
            <span>Who We Work With</span>
          </div>
          <h2 className="mt-3 text-3xl sm:text-4xl font-medium tracking-[-0.03em] text-slate-900 dark:text-white">
            Built for Businesses Ready to Move Forward.
          </h2>
        </div>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {AUDIENCE.map(({ label, desc, icon: Icon }) => (
            <div
              key={label}
              className="rounded-[24px] bg-[#f4f5f7] dark:bg-[#0e1629] p-6 flex flex-col justify-between min-h-[175px]"
            >
              <div className="flex items-center justify-between">
                <span className="grid size-10 place-items-center rounded-xl bg-white dark:bg-white/10 text-[#0a74cc] dark:text-[#7fb7ff]">
                  <Icon className="size-5" />
                </span>
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{label}</span>
              </div>
              <p className="mt-6 text-sm font-medium text-slate-900 dark:text-white leading-snug">{desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* =========================================================================
          SECTION 7B — AQIVO PRODUCTS: UNITFLOW
          ========================================================================= */}
      <section className="mx-auto max-w-6xl px-4 sm:px-6 py-10 sm:py-16">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.18em] text-slate-600 dark:text-slate-400">
              <span className="size-1.5 rounded-full bg-[#0a74cc]" />
              <span>Aqivo Products</span>
            </div>
            <h2 className="mt-3 text-3xl sm:text-4xl font-medium tracking-[-0.03em] text-slate-900 dark:text-white">
              Software Products Built by Aqivo
            </h2>
            <p className="mt-3 text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
              Aqivo builds practical software products that help businesses operate smarter, manage complexity and grow
              through technology.
            </p>
          </div>
          <Link
            to="/products"
            className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#0a74cc] dark:text-[#7fb7ff] hover:underline shrink-0"
          >
            <span>All Aqivo Products</span>
            <ArrowUpRight className="size-4" />
          </Link>
        </div>

        <div className="grid gap-5 lg:grid-cols-[1.05fr_1fr]">
          {/* Unitflow Product Card */}
          <div className="rounded-[28px] bg-[#111315] text-white p-7 sm:p-10 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-[#d2ff3a]">
                  <span className="size-1.5 rounded-full bg-[#d2ff3a]" />
                  <span>Aqivo Product</span>
                </span>
                <span className="grid size-10 place-items-center rounded-2xl bg-[#0a74cc] text-white">
                  <Building2 className="size-5" />
                </span>
              </div>

              <h3 className="mt-7 text-3xl sm:text-4xl font-medium tracking-[-0.03em] text-white">
                Unitflow
              </h3>
              <p className="mt-1.5 text-sm sm:text-base font-medium text-[#7fb7ff]">
                Property Management, Simplified.
              </p>

              <p className="mt-5 text-xs sm:text-sm text-white/80 leading-relaxed">
                Unitflow is a property management solution designed to help property owners and managers organize rental
                portfolios, manage tenants, streamline daily operations and understand business performance from one
                centralized workspace.
              </p>
            </div>

            <div className="mt-8 pt-6 border-t border-white/10 flex flex-wrap items-center gap-3">
              <a
                href="http://143.198.30.249:8088/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-3 rounded-full bg-[#d2ff3a] hover:bg-[#dcff63] pl-6 pr-1.5 py-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-[#0f172a] shadow-lg transition active:scale-95"
              >
                <span>Explore Unitflow</span>
                <span className="grid size-8 place-items-center rounded-full bg-[#0f172a] text-white">
                  <ArrowUpRight className="size-4" />
                </span>
              </a>
              <Link
                to="/products"
                className="inline-flex items-center justify-center rounded-full bg-white/10 hover:bg-white/15 px-5 py-3 text-[11px] font-bold uppercase tracking-[0.12em] text-white transition"
              >
                Product Portfolio
              </Link>
            </div>
          </div>

          {/* Unitflow How It Works 4-Step Pathway */}
          <div className="rounded-[28px] bg-[#f4f5f7] dark:bg-[#0e1629] p-7 sm:p-9 flex flex-col justify-between">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#0a74cc] dark:text-[#7fb7ff]">
                How It Works
              </p>
              <h3 className="mt-2 text-2xl font-medium tracking-[-0.02em] text-slate-900 dark:text-white">
                Get Your Property Business Organized.
              </h3>
              <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
                A clean, sequential pathway to take complete control of your rental portfolio.
              </p>
            </div>

            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              {[
                {
                  num: '01',
                  title: 'Set Up Your Properties',
                  desc: 'Add your buildings, properties and rental units.',
                },
                {
                  num: '02',
                  title: 'Organize Your Tenants',
                  desc: 'Register tenants, assign units and maintain their tenancy records.',
                },
                {
                  num: '03',
                  title: 'Manage Your Operations',
                  desc: 'Handle leases, rent collection, maintenance and documents from one workspace.',
                },
                {
                  num: '04',
                  title: 'Understand Your Performance',
                  desc: 'Use reports, analytics and AI-assisted insights to make informed decisions.',
                },
              ].map((step, idx) => {
                const isSelected = activeUnitStep === idx
                return (
                  <motion.button
                    type="button"
                    key={step.num}
                    onClick={() => setActiveUnitStep(idx)}
                    onMouseEnter={() => setActiveUnitStep(idx)}
                    whileHover={{ y: -3 }}
                    whileTap={{ scale: 0.98 }}
                    className="relative text-left rounded-2xl bg-white dark:bg-[#080d1a] p-4 flex flex-col justify-between cursor-pointer overflow-hidden"
                  >
                    {isSelected && (
                      <motion.span
                        layoutId="unitflow-step-ring"
                        transition={{ type: 'spring', stiffness: 300, damping: 28 }}
                        className="absolute inset-0 rounded-2xl ring-2 ring-[#0a74cc] dark:ring-[#d2ff3a] pointer-events-none"
                      />
                    )}
                    <span className="text-[11px] font-bold text-[#0a74cc] dark:text-[#7fb7ff]">{step.num}</span>
                    <div className="mt-3">
                      <h4 className="text-sm font-bold text-slate-900 dark:text-white">{step.title}</h4>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{step.desc}</p>
                    </div>
                  </motion.button>
                )
              })}
            </div>
          </div>
        </div>
      </section>

      {/* =========================================================================
          SECTION 8 — FINAL SKY CTA
          ========================================================================= */}
      <section className="mx-auto max-w-6xl px-4 sm:px-6 pt-8 pb-8">
        <div className="relative overflow-hidden rounded-[28px] bg-[#0a74cc] dark:bg-[#04111f] p-8 sm:p-16 text-center text-white shadow-xl transition-colors duration-300">
          <img
            src={isDark ? '/img/theme/sky-clouds-dark.jpg' : '/img/theme/sky-clouds-hero.jpg'}
            alt=""
            aria-hidden="true"
            loading="lazy"
            decoding="async"
            className="absolute inset-0 size-full object-cover object-bottom opacity-45 dark:opacity-75 pointer-events-none select-none"
          />
          <div className="relative z-10 mx-auto max-w-2xl space-y-5">
            <span className="inline-flex items-center gap-2 rounded-full bg-white/15 backdrop-blur-md border border-white/25 px-3.5 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-white">
              Let&apos;s Build Something Better
            </span>
            <h2 className="text-3xl sm:text-5xl font-medium tracking-[-0.03em] text-white leading-tight">
              Your Next Business Advantage Starts With Technology.
            </h2>
            <p className="text-sm sm:text-base text-white/90 leading-relaxed">
              Whether you&apos;re starting a new project, improving existing systems or exploring AI, Aqivo is ready to
              help you move forward.
            </p>
            <div className="pt-2 flex flex-col items-center gap-4">
              <Link
                to="/contact"
                className="inline-flex items-center gap-3 rounded-full bg-[#d2ff3a] hover:bg-[#dcff63] pl-6 pr-1.5 py-1.5 text-xs font-bold uppercase tracking-[0.12em] text-[#0f172a] shadow-lg transition active:scale-95"
              >
                <span>Start a Conversation</span>
                <span className="grid size-8 place-items-center rounded-full bg-[#0f172a] text-white">
                  <ArrowUpRight className="size-4" />
                </span>
              </Link>
              <p className="text-xs font-semibold tracking-wide text-white/85">
                Aqivo — Technology. Intelligence. Growth.
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
