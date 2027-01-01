import { useEffect, useMemo, useRef, useState } from 'react'
import { NavLink, Outlet, Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import {
  Squares2X2Icon,
  CircleStackIcon,
  BanknotesIcon,
  SparklesIcon,
  MagnifyingGlassIcon,
  SunIcon,
  MoonIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronDownIcon,
  TableCellsIcon,
  ShieldCheckIcon,
  BuildingOffice2Icon,
  ArrowLeftIcon,
  Bars3Icon,
  XMarkIcon,
  InformationCircleIcon,
  ArrowRightOnRectangleIcon,
  UserCircleIcon,
} from '@heroicons/react/24/outline'
import {
  Compass,
  CreditCard,
  LayoutDashboard,
  Gauge,
  Terminal,
  Filter,
  TrendingUp,
} from 'lucide-react'
import { useAuth } from '@/features/auth/AuthContext'
import { setBusinessOverride } from '@/lib/api'
import { useTheme } from '@/context/ThemeContext'
import { NotificationCenter } from '@/components/analytics/AnalyticsUI'
import { AnalyticsErrorBoundary } from '@/components/analytics/AnalyticsErrorBoundary'
import { ProfileSettingsModal } from '@/components/auth/ProfileSettingsModal'

interface NavItem {
  to: string
  label: string
  Icon: React.ComponentType<{ className?: string }>
  end?: boolean
}

const SIDEBAR_GROUPS: { title: string; items: NavItem[] }[] = [
  {
    title: 'WORKSPACE',
    items: [
      { to: '/analytics-suite', label: 'Overview', Icon: Squares2X2Icon, end: true },
      { to: '/analytics-suite/data', label: 'Data management', Icon: CircleStackIcon },
      { to: '/analytics-suite/ingestion', label: 'Data sources', Icon: CircleStackIcon },
      { to: '/analytics-suite/pipelines', label: 'Pipelines', Icon: ArrowLeftIcon },
      { to: '/analytics-suite/bi?tab=datasets', label: 'Datasets', Icon: TableCellsIcon },
    ],
  },
  {
    title: 'ANALYTICS',
    items: [
      { to: '/analytics-suite/bi', label: 'Explore', Icon: Compass },
      { to: '/analytics-suite/bi?tab=dashboards', label: 'Dashboards', Icon: LayoutDashboard },
      { to: '/analytics-suite/bi?tab=metrics', label: 'Metrics', Icon: Gauge },
      { to: '/analytics-suite/bi?tab=sql', label: 'SQL Workspace', Icon: Terminal },
      { to: '/analytics-suite/advanced', label: 'Funnels & Cohorts', Icon: Filter },
      { to: '/analytics-suite/commercial', label: 'Commercial', Icon: TrendingUp },
    ],
  },
  {
    title: 'INTELLIGENCE',
    items: [
      { to: '/analytics-suite/forecast-ai', label: 'Predictive ML & Forecast', Icon: TrendingUp },
      { to: '/analytics-suite/ai-analyst', label: 'AI analyst', Icon: SparklesIcon },
      { to: '/analytics-suite/financials', label: 'Financials', Icon: BanknotesIcon },
      { to: '/analytics-suite/organization', label: 'Organization', Icon: BuildingOffice2Icon },
      { to: '/analytics-suite/enterprise', label: 'Governance', Icon: ShieldCheckIcon },
      { to: '/analytics-suite/billing', label: 'Usage & Billing', Icon: CreditCard },
    ],
  },
]

const COMMAND_ITEMS = [
  { label: 'Overview Dashboard', to: '/analytics-suite', group: 'Workspace' },
  { label: 'Data Management Hub', to: '/analytics-suite/data', group: 'Workspace' },
  { label: 'Data Sources & Connectors', to: '/analytics-suite/ingestion', group: 'Workspace' },
  { label: 'Visual Pipelines', to: '/analytics-suite/pipelines', group: 'Workspace' },
  { label: 'Datasets & Profiling', to: '/analytics-suite/bi?tab=datasets', group: 'Analytics' },
  { label: 'Semantic Metrics Registry', to: '/analytics-suite/bi?tab=metrics', group: 'Analytics' },
  { label: 'Semantic Models', to: '/analytics-suite/bi?tab=models', group: 'Analytics' },
  { label: 'SQL Workspace', to: '/analytics-suite/bi?tab=sql', group: 'Analytics' },
  { label: 'Dashboard Builder', to: '/analytics-suite/bi/builder?tab=dashboards', group: 'Analytics' },
  { label: 'Report Builder', to: '/analytics-suite/bi/reports/builder?tab=reports', group: 'Analytics' },
  { label: 'Financial Statements (P&L / BS / CF)', to: '/analytics-suite/financials', group: 'Intelligence' },
  { label: 'Predictive ML & Forecasting', to: '/analytics-suite/forecast-ai', group: 'Intelligence' },
  { label: 'AI Analyst Workspace', to: '/analytics-suite/ai-analyst', group: 'Intelligence' },
  { label: 'Usage & Billing', to: '/analytics-suite/billing', group: 'Governance' },
  { label: 'Enterprise Governance', to: '/analytics-suite/enterprise', group: 'Governance' },
]

export default function AnalyticsLayout() {
  const { me, loading, logout } = useAuth()
  const qc = useQueryClient()
  const { theme, toggleTheme } = useTheme()
  const isDark = theme === 'dark'
  const loc = useLocation()
  const navigate = useNavigate()

  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('aqivo_analytics_sidebar_collapsed') === '1'
    } catch {
      return false
    }
  })
  useEffect(() => {
    try {
      localStorage.setItem('aqivo_analytics_sidebar_collapsed', collapsed ? '1' : '0')
    } catch {
      /* ignore */
    }
  }, [collapsed])

  const breadcrumbLabel = useMemo(() => {
    const p = loc.pathname
    if (p === '/analytics-suite') return 'Overview'
    if (p.startsWith('/analytics-suite/bi')) {
      const t = new URLSearchParams(loc.search).get('tab')
      return t ? `Business Intelligence / ${t.charAt(0).toUpperCase() + t.slice(1)}` : 'Business Intelligence / Explore'
    }
    if (p.startsWith('/analytics-suite/financials')) return 'Financial Intelligence'
    if (p.startsWith('/analytics-suite/commercial')) {
      const sub = p.replace('/analytics-suite/commercial', '').replace(/^\//, '')
      return sub ? `Commercial Intelligence / ${sub.replace(/-/g, ' ')}` : 'Commercial Intelligence'
    }
    if (p.startsWith('/analytics-suite/advanced')) {
      const sub = p.replace('/analytics-suite/advanced', '').replace(/^\//, '')
      return sub ? `Advanced Analytics / ${sub.replace(/-/g, ' ')}` : 'Advanced Analytics'
    }
    if (p.startsWith('/analytics-suite/forecast-ai')) {
      const sub = p.replace('/analytics-suite/forecast-ai', '').replace(/^\//, '')
      return sub ? `Predictive Intelligence / ${sub.replace(/-/g, ' ')}` : 'Predictive Intelligence'
    }
    if (p.startsWith('/analytics-suite/ai-analyst')) {
      const sub = p.replace('/analytics-suite/ai-analyst', '').replace(/^\//, '')
      return sub ? `AI Analyst / ${sub.replace(/-/g, ' ')}` : 'AI Analyst'
    }
    if (p.startsWith('/analytics-suite/data')) {
      const sub = p.replace('/analytics-suite/data', '').replace(/^\//, '')
      return sub ? `Data Engineering / ${sub.replace(/\//g, ' / ')}` : 'Data Management'
    }
    if (p.startsWith('/analytics-suite/ingestion')) return 'Data Sources'
    if (p.startsWith('/analytics-suite/pipelines')) return 'Pipelines'
    if (p.startsWith('/analytics-suite/organization')) return 'Organization'
    if (p.startsWith('/analytics-suite/enterprise')) {
      const sub = p.replace('/analytics-suite/enterprise', '').replace(/^\//, '')
      return sub ? `Enterprise Governance / ${sub.replace(/\//g, ' / ')}` : 'Enterprise Governance'
    }
    if (p.startsWith('/analytics-suite/billing')) {
      const sub = p.replace('/analytics-suite/billing', '').replace(/^\//, '')
      return sub ? `Usage & Billing / ${sub.replace(/\//g, ' / ')}` : 'Usage & Billing'
    }
    return 'Workspace'
  }, [loc.pathname, loc.search])
  const [mobileOpen, setMobileOpen] = useState(false)
  const [profileModalOpen, setProfileModalOpen] = useState(false)
  const [rightPanelOpen, setRightPanelOpen] = useState(false)
  const [cmdOpen, setCmdOpen] = useState(false)
  const [cmdQuery, setCmdQuery] = useState('')
  const [orgOpen, setOrgOpen] = useState(false)
  const [activeOrg, setActiveOrg] = useState(() => me?.memberships?.[0]?.business_name || 'Aqivo Analytics')
  const searchRef = useRef<HTMLInputElement>(null)

  const hasProductToken =
    typeof window !== 'undefined' && Boolean(localStorage.getItem('aqivo_prod_token_aqivo-analytics'))

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setCmdOpen(true)
        setTimeout(() => searchRef.current?.focus(), 10)
      } else if (e.key === 'Escape') {
        setCmdOpen(false)
        setOrgOpen(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const filteredCommands = useMemo(() => {
    const q = cmdQuery.trim().toLowerCase()
    if (!q) return COMMAND_ITEMS
    return COMMAND_ITEMS.filter((c) => c.label.toLowerCase().includes(q) || c.group.toLowerCase().includes(q))
  }, [cmdQuery])

  if (loading && !hasProductToken) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F9FC] dark:bg-[#0B1220] text-xs text-[#718096]">
        Verifying session...
      </div>
    )
  }

  if (!loading && !me && !hasProductToken) {
    return <Navigate to="/analytics-suite/auth" replace />
  }

  const userName = me?.user.full_name || 'Analyst'
  const userEmail = me?.user.email || 'workspace@aqivo.shop'
  const initials = userName
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

  const sidebarBody = (
    <div className="flex h-full flex-col">
      {/* Brand & Collapse */}
      <div className="flex items-center justify-between px-3 py-3 border-b border-[#E7ECF2] dark:border-white/10">
        <Link to="/analytics-suite" className="flex items-center gap-2 min-w-0">
          <img src="/brand/aqivo-mark.png" alt="Aqivo Analytics" className="size-6 shrink-0 object-contain" />
          {!collapsed && (
            <span className="truncate text-[11px] font-bold tracking-[0.12em] text-[#172033] dark:text-white">
              AQIVO ANALYTICS
            </span>
          )}
        </Link>
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="hidden md:inline-flex rounded p-1 text-[#718096] hover:bg-slate-200/60 dark:hover:bg-white/10"
        >
          {collapsed ? <ChevronRightIcon className="size-4" /> : <ChevronLeftIcon className="size-4" />}
        </button>
      </div>

      {/* Organization Switcher */}
      {!collapsed && (
        <div className="relative px-3 pt-3">
          <button
            type="button"
            onClick={() => setOrgOpen((o) => !o)}
            className="flex w-full items-center justify-between rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-2.5 py-1.5 text-xs font-medium text-[#172033] dark:text-white"
          >
            <span className="truncate">{activeOrg}</span>
            <ChevronDownIcon className="size-3.5 text-[#718096] shrink-0" />
          </button>
          {orgOpen && (
            <div className="absolute left-3 right-3 top-12 z-40 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-1 shadow-lg text-xs space-y-0.5">
              {(me?.memberships?.length ? me.memberships : [{ business_id: '', business_name: 'Aqivo Analytics' }]).map((m) => (
                <button
                  key={m.business_id || m.business_name}
                  type="button"
                  onClick={() => {
                    setActiveOrg(m.business_name)
                    if (m.business_id) {
                      setBusinessOverride(m.business_id)
                      void qc.invalidateQueries()
                    }
                    setOrgOpen(false)
                  }}
                  className="block w-full text-left rounded px-2.5 py-1.5 hover:bg-[#F7F9FC] dark:hover:bg-white/5 text-[#172033] dark:text-slate-200"
                >
                  {m.business_name}
                </button>
              ))}
              <Link
                to="/analytics-suite/onboarding"
                onClick={() => setOrgOpen(false)}
                className="block w-full text-left rounded px-2.5 py-1.5 text-[#0095D4] font-medium hover:bg-[#F7F9FC] dark:hover:bg-white/5 border-t border-[#E7ECF2] dark:border-white/10 mt-1 pt-1.5"
              >
                + New Organization / Workspace
              </Link>
            </div>
          )}
        </div>
      )}

      {/* Navigation Groups */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-5" aria-label="Analytics Navigation">
        {SIDEBAR_GROUPS.map((grp) => (
          <div key={grp.title}>
            {!collapsed && (
              <p className="px-2 mb-1 text-[10px] font-semibold tracking-wider text-[#718096]">
                {grp.title}
              </p>
            )}
            <div className="space-y-0.5">
              {grp.items.map((item) => {
                const currentFull = `${loc.pathname}${loc.search}`
                const isActive = item.end
                  ? loc.pathname === item.to
                  : item.to.includes('?')
                    ? currentFull === item.to
                    : loc.pathname === item.to && !loc.search
                return (
                  <NavLink
                    key={item.label}
                    to={item.to}
                    end={item.end}
                    title={collapsed ? item.label : undefined}
                    onClick={() => setMobileOpen(false)}
                    className={`flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition ${
                      isActive
                        ? 'bg-[#00BFFF]/12 text-[#0095D4] dark:text-[#02CCFE] font-semibold'
                        : 'text-[#718096] dark:text-slate-300 hover:bg-slate-200/50 dark:hover:bg-white/5 hover:text-[#172033] dark:hover:text-white'
                    }`}
                  >
                    <item.Icon className="size-4 shrink-0" />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </NavLink>
                )
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Bottom Profile & Back */}
      <div className="border-t border-[#E7ECF2] dark:border-white/10 p-2.5 space-y-1">
        {!collapsed && (
          <button
            type="button"
            onClick={() => setProfileModalOpen(true)}
            title="Profile Settings"
            className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left hover:bg-slate-200/50 dark:hover:bg-white/5 transition"
          >
            <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-[#0095D4] text-white text-[10px] font-bold">
              {initials}
            </div>
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-[#172033] dark:text-white">{userName}</p>
              <p className="truncate text-[10px] text-[#718096]">{userEmail}</p>
            </div>
          </button>
        )}
        <button
          type="button"
          onClick={() => setProfileModalOpen(true)}
          title={collapsed ? 'Profile Settings' : undefined}
          className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-[#718096] hover:bg-slate-200/50 dark:hover:bg-white/5"
        >
          <UserCircleIcon className="size-4 shrink-0" />
          {!collapsed && <span>Profile Settings</span>}
        </button>
        <Link
          to="/"
          title={collapsed ? 'Back to Aqivo' : undefined}
          className="flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-[#718096] hover:bg-slate-200/50 dark:hover:bg-white/5"
        >
          <ArrowLeftIcon className="size-4 shrink-0" />
          {!collapsed && <span>Back to Aqivo</span>}
        </Link>
        {(me || hasProductToken) && (
          <button
            type="button"
            onClick={async () => {
              await logout()
              localStorage.removeItem('aqivo_prod_token_aqivo-analytics')
              navigate('/analytics-suite/auth')
            }}
            title={collapsed ? 'Log out' : undefined}
            className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10"
          >
            <ArrowRightOnRectangleIcon className="size-4 shrink-0" />
            {!collapsed && <span>Log out</span>}
          </button>
        )}
      </div>
    </div>
  )

  return (
    <div className="min-h-screen w-full bg-[#F7F9FC] dark:bg-[#0B1220] text-[#172033] dark:text-slate-100 flex">
      {/* Left Collapsible Sidebar */}
      <aside
        className={`hidden md:flex shrink-0 flex-col bg-white dark:bg-[#101A2B] border-r border-[#E7ECF2] dark:border-white/10 transition-all duration-200 ${
          collapsed ? 'w-16' : 'w-60'
        }`}
      >
        {sidebarBody}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div className="fixed inset-0 bg-slate-900/40" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-10 w-64 bg-white dark:bg-[#101A2B] h-full shadow-xl">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-3 rounded p-1 text-[#718096]"
              aria-label="Close navigation"
            >
              <XMarkIcon className="size-4" />
            </button>
            {sidebarBody}
          </aside>
        </div>
      )}

      {/* Main Content + Optional Right Panel */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-4 sm:px-6 py-2.5">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="md:hidden rounded p-1 text-[#718096]"
              aria-label="Open navigation"
            >
              <Bars3Icon className="size-5" />
            </button>
            <span className="text-xs font-medium text-[#718096]">
              Aqivo Analytics <span className="mx-1 text-slate-400">/</span>{' '}
              <span className="text-[#172033] dark:text-white font-semibold">{breadcrumbLabel}</span>
            </span>
          </div>

          <div className="flex items-center gap-2 relative">
            <div className="relative">
              <div className="flex items-center gap-2 rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-2.5 py-1.5 w-44 sm:w-64">
                <MagnifyingGlassIcon className="size-3.5 text-[#718096]" />
                <input
                  ref={searchRef}
                  value={cmdQuery}
                  onFocus={() => setCmdOpen(true)}
                  onChange={(e) => {
                    setCmdQuery(e.target.value)
                    setCmdOpen(true)
                  }}
                  placeholder="Jump to view..."
                  className="w-full bg-transparent text-xs focus:outline-none"
                />
                <kbd className="hidden sm:inline rounded border border-[#E7ECF2] dark:border-white/10 px-1 text-[10px] text-[#718096]">
                  ⌘K
                </kbd>
              </div>
              {cmdOpen && (
                <div className="absolute right-0 top-10 z-40 w-80 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-1.5 shadow-xl text-xs">
                  {filteredCommands.map((c) => (
                    <button
                      key={c.label}
                      type="button"
                      onClick={() => {
                        setCmdOpen(false)
                        navigate(c.to)
                      }}
                      className="flex w-full items-center justify-between rounded px-2.5 py-1.5 hover:bg-[#F7F9FC] dark:hover:bg-white/5 text-left"
                    >
                      <span className="font-medium">{c.label}</span>
                      <span className="text-[10px] text-[#718096]">{c.group}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <NotificationCenter
              items={[
                { id: '1', title: 'Workspace Active', detail: 'Tenant isolation & semantic metrics online', severity: 'info' },
                { id: '2', title: 'Pipeline Health', detail: 'Deduplication & schema checks enabled', severity: 'info' },
              ]}
            />

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="rounded-md border border-[#E7ECF2] dark:border-white/10 p-1.5 text-[#718096] hover:text-[#172033] dark:hover:text-white"
            >
              {isDark ? <SunIcon className="size-4" /> : <MoonIcon className="size-4" />}
            </button>

            <button
              type="button"
              onClick={() => setRightPanelOpen((o) => !o)}
              aria-label="Toggle inspector"
              className={`rounded-md border px-2.5 py-1.5 text-xs font-medium flex items-center gap-1 ${
                rightPanelOpen
                  ? 'border-[#0095D4] text-[#0095D4] bg-[#00BFFF]/10'
                  : 'border-[#E7ECF2] dark:border-white/10 text-[#718096]'
              }`}
            >
              <InformationCircleIcon className="size-3.5" />
              <span className="hidden sm:inline">Context</span>
            </button>
          </div>
        </header>

        <div className="flex-1 flex min-h-0">
          <main className="flex-1 p-5 sm:p-6 max-w-[1440px] w-full mx-auto">
            <AnalyticsErrorBoundary>
              <Outlet />
            </AnalyticsErrorBoundary>
          </main>

          {/* Optional Contextual Right Panel */}
          {rightPanelOpen && (
            <aside className="hidden xl:flex w-72 shrink-0 flex-col border-l border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-4 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#172033] dark:text-white">Workspace Context</span>
                <button type="button" onClick={() => setRightPanelOpen(false)} className="text-[#718096]">
                  <XMarkIcon className="size-4" />
                </button>
              </div>
              <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 p-3 space-y-1.5">
                <p className="font-semibold text-[#0095D4]">Governed Semantic Layer</p>
                <p className="text-[11px] text-[#718096] leading-relaxed">
                  All AI Analyst answers and executive KPIs resolve against approved metric definitions and tenant-scoped SQL queries.
                </p>
              </div>
              <div className="space-y-1.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#718096]">Quick Actions</p>
                <Link to="/analytics-suite/ingestion" className="block rounded border border-[#E7ECF2] dark:border-white/10 px-3 py-2 hover:border-[#0095D4]">
                  Connect Data Source &rarr;
                </Link>
                <Link to="/analytics-suite/bi?tab=sql" className="block rounded border border-[#E7ECF2] dark:border-white/10 px-3 py-2 hover:border-[#0095D4]">
                  Open SQL Workspace &rarr;
                </Link>
                <Link to="/analytics-suite/bi?tab=dashboards" className="block rounded border border-[#E7ECF2] dark:border-white/10 px-3 py-2 hover:border-[#0095D4]">
                  Build Custom Dashboard &rarr;
                </Link>
              </div>
            </aside>
          )}
        </div>
      </div>
      <ProfileSettingsModal
        open={profileModalOpen}
        onClose={() => setProfileModalOpen(false)}
        productLabel="Aqivo Analytics"
        onLogout={async () => {
          setProfileModalOpen(false)
          await logout()
          localStorage.removeItem('aqivo_prod_token_aqivo-analytics')
          navigate('/analytics-suite/auth')
        }}
      />
    </div>
  )
}
