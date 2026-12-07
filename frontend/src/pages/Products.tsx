import { Link } from 'react-router-dom'
import {
  ShoppingBagIcon as ShoppingBag,
  ArrowRightIcon as ArrowRight,
  CheckCircleIcon as CheckCircle2,
  ChatBubbleLeftRightIcon as MessageCircle,
  CreditCardIcon as CreditCard,
  ChartBarIcon as BarChart3,
  CpuChipIcon as Bot,
  CloudIcon as Cloud,
  UsersIcon as Users,
  BuildingOffice2Icon as Building2,
  ArrowUpRightIcon as ArrowUpRight,
} from '@heroicons/react/24/outline'
import { SkyPageHero } from '@/components/layout/SkyHeader'

export default function Products() {
  return (
    <div className="space-y-20 sm:space-y-28 pb-24">
      {/* Full-Width Sky Hero Header */}
      <SkyPageHero
        eyebrow="Aqivo Product Ecosystem"
        title="Software Products by Aqivo"
        subtitle="Alongside our strategic technology advisory and custom software engineering, Aqivo builds specialized software products designed to solve concrete operational and commercial hurdles."
      />

      {/* Flagship Product: Aqivo Store */}
      <section className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="bg-[#f4f5f7] dark:bg-[#0e1629] relative overflow-hidden rounded-3xl shadow-sm">
          {/* Top Banner */}
          <div className="bg-[#0a74cc] px-6 py-4 text-white flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider font-mono">
              <span className="flex size-2 rounded-full bg-white animate-pulse" />
              <span>Available Now — Flagship Product</span>
            </div>
            <span className="text-xs text-white/90 font-mono">Built for modern retailers, clinics, and service brands</span>
          </div>

          <div className="p-8 sm:p-14">
            <div className="grid items-center gap-10 lg:grid-cols-[1.3fr_1fr]">
              <div className="space-y-6">
                <div className="inline-flex items-center gap-2 rounded-2xl bg-[#0a74cc]/10 px-4 py-2 border border-[#0a74cc]/30">
                  <ShoppingBag className="size-6 text-[#0a74cc]" />
                  <span className="text-xl font-bold text-[#0a74cc]">Aqivo Store</span>
                </div>

                <h2 className="text-2xl sm:text-4xl font-extrabold leading-tight text-slate-900 dark:text-white">
                  Turn Your Physical Business Into an Automated Digital Store.
                </h2>

                <p className="text-sm sm:text-base theme-muted leading-relaxed font-normal">
                  Aqivo Store is a modern digital storefront and ordering platform that helps merchants seamlessly
                  transition from chaotic WhatsApp-only selling to a streamlined, automated online commerce workflow.
                </p>

                {/* Journey Concept */}
                <div className="bg-white dark:bg-[#080d1a] rounded-xl p-4">
                  <p className="text-[11px] font-mono font-bold uppercase tracking-wider theme-muted mb-2">
                    The Transition Model
                  </p>
                  <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm font-bold">
                    <span className="bg-[#f4f5f7] dark:bg-[#0e1629] rounded-md px-3 py-1.5">Physical Shop</span>
                    <span className="text-[#0a74cc]">→</span>
                    <span className="rounded-md bg-[#0a74cc] text-white px-3 py-1.5 shadow-sm">Aqivo Store Platform</span>
                    <span className="text-[#0a74cc]">→</span>
                    <span className="bg-[#f4f5f7] dark:bg-[#0e1629] rounded-md px-3 py-1.5">Modern Online Store</span>
                  </div>
                </div>

                {/* Core Features */}
                <div>
                  <h3 className="text-xs font-mono font-bold uppercase tracking-wider theme-muted mb-3">
                    Key Features & Capabilities
                  </h3>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {[
                      {
                        title: 'Digital Storefront',
                        desc: 'Clean mobile-first catalog with products, categories, photos, and live stock counts.',
                      },
                      {
                        title: 'Product & Inventory Management',
                        desc: 'Easily add variants, sizes, colors, and automate stock reduction on completed sales.',
                      },
                      {
                        title: 'Automated WhatsApp Ordering',
                        desc: 'Customers submit itemized carts that arrive formatted with delivery and payment details.',
                      },
                      {
                        title: 'Direct Payment Integration',
                        desc: 'Accept M-Pesa STK prompts, till numbers, paybills, and card processing without hidden fees.',
                      },
                      {
                        title: 'Customer & Order Tracking',
                        desc: 'Manage fulfillment status, rider dispatches, and automated customer order tracking links.',
                      },
                      {
                        title: 'Social Sharing & QR Codes',
                        desc: 'Generate printable QR codes for posters and tracked links for Instagram, TikTok, and WhatsApp.',
                      },
                    ].map((feat) => (
                      <div key={feat.title} className="bg-white dark:bg-[#080d1a] rounded-xl p-3.5 transition">
                        <div className="flex items-center gap-2 text-xs font-bold text-inherit">
                          <CheckCircle2 className="size-3.5 text-[#0a74cc] shrink-0" />
                          <span>{feat.title}</span>
                        </div>
                        <p className="mt-1 text-xs theme-muted leading-normal font-normal">{feat.desc}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* CTAs */}
                <div className="pt-2 flex flex-wrap items-center gap-4">
                  <Link
                    to="/register"
                    className="btn-brand inline-flex items-center gap-2 rounded-full px-7 py-3 text-sm font-bold shadow-lg transition hover:scale-[1.02] active:scale-95"
                  >
                    <span>Launch an Aqivo Store</span>
                    <ArrowRight className="size-4" />
                  </Link>
                  <Link
                    to="/templates"
                    className="btn-dark inline-flex items-center gap-2 rounded-full px-6 py-3 text-sm font-semibold transition"
                  >
                    <span>Browse Storefront Designs</span>
                  </Link>
                </div>
              </div>

              {/* Product Visual / Specs Showcase */}
              <div className="bg-white dark:bg-[#080d1a] rounded-3xl p-6 shadow-xs space-y-4 overflow-hidden">
                <div className="relative aspect-[16/10] overflow-hidden rounded-2xl border border-slate-200 dark:border-white/10 bg-black">
                  <img
                    src="/img/retail-2.webp"
                    alt="Aqivo Store merchant retail experience"
                    loading="lazy"
                    decoding="async"
                    className="size-full object-cover"
                  />
                  <div className="absolute inset-0 bg-black/60" />
                  <div className="absolute top-3 left-3">
                    <span className="rounded-full bg-[#0a74cc] px-2.5 py-0.5 text-[10px] font-bold text-white shadow-xs font-mono">
                      Live Storefront
                    </span>
                  </div>
                  <div className="absolute bottom-3 left-3 right-3 text-white flex items-center justify-between">
                    <div>
                      <p className="text-[11px] text-[#0a74cc] font-mono">Merchant Experience</p>
                      <p className="text-sm font-bold">Smart Digital Inventory</p>
                    </div>
                    <span className="rounded-lg bg-black/60 backdrop-blur-md px-2 py-1 text-[11px] font-semibold text-white border border-white/10">
                      Instant WhatsApp Cart
                    </span>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="bg-[#f4f5f7] dark:bg-[#0e1629] rounded-xl p-3.5 shadow-2xs">
                    <p className="text-xs theme-muted font-mono">Storefront Domain</p>
                    <p className="text-base font-bold text-inherit mt-0.5">aqivo.shop/yourbusiness</p>
                    <p className="text-xs text-[#0a74cc] font-semibold mt-1 font-mono">Or custom domain (e.g. yourbrand.co.ke)</p>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="bg-[#f4f5f7] dark:bg-[#0e1629] rounded-xl p-3 shadow-2xs">
                      <MessageCircle className="size-4 text-[#0a74cc] dark:text-[#7fb7ff] mb-1" />
                      <p className="text-xs font-bold text-inherit">WhatsApp Engine</p>
                      <p className="text-[11px] theme-muted mt-0.5">Itemized carts & automated customer receipts</p>
                    </div>
                    <div className="bg-[#f4f5f7] dark:bg-[#0e1629] rounded-xl p-3 shadow-2xs">
                      <CreditCard className="size-4 text-[#0a74cc] mb-1" />
                      <p className="text-xs font-bold text-inherit">Direct Payments</p>
                      <p className="text-[11px] theme-muted mt-0.5">M-Pesa STK push & automated bank reconciliation</p>
                    </div>
                  </div>

                  <div className="bg-[#f4f5f7] dark:bg-[#0e1629] rounded-xl p-3.5 shadow-2xs">
                    <div className="flex items-center justify-between text-xs font-bold text-inherit mb-1 font-mono">
                      <span>Checkout Speed</span>
                      <span className="text-[#0a74cc]">~30 seconds</span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                      <div className="h-full w-4/5 rounded-full bg-[#0a74cc]" />
                    </div>
                    <p className="mt-2 text-[11px] theme-muted font-normal">
                      Eliminates endless back-and-forth negotiation. Customers order and pay in seconds.
                    </p>
                  </div>
                </div>

                <div className="pt-1 text-center">
                  <Link
                    to="/templates"
                    className="text-xs font-bold text-[#0a74cc] hover:underline inline-flex items-center gap-1 transition"
                  >
                    <span>Inspect live merchant templates</span>
                    <ArrowRight className="size-3" />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Owned Product: Unitflow */}
      <section className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="grid gap-5 lg:grid-cols-[1.05fr_1fr]">
          <div className="rounded-3xl bg-[#111315] text-white p-8 sm:p-12 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-[#d2ff3a]">
                  <span className="size-1.5 rounded-full bg-[#d2ff3a]" />
                  <span>Aqivo Product</span>
                </span>
                <span className="grid size-11 place-items-center rounded-2xl bg-[#0a74cc] text-white">
                  <Building2 className="size-5" />
                </span>
              </div>

              <h2 className="mt-7 text-3xl sm:text-4xl font-medium tracking-[-0.03em] text-white">
                Unitflow
              </h2>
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
                className="inline-flex items-center gap-3 rounded-full bg-[#d2ff3a] hover:bg-[#dcff63] pl-6 pr-1.5 py-1.5 text-xs font-bold uppercase tracking-[0.12em] text-[#0f172a] shadow-lg transition active:scale-95"
              >
                <span>Explore Unitflow</span>
                <span className="grid size-8 place-items-center rounded-full bg-[#0f172a] text-white">
                  <ArrowUpRight className="size-4" />
                </span>
              </a>
            </div>
          </div>

          <div className="rounded-3xl bg-[#f4f5f7] dark:bg-[#0e1629] p-8 sm:p-10 flex flex-col justify-between">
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
              ].map((step) => (
                <div
                  key={step.num}
                  className="rounded-2xl bg-white dark:bg-[#080d1a] p-4 flex flex-col justify-between"
                >
                  <span className="text-[11px] font-bold text-[#0a74cc] dark:text-[#7fb7ff]">{step.num}</span>
                  <div className="mt-3">
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white">{step.title}</h4>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{step.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Future Ecosystem Possibilities */}
      <section className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="bg-[#f4f5f7] dark:bg-[#0e1629] rounded-3xl p-8 sm:p-12 shadow-sm">
          <div className="max-w-2xl">
            <span className="text-xs font-mono font-bold uppercase tracking-wider text-[#0a74cc]">
              Future Ecosystem Roadmaps
            </span>
            <h2 className="mt-2 text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
              Future Product Possibilities
            </h2>
            <p className="mt-2 text-xs sm:text-sm theme-muted leading-relaxed font-normal">
              We build specialized internal tools that we frequently refine into broader software products. These
              concepts represent future ecosystem expansions currently in active development or research.
            </p>
          </div>

          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                name: 'Aqivo Analytics',
                icon: BarChart3,
                status: 'In Research & Development',
                desc: 'Consolidated commercial intelligence and automated financial reporting for high-velocity startups.',
              },
              {
                name: 'Aqivo AI',
                icon: Bot,
                status: 'Internal Architecture Testing',
                desc: 'Domain-specific enterprise knowledge assistants and autonomous workflow agents for operations.',
              },
              {
                name: 'Aqivo Cloud',
                icon: Cloud,
                status: 'Planned Ecosystem Tool',
                desc: 'Pre-configured, hardened deployment blueprints and container orchestration designed for cost efficiency.',
              },
              {
                name: 'Aqivo Teams',
                icon: Users,
                status: 'Planned Ecosystem Tool',
                desc: 'Engineering competency assessment portals and automated technical interview evaluation suites.',
              },
            ].map((prod) => {
              const Icon = prod.icon
              return (
                <div
                  key={prod.name}
                  className="bg-white dark:bg-[#080d1a] rounded-2xl p-5 shadow-xs flex flex-col justify-between hover:border-[#0a74cc]/30 transition"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <div className="grid size-10 place-items-center rounded-xl bg-[#0a74cc]/10 text-[#0a74cc] border border-[#0a74cc]/20">
                        <Icon className="size-5" />
                      </div>
                      <span className="rounded-full bg-[#f4f5f7] dark:bg-[#0e1629] px-2 py-0.5 text-[10px] font-mono">
                        Roadmap
                      </span>
                    </div>
                    <h3 className="mt-4 text-base font-bold text-slate-900 dark:text-white">{prod.name}</h3>
                    <p className="mt-1 text-xs theme-muted leading-relaxed font-normal">{prod.desc}</p>
                  </div>
                  <div className="mt-4 pt-3 border-t border-slate-200 dark:border-white/10">
                    <span className="text-[11px] font-mono font-medium text-[#0a74cc]">Status: {prod.status}</span>
                  </div>
                </div>
              )
            })}
          </div>

          <p className="mt-6 text-xs theme-muted italic text-center font-mono">
            Note: We only offer live products that are fully verified. Inquiries regarding custom enterprise versions can
            be discussed during discovery.
          </p>
        </div>
      </section>

      {/* Product Inquiry CTA */}
      <section className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="rounded-3xl bg-[#0a74cc] dark:bg-[#04111f] p-8 sm:p-12 text-center text-white shadow-sm relative overflow-hidden">
          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">Need Custom Software for Your Business?</h2>
          <p className="mx-auto mt-2 max-w-lg text-xs sm:text-sm text-white/95 font-normal">
            If our standalone products don't cover your exact requirements, our software engineering team can design
            and build a bespoke platform tailored precisely to your operational workflow.
          </p>
          <div className="mt-6">
            <Link
              to="/contact?interest=software"
              className="rounded-full bg-[#d2ff3a] text-[#0f172a] px-8 py-3.5 text-xs sm:text-sm font-bold shadow-xs transition hover:bg-[#dcff63] hover:scale-105 active:scale-95"
            >
              <span>Discuss Custom Software</span>
              <ArrowRight className="size-3.5 ml-1.5 inline" />
            </Link>
          </div>
        </div>
      </section>
    </div>
  )
}
