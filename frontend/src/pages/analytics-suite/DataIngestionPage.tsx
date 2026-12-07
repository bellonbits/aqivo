import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowUpTrayIcon,
  CircleStackIcon,
  ArrowPathIcon,
  ExclamationTriangleIcon,
  CheckCircleIcon,
} from '@heroicons/react/24/outline'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'
import { fmtDate, money } from '@/lib/format'

export default function DataIngestionPage() {
  const qc = useQueryClient()
  const toast = useToast()

  const [file, setFile] = useState<File | null>(null)
  const [recordType, setRecordType] = useState('REVENUE')
  const [srcForm, setSrcForm] = useState({ name: '', connector_type: 'REST_API', url: '' })

  const connectorsQ = useQuery({ queryKey: ['ingestion-connectors'], queryFn: () => api.get<{ items: any[] }>('/ingestion/connectors') })
  const sourcesQ = useQuery({ queryKey: ['ingestion-sources'], queryFn: () => api.get<{ items: any[] }>('/ingestion/sources') })
  const jobsQ = useQuery({ queryKey: ['ingestion-jobs'], queryFn: () => api.get<{ items: any[] }>('/ingestion/jobs') })
  const recordsQ = useQuery({ queryKey: ['ingestion-records'], queryFn: () => api.get<{ items: any[] }>('/ingestion/records', { limit: 25 }) })

  const uploadMut = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error('Select a CSV or Excel (.xlsx) file')
      const fd = new FormData()
      fd.append('file', file)
      fd.append('default_record_type', recordType)
      return api.upload<{ valid_rows: number; duplicate_rows: number; error_rows: number }>('/ingestion/upload', fd)
    },
    onSuccess: (res) => {
      toast.ok(`Imported ${res.valid_rows} records (${res.duplicate_rows} duplicates skipped, ${res.error_rows} errors)`)
      setFile(null)
      void qc.invalidateQueries({ queryKey: ['ingestion-jobs'] })
      void qc.invalidateQueries({ queryKey: ['ingestion-records'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const createSrcMut = useMutation({
    mutationFn: () =>
      api.post('/ingestion/sources', {
        name: srcForm.name,
        connector_type: srcForm.connector_type,
        config: srcForm.url ? { url: srcForm.url } : {},
      }),
    onSuccess: () => {
      toast.ok('Data connector registered')
      setSrcForm({ name: '', connector_type: 'REST_API', url: '' })
      void qc.invalidateQueries({ queryKey: ['ingestion-sources'] })
    },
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

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Data Integration &amp; ETL Engine</h1>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
          Import CSV/Excel datasets, configure connectors, detect duplicates, and monitor synchronization health.
        </p>
      </div>

      {/* Upload + New Connector */}
      <div className="grid gap-5 lg:grid-cols-2">
        {/* CSV / Excel Upload */}
        <div className="rounded-[24px] bg-white dark:bg-[#0e1629] border border-slate-200/70 dark:border-white/10 p-6 space-y-4">
          <div className="flex items-center gap-2">
            <ArrowUpTrayIcon className="size-5 text-[#0a74cc]" />
            <h2 className="text-base font-bold">CSV / Excel (.xlsx) Import</h2>
          </div>
          <p className="text-xs text-slate-500">
            Columns auto-mapped: <span className="font-mono">date, amount, currency, record_type, category, description, external_id</span>.
          </p>
          <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
            <input
              type="file"
              accept=".csv,.xlsx"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="rounded-xl bg-[#f4f5f7] dark:bg-white/5 px-3 py-2 text-xs"
            />
            <select
              value={recordType}
              onChange={(e) => setRecordType(e.target.value)}
              className="rounded-xl bg-[#f4f5f7] dark:bg-white/5 px-3 py-2 text-xs font-semibold outline-none"
            >
              <option value="REVENUE">Default: REVENUE</option>
              <option value="EXPENSE">Default: EXPENSE</option>
              <option value="INVOICE">Default: INVOICE</option>
              <option value="TRANSACTION">Default: TRANSACTION</option>
            </select>
          </div>
          <button
            type="button"
            disabled={!file || uploadMut.isPending}
            onClick={() => uploadMut.mutate()}
            className="inline-flex items-center gap-2 rounded-full bg-[#111315] dark:bg-[#0a74cc] px-5 py-2.5 text-xs font-bold text-white disabled:opacity-40 cursor-pointer"
          >
            <ArrowUpTrayIcon className="size-4" />
            <span>{uploadMut.isPending ? 'Processing ETL...' : 'Run Import Pipeline'}</span>
          </button>
        </div>

        {/* Register Extensible Connector */}
        <div className="rounded-[24px] bg-white dark:bg-[#0e1629] border border-slate-200/70 dark:border-white/10 p-6 space-y-4">
          <div className="flex items-center gap-2">
            <CircleStackIcon className="size-5 text-[#0a74cc]" />
            <h2 className="text-base font-bold">Extensible Data Connectors</h2>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              createSrcMut.mutate()
            }}
            className="grid gap-2.5 sm:grid-cols-2"
          >
            <input
              required
              placeholder="Connector name (e.g. ERP API)"
              value={srcForm.name}
              onChange={(e) => setSrcForm({ ...srcForm, name: e.target.value })}
              className="rounded-xl bg-[#f4f5f7] dark:bg-white/5 px-3 py-2 text-xs outline-none"
            />
            <select
              value={srcForm.connector_type}
              onChange={(e) => setSrcForm({ ...srcForm, connector_type: e.target.value })}
              className="rounded-xl bg-[#f4f5f7] dark:bg-white/5 px-3 py-2 text-xs font-semibold outline-none"
            >
              {(connectorsQ.data?.items ?? []).map((c) => (
                <option key={c.connector_type} value={c.connector_type}>
                  {c.display_name}
                </option>
              ))}
            </select>
            <input
              placeholder="Endpoint URL (for REST_API)"
              value={srcForm.url}
              onChange={(e) => setSrcForm({ ...srcForm, url: e.target.value })}
              className="sm:col-span-2 rounded-xl bg-[#f4f5f7] dark:bg-white/5 px-3 py-2 text-xs outline-none"
            />
            <button
              type="submit"
              className="sm:col-span-2 rounded-full bg-[#0a74cc] px-5 py-2.5 text-xs font-bold text-white cursor-pointer"
            >
              Register Connector
            </button>
          </form>

          <div className="space-y-2">
            {(sourcesQ.data?.items ?? []).map((s) => (
              <div key={s.id} className="flex items-center justify-between rounded-xl bg-[#f4f5f7] dark:bg-white/5 px-3.5 py-2.5 text-xs">
                <div>
                  <span className="font-bold">{s.name}</span>{' '}
                  <span className="text-[10px] font-mono text-slate-500">{s.connector_type}</span>
                </div>
                <button
                  type="button"
                  onClick={() => syncMut.mutate(s.id)}
                  className="inline-flex items-center gap-1 rounded-full bg-white dark:bg-white/10 px-3 py-1 text-[11px] font-bold hover:bg-[#d2ff3a] hover:text-[#0f172a] transition cursor-pointer"
                >
                  <ArrowPathIcon className="size-3.5" />
                  <span>Sync</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Import History & Failed Sync Monitor */}
      <div className="rounded-[24px] bg-white dark:bg-[#0e1629] border border-slate-200/70 dark:border-white/10 p-6">
        <h2 className="text-base font-bold mb-3">Import History &amp; Sync Monitor</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 dark:border-white/10 text-slate-500">
                <th className="py-2">Source</th>
                <th className="py-2">Status</th>
                <th className="py-2">Total</th>
                <th className="py-2">Valid</th>
                <th className="py-2">Duplicates</th>
                <th className="py-2">Errors</th>
                <th className="py-2">Finished</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/5">
              {(jobsQ.data?.items ?? []).map((j) => (
                <tr key={j.id}>
                  <td className="py-2.5 font-medium">{j.filename || j.connector_type}</td>
                  <td className="py-2.5">
                    <span className="inline-flex items-center gap-1 font-bold">
                      {j.status === 'FAILED' ? (
                        <ExclamationTriangleIcon className="size-4 text-rose-500" />
                      ) : (
                        <CheckCircleIcon className="size-4 text-emerald-500" />
                      )}
                      {j.status}
                    </span>
                  </td>
                  <td className="py-2.5">{j.total_rows}</td>
                  <td className="py-2.5 text-emerald-600 font-semibold">{j.valid_rows}</td>
                  <td className="py-2.5 text-amber-600">{j.duplicate_rows}</td>
                  <td className="py-2.5 text-rose-600">{j.error_rows}</td>
                  <td className="py-2.5 text-slate-500">{j.finished_at ? fmtDate(j.finished_at) : '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Validated Records Preview */}
      <div className="rounded-[24px] bg-white dark:bg-[#0e1629] border border-slate-200/70 dark:border-white/10 p-6">
        <h2 className="text-base font-bold mb-3">Validated Financial Records ({recordsQ.data?.items.length ?? 0})</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 dark:border-white/10 text-slate-500">
                <th className="py-2">Type</th>
                <th className="py-2">Category</th>
                <th className="py-2">Description</th>
                <th className="py-2">Amount</th>
                <th className="py-2">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/5">
              {(recordsQ.data?.items ?? []).map((r) => (
                <tr key={r.id}>
                  <td className="py-2.5 font-bold">{r.record_type}</td>
                  <td className="py-2.5">{r.category}</td>
                  <td className="py-2.5 text-slate-600 dark:text-slate-300">{r.description || '-'}</td>
                  <td className="py-2.5 font-bold">{money(Number(r.amount), r.currency)}</td>
                  <td className="py-2.5 text-slate-500">{fmtDate(r.occurred_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
