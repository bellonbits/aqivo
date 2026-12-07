import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  MapIcon as Compass,
  CodeBracketIcon as Code2,
  CircleStackIcon as Database,
  CpuChipIcon as Bot,
  CloudIcon as Cloud,
  UsersIcon as Users,
  CheckCircleIcon as CheckCircle2,
  ArrowUpRightIcon as ArrowUpRight,
} from '@heroicons/react/24/outline'
import { SkyPageHero } from '@/components/layout/SkyHeader'
import { useTheme } from '@/context/ThemeContext'

interface ServicePillar {
  id: string
  title: string
  tagline: string
  problem: string
  approach: string
  services: string[]
  capabilities: string[]
  process: string[]
  icon: typeof Compass
}

const SERVICE_PILLARS: ServicePillar[] = [
  {
    id: 'software',
    title: 'Software Engineering',
    tagline: 'From idea to production-ready software.',
    icon: Code2,
    problem:
      'Startups and SMEs frequently suffer from brittle MVPs, sluggish load times, and tangled codebases that force expensive rewrites as volume grows.',
    approach:
      'We design and engineer bespoke web applications, business platforms, and enterprise systems with clean domain boundaries and resilient data layers.',
    services: [
      'Custom Web Application Development',
      'Mobile App Development (iOS & Android)',
      'MVP Development for Early-Stage Startups',
      'SaaS Platform Engineering & Multi-Tenancy',
      'API Design & Microservice Integration',
      'Internal Tools, Portals & Operations Dashboards',
    ],
    capabilities: ['React & TypeScript', 'FastAPI / Node.js / Go', 'PostgreSQL & Redis', 'Automated Testing & CI/CD'],
    process: ['Architecture & UX Blueprint', 'Iterative Sprint Delivery', 'Automated QA & Security', 'Production Deployment'],
  },
  {
    id: 'data',
    title: 'Data & Business Intelligence',
    tagline: 'Turn business data into actionable insights.',
    icon: Database,
    problem:
      'Critical operational metrics are often trapped in disconnected spreadsheets, making executive forecasting slow and error-prone.',
    approach:
      'We unify transactional databases and third-party tools into automated pipelines and real-time intelligence dashboards.',
    services: [
      'Data Architecture & Warehouse Design',
      'Automated ETL / ELT Data Pipelines',
      'Executive BI & Reporting Dashboards',
      'Customer & Revenue Funnel Analytics',
      'Data Quality & Governance Frameworks',
      'Real-Time Operational Telemetry',
    ],
    capabilities: ['PostgreSQL / ClickHouse', 'Python Data Pipelines', 'Metric Layer Modeling', 'Automated Sync Jobs'],
    process: ['Source System Audit', 'Unified Schema Modeling', 'Pipeline Automation', 'Live Executive Dashboards'],
  },
  {
    id: 'ai',
    title: 'Artificial Intelligence & Automation',
    tagline: 'Practical AI that reduces repetitive work.',
    icon: Bot,
    problem:
      'Teams waste hours on manual document triage, repetitive support routing, and disconnected approval workflows.',
    approach:
      'We implement domain-grounded AI agents, retrieval-augmented generation (RAG), and human-in-the-loop workflow automation.',
    services: [
      'Custom AI Agents & Copilots',
      'Enterprise RAG Knowledge Systems',
      'Workflow & Process Automation',
      'Customer Triage & Support Routing',
      'Document & Invoice Intelligence',
      'Zero-Retention Enterprise AI Guardrails',
    ],
    capabilities: ['pgvector & Embeddings', 'Tool-Calling Agents', 'Human-in-the-Loop UI', 'Evaluation Benchmarks'],
    process: ['Workflow Bottleneck Audit', 'Grounded Context Indexing', 'Guardrail & Eval Setup', 'Production Rollout'],
  },
  {
    id: 'cloud',
    title: 'Technology Infrastructure',
    tagline: 'Resilient cloud, security, and ongoing management.',
    icon: Cloud,
    problem:
      'Unplanned downtime, manual deployments, and over-provisioned servers drain engineering time and inflate monthly cloud bills.',
    approach:
      'We architect hardened, cost-conscious cloud infrastructure with zero-downtime CI/CD, observability, and cybersecurity.',
    services: [
      'Cloud Architecture & Migration',
      'Zero-Downtime CI/CD Pipelines',
      'Container Orchestration & Scaling',
      'Cybersecurity & Access Hardening',
      'Database Backups & Disaster Recovery',
      '24/7 Monitoring & Technical Management',
    ],
    capabilities: ['Docker & Containers', 'Cloudflare Edge CDN', 'TLS 1.3 & AES-256', 'Prometheus & Grafana'],
    process: ['Infrastructure Audit', 'Hardened Topology Design', 'Automated Provisioning', 'Continuous Observability'],
  },
  {
    id: 'strategy',
    title: 'Technology Consulting',
    tagline: 'Start with the right technology decisions.',
    icon: Compass,
    problem:
      'Founders often burn runway building overly complex products or choosing stacks that fail to scale with commercial goals.',
    approach:
      'We align technical architecture directly with commercial milestones, eliminating architectural debt before code is written.',
    services: [
      'Startup Technology Strategy & Feasibility',
      'Product Strategy & MVP Scoping',
      'Technology Stack Selection',
      'Digital Transformation Roadmapping',
      'Technical Due Diligence & Audits',
      'Cloud Budget & Cost Trajectory Planning',
    ],
    capabilities: ['Architecture Decision Records', 'Domain-Driven Design', 'TCO Projections', 'Risk & Security Scoping'],
    process: ['Business Discovery', 'Technical Feasibility Review', 'Architecture Blueprint', 'Execution Roadmap'],
  },
  {
    id: 'teams',
    title: 'Fractional CTO & Tech Teams',
    tagline: 'Build the engineering capability you need to scale.',
    icon: Users,
    problem:
      'Hiring senior engineers without technical leadership leads to slow velocity, inconsistent standards, and vendor lock-in.',
    approach:
      'We provide fractional CTO leadership, technical hiring rubrics, and structured knowledge transfer to your internal team.',
    services: [
      'Fractional CTO Advisory',
      'Engineering Team Structuring & Hiring',
      'Technical Interview & Assessment Design',
      'Code Review & Engineering Standards',
      'Architecture Documentation & Handover',
      'Developer Onboarding & Mentorship',
    ],
    capabilities: ['Git & PR Standards', 'CI/CD Governance', 'Hiring Scorecards', 'Full IP Handover'],
    process: ['Capability Assessment', 'Role & Rubric Design', 'Guided Team Onboarding', 'Independent Handover'],
  },
]

