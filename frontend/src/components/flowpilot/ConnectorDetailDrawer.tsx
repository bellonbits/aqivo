import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Activity, KeyRound, Play, RefreshCw, ShieldCheck, Webhook } from 'lucide-react'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'
import { ApprovalDrawer } from '@/components/automate/AutomateUI'

export function ConnectorDetailDrawer({
  connectorId,
  onClose,
}: {
  connectorId: string | null
  onClose: () => void
}) {
  const qc = useQueryClient()
  const toast = useToast()
  const [subTab, setSubTab] = useState<'config' | 'health' | 'webhooks' | 'activity'>('config')
  const [newToken, setNewToken] = useState('')
  const [webhookUrl, setWebhookUrl] = useState('')

  const detailQ = useQuery({
    queryKey: ['conn-detail', connectorId],
    queryFn: () => api.get<any>(`/connectors/${connectorId}`),
    enabled: Boolean(connectorId),
  })
  const healthQ = useQuery({
    queryKey: ['conn-health', connectorId],
    queryFn: () => api.get<any>(`/connectors/${connectorId}/health`),
    enabled: Boolean(connectorId) && subTab === 'health',
  })
  const webhooksQ = useQuery({
    queryKey: ['conn-webhooks', connectorId],
    queryFn: () => api.get<{ items: any[] }>(`/connectors/${connectorId}/webhooks`),
    enabled: Boolean(connectorId) && subTab === 'webhooks',
  })
  const activityQ = useQuery({
    queryKey: ['conn-activity', connectorId],
    queryFn: () => api.get<{ sync_logs: any[]; audit_events: any[] }>(`/connectors/${connectorId}/activity`),
    enabled: Boolean(connectorId) && subTab === 'activity',
  })

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ['connectors-list'] })
    void qc.invalidateQueries({ queryKey: ['connectors-catalogue'] })
    void qc.invalidateQueries({ queryKey: ['conn-detail', connectorId] })
    void qc.invalidateQueries({ queryKey: ['conn-health', connectorId] })
    void qc.invalidateQueries({ queryKey: ['conn-activity', connectorId] })
  }

  const testMut = useMutation({
    mutationFn: () => api.post<any>(`/connectors/${connectorId}/test`, {}),
    onSuccess: (res) => {
      toast.ok(`Test: ${res.status} (${res.latency_ms}ms) — ${res.message}`)
      invalidate()
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const connectMut = useMutation({
    mutationFn: () => api.post<any>(`/connectors/${connectorId}/connect`, {}),
    onSuccess: () => {
      toast.ok('Connector verified & connected')
      invalidate()
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const disconnectMut = useMutation({
    mutationFn: () => api.post<any>(`/connectors/${connectorId}/disconnect`, {}),
    onSuccess: () => {
      toast.ok('Connector disconnected')
      invalidate()
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const reauthMut = useMutation({
    mutationFn: () => api.post<any>(`/connectors/${connectorId}/reauthorize`, { credentials: { token: newToken } }),
    onSuccess: () => {
      toast.ok('Credentials rotated & reauthorized')
      setNewToken('')
      invalidate()
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const createWebhookMut = useMutation({
    mutationFn: () => api.post(`/connectors/${connectorId}/webhooks`, { endpoint_url: webhookUrl }),
    onSuccess: () => {
      toast.ok('Webhook endpoint created')
      setWebhookUrl('')
      void qc.invalidateQueries({ queryKey: ['conn-webhooks', connectorId] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const patchWebhookMut = useMutation({
    mutationFn: ({ wid, body }: { wid: string; body: any }) =>
      api.patch(`/connectors/${connectorId}/webhooks/${wid}`, body),
    onSuccess: () => {
      toast.ok('Webhook updated')
      void qc.invalidateQueries({ queryKey: ['conn-webhooks', connectorId] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const c = detailQ.data

  return (
    <ApprovalDrawer
      open={Boolean(connectorId)}
      title={c ? `${c.name} (${c.provider})` : 'Connector Details'}
      subtitle={c ? `${c.category} · Status: ${c.status}` : undefined}
      onClose={onClose}
    >
      {c && (
        <div className="space-y-4 text-xs">
          <div className="flex flex-wrap gap-1 border-b border-[#E7ECF2] dark:border-white/10 pb-2">
            {(
              [
                ['config', 'Configuration & Auth'],
                ['health', 'Health'],
                ['webhooks', 'Webhooks'],
                ['activity', 'Activity & Logs'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setSubTab(k)}
                className={`rounded-lg px-3 py-1.5 font-medium ${
                  subTab === k ? 'bg-[#0095D4] text-white' : 'text-[#718096] hover:text-[#172033] dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {subTab === 'config' && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => testMut.mutate()}
                  disabled={testMut.isPending}
                  className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-medium"
                >
                  <Play className="size-3.5" /> Test Connection
                </button>
                {c.status !== 'CONNECTED' ? (
                  <button
                    type="button"
                    onClick={() => connectMut.mutate()}
                    disabled={connectMut.isPending}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 text-white px-3 py-1.5 font-semibold"
                  >
                    <ShieldCheck className="size-3.5" /> Verify &amp; Connect
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => disconnectMut.mutate()}
                    disabled={disconnectMut.isPending}
                    className="rounded-lg border border-rose-300 text-rose-600 px-3 py-1.5 font-semibold"
                  >
                    Disconnect
                  </button>
                )}
              </div>

              <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 p-3.5 space-y-2">
                <p className="font-semibold flex items-center gap-1.5">
                  <KeyRound className="size-3.5 text-[#0095D4]" /> Write-Only Credential Lifecycle
                </p>
                <p className="text-[11px] text-[#718096]">
                  Stored hint: <span className="font-mono">{c.credential_hint || 'None configured'}</span>
                </p>
                <div className="flex gap-2">
                  <input
                    type="password"
                    value={newToken}
                    onChange={(e) => setNewToken(e.target.value)}
                    placeholder="Enter new token / API key to rotate..."
                    className="flex-1 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-2.5 py-1.5 font-mono"
                  />
                  <button
                    type="button"
                    disabled={!newToken || reauthMut.isPending}
                    onClick={() => reauthMut.mutate()}
                    className="rounded-lg bg-[#0095D4] text-white px-3 py-1.5 font-semibold disabled:opacity-50"
                  >
                    Reauthorize
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 p-3.5 space-y-1.5">
                <p className="font-semibold">Authorized Workflow Capabilities</p>
                <div className="flex flex-wrap gap-1.5">
                  {(c.capabilities || []).map((cap: string) => (
                    <span key={cap} className="rounded bg-slate-100 dark:bg-white/10 px-2 py-0.5 font-mono text-[10px]">
                      {cap}
                    </span>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 p-3.5">
                <p className="font-semibold mb-1.5">Connection Configuration</p>
                <pre className="rounded bg-slate-50 dark:bg-white/5 p-2.5 font-mono text-[11px] overflow-x-auto">
                  {JSON.stringify(c.config || {}, null, 2)}
                </pre>
              </div>
            </div>
          )}

          {subTab === 'health' && (
            <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 p-4 space-y-2">
              <p className="font-semibold flex items-center gap-1.5">
                <Activity className="size-4 text-[#0095D4]" /> Live Backend Health
              </p>
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <span className="text-[#718096]">Connection Status</span>
                  <p className="font-semibold">{healthQ.data?.status || c.status}</p>
                </div>
                <div>
                  <span className="text-[#718096]">Circuit Breaker</span>
                  <p className="font-mono font-semibold">{healthQ.data?.circuit_breaker || 'CLOSED'}</p>
                </div>
                <div>
                  <span className="text-[#718096]">Last Latency</span>
                  <p className="font-mono">{healthQ.data?.latency_ms ?? '—'} ms</p>
                </div>
                <div>
                  <span className="text-[#718096]">Last Check</span>
                  <p>{healthQ.data?.last_health_check_at ? new Date(healthQ.data.last_health_check_at).toLocaleString() : 'Never'}</p>
                </div>
              </div>
              {healthQ.data?.last_error && (
                <p className="rounded bg-rose-500/10 p-2 text-rose-600 font-mono text-[11px]">
                  {healthQ.data.last_error}
                </p>
              )}
            </div>
          )}

          {subTab === 'webhooks' && (
            <div className="space-y-3">
              <div className="flex gap-2">
                <input
                  value={webhookUrl}
                  onChange={(e) => setWebhookUrl(e.target.value)}
                  placeholder="https://hooks.example.com/aqivo"
                  className="flex-1 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-2.5 py-1.5"
                />
                <button
                  type="button"
                  disabled={!webhookUrl || createWebhookMut.isPending}
                  onClick={() => createWebhookMut.mutate()}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#0095D4] text-white px-3 py-1.5 font-semibold disabled:opacity-50"
                >
                  <Webhook className="size-3.5" /> Add Webhook
                </button>
              </div>
              {(webhooksQ.data?.items || []).map((w) => (
                <div key={w.id} className="rounded-lg border border-[#E7ECF2] dark:border-white/10 p-3 flex items-center justify-between gap-2">
                  <div>
                    <p className="font-mono font-semibold">{w.endpoint_url}</p>
                    <p className="text-[10px] text-[#718096]">Secret: {w.secret_hint}</p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => patchWebhookMut.mutate({ wid: w.id, body: { rotate_secret: true } })}
                      className="inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px]"
                    >
                      <RefreshCw className="size-3" /> Rotate
                    </button>
                    <button
                      type="button"
                      onClick={() => patchWebhookMut.mutate({ wid: w.id, body: { enabled: !w.enabled } })}
                      className={`rounded px-2 py-1 text-[11px] font-semibold ${
                        w.enabled ? 'bg-emerald-500/15 text-emerald-600' : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {w.enabled ? 'Enabled' : 'Disabled'}
                    </button>
                  </div>
                </div>
              ))}
              {(webhooksQ.data?.items || []).length === 0 && (
                <p className="py-6 text-center text-[#718096]">No webhooks configured.</p>
              )}
            </div>
          )}

          {subTab === 'activity' && (
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {(activityQ.data?.sync_logs || []).map((l) => (
                <div key={l.id} className="flex justify-between rounded bg-slate-50 dark:bg-white/5 px-3 py-2">
                  <div>
                    <p className="font-mono font-semibold">{l.operation} · {l.status}</p>
                    <p className="text-[11px] text-[#718096]">{l.message}</p>
                  </div>
                  <span className="text-[10px] text-[#718096]">{l.latency_ms}ms</span>
                </div>
              ))}
              {(activityQ.data?.audit_events || []).map((a) => (
                <div key={a.id} className="flex justify-between rounded border border-[#E7ECF2] dark:border-white/10 px-3 py-2">
                  <span className="font-mono">{a.action}</span>
                  <span className="text-[10px] text-[#718096]">{a.created_at ? new Date(a.created_at).toLocaleString() : ''}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </ApprovalDrawer>
  )
}
