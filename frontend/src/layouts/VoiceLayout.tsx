import { useState } from 'react'
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  Activity,
  ArrowLeft,
  BarChart3,
  BookOpen,
  CalendarClock,
  CreditCard,
  FileText,
  Hash,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  MessageSquareText,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Phone,
  PhoneForwarded,
  Plug,
  Radio,
  Settings,
  ShieldCheck,
  Sun,
  UserCircle,
  Users,
  X,
} from 'lucide-react'
import { useTheme } from '@/context/ThemeContext'
import { useAuth } from '@/features/auth/AuthContext'
import { ProfileSettingsModal } from '@/components/auth/ProfileSettingsModal'

const NAV_GROUPS = [
  {
    title: 'MAIN NAVIGATION',
    items: [
      { to: '/voice', label: 'Overview', Icon: LayoutDashboard, end: true },
      { to: '/voice/agents', label: 'Voice Agents', Icon: Activity },
      { to: '/voice/numbers', label: 'Phone Numbers', Icon: Hash },
      { to: '/voice/calls', label: 'Calls', Icon: Phone },
      { to: '/voice/campaigns', label: 'Campaigns', Icon: Megaphone },
      { to: '/voice/conversations', label: 'Conversations', Icon: MessageSquareText },
      { to: '/voice/knowledge', label: 'Knowledge Base', Icon: BookOpen },
      { to: '/voice/integrations', label: 'Integrations', Icon: Plug },
      { to: '/voice/analytics', label: 'Analytics', Icon: BarChart3 },
    ],
  },
  {
    title: 'OPERATIONS',
    items: [
      { to: '/voice/live', label: 'Live Monitor', Icon: Radio },
      { to: '/voice/transfers', label: 'Call Transfers', Icon: PhoneForwarded },
      { to: '/voice/logs', label: 'Call Logs', Icon: FileText },
      { to: '/voice/schedules', label: 'Schedules', Icon: CalendarClock },
    ],
  },
  {
    title: 'MANAGEMENT',
    items: [
      { to: '/voice/team', label: 'Team', Icon: Users },
      { to: '/voice/billing', label: 'Usage & Billing', Icon: CreditCard },
      { to: '/voice/audit', label: 'Audit Logs', Icon: ShieldCheck },
      { to: '/voice/platform', label: 'Platform & QA', Icon: Activity },
      { to: '/voice/settings', label: 'Settings', Icon: Settings },
    ],
  },
]

