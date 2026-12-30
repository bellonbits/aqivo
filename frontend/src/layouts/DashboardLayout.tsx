import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { BarChart3, Search, ShoppingBag, Truck, Building2, CalendarDays, CreditCard, ExternalLink, Globe, Home, Inbox, LogOut, Lock, Mail, Megaphone, MessageCircle, Plug, MoreHorizontal, Package, Phone, Scissors, Settings, Sparkles, Star, Users, X, type LucideIcon } from 'lucide-react'
import { motion } from 'framer-motion'
import { useAuth } from '@/features/auth/AuthContext'
import { useToast } from '@/hooks/useToast'
import { useBusiness } from '@/hooks/useBusiness'
import { useT } from '@/lib/i18n'
import { Logo } from '@/components/Logo'
import { PageLoading, Button } from '@/components/ui'
import { PhoneVerificationModal } from '@/features/auth/PhoneVerificationModal'
import { cn } from '@/lib/cn'
import { fmtDate } from '@/lib/format'

interface NavItem { to: string; key: string; icon: LucideIcon; feature?: string; ownerOnly?: boolean; staffHidden?: boolean; end?: boolean }
const NAV: NavItem[] = [
  { to: '/aqivo-store/dashboard', key: 'nav.dashboard', icon: Home, end: true },
  { to: '/aqivo-store/dashboard/business', key: 'nav.business', icon: Building2, staffHidden: true },
  { to: '/aqivo-store/dashboard/website', key: 'nav.website', icon: Globe, feature: 'website', staffHidden: true },
  { to: '/aqivo-store/dashboard/orders', key: 'nav.orders', icon: ShoppingBag },
  { to: '/aqivo-store/dashboard/products', key: 'nav.products', icon: Package },
  { to: '/aqivo-store/dashboard/services', key: 'nav.services', icon: Scissors },
  { to: '/aqivo-store/dashboard/customers', key: 'nav.customers', icon: Users, feature: 'customers' },
  { to: '/aqivo-store/dashboard/leads', key: 'nav.leads', icon: Inbox, feature: 'leads', staffHidden: true },
  { to: '/aqivo-store/dashboard/bookings', key: 'nav.bookings', icon: CalendarDays, feature: 'bookings' },
  { to: '/aqivo-store/dashboard/reviews', key: 'nav.reviews', icon: Star, feature: 'reviews' },
  { to: '/aqivo-store/dashboard/payments', key: 'nav.payments', icon: CreditCard, feature: 'customers', staffHidden: true },
  { to: '/aqivo-store/dashboard/marketing', key: 'nav.marketing', icon: Megaphone, feature: 'marketing', staffHidden: true },
  { to: '/aqivo-store/dashboard/analytics', key: 'nav.analytics', icon: BarChart3, feature: 'analytics', staffHidden: true },
  { to: '/aqivo-store/dashboard/ai', key: 'nav.ai', icon: Sparkles, feature: 'ai', staffHidden: true },
  { to: '/aqivo-store/dashboard/seo', key: 'nav.seo', icon: Search, staffHidden: true },
  { to: '/aqivo-store/dashboard/connections', key: 'nav.connections', icon: Plug, staffHidden: true },
  { to: '/aqivo-store/dashboard/whatsapp', key: 'nav.whatsapp', icon: MessageCircle, feature: 'leads', staffHidden: true },
  { to: '/aqivo-store/dashboard/store', key: 'nav.store', icon: Truck, staffHidden: true },
  { to: '/aqivo-store/dashboard/settings', key: 'nav.settings', icon: Settings, staffHidden: true },
]
const TAB_KEYS = ['/aqivo-store/dashboard', '/aqivo-store/dashboard/bookings', '/aqivo-store/dashboard/leads', '/aqivo-store/dashboard/customers']

