import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, Pause, Play, RefreshCw, Trash2 } from 'lucide-react'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'
import { ApprovalDrawer } from '@/components/automate/AutomateUI'

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'schema', label: 'Schema' },
  { id: 'records', label: 'Records' },
  { id: 'sync', label: 'Synchronization' },
  { id: 'quality', label: 'Data Quality' },
  { id: 'lineage', label: 'Lineage' },
  { id: 'settings', label: 'Settings' },
  { id: 'activity', label: 'Activity' },
] as const

export function DataSourceDetailDrawer({
  sourceId,
  onClose,
}: {
  sourceId: string | null
  onClose: () => void
}) {
  const qc = useQueryClient()
  const toast = useToast()
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('overview')
  const [recSearch, setRecSearch] = useState('')
  const [recOffset, setRecOffset] = useState(0)

  const detailQ = useQuery({
    queryKey: ['ds-detail', sourceId],
    queryFn: () => api.get<any>(`/data-sources/${sourceId}`),
    enabled: Boolean(sourceId),
  })
  const schemaQ = useQuery({
    queryKey: ['ds-schema', sourceId],
    queryFn: () => api.get<any>(`/data-sources/${sourceId}/schema`),
    enabled: Boolean(sourceId) && tab === 'schema',
  })
  const recordsQ = useQuery({
    queryKey: ['ds-records', sourceId, recSearch, recOffset],
    queryFn: () =>
      api.get<{ total: number; items: any[] }>(
        `/data-sources/${sourceId}/records?search=${encodeURIComponent(recSearch)}&limit=15&offset=${recOffset}`
      ),
    enabled: Boolean(sourceId) && tab === 'records',
  })
  const syncQ = useQuery({
    queryKey: ['ds-sync-hist', sourceId],
    queryFn: () => api.get<{ items: any[] }>(`/data-sources/${sourceId}/sync-history`),
    enabled: Boolean(sourceId) && tab === 'sync',
  })
  const qualityQ = useQuery({
    queryKey: ['ds-quality', sourceId],
    queryFn: () => api.get<any>(`/data-sources/${sourceId}/quality`),
    enabled: Boolean(sourceId) && tab === 'quality',
  })
  const lineageQ = useQuery({
    queryKey: ['ds-lineage', sourceId],
    queryFn: () => api.get<any>(`/data-sources/${sourceId}/lineage`),
    enabled: Boolean(sourceId) && tab === 'lineage',
  })
  const activityQ = useQuery({
    queryKey: ['ds-activity', sourceId],
    queryFn: () => api.get<{ items: any[] }>(`/data-sources/${sourceId}/activity`),
    enabled: Boolean(sourceId) && tab === 'activity',
  })

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ['ds-list'] })
    void qc.invalidateQueries({ queryKey: ['ds-jobs'] })
    void qc.invalidateQueries({ queryKey: ['ds-detail', sourceId] })
    void qc.invalidateQueries({ queryKey: ['ds-sync-hist', sourceId] })
  }

  const syncMut = useMutation({
    mutationFn: () => api.post(`/data-sources/${sourceId}/sync`, {}),
    onSuccess: () => {
      toast.ok('Synchronization job completed')
      invalidate()
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const pauseMut = useMutation({
    mutationFn: () => api.post(`/data-sources/${sourceId}/pause`, {}),
    onSuccess: () => {
      toast.ok('Data source paused')
      invalidate()
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const resumeMut = useMutation({
    mutationFn: () => api.post(`/data-sources/${sourceId}/resume`, {}),
    onSuccess: () => {
      toast.ok('Data source resumed')
      invalidate()
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const deleteMut = useMutation({
    mutationFn: (force: boolean) => api.del(`/data-sources/${sourceId}?force=${force}`),
    onSuccess: () => {
      toast.ok('Data source removed')
      onClose()
      void qc.invalidateQueries({ queryKey: ['ds-list'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const d = detailQ.data

  return (
    <ApprovalDrawer
      open={Boolean(sourceId)}
      title={d ? `${d.name} (${d.connector_type})` : 'Data Source Details'}
      subtitle={d ? `${d.source_category} · Status: ${d.status} · Freshness: ${d.freshness}` : undefined}
      onClose={onClose}
    >
      {d && (
        <div className="space-y-4 text-xs">
          <div className="flex flex-wrap gap-1 border-b border-[#E7ECF2] dark:border-white/10 pb-2">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`rounded-lg px-2.5 py-1 font-medium ${
                  tab === t.id ? 'bg-[#0095D4] text-white' : 'text-[#718096] hover:text-[#172033] dark:hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {tab === 'overview' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#E7ECF2] dark:border-white/10 p-4">
                <div>
                  <span className="text-[#718096]">Connector</span>
                  <p className="font-semibold">{d.connector_name || 'Direct / Upload'}</p>
                </div>
                <div>
                  <span className="text-[#718096]">Records Ingested</span>
                  <p className="font-mono font-semibold">{d.record_count}</p>
                </div>
                <div>
                  <span className="text-[#718096]">Sync Strategy</span>
                  <p className="font-mono">{d.sync_strategy}</p>
                </div>
                <div>
                  <span className="text-[#718096]">Last Synced</span>
                  <p>{d.last_synced_at ? new Date(d.last_synced_at).toLocaleString() : 'Never'}</p>
                </div>
              </div>
              <pre className="rounded-xl bg-slate-50 dark:bg-white/5 p-3 font-mono text-[11px] overflow-x-auto">
                {JSON.stringify(d.config_preview || {}, null, 2)}
              </pre>
            </div>
          )}

          {tab === 'schema' && (
            <div className="overflow-x-auto rounded-xl border border-[#E7ECF2] dark:border-white/10">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-[#E7ECF2] dark:border-white/10 text-[11px] text-[#718096]">
                    <th className="py-2 px-3">Column</th>
                    <th className="py-2 px-3">Type</th>
                    <th className="py-2 px-3">Nullable</th>
                    <th className="py-2 px-3">Key</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7ECF2] dark:divide-white/5">
                  {(schemaQ.data?.columns || []).map((col: any) => (
                    <tr key={col.name}>
                      <td className="py-2 px-3 font-mono font-semibold">{col.name}</td>
                      <td className="py-2 px-3 text-[#718096]">{col.type}</td>
                      <td className="py-2 px-3">{col.nullable ? 'Yes' : 'No'}</td>
                      <td className="py-2 px-3">{col.primary_key ? 'PK' : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'records' && (
            <div className="space-y-3">
              <input
                value={recSearch}
                onChange={(e) => {
                  setRecSearch(e.target.value)
                  setRecOffset(0)
                }}
                placeholder="Search records..."
                className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-3 py-1.5"
              />
              <div className="space-y-1.5 max-h-60 overflow-y-auto">
                {(recordsQ.data?.items || []).map((r) => (
                  <div key={r.id} className="flex justify-between rounded-lg bg-slate-50 dark:bg-white/5 px-3 py-2">
                    <div>
                      <p className="font-semibold">{r.description || r.category}</p>
                      <p className="text-[10px] text-[#718096]">{r.occurred_at}</p>
                    </div>
                    <span className="font-mono font-semibold">
                      {r.currency} {Number(r.amount || 0).toLocaleString()}
                    </span>
                  </div>
                ))}
                {(recordsQ.data?.items || []).length === 0 && (
                  <p className="py-6 text-center text-[#718096]">No ingested records found.</p>
                )}
              </div>
              <div className="flex justify-between text-[11px] text-[#718096]">
                <span>Total: {recordsQ.data?.total ?? 0}</span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={recOffset === 0}
                    onClick={() => setRecOffset((o) => Math.max(0, o - 15))}
                    className="rounded border px-2 py-0.5 disabled:opacity-40"
                  >
                    Prev
                  </button>
                  <button
                    type="button"
                    disabled={recOffset + 15 >= (recordsQ.data?.total ?? 0)}
                    onClick={() => setRecOffset((o) => o + 15)}
                    className="rounded border px-2 py-0.5 disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            </div>
          )}

          {tab === 'sync' && (
            <div className="space-y-3">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => syncMut.mutate()}
                  disabled={syncMut.isPending}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#0095D4] text-white px-3 py-1.5 font-semibold"
                >
                  <RefreshCw className="size-3.5" /> Sync Now
                </button>
                {d.status === 'ACTIVE' ? (
                  <button
                    type="button"
                    onClick={() => pauseMut.mutate()}
                    className="inline-flex items-center gap-1 rounded-lg border px-3 py-1.5"
                  >
                    <Pause className="size-3.5" /> Pause
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => resumeMut.mutate()}
                    className="inline-flex items-center gap-1 rounded-lg border px-3 py-1.5"
                  >
                    <Play className="size-3.5" /> Resume
                  </button>
                )}
              </div>
              <div className="space-y-1.5">
                {(syncQ.data?.items || []).map((j) => (
                  <div key={j.id} className="flex justify-between rounded-lg border border-[#E7ECF2] dark:border-white/10 px-3 py-2">
                    <span>{j.status} · {j.valid_rows} valid / {j.error_rows} errors</span>
                    <span className="text-[10px] text-[#718096]">{j.started_at ? new Date(j.started_at).toLocaleString() : ''}</span>
                  </div>
                ))}
                {(syncQ.data?.items || []).length === 0 && <p className="text-[#718096]">No sync runs recorded.</p>}
              </div>
            </div>
          )}

          {tab === 'quality' && qualityQ.data && (
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#E7ECF2] dark:border-white/10 p-4">
              <div><span className="text-[#718096]">Total Records</span><p className="font-semibold">{qualityQ.data.total_records}</p></div>
              <div><span className="text-[#718096]">Valid</span><p className="font-semibold text-emerald-600">{qualityQ.data.valid_records}</p></div>
              <div><span className="text-[#718096]">Duplicates</span><p className="font-semibold text-amber-600">{qualityQ.data.duplicate_records}</p></div>
              <div><span className="text-[#718096]">Invalid</span><p className="font-semibold text-rose-600">{qualityQ.data.invalid_records}</p></div>
            </div>
          )}

          {tab === 'lineage' && lineageQ.data && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                {(lineageQ.data.lineage || []).map((st: any, idx: number, arr: any[]) => (
                  <div key={st.stage} className="flex items-center gap-2">
                    <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 px-3 py-2">
                      <p className="text-[10px] text-[#718096]">{st.stage}</p>
                      <p className="font-semibold">{st.label}</p>
                    </div>
                    {idx < arr.length - 1 && <ArrowRight className="size-3.5 text-[#0095D4]" />}
                  </div>
                ))}
              </div>
              <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 p-3 space-y-1">
                <p className="font-semibold text-[11px] text-[#718096]">Dependent Workflows</p>
                {(lineageQ.data.workflows || []).map((w: any) => (
                  <p key={w.id}>{w.name} ({w.is_active ? 'Active' : 'Paused'})</p>
                ))}
              </div>
            </div>
          )}

          {tab === 'settings' && (
            <div className="rounded-xl border border-rose-200 dark:border-rose-500/30 p-4 space-y-2">
              <p className="font-semibold text-rose-600">Remove Data Source</p>
              <p className="text-[#718096]">Removing a data source with active workflow dependencies requires force confirmation.</p>
              <button
                type="button"
                onClick={() => deleteMut.mutate(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 text-white px-3 py-1.5 font-semibold"
              >
                <Trash2 className="size-3.5" /> Confirm Delete Data Source
              </button>
            </div>
          )}

          {tab === 'activity' && (
            <div className="space-y-1.5">
              {(activityQ.data?.items || []).map((a) => (
                <div key={a.id} className="flex justify-between rounded bg-slate-50 dark:bg-white/5 px-3 py-2">
                  <span className="font-mono">{a.action}</span>
                  <span className="text-[10px] text-[#718096]">{a.created_at ? new Date(a.created_at).toLocaleString() : ''}</span>
                </div>
              ))}
              {(activityQ.data?.items || []).length === 0 && <p className="text-[#718096]">No audit events recorded.</p>}
            </div>
          )}
        </div>
      )}
    </ApprovalDrawer>
  )
}
