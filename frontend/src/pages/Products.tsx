import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  ShoppingBagIcon,
  ArrowRightIcon,
  ArrowUpRightIcon,
  CreditCardIcon,
  ChartBarIcon,
  CpuChipIcon,
  CloudIcon,
  UsersIcon,
  BuildingOffice2Icon,
  DocumentCheckIcon,
  SparklesIcon,
  PhoneIcon,
  SignalIcon,
  MegaphoneIcon,
} from '@heroicons/react/24/outline'
import { SkyPageHero } from '@/components/layout/SkyHeader'

function BarcodeStrip() {
  const widths = [3, 1, 2, 4, 1, 2, 1, 3, 2, 1, 4, 1, 2, 3, 1, 2, 1, 3, 2, 1, 3, 1, 2]
  return (
    <div className="mt-4 flex h-8 items-end gap-[2px] overflow-hidden opacity-85" aria-hidden="true">
      {widths.map((w, i) => (
        <span
          key={i}
          className="h-full bg-[#0f172a] rounded-[1px]"
          style={{ width: `${w * 2}px`, opacity: i % 3 === 0 ? 0.95 : 0.7 }}
        />
      ))}
    </div>
  )
}

interface PassCardProps {
  badge: string
  subBadge: string
  field1Label: string
  field1Value: string
  field2Label: string
  field2Value: string
  field3Label: string
  field3Value: string
  tilt?: 'left' | 'right' | 'none'
  Icon: typeof ShoppingBagIcon
}

