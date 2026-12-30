import { useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'

const PRODUCT_META: Record<string, { name: string; tagline: string; appPath: string }> = {
  'aqivo-store': { name: 'Aqivo Store', tagline: 'E-commerce & Digital Storefront Platform', appPath: '/aqivo-store/dashboard' },
  unitflow: { name: 'Unitflow', tagline: 'Property & Rental Management Platform', appPath: 'http://143.198.30.249:8088/' },
  'aqivo-analytics': { name: 'Aqivo Analytics', tagline: 'Financial & Commercial Intelligence', appPath: '/analytics-suite' },
  'flowpilot-ai': { name: 'Aqivo Automate', tagline: 'Governed Business Workflow Automation', appPath: '/flowpilot' },
  'aqivo-voice': { name: 'Aqivo Voice', tagline: 'Conversational Voice AI Infrastructure', appPath: '/voice' },
}

export default function ProductAuth() {
  const { slug } = useParams<{ slug: string }>()
  const toast = useToast()
  const meta = slug ? PRODUCT_META[slug] : undefined

  const [mode, setMode] = useState<'register' | 'login' | 'recover'>('register')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [orgName, setOrgName] = useState('')
  const [session, setSession] = useState<any>(null)
  const [resetToken, setResetToken] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [loading, setLoading] = useState(false)

  if (!meta || !slug) return <Navigate to="/products" replace />

  const submitAuth = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    try {
      if (mode === 'register') {
        const res = await api.post<any>(`/portfolio/auth/${slug}/register`, {
          email,
          password,
          full_name: fullName,
          organization_name: orgName || `${fullName} Workspace`,
        })
        localStorage.setItem(`aqivo_prod_token_${slug}`, res.access_token)
        setSession(res)
        toast.ok(`Registered independent ${meta.name} account`)
      } else if (mode === 'login') {
        const res = await api.post<any>(`/portfolio/auth/${slug}/login`, { email, password })
        localStorage.setItem(`aqivo_prod_token_${slug}`, res.access_token)
        setSession(res)
        toast.ok(`Signed in to ${meta.name}`)
      } else {
        const res = await api.post<any>(`/portfolio/auth/${slug}/forgot-password`, { email })
        if (res.reset_token) setResetToken(res.reset_token)
        toast.ok('Password recovery initialized')
      }
    } catch (err: any) {
      toast.err(err.message || 'Authentication failed')
    } finally {
      setLoading(false)
    }
  }

  const verifyEmail = async () => {
    if (!session?.verification_token) return
    try {
      await api.post(`/portfolio/auth/${slug}/verify-email`, { token: session.verification_token })
      setSession({ ...session, account: { ...session.account, email_verified: true } })
      toast.ok(`${meta.name} email verified`)
    } catch (err: any) {
      toast.err(err.message)
    }
  }

  const confirmReset = async () => {
    try {
      await api.post(`/portfolio/auth/${slug}/reset-password`, { token: resetToken, new_password: newPassword })
      toast.ok('Password updated. You can now sign in.')
      setMode('login')
      setResetToken('')
      setNewPassword('')
    } catch (err: any) {
      toast.err(err.message)
    }
  }

  return (
    <div className="min-h-screen bg-[#f7f8fa] dark:bg-[#080d1a] flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11192e] p-7 shadow-xl space-y-5">
        <div>
          <Link to={`/products/${slug}`} className="text-[11px] font-semibold text-[#1d7afc] hover:underline">
            &larr; Back to {meta.name}
          </Link>
          <h1 className="mt-2 text-xl font-bold text-slate-900 dark:text-white">{meta.name} Account</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {meta.tagline} · Independent product workspace &amp; session
          </p>
        </div>

        {session ? (
          <div className="space-y-4 text-xs">
            <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 p-4 space-y-1">
              <p className="font-semibold text-emerald-800 dark:text-emerald-300">
                Active {meta.name} Session
              </p>
              <p className="text-slate-700 dark:text-slate-200">
                {session.account.full_name} ({session.account.email})
              </p>
              <p className="text-slate-500">
                Workspace: {session.account.organization_name} · Role: {session.account.role}
              </p>
            </div>

            {!session.account.email_verified && session.verification_token && (
              <button
                type="button"
                onClick={verifyEmail}
                className="w-full rounded-xl border border-slate-200 dark:border-white/10 py-2 font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50"
              >
                Verify Email Now
              </button>
            )}

            {meta.appPath.startsWith('http') ? (
              <a
                href={meta.appPath}
                target="_blank"
                rel="noreferrer"
                className="block text-center w-full rounded-xl bg-[#1d7afc] text-white py-2.5 font-semibold"
              >
                Open {meta.name} &rarr;
              </a>
            ) : (
              <Link
                to={meta.appPath}
                className="block text-center w-full rounded-xl bg-[#1d7afc] text-white py-2.5 font-semibold"
              >
                Open {meta.name} &rarr;
              </Link>
            )}
          </div>
        ) : (
          <>
            <div className="flex gap-1 rounded-xl bg-slate-100 dark:bg-white/5 p-1 text-xs">
              {(['register', 'login', 'recover'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  className={`flex-1 rounded-lg py-1.5 font-semibold capitalize transition ${
                    mode === m ? 'bg-white dark:bg-[#1d7afc] text-slate-900 dark:text-white shadow-xs' : 'text-slate-500'
                  }`}
                >
                  {m === 'recover' ? 'Reset' : m}
                </button>
              ))}
            </div>

            <form onSubmit={submitAuth} className="space-y-3 text-xs">
              {mode === 'register' && (
                <>
                  <input
                    placeholder="Full name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3.5 py-2.5"
                    required
                  />
                  <input
                    placeholder="Organization / Workspace name"
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3.5 py-2.5"
                  />
                </>
              )}
              <input
                type="email"
                placeholder="Work email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3.5 py-2.5"
                required
              />
              {mode !== 'recover' && (
                <input
                  type="password"
                  placeholder="Password (min 6 chars)"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3.5 py-2.5"
                  required
                />
              )}
              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-slate-900 dark:bg-[#1d7afc] text-white py-2.5 font-semibold hover:opacity-90 transition"
              >
                {loading
                  ? 'Please wait...'
                  : mode === 'register'
                    ? `Create ${meta.name} Account`
                    : mode === 'login'
                      ? `Sign In to ${meta.name}`
                      : 'Request Reset Token'}
              </button>
            </form>

            {mode === 'recover' && resetToken && (
              <div className="space-y-2 border-t border-slate-100 dark:border-white/10 pt-3 text-xs">
                <input
                  type="password"
                  placeholder="New password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3.5 py-2"
                />
                <button
                  type="button"
                  onClick={confirmReset}
                  className="w-full rounded-xl bg-[#1d7afc] text-white py-2 font-semibold"
                >
                  Confirm Password Reset
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
