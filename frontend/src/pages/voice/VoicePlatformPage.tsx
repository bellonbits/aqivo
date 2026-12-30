import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, Globe2, GitBranch, Palette, Send, Sparkles, Trash2, Webhook } from 'lucide-react'
import { voiceApi } from '@/lib/voiceApi'
import { useToast } from '@/hooks/useToast'
import { VoiceLoadingState, VoiceStatusBadge } from '@/components/voice/VoiceUI'

export default function VoicePlatformPage() {
  const qc = useQueryClient()
  const toast = useToast()

  const capsQ = useQuery({ queryKey: ['voice-platform-caps'], queryFn: () => voiceApi.getPlatformCapabilities() })
  const cfgQ = useQuery({ queryKey: ['voice-platform-cfg'], queryFn: () => voiceApi.getPlatformConfig() })
  const ivrQ = useQuery({ queryKey: ['voice-ivr'], queryFn: () => voiceApi.listIvrRoutes() })
  const whQ = useQuery({ queryKey: ['voice-webhooks'], queryFn: () => voiceApi.listWebhookEndpoints() })
  const qaQ = useQuery({ queryKey: ['voice-qa'], queryFn: () => voiceApi.listQaEvaluations() })
  const agentsQ = useQuery({ queryKey: ['voice-agents'], queryFn: () => voiceApi.listAgents() })

  const [ivrForm, setIvrForm] = useState({ name: '', dtmf_digit: '1', intent_match: '', target_agent_id: '', fallback_number: '' })
  const [whForm, setWhForm] = useState({ name: '', url: '' })
  const [whSecret, setWhSecret] = useState('')
  const [qaForm, setQaForm] = useState({ agent_id: '', test_utterance: 'I want to pay my invoice via M-Pesa', expected_intent: 'payment' })
  const [followup, setFollowup] = useState({ channel: 'WHATSAPP', recipient: '+254700000000' })
  const [cfgForm, setCfgForm] = useState<Record<string, any>>({})

  const cfg = cfgQ.data

  const saveCfg = useMutation({
    mutationFn: () =>
      voiceApi.updatePlatformConfig({
        white_label_brand: cfgForm.white_label_brand ?? cfg?.white_label_brand,
        custom_domain: cfgForm.custom_domain ?? cfg?.custom_domain,
        primary_color: cfgForm.primary_color ?? cfg?.primary_color,
        embed_analytics_enabled: cfgForm.embed_analytics_enabled ?? cfg?.embed_analytics_enabled,
        primary_region: cfgForm.primary_region ?? cfg?.primary_region,
        failover_region: cfgForm.failover_region ?? cfg?.failover_region,
        business_integrations: cfgForm.business_integrations ?? cfg?.business_integrations ?? {},
      }),
    onSuccess: () => {
      toast.ok('Platform configuration saved')
      void qc.invalidateQueries({ queryKey: ['voice-platform-cfg'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const addIvr = useMutation({
    mutationFn: () => voiceApi.createIvrRoute({ ...ivrForm, target_agent_id: ivrForm.target_agent_id || null }),
    onSuccess: () => {
      toast.ok('IVR route added')
      setIvrForm({ name: '', dtmf_digit: '1', intent_match: '', target_agent_id: '', fallback_number: '' })
      void qc.invalidateQueries({ queryKey: ['voice-ivr'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const delIvr = useMutation({
    mutationFn: (id: string) => voiceApi.deleteIvrRoute(id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['voice-ivr'] }),
  })

  const addWh = useMutation({
    mutationFn: () => voiceApi.createWebhookEndpoint({ name: whForm.name, url: whForm.url, events: ['call.completed', 'call.transferred'] }),
    onSuccess: (res) => {
      setWhSecret(res.signing_secret || '')
      setWhForm({ name: '', url: '' })
      toast.ok('Webhook endpoint registered')
      void qc.invalidateQueries({ queryKey: ['voice-webhooks'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const delWh = useMutation({
    mutationFn: (id: string) => voiceApi.deleteWebhookEndpoint(id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['voice-webhooks'] }),
  })

  const runQa = useMutation({
    mutationFn: () => voiceApi.runQaEvaluation(qaForm),
    onSuccess: (res) => {
      toast.ok(`QA Score: ${res.score}/100 (${res.passed ? 'PASSED' : 'FAILED'})`)
      void qc.invalidateQueries({ queryKey: ['voice-qa'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const sendFu = useMutation({
    mutationFn: () => voiceApi.dispatchFollowup(followup),
    onSuccess: (res: any) => toast.ok(`${res.channel} dispatched to ${res.recipient}`),
    onError: (e: Error) => toast.err(e.message),
  })

  if (cfgQ.isLoading) return <VoiceLoadingState message="Loading platform capabilities..." />

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-[#172033] dark:text-white">Platform, IVR &amp; QA Studio</h1>
        <p className="text-xs text-[#718096] dark:text-slate-400">
          Advanced IVR routing, QA agent evaluation, CRM/Calendar/Payment/WhatsApp follow-ups, white-label, embedded analytics, and multi-region DR.
        </p>
      </div>

      {/* IVR & QA */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs">
        <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#172033] dark:text-white flex items-center gap-1.5">
            <GitBranch className="size-4 text-[#0095D4]" /> Advanced Call Routing &amp; IVR
          </h2>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              addIvr.mutate()
            }}
            className="grid grid-cols-2 gap-2"
          >
            <input placeholder="Route name" value={ivrForm.name} onChange={(e) => setIvrForm({ ...ivrForm, name: e.target.value })} className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-1.5" required />
            <input placeholder="DTMF digit (e.g. 1)" value={ivrForm.dtmf_digit} onChange={(e) => setIvrForm({ ...ivrForm, dtmf_digit: e.target.value })} className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-1.5" />
            <input placeholder="Intent match (e.g. billing)" value={ivrForm.intent_match} onChange={(e) => setIvrForm({ ...ivrForm, intent_match: e.target.value })} className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-1.5" />
            <select value={ivrForm.target_agent_id} onChange={(e) => setIvrForm({ ...ivrForm, target_agent_id: e.target.value })} className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-2.5 py-1.5">
              <option value="">Target Agent (optional)</option>
              {(agentsQ.data?.items || []).map((a) => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
            </select>
            <button type="submit" className="col-span-2 rounded-lg bg-[#0095D4] text-white font-semibold py-1.5">
              Add IVR Route
            </button>
          </form>
          <div className="space-y-1.5 max-h-40 overflow-y-auto">
            {(ivrQ.data?.items || []).map((r: any) => (
              <div key={r.id} className="flex items-center justify-between rounded-lg bg-[#F7F9FC] dark:bg-white/5 px-3 py-2">
                <span>
                  <strong>Press {r.dtmf_digit}</strong> · {r.name} {r.intent_match ? `(${r.intent_match})` : ''}
                </span>
                <button type="button" onClick={() => delIvr.mutate(r.id)} aria-label="Delete IVR route" className="text-rose-600">
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#172033] dark:text-white flex items-center gap-1.5">
            <Sparkles className="size-4 text-[#00BFFF]" /> Quality Assurance &amp; Agent Evaluation
          </h2>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              runQa.mutate()
            }}
            className="space-y-2"
          >
            <div className="grid grid-cols-2 gap-2">
              <select value={qaForm.agent_id} onChange={(e) => setQaForm({ ...qaForm, agent_id: e.target.value })} className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-2.5 py-1.5" required>
                <option value="">Select agent</option>
                {(agentsQ.data?.items || []).map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
              <input placeholder="Expected intent" value={qaForm.expected_intent} onChange={(e) => setQaForm({ ...qaForm, expected_intent: e.target.value })} className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-1.5" />
            </div>
            <input placeholder="Test caller utterance" value={qaForm.test_utterance} onChange={(e) => setQaForm({ ...qaForm, test_utterance: e.target.value })} className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-1.5" required />
            <button type="submit" disabled={runQa.isPending} className="w-full rounded-lg bg-[#0095D4] text-white font-semibold py-1.5">
              {runQa.isPending ? 'Evaluating...' : 'Run QA Evaluation'}
            </button>
          </form>
          <div className="space-y-1.5 max-h-40 overflow-y-auto">
            {(qaQ.data?.items || []).map((ev: any) => (
              <div key={ev.id} className="flex items-center justify-between rounded-lg bg-[#F7F9FC] dark:bg-white/5 px-3 py-2">
                <span className="truncate pr-2">{ev.test_utterance}</span>
                <span className="shrink-0 flex items-center gap-1.5">
                  <strong>{ev.score}/100</strong>
                  <VoiceStatusBadge status={ev.passed ? 'COMPLETED' : 'FAILED'} />
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* White-Label, Embedded Analytics, Multi-Region DR & Business Follow-ups */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs">
        <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#172033] dark:text-white flex items-center gap-1.5">
            <Palette className="size-4 text-[#0095D4]" /> White-Label, Embedded Analytics &amp; Multi-Region DR
          </h2>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              saveCfg.mutate()
            }}
            className="space-y-2.5"
          >
            <div className="grid grid-cols-2 gap-2">
              <input placeholder="White-label brand" value={cfgForm.white_label_brand ?? cfg?.white_label_brand ?? ''} onChange={(e) => setCfgForm({ ...cfgForm, white_label_brand: e.target.value })} className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-1.5" />
              <input placeholder="Custom domain (voice.company.com)" value={cfgForm.custom_domain ?? cfg?.custom_domain ?? ''} onChange={(e) => setCfgForm({ ...cfgForm, custom_domain: e.target.value })} className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-1.5" />
              <select value={cfgForm.primary_region ?? cfg?.primary_region ?? 'af-east-nairobi'} onChange={(e) => setCfgForm({ ...cfgForm, primary_region: e.target.value })} className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-2.5 py-1.5">
                {(capsQ.data?.regions || ['af-east-nairobi', 'eu-west-frankfurt']).map((r: string) => (
                  <option key={r} value={r}>Primary: {r}</option>
                ))}
              </select>
              <select value={cfgForm.failover_region ?? cfg?.failover_region ?? 'eu-west-frankfurt'} onChange={(e) => setCfgForm({ ...cfgForm, failover_region: e.target.value })} className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-2.5 py-1.5">
                {(capsQ.data?.regions || ['af-east-nairobi', 'eu-west-frankfurt']).map((r: string) => (
                  <option key={r} value={r}>Failover: {r}</option>
                ))}
              </select>
            </div>
            <label className="flex items-center justify-between rounded-lg bg-[#F7F9FC] dark:bg-white/5 px-3 py-2">
              <span>Enable Embedded Analytics SDK</span>
              <input type="checkbox" checked={cfgForm.embed_analytics_enabled ?? cfg?.embed_analytics_enabled ?? false} onChange={(e) => setCfgForm({ ...cfgForm, embed_analytics_enabled: e.target.checked })} />
            </label>
            <button type="submit" className="w-full rounded-lg bg-[#0095D4] text-white font-semibold py-2">
              Save Platform Config
            </button>
          </form>

          <div className="pt-2 border-t border-[#E7ECF2] dark:border-white/10 space-y-2">
            <p className="font-semibold text-[#172033] dark:text-white flex items-center gap-1.5">
              <Send className="size-3.5 text-[#00BFFF]" /> Omnichannel Follow-up &amp; Business Action Dispatch
            </p>
            <div className="flex gap-2">
              <select value={followup.channel} onChange={(e) => setFollowup({ ...followup, channel: e.target.value })} className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-2.5 py-1.5">
                <option value="WHATSAPP">WhatsApp</option>
                <option value="SMS">SMS</option>
                <option value="CRM_SYNC">CRM Sync</option>
                <option value="CALENDAR">Calendar Booking</option>
                <option value="PAYMENT">M-Pesa / Payment</option>
              </select>
              <input value={followup.recipient} onChange={(e) => setFollowup({ ...followup, recipient: e.target.value })} className="flex-1 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-1.5" />
              <button type="button" onClick={() => sendFu.mutate()} className="rounded-lg bg-[#0095D4] text-white px-3 py-1.5 font-semibold">
                Dispatch
              </button>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#172033] dark:text-white flex items-center gap-1.5">
            <Webhook className="size-4 text-[#0095D4]" /> Enterprise Webhook Ecosystem
          </h2>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              addWh.mutate()
            }}
            className="flex gap-2"
          >
            <input placeholder="Hook name" value={whForm.name} onChange={(e) => setWhForm({ ...whForm, name: e.target.value })} className="w-32 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-1.5" required />
            <input placeholder="https://api.partner.com/voice-events" value={whForm.url} onChange={(e) => setWhForm({ ...whForm, url: e.target.value })} className="flex-1 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-1.5" required />
            <button type="submit" className="rounded-lg bg-[#0095D4] text-white px-3 py-1.5 font-semibold">Register</button>
          </form>
          {whSecret && (
            <div className="rounded-lg border border-emerald-300 bg-emerald-50 dark:bg-emerald-500/10 p-2 text-[11px] font-mono break-all">
              Signing secret (copy once): <strong>{whSecret}</strong>
            </div>
          )}
          <div className="space-y-1.5 max-h-40 overflow-y-auto">
            {(whQ.data?.items || []).map((w: any) => (
              <div key={w.id} className="flex items-center justify-between rounded-lg bg-[#F7F9FC] dark:bg-white/5 px-3 py-2">
                <div className="truncate pr-2">
                  <p className="font-semibold text-[#172033] dark:text-white">{w.name}</p>
                  <p className="text-[10px] text-[#718096] truncate">{w.url}</p>
                </div>
                <button type="button" onClick={() => delWh.mutate(w.id)} aria-label="Delete webhook" className="text-rose-600">
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            ))}
          </div>
          <div className="pt-2 border-t border-[#E7ECF2] dark:border-white/10 flex flex-wrap gap-2 text-[11px] text-[#718096]">
            <Globe2 className="size-3.5 text-[#00BFFF]" />
            <span>Multilingual Ready:</span>
            {(capsQ.data?.core_multilingual || ['en-KE', 'sw-KE', 'fr-FR', 'ar-SA', 'so-SO']).map((c: string) => (
              <span key={c} className="inline-flex items-center gap-1 rounded bg-[#F7F9FC] dark:bg-white/10 px-1.5 py-0.5 font-medium text-[#172033] dark:text-white">
                <CheckCircle2 className="size-3 text-emerald-500" /> {c}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
