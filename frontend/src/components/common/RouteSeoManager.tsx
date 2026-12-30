import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

interface SeoMeta {
  title: string
  description: string
  noindex?: boolean
}

const ORIGIN = 'https://www.aqivo.shop'

const ROUTE_SEO: Record<string, SeoMeta> = {
  '/': {
    title: 'Aqivo — Software Products, Financial Intelligence & AI Systems',
    description:
      'Aqivo builds practical software products—Aqivo Analytics, Aqivo Store, and Unitflow—plus scalable software, data infrastructure, and AI systems for growing businesses worldwide.',
  },
  '/products': {
    title: 'Software Products by Aqivo — Aqivo Analytics, Aqivo Store & Unitflow',
    description:
      'Explore Aqivo software products: Aqivo Analytics for financial & commercial intelligence, Aqivo Store for online commerce, and Unitflow for property portfolio management.',
  },
  '/products/aqivo-analytics': {
    title: 'Aqivo Analytics — Financial & Commercial Intelligence Platform',
    description:
      'Double-entry accounting, multi-branch FX consolidation, ETL data ingestion, cash-flow forecasting, and an AI Financial Analyst.',
  },
  '/products/unitflow': {
    title: 'Unitflow — Property & Rental Portfolio Management | Aqivo',
    description:
      'Organize rental portfolios, tenants, leases, rent collection, and maintenance operations in one centralized workspace.',
  },
  '/products/aqivo-store': {
    title: 'Aqivo Store — Online Storefronts & WhatsApp Commerce',
    description:
      'Launch mobile-first storefronts with inventory tracking, bookings, CRM, custom domains, and automated WhatsApp checkout.',
  },
  '/products/flowpilot-ai': {
    title: 'Aqivo Automate — Customer Support & Invoice Automation | Aqivo',
    description:
      'Automate customer complaint handling and supplier invoice reconciliation with deterministic policies, PO matching, and human approvals.',
  },
  '/products/aqivo-voice': {
    title: 'Aqivo Voice — Production-Grade African Voice AI Infrastructure | Aqivo',
    description:
      'Conversational telephony platform with Africa’s Talking integration, Groq & Hugging Face LLMs, real-time barge-in, and consent-gated campaigns.',
  },
  '/tools': {
    title: 'Free Business Tools — ROI Calculator, CSV Quality Checker & Financial Ratios | Aqivo',
    description:
      'Free interactive business tools: calculate automation ROI, audit CSV datasets for duplicates and missing values, and compute financial ratios.',
  },
  '/solutions': {
    title: 'Enterprise Solutions — Software, Data & AI Engineering | Aqivo',
    description:
      'End-to-end software architecture, multi-tenant SaaS platforms, data engineering, and applied AI solutions built for scale.',
  },
  '/services': {
    title: 'Engineering & Technology Services | Aqivo',
    description:
      'Custom product engineering, cloud architecture, data pipelines, and AI integration services for startups and enterprises.',
  },
  '/industries': {
    title: 'Industries We Serve — Retail, Real Estate, Finance & SaaS | Aqivo',
    description:
      'Industry-tailored software, analytics, and automation platforms for commerce, property management, financial services, and multi-branch teams.',
  },
  '/insights': {
    title: 'Engineering & Product Insights | Aqivo',
    description:
      'Perspectives on scalable software architecture, financial intelligence, AI engineering, and building resilient technology teams.',
  },
  '/about': {
    title: 'About Aqivo — Building the Technology Behind Growing Businesses',
    description:
      'Learn how Aqivo partners with founders and enterprises globally to build durable software products and technical foundations.',
  },
  '/contact': {
    title: 'Contact Aqivo — Start a Conversation',
    description:
      'Get in touch with Aqivo for software products, Aqivo Analytics onboarding, or enterprise technology partnerships.',
  },
  '/templates': {
    title: 'Storefront Templates | Aqivo Store',
    description:
      'Browse high-converting storefront templates built for modern retail, beauty, dining, and service brands.',
  },
  '/ethical-architecture': {
    title: 'Ethical Architecture & AI Governance | Aqivo',
    description:
      'How Aqivo designs transparent, accountable, and privacy-respecting software and AI systems.',
  },
  '/confidentiality-security': {
    title: 'Confidentiality & Security | Aqivo',
    description:
      'Multi-tenant isolation, credential encryption, audit logging, and security practices across Aqivo platforms.',
  },
}

const PRIVATE_PREFIXES = ['/aqivo-store/dashboard', '/admin', '/analytics-suite', '/login', '/register', '/reset-password', '/onboarding', '/verify-']

function upsertMeta(attr: 'name' | 'property', key: string, content: string) {
  let el = document.head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null
  if (!el) {
    el = document.createElement('meta')
    el.setAttribute(attr, key)
    document.head.appendChild(el)
  }
  el.setAttribute('content', content)
}

function upsertLink(rel: string, href: string, hreflang?: string) {
  const selector = hreflang
    ? `link[rel="${rel}"][hreflang="${hreflang}"]`
    : `link[rel="${rel}"]:not([hreflang])`
  let el = document.head.querySelector(selector) as HTMLLinkElement | null
  if (!el) {
    el = document.createElement('link')
    el.setAttribute('rel', rel)
    if (hreflang) el.setAttribute('hreflang', hreflang)
    document.head.appendChild(el)
  }
  el.setAttribute('href', href)
}

export function RouteSeoManager() {
  const { pathname } = useLocation()

  useEffect(() => {
    const cleanPath = pathname === '/' ? '/' : pathname.replace(/\/+$/, '')
    const isPrivate = PRIVATE_PREFIXES.some((p) => cleanPath.startsWith(p))
    const meta = ROUTE_SEO[cleanPath] ?? {
      title: isPrivate ? 'Aqivo Workspace' : 'Aqivo — Technology Partner for Growing Businesses',
      description:
        'Aqivo builds practical software products, commercial financial intelligence, and AI systems for businesses worldwide.',
      noindex: isPrivate,
    }

    const canonicalUrl = `${ORIGIN}${cleanPath === '/' ? '/' : cleanPath}`
    document.title = meta.title
    upsertMeta('name', 'description', meta.description)
    upsertMeta(
      'name',
      'robots',
      meta.noindex || isPrivate
        ? 'noindex, nofollow'
        : 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
    )
    upsertMeta('property', 'og:title', meta.title)
    upsertMeta('property', 'og:description', meta.description)
    upsertMeta('property', 'og:url', canonicalUrl)
    upsertMeta('name', 'twitter:title', meta.title)
    upsertMeta('name', 'twitter:description', meta.description)
    upsertMeta('name', 'twitter:url', canonicalUrl)

    upsertLink('canonical', canonicalUrl)
    upsertLink('alternate', canonicalUrl, 'en')
    upsertLink('alternate', canonicalUrl, 'x-default')
  }, [pathname])

  return null
}
