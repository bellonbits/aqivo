import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  ShoppingBagIcon as ShoppingBag,
  TruckIcon as Truck,
  CreditCardIcon as CreditCard,
  AcademicCapIcon as GraduationCap,
  HeartIcon as HeartPulse,
  BuildingOfficeIcon as Building,
  BriefcaseIcon as Briefcase,
  Square3Stack3DIcon as Layers,
  CodeBracketIcon as Code2,
  CheckCircleIcon as CheckCircle2,
  ArrowRightIcon as ArrowRight,
} from '@heroicons/react/24/outline'
import { SkyPageHero } from '@/components/layout/SkyHeader'

const INDUSTRIES = [
  {
    name: 'E-commerce & Retail',
    icon: ShoppingBag,
    color: '#0a74cc',
    image: '/img/retail-1.webp',
    challenge:
      'High cart abandonment, chaotic inventory tracking across multiple branches, manual WhatsApp receipt verification, and order fulfillment errors.',
    solution:
      'Integrated digital storefronts, automated payment webhooks (M-Pesa / cards), live multi-location stock synchronization, and customer WhatsApp tracking.',
    capabilities: ['Dynamic Inventory Management', 'Automated Payment Reconciliation', 'Delivery & Dispatch Tracking', 'Customer Re-engagement Workflows'],
  },
  {
    name: 'Logistics & Supply Chain',
    icon: Truck,
    color: '#3b82f6',
    image: '/img/auto-1.webp',
    challenge:
      'Fragmented driver communications, lack of real-time route visibility, manual paper waybills, and slow dispute resolution on delivered packages.',
    solution:
      'Fleet coordination portals, automated customer notification webhooks, barcode scanning check-ins, and digital proof-of-delivery systems.',
    capabilities: ['Driver Dispatch Portals', 'Automated SMS / WhatsApp Status Updates', 'Waybill & Barcode Systems', 'Real-Time Delivery Auditing'],
  },
  {
    name: 'Financial Services & FinTech',
    icon: CreditCard,
    color: '#10b981',
    image: '/img/professional-4.webp',
    challenge:
      'Strict regulatory compliance, audit logging requirements, secure customer authentication, and resilient transaction processing without double-charges.',
    solution:
      'Idempotent transactional APIs, secure tokenized user authentication, automated double-entry ledger design, and real-time fraud alert monitoring.',
    capabilities: ['Idempotent Payment APIs', 'Double-Entry Ledger Architecture', 'Role-Based Access Control (RBAC)', 'Comprehensive Audit Trails'],
  },
  {
    name: 'Education & EdTech',
    icon: GraduationCap,
    color: '#f59e0b',
    image: '/img/education-1.webp',
    challenge:
      'Disjointed student tracking, manual fee verification via bank slips, clunky content delivery on mobile devices, and poor student engagement metrics.',
    solution:
      'Mobile-optimized learning portals, automated fee reconciliation via mobile money APIs, automated attendance tracking, and parent communication channels.',
    capabilities: ['Mobile-First Course Portals', 'Automated School Fee Reconciliation', 'Student Progress Dashboards', 'Automated Parent Alerts'],
  },
  {
    name: 'Healthcare & Clinics',
    icon: HeartPulse,
    color: '#f43f5e',
    image: '/img/clinic-1.webp',
    challenge:
      'High patient no-show rates, disorganized appointment schedules, insecure patient records, and chaotic consultation follow-ups.',
    solution:
      'Self-service 24/7 appointment booking engines, automated WhatsApp appointment reminders, specialist schedule management, and secure patient intake.',
    capabilities: ['Automated Appointment Reminders', 'Specialist Capacity Scheduling', 'Secure Digital Intake Forms', 'Upfront Consultation Deposits'],
  },
  {
    name: 'Real Estate & PropTech',
    icon: Building,
    color: '#06b6d4',
    image: '/img/real-estate-1.webp',
    challenge:
      'Unstructured lead capture from social media ads, manual tenant rent tracking, slow maintenance request dispatching, and paper receipts.',
    solution:
      'Centralized property inquiry dashboards, automated rent reminder webhooks, tenant maintenance ticketing, and automated digital receipts.',
    capabilities: ['Lead Capture & Inquiry Routing', 'Automated Rent Invoicing & Receipts', 'Maintenance Ticket Workflows', 'Property Catalog Portals'],
  },
  {
    name: 'Professional Services',
    icon: Briefcase,
    color: '#8b5cf6',
    image: '/img/professional-1.webp',
    challenge:
      'Consultants and agencies losing billable hours to manual invoicing, back-and-forth client scheduling, and fragmented project status updates.',
    solution:
      'Unified client portals with calendar booking, automated upfront retainer invoicing, file delivery storage, and milestone approval dashboards.',
    capabilities: ['Client Booking Calendars', 'Milestone Invoicing & Approvals', 'Client Document Portals', 'Automated Follow-Up Workflows'],
  },
  {
    name: 'Multi-Sided Marketplaces',
    icon: Layers,
    color: '#ec4899',
    image: '/img/retail-4.webp',
    challenge:
      'Balancing buyer and seller trust, complex commission splits, multi-vendor payouts, and search latency across large product catalogs.',
    solution:
      'Robust multi-tenant marketplace architectures, automated escrow or split-settlement workflows, vendor management dashboards, and fast search indexing.',
    capabilities: ['Multi-Vendor Admin Portals', 'Split Payment Architectures', 'Optimized Catalog Search', 'Review & Verification Engines'],
  },
  {
    name: 'B2B SaaS Platforms',
    icon: Code2,
    color: '#14b8a6',
    image: '/img/professional-3.webp',
    challenge:
      'Managing tenant data isolation, user seat billing, rate limiting, granular role permissions, and API telemetry as customer companies scale.',
    solution:
      'Multi-tenant database architectures (shared database with tenant isolation or schema-per-tenant), automated subscription billing, and real-time telemetry.',
    capabilities: ['Multi-Tenant Data Isolation', 'Subscription & Usage-Based Billing', 'Enterprise RBAC & SSO', 'API Rate Limiting & Telemetry'],
  },
]

