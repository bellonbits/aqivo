import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  Squares2X2Icon,
  BoltIcon,
  RectangleStackIcon,
  CpuChipIcon,
  PlayCircleIcon,
  ClipboardDocumentCheckIcon,
  ChartBarIcon,
  ClockIcon,
  ExclamationTriangleIcon,
  LinkIcon,
  CircleStackIcon,
  UsersIcon,
  BellIcon,
  CreditCardIcon,
  DocumentTextIcon,
  Cog6ToothIcon,
  MagnifyingGlassIcon,
  ChevronDownIcon,
  CheckCircleIcon,
  ArrowLeftIcon,
  SunIcon,
  MoonIcon,
  Bars3Icon,
  XMarkIcon,
  ArrowRightOnRectangleIcon,
  UserCircleIcon,
} from '@heroicons/react/24/outline'
import { useTheme } from '@/context/ThemeContext'
import { useAuth } from '@/features/auth/AuthContext'
import { api } from '@/lib/api'
import { isWebMCPAvailable, registerWebMCPTools, type WebMCPToolDefinition } from '@/lib/webmcp'
import { ProfileSettingsModal } from '@/components/auth/ProfileSettingsModal'

interface NavItem {
  to: string
  label: string
  Icon: React.ComponentType<{ className?: string }>
  end?: boolean
  badge?: string | number
}

function buildNavGroups(basePath: string): { title: string; items: NavItem[] }[] {
  return [
    {
      title: 'Main',
      items: [
        { to: basePath, label: 'Overview', Icon: Squares2X2Icon, end: true },
        { to: `${basePath}/workflows`, label: 'Workflows', Icon: BoltIcon },
        { to: `${basePath}/templates`, label: 'Templates', Icon: RectangleStackIcon, badge: 13 },
      ],
    },
    {
      title: 'Operations',
      items: [
        { to: `${basePath}/customer-ops`, label: 'Customer Ops', Icon: PlayCircleIcon },
        { to: `${basePath}/invoice-ops`, label: 'Invoice Ops', Icon: ChartBarIcon },
        { to: `${basePath}/approvals`, label: 'Review Queue', Icon: ClipboardDocumentCheckIcon },
        { to: `${basePath}/runs`, label: 'Runs & Logs', Icon: ClockIcon },
        { to: `${basePath}/exceptions`, label: 'Exceptions', Icon: ExclamationTriangleIcon },
      ],
    },
    {
      title: 'Intelligence',
      items: [
        { to: `${basePath}/analytics`, label: 'Analytics', Icon: ChartBarIcon },
        { to: `${basePath}/ai-config`, label: 'AI Configuration', Icon: CpuChipIcon },
      ],
    },
    {
      title: 'Integrations',
      items: [
        { to: `${basePath}/connectors`, label: 'Connectors', Icon: LinkIcon },
        { to: `${basePath}/data-sources`, label: 'Data Sources', Icon: CircleStackIcon },
      ],
    },
    {
      title: 'Administration',
      items: [
        { to: `${basePath}/team`, label: 'Team', Icon: UsersIcon },
        { to: `${basePath}/billing`, label: 'Usage & Billing', Icon: CreditCardIcon },
        { to: `${basePath}/audit`, label: 'Audit Logs', Icon: DocumentTextIcon },
        { to: `${basePath}/settings`, label: 'Settings', Icon: Cog6ToothIcon },
      ],
    },
  ]
}

const SEARCH_ITEMS = [
  { group: 'Workflows', label: 'Invoice Triage', meta: '128 runs', to: '/flowpilot/invoice-ops', Icon: BoltIcon },
  { group: 'Workflows', label: 'Invoice Reconciliation', meta: '12 runs', to: '/flowpilot/invoice-ops', Icon: BoltIcon },
  { group: 'Workflows', label: 'Customer Refunds', meta: '64 runs', to: '/flowpilot/customer-ops', Icon: BoltIcon },
  { group: 'Runs', label: 'Customer Operations Queue', meta: 'Live', to: '/flowpilot/customer-ops', Icon: PlayCircleIcon },
  { group: 'Runs', label: 'Invoice Exceptions & PO Match', meta: 'Live', to: '/flowpilot/invoice-ops', Icon: PlayCircleIcon },
  { group: 'Pages', label: 'Review Queue', meta: 'Approvals', to: '/flowpilot/approvals', Icon: ClipboardDocumentCheckIcon },
  { group: 'Pages', label: 'Operational Analytics', meta: 'Metrics & Outbox', to: '/flowpilot/analytics', Icon: ChartBarIcon },
  { group: 'Pages', label: 'AI Configuration & Policies', meta: 'Settings', to: '/flowpilot/settings', Icon: CpuChipIcon },
  { group: 'Pages', label: 'Audit Log', meta: 'Compliance', to: '/flowpilot/audit', Icon: DocumentTextIcon },
]

