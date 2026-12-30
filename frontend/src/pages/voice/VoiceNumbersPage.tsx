import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Hash, Trash2 } from 'lucide-react'
import { voiceApi } from '@/lib/voiceApi'
import { useToast } from '@/hooks/useToast'
import { VoiceEmptyState, VoiceLoadingState, VoiceStatusBadge } from '@/components/voice/VoiceUI'

export default function VoiceNumbersPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const [form, setForm] = useState({
    phone_number: '',
    country_code: 'KE',
    provider_name: 'africas_talking',
    sip_uri: '',
    assigned_agent_id: '',
  })

  const numbersQ = useQuery({ queryKey: ['voice-numbers'], queryFn: () => voiceApi.listPhoneNumbers() })
  const agentsQ = useQuery({ queryKey: ['voice-agents'], queryFn: () => voiceApi.listAgents() })

  const addMut = useMutation({
    mutationFn: () =>
      voiceApi.createPhoneNumber({
        phone_number: form.phone_number,
        country_code: form.country_code,
        provider_name: form.provider_name,
        sip_uri: form.sip_uri || null,
        assigned_agent_id: form.assigned_agent_id || null,
      }),
    onSuccess: () => {
      toast.ok('Phone number connected')
      setForm({ ...form, phone_number: '', sip_uri: '' })
      void qc.invalidateQueries({ queryKey: ['voice-numbers'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const assignMut = useMutation({
    mutationFn: ({ id, agentId }: { id: string; agentId: string }) =>
      voiceApi.updatePhoneNumber(id, { assigned_agent_id: agentId || null }),
    onSuccess: () => {
      toast.ok('Inbound routing updated')
      void qc.invalidateQueries({ queryKey: ['voice-numbers'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const delMut = useMutation({
    mutationFn: (id: string) => voiceApi.deletePhoneNumber(id),
    onSuccess: () => {
      toast.ok('Phone number removed')
      void qc.invalidateQueries({ queryKey: ['voice-numbers'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const agents = agentsQ.data?.items || []
  const numbers = numbersQ.data?.items || []

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-[#172033] dark:text-white">Phone Numbers</h1>
        <p className="text-xs text-[#718096] dark:text-slate-400">
          Connect Africa&apos;s Talking, Twilio, or SIP numbers and route inbound calls to published voice agents.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 text-xs">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            addMut.mutate()
          }}
          className="lg:col-span-4 rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3 h-fit"
        >
          <div className="flex items-center gap-2">
            <Hash className="size-4 text-[#00BFFF]" />
            <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Connect / Import Number</h2>
          </div>
          <input
            placeholder="Phone number (e.g. +254711000999)"
            value={form.phone_number}
            onChange={(e) => setForm({ ...form, phone_number: e.target.value })}
            className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2"
            required
          />
          <div className="grid grid-cols-2 gap-2">
            <select
              value={form.country_code}
              onChange={(e) => setForm({ ...form, country_code: e.target.value })}
              className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-2.5 py-2"
            >
              <option value="KE">Kenya (+254)</option>
              <option value="NG">Nigeria (+234)</option>
              <option value="ZA">South Africa (+27)</option>
              <option value="UG">Uganda (+256)</option>
              <option value="US">United States (+1)</option>
            </select>
            <select
              value={form.provider_name}
              onChange={(e) => setForm({ ...form, provider_name: e.target.value })}
              className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-2.5 py-2"
            >
              <option value="africas_talking">Africa&apos;s Talking</option>
              <option value="twilio">Twilio</option>
              <option value="sip">SIP Trunk</option>
            </select>
          </div>
          <input
            placeholder="SIP URI (optional)"
            value={form.sip_uri}
            onChange={(e) => setForm({ ...form, sip_uri: e.target.value })}
            className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2"
          />
          <select
            value={form.assigned_agent_id}
            onChange={(e) => setForm({ ...form, assigned_agent_id: e.target.value })}
            className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-3 py-2"
          >
            <option value="">Assign to agent (optional)</option>
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={addMut.isPending}
            className="w-full rounded-lg bg-[#0095D4] hover:bg-[#0082ba] text-white py-2 font-semibold transition"
          >
            Connect Phone Number
          </button>
        </form>

        <div className="lg:col-span-8 rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#172033] dark:text-white">
            Connected Numbers ({numbers.length})
          </h2>
          {numbersQ.isLoading ? (
            <VoiceLoadingState message="Loading phone numbers..." />
          ) : !numbers.length ? (
            <VoiceEmptyState
              title="No phone numbers connected"
              description="Import an Africa's Talking, Twilio, or SIP number to receive inbound calls."
            />
          ) : (
            <div className="space-y-2">
              {numbers.map((n: any) => (
                <div
                  key={n.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E7ECF2] dark:border-white/10 px-4 py-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-[#172033] dark:text-white">{n.phone_number}</span>
                      <VoiceStatusBadge status="ACTIVE" />
                    </div>
                    <p className="text-[11px] text-[#718096] mt-0.5">
                      {n.country_code} · {n.provider_name} {n.sip_uri ? `· ${n.sip_uri}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      aria-label={`Assign agent for ${n.phone_number}`}
                      value={n.assigned_agent_id || ''}
                      onChange={(e) => assignMut.mutate({ id: n.id, agentId: e.target.value })}
                      className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-2.5 py-1.5 text-[11px]"
                    >
                      <option value="">Unassigned</option>
                      {agents.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => delMut.mutate(n.id)}
                      className="rounded-lg border border-[#E7ECF2] dark:border-white/10 p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                      aria-label="Remove number"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