export default function Industries() {
  return (
    <div className="space-y-20 sm:space-y-28 pb-24">
      {/* Full-Width Sky Hero Header */}
      <SkyPageHero
        eyebrow="Vertical Domain Architectures"
        title="Technology Solutions Designed Around Your Business Model"
        subtitle="Technology should fit your operational workflow—not the other way around. We design system architectures, databases, and automated workflows tailored to the specific economics and operational realities of your industry."
      />

      {/* Industries Grid with Photographic Headers */}
      <section className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {INDUSTRIES.map((ind, idx) => {
            const Icon = ind.icon
            return (
              <motion.div
                key={ind.name}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.35, delay: (idx % 3) * 0.1 }}
                className="bg-[#f4f5f7] dark:bg-[#0e1629] group flex flex-col justify-between overflow-hidden rounded-3xl shadow-xs transition-all duration-300 hover:-translate-y-1"
              >
                <div>
                  {/* Photo Header */}
                  <div className="relative aspect-[16/9] w-full overflow-hidden bg-black">
                    <img
                      src={ind.image}
                      alt={`${ind.name} architectural context`}
                      loading="lazy"
                      decoding="async"
                      className="size-full object-cover transition-transform duration-700 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-black/60" />
                    
                    <div className="absolute bottom-3 left-4 right-4 flex items-center gap-3 text-white">
                      <div
                        className="grid size-10 place-items-center rounded-xl text-white shadow-md shrink-0 backdrop-blur-xs"
                        style={{ backgroundColor: ind.color }}
                      >
                        <Icon className="size-5" />
                      </div>
                      <h2 className="text-lg font-bold leading-tight text-white drop-shadow-xs">{ind.name}</h2>
                    </div>
                  </div>

                  <div className="p-6 space-y-4">
                    <div className="rounded-2xl bg-white dark:bg-[#080d1a] p-4">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                        Common Bottleneck
                      </p>
                      <p className="text-xs theme-muted leading-relaxed font-normal">{ind.challenge}</p>
                    </div>

                    <div className="rounded-2xl bg-[#0a74cc]/10 p-4">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[#0a74cc] dark:text-[#7fb7ff] mb-1">
                        Aqivo Architecture
                      </p>
                      <p className="text-xs theme-muted leading-relaxed font-normal">{ind.solution}</p>
                    </div>

                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider theme-muted mb-2">
                        Key Capabilities
                      </p>
                      <ul className="space-y-1.5 text-xs theme-muted">
                        {ind.capabilities.map((cap) => (
                          <li key={cap} className="flex items-center gap-2">
                            <CheckCircle2 className="size-3.5 text-[#0a74cc] shrink-0" />
                            <span>{cap}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>

                <div className="p-6 pt-0 border-t border-slate-200 dark:border-white/10 mt-2">
                  <div className="pt-4">
                    <Link
                      to={`/contact?industry=${encodeURIComponent(ind.name)}`}
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0a74cc] hover:underline transition-colors"
                    >
                      <span>Discuss {ind.name} architecture</span>
                      <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-1" />
                    </Link>
                  </div>
                </div>
              </motion.div>
            )
          })}
        </div>
      </section>

      {/* Domain Consultation CTA */}
      <section className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="rounded-3xl bg-[#0a74cc] dark:bg-[#04111f] p-8 sm:p-14 text-center text-white shadow-sm relative overflow-hidden">
          <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-white">Operating in a Highly Specialized Sector?</h2>
          <p className="mx-auto mt-3 max-w-xl text-sm sm:text-base text-white/95 font-normal">
            If your industry has bespoke regulatory requirements, proprietary hardware integrations, or specialized
            data pipelines, our architecture team will deconstruct your technical requirements from first principles.
          </p>
          <div className="mt-8 flex justify-center">
            <Link
              to="/contact"
              className="rounded-full bg-[#d2ff3a] text-[#0f172a] px-8 py-3.5 text-sm sm:text-base font-bold shadow-xs transition hover:bg-[#dcff63] hover:scale-105 active:scale-95"
            >
              Start Industry Discovery
            </Link>
          </div>
        </div>
      </section>
    </div>
  )
}