interface NotificationItem {
  id: string
  title: string
  subtitle: string
  time: string
  unread: boolean
  to: string
}

const INITIAL_NOTIFICATIONS: NotificationItem[] = [
  {
    id: 'n1',
    title: 'Invoice Triage needs review',
    subtitle: 'Invoices awaiting PO reconciliation',
    time: '5 hrs',
    unread: true,
    to: '/flowpilot/approvals',
  },
  {
    id: 'n2',
    title: 'Production workflow active',
    subtitle: 'Policy & confidence guardrails enforced',
    time: '2 hrs',
    unread: true,
    to: '/flowpilot/automations',
  },
  {
    id: 'n3',
    title: 'Customer Operations ready',
    subtitle: 'AI triage & refund policy engine online',
    time: '2 hrs',
    unread: true,
    to: '/flowpilot/customer-ops',
  },
  {
    id: 'n4',
    title: 'Audit trail synchronized',
    subtitle: 'All workspace decisions logged',
    time: '08:55',
    unread: false,
    to: '/flowpilot/audit',
  },
]

function getBreadcrumb(pathname: string): string {
  if (pathname === '/flowpilot') return 'Overview'
  if (pathname.includes('workflows') || pathname.includes('automations')) return 'Workflows'
  if (pathname.includes('templates')) return 'Templates'
  if (pathname.includes('customer-ops')) return 'Customer Ops'
  if (pathname.includes('ai-config')) return 'AI Configuration'
  if (pathname.includes('approvals')) return 'Review Queue'
  if (pathname.includes('invoice-ops')) return 'Invoice Ops'
  if (pathname.includes('runs')) return 'Runs & Logs'
  if (pathname.includes('analytics')) return 'Analytics'
  if (pathname.includes('exceptions')) return 'Exceptions'
  if (pathname.includes('connectors')) return 'Connectors'
  if (pathname.includes('data-sources')) return 'Data Sources'
  if (pathname.includes('team')) return 'Team & Permissions'
  if (pathname.includes('notifications')) return 'Notifications'
  if (pathname.includes('billing')) return 'Usage & Billing'
  if (pathname.includes('audit')) return 'Audit Log'
  if (pathname.includes('settings')) return 'System Settings'
  return 'Overview'
}

