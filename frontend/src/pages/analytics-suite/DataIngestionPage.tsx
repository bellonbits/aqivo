import { type ReactNode, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  CircleStackIcon,
  ArrowPathIcon,
  MagnifyingGlassIcon,
  TrashIcon,
  BoltIcon,
} from '@heroicons/react/24/outline'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'
import { fmtDate, money } from '@/lib/format'
import { UniversalImportCard } from '@/features/data/components/UniversalImportCard'
import {
  PageHeader,
  MetricCard,
  DataTable,
  StatusIndicator,
} from '@/components/analytics/AnalyticsUI'

interface SchemaCol {
  column: string
  inferred_type: string
  non_null_count: number
  sample: string
}

export default function DataIngestionPage() {
  const qc = useQueryClient()
  const toast = useToast()

  const [srcForm, setSrcForm] = useState({
    name: '',
    connector_type: 'REST_API',
    url: '',
    dsn: '',
    query: 'SELECT occurred_at, amount, currency, category, description FROM transactions LIMIT 500',
    schedule_cron: '',
  })

  const [inspectedSchema, setInspectedSchema] = useState<{
    title: string
    columns: SchemaCol[]
  } | null>(null)
  const [recordTypeFilter, setRecordTypeFilter] = useState<string>('')
  const [recordSearch, setRecordSearch] = useState<string>('')
  const [recordSortDir, setRecordSortDir] = useState<'desc' | 'asc'>('desc')
  const [recordPage, setRecordPage] = useState<number>(0)
  const [visibleCols, setVisibleCols] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('aqivo_ingestion_visible_cols_v1')
      return saved ? (JSON.parse(saved) as string[]) : []
    } catch {
      return []
    }
  })
  const updateVisibleCols = (next: string[]) => {
    setVisibleCols(next)
    try {
      localStorage.setItem('aqivo_ingestion_visible_cols_v1', JSON.stringify(next))
    } catch {
      /* ignore */
    }
  }
  const PAGE_SIZE = 10

  const connectorsQ = useQuery({ queryKey: ['ingestion-connectors'], queryFn: () => api.get<{ items: any[] }>('/ingestion/connectors') })
  const sourcesQ = useQuery({ queryKey: ['ingestion-sources'], queryFn: () => api.get<{ items: any[] }>('/ingestion/sources') })
  const jobsQ = useQuery({ queryKey: ['ingestion-jobs'], queryFn: () => api.get<{ items: any[] }>('/ingestion/jobs') })
  const recordsQ = useQuery({
    queryKey: ['ingestion-records', recordTypeFilter, recordSearch, recordSortDir, recordPage],
    queryFn: () =>
      api.get<{ total: number; schema?: { columns: Array<{ name: string; display_name: string; data_type: string; semantic_type: string; unit?: string; currency?: string }> }; items: any[] }>('/ingestion/records', {
        limit: PAGE_SIZE,
        offset: recordPage * PAGE_SIZE,
        sort_dir: recordSortDir,
        ...(recordTypeFilter ? { record_type: recordTypeFilter } : {}),
        ...(recordSearch.trim() ? { search: recordSearch.trim() } : {}),
      }),
  })

  const createSrcMut = useMutation({
    mutationFn: () => {
      const config: Record<string, string> = {}
      if (srcForm.connector_type === 'REST_API' && srcForm.url) config.url = srcForm.url
      if (srcForm.connector_type === 'POSTGRESQL') {
        config.dsn = srcForm.dsn
        config.query = srcForm.query
      }
      if (srcForm.connector_type === 'MYSQL') {
        config.host = srcForm.url
        config.query = srcForm.query
      }
      return api.post('/ingestion/sources', {
        name: srcForm.name,
        connector_type: srcForm.connector_type,
        schedule_cron: srcForm.schedule_cron || null,
        config,
      })
    },
    onSuccess: () => {
      toast.ok('Data connector registered')
      setSrcForm((s) => ({ ...s, name: '', url: '', dsn: '', schedule_cron: '' }))
      void qc.invalidateQueries({ queryKey: ['ingestion-sources'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const testMut = useMutation({
    mutationFn: (id: string) => api.post<{ ok: boolean; message: string }>(`/ingestion/sources/${id}/test`),
    onSuccess: (res) => {
      if (res.ok) toast.ok(res.message)
      else toast.err(res.message)
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const schemaMut = useMutation({
    mutationFn: (src: any) => api.get<{ columns: SchemaCol[] }>(`/ingestion/sources/${src.id}/schema`).then((r) => ({ title: src.name, columns: r.columns })),
    onSuccess: (res) => setInspectedSchema(res),
    onError: (e: Error) => toast.err(e.message),
  })

  const syncMut = useMutation({
    mutationFn: (id: string) => api.post(`/ingestion/sources/${id}/sync`),
    onSuccess: () => {
      toast.ok('Synchronization completed')
      void qc.invalidateQueries({ queryKey: ['ingestion-sources'] })
      void qc.invalidateQueries({ queryKey: ['ingestion-jobs'] })
      void qc.invalidateQueries({ queryKey: ['ingestion-records'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const deleteMut = useMutation({
    mutationFn: (id: string) => api.del(`/ingestion/sources/${id}`),
    onSuccess: () => {
      toast.ok('Connector removed')
      void qc.invalidateQueries({ queryKey: ['ingestion-sources'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const deleteJobMut = useMutation({
    mutationFn: (id: string) => api.del<{ deleted_records: number }>(`/ingestion/jobs/${id}?delete_records=true`),
    onSuccess: (res) => {
      toast.ok(`Removed import job${res?.deleted_records ? ` and ${res.deleted_records} records` : ''}`)
      void qc.invalidateQueries({ queryKey: ['ingestion-jobs'] })
      void qc.invalidateQueries({ queryKey: ['ingestion-records'] })
      void qc.invalidateQueries({ queryKey: ['data-jobs'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const deleteRecordMut = useMutation({
    mutationFn: (id: string) => api.del(`/ingestion/records/${id}`),
    onSuccess: () => {
      toast.ok('Record deleted')
      void qc.invalidateQueries({ queryKey: ['ingestion-records'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const clearRecordsMut = useMutation({
    mutationFn: (recType: string) =>
      api.del<{ deleted: number }>(`/ingestion/records${recType ? `?record_type=${encodeURIComponent(recType)}` : ''}`),
    onSuccess: (res) => {
      toast.ok(`Cleared ${res?.deleted ?? 0} ingested record(s)`)
      void qc.invalidateQueries({ queryKey: ['ingestion-records'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const connectors = connectorsQ.data?.items ?? []
  const sources = sourcesQ.data?.items ?? []
  const jobs = jobsQ.data?.items ?? []
  const records = recordsQ.data?.items ?? []
  const totalRecords = recordsQ.data?.total ?? records.length
  const schemaCols = recordsQ.data?.schema?.columns ?? []
  const schemaByName = new Map(schemaCols.map((c) => [c.name, c]))

  const availableRecordTypes = Array.from(new Set(records.map((r) => String(r.record_type || '')).filter(Boolean)))
  const FINANCIAL_TYPES = new Set(['REVENUE', 'EXPENSE', 'TRANSACTION', 'INVOICE', 'PAYMENT'])
  const allPayloadKeys = Array.from(
    new Set([
      ...schemaCols.map((c) => c.name),
      ...records.flatMap((r) => Object.keys((r.normalized_payload as Record<string, unknown>) || {})),
    ])
  ).filter(
    (k) => !['record_type', 'dataset_domain', 'source', 'raw_row', '_primary_measure', 'occurred_at', 'category', 'description', 'currency', 'amount'].includes(k)
  )
  const preferredOrder = [
    'order_id', 'order_date', 'customer_id', 'customer_segment', 'region', 'product', 'category',
    'quantity', 'unit_price_kes', 'discount_pct', 'gross_sales', 'gross_sales_kes', 'discount_kes',
    'net_order_value', 'recognized_revenue', 'unit_cost_kes', 'total_cost_kes', 'gross_profit',
    'sales_channel', 'payment_method', 'order_status',
  ]
  const sortedPayloadKeys = [
    ...preferredOrder.filter((k) => allPayloadKeys.includes(k)),
    ...allPayloadKeys.filter((k) => !preferredOrder.includes(k)),
  ]
  const defaultSelected = sortedPayloadKeys.slice(0, 10)
  const activeOrderedCols = visibleCols.length > 0
    ? visibleCols.filter((k) => sortedPayloadKeys.includes(k))
    : defaultSelected
  const payloadKeys = activeOrderedCols.length > 0 ? activeOrderedCols : sortedPayloadKeys
  const useAdaptivePayloadColumns =
    payloadKeys.length > 0 &&
    (records.some((r) => !FINANCIAL_TYPES.has(String(r.record_type || '').toUpperCase())) ||
      records.some((r) => Object.keys((r.normalized_payload as Record<string, unknown>) || {}).some((k) => !['record_type', 'dataset_domain', 'currency', 'occurred_at', 'category', 'description', 'amount'].includes(k))))

  const formatCellBySchema = (colKey: string, val: unknown, rowCurrency?: string): ReactNode => {
    if (val === undefined || val === null || val === '') return '—'
    const meta = schemaByName.get(colKey)
    const dt = meta?.data_type || ''
    const rawStr = String(val)
    if (dt === 'currency' || meta?.currency) {
      const n = Number(String(val).replace(/,/g, ''))
      if (!Number.isNaN(n)) return <span className="tabular-nums font-medium">{money(n, meta?.currency || rowCurrency || 'KES')}</span>
    }
    if (dt === 'percentage' || meta?.unit === '%') {
      const n = Number(String(val).replace(/%/g, '').trim())
      if (!Number.isNaN(n)) return <span className="tabular-nums">{n}%</span>
    }
    if (meta?.unit === 'units') {
      return <span className="tabular-nums">{rawStr} units</span>
    }
    if (dt === 'date' || dt === 'datetime') {
      const d = new Date(rawStr)
      if (!Number.isNaN(d.getTime())) return <span>{fmtDate(rawStr)}</span>
    }
    if (dt === 'boolean') {
      return <span>{val === true || rawStr.toLowerCase() === 'true' ? 'Yes' : 'No'}</span>
    }
    if (dt === 'url' && /^https?:\/\//i.test(rawStr)) {
      return (
        <a href={rawStr} target="_blank" rel="noreferrer" className="text-[#0095D4] hover:underline truncate max-w-[160px] inline-block">
          {rawStr}
        </a>
      )
    }
    return <span className="truncate max-w-[160px] inline-block">{rawStr}</span>
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Data Connectivity & Ingestion"
        description="Connect databases, REST APIs, and CSV/Excel files with automated schema discovery, deduplication, and job monitoring."
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard label="Connector Types" value={connectors.length || 5} comparison="CSV, Excel, Postgres, MySQL, REST" />
        <MetricCard label="Configured Sources" value={sources.length} comparison={`${sources.filter((s) => s.status === 'ACTIVE').length} active`} />
        <MetricCard label="Import Jobs" value={jobs.length} comparison={`${jobs.filter((j) => j.status === 'FAILED').length} failed`} />
        <MetricCard label="Ingested Records" value={records.length} comparison="Latest batch preview" status="positive" />
      </div>

      {/* Connector Marketplace Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {(connectors.length
          ? connectors
          : [
              { connector_type: 'CSV', display_name: 'CSV File Import' },
              { connector_type: 'EXCEL', display_name: 'Excel (.xlsx) Import' },
              { connector_type: 'REST_API', display_name: 'REST API Integration' },
              { connector_type: 'POSTGRESQL', display_name: 'PostgreSQL Connection' },
              { connector_type: 'MYSQL', display_name: 'MySQL Connection' },
            ]
        ).map((c) => {
          const selected = srcForm.connector_type === c.connector_type
          return (
            <button
              key={c.connector_type}
              type="button"
              onClick={() => {
                if (c.connector_type !== 'CSV' && c.connector_type !== 'EXCEL') {
                  setSrcForm((s) => ({ ...s, connector_type: c.connector_type }))
                }
              }}
              className={`text-left rounded-lg border p-3.5 transition-colors ${
                selected
                  ? 'border-[#0095D4] bg-[#00BFFF]/5 dark:bg-[#00BFFF]/10'
                  : 'border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] hover:border-[#0095D4]/50'
              }`}
            >
              <div className="flex items-center justify-between">
                <CircleStackIcon className="size-4 text-[#0095D4]" />
                <span className="font-mono text-[10px] font-semibold text-[#718096]">{c.connector_type}</span>
              </div>
              <p className="mt-2 text-xs font-semibold text-[#172033] dark:text-white">{c.display_name}</p>
            </button>
          )
        })}
      </div>

      {/* Upload + Guided Connector Form */}
      <div className="grid gap-5 lg:grid-cols-2">
        <UniversalImportCard />

        {/* Guided External Connector Setup */}
        <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3">
          <div className="flex items-center gap-2">
            <CircleStackIcon className="size-4 text-[#0095D4]" />
            <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Configure External Connector</h2>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              createSrcMut.mutate()
            }}
            className="space-y-2.5"
          >
            <div className="grid grid-cols-2 gap-2.5">
              <input
                required
                placeholder="Connection name (e.g. ERP Prod)"
                value={srcForm.name}
                onChange={(e) => setSrcForm({ ...srcForm, name: e.target.value })}
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-3 py-2 text-xs outline-none focus:border-[#0095D4]"
              />
              <select
                value={srcForm.connector_type}
                onChange={(e) => setSrcForm({ ...srcForm, connector_type: e.target.value })}
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-3 py-2 text-xs font-medium outline-none"
              >
                <option value="REST_API">REST API</option>
                <option value="POSTGRESQL">PostgreSQL</option>
                <option value="MYSQL">MySQL</option>
              </select>
            </div>

            {srcForm.connector_type === 'REST_API' && (
              <input
                required
                placeholder="Endpoint URL (https://api.example.com/transactions)"
                value={srcForm.url}
                onChange={(e) => setSrcForm({ ...srcForm, url: e.target.value })}
                className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-3 py-2 text-xs outline-none focus:border-[#0095D4]"
              />
            )}

            {srcForm.connector_type === 'POSTGRESQL' && (
              <>
                <input
                  required
                  type="password"
                  placeholder="PostgreSQL DSN (postgresql://user:pass@host:5432/db)"
                  value={srcForm.dsn}
                  onChange={(e) => setSrcForm({ ...srcForm, dsn: e.target.value })}
                  className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-3 py-2 text-xs outline-none focus:border-[#0095D4]"
                />
                <input
                  required
                  placeholder="Read-only SELECT query"
                  value={srcForm.query}
                  onChange={(e) => setSrcForm({ ...srcForm, query: e.target.value })}
                  className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-3 py-2 text-xs font-mono outline-none focus:border-[#0095D4]"
                />
              </>
            )}

            {srcForm.connector_type === 'MYSQL' && (
              <>
                <input
                  required
                  placeholder="MySQL Host"
                  value={srcForm.url}
                  onChange={(e) => setSrcForm({ ...srcForm, url: e.target.value })}
                  className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-3 py-2 text-xs outline-none focus:border-[#0095D4]"
                />
                <input
                  required
                  placeholder="Read-only SELECT query"
                  value={srcForm.query}
                  onChange={(e) => setSrcForm({ ...srcForm, query: e.target.value })}
                  className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-3 py-2 text-xs font-mono outline-none focus:border-[#0095D4]"
                />
              </>
            )}

            <input
              placeholder="Optional sync cron (e.g. 0 */6 * * *)"
              value={srcForm.schedule_cron}
              onChange={(e) => setSrcForm({ ...srcForm, schedule_cron: e.target.value })}
              className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-3 py-2 text-xs outline-none"
            />

            <button
              type="submit"
              disabled={createSrcMut.isPending}
              className="w-full rounded-md bg-[#172033] dark:bg-white text-white dark:text-[#172033] py-2 text-xs font-medium"
            >
              Save Connector (Vault Encrypted)
            </button>
          </form>
        </div>
      </div>

      {/* Schema Discovery Panel */}
      {inspectedSchema && (
        <div className="rounded-lg border border-[#0095D4]/40 bg-white dark:bg-[#101A2B] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Discovered Schema — {inspectedSchema.title}</h2>
            <button
              type="button"
              onClick={() => setInspectedSchema(null)}
              className="text-xs text-[#718096] hover:text-[#172033] dark:hover:text-white"
            >
              Close
            </button>
          </div>
          <DataTable
            columns={[
              { key: 'column', label: 'Column' },
              { key: 'type', label: 'Inferred Type' },
              { key: 'non_null', label: 'Non-Null Sampled', align: 'right' },
              { key: 'sample', label: 'Sample Value' },
            ]}
            rows={inspectedSchema.columns.map((c) => ({
              column: <span className="font-mono font-semibold">{c.column}</span>,
              type: <StatusIndicator status="neutral" label={c.inferred_type} />,
              non_null: c.non_null_count,
              sample: <span className="text-[#718096] font-mono text-[11px]">{c.sample || '—'}</span>,
            }))}
          />
        </div>
      )}

      {/* Configured Sources */}
      <div className="space-y-2.5">
        <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Configured Data Sources</h2>
        <DataTable
          columns={[
            { key: 'name', label: 'Source' },
            { key: 'type', label: 'Connector' },
            { key: 'synced', label: 'Last Sync' },
            { key: 'status', label: 'Status' },
            { key: 'actions', label: 'Actions', align: 'right' },
          ]}
          rows={sources.map((s) => ({
            name: <span className="font-medium">{s.name}</span>,
            type: <span className="font-mono text-[11px]">{s.connector_type}</span>,
            synced: <span className="text-[11px] text-[#718096]">{s.last_synced_at ? fmtDate(s.last_synced_at) : 'Never'}</span>,
            status: (
              <StatusIndicator
                status={s.status === 'ACTIVE' ? 'success' : s.status === 'ERROR' ? 'failure' : 'warning'}
                label={s.status}
              />
            ),
            actions: (
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => testMut.mutate(s.id)}
                  className="inline-flex items-center gap-1 rounded border border-[#E7ECF2] dark:border-white/10 px-2 py-1 text-[11px] hover:bg-[#F7F9FC] dark:hover:bg-white/5"
                >
                  <BoltIcon className="size-3 text-[#0095D4]" />
                  Test
                </button>
                <button
                  type="button"
                  onClick={() => schemaMut.mutate(s)}
                  className="inline-flex items-center gap-1 rounded border border-[#E7ECF2] dark:border-white/10 px-2 py-1 text-[11px] hover:bg-[#F7F9FC] dark:hover:bg-white/5"
                >
                  <MagnifyingGlassIcon className="size-3 text-[#0095D4]" />
                  Schema
                </button>
                <button
                  type="button"
                  onClick={() => syncMut.mutate(s.id)}
                  className="inline-flex items-center gap-1 rounded bg-[#0095D4] text-white px-2.5 py-1 text-[11px] font-medium"
                >
                  <ArrowPathIcon className="size-3" />
                  Sync
                </button>
                <button
                  type="button"
                  onClick={() => deleteMut.mutate(s.id)}
                  aria-label="Delete source"
                  className="rounded border border-[#E7ECF2] dark:border-white/10 p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                >
                  <TrashIcon className="size-3" />
                </button>
              </div>
            ),
          }))}
          emptyTitle="No external data sources configured"
          emptyDescription="Select a connector card above to register a PostgreSQL, MySQL, or REST API source."
        />
      </div>

      {/* Job Monitoring + Records Preview */}
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-2.5">
          <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Ingestion Job Monitoring</h2>
          <DataTable
            columns={[
              { key: 'job', label: 'Source / File' },
              { key: 'counts', label: 'Valid / Dup / Err', align: 'right' },
              { key: 'status', label: 'Status', align: 'right' },
              { key: 'actions', label: '', align: 'right' },
            ]}
            rows={jobs.slice(0, 10).map((j) => ({
              job: (
                <div>
                  <p className="font-medium">{j.filename || j.connector_type}</p>
                  <p className="text-[10px] text-[#718096]">{j.started_at ? fmtDate(j.started_at) : '—'}</p>
                </div>
              ),
              counts: (
                <span className="font-mono text-[11px]">
                  {j.valid_rows} / {j.duplicate_rows} / {j.error_rows}
                </span>
              ),
              status: (
                <StatusIndicator
                  status={j.status === 'FAILED' ? 'failure' : j.status === 'COMPLETED' ? 'success' : 'warning'}
                  label={j.status}
                />
              ),
              actions: (
                <button
                  type="button"
                  title="Delete job & its records"
                  disabled={deleteJobMut.isPending}
                  onClick={() => {
                    if (
                      j.valid_rows === 0 ||
                      window.confirm(`Delete import job "${j.filename || j.connector_type}" and its ${j.valid_rows} ingested records?`)
                    ) {
                      deleteJobMut.mutate(j.id)
                    }
                  }}
                  className="text-[#718096] hover:text-rose-600 disabled:opacity-40"
                >
                  <TrashIcon className="size-3.5" />
                </button>
              ),
            }))}
            emptyTitle="No import jobs yet"
          />
        </div>

        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[#172033] dark:text-white">
              Latest Ingested Records <span className="text-xs font-normal text-[#718096]">({totalRecords})</span>
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={recordSearch}
                onChange={(e) => {
                  setRecordSearch(e.target.value)
                  setRecordPage(0)
                }}
                placeholder="Search ID, category..."
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2 py-1 text-[11px] outline-none w-36"
              />
              {(availableRecordTypes.length > 0 || recordTypeFilter) && (
                <select
                  value={recordTypeFilter}
                  onChange={(e) => {
                    setRecordTypeFilter(e.target.value)
                    setRecordPage(0)
                  }}
                  className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2 py-1 text-[11px] outline-none"
                >
                  <option value="">All Types</option>
                  {availableRecordTypes.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              )}
              <button
                type="button"
                onClick={() => setRecordSortDir((d) => (d === 'desc' ? 'asc' : 'desc'))}
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2 py-1 text-[11px]"
              >
                Sort: {recordSortDir === 'desc' ? 'Newest' : 'Oldest'}
              </button>
              {records.length > 0 && (
                <button
                  type="button"
                  disabled={clearRecordsMut.isPending}
                  onClick={() => {
                    const label = recordTypeFilter ? `${recordTypeFilter} records` : 'ALL ingested records'
                    if (window.confirm(`Delete ${label}? This cannot be undone.`)) {
                      clearRecordsMut.mutate(recordTypeFilter)
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 px-2 py-1 text-[11px] font-medium text-rose-600 dark:text-rose-300 hover:bg-rose-100 disabled:opacity-50"
                >
                  <TrashIcon className="size-3" />
                  Clear{recordTypeFilter ? ` ${recordTypeFilter}` : ''}
                </button>
              )}
            </div>
          </div>
          {sortedPayloadKeys.length > 0 && (
            <div className="flex flex-wrap items-center gap-1 text-[10px]">
              <span className="text-[#718096] mr-1">Columns ({payloadKeys.length}/{sortedPayloadKeys.length}):</span>
              <button
                type="button"
                onClick={() => updateVisibleCols(sortedPayloadKeys)}
                className="rounded px-1.5 py-0.5 border border-[#0095D4]/40 text-[#0095D4] font-medium"
              >
                Show All
              </button>
              <button
                type="button"
                onClick={() => updateVisibleCols([])}
                className="rounded px-1.5 py-0.5 border border-[#E7ECF2] dark:border-white/10 text-[#718096]"
              >
                Reset
              </button>
              {sortedPayloadKeys.map((k) => {
                const active = payloadKeys.includes(k)
                const label = schemaByName.get(k)?.display_name || k
                return (
                  <button
                    key={k}
                    type="button"
                    title={k}
                    onClick={() => {
                      const base = activeOrderedCols
                      updateVisibleCols(base.includes(k) ? base.filter((x) => x !== k) : [...base, k])
                    }}
                    className={`rounded px-1.5 py-0.5 border ${
                      active
                        ? 'border-[#0095D4]/40 bg-[#0095D4]/10 text-[#0095D4]'
                        : 'border-[#E7ECF2] dark:border-white/10 text-[#718096]'
                    }`}
                  >
                    {label}
                  </button>
                )
              })}
            </div>
          )}
          <div className="overflow-x-auto">
            <DataTable
              columns={
                useAdaptivePayloadColumns
                  ? [
                      ...payloadKeys.map((k) => ({ key: k, label: schemaByName.get(k)?.display_name || k.replace(/_/g, ' ') })),
                      { key: 'type', label: 'Type' },
                      { key: 'actions', label: '', align: 'right' as const },
                    ]
                  : [
                      { key: 'category', label: 'Category' },
                      { key: 'type', label: 'Type' },
                      { key: 'amount', label: 'Amount', align: 'right' as const },
                      { key: 'actions', label: '', align: 'right' as const },
                    ]
              }
              rows={records.map((r) => {
                const payload = (r.normalized_payload as Record<string, unknown>) || {}
                const rawPayload = (r.raw_payload as Record<string, unknown>) || {}
                const deleteBtn = (
                  <button
                    type="button"
                    title="Delete record"
                    disabled={deleteRecordMut.isPending}
                    onClick={() => deleteRecordMut.mutate(r.id)}
                    className="text-[#718096] hover:text-rose-600 disabled:opacity-40"
                  >
                    <TrashIcon className="size-3.5" />
                  </button>
                )
                if (useAdaptivePayloadColumns) {
                  const row: Record<string, ReactNode> = {
                    type: <span className="font-mono text-[10px]">{r.record_type}</span>,
                    actions: deleteBtn,
                  }
                  for (const k of payloadKeys) {
                    const val = payload[k]
                    const rawVal = rawPayload[k]
                    row[k] = (
                      <span title={rawVal !== undefined ? `Raw: ${String(rawVal)}` : undefined} className="text-xs whitespace-nowrap">
                        {formatCellBySchema(k, val, r.currency)}
                      </span>
                    )
                  }
                  return row
                }
                return {
                  category: <span className="font-medium">{r.category || r.description || '—'}</span>,
                  type: <span className="font-mono text-[10px]">{r.record_type}</span>,
                  amount: (
                    <span className="font-semibold tabular-nums">
                      {r.amount !== null && r.amount !== undefined ? money(Number(r.amount), r.currency) : 'Unmapped'}
                    </span>
                  ),
                  actions: deleteBtn,
                }
              })}
              emptyTitle="No ingested records yet"
            />
          </div>
          {totalRecords > PAGE_SIZE && (
            <div className="flex items-center justify-between text-[11px] text-[#718096]">
              <span>
                Showing {recordPage * PAGE_SIZE + 1}–{Math.min((recordPage + 1) * PAGE_SIZE, totalRecords)} of {totalRecords}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={recordPage === 0}
                  onClick={() => setRecordPage((p) => Math.max(0, p - 1))}
                  className="rounded border border-[#E7ECF2] dark:border-white/10 px-2 py-0.5 disabled:opacity-40"
                >
                  Prev
                </button>
                <button
                  type="button"
                  disabled={(recordPage + 1) * PAGE_SIZE >= totalRecords}
                  onClick={() => setRecordPage((p) => p + 1)}
                  className="rounded border border-[#E7ECF2] dark:border-white/10 px-2 py-0.5 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