export default function DashboardLayout() {
  const { me, loading, logout, stopImpersonation } = useAuth()
  const { summary, isLoading, has } = useBusiness()
  const t = useT()
  const nav = useNavigate()
  const loc = useLocation()
  const [more, setMore] = useState(false)
  const [verifyModalOpen, setVerifyModalOpen] = useState(false)
  useEffect(() => {
    setMore(false)
    const titles: Record<string, string> = {
      '/aqivo-store/dashboard': 'Dashboard',
      '/aqivo-store/dashboard/business': 'My Business',
      '/aqivo-store/dashboard/website': 'Website & Storefront',
      '/aqivo-store/dashboard/orders': 'Orders',
      '/aqivo-store/dashboard/products': 'Products',
      '/aqivo-store/dashboard/services': 'Services',
      '/aqivo-store/dashboard/customers': 'Customers',
      '/aqivo-store/dashboard/leads': 'Leads',
      '/aqivo-store/dashboard/bookings': 'Bookings',
      '/aqivo-store/dashboard/reviews': 'Reviews',
      '/aqivo-store/dashboard/payments': 'Payments',
      '/aqivo-store/dashboard/marketing': 'Marketing',
      '/aqivo-store/dashboard/analytics': 'Analytics',
      '/aqivo-store/dashboard/ai': 'Aqivo AI',
      '/aqivo-store/dashboard/seo': 'SEO & Domains',
      '/aqivo-store/dashboard/connections': 'Connections',
      '/aqivo-store/dashboard/whatsapp': 'WhatsApp',
      '/aqivo-store/dashboard/store': 'Store & Delivery',
      '/aqivo-store/dashboard/settings': 'Settings',
    }
    const current = titles[loc.pathname]
    document.title = current ? `Aqivo — ${current}` : 'Aqivo — Dashboard'
  }, [loc.pathname])

  useEffect(() => {
    if (!loading && !me) nav('/login', { replace: true, state: { from: loc.pathname } })
    else if (!loading && me && me.memberships.length === 0 && !me.user.platform_role) nav('/onboarding', { replace: true })
    else if (!loading && me && me.memberships.length === 0 && me.user.platform_role) nav('/admin', { replace: true })
  }, [loading, me, nav, loc.pathname])

  if (loading || !me || isLoading || !summary) return <PageLoading />
  const isStaff = summary.role === 'STAFF'
  const items = NAV.filter((i) => !(isStaff && i.staffHidden))
  const tabs = TAB_KEYS.map((k) => items.find((i) => i.to === k)).filter(Boolean) as NavItem[]
  const sub = summary.subscription
  const b = summary.business

  const link = (i: NavItem, mobile = false) => {
    const locked = i.feature && !has(i.feature)
    return (
      <NavLink key={i.to} to={i.to} end={i.end}
        className={({ isActive }) => cn('flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] font-semibold transition-colors',
          mobile ? (isActive ? 'btn-brand' : 'bg-white ring-1 ring-line') : (isActive ? 'bg-white text-ink shadow-sm ring-1 ring-white' : 'text-muted hover:bg-white/60 hover:text-ink'))}>
        <i.icon className="size-[18px] shrink-0" />
        <span className="flex-1">{t(i.key)}</span>
        {locked && <Lock className="size-3.5 opacity-60" aria-label="Upgrade required" />}
      </NavLink>
    )
  }

  return (
    <div className="min-h-dvh md:flex">
      <aside className="glass sticky top-0 hidden h-dvh w-64 shrink-0 flex-col rounded-none border-y-0 border-l-0 p-4 md:flex">
        <Link to="/aqivo-store/dashboard" className="mb-6 px-2 pt-1"><Logo /></Link>
        <nav className="flex-1 space-y-0.5 overflow-y-auto" aria-label="Main">{items.map((i) => link(i))}</nav>
        <div className="mt-4 rounded-2xl bg-white/70 p-3 ring-1 ring-white">
          <p className="truncate text-sm font-bold text-ink">{b.name}</p>
          <p className="mt-0.5 text-xs text-muted">{summary.plan.name} plan{sub?.status === 'TRIAL' ? ' · trial' : ''}</p>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <a href={summary.urls.profile} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline">View your page <ExternalLink className="size-3" /></a>
            <Link to="/analytics-suite" className="inline-flex items-center gap-1 text-xs font-semibold text-ink hover:text-brand hover:underline">Aqivo Analytics <BarChart3 className="size-3" /></Link>
            <Link to="/flowpilot" className="inline-flex items-center gap-1 text-xs font-semibold text-ink hover:text-brand hover:underline">Aqivo Automate <Sparkles className="size-3" /></Link>
            <Link to="/voice" className="inline-flex items-center gap-1 text-xs font-semibold text-ink hover:text-brand hover:underline">Aqivo Voice <Phone className="size-3" /></Link>
          </div>
        </div>
        <button onClick={() => void logout().then(() => nav('/login'))} className="mt-2 flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-muted hover:bg-white/60 hover:text-ink"><LogOut className="size-4" /> Sign out</button>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col overflow-x-hidden">
        {summary.impersonating && (
          <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-300 px-4 py-2 text-sm font-semibold text-amber-950">
            <span>Support mode: you're managing {b.name}. Everything you change is recorded in the audit log.</span>
            <Button size="sm" variant="dark" onClick={() => void stopImpersonation().then(() => nav('/admin'))}>Exit</Button>
          </div>
        )}
        <SubscriptionBanner sub={sub} />
        <EmailVerificationPromptBanner />
        <PhoneVerificationPromptBanner onOpenVerify={() => setVerifyModalOpen(true)} />
        {b.status === 'SUSPENDED' && <div className="bg-red-600 px-4 py-2 text-sm font-semibold text-white">This business is suspended. Contact Aqivo support.</div>}
        <header className="sticky top-0 z-30 flex items-center justify-between glass rounded-none border-x-0 border-t-0 px-4 py-3 md:hidden">
          <Link to="/aqivo-store/dashboard" className="min-w-0"><p className="truncate text-base font-extrabold">{b.name}</p><p className="text-xs text-muted">{summary.plan.name} plan</p></Link>
          <a href={summary.urls.profile} target="_blank" rel="noreferrer" aria-label="View your public page" className="grid size-10 place-items-center rounded-full bg-white ring-1 ring-line"><ExternalLink className="size-4" /></a>
        </header>
        <main className={cn('mx-auto w-full flex-1 min-w-0 max-w-full overflow-x-hidden', loc.pathname === '/aqivo-store/dashboard/website' ? 'max-w-none p-0 pb-20 md:pb-0' : 'max-w-6xl px-4 pb-28 pt-5 md:px-8 md:pb-12 md:pt-8')}><motion.div key={loc.pathname} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }} className="min-w-0 max-w-full"><Outlet /></motion.div></main>
      </div>

      {/* Mobile: purpose-built bottom navigation, not a shrunken sidebar */}
      <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 glass rounded-none border-x-0 border-b-0 md:hidden pb-safe" aria-label="Main">
        {tabs.map((i) => (
          <NavLink key={i.to} to={i.to} end={i.end} className={({ isActive }) => cn('flex flex-col items-center gap-0.5 py-2 text-[11px] font-bold', isActive ? 'text-ink' : 'text-muted')}>
            {({ isActive }) => (<><span className={cn('grid h-7 w-12 place-items-center rounded-full', isActive && 'btn-brand')}><i.icon className="size-5" /></span>{t(i.key).split(' ')[0]}</>)}
          </NavLink>
        ))}
        <button onClick={() => setMore(true)} className="flex flex-col items-center gap-0.5 py-2 text-[11px] font-bold text-muted"><span className="grid h-7 w-12 place-items-center"><MoreHorizontal className="size-5" /></span>More</button>
      </nav>
      {more && (
        <div className="fixed inset-0 z-50 flex flex-col bg-paper md:hidden" role="dialog" aria-modal="true" aria-label="All sections">
          <div className="flex items-center justify-between border-b border-line px-4 py-3"><Logo /><button aria-label="Close menu" onClick={() => setMore(false)} className="grid size-10 place-items-center rounded-full bg-white ring-1 ring-line"><X className="size-5" /></button></div>
          <div className="grid flex-1 content-start gap-2 overflow-y-auto p-4">{items.map((i) => link(i, true))}
            <button onClick={() => void logout().then(() => nav('/login'))} className="mt-2 flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] font-semibold text-bad"><LogOut className="size-[18px]" /> Sign out</button></div>
        </div>
      )}

      <PhoneVerificationModal
        open={verifyModalOpen}
        onClose={() => setVerifyModalOpen(false)}
        initialPhone={me.user.phone}
      />
    </div>
  )
}