export default function FlowPilotLayout() {
  const { theme, toggleTheme } = useTheme()
  const { me, loading, logout } = useAuth()
  const loc = useLocation()
  const navigate = useNavigate()
  const basePath = loc.pathname.startsWith('/automate') ? '/automate' : '/flowpilot'
  const navGroups = useMemo(() => buildNavGroups(basePath), [basePath])
  const isDark = theme === 'dark'
  const hasProductToken = typeof window !== 'undefined' && Boolean(localStorage.getItem('aqivo_prod_token_flowpilot-ai'))
  const isLoggedIn = Boolean(me || hasProductToken)

  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [workspaceOpen, setWorkspaceOpen] = useState(false)
  const [activeWorkspace, setActiveWorkspace] = useState('Aqivo Automate')
  const [searchQuery, setSearchQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [notifOpen, setNotifOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [profileModalOpen, setProfileModalOpen] = useState(false)
  const [notifications, setNotifications] = useState<NotificationItem[]>(INITIAL_NOTIFICATIONS)
  const [webMcpReady] = useState(() => isWebMCPAvailable())

  const handleLogout = async () => {
    setProfileOpen(false)
    await logout()
    localStorage.removeItem('aqivo_prod_token_flowpilot-ai')
    navigate('/flowpilot/auth')
  }

  const searchInputRef = useRef<HTMLInputElement>(null)
  const headerRef = useRef<HTMLDivElement>(null)

  const workspaces = useMemo(() => {
    const memberships = me?.memberships ?? []
    if (!memberships.length) {
      return [{ name: 'Aqivo Automate', badge: null as number | null }]
    }
    return memberships.map((m) => ({
      name: m.business_name,
      badge: null as number | null,
    }))
  }, [me?.memberships])

  const unreadCount = notifications.filter((n) => n.unread).length

  const filteredSearch = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return SEARCH_ITEMS.slice(0, 6)
    return SEARCH_ITEMS.filter(
      (item) => item.label.toLowerCase().includes(q) || item.group.toLowerCase().includes(q) || item.meta.toLowerCase().includes(q)
    )
  }, [searchQuery])

  // Keyboard shortcut: Cmd+K / Ctrl+K
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setSearchOpen(true)
        setTimeout(() => searchInputRef.current?.focus(), 10)
      } else if (e.key === 'Escape') {
        setSearchOpen(false)
        setWorkspaceOpen(false)
        setNotifOpen(false)
        setHelpOpen(false)
        setProfileOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  // Close popovers on outside click
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setSearchOpen(false)
        setNotifOpen(false)
        setHelpOpen(false)
        setProfileOpen(false)
      }
    }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [])

  // Register Google WebMCP tools (`document.modelContext ?? navigator.modelContext`)
  const webMcpTools: WebMCPToolDefinition<any>[] = useMemo(
    () => [
      {
        name: 'flowpilot_get_overview',
        description: 'Fetch live FlowPilot AI operational KPIs, pending human approvals, and integration health.',
        inputSchema: {
          type: 'object',
          properties: {
            days: { type: 'number', description: 'Lookback window in days (7, 30, or 90). Defaults to 30.' },
          },
        },
        execute: async ({ days = 30 }) => api.get('/flowpilot/overview', { days }),
      },
      {
        name: 'flowpilot_navigate',
        description: 'Navigate to a FlowPilot AI workspace section.',
        inputSchema: {
          type: 'object',
          properties: {
            section: {
              type: 'string',
              enum: ['overview', 'customer-ops', 'invoice-ops', 'approvals', 'automations', 'settings', 'audit'],
              description: 'Target FlowPilot section slug.',
            },
          },
          required: ['section'],
        },
        execute: async ({ section }) => {
          const path = section === 'overview' ? '/flowpilot' : `/flowpilot/${section}`
          navigate(path)
          return { navigated: path }
        },
      },
      {
        name: 'flowpilot_search',
        description: 'Search FlowPilot workflows, runs, and pages by keyword.',
        inputSchema: {
          type: 'object',
          properties: {
            query: { type: 'string', description: 'Search term such as invoice, refunds, or audit.' },
          },
          required: ['query'],
        },
        execute: async ({ query }) => {
          setSearchQuery(String(query || ''))
          setSearchOpen(true)
          const q = String(query || '').toLowerCase()
          const matches = SEARCH_ITEMS.filter(
            (i) => i.label.toLowerCase().includes(q) || i.group.toLowerCase().includes(q)
          )
          return { query, matches }
        },
      },
      {
        name: 'flowpilot_create_customer_case',
        description: 'Submit a customer support or complaint case for AI classification and refund policy evaluation.',
        inputSchema: {
          type: 'object',
          properties: {
            customer_name: { type: 'string' },
            customer_email: { type: 'string' },
            subject: { type: 'string' },
            body: { type: 'string' },
          },
          required: ['customer_email', 'subject', 'body'],
        },
        execute: async (args) =>
          api.post('/flowpilot/customer-ops/cases', {
            customer_name: args.customer_name || '',
            customer_email: args.customer_email,
            subject: args.subject,
            body: args.body,
            source_channel: 'EMAIL',
            auto_process: true,
          }),
      },
      {
        name: 'flowpilot_decide_approval',
        description: 'Approve or reject a pending FlowPilot human-in-the-loop approval item.',
        inputSchema: {
          type: 'object',
          properties: {
            approval_id: { type: 'string', description: 'UUID of the approval item.' },
            decision: { type: 'string', enum: ['APPROVE', 'REJECT'] },
            comments: { type: 'string' },
          },
          required: ['approval_id', 'decision'],
        },
        execute: async ({ approval_id, decision, comments = '' }) =>
          api.post(`/flowpilot/approvals/${approval_id}/decide`, { decision, comments }),
      },
      {
        name: 'flowpilot_mark_notifications_read',
        description: 'Mark all FlowPilot workspace notifications as read.',
        inputSchema: {
          type: 'object',
          properties: {},
        },
        execute: async () => {
          setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })))
          return { markedAllRead: true }
        },
      },
    ],
    [navigate]
  )

  useEffect(() => {
    return registerWebMCPTools(webMcpTools)
  }, [webMcpTools])

  const markAllRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })))
  }

  const initials = (me?.user.full_name || me?.user.email || 'U')
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

  const sidebarContent = (
    <div className="flex h-full flex-col">
      {/* Workspace Switcher */}
      <div className="relative px-3 pt-3 pb-2">
        <button
          type="button"
          onClick={() => setWorkspaceOpen((o) => !o)}
          className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left transition hover:bg-slate-200/70 dark:hover:bg-white/5"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <img src="/brand/aqivo-mark.png" alt="Aqivo" className="size-7 shrink-0 object-contain" />
            <span className="truncate text-[13px] font-semibold text-slate-900 dark:text-white">
              {activeWorkspace}
            </span>
          </div>
          <ChevronDownIcon className="size-3.5 shrink-0 text-slate-400" />
        </button>

        {workspaceOpen && (
          <div className="absolute left-3 right-3 top-14 z-40 rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-1.5 shadow-xl">
            <p className="px-2.5 py-1.5 text-[11px] font-medium text-slate-400">Workspaces</p>
            {workspaces.map((ws) => {
              const selected = ws.name === activeWorkspace
              return (
                <button
                  key={ws.name}
                  type="button"
                  onClick={() => {
                    setActiveWorkspace(ws.name)
                    setWorkspaceOpen(false)
                  }}
                  className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs font-medium transition ${
                    selected
                      ? 'bg-slate-100 dark:bg-white/10 text-slate-900 dark:text-white'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/5'
                  }`}
                >
                  <span className="truncate">{ws.name}</span>
                  {selected ? (
                    <CheckCircleIcon className="size-4 text-emerald-500 shrink-0" />
                  ) : ws.badge ? (
                    <span className="text-[11px] text-slate-400">{ws.badge}</span>
                  ) : null}
                </button>
              )
            })}
            <div className="my-1 border-t border-slate-100 dark:border-white/10" />
            <button
              type="button"
              onClick={() => {
                setWorkspaceOpen(false)
                navigate('/flowpilot/settings')
              }}
              className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/5"
            >
              <Cog6ToothIcon className="size-3.5" />
              <span>Workspace settings</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setWorkspaceOpen(false)
                navigate('/flowpilot/settings')
              }}
              className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/5"
            >
              <UsersIcon className="size-3.5" />
              <span>Invite teammates</span>
            </button>
          </div>
        )}
      </div>

      {/* Grouped Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-2 space-y-5" aria-label="Aqivo Automate Navigation">
        {navGroups.map((group) => (
          <div key={group.title}>
            <p className="px-2.5 mb-1.5 text-[11px] font-medium text-slate-400 dark:text-slate-500">
              {group.title}
            </p>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const isActive = item.end
                  ? loc.pathname === item.to
                  : loc.pathname === item.to
                const badgeVal = item.label === 'Notifications' ? (unreadCount > 0 ? unreadCount : undefined) : item.badge

                return (
                  <NavLink
                    key={`${group.title}-${item.label}`}
                    to={item.to}
                    end={item.end}
                    onClick={() => setMobileNavOpen(false)}
                    className={`flex items-center justify-between rounded-xl px-2.5 py-1.5 text-[12.5px] font-medium transition ${
                      isActive
                        ? 'bg-white dark:bg-white/10 text-slate-900 dark:text-white shadow-xs ring-1 ring-slate-200/80 dark:ring-white/10 font-semibold'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-white/5 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <item.Icon className={`size-4 shrink-0 ${isActive ? 'text-slate-900 dark:text-white' : 'text-slate-400'}`} />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {badgeVal !== undefined && (
                      <span className="rounded-md bg-slate-200/80 dark:bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                        {badgeVal}
                      </span>
                    )}
                  </NavLink>
                )
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Footer */}
      <div className="border-t border-slate-200/80 dark:border-white/10 px-3 py-3 space-y-2">
        <button
          type="button"
          onClick={toggleTheme}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 shadow-2xs hover:bg-slate-50 dark:hover:bg-white/5 transition"
        >
          {isDark ? <SunIcon className="size-4 shrink-0 text-slate-400" /> : <MoonIcon className="size-4 shrink-0 text-slate-400" />}
          <span className="truncate">{isDark ? 'Light mode' : 'Dark mode'}</span>
        </button>
        <Link
          to="/"
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 shadow-2xs hover:bg-slate-50 dark:hover:bg-white/5 transition"
        >
          <ArrowLeftIcon className="size-4 shrink-0 text-slate-400" />
          <span className="truncate">Back to Aqivo</span>
        </Link>
        {isLoggedIn ? (
          <>
            <button
              type="button"
              onClick={() => setProfileModalOpen(true)}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 shadow-2xs hover:bg-slate-50 dark:hover:bg-white/5 transition"
            >
              <UserCircleIcon className="size-4 shrink-0 text-slate-400" />
              <span className="truncate">Profile Settings</span>
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50/70 dark:bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300 shadow-2xs hover:bg-rose-100 dark:hover:bg-rose-500/20 transition"
            >
              <ArrowRightOnRectangleIcon className="size-4 shrink-0" />
              <span className="truncate">Log out</span>
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={() => {
              localStorage.removeItem('aqivo_prod_token_flowpilot-ai')
              navigate('/flowpilot/auth')
            }}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#1d7afc] px-3 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-[#1668db] transition"
          >
            <ArrowLeftIcon className="size-4 shrink-0 text-white/90" />
            <span className="truncate">Login / Register</span>
          </button>
        )}
      </div>
    </div>
  )

  if (loading && !hasProductToken) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F9FC] dark:bg-[#0B1220] text-xs text-[#718096]">
        Verifying session...
      </div>
    )
  }

  if (!loading && !me && !hasProductToken) {
    return <Navigate to="/flowpilot/auth" replace />
  }

  return (
    <div className="min-h-screen w-full bg-[#f7f8fa] dark:bg-[#080d1a] text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden md:flex shrink-0 flex-col bg-[#f4f5f7] dark:bg-[#0b1120] border-r border-slate-200/80 dark:border-white/10 transition-all duration-200 ${
          sidebarCollapsed ? 'w-16 overflow-hidden' : 'w-60'
        }`}
      >
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs" onClick={() => setMobileNavOpen(false)} />
          <aside className="relative z-10 w-64 bg-[#f4f5f7] dark:bg-[#0b1120] h-full shadow-2xl">
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              className="absolute right-3 top-3 rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/60"
              aria-label="Close navigation"
            >
              <XMarkIcon className="size-4" />
            </button>
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 bg-white dark:bg-[#0e1629]">
        {/* Top Bar */}
        <header
          ref={headerRef}
          className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-slate-200/80 dark:border-white/10 bg-white/95 dark:bg-[#0e1629]/95 backdrop-blur-sm px-4 sm:px-6 py-2.5"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarCollapsed((c) => !c)}
              className="hidden md:inline-flex rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-white/5"
              title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-label="Toggle sidebar"
            >
              <Bars3Icon className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="md:hidden rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-white/5"
              aria-label="Open navigation"
            >
              <Bars3Icon className="size-5" />
            </button>
            <div className="flex items-center gap-1.5 text-xs text-slate-400">
              <Squares2X2Icon className="size-3.5" />
              <span>Workspace</span>
              <span>&gt;</span>
              <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                {getBreadcrumb(loc.pathname)}
              </span>
            </div>
          </div>

          {/* Right Controls: Search, Notifications, Help, Avatar */}
          <div className="flex items-center gap-2 relative">
            {/* Search Input + Command Dropdown */}
            <div className="relative">
              <div className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/5 px-3 py-1.5 w-44 sm:w-64 focus-within:border-[#1d7afc] focus-within:ring-2 focus-within:ring-[#1d7afc]/15 transition">
                <MagnifyingGlassIcon className="size-3.5 text-slate-400 shrink-0" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onFocus={() => setSearchOpen(true)}
                  onChange={(e) => {
                    setSearchQuery(e.target.value)
                    setSearchOpen(true)
                  }}
                  placeholder="Search..."
                  className="w-full bg-transparent text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
                />
                <kbd className="hidden sm:inline-block rounded border border-slate-200 dark:border-white/10 px-1 py-0.5 text-[10px] text-slate-400">
                  ⌘K
                </kbd>
              </div>

              {searchOpen && (
                <div className="absolute right-0 top-11 z-40 w-80 sm:w-96 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11192e] p-2 shadow-2xl">
                  {(['Workflows', 'Runs', 'Pages'] as const).map((grp) => {
                    const rows = filteredSearch.filter((i) => i.group === grp)
                    if (!rows.length) return null
                    return (
                      <div key={grp} className="mb-1.5 last:mb-0">
                        <p className="px-2.5 py-1 text-[11px] font-medium text-slate-400">{grp}</p>
                        {rows.map((row) => (
                          <button
                            key={`${row.group}-${row.label}`}
                            type="button"
                            onClick={() => {
                              setSearchOpen(false)
                              navigate(row.to)
                            }}
                            className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs hover:bg-slate-100 dark:hover:bg-white/5 transition"
                          >
                            <span className="flex items-center gap-2 font-medium text-slate-800 dark:text-slate-100">
                              <row.Icon className="size-3.5 text-slate-400" />
                              <span>{row.label}</span>
                            </span>
                            <span className="text-[11px] text-slate-400">{row.meta}</span>
                          </button>
                        ))}
                      </div>
                    )
                  })}
                  {!filteredSearch.length && (
                    <p className="px-3 py-4 text-center text-xs text-slate-400">No matching workflows or pages.</p>
                  )}
                  <div className="mt-1.5 flex items-center justify-between border-t border-slate-100 dark:border-white/10 px-2.5 pt-2 text-[11px] text-slate-400">
                    <span>↵ Open</span>
                    <span>⌘K Search</span>
                  </div>
                </div>
              )}
            </div>

            {/* Notification Bell + Popover */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((o) => !o)
                  setHelpOpen(false)
                }}
                aria-label="Notifications"
                className="relative flex size-8 items-center justify-center rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 text-slate-600 dark:text-slate-300 hover:bg-slate-50 transition"
              >
                <BellIcon className="size-4" />
                {unreadCount > 0 && (
                  <span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-[#1d7afc] ring-2 ring-white dark:ring-[#0e1629]" />
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 top-11 z-40 w-80 sm:w-96 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11192e] p-3 shadow-2xl">
                  <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 dark:border-white/10">
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">Notifications</span>
                    <button
                      type="button"
                      onClick={markAllRead}
                      className="text-xs font-medium text-[#1d7afc] hover:underline"
                    >
                      Mark all read
                    </button>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-white/5 my-1">
                    {notifications.map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => {
                          setNotifications((prev) =>
                            prev.map((item) => (item.id === n.id ? { ...item, unread: false } : item))
                          )
                          setNotifOpen(false)
                          navigate(n.to)
                        }}
                        className="flex w-full items-start justify-between gap-3 rounded-xl px-2 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-white/5 transition"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span
                            className={`mt-1.5 size-1.5 shrink-0 rounded-full ${
                              n.unread ? 'bg-[#1d7afc]' : 'bg-transparent'
                            }`}
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">{n.title}</p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{n.subtitle}</p>
                          </div>
                        </div>
                        <span className="shrink-0 text-[11px] text-slate-400">{n.time}</span>
                      </button>
                    ))}
                  </div>
                  <div className="pt-2 border-t border-slate-100 dark:border-white/10 flex items-center justify-between">
                    <Link
                      to="/flowpilot/approvals"
                      onClick={() => setNotifOpen(false)}
                      className="text-xs font-medium text-[#1d7afc] hover:underline"
                    >
                      Open all notifications &rarr;
                    </Link>
                    <span className="text-[11px] text-slate-400">{notifications.length}</span>
                  </div>
                </div>
              )}
            </div>

            {/* Help & WebMCP Status */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setHelpOpen((o) => !o)
                  setNotifOpen(false)
                }}
                className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 transition"
              >
                Help
              </button>

              {helpOpen && (
                <div className="absolute right-0 top-11 z-40 w-80 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11192e] p-3.5 shadow-2xl text-xs">
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-semibold text-slate-900 dark:text-white">Google WebMCP</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        webMcpReady
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : 'bg-blue-500/10 text-[#1d7afc]'
                      }`}
                    >
                      {webMcpReady ? 'Active in Browser' : '6 Tools Ready'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed mb-2.5">
                    Exposes Aqivo Automate actions via{' '}
                    <code className="rounded bg-slate-100 dark:bg-white/10 px-1 py-0.5 text-[10px]">
                      document.modelContext
                    </code>{' '}
                    so Chrome AI agents can inspect KPIs, triage cases, and navigate without DOM scraping.
                  </p>
                  <div className="space-y-1 max-h-36 overflow-y-auto">
                    {webMcpTools.map((t) => (
                      <div key={t.name} className="rounded-lg bg-slate-50 dark:bg-white/5 px-2 py-1.5">
                        <p className="font-mono text-[10px] font-semibold text-slate-800 dark:text-slate-200">
                          {t.name}
                        </p>
                      </div>
                    ))}
                  </div>
                  {!webMcpReady && (
                    <p className="mt-2.5 text-[10px] text-slate-400">
                      Enable <span className="font-mono">chrome://flags/#enable-webmcp-testing</span> in Chrome to invoke
                      tools from the browser agent.
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* User Avatar & Profile Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((o) => !o)
                  setNotifOpen(false)
                  setHelpOpen(false)
                }}
                aria-label="Profile settings menu"
                title={me?.user.full_name || me?.user.email || 'Profile settings'}
                className="flex size-8 items-center justify-center rounded-full bg-slate-900 dark:bg-[#1d7afc] text-white text-[11px] font-bold select-none ring-2 ring-transparent hover:ring-[#1d7afc]/30 transition"
              >
                {initials}
              </button>

              {profileOpen && (
                <div className="absolute right-0 top-11 z-40 w-64 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11192e] p-2 shadow-2xl text-xs">
                  <div className="px-2.5 py-2 border-b border-slate-100 dark:border-white/10 mb-1.5">
                    <p className="font-semibold text-slate-900 dark:text-white truncate">
                      {me?.user.full_name || 'Aqivo Operator'}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {me?.user.email || 'Authenticated session'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false)
                      setProfileModalOpen(true)
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 transition"
                  >
                    <UserCircleIcon className="size-4 text-slate-400" />
                    <span>Profile Settings</span>
                  </button>
                  <Link
                    to="/flowpilot/settings"
                    onClick={() => setProfileOpen(false)}
                    className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 transition"
                  >
                    <Cog6ToothIcon className="size-4 text-slate-400" />
                    <span>System Settings</span>
                  </Link>
                  <div className="my-1 border-t border-slate-100 dark:border-white/10" />
                  {isLoggedIn ? (
                    <button
                      type="button"
                      onClick={() => void handleLogout()}
                      className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition"
                    >
                      <ArrowRightOnRectangleIcon className="size-4" />
                      <span>Log out</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false)
                        navigate('/flowpilot/auth')
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 font-semibold text-[#1d7afc] hover:bg-blue-50 dark:hover:bg-white/5 transition"
                    >
                      <ArrowLeftIcon className="size-4" />
                      <span>Login / Register</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 p-5 sm:p-7 max-w-[1400px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
      <ProfileSettingsModal
        open={profileModalOpen}
        onClose={() => setProfileModalOpen(false)}
        productLabel="Aqivo Automate"
        onLogout={handleLogout}
      />
    </div>
  )
}
