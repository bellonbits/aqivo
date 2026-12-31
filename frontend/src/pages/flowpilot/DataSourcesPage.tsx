import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Activity, Clock, Database, Plus, RefreshCw, Search } from 'lucide-react'
import { api } from '@/lib/api'
import { DataSourceDetailDrawer } from '@/components/flowpilot/DataSourceDetailDrawer'
import { AddDataSourceWizard } from '@/components/flowpilot/AddDataSourceWizard'

export function DataSourcesPage() {
  const [tab, setTab] = useState<'inventory' | 'jobs' | 'freshness'>('inventory')
  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState('ALL')
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [wizardOpen, setWizardOpen] = useState(false)

  const listQ = useQuery({
    queryKey: ['ds-list', search, typeFilter, statusFilter],
    queryFn: () => {
      const p = new URLSearchParams({ search, connector_type: typeFilter, status: statusFilter })
      return api.get<{ summary: any; items: any[] }>(`/data-sources?${p.toString()}`)
    },
  })

  const jobsQ = useQuery({
    queryKey: ['ds-jobs'],
    queryFn: () => api.get<{ items: any[] }>('/data-sources/jobs/all'),
  })

  const s = listQ.data?.summary || {}
  const sources = listQ.data?.items || []
  const jobs = jobsQ.data?.items || []

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#172033] dark:text-white">Data Sources</h1>
          <p className="text-xs text-[#718096] dark:text-slate-400">
            Manage the business data origins, schemas, freshness, and ingestion pipelines powering your workflows.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => setTab('jobs')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] px-3 py-1.5 font-medium"
          >
            <Activity className="size-3.5" /> Ingestion Activity
          </button>
          <button
            type="button"
            onClick={() => {
              void listQ.refetch()
              void jobsQ.refetch()
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] px-3 py-1.5 font-medium"
          >
            <RefreshCw className={`size-3.5 ${listQ.isFetching ? 'animate-spin' : ''}`} /> Refresh
          </button>
          <button
            type="button"
            onClick={() => setWizardOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0095D4] text-white px-3.5 py-1.5 font-semibold hover:bg-[#007fb5]"
          >
            <Plus className="size-3.5" /> Add Data Source
          </button>
        </div>
      </div>

      {/* Summary Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
        {[
          { label: 'Total Data Sources', value: s.total_sources ?? 0 },
          { label: 'Active Sources', value: s.active_sources ?? 0 },
          { label: 'Sync Failures', value: s.sync_failures ?? 0, warn: (s.sync_failures ?? 0) > 0 },
          { label: 'Requires Attention', value: s.requires_attention ?? 0, warn: (s.requires_attention ?? 0) > 0 },
          { label: 'Records Ingested', value: Number(s.total_records_ingested ?? 0).toLocaleString() },
          {
            label: 'Last Successful Sync',
            value: s.last_successful_sync ? new Date(s.last_successful_sync).toLocaleDateString() : 'Never',
          },
        ].map((k) => (
          <div key={k.label} className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] p-3.5">
            <p className="text-[11px] text-[#718096]">{k.label}</p>
            <p className={`mt-1 text-lg font-semibold ${k.warn ? 'text-rose-600' : 'text-[#172033] dark:text-white'}`}>
              {k.value}
            </p>
          </div>
        ))}
      </div>

      {/* Tabs & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E7ECF2] dark:border-white/10 pb-3 text-xs">
        <div className="flex items-center gap-2">
          {(
            [
              ['inventory', `Data Sources (${sources.length})`],
              ['jobs', `Ingestion Activity (${jobs.length})`],
              ['freshness', 'Freshness Monitoring'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={`rounded-lg px-3 py-1.5 font-semibold ${
                tab === k ? 'bg-[#0095D4] text-white' : 'text-[#718096] hover:text-[#172033] dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 'inventory' && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="size-3.5 text-[#718096] absolute left-2.5 top-2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search sources..."
                className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] pl-8 pr-3 py-1.5 w-48"
              />
            </div>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] px-2.5 py-1.5"
            >
              <option value="ALL">All Types</option>
              <option value="REST_API">REST API</option>
              <option value="CSV">CSV</option>
              <option value="EXCEL">Excel</option>
              <option value="S3">S3 Storage</option>
              <option value="GMAIL">Gmail</option>
              <option value="SHOPIFY">Shopify</option>
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] px-2.5 py-1.5"
            >
              <option value="ALL">All Statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="PAUSED">Paused</option>
              <option value="ERROR">Failed</option>
            </select>
          </div>
        )}
      </div>

      {/* Tab 1: Inventory Table */}
      {tab === 'inventory' && (
        <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] overflow-x-auto text-xs">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-[#E7ECF2] dark:border-white/10 text-[11px] text-[#718096]">
                <th className="py-2.5 px-4">Source Name</th>
                <th className="py-2.5 px-3">Type</th>
                <th className="py-2.5 px-3">Connector</th>
                <th className="py-2.5 px-3">Records</th>
                <th className="py-2.5 px-3">Strategy</th>
                <th className="py-2.5 px-3">Freshness</th>
                <th className="py-2.5 px-3">Last Sync</th>
                <th className="py-2.5 px-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E7ECF2] dark:divide-white/5">
              {sources.map((src) => (
                <tr
                  key={src.id}
                  onClick={() => setSelectedId(src.id)}
                  className="cursor-pointer hover:bg-slate-50 dark:hover:bg-white/5 transition"
                >
                  <td className="py-2.5 px-4 font-semibold text-[#172033] dark:text-white flex items-center gap-2">
                    <Database className="size-3.5 text-[#0095D4]" /> {src.name}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[11px]">{src.connector_type}</td>
                  <td className="py-2.5 px-3 text-[#718096]">{src.connector_name || 'Direct'}</td>
                  <td className="py-2.5 px-3 font-mono">{src.record_count}</td>
                  <td className="py-2.5 px-3">{src.sync_strategy}</td>
                  <td className="py-2.5 px-3">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        src.freshness === 'FRESH'
                          ? 'bg-emerald-500/15 text-emerald-600'
                          : src.freshness === 'STALE'
                          ? 'bg-rose-500/15 text-rose-600'
                          : 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300'
                      }`}
                    >
                      {src.freshness}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-[#718096]">
                    {src.last_synced_at ? new Date(src.last_synced_at).toLocaleString() : 'Never'}
                  </td>
                  <td className="py-2.5 px-3">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        src.status === 'ACTIVE'
                          ? 'bg-emerald-500/15 text-emerald-600'
                          : src.status === 'ERROR'
                          ? 'bg-rose-500/15 text-rose-600'
                          : 'bg-amber-500/15 text-amber-600'
                      }`}
                    >
                      {src.status}
                    </span>
                  </td>
                </tr>
              ))}
              {sources.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-[#718096]">
                    No data sources registered yet. Click &ldquo;Add Data Source&rdquo; to register one.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Tab 2: Ingestion Activity */}
      {tab === 'jobs' && (
        <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] overflow-x-auto text-xs">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-[#E7ECF2] dark:border-white/10 text-[11px] text-[#718096]">
                <th className="py-2.5 px-4">Job ID</th>
                <th className="py-2.5 px-3">Source</th>
                <th className="py-2.5 px-3">Type</th>
                <th className="py-2.5 px-3">Processed</th>
                <th className="py-2.5 px-3">Valid / Dup / Err</th>
                <th className="py-2.5 px-3">Started</th>
                <th className="py-2.5 px-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E7ECF2] dark:divide-white/5">
              {jobs.map((j) => (
                <tr key={j.id}>
                  <td className="py-2.5 px-4 font-mono font-semibold text-[#0095D4]">{j.job_code}</td>
                  <td className="py-2.5 px-3 font-medium">{j.source_name}</td>
                  <td className="py-2.5 px-3 font-mono text-[11px]">{j.connector_type}</td>
                  <td className="py-2.5 px-3">{j.total_rows}</td>
                  <td className="py-2.5 px-3">
                    {j.valid_rows} / {j.duplicate_rows} / {j.error_rows}
                  </td>
                  <td className="py-2.5 px-3 text-[#718096]">
                    {j.started_at ? new Date(j.started_at).toLocaleString() : '—'}
                  </td>
                  <td className="py-2.5 px-3">
                    <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-600">
                      {j.status}
                    </span>
                  </td>
                </tr>
              ))}
              {jobs.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-[#718096]">
                    No ingestion jobs recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Tab 3: Freshness Monitoring */}
      {tab === 'freshness' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          {sources.map((src) => (
            <div
              key={src.id}
              onClick={() => setSelectedId(src.id)}
              className="cursor-pointer rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] p-4 space-y-2"
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#172033] dark:text-white">{src.name}</span>
                <span className="rounded-full bg-slate-100 dark:bg-white/10 px-2 py-0.5 text-[10px] font-semibold">
                  {src.freshness}
                </span>
              </div>
              <p className="text-[#718096] flex items-center gap-1.5">
                <Clock className="size-3.5" /> Expected every {src.expected_freshness_hours}h · Last sync:{' '}
                {src.last_synced_at ? new Date(src.last_synced_at).toLocaleString() : 'Never'}
              </p>
            </div>
          ))}
          {sources.length === 0 && (
            <p className="col-span-full py-10 text-center text-[#718096]">No data sources to monitor.</p>
          )}
        </div>
      )}

      <DataSourceDetailDrawer sourceId={selectedId} onClose={() => setSelectedId(null)} />
      {wizardOpen && <AddDataSourceWizard onClose={() => setWizardOpen(false)} />}
    </div>
  )
}

export default DataSourcesPage