function EmailVerificationPromptBanner() {
  const { me, resendEmailVerification, reload } = useAuth()
  const toast = useToast()
  const [searchParams, setSearchParams] = useSearchParams()
  const [dismissed, setDismissed] = useState(false)
  const [sending, setSending] = useState(false)
  const [checking, setChecking] = useState(false)
  const [sent, setSent] = useState(false)

  // 1. Auto-reload when redirected with ?verified=true
  useEffect(() => {
    if (searchParams.get('verified') === 'true') {
      void (async () => {
        try {
          await reload()
          toast.ok('Email verified successfully! Welcome to your dashboard.')
        } catch {
          // ignore
        } finally {
          const nextParams = new URLSearchParams(searchParams)
          nextParams.delete('verified')
          setSearchParams(nextParams, { replace: true })
        }
      })()
    }
  }, [searchParams, reload, toast, setSearchParams])

  // 2. Auto-refresh auth status on window focus/visibility if email is not yet verified
  useEffect(() => {
    if (!me?.user || !me.user.email || me.user.email_verified) return

    const handleFocus = () => {
      void reload()
    }
    window.addEventListener('focus', handleFocus)
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') handleFocus()
    })

    return () => {
      window.removeEventListener('focus', handleFocus)
    }
  }, [me?.user, reload])

  if (!me?.user || !me.user.email || me.user.email_verified || dismissed) return null

  const handleResend = async () => {
    setSending(true)
    try {
      await resendEmailVerification()
      setSent(true)
      toast.ok(`Verification link sent to ${me.user.email}`)
    } catch (err: unknown) {
      toast.err(err instanceof Error ? err.message : 'Failed to send verification email')
    } finally {
      setSending(false)
    }
  }

  const handleCheckStatus = async () => {
    setChecking(true)
    try {
      await reload()
      toast.ok('Checked email verification status.')
    } catch {
      // ignore
    } finally {
      setChecking(false)
    }
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs sm:text-sm font-semibold text-amber-950">
      <div className="flex items-center gap-2">
        <span className="grid size-5 place-items-center rounded-full bg-amber-500 text-white shrink-0">
          <Mail className="size-3" />
        </span>
        <span>
          {sent
            ? `Verification email sent to ${me.user.email}! Please check your inbox or spam folder.`
            : `Please verify your email address (${me.user.email}) to secure your account.`}
        </span>
      </div>
      <div className="flex items-center gap-2">
        <button
          onClick={handleCheckStatus}
          disabled={checking}
          className="rounded-full border border-amber-600/30 bg-amber-100/70 px-3 py-1 text-xs font-bold text-amber-950 hover:bg-amber-200 transition-colors disabled:opacity-50"
          title="Click if you already clicked the link in your email"
        >
          {checking ? 'Checking…' : 'I Verified (Check Status)'}
        </button>
        {!sent && (
          <button
            onClick={handleResend}
            disabled={sending}
            className="rounded-full bg-amber-600 px-3 py-1 text-xs font-bold text-white hover:bg-amber-700 transition-colors disabled:opacity-50"
          >
            {sending ? 'Sending…' : 'Resend Email'}
          </button>
        )}
        <button
          onClick={() => setDismissed(true)}
          className="p-1 text-amber-800 hover:text-amber-950 transition-colors"
          aria-label="Dismiss email verification banner"
        >
          <X className="size-3.5" />
        </button>
      </div>
    </div>
  )
}