export default function Services() {
  const { theme } = useTheme()
  const isDark = theme === 'dark'

  return (
    <div className="w-full overflow-x-clip bg-white dark:bg-[#080d1a] pb-20 transition-colors duration-200">
      {/* Full-Width Sky Hero Header */}
      <SkyPageHero
        eyebrow="Our Services"
        title="End-to-End Technology Capabilities"
        subtitle="Aqivo partners with startups, SMEs and established organisations across software engineering, data intelligence, AI automation, cloud infrastructure, and strategic consulting."
      >
        <div className="flex flex-wrap justify-center gap-2 pt-2">
          {SERVICE_PILLARS.map((p) => (
            <a
              key={p.id}
              href={`#${p.id}`}
              className="rounded-full bg-white/15 hover:bg-[#d2ff3a] hover:text-[#0f172a] backdrop-blur-md border border-white/25 px-4 py-2 text-xs font-semibold text-white transition"
            >
              {p.title}
            </a>
          ))}
        </div>
      </SkyPageHero>

      {/* Bento Pillars */}
      <div className="mx-auto max-w-6xl px-4 sm:px-6 pt-16 sm:pt-24 space-y-16 sm:space-y-20">
        {SERVICE_PILLARS.map((pillar, idx) => {
          const Icon = pillar.icon
          const isDarkBento = idx % 3 === 1
          return (
            <motion.section
              key={pillar.id}
              id={pillar.id}
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-60px' }}
              transition={{ duration: 0.45 }}
              className="scroll-mt-24 grid gap-5 lg:grid-cols-[1.15fr_1fr]"
            >
              {/* Left Summary Bento */}
              <div
                className={
                  isDarkBento
                    ? 'rounded-[28px] bg-[#111315] text-white p-7 sm:p-10 flex flex-col justify-between'
                    : 'rounded-[28px] bg-[#f4f5f7] dark:bg-[#0e1629] text-slate-900 dark:text-white p-7 sm:p-10 flex flex-col justify-between'
                }
              >
                <div>
                  <div className="flex items-center justify-between gap-4">
                    <span
                      className={
                        isDarkBento
                          ? 'grid size-12 place-items-center rounded-2xl bg-[#d2ff3a] text-[#0f172a]'
                          : 'grid size-12 place-items-center rounded-2xl bg-[#0a74cc] text-white'
                      }
                    >
                      <Icon className="size-6" />
                    </span>
                    <span
                      className={
                        isDarkBento
                          ? 'rounded-full bg-white/10 px-3.5 py-1 text-[11px] font-bold uppercase tracking-wider text-[#d2ff3a]'
                          : 'rounded-full bg-white dark:bg-white/10 px-3.5 py-1 text-[11px] font-bold uppercase tracking-wider text-[#0a74cc] dark:text-[#7fb7ff]'
                      }
                    >
                      0{idx + 1} · {pillar.tagline}
                    </span>
                  </div>

                  <h2 className="mt-7 text-2xl sm:text-4xl font-medium tracking-[-0.02em]">
                    {pillar.title}
                  </h2>

                  <div className="mt-6 space-y-4">
                    <div>
                      <p className={isDarkBento ? 'text-[11px] font-bold uppercase tracking-wider text-white/50' : 'text-[11px] font-bold uppercase tracking-wider text-slate-400'}>
                        The Challenge
                      </p>
                      <p className={isDarkBento ? 'mt-1 text-sm text-white/80 leading-relaxed' : 'mt-1 text-sm text-slate-600 dark:text-slate-300 leading-relaxed'}>
                        {pillar.problem}
                      </p>
                    </div>
                    <div>
                      <p className={isDarkBento ? 'text-[11px] font-bold uppercase tracking-wider text-[#d2ff3a]' : 'text-[11px] font-bold uppercase tracking-wider text-[#0a74cc] dark:text-[#7fb7ff]'}>
                        Aqivo Approach
                      </p>
                      <p className={isDarkBento ? 'mt-1 text-sm text-white/90 leading-relaxed' : 'mt-1 text-sm text-slate-700 dark:text-slate-200 leading-relaxed'}>
                        {pillar.approach}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="mt-8 pt-6 border-t border-black/10 dark:border-white/10 flex flex-wrap gap-2">
                  {pillar.capabilities.map((cap) => (
                    <span
                      key={cap}
                      className={
                        isDarkBento
                          ? 'rounded-full bg-white/10 px-3 py-1 text-[11px] font-medium text-white/85'
                          : 'rounded-full bg-white dark:bg-white/10 px-3 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200'
                      }
                    >
                      {cap}
                    </span>
                  ))}
                </div>
              </div>

              {/* Right Deliverables & Process Stack */}
              <div className="flex flex-col gap-5">
                <div className="flex-1 rounded-[28px] bg-[#f4f5f7] dark:bg-[#0e1629] p-7 sm:p-8">
                  <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400 mb-5">
                    Key Deliverables
                  </p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {pillar.services.map((srv) => (
                      <motion.div
                        key={srv}
                        whileHover={{ y: -2, scale: 1.01 }}
                        className="flex items-start gap-2.5 rounded-2xl bg-white dark:bg-[#080d1a] p-3.5 text-xs font-medium text-slate-800 dark:text-slate-200"
                      >
                        <CheckCircle2 className="size-4 text-[#0a74cc] dark:text-[#7fb7ff] shrink-0 mt-0.5" />
                        <span>{srv}</span>
                      </motion.div>
                    ))}
                  </div>
                </div>

                <div className="rounded-[28px] bg-[#d2ff3a] p-6 sm:p-7 text-[#0f172a] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#0f172a]/70">
                      Delivery Flow
                    </p>
                    <p className="mt-1 text-xs sm:text-sm font-semibold">
                      {pillar.process.join(' → ')}
                    </p>
                  </div>
                  <Link
                    to="/contact"
                    className="inline-flex items-center gap-2 rounded-full bg-[#0f172a] px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-white shrink-0 hover:opacity-90 transition"
                  >
                    <span>Discuss</span>
                    <ArrowUpRight className="size-3.5" />
                  </Link>
                </div>
              </div>
            </motion.section>
          )
        })}

        {/* Bottom Sky CTA */}
        <section className="pt-4">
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
              <h2 className="text-3xl sm:text-5xl font-medium tracking-[-0.03em] text-white leading-tight">
                Need a Tailored Combination of Services?
              </h2>
              <p className="text-sm sm:text-base text-white/90 leading-relaxed">
                Most engagements combine software engineering, data intelligence, and cloud architecture into cohesive,
                high-impact sprints.
              </p>
              <div className="pt-2">
                <Link
                  to="/contact"
                  className="inline-flex items-center gap-3 rounded-full bg-[#d2ff3a] hover:bg-[#dcff63] pl-6 pr-1.5 py-1.5 text-xs font-bold uppercase tracking-[0.12em] text-[#0f172a] shadow-lg transition active:scale-95"
                >
                  <span>Start a Conversation</span>
                  <span className="grid size-8 place-items-center rounded-full bg-[#0f172a] text-white">
                    <ArrowUpRight className="size-4" />
                  </span>
                </Link>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}
