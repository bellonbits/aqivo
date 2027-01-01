import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { CheckCircle2, Play, RefreshCw, AlertTriangle } from 'lucide-react'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'
import { fmtDate } from '@/lib/format'
import { invalidateDatasetDependentQueries } from '@/lib/syncInvalidation'
import {
  ChartContainer,
  DataTable,
  LoadingState,
  MetricCard,
  PageHeader,
  StatusIndicator,
} from '@/components/analytics/AnalyticsUI'

export default function SynchronisationPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const navigate = useNavigate()

  const syncQ = useQuery({
    queryKey: ['sync-status'],
    queryFn: () => api.get<any>('/analytics-bi/synchronisation'),
  })

  const refreshMut = useMutation({
    mutationFn: (datasetId: string) => api.post(`/analytics-bi/datasets/${datasetId}/refresh`, {}),
    onSuccess: () => {
      toast.ok('Dataset refreshed and dependent modules synchronised')
      invalidateDatasetDependentQueries(qc)
    },
    onError: (e: Error) => toast.err(e.message),
  })

  if (syncQ.isLoading) return <LoadingState rows={4} />
  const data = syncQ.data || {}
  const datasets: any[] = data.datasets || []
  const failedJobs: any[] = data.failed_jobs || []
  const history: any[] = data.history || []
  const modules: string[] = data.connected_modules || []

  return (
    <div className="space-y-5">
      <PageHeader
        title="Platform Data Synchronisation"
        description="Centralised sync monitoring, dataset freshness, cache invalidation, and cross-module connectivity."
        actions={
          <button
            type="button"
            onClick={() => invalidateDatasetDependentQueries(qc)}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-3 py-1.5 text-xs font-medium hover:bg-[#F7F9FC]"
          >
            <RefreshCw className="size-3.5" /> Refresh All Modules
          </button>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard
          label="Sync Status"
          value={data.status || 'IDLE'}
          comparison={`${modules.length} connected modules`}
          status={data.status === 'ACTIVE' ? 'positive' : data.status === 'DEGRADED' ? 'negative' : 'neutral'}
        />
        <MetricCard label="Registered Datasets" value={data.dataset_count ?? datasets.length} comparison="Central dataset registry" />
        <MetricCard
          label="Last Successful Sync"
          value={data.last_successful_sync ? fmtDate(data.last_successful_sync) : 'Never'}
          comparison={data.last_attempted_sync ? `Attempted ${fmtDate(data.last_attempted_sync)}` : 'No runs yet'}
        />
        <MetricCard
          label="Failed Sync Jobs"
          value={data.failed_job_count ?? failedJobs.length}
          status={failedJobs.length > 0 ? 'negative' : 'positive'}
          comparison={failedJobs.length > 0 ? 'Review errors below' : 'All healthy'}
        />
      </div>

      <ChartContainer title="Connected Analytical Modules" subtitle="All modules consume the same governed dataset & metric layer">
        <div className="flex flex-wrap gap-2">
          {modules.map((m) => (
            <span
              key={m}
              className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300"
            >
              <CheckCircle2 className="size-3.5" /> {m}
            </span>
          ))}
        </div>
      </ChartContainer>

      <ChartContainer title="Registered Datasets & Sync Controls" subtitle="Trigger targeted refresh and cache invalidation per dataset">
        <DataTable
          columns={[
            { key: 'name', label: 'Dataset' },
            { key: 'version', label: 'Version', align: 'right' },
            { key: 'rows', label: 'Rows', align: 'right' },
            { key: 'quality', label: 'Quality', align: 'right' },
            { key: 'updated', label: 'Last Synced' },
            { key: 'actions', label: 'Actions', align: 'right' },
          ]}
          rows={datasets.map((d) => ({
            name: (
              <div>
                <div className="font-medium">{d.name}</div>
                <div className="text-[10px] text-[#718096]">{d.record_type_filter || 'ALL'}</div>
              </div>
            ),
            version: <span className="font-mono text-xs">v{d.version ?? 1}</span>,
            rows: Number(d.row_count || 0).toLocaleString(),
            quality: <StatusIndicator status={d.quality_score >= 90 ? 'success' : 'warning'} label={`${d.quality_score}%`} />,
            updated: <span className="text-xs text-[#718096]">{d.updated_at ? fmtDate(d.updated_at) : '—'}</span>,
            actions: (
              <div className="inline-flex items-center gap-2">
                <button
                  type="button"
                  disabled={refreshMut.isPending}
                  onClick={() => refreshMut.mutate(d.id)}
                  className="inline-flex items-center gap-1 text-xs text-[#0095D4] hover:underline font-medium"
                >
                  <RefreshCw className="size-3" /> Sync
                </button>
                <button
                  type="button"
                  onClick={() => navigate(`/analytics-suite/data/datasets/${d.id}/analyze`)}
                  className="inline-flex items-center gap-1 text-xs text-emerald-600 hover:underline font-medium"
                >
                  <Play className="size-3" /> Analyze
                </button>
              </div>
            ),
          }))}
          emptyTitle="No datasets registered yet"
        />
      </ChartContainer>

      {failedJobs.length > 0 && (
        <ChartContainer title="Failed Ingestion / Sync Jobs" subtitle="Inspect errors before retrying">
          <DataTable
            columns={[
              { key: 'file', label: 'Source / File' },
              { key: 'err', label: 'Error' },
              { key: 'time', label: 'Timestamp' },
            ]}
            rows={failedJobs.map((fj) => ({
              file: (
                <span className="inline-flex items-center gap-1.5 font-medium text-rose-600">
                  <AlertTriangle className="size-3.5" /> {fj.filename}
                </span>
              ),
              err: <span className="text-xs text-[#718096]">{fj.error}</span>,
              time: <span className="text-xs text-[#718096]">{fj.created_at ? fmtDate(fj.created_at) : '—'}</span>,
            }))}
          />
        </ChartContainer>
      )}

      <ChartContainer title="Synchronisation Event History" subtitle="Recent dataset registration, ingestion, schema, and refresh events">
        <DataTable
          columns={[
            { key: 'event', label: 'Event' },
            { key: 'resource', label: 'Dataset / Resource' },
            { key: 'time', label: 'Timestamp' },
          ]}
          rows={history.map((h) => ({
            event: <span className="font-mono text-xs font-semibold text-[#0095D4]">{h.event_type}</span>,
            resource: <span className="font-mono text-[11px] text-[#718096]">{h.resource_id || h.details?.filename || 'Tenant-wide'}</span>,
            time: <span className="text-xs text-[#718096]">{h.timestamp ? fmtDate(h.timestamp) : '—'}</span>,
          }))}
          emptyTitle="No synchronisation events recorded yet"
        />
      </ChartContainer>
    </div>
  )
}
