import { NavLink, Outlet, Link, useLocation } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  Squares2X2Icon,
  BuildingOffice2Icon,
  CircleStackIcon,
  BanknotesIcon,
  DocumentChartBarIcon,
  SparklesIcon,
  MagnifyingGlassIcon,
  BellIcon,
  QuestionMarkCircleIcon,
  ArrowLeftOnRectangleIcon,
  SunIcon,
  MoonIcon,
} from '@heroicons/react/24/outline'
import { AqivoLogo } from '@/components/common/AqivoLogo'
import { useAuth } from '@/features/auth/AuthContext'
import { useTheme } from '@/context/ThemeContext'
import { cn } from '@/lib/cn'

const TOP_TABS = [
  { to: '/analytics-suite', label: 'Overview', end: true },
  { to: '/analytics-suite/financials', label: 'Financials' },
  { to: '/analytics-suite/commercial', label: 'Commercial' },
  { to: '/analytics-suite/forecast-ai', label: 'Forecast & AI' },
  { to: '/analytics-suite/enterprise', label: 'Enterprise' },
  { to: '/analytics-suite/organization', label: 'Organization' },
  { to: '/analytics-suite/ingestion', label: 'Data & ETL' },
]

const RAIL_ITEMS = [
  { to: '/analytics-suite', label: 'Overview', Icon: Squares2X2Icon, end: true },
  { to: '/analytics-suite/financials', label: 'Financial Intelligence', Icon: BanknotesIcon },
  { to: '/analytics-suite/commercial', label: 'Sales & Expenses', Icon: DocumentChartBarIcon },
  { to: '/analytics-suite/forecast-ai', label: 'Forecast, Reports & AI', Icon: SparklesIcon },
  { to: '/analytics-suite/enterprise', label: 'Enterprise & Governance', Icon: BuildingOffice2Icon },
  { to: '/analytics-suite/organization', label: 'Organization & RBAC', Icon: BuildingOffice2Icon },
  { to: '/analytics-suite/ingestion', label: 'Data Ingestion & ETL', Icon: CircleStackIcon },
]

