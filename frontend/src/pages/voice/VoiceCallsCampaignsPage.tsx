import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts'
import { Download } from 'lucide-react'
import { api } from '@/lib/api'
import { voiceApi } from '@/lib/voiceApi'
import { useToast } from '@/hooks/useToast'

async function downloadExport(url: string, filename: string) {
  const token = localStorage.getItem('aqivo_prod_token_aqivo-voice') || localStorage.getItem('access_token') || ''
  const res = await fetch(url, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    credentials: 'include',
  })
  if (!res.ok) throw new Error(`Export failed (${res.status})`)
  const blob = await res.blob()
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  a.click()
  URL.revokeObjectURL(a.href)
}

export function VoiceCallsPage() {
  const toast = useToast()
  const [searchParams] = useSearchParams()
  const [selectedCallId, setSelectedCallId] = useState<string | null>(null)
  const [days, setDays] = useState(30)
  const [direction, setDirection] = useState(searchParams.get('direction') || '')
  const [statusFilter, setStatusFilter] = useState(searchParams.get('status') || '')
  const [agentId, setAgentId] = useState(searchParams.get('agent_id') || '')

  const agentsQ = useQuery({ queryKey: ['voice-agents'], queryFn: () => voiceApi.listAgents() })
  const callsQ = useQuery({
    queryKey: ['voice-calls', days, direction, statusFilter, agentId],
    queryFn: () =>
      voiceApi.listCalls({
        days,
        direction: direction || undefined,
        status: statusFilter || undefined,
        agent_id: agentId || undefined,
      }),
  })
  const trQ = useQuery({
    queryKey: ['voice-transcript', selectedCallId],
    queryFn: () => voiceApi.getCallTranscripts(selectedCallId!),
    enabled: Boolean(selectedCallId),
  })

  const handleExport = async (format: 'csv' | 'pdf') => {
    try {
      await downloadExport(
        voiceApi.getReportExportUrl({ format, report_type: 'calls', days, agent_id: agentId || undefined, direction: direction || undefined, status: statusFilter || undefined }),
        `aqivo-voice-calls.${format}`,
      )
      toast.ok(`Calls exported (${format.toUpperCase()})`)
    } catch (e: any) {
      toast.err(e?.message || 'Export failed')
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">Calls &amp; Outcome Analysis</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Inspect call outcomes, duration distributions, latency telemetry, and turn-by-turn transcripts.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Date range" className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11192e] px-2.5 py-1.5">
            <option value={7}>Last 7d</option>
            <option value={30}>Last 30d</option>
            <option value={90}>Last 90d</option>
          </select>
          <select value={direction} onChange={(e) => setDirection(e.target.value)} aria-label="Direction" className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11192e] px-2.5 py-1.5">
            <option value="">All Directions</option>
            <option value="INBOUND">Inbound</option>
            <option value="OUTBOUND">Outbound</option>
          </select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Status" className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11192e] px-2.5 py-1.5">
            <option value="">All Statuses</option>
            <option value="COMPLETED">Completed</option>
            <option value="TRANSFERRED">Transferred</option>
            <option value="MISSED">Missed</option>
            <option value="FAILED">Failed</option>
          </select>
          <select value={agentId} onChange={(e) => setAgentId(e.target.value)} aria-label="Agent" className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11192e] px-2.5 py-1.5">
            <option value="">All Agents</option>
            {(agentsQ.data?.items || []).map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
          <button type="button" onClick={() => void handleExport('csv')} className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-white/10 px-2.5 py-1.5 font-medium">
            <Download className="size-3.5" /> CSV
          </button>
          <button type="button" onClick={() => void handleExport('pdf')} className="inline-flex items-center gap-1 rounded-xl bg-[#0095D4] text-white px-2.5 py-1.5 font-semibold">
            <Download className="size-3.5" /> PDF
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs">
        <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-4 space-y-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Duration Distribution</h2>
          <div className="h-44">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={callsQ.data?.duration_distribution || []}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.2)" />
                <XAxis dataKey="bucket" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" fill="#00BFFF" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-4 space-y-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Outcome Breakdown</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-2">
            {(callsQ.data?.outcome_summary || []).map((o: any) => (
              <div key={o.status} className="rounded-xl bg-slate-50 dark:bg-white/5 p-3">
                <p className="text-[10px] text-slate-500">{o.status}</p>
                <p className="text-lg font-semibold text-slate-900 dark:text-white">{o.count}</p>
              </div>
            ))}
            {!callsQ.data?.outcome_summary?.length && <p className="col-span-3 py-8 text-center text-slate-400">No outcome data.</p>}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 text-xs">
        <div className="lg:col-span-6 rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-4 space-y-2 max-h-[420px] overflow-y-auto">
          {(callsQ.data?.items || []).map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setSelectedCallId(c.id)}
              className={`w-full text-left rounded-xl border p-3 transition ${
                selectedCallId === c.id ? 'border-[#1d7afc] bg-[#1d7afc]/5' : 'border-slate-100 dark:border-white/10'
              }`}
            >
              <div className="flex justify-between font-semibold">
                <span>
                  {c.direction} · {c.caller_number || c.destination_number}
                </span>
                <span>{c.status}</span>
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {c.provider_name} · {c.duration_seconds}s · {c.llm_ttft_ms}ms TTFT
              </p>
            </button>
          ))}
          {!callsQ.data?.items?.length && <p className="py-10 text-center text-slate-400">No calls recorded yet.</p>}
        </div>

        <div className="lg:col-span-6 rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Transcript</h2>
          {trQ.data?.transcripts?.map((t: any) => (
            <div key={t.id} className="rounded-xl bg-slate-50 dark:bg-white/5 p-3">
              <p className="text-[10px] font-bold text-[#1d7afc]">{t.speaker}</p>
              <p className="mt-0.5 text-slate-800 dark:text-slate-100">{t.text}</p>
            </div>
          ))}
          {!selectedCallId && <p className="py-10 text-center text-slate-400">Select a call to view its transcript.</p>}
        </div>
      </div>
    </div>
  )
}

