import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useMutation } from '@tanstack/react-query'
import { CheckCircleIcon, ExclamationTriangleIcon, KeyIcon } from '@heroicons/react/24/outline'
import { api } from '@/lib/api'
import { useAuth } from '@/features/auth/AuthContext'
import { useToast } from '@/hooks/useToast'

export default function AnalyticsAcceptInvitePage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const toast = useToast()
  const { me, loading } = useAuth()
  const [token, setToken] = useState(() => params.get('token') || '')
  const [accepted, setAccepted] = useState<{ business_id: string; role: string } | null>(null)

  const acceptMut = useMutation({
    mutationFn: () => api.post<{ business_id: string; role: string; status: string }>('/org/invitations/accept', { token: token.trim() }),
    onSuccess: (res) => {
      setAccepted({ business_id: res.business_id, role: res.role })
      toast.ok('Invitation accepted')
    },
    onError: (e: Error) => toast.err(e.message),
  })

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F7F9FC] dark:bg-[#0B1220] px-4 py-10">
      <div className="w-full max-w-md rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-6 space-y-5 shadow-sm">
        <div className="flex items-center gap-2.5">
          <img src="/brand/aqivo-mark.png" alt="Aqivo Analytics" className="size-7 object-contain" />
          <div>
            <p className="text-[11px] font-bold tracking-[0.12em] text-[#0095D4]">AQIVO ANALYTICS</p>
            <h1 className="text-lg font-semibold text-[#172033] dark:text-white">Accept Organization Invitation</h1>
          </div>
        </div>

        {loading ? (
          <p className="text-xs text-[#718096]">Verifying session...</p>
        ) : !me ? (
          <div className="space-y-3 text-xs">
            <div className="rounded-lg border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 p-3 flex items-start gap-2">
              <ExclamationTriangleIcon className="size-4 text-amber-600 shrink-0 mt-0.5" />
              <p className="text-[#172033] dark:text-slate-200">
                Sign in with your invited email address to accept this workspace invitation.
              </p>
            </div>
            <Link
              to="/analytics-suite/auth"
              className="block w-full text-center rounded-md bg-[#0095D4] hover:bg-[#007eb5] text-white py-2 font-medium"
            >
              Sign In / Register to Continue
            </Link>
          </div>
        ) : accepted ? (
          <div className="space-y-4 text-xs">
            <div className="rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10 p-4 flex items-start gap-2.5">
              <CheckCircleIcon className="size-5 text-emerald-600 shrink-0" />
              <div>
                <p className="font-semibold text-[#172033] dark:text-white">Invitation Accepted</p>
                <p className="text-[#718096] dark:text-slate-300 mt-0.5">
                  You have joined the organization with role <span className="font-mono font-semibold">{accepted.role}</span>.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => navigate('/analytics-suite')}
              className="w-full rounded-md bg-[#0095D4] hover:bg-[#007eb5] text-white py-2 font-medium"
            >
              Continue to Aqivo Analytics
            </button>
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              acceptMut.mutate()
            }}
            className="space-y-4 text-xs"
          >
            <p className="text-[#718096]">
              Signed in as <span className="font-semibold text-[#172033] dark:text-white">{me.user.email}</span>
            </p>
            <div className="space-y-1.5">
              <label className="block font-medium text-[#172033] dark:text-slate-200">Invitation Token</label>
              <div className="relative flex items-center">
                <KeyIcon className="pointer-events-none absolute left-3 size-4 text-[#718096]" />
                <input
                  required
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder="Paste your invitation token"
                  className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 pl-9 pr-3 py-2 outline-none focus:border-[#0095D4]"
                />
              </div>
            </div>
            {acceptMut.isError && (
              <p className="text-rose-600 dark:text-rose-400">{(acceptMut.error as Error).message}</p>
            )}
            <button
              type="submit"
              disabled={acceptMut.isPending || !token.trim()}
              className="w-full rounded-md bg-[#0095D4] hover:bg-[#007eb5] text-white py-2 font-medium disabled:opacity-50"
            >
              {acceptMut.isPending ? 'Accepting...' : 'Accept Invitation'}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
