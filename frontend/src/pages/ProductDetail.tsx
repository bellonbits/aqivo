import { useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import {
  ArrowRightIcon,
  ArrowUpRightIcon,
  CheckCircleIcon,
  ChevronDownIcon,
} from '@heroicons/react/24/outline'
import { SkyPageHero } from '@/components/layout/SkyHeader'

interface ProductSpec {
  slug: string
  name: string
  eyebrow: string
  headline: string
  subtitle: string
  ctaLabel: string
  ctaTo: string
  external?: boolean
  features: { title: string; desc: string }[]
  useCases: string[]
  integrations: string[]
  faqs: { q: string; a: string }[]
}

const PRODUCT_SPECS: Record<string, ProductSpec> = {
  'aqivo-analytics': {
    slug: 'aqivo-analytics',
    name: 'Aqivo Analytics',
    eyebrow: 'Aqivo Product · Business & Financial Intelligence',
    headline: 'Consolidated Commercial & Financial Intelligence',
    subtitle:
      'Unify multi-branch data, automate double-entry financial statements, detect expense anomalies, and forecast cash flow with an AI Financial Analyst.',
    ctaLabel: 'Open Aqivo Analytics',
    ctaTo: '/analytics-suite',
    features: [
      { title: 'Double-Entry General Ledger', desc: 'Enforced debits == credits validation, Chart of Accounts, AR/AP tracking, budgets, and fiscal period locking.' },
      { title: 'Automated Financial Statements', desc: 'Real-time Profit & Loss, Balance Sheet, Cash Flow, and financial ratios computed from validated records.' },
      { title: 'Extensible ETL & Deduplication', desc: 'Ingest CSV, Excel (.xlsx), REST APIs, PostgreSQL, and MySQL with SHA-256 duplicate prevention.' },
      { title: 'Multi-Branch FX Consolidation', desc: 'Normalize subsidiary financials into a target currency with inter-company elimination support.' },
      { title: 'Forecasting & Anomaly Detection', desc: 'Multi-scenario cash-flow projections and statistical z-score expense anomaly alerts.' },
      { title: 'Board-Ready Exports & BI API', desc: 'Export PDF, Excel, and CSV reports or connect PowerBI/ERP systems via scoped API keys.' },
    ],
    useCases: [
      'SMEs and multi-branch enterprises consolidating branch revenue and expenses into one ledger.',
      'Finance teams automating monthly P&L, Balance Sheet, and Cash Flow preparation.',
      'Executives tracking custom KPI targets, overdue receivables, and 6-month cash runway.',
    ],
    integrations: ['CSV / Excel (.xlsx)', 'PostgreSQL', 'MySQL', 'REST APIs', 'Scoped External BI API (X-Aqivo-Api-Key)', 'PDF / XLSX / CSV Exports'],
    faqs: [
      { q: 'Does Aqivo Analytics enforce real accounting rules?', a: 'Yes. Journal entries require balanced debits and credits, and closed fiscal periods block backdated mutations.' },
      { q: 'Can we connect multiple branches and currencies?', a: 'Yes. Branches, departments, currency exchange rates, and inter-company eliminations are built in.' },
      { q: 'How are database and API credentials stored?', a: 'Connector secrets and webhook keys are encrypted at rest in the Aqivo vault and masked in API responses.' },
    ],
  },
  unitflow: {
    slug: 'unitflow',
    name: 'Unitflow',
    eyebrow: 'Aqivo Product · Property Management',
    headline: 'Property Management, Simplified.',
    subtitle:
      'Organize rental portfolios, manage tenants, streamline leases, rent collection, and maintenance from one centralized workspace.',
    ctaLabel: 'Explore Unitflow',
    ctaTo: 'http://143.198.30.249:8088/',
    external: true,
    features: [
      { title: 'Portfolio & Unit Registry', desc: 'Structure buildings, properties, and individual rental units with occupancy status.' },
      { title: 'Tenant & Lease Management', desc: 'Maintain tenant profiles, unit assignments, lease terms, and tenancy history.' },
      { title: 'Rent Collection & Operations', desc: 'Track rent schedules, payments, maintenance requests, and property documents.' },
      { title: 'AI-Assisted Performance Insights', desc: 'Monitor occupancy, collection rates, and portfolio yield from one dashboard.' },
    ],
    useCases: [
      'Residential and commercial landlords managing multi-unit buildings.',
      'Property management agencies overseeing multiple owner portfolios.',
      'Real estate operators replacing spreadsheets with auditable tenancy records.',
    ],
    integrations: ['Centralized Tenant Records', 'Maintenance Ticketing', 'Document Storage', 'Financial Performance Reporting'],
    faqs: [
      { q: 'Who is Unitflow built for?', a: 'Property owners, landlords, and property management teams managing multi-unit rental portfolios.' },
      { q: 'Can we manage multiple buildings in one workspace?', a: 'Yes. Unitflow organizes buildings, individual units, and tenant assignments under a single centralized account.' },
    ],
  },
  'aqivo-store': {
    slug: 'aqivo-store',
    name: 'Aqivo Store',
    eyebrow: 'Aqivo Product · Digital Commerce',
    headline: 'Online Storefronts & WhatsApp Commerce',
    subtitle:
      'Move from manual chat selling to a fast, searchable storefront with inventory, bookings, CRM, and automated WhatsApp checkout.',
    ctaLabel: 'Launch Aqivo Store',
    ctaTo: '/register',
    features: [
      { title: 'Custom Storefront & Templates', desc: 'Launch a mobile-first storefront with custom domains, SEO metadata, and clean themes.' },
      { title: 'Catalog, Variants & Inventory', desc: 'Manage products, pricing, stock tracking, low-stock alerts, and collections.' },
      { title: 'Bookings, Leads & CRM', desc: 'Accept service appointments, capture customer leads, and manage repeat buyers.' },
      { title: 'WhatsApp & Order Workflows', desc: 'Route customer orders directly into structured order management and notifications.' },
    ],
    useCases: [
      'Retail brands moving from Instagram/WhatsApp DMs to structured online ordering.',
      'Clinics, salons, and service businesses accepting online bookings.',
      'Growing merchants tracking orders, customers, and storefront analytics in one dashboard.',
    ],
    integrations: ['Custom Domains & SSL', 'WhatsApp Order Routing', 'SEO Sitemaps & Structured Data', 'Storefront Analytics'],
    faqs: [
      { q: 'Do I need coding skills to launch Aqivo Store?', a: 'No. Choose a template, add your products or services, and publish immediately.' },
      { q: 'Can I use my own domain name?', a: 'Yes. Custom domain binding and automatic SEO metadata are built into the dashboard.' },
    ],
  },
  'flowpilot-ai': {
    slug: 'flowpilot-ai',
    name: 'Aqivo Automate',
    eyebrow: 'Aqivo Product · Operations Automation',
    headline: 'Automate Business Operations. Keep Humans in Control.',
    subtitle:
      'Automate customer complaint handling and supplier invoice reconciliation with deterministic business policies, PO matching, and human approval workflows.',
    ctaLabel: 'Open Aqivo Automate',
    ctaTo: '/flowpilot',
    features: [
      { title: 'Customer Complaint Automation', desc: 'Deduplicate inbound emails, classify across 9 complaint categories, match orders, and draft policy-compliant replies.' },
      { title: 'Supplier Invoice & PO Matching', desc: 'Extract invoice fields from PDF/text documents, detect duplicates, validate VAT arithmetic, and reconcile Purchase Orders.' },
      { title: 'Centralized Human Approvals', desc: 'Explicit state-machine approval queue preventing unauthorized financial actions or duplicate decisions.' },
      { title: 'Provider-Independent AI Engine', desc: 'Switch between OpenAI, Anthropic, and Groq adapters with schema validation, prompt-injection defense, and cost logging.' },
      { title: 'Encrypted Integrations & Outbox', desc: 'Connect Gmail, Outlook, IMAP, Shopify, WooCommerce, accounting systems, and S3 with vault-encrypted credentials.' },
      { title: 'Resilience & Auditability', desc: 'Circuit breakers, rate limiting, idempotency keys, transactional outbox, and append-only audit logs.' },
    ],
    useCases: [
      'Operations & support teams automating high-volume refund, damaged-item, and delivery enquiries.',
      'Accounts payable teams eliminating manual invoice data entry and catching PO discrepancies early.',
      'Enterprises requiring strict human-in-the-loop approval limits and full AI execution audit trails.',
    ],
    integrations: ['Gmail API', 'Microsoft Graph', 'IMAP', 'Shopify & WooCommerce', 'OpenAI / Anthropic / Groq', 'S3 & Accounting Systems'],
    faqs: [
      { q: 'Can AI issue refunds or approve invoices on its own?', a: 'No financial action is executed without deterministic policy checks and configured human approval limits.' },
      { q: 'Are OAuth tokens and LLM API keys ever exposed to the frontend?', a: 'Never. All credentials are encrypted at rest in the backend vault and masked in API responses.' },
    ],
  },
  'aqivo-voice': {
    slug: 'aqivo-voice',
    name: 'Aqivo Voice',
    eyebrow: 'Aqivo Product · African Voice AI Infrastructure',
    headline: 'Every Call. Understood. Every Conversation. Intelligent.',
    subtitle:
      'Production-grade multi-tenant Voice AI platform built for African markets with Africa’s Talking telephony, Groq & Hugging Face LLMs, real-time barge-in, and consent-gated outbound campaigns.',
    ctaLabel: 'Open Aqivo Voice',
    ctaTo: '/voice',
    features: [
      { title: 'Africa’s Talking VXML & SIP Bridge', desc: 'Inbound/outbound call control via Voice XML webhooks and SIP/RTP WebSocket streaming with instant human transfer.' },
      { title: 'Voice Orchestration Engine', desc: 'Modular VAD, Whisper STT, Groq/Hugging Face LLM failover, and ElevenLabs TTS with barge-in task cancellation.' },
      { title: 'AI Agent Studio & Versioning', desc: 'Configure personalities, greetings, knowledge bases, business tools, and publish immutable versioned snapshots.' },
      { title: 'African Language Matrix', desc: 'Structured readiness tracking across English, Kiswahili, Sheng, Nigerian Pidgin, Yoruba, Hausa, Amharic, Zulu, and French.' },
      { title: 'Consent-Gated Outbound Campaigns', desc: 'Timezone windows, suppression lists, opt-out enforcement, and idempotent campaign scheduling.' },
      { title: 'Dual-Sided Usage Metering', desc: 'Track billable minutes, STT seconds, LLM tokens, TTS characters, provider costs, and customer billing separately.' },
    ],
    useCases: [
      'Customer support and appointment booking lines handling high-volume inbound calls in African languages.',
      'Finance and operations teams running consent-verified payment reminder and renewal campaigns.',
      'Enterprises requiring strict tool approval guardrails, call transcripts, and multi-tenant isolation.',
    ],
    integrations: ["Africa's Talking Voice", 'Groq & Hugging Face', 'Whisper STT', 'ElevenLabs TTS', 'Silero / WebRTC VAD', 'WebSocket Audio Stream'],
    faqs: [
      { q: 'How does Aqivo Voice handle Africa’s Talking webhooks?', a: 'It supports turn-based Voice XML (<Record>, <Say>, <Play>, <Dial>) out of the box and SIP/WebSocket streaming for real-time media bridges.' },
      { q: 'Can voice agents trigger financial refunds without approval?', a: 'No. Sensitive tools are gated by human approval rules and logged as BLOCKED_APPROVAL unless authorized.' },
    ],
  },
}

export default function ProductDetail() {
  const { slug } = useParams<{ slug: string }>()
  const [openFaq, setOpenFaq] = useState<number | null>(0)
  const product = slug ? PRODUCT_SPECS[slug] : undefined

  if (!product) return <Navigate to="/products" replace />

  return (
    <div className="bg-white dark:bg-[#080d1a]">
      <SkyPageHero eyebrow={product.eyebrow} title={product.headline} subtitle={product.subtitle} />

      <div className="mx-auto max-w-6xl px-4 sm:px-6 py-16 space-y-16">
        {/* Top Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-[#f4f5f7] dark:bg-[#0e1629] p-6 sm:p-8">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#0a74cc] dark:text-[#7fb7ff]">
              {product.name}
            </p>
            <h2 className="mt-1 text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
              Ready to see {product.name} in action?
            </h2>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              to={
                product.slug === 'aqivo-store'
                  ? '/store/auth'
                  : product.slug === 'unitflow'
                    ? '/unitflow/auth'
                    : product.slug === 'aqivo-analytics'
                      ? '/analytics-suite/auth'
                      : product.slug === 'flowpilot-ai'
                        ? '/flowpilot/auth'
                        : '/voice/auth'
              }
              className="rounded-full border border-slate-300 dark:border-white/20 px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-white hover:bg-white dark:hover:bg-white/10 transition"
            >
              Register / Sign In
            </Link>
            {product.external ? (
              <a
                href={product.ctaTo}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-full bg-[#d2ff3a] px-6 py-3 text-xs font-bold uppercase tracking-wider text-[#0f172a]"
              >
                {product.ctaLabel} <ArrowUpRightIcon className="size-4" />
              </a>
            ) : (
              <Link
                to={product.ctaTo}
                className="inline-flex items-center gap-2 rounded-full bg-[#0a74cc] px-6 py-3 text-xs font-bold uppercase tracking-wider text-white"
              >
                {product.ctaLabel} <ArrowRightIcon className="size-4" />
              </Link>
            )}
            <Link
              to="/contact"
              className="inline-flex items-center gap-2 rounded-full border border-slate-300 dark:border-white/20 px-6 py-3 text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-white"
            >
              Book a Consultation
            </Link>
          </div>
        </div>

        {/* Capabilities Grid */}
        <section>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white mb-6">Core Capabilities</h2>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {product.features.map((f) => (
              <div
                key={f.title}
                className="rounded-2xl border border-slate-200 dark:border-white/10 p-6 bg-white dark:bg-[#0e1629]"
              >
                <h3 className="text-base font-bold text-slate-900 dark:text-white">{f.title}</h3>
                <p className="mt-2 text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{f.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Use Cases & Integrations */}
        <section className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-3xl bg-[#f4f5f7] dark:bg-[#0e1629] p-7">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white mb-4">Who It Is Built For</h2>
            <ul className="space-y-3 text-xs sm:text-sm text-slate-700 dark:text-slate-300">
              {product.useCases.map((u) => (
                <li key={u} className="flex items-start gap-2.5">
                  <CheckCircleIcon className="size-5 shrink-0 text-[#0a74cc]" />
                  <span>{u}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-3xl bg-[#f4f5f7] dark:bg-[#0e1629] p-7">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white mb-4">Supported Integrations &amp; Architecture</h2>
            <div className="flex flex-wrap gap-2">
              {product.integrations.map((item) => (
                <span
                  key={item}
                  className="rounded-full bg-white dark:bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200 border border-slate-200/80 dark:border-white/10"
                >
                  {item}
                </span>
              ))}
            </div>
          </div>
        </section>

        {/* FAQs */}
        <section>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white mb-5">Frequently Asked Questions</h2>
          <div className="space-y-3">
            {product.faqs.map((faq, idx) => (
              <div
                key={faq.q}
                className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0e1629] overflow-hidden"
              >
                <button
                  onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
                  className="flex w-full items-center justify-between px-6 py-4 text-left text-sm font-bold text-slate-900 dark:text-white"
                >
                  <span>{faq.q}</span>
                  <ChevronDownIcon className={`size-4 transition-transform ${openFaq === idx ? 'rotate-180' : ''}`} />
                </button>
                {openFaq === idx && (
                  <p className="px-6 pb-4 text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    {faq.a}
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  )
}
