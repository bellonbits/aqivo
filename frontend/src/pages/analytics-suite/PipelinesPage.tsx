import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'
import {
  PageHeader,
  MetricCard,
  DataTable,
  StatusIndicator,
} from '@/components/analytics/AnalyticsUI'

export default function PipelinesPage() {
  const sourcesQ = useQuery({ queryKey: ['ing-sources'], queryFn: () => api.get<{ items: any[] }>('/ingestion/sources') })
  const jobsQ = useQuery({ queryKey: ['ing-jobs'], queryFn: () => api.get<{ items: any[] }>('/ingestion/jobs') })
  const datasetsQ = useQuery({ queryKey: ['bi-datasets', 'pipelines'], queryFn: () => api.get<{ items: any[] }>('/analytics-bi/datasets') })

  const sources = sourcesQ.data?.items || []
  const jobs = jobsQ.data?.items || []
  const datasets = datasetsQ.data?.items || []

  return (
    <div className="space-y-5">
      <PageHeader
        title="Data Pipelines"
        description="Visual ETL flow from connected sources through schema validation, deduplication, and governed datasets."
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard label="Configured Sources" value={sources.length} comparison="Connectors active" />
        <MetricCard label="Pipeline Runs" value={jobs.length} comparison="Idempotent execution" />
        <MetricCard
          label="Succeeded Runs"
          value={jobs.filter((j) => j.status === 'COMPLETED' || j.status === 'SUCCEEDED').length}
          status="positive"
        />
        <MetricCard
          label="Failed Runs"
          value={jobs.filter((j) => j.status === 'FAILED').length}
          status={jobs.some((j) => j.status === 'FAILED') ? 'negative' : 'neutral'}
        />
      </div>

      {/* Node-Based Visual Pipeline Canvas */}
      <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-3">
        <h2 className="text-sm font-semibold">Visual Pipeline DAG</h2>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-center text-xs">
          {[
            { stage: '1. Source Nodes', detail: `${sources.length} connectors (CSV, Excel, Postgres, REST)` },
            { stage: '2. Transformation', detail: 'Type normalization, FX conversion, currency rules' },
            { stage: '3. Validation', detail: 'SHA-256 deduplication & dead-letter isolation' },
            { stage: '4. Destination', detail: 'ingested_records & governed bi_datasets' },
          ].map((node, idx) => (
            <div key={node.stage} className="relative rounded-lg border border-[#0095D4]/40 bg-[#F7F9FC] dark:bg-white/5 p-3.5">
              <p className="font-semibold text-[#0095D4]">{node.stage}</p>
              <p className="mt-1 text-[11px] text-[#718096] dark:text-slate-400">{node.detail}</p>
              {idx < 3 && (
                <span className="hidden md:block absolute -right-2.5 top-1/2 -translate-y-1/2 text-[#0095D4] font-bold">&rarr;</span>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Governed Datasets & Lineage */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Governed Datasets &amp; Quality Checks</h2>
          <Link to="/analytics-suite/bi?tab=datasets" className="text-xs font-medium text-[#0095D4] hover:underline">
            Open Dataset Registry &amp; Transforms &rarr;
          </Link>
        </div>
        <DataTable
          columns={[
            { key: 'name', label: 'Dataset' },
            { key: 'rows', label: 'Rows', align: 'right' },
            { key: 'version', label: 'Version', align: 'right' },
            { key: 'quality', label: 'Quality Score', align: 'right' },
          ]}
          rows={datasets.map((d) => ({
            name: <span className="font-semibold">{d.name}</span>,
            rows: d.row_count,
            version: <span className="font-mono">v{d.version}</span>,
            quality: <StatusIndicator status={d.quality_score >= 90 ? 'success' : 'warning'} label={`${d.quality_score}%`} />,
          }))}
          emptyTitle="No governed datasets registered yet"
          emptyDescription="Register a dataset in BI Explorer -> Datasets to track quality scores and versions."
        />
      </div>

      {/* Execution History */}
      <DataTable
        columns={[
          { key: 'id', label: 'Run ID' },
          { key: 'source', label: 'Source / File' },
          { key: 'rows', label: 'Records', align: 'right' },
          { key: 'status', label: 'Status', align: 'right' },
        ]}
        rows={jobs.map((j) => ({
          id: <span className="font-mono text-[11px]">{String(j.id).slice(0, 8)}</span>,
          source: j.source_name || j.filename || j.source_type || 'Batch Import',
          rows: j.records_processed ?? j.rows_processed ?? 0,
          status: (
            <StatusIndicator
              status={j.status === 'FAILED' ? 'failure' : j.status === 'COMPLETED' || j.status === 'SUCCEEDED' ? 'success' : 'warning'}
              label={j.status}
            />
          ),
        }))}
        emptyTitle="No pipeline executions yet"
        emptyDescription="Upload a CSV or trigger a source sync in Data sources."
      />
    </div>
  )
}