function PeekingPassCard({
  badge,
  subBadge,
  field1Label,
  field1Value,
  field2Label,
  field2Value,
  field3Label,
  field3Value,
  tilt = 'none',
  Icon,
}: PassCardProps) {
  const tiltClass =
    tilt === 'left'
      ? '-rotate-3 sm:-rotate-6 translate-y-4 group-hover:translate-y-2'
      : tilt === 'right'
      ? 'rotate-3 sm:rotate-6 translate-y-4 group-hover:translate-y-2'
      : 'translate-y-3 group-hover:translate-y-1'

  return (
    <div
      className={`mx-auto mt-8 w-[88%] max-w-[260px] rounded-t-2xl bg-white p-4 text-[#0f172a] shadow-[0_12px_35px_rgba(15,23,42,0.12)] border border-slate-200/70 transition-transform duration-300 ${tiltClass}`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="grid size-6 place-items-center rounded-full bg-[#0f172a] text-white shrink-0">
            <Icon className="size-3.5" />
          </span>
          <div>
            <p className="text-[11px] font-bold leading-none text-[#0f172a]">{badge}</p>
            <p className="text-[9px] text-slate-400 mt-0.5">{subBadge}</p>
          </div>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 text-left">
        <div>
          <p className="text-[9px] text-slate-400">{field1Label}</p>
          <p className="text-[11px] font-bold text-[#0f172a] truncate">{field1Value}</p>
        </div>
        <div>
          <p className="text-[9px] text-slate-400">{field2Label}</p>
          <p className="text-[11px] font-bold text-[#0f172a] truncate">{field2Value}</p>
        </div>
      </div>

      <div className="mt-2.5 text-left">
        <p className="text-[9px] text-slate-400">{field3Label}</p>
        <p className="text-[11px] font-bold text-[#0f172a]">{field3Value}</p>
      </div>

      <BarcodeStrip />
    </div>
  )
}

export default function Products() {
  return (
    <div className="w-full overflow-x-clip bg-white dark:bg-[#080d1a] pb-24 transition-colors duration-200">
      {/* Full-Width Sky Hero Header */}
      <SkyPageHero
        eyebrow="Aqivo Product Ecosystem"
        title="Software Products by Aqivo"
        subtitle="Aqivo builds practical software products that help businesses operate smarter, manage complexity and grow through technology."
      />

      <div className="mx-auto max-w-6xl px-4 sm:px-6 pt-16 sm:pt-24 space-y-24 sm:space-y-28">
        {/* =========================================================================
            PRODUCT 1 — AQIVO STORE (3-COLUMN ASYMMETRIC PEEKING CARD SHOWCASE)
            ========================================================================= */}
        <section>
          <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr] items-end mb-10">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full bg-[#062f2c] dark:bg-[#0a74cc] px-3.5 py-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-white">
                <span className="size-2 rounded-full bg-[#d2ff3a]" />
                <span>How It Works · Aqivo Store</span>
                <span className="size-2 rounded-full bg-white/30" />
              </div>
              <h2 className="mt-4 text-3xl sm:text-4xl font-medium tracking-[-0.03em] leading-[1.12] text-slate-900 dark:text-white">
                We Made Selling Online
                <br />
                Simple For You
              </h2>
            </div>

            <div className="lg:text-right space-y-4">
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-md lg:ml-auto">
                Aqivo Store helps retailers, clinics, and service brands move from manual WhatsApp selling to a
                streamlined, automated online storefront.
              </p>
              <div className="flex flex-wrap items-center lg:justify-end gap-2.5">
                <Link
                  to="/store/auth"
                  className="inline-flex items-center gap-2 rounded-full border border-slate-300 dark:border-white/20 px-4 py-2 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition"
                >
                  Login / Register
                </Link>
                <Link
                  to="/aqivo-store"
                  className="inline-flex items-center gap-2.5 rounded-full bg-[#d2ff3a] hover:bg-[#dcff63] pl-5 pr-1.5 py-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-[#0f172a] shadow-sm transition active:scale-95"
                >
                  <span>Launch Aqivo Store</span>
                  <span className="grid size-7 place-items-center rounded-full bg-[#0f172a] text-white">
                    <ArrowUpRightIcon className="size-3.5" />
                  </span>
                </Link>
                <Link
                  to="/templates"
                  className="inline-flex items-center rounded-full bg-[#f4f5f7] dark:bg-[#0e1629] px-5 py-2.5 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-900 dark:text-white hover:bg-slate-200 dark:hover:bg-white/10 transition"
                >
                  Explore Templates
                </Link>
              </div>
            </div>
          </div>

          {/* 3-Column Asymmetric Cards */}
          <div className="grid gap-5 lg:grid-cols-3">
            {/* Left Card */}
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-50px' }}
              transition={{ duration: 0.45 }}
              whileHover={{ y: -6 }}
              className="group relative overflow-hidden rounded-tl-2xl rounded-tr-xl rounded-br-xl rounded-bl-[44px] bg-[#dbe4e6] dark:bg-[#0e1629] pt-7 px-6 pb-0 flex flex-col justify-between min-h-[380px]"
            >
              <div>
                <span className="grid size-9 place-items-center rounded-full bg-[#0a74cc] text-white">
                  <ShoppingBagIcon className="size-4.5" />
                </span>
                <h3 className="mt-5 text-lg font-bold text-slate-900 dark:text-white">
                  Launch on the go
                </h3>
                <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Build your mobile-first digital storefront with products, variants, photos, and live stock in minutes.
                </p>
              </div>

              <PeekingPassCard
                Icon={ShoppingBagIcon}
                badge="Aqivo Store"
                subBadge="yourbrand.aqivo.shop"
                field1Label="Catalog"
                field1Value="120 Products"
                field2Label="Setup"
                field2Value="~30 Seconds"
                field3Label="Channels"
                field3Value="Web + QR + WhatsApp"
                tilt="left"
              />
            </motion.div>

            {/* Center Featured Dark Card */}
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-50px' }}
              transition={{ duration: 0.45, delay: 0.08 }}
              whileHover={{ y: -8, scale: 1.01 }}
              className="group relative overflow-hidden rounded-2xl bg-[#062a28] dark:bg-[#0a74cc] pt-7 px-6 pb-0 flex flex-col justify-between min-h-[380px] text-white"
            >
              <div>
                <span className="grid size-9 place-items-center rounded-full bg-white text-[#062a28] dark:text-[#0a74cc]">
                  <CreditCardIcon className="size-4.5" />
                </span>
                <h3 className="mt-5 text-lg font-bold text-white">
                  Pay &amp; order seamlessly
                </h3>
                <p className="mt-2 text-xs text-white/75 leading-relaxed">
                  Accept M-Pesa STK prompts, till numbers, and itemized WhatsApp orders with automated receipts.
                </p>
              </div>

              <PeekingPassCard
                Icon={CreditCardIcon}
                badge="Instant Checkout"
                subBadge="M-Pesa & Daraja Ready"
                field1Label="Order ID"
                field1Value="#AQ-2048"
                field2Label="Status"
                field2Value="Paid · Confirmed"
                field3Label="Settlement"
                field3Value="Direct to Your Account"
                tilt="none"
              />
            </motion.div>

            {/* Right Card */}
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-50px' }}
              transition={{ duration: 0.45, delay: 0.16 }}
              whileHover={{ y: -6 }}
              className="group relative overflow-hidden rounded-tl-xl rounded-tr-[44px] rounded-br-2xl rounded-bl-xl bg-[#dbe4e6] dark:bg-[#0e1629] pt-7 px-6 pb-0 flex flex-col justify-between min-h-[380px]"
            >
              <div>
                <span className="grid size-9 place-items-center rounded-full bg-[#0a74cc] text-white">
                  <ChartBarIcon className="size-4.5" />
                </span>
                <h3 className="mt-5 text-lg font-bold text-slate-900 dark:text-white">
                  Track &amp; grow fast
                </h3>
                <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Monitor stock levels, rider dispatches, and traffic sources across Instagram, TikTok, and QR posters.
                </p>
              </div>

              <PeekingPassCard
                Icon={ChartBarIcon}
                badge="Merchant Hub"
                subBadge="Live Operations"
                field1Label="Fulfillment"
                field1Value="99.2% On-Time"
                field2Label="Inventory"
                field2Value="Auto-Synced"
                field3Label="Analytics"
                field3Value="Source & Funnel Insights"
                tilt="right"
              />
            </motion.div>
          </div>
        </section>

        {/* =========================================================================
            PRODUCT 2 — UNITFLOW (3-COLUMN ASYMMETRIC PEEKING CARD SHOWCASE)
            ========================================================================= */}
        <section>
          <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr] items-end mb-10">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full bg-[#062f2c] dark:bg-[#0a74cc] px-3.5 py-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-white">
                <span className="size-2 rounded-full bg-[#d2ff3a]" />
                <span>Aqivo Product · Unitflow</span>
                <span className="size-2 rounded-full bg-white/30" />
              </div>
              <h2 className="mt-4 text-3xl sm:text-4xl font-medium tracking-[-0.03em] leading-[1.12] text-slate-900 dark:text-white">
                Property Management,
                <br />
                Simplified.
              </h2>
            </div>

            <div className="lg:text-right space-y-4">
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-md lg:ml-auto">
                Unitflow helps property owners and managers organize rental portfolios, manage tenants, streamline daily
                operations and understand business performance from one workspace.
              </p>
              <div className="flex flex-wrap lg:justify-end gap-3">
                <Link
                  to="/unitflow/auth"
                  className="inline-flex items-center gap-2 rounded-full border border-slate-300 dark:border-white/20 px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition"
                >
                  Login / Register
                </Link>
                <a
                  href="http://143.198.30.249:8088/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2.5 rounded-full bg-[#d2ff3a] hover:bg-[#dcff63] pl-5 pr-1.5 py-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-[#0f172a] shadow-sm transition active:scale-95"
                >
                  <span>Explore Unitflow</span>
                  <span className="grid size-7 place-items-center rounded-full bg-[#0f172a] text-white">
                    <ArrowUpRightIcon className="size-3.5" />
                  </span>
                </a>
              </div>
            </div>
          </div>

          {/* 3-Column Asymmetric Cards */}
          <div className="grid gap-5 lg:grid-cols-3">
            {/* Left Card */}
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-50px' }}
              transition={{ duration: 0.45 }}
              whileHover={{ y: -6 }}
              className="group relative overflow-hidden rounded-tl-2xl rounded-tr-xl rounded-br-xl rounded-bl-[44px] bg-[#dbe4e6] dark:bg-[#0e1629] pt-7 px-6 pb-0 flex flex-col justify-between min-h-[380px]"
            >
              <div>
                <span className="grid size-9 place-items-center rounded-full bg-[#0a74cc] text-white">
                  <BuildingOffice2Icon className="size-4.5" />
                </span>
                <h3 className="mt-5 text-lg font-bold text-slate-900 dark:text-white">
                  Set Up &amp; Organize
                </h3>
                <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Add your buildings, properties and rental units, then register tenants and maintain tenancy records.
                </p>
              </div>

              <PeekingPassCard
                Icon={BuildingOffice2Icon}
                badge="Portfolio Setup"
                subBadge="Buildings & Units"
                field1Label="Property"
                field1Value="Riverside Suites"
                field2Label="Units"
                field2Value="24 Assigned"
                field3Label="Tenancy Records"
                field3Value="Centralized & Verified"
                tilt="left"
              />
            </motion.div>

            {/* Center Featured Dark Card */}
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-50px' }}
              transition={{ duration: 0.45, delay: 0.08 }}
              whileHover={{ y: -8, scale: 1.01 }}
              className="group relative overflow-hidden rounded-2xl bg-[#111315] pt-7 px-6 pb-0 flex flex-col justify-between min-h-[380px] text-white"
            >
              <div>
                <span className="grid size-9 place-items-center rounded-full bg-[#d2ff3a] text-[#0f172a]">
                  <DocumentCheckIcon className="size-4.5" />
                </span>
                <h3 className="mt-5 text-lg font-bold text-white">
                  Manage Your Operations
                </h3>
                <p className="mt-2 text-xs text-white/75 leading-relaxed">
                  Handle leases, rent collection, maintenance requests, and documents from one centralized workspace.
                </p>
              </div>

              <PeekingPassCard
                Icon={DocumentCheckIcon}
                badge="Unitflow Workspace"
                subBadge="Daily Operations"
                field1Label="Lease"
                field1Value="Unit B-04 · Active"
                field2Label="Rent Status"
                field2Value="Collected"
                field3Label="Maintenance"
                field3Value="All Tickets Tracked"
                tilt="none"
              />
            </motion.div>

            {/* Right Card */}
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-50px' }}
              transition={{ duration: 0.45, delay: 0.16 }}
              whileHover={{ y: -6 }}
              className="group relative overflow-hidden rounded-tl-xl rounded-tr-[44px] rounded-br-2xl rounded-bl-xl bg-[#dbe4e6] dark:bg-[#0e1629] pt-7 px-6 pb-0 flex flex-col justify-between min-h-[380px]"
            >
              <div>
                <span className="grid size-9 place-items-center rounded-full bg-[#0a74cc] text-white">
                  <SparklesIcon className="size-4.5" />
                </span>
                <h3 className="mt-5 text-lg font-bold text-slate-900 dark:text-white">
                  Understand Performance
                </h3>
                <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Use financial reports, portfolio analytics and AI-assisted insights to make informed decisions.
                </p>
              </div>

              <PeekingPassCard
                Icon={SparklesIcon}
                badge="Portfolio Insights"
                subBadge="AI-Assisted Reports"
                field1Label="Occupancy"
                field1Value="96.4%"
                field2Label="Yield"
                field2Value="On Target"
                field3Label="Intelligence"
                field3Value="Real-Time Cashflow"
                tilt="right"
              />
            </motion.div>
          </div>
        </section>

        {/* =========================================================================
            PRODUCT 3 — AQIVO ANALYTICS (3-COLUMN ASYMMETRIC PEEKING CARD SHOWCASE)
            ========================================================================= */}
        <section>
          <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr] items-end mb-10">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full bg-[#0a74cc] px-3.5 py-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-white">
                <span className="size-2 rounded-full bg-[#d2ff3a]" />
                <span>Aqivo Product · Aqivo Analytics</span>
                <span className="size-2 rounded-full bg-white/30" />
              </div>
              <h2 className="mt-4 text-3xl sm:text-4xl font-medium tracking-[-0.03em] leading-[1.12] text-slate-900 dark:text-white">
                Financial &amp; Commercial
                <br />
                Intelligence, Unified.
              </h2>
            </div>

            <div className="lg:text-right space-y-4">
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-md lg:ml-auto">
                Consolidate multi-branch data, automate double-entry financial statements, detect anomalies, and forecast
                cash flow with an AI Financial Analyst.
              </p>
              <div className="flex flex-wrap lg:justify-end gap-3">
                <Link
                  to="/analytics-suite/auth"
                  className="inline-flex items-center gap-2 rounded-full border border-slate-300 dark:border-white/20 px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition"
                >
                  Login / Register
                </Link>
                <Link
                  to="/products/aqivo-analytics"
                  className="inline-flex items-center gap-2 rounded-full border border-slate-300 dark:border-white/20 px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition"
                >
                  Product Specs
                </Link>
                <Link
                  to="/tools"
                  className="inline-flex items-center gap-2 rounded-full border border-slate-300 dark:border-white/20 px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition"
                >
                  Free ROI &amp; CSV Tools
                </Link>
                <Link
                  to="/analytics-suite"
                  className="inline-flex items-center gap-2.5 rounded-full bg-[#d2ff3a] hover:bg-[#dcff63] pl-5 pr-1.5 py-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-[#0f172a] shadow-sm transition active:scale-95"
                >
                  <span>Explore Aqivo Analytics</span>
                  <span className="grid size-7 place-items-center rounded-full bg-[#0f172a] text-white">
                    <ArrowUpRightIcon className="size-3.5" />
                  </span>
                </Link>
              </div>
            </div>
          </div>

          {/* 3-Column Asymmetric Cards */}
          <div className="grid gap-5 lg:grid-cols-3">
            {/* Left Card */}
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-50px' }}
              transition={{ duration: 0.45 }}
              whileHover={{ y: -6 }}
              className="group relative overflow-hidden rounded-tl-2xl rounded-tr-xl rounded-br-xl rounded-bl-[44px] bg-[#dbe4e6] dark:bg-[#0e1629] pt-7 px-6 pb-0 flex flex-col justify-between min-h-[380px]"
            >
              <div>
                <span className="grid size-9 place-items-center rounded-full bg-[#0a74cc] text-white">
                  <ChartBarIcon className="size-4.5" />
                </span>
                <h3 className="mt-5 text-lg font-bold text-slate-900 dark:text-white">
                  Ingest &amp; Consolidate
                </h3>
                <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Import CSV/Excel or sync REST APIs, PostgreSQL, and MySQL with SHA-256 deduplication and FX normalization.
                </p>
              </div>

              <PeekingPassCard
                Icon={ChartBarIcon}
                badge="ETL Pipeline"
                subBadge="Multi-Source Sync"
                field1Label="Connectors"
                field1Value="CSV · Excel · SQL · API"
                field2Label="Deduplication"
                field2Value="SHA-256 Verified"
                field3Label="Multi-Branch"
                field3Value="FX Consolidated"
                tilt="left"
              />
            </motion.div>

            {/* Center Card (Highlighted Dark Accent) */}
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-50px' }}
              transition={{ duration: 0.45, delay: 0.08 }}
              whileHover={{ y: -6 }}
              className="group relative overflow-hidden rounded-xl bg-[#042a27] dark:bg-[#0b1f3a] pt-7 px-6 pb-0 flex flex-col justify-between min-h-[380px] text-white"
            >
              <div>
                <span className="grid size-9 place-items-center rounded-full bg-white text-[#042a27]">
                  <DocumentCheckIcon className="size-4.5" />
                </span>
                <h3 className="mt-5 text-lg font-bold text-white">
                  Double-Entry Financials
                </h3>
                <p className="mt-2 text-xs text-white/75 leading-relaxed">
                  Generate validated P&amp;L, Balance Sheet, Cash Flow, AR/AP aging, budgets, and closed fiscal periods.
                </p>
              </div>

              <PeekingPassCard
                Icon={DocumentCheckIcon}
                badge="Financial Ledger"
                subBadge="Double-Entry"
                field1Label="Statements"
                field1Value="P&L · Balance Sheet · CF"
                field2Label="Bookkeeping"
                field2Value="Debits == Credits"
                field3Label="Governance"
                field3Value="Period Locks & Audit"
                tilt="none"
              />
            </motion.div>

            {/* Right Card */}
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-50px' }}
              transition={{ duration: 0.45, delay: 0.16 }}
              whileHover={{ y: -6 }}
              className="group relative overflow-hidden rounded-tl-xl rounded-tr-[44px] rounded-br-xl rounded-bl-2xl bg-[#dbe4e6] dark:bg-[#0e1629] pt-7 px-6 pb-0 flex flex-col justify-between min-h-[380px]"
            >
              <div>
                <span className="grid size-9 place-items-center rounded-full bg-[#0a74cc] text-white">
                  <SparklesIcon className="size-4.5" />
                </span>
                <h3 className="mt-5 text-lg font-bold text-slate-900 dark:text-white">
                  Forecast &amp; AI Analyst
                </h3>
                <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Detect expense anomalies, model cash-flow scenarios, export PDF/Excel/CSV reports, and query live financials.
                </p>
              </div>

              <PeekingPassCard
                Icon={SparklesIcon}
                badge="AI & Forecasting"
                subBadge="Live Intelligence"
                field1Label="Projections"
                field1Value="Base · Optimistic · Risk"
                field2Label="Exports"
                field2Value="PDF · Excel · CSV"
                field3Label="External BI"
                field3Value="Scoped API Keys"
                tilt="right"
              />
            </motion.div>
          </div>
        </section>

        {/* =========================================================================
            PRODUCT 4 — FLOWPILOT AI (3-COLUMN ASYMMETRIC PEEKING CARD SHOWCASE)
            ========================================================================= */}
        <section>
          <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr] items-end mb-10">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full bg-[#0f172a] dark:bg-[#0a74cc] px-3.5 py-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-white">
                <span className="size-2 rounded-full bg-[#d2ff3a]" />
                <span>Aqivo Product · Aqivo Automate</span>
                <span className="size-2 rounded-full bg-white/30" />
              </div>
              <h2 className="mt-4 text-3xl sm:text-4xl font-medium tracking-[-0.03em] leading-[1.12] text-slate-900 dark:text-white">
                Automate Business Operations.
                <br />
                Keep Humans in Control.
              </h2>
            </div>

            <div className="lg:text-right space-y-4">
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-md lg:ml-auto">
                Automate customer complaint handling and supplier invoice reconciliation with deterministic policies,
                purchase order matching, and human-in-the-loop approvals.
              </p>
              <div className="flex flex-wrap lg:justify-end gap-3">
                <Link
                  to="/flowpilot/auth"
                  className="inline-flex items-center gap-2 rounded-full border border-slate-300 dark:border-white/20 px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition"
                >
                  Login / Register
                </Link>
                <Link
                  to="/products/flowpilot-ai"
                  className="inline-flex items-center gap-2 rounded-full border border-slate-300 dark:border-white/20 px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition"
                >
                  Product Specs
                </Link>
                <Link
                  to="/flowpilot"
                  className="inline-flex items-center gap-2.5 rounded-full bg-[#d2ff3a] hover:bg-[#dcff63] pl-5 pr-1.5 py-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-[#0f172a] shadow-sm transition active:scale-95"
                >
                  <span>Launch Aqivo Automate</span>
                  <span className="grid size-7 place-items-center rounded-full bg-[#0f172a] text-white">
                    <ArrowUpRightIcon className="size-3.5" />
                  </span>
                </Link>
              </div>
            </div>
          </div>

          <div className="grid gap-5 lg:grid-cols-3">
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-50px' }}
              transition={{ duration: 0.45 }}
              whileHover={{ y: -6 }}
              className="group relative overflow-hidden rounded-tl-2xl rounded-tr-xl rounded-br-xl rounded-bl-[44px] bg-[#dbe4e6] dark:bg-[#0e1629] pt-7 px-6 pb-0 flex flex-col justify-between min-h-[380px]"
            >
              <div>
                <span className="grid size-9 place-items-center rounded-full bg-[#0a74cc] text-white">
                  <CpuChipIcon className="size-4.5" />
                </span>
                <h3 className="mt-5 text-lg font-bold text-slate-900 dark:text-white">
                  Customer Operations
                </h3>
                <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Classify complaints, match orders, evaluate refund policies, and draft replies with deduplicated inbox sync.
                </p>
              </div>

              <PeekingPassCard
                Icon={CpuChipIcon}
                badge="Support Automation"
                subBadge="Policy-Gated"
                field1Label="Categories"
                field1Value="Refund · Damaged · Late"
                field2Label="Order Match"
                field2Value="Auto-Verified"
                field3Label="Reply Draft"
                field3Value="Human Approved"
                tilt="left"
              />
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-50px' }}
              transition={{ duration: 0.45, delay: 0.08 }}
              whileHover={{ y: -6 }}
              className="group relative overflow-hidden rounded-xl bg-[#042a27] dark:bg-[#0b1f3a] pt-7 px-6 pb-0 flex flex-col justify-between min-h-[380px] text-white"
            >
              <div>
                <span className="grid size-9 place-items-center rounded-full bg-white text-[#042a27]">
                  <DocumentCheckIcon className="size-4.5" />
                </span>
                <h3 className="mt-5 text-lg font-bold text-white">
                  Invoice &amp; PO Reconciliation
                </h3>
                <p className="mt-2 text-xs text-white/75 leading-relaxed">
                  Extract supplier fields, detect duplicates, validate VAT arithmetic, and reconcile against Purchase Orders.
                </p>
              </div>

              <PeekingPassCard
                Icon={DocumentCheckIcon}
                badge="AP Automation"
                subBadge="PO Matching"
                field1Label="Validation"
                field1Value="VAT · Arithmetic · Dup"
                field2Label="Reconciliation"
                field2Value="PO Tolerance Check"
                field3Label="Sync"
                field3Value="Transactional Outbox"
                tilt="none"
              />
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-50px' }}
              transition={{ duration: 0.45, delay: 0.16 }}
              whileHover={{ y: -6 }}
              className="group relative overflow-hidden rounded-tl-xl rounded-tr-[44px] rounded-br-xl rounded-bl-2xl bg-[#dbe4e6] dark:bg-[#0e1629] pt-7 px-6 pb-0 flex flex-col justify-between min-h-[380px]"
            >
              <div>
                <span className="grid size-9 place-items-center rounded-full bg-[#0a74cc] text-white">
                  <SparklesIcon className="size-4.5" />
                </span>
                <h3 className="mt-5 text-lg font-bold text-slate-900 dark:text-white">
                  Human Approvals &amp; AI
                </h3>
                <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Provider-independent OpenAI, Anthropic &amp; Groq adapters with circuit breakers, RBAC, and full audit trails.
                </p>
              </div>

              <PeekingPassCard
                Icon={SparklesIcon}
                badge="Governance"
                subBadge="Human-in-the-Loop"
                field1Label="Providers"
                field1Value="OpenAI · Claude · Groq"
                field2Label="Approval Queue"
                field2Value="Role-Scoped Decisions"
                field3Label="Auditability"
                field3Value="Append-Only Logs"
                tilt="right"
              />
            </motion.div>
          </div>
        </section>

        {/* =========================================================================
            PRODUCT 5 — AQIVO VOICE (3-COLUMN ASYMMETRIC PEEKING CARD SHOWCASE)
            ========================================================================= */}
        <section>
          <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr] items-end mb-10">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full bg-[#0f172a] dark:bg-[#0a74cc] px-3.5 py-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-white">
                <span className="size-2 rounded-full bg-[#d2ff3a]" />
                <span>Aqivo Product · Aqivo Voice</span>
                <span className="size-2 rounded-full bg-white/30" />
              </div>
              <h2 className="mt-4 text-3xl sm:text-4xl font-medium tracking-[-0.03em] leading-[1.12] text-slate-900 dark:text-white">
                Every Call. Understood.
                <br />
                Every Conversation. Intelligent.
              </h2>
            </div>

            <div className="lg:text-right space-y-4">
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-md lg:ml-auto">
                Production-grade African Voice AI infrastructure with Africa&apos;s Talking telephony, Groq &amp; Hugging Face LLMs,
                real-time barge-in, outbound campaigns, and live call metering.
              </p>
              <div className="flex flex-wrap lg:justify-end gap-3">
                <Link
                  to="/voice/auth"
                  className="inline-flex items-center gap-2 rounded-full border border-slate-300 dark:border-white/20 px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition"
                >
                  Login / Register
                </Link>
                <Link
                  to="/products/aqivo-voice"
                  className="inline-flex items-center gap-2 rounded-full border border-slate-300 dark:border-white/20 px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition"
                >
                  Product Specs
                </Link>
                <Link
                  to="/voice"
                  className="inline-flex items-center gap-2.5 rounded-full bg-[#d2ff3a] hover:bg-[#dcff63] pl-5 pr-1.5 py-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-[#0f172a] shadow-sm transition active:scale-95"
                >
                  <span>Launch Aqivo Voice</span>
                  <span className="grid size-7 place-items-center rounded-full bg-[#0f172a] text-white">
                    <ArrowUpRightIcon className="size-3.5" />
                  </span>
                </Link>
              </div>
            </div>
          </div>

          <div className="grid gap-5 lg:grid-cols-3">
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-50px' }}
              transition={{ duration: 0.45 }}
              whileHover={{ y: -6 }}
              className="group relative overflow-hidden rounded-tl-2xl rounded-tr-xl rounded-br-xl rounded-bl-[44px] bg-[#dbe4e6] dark:bg-[#0e1629] pt-7 px-6 pb-0 flex flex-col justify-between min-h-[380px]"
            >
              <div>
                <span className="grid size-9 place-items-center rounded-full bg-[#0a74cc] text-white">
                  <PhoneIcon className="size-4.5" />
                </span>
                <h3 className="mt-5 text-lg font-bold text-slate-900 dark:text-white">
                  African Telephony &amp; VXML
                </h3>
                <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Native Africa&apos;s Talking Voice XML and SIP/RTP bridge with instant human transfer and call recording.
                </p>
              </div>

              <PeekingPassCard
                Icon={PhoneIcon}
                badge="Telephony"
                subBadge="Africa's Talking"
                field1Label="Languages"
                field1Value="EN · SW · Sheng · Pidgin"
                field2Label="Escalation"
                field2Value="Live <Dial> Transfer"
                field3Label="Streaming"
                field3Value="WebSocket + VXML"
                tilt="left"
              />
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-50px' }}
              transition={{ duration: 0.45, delay: 0.1 }}
              whileHover={{ y: -6 }}
              className="group relative overflow-hidden rounded-xl bg-[#03191e] pt-7 px-6 pb-0 flex flex-col justify-between min-h-[380px] text-white"
            >
              <div>
                <span className="grid size-9 place-items-center rounded-full bg-white text-[#03191e]">
                  <SignalIcon className="size-4.5" />
                </span>
                <h3 className="mt-5 text-lg font-bold text-white">
                  Low-Latency Voice Engine
                </h3>
                <p className="mt-2 text-xs text-slate-300 leading-relaxed">
                  Modular VAD, Whisper STT, Groq / Hugging Face LLMs, and ElevenLabs TTS with barge-in task cancellation.
                </p>
              </div>

              <PeekingPassCard
                Icon={SignalIcon}
                badge="Orchestration"
                subBadge="Barge-In Ready"
                field1Label="LLM Primary"
                field1Value="Groq · Llama 3.3 70B"
                field2Label="Model Gate"
                field2Value="HF Commercial Check"
                field3Label="Guardrails"
                field3Value="Tool Approval Gate"
                tilt="none"
              />
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-50px' }}
              transition={{ duration: 0.45, delay: 0.2 }}
              whileHover={{ y: -6 }}
              className="group relative overflow-hidden rounded-tl-xl rounded-tr-[44px] rounded-br-2xl rounded-bl-xl bg-[#dbe4e6] dark:bg-[#0e1629] pt-7 px-6 pb-0 flex flex-col justify-between min-h-[380px]"
            >
              <div>
                <span className="grid size-9 place-items-center rounded-full bg-[#0a74cc] text-white">
                  <MegaphoneIcon className="size-4.5" />
                </span>
                <h3 className="mt-5 text-lg font-bold text-slate-900 dark:text-white">
                  Agent Studio &amp; Campaigns
                </h3>
                <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Versioned agent snapshots, consent-gated outbound campaigns, transcripts, and dual-sided usage metering.
                </p>
              </div>

              <PeekingPassCard
                Icon={MegaphoneIcon}
                badge="Studio"
                subBadge="Multi-Tenant"
                field1Label="Compliance"
                field1Value="Consent & Opt-Out"
                field2Label="Campaigns"
                field2Value="Idempotent Dialing"
                field3Label="Metering"
                field3Value="Cost vs. Billable Min"
                tilt="right"
              />
            </motion.div>
          </div>
        </section>

        {/* =========================================================================
            FUTURE ECOSYSTEM ROADMAP
            ========================================================================= */}
        <section>
          <div className="rounded-[28px] bg-[#f4f5f7] dark:bg-[#0e1629] p-8 sm:p-12">
            <div className="max-w-2xl">
              <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#0a74cc] dark:text-[#7fb7ff]">
                Future Ecosystem Roadmaps
              </span>
              <h2 className="mt-2 text-2xl sm:text-3xl font-medium tracking-[-0.02em] text-slate-900 dark:text-white">
                Future Product Possibilities
              </h2>
              <p className="mt-2 text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                We build specialized internal tools that we refine into broader software products as businesses scale.
              </p>
            </div>

            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[
                {
                  name: 'Aqivo AI',
                  icon: CpuChipIcon,
                  status: 'Internal Testing',
                  desc: 'Domain-specific enterprise knowledge assistants and autonomous workflow agents.',
                },
                {
                  name: 'Aqivo Cloud',
                  icon: CloudIcon,
                  status: 'Planned',
                  desc: 'Hardened deployment blueprints and container orchestration designed for cost efficiency.',
                },
                {
                  name: 'Aqivo Teams',
                  icon: UsersIcon,
                  status: 'Planned',
                  desc: 'Engineering competency assessment portals and technical interview evaluation suites.',
                },
              ].map((prod) => {
                const Icon = prod.icon
                return (
                  <div
                    key={prod.name}
                    className="rounded-2xl bg-white dark:bg-[#080d1a] p-5 flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <div className="grid size-10 place-items-center rounded-xl bg-[#0a74cc]/10 text-[#0a74cc] dark:text-[#7fb7ff]">
                          <Icon className="size-5" />
                        </div>
                        <span className="rounded-full bg-[#f4f5f7] dark:bg-white/10 px-2.5 py-0.5 text-[10px] font-bold text-slate-600 dark:text-slate-300">
                          {prod.status}
                        </span>
                      </div>
                      <h3 className="mt-4 text-base font-bold text-slate-900 dark:text-white">{prod.name}</h3>
                      <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{prod.desc}</p>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </section>

        {/* Product Inquiry CTA */}
        <section>
          <div className="rounded-[28px] bg-[#0a74cc] dark:bg-[#04111f] p-8 sm:p-14 text-center text-white relative overflow-hidden">
            <h2 className="text-2xl sm:text-4xl font-medium tracking-[-0.02em] text-white">
              Need Custom Software for Your Business?
            </h2>
            <p className="mx-auto mt-3 max-w-lg text-xs sm:text-sm text-white/90 font-normal">
              If our standalone products don&apos;t cover your exact requirements, our software engineering team can
              design and build a bespoke platform tailored to your workflow.
            </p>
            <div className="mt-7">
              <Link
                to="/contact?interest=software"
                className="inline-flex items-center gap-2 rounded-full bg-[#d2ff3a] text-[#0f172a] px-7 py-3.5 text-xs sm:text-sm font-bold shadow-lg transition hover:bg-[#dcff63] active:scale-95"
              >
                <span>Discuss Custom Software</span>
                <ArrowRightIcon className="size-4" />
              </Link>
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}
