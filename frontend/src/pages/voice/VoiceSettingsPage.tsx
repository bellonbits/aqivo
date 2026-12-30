import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Database, KeyRound, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react'
import { useAuth } from '@/features/auth/AuthContext'
import { voiceApi } from '@/lib/voiceApi'
import { useToast } from '@/hooks/useToast'
import { VoiceLoadingState, VoiceStatusBadge } from '@/components/voice/VoiceUI'

export default function VoiceSettingsPage() {
  const { me } = useAuth()
  const qc = useQueryClient()
  const toast = useToast()
  const [keyName, setKeyName] = useState('')
  const [revealedKey, setRevealedKey] = useState('')

  const govQ = useQuery({ queryKey: ['voice-governance'], queryFn: () => voiceApi.getGovernance() })
  const pol = govQ.data?.policy

  const [policyForm, setPolicyForm] = useState<{
    mfa_required?: boolean
    session_timeout_minutes?: number
    recording_retention_days?: number
    transcript_retention_days?: number
    backup_frequency?: string
  }>({})

  const updatePol = useMutation({
    mutationFn: () =>
      voiceApi.updateGovernance({
        mfa_required: policyForm.mfa_required ?? pol?.mfa_required ?? false,
        session_timeout_minutes: policyForm.session_timeout_minutes ?? pol?.session_timeout_minutes ?? 480,
        recording_retention_days: policyForm.recording_retention_days ?? pol?.recording_retention_days ?? 90,
        transcript_retention_days: policyForm.transcript_retention_days ?? pol?.transcript_retention_days ?? 365,
        backup_frequency: policyForm.backup_frequency ?? pol?.backup_frequency ?? 'DAILY',
      }),
    onSuccess: () => {
      toast.ok('Security & retention policy saved')
      void qc.invalidateQueries({ queryKey: ['voice-governance'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const createKey = useMutation({
    mutationFn: () => voiceApi.createApiKey({ name: keyName, scopes: ['voice:read', 'voice:write'] }),
    onSuccess: (res) => {
      setRevealedKey(res.plaintext_key || '')
      setKeyName('')
      toast.ok('API key created (copy it now — shown once)')
      void qc.invalidateQueries({ queryKey: ['voice-governance'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const rotateKey = useMutation({
    mutationFn: (id: string) => voiceApi.rotateApiKey(id),
    onSuccess: (res) => {
      setRevealedKey(res.plaintext_key || '')
      toast.ok('API key rotated')
      void qc.invalidateQueries({ queryKey: ['voice-governance'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const revokeKey = useMutation({
    mutationFn: (id: string) => voiceApi.revokeApiKey(id),
    onSuccess: () => {
      toast.ok('API key revoked')
      void qc.invalidateQueries({ queryKey: ['voice-governance'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const dataReq = useMutation({
    mutationFn: (request_type: 'EXPORT' | 'DELETE' | 'BACKUP') =>
      voiceApi.createDataRequest({ request_type, notes: `Initiated by ${me?.user?.email || 'operator'}` }),
    onSuccess: (res: any) => {
      toast.ok(`${res.request_type} request completed`)
      void qc.invalidateQueries({ queryKey: ['voice-governance'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  if (govQ.isLoading) return <VoiceLoadingState message="Loading security and governance settings..." />

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#172033] dark:text-white">Settings &amp; Governance</h1>
          <p className="text-xs text-[#718096] dark:text-slate-400">
            Security, MFA &amp; session policy, API key rotation, retention rules, data export/deletion, and backup &amp; DR.
          </p>
        </div>
        <div className="flex gap-2 text-xs">
          <Link to="/voice/integrations" className="rounded-lg border border-[#E7ECF2] dark:border-white/10 px-3 py-1.5 font-medium">
            Integrations
          </Link>
          <Link to="/voice/audit" className="rounded-lg bg-[#0095D4] text-white px-3 py-1.5 font-semibold">
            View Audit Logs
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs">
        <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#172033] dark:text-white flex items-center gap-1.5">
            <ShieldCheck className="size-4 text-[#00BFFF]" /> Security &amp; Retention Policy
          </h2>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              updatePol.mutate()
            }}
            className="space-y-3"
          >
            <label className="flex items-center justify-between rounded-lg bg-[#F7F9FC] dark:bg-white/5 px-3 py-2">
              <span className="font-medium">Require MFA for all operators</span>
              <input
                type="checkbox"
                checked={policyForm.mfa_required ?? pol?.mfa_required ?? false}
                onChange={(e) => setPolicyForm({ ...policyForm, mfa_required: e.target.checked })}
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] text-[#718096]">Session Timeout (mins)</label>
                <input
                  type="number"
                  value={policyForm.session_timeout_minutes ?? pol?.session_timeout_minutes ?? 480}
                  onChange={(e) => setPolicyForm({ ...policyForm, session_timeout_minutes: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-1.5"
                />
              </div>
              <div>
                <label className="text-[11px] text-[#718096]">Backup Cadence</label>
                <select
                  value={policyForm.backup_frequency ?? pol?.backup_frequency ?? 'DAILY'}
                  onChange={(e) => setPolicyForm({ ...policyForm, backup_frequency: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-3 py-1.5"
                >
                  <option value="DAILY">Daily</option>
                  <option value="WEEKLY">Weekly</option>
                </select>
              </div>
              <div>
                <label className="text-[11px] text-[#718096]">Recording Retention (days)</label>
                <input
                  type="number"
                  value={policyForm.recording_retention_days ?? pol?.recording_retention_days ?? 90}
                  onChange={(e) => setPolicyForm({ ...policyForm, recording_retention_days: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-1.5"
                />
              </div>
              <div>
                <label className="text-[11px] text-[#718096]">Transcript Retention (days)</label>
                <input
                  type="number"
                  value={policyForm.transcript_retention_days ?? pol?.transcript_retention_days ?? 365}
                  onChange={(e) => setPolicyForm({ ...policyForm, transcript_retention_days: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-1.5"
                />
              </div>
            </div>
            <button type="submit" className="w-full rounded-lg bg-[#0095D4] text-white font-semibold py-2">
              Save Governance Policy
            </button>
          </form>
        </div>

        <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#172033] dark:text-white flex items-center gap-1.5">
            <KeyRound className="size-4 text-[#0095D4]" /> API Keys &amp; Rotation
          </h2>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              createKey.mutate()
            }}
            className="flex gap-2"
          >
            <input
              placeholder="Key name (e.g. CRM Webhook Key)"
              value={keyName}
              onChange={(e) => setKeyName(e.target.value)}
              className="flex-1 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-1.5"
              required
            />
            <button type="submit" className="rounded-lg bg-[#0095D4] text-white px-3.5 py-1.5 font-semibold">
              Create Key
            </button>
          </form>
          {revealedKey && (
            <div className="rounded-lg border border-emerald-300 bg-emerald-50 dark:bg-emerald-500/10 p-2.5 text-[11px] font-mono break-all">
              Copy key now (shown once): <strong>{revealedKey}</strong>
            </div>
          )}
          <div className="space-y-2 max-h-56 overflow-y-auto">
            {(govQ.data?.api_keys || []).map((k: any) => (
              <div key={k.id} className="flex items-center justify-between rounded-lg bg-[#F7F9FC] dark:bg-white/5 px-3 py-2">
                <div>
                  <p className="font-semibold text-[#172033] dark:text-white">{k.name}</p>
                  <p className="text-[10px] text-[#718096] font-mono">{k.key_prefix}...</p>
                </div>
                <div className="flex items-center gap-1.5">
                  <VoiceStatusBadge status={k.is_active ? 'ACTIVE' : 'ARCHIVED'} />
                  <button
                    type="button"
                    onClick={() => rotateKey.mutate(k.id)}
                    aria-label="Rotate key"
                    className="rounded-md border border-[#E7ECF2] dark:border-white/10 p-1"
                  >
                    <RefreshCw className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => revokeKey.mutate(k.id)}
                    aria-label="Revoke key"
                    className="rounded-md border border-rose-200 dark:border-rose-500/30 p-1 text-rose-600"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[#172033] dark:text-white flex items-center gap-1.5">
            <Database className="size-4 text-[#0095D4]" /> Data Export, Deletion &amp; Disaster Recovery
          </h2>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => dataReq.mutate('EXPORT')} className="rounded-lg border border-[#E7ECF2] dark:border-white/10 px-3 py-1.5 font-medium">
              Request Data Export
            </button>
            <button type="button" onClick={() => dataReq.mutate('BACKUP')} className="rounded-lg bg-[#0095D4] text-white px-3 py-1.5 font-semibold">
              Run DR Backup Now
            </button>
            <button type="button" onClick={() => dataReq.mutate('DELETE')} className="rounded-lg border border-rose-300 text-rose-600 px-3 py-1.5 font-medium">
              Log Deletion Request
            </button>
          </div>
        </div>
        <p className="text-[11px] text-[#718096]">
          Encryption at rest: <strong>{pol?.encryption_at_rest ? 'Enabled (AES-256)' : 'Disabled'}</strong> · Last DR Backup:{' '}
          <strong>{pol?.last_backup_at ? new Date(pol.last_backup_at).toLocaleString() : 'Not run yet'}</strong>
        </p>
        <div className="space-y-1.5">
          {(govQ.data?.data_requests || []).map((r: any) => (
            <div key={r.id} className="flex justify-between rounded-lg bg-[#F7F9FC] dark:bg-white/5 px-3 py-2">
              <span>
                <strong>{r.request_type}</strong> · {r.subject_ref}
              </span>
              <VoiceStatusBadge status={r.status} />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
