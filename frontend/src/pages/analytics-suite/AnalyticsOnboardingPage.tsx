import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { CheckCircleIcon } from '@heroicons/react/24/outline'
import { api, setBusinessOverride } from '@/lib/api'
import { useAuth } from '@/features/auth/AuthContext'
import { useToast } from '@/hooks/useToast'

const GOALS = [
  'Financial reporting',
  'Sales analytics',
  'Business intelligence',
  'Customer analytics',
  'Operational analytics',
  'Predictive analytics',
  'Enterprise reporting',
]

export default function AnalyticsOnboardingPage() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const toast = useToast()
  const { me } = useAuth()
  const [step, setStep] = useState(1)

  const [orgName, setOrgName] = useState('')
  const [orgType, setOrgType] = useState('Enterprise')
  const [industry, setIndustry] = useState('Financial Services')
  const [country, setCountry] = useState('KE')
  const [city, setCity] = useState('Nairobi')
  const [currency, setCurrency] = useState('KES')
  const [timezone, setTimezone] = useState('Africa/Nairobi')
  const [fiscalStart, setFiscalStart] = useState('January')
  const [fullName, setFullName] = useState(() => me?.user.full_name || '')
  const [jobTitle, setJobTitle] = useState('Head of Analytics')
  const [goals, setGoals] = useState<string[]>(['Financial reporting', 'Business intelligence'])

  const toggleGoal = (g: string) => {
    setGoals((prev) => (prev.includes(g) ? prev.filter((x) => x !== g) : [...prev, g]))
  }

  const createMut = useMutation({
    mutationFn: () =>
      api.post<{ id: string; name: string }>('/org/workspaces', {
        name: orgName.trim(),
        currency: currency.toUpperCase(),
        country_code: country.toUpperCase(),
        city: city.trim(),
      }),
    onSuccess: (ws) => {
      setBusinessOverride(ws.id)
      void qc.invalidateQueries()
      toast.ok(`Workspace "${ws.name}" created`)
      navigate('/analytics-suite')
    },
    onError: (e: Error) => toast.err(e.message),
  })

  return (
    <div className="min-h-screen bg-[#F7F9FC] dark:bg-[#0B1220] px-4 py-10">
      <div className="mx-auto max-w-2xl rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-6 space-y-6 shadow-sm text-xs">
        <div className="flex items-center justify-between border-b border-[#E7ECF2] dark:border-white/10 pb-4">
          <div>
            <p className="text-[11px] font-bold tracking-[0.12em] text-[#0095D4]">AQIVO ANALYTICS · ONBOARDING</p>
            <h1 className="text-lg font-semibold text-[#172033] dark:text-white">Set Up Your Organization &amp; Workspace</h1>
          </div>
          <span className="rounded-full bg-[#00BFFF]/10 text-[#0095D4] px-3 py-1 font-semibold">
            Step {step} of 5
          </span>
        </div>

        {step === 1 && (
          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-[#172033] dark:text-white">1. Organization Information</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                required
                placeholder="Organization name (e.g. Savannah Capital)"
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                className="sm:col-span-2 rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-3 py-2 outline-none focus:border-[#0095D4]"
              />
              <select
                value={orgType}
                onChange={(e) => setOrgType(e.target.value)}
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-3 py-2"
              >
                <option>Startup</option>
                <option>SME</option>
                <option>Enterprise</option>
                <option>Financial Institution</option>
              </select>
              <input
                placeholder="Industry"
                value={industry}
                onChange={(e) => setIndustry(e.target.value)}
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-3 py-2"
              />
              <input
                placeholder="Country code (KE, US, GB)"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-3 py-2"
              />
              <input
                placeholder="City"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-3 py-2"
              />
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-[#172033] dark:text-white">2. Workspace Configuration</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                placeholder="Preferred Currency (KES, USD)"
                value={currency}
                onChange={(e) => setCurrency(e.target.value.toUpperCase())}
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-3 py-2"
              />
              <input
                placeholder="Timezone"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-3 py-2"
              />
              <select
                value={fiscalStart}
                onChange={(e) => setFiscalStart(e.target.value)}
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-3 py-2"
              >
                <option>January</option>
                <option>April</option>
                <option>July</option>
                <option>October</option>
              </select>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-[#172033] dark:text-white">3. User Profile</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                placeholder="Full name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-3 py-2"
              />
              <input
                placeholder="Job title"
                value={jobTitle}
                onChange={(e) => setJobTitle(e.target.value)}
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-3 py-2"
              />
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-[#172033] dark:text-white">4. Data &amp; Analytics Goals</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {GOALS.map((g) => (
                <label
                  key={g}
                  className="flex items-center gap-2 rounded-md border border-[#E7ECF2] dark:border-white/10 px-3 py-2 cursor-pointer"
                >
                  <input type="checkbox" checked={goals.includes(g)} onChange={() => toggleGoal(g)} />
                  <span className="text-[#172033] dark:text-slate-200">{g}</span>
                </label>
              ))}
            </div>
          </div>
        )}

        {step === 5 && (
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
              <CheckCircleIcon className="size-5" />
              <h2 className="text-sm font-semibold">5. Ready to Launch</h2>
            </div>
            <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] p-4 space-y-1.5">
              <p><span className="text-[#718096]">Organization:</span> <span className="font-semibold">{orgName}</span> ({orgType}, {industry})</p>
              <p><span className="text-[#718096]">Workspace:</span> {city}, {country} · {currency} · Fiscal start {fiscalStart}</p>
              <p><span className="text-[#718096]">Goals:</span> {goals.join(', ') || 'General Analytics'}</p>
            </div>
          </div>
        )}

        <div className="flex items-center justify-between pt-2 border-t border-[#E7ECF2] dark:border-white/10">
          <button
            type="button"
            disabled={step === 1}
            onClick={() => setStep((s) => Math.max(1, s - 1))}
            className="rounded-md border border-[#E7ECF2] dark:border-white/10 px-4 py-1.5 font-medium disabled:opacity-40"
          >
            Back
          </button>
          {step < 5 ? (
            <button
              type="button"
              disabled={step === 1 && orgName.trim().length < 2}
              onClick={() => setStep((s) => Math.min(5, s + 1))}
              className="rounded-md bg-[#0095D4] hover:bg-[#007eb5] text-white px-4 py-1.5 font-medium disabled:opacity-40"
            >
              Continue
            </button>
          ) : (
            <button
              type="button"
              disabled={createMut.isPending}
              onClick={() => createMut.mutate()}
              className="rounded-md bg-[#0095D4] hover:bg-[#007eb5] text-white px-5 py-1.5 font-semibold disabled:opacity-50"
            >
              {createMut.isPending ? 'Creating Workspace...' : 'Create Organization & Enter'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