export default function AnalyticsLayout() {
  const { me } = useAuth()
  const { theme, toggleTheme } = useTheme()
  const isDark = theme === 'dark'
  const loc = useLocation()
  const userName = me?.user.full_name || 'Partner'
  const userEmail = me?.user.email || 'workspace@aqivo.shop'

  return (
    <div className="min-h-screen w-full bg-[#f8f9fb] dark:bg-[#0b1222] text-[#0f172a] dark:text-slate-100 flex flex-col transition-colors duration-200">
        {/* Top Floating Header */}
        <header className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-7 border-b border-slate-200/70 dark:border-white/10 bg-white/80 dark:bg-[#0e1629]/80 backdrop-blur-md">
          <Link to="/" className="flex items-center gap-2 shrink-0" aria-label="Aqivo Home">
            <AqivoLogo size="md" theme={isDark ? 'dark' : 'light'} />
            <span className="hidden sm:inline-block rounded-full bg-[#0a74cc]/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#0a74cc] dark:text-[#7fb7ff]">
              Analytics
            </span>
          </Link>

          {/* Center Pill Nav */}
          <nav
            className="flex items-center gap-1 rounded-full bg-[#f1f3f5] dark:bg-white/5 p-1 border border-slate-200/70 dark:border-white/10"
            aria-label="Aqivo Analytics Modules"
          >
            {TOP_TABS.map((tab) => {
              const active = tab.end ? loc.pathname === tab.to : loc.pathname.startsWith(tab.to)
              return (
                <NavLink
                  key={tab.to}
                  to={tab.to}
                  end={tab.end}
                  className={cn(
                    'relative rounded-full px-4 py-1.5 text-xs font-semibold transition-colors',
                    active ? 'text-white' : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="analytics-top-pill"
                      transition={{ type: 'spring', stiffness: 320, damping: 28 }}
                      className="absolute inset-0 rounded-full bg-[#111315] dark:bg-[#0a74cc]"
                    />
                  )}
                  <span className="relative z-10">{tab.label}</span>
                </NavLink>
              )
            })}
          </nav>

          {/* Right Utilities & User Pill */}
          <div className="flex items-center gap-2.5">
            <Link
              to="/analytics-suite/ingestion"
              aria-label="Search ingested records"
              className="hidden sm:grid size-9 place-items-center rounded-full bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:text-[#0a74cc] transition"
            >
              <MagnifyingGlassIcon className="size-4" />
            </Link>
            <Link
              to="/analytics-suite/organization"
              aria-label="Audit & notifications"
              className="hidden sm:grid size-9 place-items-center rounded-full bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:text-[#0a74cc] transition"
            >
              <BellIcon className="size-4" />
            </Link>
            <div className="flex items-center gap-2.5 rounded-full bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 pl-1.5 pr-3.5 py-1">
              <span className="grid size-7 place-items-center rounded-full bg-[#0a74cc] text-xs font-bold text-white">
                {userName.charAt(0).toUpperCase()}
              </span>
              <div className="hidden md:block text-left leading-tight">
                <p className="text-xs font-bold text-slate-900 dark:text-white">{userName}</p>
                <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate max-w-[140px]">{userEmail}</p>
              </div>
            </div>
          </div>
        </header>

        {/* Body Shell: Narrow Left Icon Rail + Main Content */}
        <div className="flex flex-1">
          {/* Left Icon Rail */}
          <aside className="hidden sm:flex w-16 flex-col items-center justify-between py-5 border-r border-slate-200/70 dark:border-white/10 bg-white/60 dark:bg-[#0e1629]/50">
            {/* Theme Switcher Pill */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="flex flex-col items-center gap-1 rounded-full bg-[#f1f3f5] dark:bg-white/10 p-1.5 border border-slate-200/80 dark:border-white/10 cursor-pointer"
            >
              <span
                className={cn(
                  'grid size-7 place-items-center rounded-full transition',
                  !isDark ? 'bg-white text-[#0f172a] shadow-xs' : 'text-slate-400'
                )}
              >
                <SunIcon className="size-4" />
              </span>
              <span
                className={cn(
                  'grid size-7 place-items-center rounded-full transition',
                  isDark ? 'bg-[#0a74cc] text-white shadow-xs' : 'text-slate-400'
                )}
              >
                <MoonIcon className="size-4" />
              </span>
            </button>

            {/* Module Icons */}
            <nav className="flex flex-col items-center gap-2.5" aria-label="Sidebar Icons">
              {RAIL_ITEMS.map(({ to, label, Icon, end }) => {
                const active = end ? loc.pathname === to : loc.pathname.startsWith(to)
                return (
                  <NavLink
                    key={to}
                    to={to}
                    end={end}
                    title={label}
                    aria-label={label}
                    className={cn(
                      'grid size-10 place-items-center rounded-full transition',
                      active
                        ? 'bg-[#111315] dark:bg-[#0a74cc] text-white shadow-sm'
                        : 'text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-white/10'
                    )}
                  >
                    <Icon className="size-5" />
                  </NavLink>
                )
              })}
            </nav>

            {/* Bottom Help & Exit to Dashboard */}
            <div className="flex flex-col items-center gap-2">
              <Link
                to="/contact"
                title="Support"
                className="grid size-9 place-items-center rounded-full text-slate-500 hover:bg-slate-200/70 dark:hover:bg-white/10 transition"
              >
                <QuestionMarkCircleIcon className="size-5" />
              </Link>
              <Link
                to="/dashboard"
                title="Back to Business Dashboard"
                className="grid size-9 place-items-center rounded-full text-slate-500 hover:bg-slate-200/70 dark:hover:bg-white/10 transition"
              >
                <ArrowLeftOnRectangleIcon className="size-5" />
              </Link>
            </div>
          </aside>

          {/* Main Workspace */}
          <main className="flex-1 p-4 sm:p-7 overflow-x-clip">
            <Outlet />
          </main>
        </div>
    </div>
  )
}
