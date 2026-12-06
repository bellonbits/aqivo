import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  ArrowRightIcon as ArrowRight,
  CheckCircleIcon as CheckCircle2,
  CodeBracketIcon as Code2,
  MapIcon as Compass,
  CircleStackIcon as Database,
  UsersIcon as Users,
  CpuChipIcon as Cpu,
} from '@heroicons/react/24/outline'
import { SkyPageHero } from '@/components/layout/SkyHeader'

export default function About() {
  return (
    <div className="space-y-20 sm:space-y-28 pb-24">
      {/* Full-Width Sky Hero Section */}
      <SkyPageHero
        eyebrow="Our Mission & Engineering Philosophy"
        title="Technology Should Help Businesses Move Forward."
        subtitle="Aqivo was established on a fundamental conviction: founders and business leaders should not have to navigate complex software architecture, data modeling, artificial intelligence, and engineering hiring alone."
      >
        <Link
          to="/contact"
          className="inline-flex items-center gap-2 rounded-full bg-[#d2ff3a] hover:bg-[#dcff63] px-7 py-3 text-xs font-bold uppercase tracking-[0.12em] text-[#0f172a] shadow-lg transition active:scale-95"
        >
          <span>Talk to Our Leadership</span>
          <ArrowRight className="size-4" />
        </Link>
        <Link
          to="/services"
          className="inline-flex items-center gap-2 rounded-full bg-[#094e87]/75 hover:bg-[#094e87]/90 backdrop-blur-md border border-white/25 px-6 py-3 text-xs font-bold uppercase tracking-[0.12em] text-white transition active:scale-95"
        >
          <span>Explore Capabilities</span>
        </Link>
      </SkyPageHero>

      {/* Visual Identity Showcase */}
      <section className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="grid items-center gap-12 lg:grid-cols-[1fr_1.1fr]">
          <div className="space-y-4">
            <span className="text-xs font-mono font-bold uppercase tracking-wider text-[#0a74cc]">
              Senior Engineering Practice
            </span>
            <h2 className="text-2xl sm:text-4xl font-medium tracking-tight text-slate-900 dark:text-white leading-tight">
              Bridging Business Strategy with Technical Execution
            </h2>
            <p className="text-sm sm:text-base theme-muted leading-relaxed">
              We partner with ambitious founders and leadership teams to architect, build, and scale resilient digital systems with zero vendor lock-in.
            </p>
          </div>
          <div className="relative mx-auto w-full max-w-lg lg:max-w-none">
            <div className="relative overflow-hidden rounded-3xl border border-slate-200 dark:border-white/10 bg-[#121215] shadow-sm aspect-[4/3] group">
              <img
                src="/img/professional-1.webp"
                alt="Aqivo engineering and strategy team collaborating"
                loading="eager"
                decoding="async"
                className="size-full object-cover transition-transform duration-700 group-hover:scale-105"
              />
              <div className="absolute inset-0 bg-black/50" />
              <div className="absolute bottom-4 left-4 right-4 text-white">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#0a74cc] px-3 py-1 text-[11px] font-bold text-white mb-1.5">
                  <Cpu className="size-3" />
                  <span>Production Standards · Full IP Handover</span>
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* The Hybrid Model: Beyond Traditional Agencies */}
      <section className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="bg-[#f4f5f7] dark:bg-[#0e1629] rounded-3xl p-8 sm:p-14 shadow-sm">
          <div className="grid gap-12 lg:grid-cols-[1.2fr_1fr] items-center">
            <div className="space-y-5">
              <span className="text-xs font-mono font-bold uppercase tracking-wider text-[#0a74cc]">
                The Aqivo Identity
              </span>
              <h2 className="text-2xl sm:text-4xl font-extrabold leading-tight text-slate-900 dark:text-white">
                Not a Traditional Website Agency. A Strategic Technology Partner.
              </h2>
              <p className="text-sm sm:text-base theme-muted leading-relaxed font-normal">
                Traditional software agencies typically operate as order-takers: they write code to an unvetted specification,
                deliver a fragile project, and disappear when maintenance becomes difficult.
              </p>
              <p className="text-sm sm:text-base theme-muted leading-relaxed font-normal">
                Aqivo combines the strategic foresight of a technology consultancy, the rigor of a senior software
                engineering studio, the discipline of a data architecture team, and the hands-on executive guidance of a
                fractional CTO.
              </p>

              <div className="pt-2">
                <p className="text-xs font-mono font-bold uppercase tracking-wider theme-muted mb-3">
                  Aqivo Represents the Synthesis Of:
                </p>
                <div className="grid grid-cols-2 gap-2 text-xs sm:text-sm font-medium">
                  {[
                    'Technology Consultancy',
                    'Software Engineering Studio',
                    'Data Engineering Partner',
                    'AI Implementation Team',
                    'Startup Technology Advisor',
                    'Fractional CTO Leadership',
                  ].map((item) => (
                    <div key={item} className="flex items-center gap-2">
                      <CheckCircle2 className="size-3.5 text-[#0a74cc] shrink-0" />
                      <span>{item}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Clean Bento Architecture Pillars */}
            <div className="flex flex-col justify-between gap-4">
              <div className="rounded-[24px] bg-[#d2ff3a] p-6 text-[#0f172a]">
                <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#0f172a]/70">
                  Multidisciplinary Foundation
                </p>
                <p className="mt-2 text-2xl font-medium tracking-tight">
                  Strategy + Engineering + Data + AI
                </p>
              </div>
              <div className="w-full rounded-[24px] bg-white dark:bg-[#080d1a] p-5 space-y-2.5">
                {[
                  { title: 'Business Acumen', desc: 'Understanding unit economics, market viability, and sales workflows.' },
                  { title: 'Software Engineering', desc: 'Maintainable, clean codebases with automated tests and CI/CD.' },
                  { title: 'Data Architecture', desc: 'Structured databases, clear schemas, and single sources of truth.' },
                ].map((p, i) => (
                  <div key={i} className="bg-[#f4f5f7] dark:bg-[#0e1629] rounded-xl p-3.5">
                    <p className="text-xs font-bold text-slate-900 dark:text-white">{p.title}</p>
                    <p className="text-[11px] theme-muted font-normal mt-0.5">{p.desc}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Bento Grid: How Aqivo Delivers */}
      <section className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="max-w-3xl mb-12">
          <span className="text-xs font-mono font-bold uppercase tracking-wider text-[#0a74cc]">
            Integrated Disciplines
          </span>
          <h2 className="mt-2 text-2xl sm:text-4xl font-extrabold text-inherit">
            How We Solve Complex Technology Challenges
          </h2>
          <p className="mt-3 text-sm sm:text-base theme-muted font-normal">
            Each project is led by senior practitioners with specialized domain experience across strategy, code, data, and teams.
          </p>
        </div>

        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              title: 'Strategic Architecture',
              desc: 'Vetting technical feasibility, mapping system boundaries, and eliminating technical debt before coding.',
              img: '/img/professional-5.webp',
              icon: Compass,
              tag: 'Roadmap & Stack',
            },
            {
              title: 'Software Engineering',
              desc: 'Designing production-grade web applications, multi-tenant SaaS platforms, and high-integrity APIs.',
              img: '/img/professional-3.webp',
              icon: Code2,
              tag: 'Full-Stack & Cloud',
            },
            {
              title: 'Data Intelligence',
              desc: 'Architecting synchronized databases, automated ETL pipelines, and executive KPI reporting.',
              img: '/img/professional-4.webp',
              icon: Database,
              tag: 'Databases & BI',
            },
            {
              title: 'Team Mentorship',
              desc: 'Evaluating developer candidates, setting engineering benchmarks, and providing fractional CTO advisory.',
              img: '/img/professional-2.webp',
              icon: Users,
              tag: 'Leadership & Hiring',
            },
          ].map((item, idx) => {
            const Icon = item.icon
            return (
              <motion.div
                key={idx}
                initial={{ opacity: 0, y: 15 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.35, delay: idx * 0.1 }}
                className="bg-[#f4f5f7] dark:bg-[#0e1629] group relative overflow-hidden rounded-3xl shadow-xs transition-all duration-300 flex flex-col justify-between"
              >
                {/* Photo Header */}
                <div className="relative aspect-[16/10] overflow-hidden bg-black">
                  <img
                    src={item.img}
                    alt={item.title}
                    loading="lazy"
                    decoding="async"
                    className="size-full object-cover transition-transform duration-700 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-black/60" />
                  <div className="absolute top-3 left-3">
                    <span className="rounded-full bg-black/60 backdrop-blur-md px-2.5 py-0.5 text-[10px] font-mono font-bold text-[#0a74cc] border border-white/10">
                      {item.tag}
                    </span>
                  </div>
                  <div className="absolute bottom-3 left-3 text-white flex items-center gap-2">
                    <div className="grid size-7 place-items-center rounded-lg bg-[#0a74cc] backdrop-blur-xs text-white">
                      <Icon className="size-4" />
                    </div>
                    <span className="text-sm font-bold">{item.title}</span>
                  </div>
                </div>

                {/* Content */}
                <div className="p-5 flex-1 flex flex-col justify-between">
                  <p className="text-xs sm:text-sm theme-muted leading-relaxed font-normal">{item.desc}</p>
                  <div className="mt-4 pt-3 border-t border-slate-200 dark:border-white/10">
                    <Link
                      to="/services"
                      className="inline-flex items-center gap-1 text-xs font-bold text-[#0a74cc] hover:underline transition"
                    >
                      <span>Explore discipline</span>
                      <ArrowRight className="size-3" />
                    </Link>
                  </div>
                </div>
              </motion.div>
            )
          })}
        </div>
      </section>

      {/* Core Engineering Principles */}
      <section className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="max-w-3xl mb-12">
          <span className="text-xs font-mono font-bold uppercase tracking-wider text-[#0a74cc]">
            Operating Discipline
          </span>
          <h2 className="mt-2 text-2xl sm:text-4xl font-extrabold text-slate-900 dark:text-white">
            Our Core Operating Principles
          </h2>
          <p className="mt-3 text-sm sm:text-base theme-muted font-normal">
            Every technical decision we make is governed by uncompromising engineering principles.
          </p>
        </div>

        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              title: 'Pragmatic Over Hype',
              desc: "We choose battle-tested, maintainable technologies over transient framework trends. Your tech stack should serve your business, not an engineer's resume.",
            },
            {
              title: 'Architected for Scale',
              desc: 'We design schemas, APIs, and cloud services to handle growth gracefully from day one, avoiding devastating rewrites when user volume increases.',
            },
            {
              title: 'Zero Vendor Lock-In',
              desc: 'You maintain 100% ownership of your source code, infrastructure, credentials, and documentation. No proprietary shackles or hostage codebases.',
            },
            {
              title: 'Complete Knowledge Transfer',
              desc: "We don't make ourselves indispensable through obfuscation. We train your internal team, author comprehensive architecture docs, and facilitate smooth handovers.",
            },
          ].map((item, idx) => (
            <div
              key={idx}
              className="bg-[#f4f5f7] dark:bg-[#0e1629] rounded-3xl p-6 shadow-xs flex flex-col justify-between hover:border-[#0a74cc]/50 transition"
            >
              <div>
                <span className="text-2xl font-black text-[#0a74cc] font-mono">0{idx + 1}</span>
                <h3 className="mt-3 text-lg font-bold text-slate-900 dark:text-white">{item.title}</h3>
                <p className="mt-2 text-xs sm:text-sm theme-muted leading-relaxed font-normal">{item.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* The Long-Term Vision */}
      <section className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="rounded-3xl bg-[#0a74cc] dark:bg-[#04111f] p-8 sm:p-14 text-white text-center shadow-sm relative overflow-hidden">
          <div className="mx-auto max-w-3xl space-y-5">
            <span className="rounded-full bg-black/25 backdrop-blur-md px-3.5 py-1 text-xs font-semibold text-white border border-white/20">
              The Journey Ahead
            </span>
            <h2 className="text-2xl sm:text-4xl font-extrabold leading-tight text-white">
              From First Line of Code to Autonomous Scale
            </h2>
            <p className="text-sm sm:text-base text-white/90 leading-relaxed font-normal">
              Whether you are an ambitious solo founder turning an idea into your first functional MVP or an established
              company upgrading complex data pipelines, Aqivo provides the technical backbone for sustainable long-term growth.
            </p>
            <div className="pt-4 flex flex-wrap justify-center gap-4">
              <Link
                to="/contact"
                className="rounded-full bg-[#d2ff3a] text-[#0f172a] px-8 py-3.5 text-sm sm:text-base font-bold shadow-xs transition hover:bg-[#dcff63] hover:scale-105 active:scale-95"
              >
                <span>Talk to Our Leadership</span>
                <ArrowRight className="size-4 ml-1 inline" />
              </Link>
              <Link
                to="/solutions"
                className="rounded-full bg-black/30 backdrop-blur-md px-8 py-3.5 text-sm sm:text-base font-bold text-white border border-white/25 hover:bg-black/40 transition"
              >
                <span>Explore Solutions Matrix</span>
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