export function VoiceCampaignsPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const [contactForm, setContactForm] = useState({ full_name: '', phone_number: '', consent_granted: true })
  const [campForm, setCampForm] = useState({ name: '', agent_id: '' })

  const contactsQ = useQuery({ queryKey: ['voice-contacts'], queryFn: () => api.get<{ items: any[] }>('/voice/contacts') })
  const campsQ = useQuery({ queryKey: ['voice-campaigns'], queryFn: () => api.get<{ items: any[] }>('/voice/campaigns') })
  const agentsQ = useQuery({ queryKey: ['voice-agents'], queryFn: () => api.get<{ items: any[] }>('/voice/agents') })

  const addContact = useMutation({
    mutationFn: () => api.post('/voice/contacts', contactForm),
    onSuccess: () => {
      toast.ok('Contact added')
      setContactForm({ full_name: '', phone_number: '', consent_granted: true })
      void qc.invalidateQueries({ queryKey: ['voice-contacts'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const addCamp = useMutation({
    mutationFn: () =>
      api.post('/voice/campaigns', {
        name: campForm.name,
        agent_id: campForm.agent_id,
        contact_ids: (contactsQ.data?.items || []).map((c) => c.id),
      }),
    onSuccess: (res: any) => {
      toast.ok(`Campaign created (${res.queued ?? 0} queued, ${res.suppressed ?? 0} suppressed)`)
      setCampForm({ name: '', agent_id: '' })
      void qc.invalidateQueries({ queryKey: ['voice-campaigns'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const exportCsv = async () => {
    try {
      await downloadExport(
        voiceApi.getReportExportUrl({ format: 'csv', report_type: 'campaigns' }),
        'aqivo-voice-campaigns.csv',
      )
      toast.ok('Campaigns exported')
    } catch (e: any) {
      toast.err(e?.message || 'Export failed')
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">Outbound Campaigns &amp; Performance</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Consent-gated outbound calling, campaign comparisons, suppression metrics, and success rates.
          </p>
        </div>
        <button type="button" onClick={() => void exportCsv()} className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-white/10 px-3 py-1.5 text-xs font-medium">
          <Download className="size-3.5" /> Export CSV
        </button>
      </div>

      {/* Campaign Performance Comparison */}
      <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-3 text-xs">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Campaign Comparison &amp; Success Rates</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="text-[11px] text-slate-500 border-b border-slate-100 dark:border-white/10">
              <tr>
                <th className="py-2 pr-3">Campaign</th>
                <th className="py-2 pr-3">Agent</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Contacts</th>
                <th className="py-2 pr-3">Queued</th>
                <th className="py-2 pr-3">Completed</th>
                <th className="py-2 pr-3">Suppressed</th>
                <th className="py-2">Success Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/10">
              {(campsQ.data?.items || []).map((c: any) => (
                <tr key={c.id}>
                  <td className="py-2 pr-3 font-semibold text-slate-900 dark:text-white">{c.name}</td>
                  <td className="py-2 pr-3">{c.agent_name || '—'}</td>
                  <td className="py-2 pr-3 font-semibold text-[#1d7afc]">{c.status}</td>
                  <td className="py-2 pr-3">{c.total_contacts ?? 0}</td>
                  <td className="py-2 pr-3">{c.queued ?? 0}</td>
                  <td className="py-2 pr-3 text-emerald-600">{c.completed ?? 0}</td>
                  <td className="py-2 pr-3 text-rose-600">{c.suppressed ?? 0}</td>
                  <td className="py-2 font-semibold">{c.success_rate ?? 0}%</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!campsQ.data?.items?.length && <p className="py-6 text-center text-slate-400">No campaigns launched yet.</p>}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs">
        <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Contacts ({contactsQ.data?.items?.length ?? 0})
          </h2>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              addContact.mutate()
            }}
            className="flex flex-wrap gap-2"
          >
            <input
              placeholder="Full name"
              value={contactForm.full_name}
              onChange={(e) => setContactForm({ ...contactForm, full_name: e.target.value })}
              className="flex-1 rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-1.5"
            />
            <input
              placeholder="+2547..."
              value={contactForm.phone_number}
              onChange={(e) => setContactForm({ ...contactForm, phone_number: e.target.value })}
              className="w-36 rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-1.5"
              required
            />
            <button type="submit" className="rounded-xl bg-slate-900 dark:bg-[#1d7afc] text-white px-3.5 py-1.5 font-semibold">
              Add
            </button>
          </form>
          <div className="space-y-1.5 max-h-60 overflow-y-auto">
            {(contactsQ.data?.items || []).map((c) => (
              <div key={c.id} className="flex justify-between rounded-xl bg-slate-50 dark:bg-white/5 px-3 py-2">
                <span>
                  {c.full_name || 'Contact'} · {c.phone_number}
                </span>
                <span className={c.consent_granted && !c.opted_out ? 'text-emerald-600' : 'text-rose-600'}>
                  {c.consent_granted && !c.opted_out ? 'Consented' : 'Suppressed'}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Launch Campaign ({campsQ.data?.items?.length ?? 0})
          </h2>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              addCamp.mutate()
            }}
            className="flex flex-wrap gap-2"
          >
            <input
              placeholder="Campaign name"
              value={campForm.name}
              onChange={(e) => setCampForm({ ...campForm, name: e.target.value })}
              className="flex-1 rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-1.5"
              required
            />
            <select
              value={campForm.agent_id}
              onChange={(e) => setCampForm({ ...campForm, agent_id: e.target.value })}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080d1a] px-3 py-1.5"
              required
            >
              <option value="">Select agent</option>
              {(agentsQ.data?.items || []).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
            <button type="submit" className="rounded-xl bg-[#1d7afc] text-white px-3.5 py-1.5 font-semibold">
              Launch
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}
