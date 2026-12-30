import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  EnvelopeIcon,
  LockClosedIcon,
  UserIcon,
  BuildingOffice2Icon,
  EyeIcon,
  EyeSlashIcon,
} from '@heroicons/react/24/outline'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'

interface SplitProductAuthProps {
  productCode: 'aqivo-store' | 'unitflow' | 'aqivo-analytics' | 'flowpilot-ai' | 'aqivo-voice'
  productName: string
  heroHeadline: string
  heroSubtitle: string
  orgFieldLabel: string
  orgPlaceholder: string
  bgGradient: string
  bgImageUrl?: string
  backPath: string
  appPath: string
}

export default function SplitProductAuthShell({
  productCode,
  productName,
  heroHeadline,
  heroSubtitle,
  orgFieldLabel,
  orgPlaceholder,
  bgGradient,
  bgImageUrl,
  backPath,
  appPath,
}: SplitProductAuthProps) {
  const toast = useToast()
  const navigate = useNavigate()
  const [mode, setMode] = useState<'login' | 'register' | 'recover'>('login')
  const [showPw, setShowPw] = useState(false)
  const [showConfirmPw, setShowConfirmPw] = useState(false)
  const [fullName, setFullName] = useState('')
  const [orgName, setOrgName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [resetToken, setResetToken] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [session, setSession] = useState<any>(null)
  const [loading, setLoading] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (mode === 'register' && password !== confirmPassword) {
      toast.err('Passwords do not match')
      return
    }
    setLoading(true)
    try {
      if (mode === 'register') {
        const res = await api.post<any>(`/portfolio/auth/${productCode}/register`, {
          email,
          password,
          full_name: fullName,
          organization_name: orgName || `${fullName} Workspace`,
        })
        localStorage.setItem(`aqivo_prod_token_${productCode}`, res.access_token)
        setSession(res)
        toast.ok(`Welcome to ${productName}`)
      } else if (mode === 'login') {
        const res = await api.post<any>(`/portfolio/auth/${productCode}/login`, { email, password })
        localStorage.setItem(`aqivo_prod_token_${productCode}`, res.access_token)
        setSession(res)
        toast.ok(`Signed in to ${productName}`)
      } else {
        const res = await api.post<any>(`/portfolio/auth/${productCode}/forgot-password`, { email })
        if (res.reset_token) setResetToken(res.reset_token)
        toast.ok('Password reset instructions generated')
      }
    } catch (err: any) {
      toast.err(err.message || 'Authentication failed')
    } finally {
      setLoading(false)
    }
  }

  const loginAsGuest = async () => {
    setLoading(true)
    try {
      const res = await api.post<any>(`/portfolio/auth/${productCode}/guest`, {})
      localStorage.setItem(`aqivo_prod_token_${productCode}`, res.access_token)
      toast.ok(`Signed in to ${productName} as Guest`)
      if (appPath.startsWith('http')) {
        setSession(res)
      } else {
        navigate(appPath)
      }
    } catch {
      // Allow immediate frontend guest access even when the backend is offline
      const localToken = `guest-${productCode}-${Date.now()}`
      localStorage.setItem(`aqivo_prod_token_${productCode}`, localToken)
      const guestSession = {
        access_token: localToken,
        product_code: productCode,
        account: {
          email: `guest@${productCode}.aqivo.local`,
          full_name: 'Guest Explorer',
          organization_name: `${productName} Guest Workspace`,
          role: 'GUEST',
        },
      }
      toast.ok(`Entered ${productName} as Guest`)
      if (appPath.startsWith('http')) {
        setSession(guestSession)
      } else {
        navigate(appPath)
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen w-full grid grid-cols-1 lg:grid-cols-2 bg-[#FDF7F0]">
      {/* Left Half: Full-Height High-Quality Editorial Image */}
      <div
        className="relative min-h-[320px] lg:h-screen lg:sticky lg:top-0 w-full overflow-hidden flex flex-col justify-between p-8 sm:p-12 text-white"
        style={{ background: bgGradient }}
      >
        {bgImageUrl && (
          <img
            src={bgImageUrl}
            alt={productName}
            className="absolute inset-0 h-full w-full object-cover object-center pointer-events-none"
          />
        )}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'linear-gradient(180deg, rgba(15, 18, 22, 0.35) 0%, rgba(15, 18, 22, 0.20) 45%, rgba(15, 18, 22, 0.72) 100%)',
          }}
        />

        <div className="relative z-10">
          <Link to={backPath} className="inline-flex items-center gap-2.5 text-xl font-bold tracking-tight text-white hover:opacity-90">
            <img src="/brand/aqivo-mark.png" alt="Aqivo" className="size-8 object-contain" />
            <span>{productName}</span>
          </Link>
        </div>

        <div className="relative z-10 max-w-md space-y-3 pt-12">
          <h1 className="text-3xl sm:text-5xl font-bold tracking-[-0.03em] leading-[1.08] text-white">
            {heroHeadline}
          </h1>
          <p className="text-sm sm:text-base text-white/85 leading-relaxed">{heroSubtitle}</p>
        </div>
      </div>

      {/* Right Half: Dedicated Auth Panel */}
      <div className="flex items-center justify-center bg-[#FDF7F0] px-6 sm:px-12 py-10">
        <div className="w-full max-w-[420px] text-slate-900">
            {session ? (
              <div className="space-y-4 text-xs">
                <h2 className="text-xl font-semibold text-center text-slate-900">You&apos;re signed in</h2>
                <div className="rounded-2xl bg-white p-4 border border-emerald-200 space-y-1">
                  <p className="font-semibold text-emerald-700">{productName} Session Active</p>
                  <p className="text-slate-700">
                    {session.account.organization_name} · {session.account.email}
                  </p>
                </div>
                {appPath.startsWith('http') ? (
                  <a
                    href={appPath}
                    target="_blank"
                    rel="noreferrer"
                    className="block text-center w-full rounded-xl bg-[#55A61C] hover:bg-[#499316] text-white py-3 text-sm font-semibold transition"
                  >
                    Continue to {productName} &rarr;
                  </a>
                ) : (
                  <Link
                    to={appPath}
                    className="block text-center w-full rounded-xl bg-[#55A61C] hover:bg-[#499316] text-white py-3 text-sm font-semibold transition"
                  >
                    Continue to {productName} &rarr;
                  </Link>
                )}
              </div>
            ) : (
              <>
                <h2 className="text-[22px] font-semibold text-center tracking-tight text-slate-900 mb-6">
                  {mode === 'login'
                    ? 'Log in to your account'
                    : mode === 'register'
                      ? `Create your ${productName} account`
                      : 'Reset your password'}
                </h2>

                <form onSubmit={submit} className="space-y-4">
                  {mode === 'register' && (
                    <>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1.5">Full name</label>
                        <div className="relative">
                          <UserIcon className="size-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                          <input
                            placeholder="Enter your full name"
                            value={fullName}
                            onChange={(e) => setFullName(e.target.value)}
                            className="w-full rounded-xl bg-white border border-slate-200/80 pl-10 pr-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#55A61C]"
                            required
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1.5">{orgFieldLabel}</label>
                        <div className="relative">
                          <BuildingOffice2Icon className="size-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                          <input
                            placeholder={orgPlaceholder}
                            value={orgName}
                            onChange={(e) => setOrgName(e.target.value)}
                            className="w-full rounded-xl bg-white border border-slate-200/80 pl-10 pr-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#55A61C]"
                            required
                          />
                        </div>
                      </div>
                    </>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">Email address</label>
                    <div className="relative">
                      <EnvelopeIcon className="size-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        placeholder="Enter your email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="w-full rounded-xl bg-white border border-slate-200/80 pl-10 pr-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#55A61C]"
                        required
                      />
                    </div>
                  </div>

                  {mode !== 'recover' && (
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">Password</label>
                      <div className="relative">
                        <LockClosedIcon className="size-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type={showPw ? 'text' : 'password'}
                          placeholder="Enter your password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          className="w-full rounded-xl bg-white border border-slate-200/80 pl-10 pr-10 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#55A61C]"
                          required
                        />
                        <button
                          type="button"
                          onClick={() => setShowPw((s) => !s)}
                          aria-label={showPw ? 'Hide password' : 'Show password'}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                        >
                          {showPw ? <EyeIcon className="size-4" /> : <EyeSlashIcon className="size-4" />}
                        </button>
                      </div>
                      {mode === 'login' && (
                        <div className="mt-1.5 text-right">
                          <button
                            type="button"
                            onClick={() => setMode('recover')}
                            className="text-xs font-medium text-slate-700 hover:text-slate-900"
                          >
                            Forgot your password?
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {mode === 'register' && (
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">Confirm password</label>
                      <div className="relative">
                        <LockClosedIcon className="size-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type={showConfirmPw ? 'text' : 'password'}
                          placeholder="Confirm your password"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          className="w-full rounded-xl bg-white border border-slate-200/80 pl-10 pr-10 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#55A61C]"
                          required
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirmPw((s) => !s)}
                          aria-label={showConfirmPw ? 'Hide confirm password' : 'Show confirm password'}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                        >
                          {showConfirmPw ? <EyeIcon className="size-4" /> : <EyeSlashIcon className="size-4" />}
                        </button>
                      </div>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full rounded-xl bg-[#55A61C] hover:bg-[#499316] text-white py-3 text-sm font-semibold shadow-sm transition active:scale-[0.99] disabled:opacity-60"
                  >
                    {loading
                      ? 'Please wait...'
                      : mode === 'login'
                        ? 'Log in'
                        : mode === 'register'
                          ? 'Create account'
                          : 'Send reset token'}
                  </button>
                </form>

                {mode === 'recover' && resetToken && (
                  <div className="mt-4 space-y-2 border-t border-slate-200 pt-3">
                    <input
                      type="password"
                      placeholder="Enter new password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="w-full rounded-xl bg-white border border-slate-200 px-3.5 py-2.5 text-sm"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        await api.post(`/portfolio/auth/${productCode}/reset-password`, {
                          token: resetToken,
                          new_password: newPassword,
                        })
                        toast.ok('Password updated. Please log in.')
                        setMode('login')
                      }}
                      className="w-full rounded-xl bg-slate-900 text-white py-2.5 text-xs font-semibold"
                    >
                      Confirm new password
                    </button>
                  </div>
                )}

                <div className="my-5 flex items-center gap-3 text-xs text-slate-400">
                  <span className="h-px flex-1 bg-slate-200/90" />
                  <span>or</span>
                  <span className="h-px flex-1 bg-slate-200/90" />
                </div>

                <button
                  type="button"
                  onClick={() => toast.ok(`Google SSO for ${productName} is ready to link in workspace settings.`)}
                  className="flex w-full items-center justify-center gap-2.5 rounded-xl bg-white border border-slate-200/80 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 transition"
                >
                  <svg className="size-4" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
                    />
                  </svg>
                  <span>Continue with Google</span>
                </button>

                <button
                  type="button"
                  onClick={loginAsGuest}
                  disabled={loading}
                  className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-xl bg-white/80 border border-slate-200/80 py-2.5 text-sm font-medium text-slate-700 hover:bg-white transition disabled:opacity-60"
                >
                  <UserIcon className="size-4 text-slate-500" />
                  <span>Login as Guest</span>
                </button>

                <p className="mt-6 text-center text-xs text-slate-600">
                  {mode === 'login' ? (
                    <>
                      Don&apos;t have an account?{' '}
                      <button
                        type="button"
                        onClick={() => setMode('register')}
                        className="font-semibold text-[#55A61C] hover:underline"
                      >
                        Sign up
                      </button>
                    </>
                  ) : (
                    <>
                      Already have an account?{' '}
                      <button
                        type="button"
                        onClick={() => setMode('login')}
                        className="font-semibold text-[#55A61C] hover:underline"
                      >
                        Log in
                      </button>
                    </>
                  )}
                </p>
              </>
            )}
        </div>
      </div>
    </div>
  )
}
