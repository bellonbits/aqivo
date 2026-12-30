import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, CreditCard, Database, FileText, PhoneIncoming } from 'lucide-react'
import { voiceApi } from '@/lib/voiceApi'
import { useToast } from '@/hooks/useToast'
import { VoiceLoadingState, VoiceMetricCard, VoiceStatusBadge } from '@/components/voice/VoiceUI'

export default function VoiceBillingPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const usageQ = useQuery({ queryKey: ['voice-usage'], queryFn: () => voiceApi.getBillingUsage() })
  const u = usageQ.data
  const sub = u?.subscription

  const [planForm, setPlanForm] = useState({
    plan_tier: sub?.plan_tier || 'GROWTH',
    monthly_spend_limit_usd: sub?.monthly_spend_limit_usd || 500,
    alert_threshold_pct: sub?.alert_threshold_pct || 80,
    currency: sub?.currency || 'KES',
  })

  const updateSub = useMutation({
    mutationFn: () => voiceApi.updateSubscription(planForm),
    onSuccess: () => {
      toast.ok('Subscription & spending limits updated')
      void qc.invalidateQueries({ queryKey: ['voice-usage'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const genInv = useMutation({
    mutationFn: () => voiceApi.generateInvoice(),
    onSuccess: () => {
      toast.ok('Invoice generated')
      void qc.invalidateQueries({ queryKey: ['voice-usage'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  if (usageQ.isLoading) return <VoiceLoadingState message="Loading usage and billing..." />

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#172033] dark:text-white">Usage &amp; Billing</h1>
          <p className="text-xs text-[#718096] dark:text-slate-400">
            Metered minutes, STT/LLM/TTS consumption, storage, spending alerts, subscription plans, and invoice history.
          </p>
        </div>
        <button
          type="button"
          onClick={() => genInv.mutate()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#0095D4] hover:bg-[#0082ba] text-white px-3.5 py-2 text-xs font-semibold"
        >
          <FileText className="size-3.5" /> Generate Period Invoice
        </button>
      </div>

      {sub?.alert_triggered && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-500/10 p-3.5 text-xs text-amber-800 dark:text-amber-300">
          <AlertTriangle className="size-4 shrink-0" />
          <span>
            Spending alert triggered: current utilization is <strong>{sub.utilization_pct}%</strong> of your USD {sub.monthly_spend_limit_usd} monthly cap.
          </span>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <VoiceMetricCard
          label="Minutes Consumed"
          value={u?.billable_minutes ?? 0}
          sub={`Plan allowance: ${sub?.included_minutes ?? 2000} mins`}
          icon={<CreditCard className="size-4" />}
        />
        <VoiceMetricCard
          label="Inbound vs Outbound"
          value={`${u?.inbound_minutes ?? 0}m / ${u?.outbound_minutes ?? 0}m`}
          sub={`Telephony: KSh ${Math.round((u?.telephony_charge_usd ?? 0) * 130).toLocaleString()}`}
          icon={<PhoneIncoming className="size-4" />}
        />
        <VoiceMetricCard
          label="AI Usage (STT / LLM / TTS)"
          value={`${u?.llm_tokens ?? 0} tok`}
          sub={`${u?.stt_seconds ?? 0}s STT · ${u?.tts_characters ?? 0} TTS chars`}
          icon={<CreditCard className="size-4" />}
        />
        <VoiceMetricCard
          label="Recording Storage"
          value={`${u?.storage_mb_used ?? 0} MB`}
          sub={`${u?.recording_count ?? 0} call recordings`}
          icon={<Database className="size-4" />}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 text-xs">
        <div className="lg:col-span-5 rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Plan &amp; Spending Guardrails</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              updateSub.mutate()
            }}
            className="space-y-3"
          >
            <div>
              <label className="text-[11px] font-medium text-[#718096]">Subscription Plan</label>
              <select
                value={planForm.plan_tier}
                onChange={(e) => setPlanForm({ ...planForm, plan_tier: e.target.value })}
                className="mt-1 w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-3 py-2"
              >
                <option value="STARTER">Starter (500 mins/mo · USD 49)</option>
                <option value="GROWTH">Growth (2,000 mins/mo · USD 149)</option>
                <option value="ENTERPRISE">Enterprise (10,000 mins/mo · USD 499)</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] font-medium text-[#718096]">Monthly Limit (USD)</label>
                <input
                  type="number"
                  value={planForm.monthly_spend_limit_usd}
                  onChange={(e) => setPlanForm({ ...planForm, monthly_spend_limit_usd: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2"
                />
              </div>
              <div>
                <label className="text-[11px] font-medium text-[#718096]">Alert Threshold (%)</label>
                <input
                  type="number"
                  min={10}
                  max={100}
                  value={planForm.alert_threshold_pct}
                  onChange={(e) => setPlanForm({ ...planForm, alert_threshold_pct: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2"
                />
              </div>
            </div>
            <button type="submit" className="w-full rounded-lg bg-[#0095D4] text-white font-semibold py-2">
              Save Billing Controls
            </button>
          </form>
        </div>

        <div className="lg:col-span-7 rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Invoice &amp; Payment History</h2>
          <div className="space-y-2">
            {(u?.invoices || []).map((inv: any) => (
              <div key={inv.id} className="flex items-center justify-between rounded-lg bg-[#F7F9FC] dark:bg-white/5 px-3.5 py-2.5">
                <div>
                  <p className="font-semibold text-[#172033] dark:text-white">
                    {inv.invoice_number} · {inv.period_label}
                  </p>
                  <p className="text-[11px] text-[#718096]">
                    KSh {Math.round(inv.amount_kes).toLocaleString()} (USD {inv.amount_usd})
                  </p>
                </div>
                <VoiceStatusBadge status={inv.status} />
              </div>
            ))}
            {!u?.invoices?.length && <p className="py-8 text-center text-[#718096]">No invoices generated yet.</p>}
          </div>
        </div>
      </div>
    </div>
  )
}
