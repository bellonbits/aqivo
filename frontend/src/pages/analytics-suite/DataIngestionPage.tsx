import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowUpTrayIcon,
  CircleStackIcon,
  ArrowPathIcon,
  MagnifyingGlassIcon,
  TrashIcon,
  BoltIcon,
} from '@heroicons/react/24/outline'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'
import { fmtDate, money } from '@/lib/format'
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

  const [file, setFile] = useState<File | null>(null)
  const [recordType, setRecordType] = useState('REVENUE')
  const [fileSchema, setFileSchema] = useState<{ filename: string; total_rows: number; columns: SchemaCol[] } | null>(null)
  const [colMapping, setColMapping] = useState<{
    amount: string
    occurred_at: string
    category: string
    description: string
  }>({ amount: '', occurred_at: '', category: '', description: '' })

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

  const connectorsQ = useQuery({ queryKey: ['ingestion-connectors'], queryFn: () => api.get<{ items: any[] }>('/ingestion/connectors') })
  const sourcesQ = useQuery({ queryKey: ['ingestion-sources'], queryFn: () => api.get<{ items: any[] }>('/ingestion/sources') })
  const jobsQ = useQuery({ queryKey: ['ingestion-jobs'], queryFn: () => api.get<{ items: any[] }>('/ingestion/jobs') })
  const recordsQ = useQuery({ queryKey: ['ingestion-records'], queryFn: () => api.get<{ items: any[] }>('/ingestion/records', { limit: 25 }) })

  const inspectFileMut = useMutation({
    mutationFn: async (selected: File) => {
      const fd = new FormData()
      fd.append('file', selected)
      return api.upload<{ filename: string; total_rows: number; columns: SchemaCol[] }>('/ingestion/discover-file-schema', fd)
    },
    onSuccess: (res) => {
      setFileSchema(res)
      const cols = res.columns || []
      const findCol = (names: string[], fallbackType?: string) => {
        const hit = cols.find((c) => names.includes(c.column.toLowerCase().replace(/[^a-z0-9]/g, '')))
        if (hit) return hit.column
        if (fallbackType) {
          const byType = cols.find((c) => c.inferred_type.toLowerCase().includes(fallbackType))
          if (byType) return byType.column
        }
        return ''
      }
      setColMapping({
        amount: findCol(['amount', 'total', 'value', 'price', 'revenue', 'sales', 'totalamount', 'netamount', 'cost', 'spend', 'salary', 'income', 'ordervalue'], 'number'),
        occurred_at: findCol(['occurredat', 'date', 'timestamp', 'createdat', 'orderdate', 'transactiondate', 'invoicedate'], 'date'),
        category: findCol(['category', 'account', 'dept', 'department', 'product', 'segment', 'channel']),
        description: findCol(['description', 'memo', 'note', 'title', 'name', 'customer', 'customername']),
      })
      toast.ok(`Detected ${res.columns.length} columns across ${res.total_rows} rows`)
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const uploadMut = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error('Select a CSV or Excel (.xlsx) file')
      const fd = new FormData()
      fd.append('file', file)
      fd.append('default_record_type', recordType)
      const cleanMap = Object.fromEntries(Object.entries(colMapping).filter(([, v]) => Boolean(v)))
      if (Object.keys(cleanMap).length > 0) {
        fd.append('mapping_json', JSON.stringify(cleanMap))
      }
      return api.upload<{
        status: string
        valid_rows: number
        duplicate_rows: number
        error_rows: number
        error_summary?: Array<{ row: number; error: string }>
      }>('/ingestion/upload', fd)
    },
    onSuccess: (res) => {
      if (res.status === 'FAILED' || (res.valid_rows === 0 && res.error_rows > 0)) {
        const firstErr = res.error_summary?.[0]?.error || 'No valid rows could be parsed'
        toast.err(`CSV import failed (${res.error_rows} errors): ${firstErr}`)
      } else {
        toast.ok(`Imported ${res.valid_rows} records (${res.duplicate_rows} duplicates skipped, ${res.error_rows} errors)`)
      }
      setFile(null)
      setFileSchema(null)
      void qc.invalidateQueries({ queryKey: ['ingestion-jobs'] })
      void qc.invalidateQueries({ queryKey: ['ingestion-records'] })
      void qc.invalidateQueries({ queryKey: ['data-jobs'] })
    },
    onError: (e: Error) => toast.err(e.message),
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

  const connectors = connectorsQ.data?.items ?? []
  const sources = sourcesQ.data?.items ?? []
  const jobs = jobsQ.data?.items ?? []
  const records = recordsQ.data?.items ?? []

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
        {/* CSV / Excel Upload + Schema Discovery */}
        <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ArrowUpTrayIcon className="size-4 text-[#0095D4]" />
              <h2 className="text-sm font-semibold text-[#172033] dark:text-white">CSV / Excel (.xlsx) Import</h2>
            </div>
            <span className="text-[11px] text-[#718096]">Max 10 MB</span>
          </div>
          <p className="text-[11px] text-[#718096]">
            Auto-mapped fields: <span className="font-mono">date, amount, currency, record_type, category, description, external_id</span>
          </p>
          <div className="grid gap-2.5 sm:grid-cols-[1fr_auto]">
            <input
              type="file"
              accept=".csv,.xlsx"
              onChange={(e) => {
                const picked = e.target.files?.[0] ?? null
                setFile(picked)
                setFileSchema(null)
                if (picked) inspectFileMut.mutate(picked)
              }}
              className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-3 py-2 text-xs"
            />
            <select
              value={recordType}
              onChange={(e) => setRecordType(e.target.value)}
              className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-3 py-2 text-xs font-medium outline-none"
            >
              <option value="REVENUE">REVENUE</option>
              <option value="EXPENSE">EXPENSE</option>
              <option value="TRANSACTION">TRANSACTION</option>
              <option value="INVOICE">INVOICE</option>
              <option value="CUSTOMER">CUSTOMER</option>
            </select>
          </div>

          {fileSchema && (
            <div className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 p-3 space-y-2.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold">Schema Preview: {fileSchema.filename}</span>
                <span className="text-[#718096]">{fileSchema.total_rows} rows</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {fileSchema.columns.map((col) => (
                  <span
                    key={col.column}
                    className="inline-flex items-center gap-1 rounded border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2 py-0.5 text-[10px]"
                  >
                    <span className="font-mono font-semibold">{col.column}</span>
                    <span className="text-[#0095D4]">{col.inferred_type}</span>
                  </span>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1 text-[11px]">
                {([
                  { key: 'amount', label: 'Amount Column' },
                  { key: 'occurred_at', label: 'Date Column' },
                  { key: 'category', label: 'Category Column' },
                  { key: 'description', label: 'Description Column' },
                ] as const).map((fieldDef) => (
                  <label key={fieldDef.key} className="space-y-0.5">
                    <span className="text-[10px] text-[#718096]">{fieldDef.label}</span>
                    <select
                      value={colMapping[fieldDef.key]}
                      onChange={(e) => setColMapping((m) => ({ ...m, [fieldDef.key]: e.target.value }))}
                      className="w-full rounded border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2 py-1 text-[11px] outline-none"
                    >
                      <option value="">Auto-detect</option>
                      {fileSchema.columns.map((col) => (
                        <option key={col.column} value={col.column}>
                          {col.column} ({col.inferred_type})
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            </div>
          )}

          <button
            type="button"
            disabled={!file || uploadMut.isPending}
            onClick={() => uploadMut.mutate()}
            className="w-full rounded-md bg-[#0095D4] hover:bg-[#007eb5] text-white py-2 text-xs font-medium disabled:opacity-50"
          >
            {uploadMut.isPending ? 'Ingesting & Deduplicating...' : 'Run File Ingestion'}
          </button>
        </div>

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
            }))}
            emptyTitle="No import jobs yet"
          />
        </div>

        <div className="space-y-2.5">
          <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Latest Ingested Records</h2>
          <DataTable
            columns={[
              { key: 'category', label: 'Category' },
              { key: 'type', label: 'Type' },
              { key: 'amount', label: 'Amount', align: 'right' },
            ]}
            rows={records.slice(0, 10).map((r) => ({
              category: <span className="font-medium">{r.category || r.description || '—'}</span>,
              type: <span className="font-mono text-[10px]">{r.record_type}</span>,
              amount: <span className="font-semibold tabular-nums">{money(Number(r.amount) || 0, r.currency)}</span>,
            }))}
            emptyTitle="No ingested records yet"
          />
        </div>
      </div>
    </div>
  )
}