function PhoneVerificationPromptBanner({ onOpenVerify }: { onOpenVerify: () => void }) {
  const { me } = useAuth()
  const [dismissed, setDismissed] = useState(false)
  if (!me?.user || me.user.phone_verified || dismissed) return null

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-100 bg-indigo-50/90 px-4 py-2 text-xs sm:text-sm font-semibold text-[#0B1736]">
      <div className="flex items-center gap-2">
        <span className="grid size-5 place-items-center rounded-full bg-[#5B21F5] text-white shrink-0">
          <Phone className="size-3" />
        </span>
        <span>
          Verify your mobile phone via SMS to receive instant order alerts & OTP login.
        </span>
      </div>
      <div className="flex items-center gap-2">
        <button
          onClick={onOpenVerify}
          className="rounded-full bg-[#5B21F5] px-3 py-1 text-xs font-bold text-white hover:bg-[#4a18d1] transition-colors"
        >
          Verify Phone
        </button>
        <button
          onClick={() => setDismissed(true)}
          className="p-1 text-muted hover:text-ink transition-colors"
          aria-label="Dismiss verification banner"
        >
          <X className="size-3.5" />
        </button>
      </div>
    </div>
  )
}

function SubscriptionBanner({ sub }: { sub: import('@/types').SubscriptionInfo | null }) {
  if (!sub) return null
  const days = (iso: string | null) => (iso ? Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86400000)) : 0)
  let msg: string | null = null
  let tone = 'bg-lime text-lime-ink'
  if (sub.status === 'TRIAL') msg = `Your ${sub.plan_name} trial ends ${fmtDate(sub.trial_ends_at)} (${days(sub.trial_ends_at)} days left).`
  else if (sub.status === 'PAST_DUE') { msg = `Payment overdue. Your plan stays active until ${fmtDate(sub.grace_ends_at)}.`; tone = 'bg-amber-300 text-amber-950' }
  else if (sub.status === 'EXPIRED' || sub.status === 'CANCELLED') { msg = `Your plan has ended. Your data is safe until ${fmtDate(sub.data_retained_until)}, and your free profile stays live.`; tone = 'bg-ink-3 text-white' }
  else if (sub.cancel_at_period_end) msg = `Your plan ends ${fmtDate(sub.current_period_end)}. Your data is kept.`
  if (!msg) return null
  return <div className={cn('flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm font-semibold', tone)}><span>{msg}</span><Link to="/aqivo-store/dashboard/settings#plan" className="underline underline-offset-2">Manage plan</Link></div>
}
