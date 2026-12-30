import { useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { ChevronDownIcon, Bars3Icon, XMarkIcon } from '@heroicons/react/24/outline'
import { Logo } from '@/components/Logo'
import { ThemeToggle, useTheme } from '@/context/ThemeContext'
import { useAuth } from '@/features/auth/AuthContext'
import { cn } from '@/lib/cn'

export const MORE_LINKS = [
  { name: 'Insights', path: '/insights' },
  { name: 'Industries', path: '/industries' },
  { name: 'Templates', path: '/templates' },
  { name: 'Ethical Architecture', path: '/ethical-architecture' },
  { name: 'Contact', path: '/contact' },
]

export function SkyNavbar() {
  const { me } = useAuth()
  const location = useLocation()
  const [moreOpen, setMoreOpen] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)

  const ctaHref = me
    ? me.user.platform_role && !me.memberships.length
      ? '/admin'
      : '/aqivo-store/dashboard'
    : '/contact'

  return (
    <>
      <header className="relative z-30 mx-auto flex w-full max-w-[1440px] items-center justify-between px-5 py-4 sm:px-10 sm:py-6">
        <Link to="/" className="flex items-center gap-2 shrink-0" aria-label="Aqivo Home">
          <Logo size="md" dark={true} />
        </Link>

        {/* Center Nav Links */}
        <nav
          className="hidden lg:flex items-center gap-8 text-[11px] font-semibold tracking-[0.14em] uppercase text-white/90"
          aria-label="Primary Navigation"
        >
          <Link
            to="/"
            className={cn(
              'hover:text-white transition',
              location.pathname === '/' && 'text-white underline underline-offset-8 decoration-[#d2ff3a] decoration-2'
            )}
          >
            Home
          </Link>
          <Link
            to="/services"
            className={cn(
              'hover:text-white transition',
              location.pathname === '/services' && 'text-white underline underline-offset-8 decoration-[#d2ff3a] decoration-2'
            )}
          >
            Services
          </Link>
          <Link
            to="/products"
            className={cn(
              'hover:text-white transition',
              location.pathname === '/products' && 'text-white underline underline-offset-8 decoration-[#d2ff3a] decoration-2'
            )}
          >
            Products
          </Link>
          <Link
            to="/solutions"
            className={cn(
              'hover:text-white transition',
              location.pathname === '/solutions' && 'text-white underline underline-offset-8 decoration-[#d2ff3a] decoration-2'
            )}
          >
            Solutions
          </Link>
          <Link
            to="/about"
            className={cn(
              'hover:text-white transition',
              location.pathname === '/about' && 'text-white underline underline-offset-8 decoration-[#d2ff3a] decoration-2'
            )}
          >
            About
          </Link>

          <div
            className="relative"
            onMouseEnter={() => setMoreOpen(true)}
            onMouseLeave={() => setMoreOpen(false)}
          >
            <button
              type="button"
              onClick={() => setMoreOpen((v) => !v)}
              aria-expanded={moreOpen}
              className="inline-flex items-center gap-1 uppercase tracking-[0.14em] hover:text-white transition cursor-pointer"
            >
              <span>More</span>
              <ChevronDownIcon className={cn('size-3.5 transition-transform', moreOpen && 'rotate-180')} />
            </button>

            <AnimatePresence>
              {moreOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 6 }}
                  transition={{ duration: 0.16 }}
                  className="absolute left-1/2 -translate-x-1/2 top-full pt-3 w-48 z-50"
                >
                  <div className="rounded-2xl bg-white dark:bg-[#0e1629] border border-slate-200 dark:border-white/10 p-2 shadow-2xl text-left normal-case tracking-normal">
                    {MORE_LINKS.map((item) => (
                      <Link
                        key={item.path}
                        to={item.path}
                        onClick={() => setMoreOpen(false)}
                        className={cn(
                          'block rounded-xl px-3.5 py-2 text-xs font-semibold transition',
                          location.pathname === item.path
                            ? 'bg-[#0a74cc]/10 text-[#0a74cc] dark:text-[#7fb7ff]'
                            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10'
                        )}
                      >
                        {item.name}
                      </Link>
                    ))}
                    <div className="my-1 border-t border-slate-200 dark:border-white/10" />
                    <Link
                      to="/login"
                      onClick={() => setMoreOpen(false)}
                      className="block rounded-xl px-3.5 py-2 text-xs font-semibold text-[#0a74cc] dark:text-[#7fb7ff] hover:bg-slate-100 dark:hover:bg-white/10 transition"
                    >
                      Client Portal Sign In
                    </Link>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </nav>

        {/* Right CTA & Theme Toggle */}
        <div className="flex items-center gap-2.5 sm:gap-3">
          <ThemeToggle className="bg-white/15 border-white/25 text-white hover:bg-white/25 hover:text-white" />
          <Link
            to={ctaHref}
            className="hidden sm:inline-flex items-center justify-center rounded-full bg-[#d2ff3a] hover:bg-[#dcff63] px-5 py-2.5 text-[11px] font-bold uppercase tracking-[0.12em] text-[#0f172a] shadow-md transition active:scale-95"
          >
            {me ? 'Dashboard' : 'Get Started'}
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label="Toggle navigation menu"
            aria-expanded={mobileOpen}
            className="grid size-9 place-items-center rounded-full bg-white/15 border border-white/25 text-white lg:hidden"
          >
            {mobileOpen ? <XMarkIcon className="size-4" /> : <Bars3Icon className="size-4" />}
          </button>
        </div>
      </header>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="relative z-30 mx-4 mb-4 rounded-2xl bg-white/95 dark:bg-[#0e1629]/95 backdrop-blur-xl p-4 shadow-2xl border border-white/20 lg:hidden"
          >
            <div className="grid grid-cols-2 gap-1.5">
              {[
                { name: 'Home', path: '/' },
                { name: 'Services', path: '/services' },
                { name: 'Products', path: '/products' },
                { name: 'Solutions', path: '/solutions' },
                { name: 'About', path: '/about' },
                ...MORE_LINKS,
                { name: 'Sign In', path: '/login' },
              ].map((item) => (
                <Link
                  key={item.path}
                  to={item.path}
                  onClick={() => setMobileOpen(false)}
                  className="rounded-xl px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/10"
                >
                  {item.name}
                </Link>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}

interface SkyPageHeroProps {
  eyebrow?: string
  title: ReactNode
  subtitle?: string
  children?: ReactNode
}

export function SkyPageHero({ eyebrow, title, subtitle, children }: SkyPageHeroProps) {
  const { theme } = useTheme()
  const isDark = theme === 'dark'

  return (
    <section className="relative w-full overflow-hidden bg-[#0a74cc] dark:bg-[#04111f] text-white transition-colors duration-300">
      <img
        src={isDark ? '/img/theme/sky-clouds-dark.jpg' : '/img/theme/sky-clouds-hero.jpg'}
        alt=""
        aria-hidden="true"
        fetchPriority="high"
        decoding="async"
        className="absolute inset-0 size-full object-cover object-bottom select-none pointer-events-none transition-opacity duration-300"
      />
      <div
        aria-hidden="true"
        className={cn(
          'absolute inset-0 pointer-events-none transition-colors duration-300',
          isDark
            ? 'bg-gradient-to-b from-[#020813]/70 via-[#04111f]/40 to-[#04111f]/65'
            : 'bg-gradient-to-b from-[#034f96]/60 via-[#0766bc]/30 to-[#0a74cc]/20'
        )}
      />

      <SkyNavbar />

      <div className="relative z-20 mx-auto max-w-4xl px-5 pt-8 pb-16 sm:pt-12 sm:pb-24 text-center">
        {eyebrow && (
          <div className="inline-flex items-center gap-2 rounded-full bg-white/15 backdrop-blur-md border border-white/25 px-3.5 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-white mb-5">
            <span className="size-1.5 rounded-full bg-[#d2ff3a]" />
            <span>{eyebrow}</span>
          </div>
        )}
        <h1 className="text-3xl sm:text-5xl md:text-[56px] font-medium tracking-[-0.03em] text-white leading-[1.08]">
          {title}
        </h1>
        {subtitle && (
          <p className="mx-auto mt-4 max-w-2xl text-sm sm:text-base text-white/90 leading-relaxed font-normal">
            {subtitle}
          </p>
        )}
        {children && <div className="mt-7 flex flex-wrap items-center justify-center gap-3">{children}</div>}
      </div>
    </section>
  )
}