export default function VoiceLayout() {
  const { theme, toggleTheme } = useTheme()
  const { me, loading, logout } = useAuth()
  const loc = useLocation()
  const navigate = useNavigate()
  const [profileOpen, setProfileOpen] = useState(false)
  const [profileModalOpen, setProfileModalOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const isDark = theme === 'dark'
  const hasProductToken = typeof window !== 'undefined' && Boolean(localStorage.getItem('aqivo_prod_token_aqivo-voice'))
  const isLoggedIn = Boolean(me || hasProductToken)

  const handleLogout = async () => {
    setProfileOpen(false)
    await logout()
    localStorage.removeItem('aqivo_prod_token_aqivo-voice')
    navigate('/voice/auth')
  }

  if (loading && !hasProductToken) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F9FC] dark:bg-[#0B1220] text-xs text-[#718096]">
        Verifying session...
      </div>
    )
  }

  if (!loading && !me && !hasProductToken) {
    return <Navigate to="/voice/auth" replace />
  }

  const renderSidebar = (isMobile = false) => (
    <div className="flex h-full flex-col bg-[#F7F9FC] dark:bg-[#101A2B] border-r border-[#E7ECF2] dark:border-white/10">
      <div className="flex items-center justify-between gap-2 px-3.5 py-3.5 border-b border-[#E7ECF2] dark:border-white/10">
        <div className="flex items-center gap-2.5 min-w-0">
          <img src="/brand/aqivo-mark.png" alt="Aqivo" className="size-7 shrink-0 object-contain" />
          {(!collapsed || isMobile) && (
            <div className="min-w-0">
              <p className="text-sm font-bold text-[#172033] dark:text-white leading-tight truncate">Aqivo Voice</p>
              <p className="text-[10px] text-[#718096] dark:text-slate-400 truncate">Voice AI Operations</p>
            </div>
          )}
        </div>
        {!isMobile ? (
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="rounded-lg p-1 text-[#718096] hover:bg-slate-200/60 dark:hover:bg-white/10"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="rounded-lg p-1 text-[#718096]"
            aria-label="Close navigation"
          >
            <X className="size-4" />
          </button>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4" aria-label="Aqivo Voice Navigation">
        {NAV_GROUPS.map((group) => (
          <div key={group.title} className="space-y-1">
            {(!collapsed || isMobile) && (
              <p className="px-2.5 text-[10px] font-semibold tracking-wider text-[#718096] dark:text-slate-400">
                {group.title}
              </p>
            )}
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const active = item.end ? loc.pathname === item.to : loc.pathname.startsWith(item.to)
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    title={collapsed && !isMobile ? item.label : undefined}
                    onClick={() => setMobileOpen(false)}
                    className={`flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                      active
                        ? 'bg-white dark:bg-white/10 text-[#0095D4] dark:text-[#02CCFE] shadow-2xs ring-1 ring-[#E7ECF2] dark:ring-white/10 font-semibold'
                        : 'text-[#172033]/80 dark:text-slate-300 hover:bg-slate-200/50 dark:hover:bg-white/5'
                    }`}
                  >
                    <item.Icon className={`size-4 shrink-0 ${active ? 'text-[#00BFFF]' : 'text-[#718096] dark:text-slate-400'}`} />
                    {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
                  </NavLink>
                )
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-[#E7ECF2] dark:border-white/10 p-3 space-y-2">
        <button
          type="button"
          onClick={toggleTheme}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-2.5 py-1.5 text-xs font-medium text-[#172033] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 transition"
        >
          {isDark ? <Sun className="size-3.5 shrink-0" /> : <Moon className="size-3.5 shrink-0" />}
          {(!collapsed || isMobile) && <span className="truncate">{isDark ? 'Light mode' : 'Dark mode'}</span>}
        </button>
        <Link
          to="/"
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-2.5 py-1.5 text-xs font-medium text-[#172033] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 transition"
        >
          <ArrowLeft className="size-3.5 shrink-0" />
          {(!collapsed || isMobile) && <span className="truncate">Back to Aqivo</span>}
        </Link>
        {isLoggedIn ? (
          <>
            <button
              type="button"
              onClick={() => setProfileModalOpen(true)}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-2.5 py-1.5 text-xs font-medium text-[#172033] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 transition"
            >
              <UserCircle className="size-3.5 shrink-0" />
              {(!collapsed || isMobile) && <span className="truncate">Profile Settings</span>}
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-rose-200 dark:border-rose-500/30 bg-rose-50/70 dark:bg-rose-500/10 px-2.5 py-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-500/20 transition"
            >
              <LogOut className="size-3.5 shrink-0" />
              {(!collapsed || isMobile) && <span className="truncate">Log out</span>}
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={() => {
              localStorage.removeItem('aqivo_prod_token_aqivo-voice')
              navigate('/voice/auth')
            }}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#0095D4] hover:bg-[#0082ba] px-2.5 py-1.5 text-xs font-semibold text-white transition"
          >
            <ArrowLeft className="size-3.5 shrink-0" />
            {(!collapsed || isMobile) && <span className="truncate">Login / Register</span>}
          </button>
        )}
      </div>
    </div>
  )

  return (
    <div className="min-h-screen w-full bg-[#F7F9FC] dark:bg-[#0B1220] text-[#172033] dark:text-slate-100 flex">
      <aside className={`hidden md:block shrink-0 transition-all duration-200 ${collapsed ? 'w-16' : 'w-60'}`}>
        {renderSidebar(false)}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div className="fixed inset-0 bg-slate-900/40" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-10 w-64 h-full shadow-2xl">{renderSidebar(true)}</aside>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0 bg-white dark:bg-[#0B1220]">
        <header className="flex items-center justify-between gap-3 border-b border-[#E7ECF2] dark:border-white/10 px-4 md:px-6 py-3 text-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="md:hidden rounded-lg border border-[#E7ECF2] dark:border-white/10 p-1.5"
              aria-label="Open menu"
            >
              <Menu className="size-4" />
            </button>
            <span className="text-[#718096] dark:text-slate-400 truncate">
              Intelligent conversations. Automated at scale.
            </span>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <Link
              to="/voice/onboarding"
              className="hidden sm:inline-flex rounded-lg border border-[#E7ECF2] dark:border-white/10 px-2.5 py-1 text-[11px] font-medium hover:bg-slate-50 dark:hover:bg-white/5"
            >
              Setup Guide
            </Link>
            <Link
              to="/voice/agents"
              className="rounded-lg bg-[#0095D4] hover:bg-[#0082ba] px-3 py-1.5 text-[11px] font-semibold text-white transition"
            >
              + New Voice Agent
            </Link>
            <div className="relative">
              <button
                type="button"
                onClick={() => setProfileOpen((o) => !o)}
                className="flex items-center gap-2 rounded-lg border border-[#E7ECF2] dark:border-white/10 px-2.5 py-1 font-semibold text-[#172033] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 transition"
              >
                <UserCircle className="size-4 text-[#0095D4]" />
                <span className="hidden sm:inline">{me?.user.full_name || me?.user.email || 'Operator'}</span>
              </button>
              {profileOpen && (
                <div className="absolute right-0 top-10 z-40 w-56 rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-1.5 shadow-xl text-xs">
                  <div className="px-2.5 py-1.5 border-b border-[#E7ECF2] dark:border-white/10 mb-1">
                    <p className="font-semibold text-[#172033] dark:text-white truncate">{me?.user.full_name || 'Operator'}</p>
                    <p className="text-[11px] text-[#718096] truncate">{me?.user.email || 'Signed in'}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false)
                      setProfileModalOpen(true)
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 hover:bg-slate-100 dark:hover:bg-white/5"
                  >
                    <UserCircle className="size-3.5 text-[#718096]" />
                    <span>Profile Settings</span>
                  </button>
                  <Link
                    to="/voice/settings"
                    onClick={() => setProfileOpen(false)}
                    className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 hover:bg-slate-100 dark:hover:bg-white/5"
                  >
                    <Settings className="size-3.5 text-[#718096]" />
                    <span>Voice Settings</span>
                  </Link>
                  {isLoggedIn && (
                    <button
                      type="button"
                      onClick={() => void handleLogout()}
                      className="mt-1 flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                    >
                      <LogOut className="size-3.5" />
                      <span>Log out</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </header>
        <main className="flex-1 p-4 md:p-6 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
      <ProfileSettingsModal
        open={profileModalOpen}
        onClose={() => setProfileModalOpen(false)}
        productLabel="Aqivo Voice"
        onLogout={handleLogout}
      />
    </div>
  )
}
