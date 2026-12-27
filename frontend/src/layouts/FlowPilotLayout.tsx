import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import {
  Squares2X2Icon,
  InboxIcon,
  DocumentTextIcon,
  CheckBadgeIcon,
  BoltIcon,
  Cog6ToothIcon,
  ClipboardDocumentListIcon,
  SunIcon,
  MoonIcon,
  ArrowLeftIcon,
} from '@heroicons/react/24/outline'
import { useTheme } from '@/context/ThemeContext'
import { useAuth } from '@/features/auth/AuthContext'

const NAV_MAIN = [
  { to: '/flowpilot', label: 'Overview', Icon: Squares2X2Icon, end: true },
  { to: '/flowpilot/customer-ops', label: 'Customer Operations', Icon: InboxIcon },
  { to: '/flowpilot/invoice-ops', label: 'Invoice Operations', Icon: DocumentTextIcon },
  { to: '/flowpilot/approvals', label: 'Approvals', Icon: CheckBadgeIcon },
  { to: '/flowpilot/automations', label: 'Automations & Integrations', Icon: BoltIcon },
  { to: '/flowpilot/settings', label: 'Policies & AI Config', Icon: Cog6ToothIcon },
  { to: '/flowpilot/audit', label: 'Audit Logs', Icon: ClipboardDocumentListIcon },
]

export default function FlowPilotLayout() {
  const { theme, toggleTheme } = useTheme()
  const { me } = useAuth()
  const loc = useLocation()
  const isDark = theme === 'dark'

  return (
    <div className="min-h-screen w-full bg-[#f8fafc] dark:bg-[#080d1a] text-[#0f172a] dark:text-slate-100 flex">
      {/* Sidebar */}
      <aside className="hidden md:flex w-64 shrink-0 flex-col bg-[#080d1a] text-white border-r border-white/10 p-4">
        <div className="flex items-center justify-between px-2 py-2 mb-6">
          <div>
            <p className="text-sm font-extrabold tracking-tight text-white">FlowPilot AI</p>
            <p className="text-[10px] text-slate-400">Operations Automation</p>
          </div>
          <span className="rounded bg-[#0a74cc]/20 px-2 py-0.5 text-[10px] font-bold text-[#7fb7ff]">PRO</span>
        </div>

        <nav className="flex-1 space-y-1" aria-label="FlowPilot Navigation">
          {NAV_MAIN.map((item) => {
            const active = item.end ? loc.pathname === item.to : loc.pathname.startsWith(item.to)
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={`flex items-center gap-3 rounded-lg px-3 py-2 text-xs font-semibold transition ${
                  active ? 'bg-[#0a74cc] text-white' : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                <item.Icon className="size-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            )
          })}
        </nav>

        <div className="pt-4 border-t border-white/10 space-y-2">
          <button
            onClick={toggleTheme}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-300 hover:bg-white/5"
          >
            {isDark ? <SunIcon className="size-4" /> : <MoonIcon className="size-4" />}
            <span>{isDark ? 'Light Mode' : 'Dark Mode'}</span>
          </button>
          <Link
            to="/dashboard"
            className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-300 hover:bg-white/5"
          >
            <ArrowLeftIcon className="size-4" />
            <span>Back to Workspace</span>
          </Link>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 bg-white dark:bg-[#0e1629] px-6 py-3.5">
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Automate business operations. Keep humans in control.
          </p>
          <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            {me?.user.full_name || me?.user.email || 'Operator'}
          </div>
        </header>
        <main className="flex-1 p-6 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
