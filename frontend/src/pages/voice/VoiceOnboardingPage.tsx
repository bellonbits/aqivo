import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { CheckCircle2, PhoneCall, Sparkles } from 'lucide-react'
import { voiceApi } from '@/lib/voiceApi'
import { useToast } from '@/hooks/useToast'

const STEPS = [
  'Welcome',
  'Organization',
  'Business Info',
  'Industry & Use Case',
  'First Voice Agent',
  'Language & Voice',
  'Telephony',
  'Test Agent',
  'Complete',
]

export default function VoiceOnboardingPage() {
  const navigate = useNavigate()
  const toast = useToast()
  const [step, setStep] = useState(0)
  const [form, setForm] = useState({
    orgName: '',
    country: 'Kenya',
    industry: 'Financial Services',
    useCase: 'Customer Support',
    agentName: 'Nairobi Support Assistant',
    greeting: 'Hello! Thank you for calling. How can I help you today?',
    language: 'en-KE',
    voice: 'en-KE-AsiliaNeural',
    phoneNumber: '',
  })

  const createAgentMut = useMutation({
    mutationFn: () =>
      voiceApi.createAgent({
        name: form.agentName,
        description: `${form.industry} · ${form.useCase}`,
        language: form.language,
        tts_voice_id: form.voice,
        greeting_message: form.greeting,
        system_instructions: `You are ${form.agentName} for ${form.orgName || 'our business'} (${form.industry}). Focus on ${form.useCase}.`,
      }),
    onSuccess: () => {
      toast.ok('Voice agent created in test environment')
      setStep(8)
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const pct = Math.round(((step + 1) / STEPS.length) * 100)

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[#172033] dark:text-white">Aqivo Voice Onboarding</h1>
          <p className="text-xs text-[#718096] dark:text-slate-400">
            Step {step + 1} of {STEPS.length}: {STEPS[step]}
          </p>
        </div>
        <span className="rounded-full bg-sky-500/10 px-3 py-1 text-xs font-semibold text-[#0095D4]">
          {pct}% complete
        </span>
      </div>

      <div className="h-1.5 w-full rounded-full bg-[#E7ECF2] dark:bg-white/10 overflow-hidden">
        <div className="h-full rounded-full bg-[#00BFFF] transition-all" style={{ width: `${pct}%` }} />
      </div>

      <div className="flex flex-wrap gap-1.5">
        {STEPS.map((label, idx) => (
          <button
            key={label}
            type="button"
            onClick={() => setStep(idx)}
            className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
              idx === step
                ? 'bg-[#0095D4] text-white'
                : idx < step
                ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                : 'bg-[#F7F9FC] dark:bg-white/5 text-[#718096]'
            }`}
          >
            {idx + 1}. {label}
          </button>
        ))}
      </div>

      <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-6 space-y-4 text-xs">
        {step === 0 && (
          <div className="space-y-3">
            <Sparkles className="size-6 text-[#00BFFF]" />
            <h2 className="text-base font-semibold text-[#172033] dark:text-white">
              Welcome to Aqivo Voice
            </h2>
            <p className="text-[#718096] dark:text-slate-300 leading-relaxed">
              Configure your workspace, build your first AI voice agent, and test conversations in our sandbox before connecting a live telephone number.
            </p>
          </div>
        )}

        {(step === 1 || step === 2) && (
          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-[#172033] dark:text-white">
              {step === 1 ? 'Organization Setup' : 'Business Information'}
            </h2>
            <input
              placeholder="Organization name"
              value={form.orgName}
              onChange={(e) => setForm({ ...form, orgName: e.target.value })}
              className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2"
            />
            <select
              value={form.country}
              onChange={(e) => setForm({ ...form, country: e.target.value })}
              className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-3 py-2"
            >
              <option value="Kenya">Kenya (+254)</option>
              <option value="Nigeria">Nigeria (+234)</option>
              <option value="South Africa">South Africa (+27)</option>
              <option value="Uganda">Uganda (+256)</option>
              <option value="Global">International</option>
            </select>
          </div>
        )}

        {step === 3 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-[#718096] mb-1">Industry</label>
              <select
                value={form.industry}
                onChange={(e) => setForm({ ...form, industry: e.target.value })}
                className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-3 py-2"
              >
                <option>Financial Services</option>
                <option>Real Estate</option>
                <option>Healthcare</option>
                <option>Logistics &amp; Delivery</option>
                <option>E-Commerce</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#718096] mb-1">Primary Use Case</label>
              <select
                value={form.useCase}
                onChange={(e) => setForm({ ...form, useCase: e.target.value })}
                className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-3 py-2"
              >
                <option>Customer Support</option>
                <option>Appointment Booking</option>
                <option>Lead Qualification</option>
                <option>Order Status &amp; Reminders</option>
              </select>
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-3">
            <input
              placeholder="Voice Agent Name"
              value={form.agentName}
              onChange={(e) => setForm({ ...form, agentName: e.target.value })}
              className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2"
            />
            <textarea
              rows={3}
              placeholder="Opening greeting"
              value={form.greeting}
              onChange={(e) => setForm({ ...form, greeting: e.target.value })}
              className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2"
            />
          </div>
        )}

        {step === 5 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-[#718096] mb-1">Agent Language</label>
              <select
                value={form.language}
                onChange={(e) => setForm({ ...form, language: e.target.value })}
                className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-3 py-2"
              >
                <option value="en-KE">English (Kenya)</option>
                <option value="sw-KE">Swahili (Kenya / Tanzania)</option>
                <option value="fr-FR">French</option>
                <option value="ar-SA">Arabic</option>
                <option value="so-SO">Somali</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#718096] mb-1">Voice Profile</label>
              <select
                value={form.voice}
                onChange={(e) => setForm({ ...form, voice: e.target.value })}
                className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-3 py-2"
              >
                <option value="en-KE-AsiliaNeural">Asilia (Female · Natural)</option>
                <option value="en-KE-ChilembaNeural">Chilemba (Male · Clear)</option>
                <option value="sw-KE-ZuriNeural">Zuri (Swahili · Warm)</option>
              </select>
            </div>
          </div>
        )}

        {step === 6 && (
          <div className="space-y-3">
            <div className="rounded-lg bg-sky-50 dark:bg-sky-500/10 border border-sky-200 dark:border-sky-500/20 p-3 text-[#0095D4]">
              Optional: You can skip connecting a live Africa&apos;s Talking or SIP number now and explore the Voice Testing Studio first.
            </div>
            <input
              placeholder="Optional Phone Number (e.g. +254700000000)"
              value={form.phoneNumber}
              onChange={(e) => setForm({ ...form, phoneNumber: e.target.value })}
              className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2"
            />
          </div>
        )}

        {step === 7 && (
          <div className="space-y-3">
            <PhoneCall className="size-5 text-[#00BFFF]" />
            <p className="font-semibold text-[#172033] dark:text-white">
              Ready to create &amp; test &ldquo;{form.agentName}&rdquo;
            </p>
            <p className="text-[#718096]">
              Language: {form.language} · Voice: {form.voice} · Mode: Test Environment
            </p>
            <button
              type="button"
              onClick={() => createAgentMut.mutate()}
              disabled={createAgentMut.isPending}
              className="rounded-lg bg-[#0095D4] text-white px-4 py-2 font-semibold"
            >
              {createAgentMut.isPending ? 'Creating Agent...' : 'Create Agent & Finish'}
            </button>
          </div>
        )}

        {step === 8 && (
          <div className="space-y-3">
            <CheckCircle2 className="size-6 text-emerald-500" />
            <h2 className="text-base font-semibold text-[#172033] dark:text-white">Onboarding Complete</h2>
            <p className="text-[#718096]">
              Your Aqivo Voice workspace is ready. You can now test your agent or inspect live operations.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => navigate('/voice/agents')}
                className="rounded-lg bg-[#0095D4] text-white px-4 py-2 font-semibold"
              >
                Open Voice Agents
              </button>
              <button
                type="button"
                onClick={() => navigate('/voice')}
                className="rounded-lg border border-[#E7ECF2] dark:border-white/10 px-4 py-2 font-medium"
              >
                Go to Overview
              </button>
            </div>
          </div>
        )}

        <div className="flex justify-between pt-3 border-t border-[#E7ECF2] dark:border-white/10">
          <button
            type="button"
            disabled={step === 0}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            className="rounded-lg border border-[#E7ECF2] dark:border-white/10 px-3.5 py-1.5 font-medium disabled:opacity-40"
          >
            Back
          </button>
          {step < 7 && (
            <button
              type="button"
              onClick={() => setStep((s) => Math.min(STEPS.length - 1, s + 1))}
              className="rounded-lg bg-[#172033] dark:bg-[#00BFFF] text-white dark:text-[#0B1220] px-4 py-1.5 font-semibold"
            >
              Continue
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
