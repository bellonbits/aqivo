import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDownTrayIcon, DocumentChartBarIcon, PlusIcon } from '@heroicons/react/24/outline'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'
import { fmtDate } from '@/lib/format'
import { DataTable, StatusIndicator } from '@/components/analytics/AnalyticsUI'

const REPORT_TYPES = [
  { value: 'PNL', label: 'Income Statement (P&L)' },
  { value: 'BALANCE_SHEET', label: 'Balance Sheet' },
  { value: 'CASH_FLOW', label: 'Cash Flow Statement' },
  { value: 'SALES_SUMMARY', label: 'Commercial & Sales Summary' },
  { value: 'EXECUTIVE_BRIEF', label: 'Executive Intelligence Brief' },
]

export default function ReportsWorkspace() {
  const qc = useQueryClient()
  const toast = useToast()
  const [form, setForm] = useState({
    name: '',
    report_type: 'PNL',
    export_format: 'PDF',
    schedule_cron: '',
    recipients: '',
  })
  const [exporting, setExporting] = useState(false)

  const defsQ = useQuery({
    queryKey: ['bi-report-defs'],
    queryFn: () => api.get<{ items: any[] }>('/analytics-intel/reports/definitions'),
  })
  const runsQ = useQuery({
    queryKey: ['bi-report-runs'],
    queryFn: () => api.get<{ items: any[] }>('/analytics-intel/reports/runs', { limit: 20 }),
  })

  const createDef = useMutation({
    mutationFn: () =>
      api.post('/analytics-intel/reports/definitions', {
        name: form.name,
        report_type: form.report_type,
        export_format: form.export_format,
        schedule_cron: form.schedule_cron || null,
        recipients: form.recipients
          ? form.recipients
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
          : [],
      }),
    onSuccess: () => {
      toast.ok('Report definition saved')
      setForm({ name: '', report_type: 'PNL', export_format: 'PDF', schedule_cron: '', recipients: '' })
      void qc.invalidateQueries({ queryKey: ['bi-report-defs'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const exportReport = async (reportType: string, exportFormat: 'PDF' | 'XLSX' | 'CSV') => {
    try {
      setExporting(true)
      const token =
        localStorage.getItem('aqivo_prod_token_aqivo-analytics') ||
        localStorage.getItem('aqivo_token') ||
        localStorage.getItem('token') ||
        ''
      const res = await fetch('/api/v1/analytics-intel/reports/export', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        credentials: 'include',
        body: JSON.stringify({ report_type: reportType, export_format: exportFormat }),
      })
      if (!res.ok) throw new Error('Report export failed')
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `aqivo_${reportType.toLowerCase()}.${exportFormat.toLowerCase()}`
      a.click()
      URL.revokeObjectURL(url)
      toast.ok(`Exported ${reportType} (${exportFormat})`)
      void qc.invalidateQueries({ queryKey: ['bi-report-runs'] })
    } catch (e: any) {
      toast.err(e.message || 'Export failed')
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="space-y-5 text-xs">
      {/* Quick Export Bar */}
      <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <DocumentChartBarIcon className="size-4 text-[#00BFFF]" />
          <div>
            <h2 className="text-sm font-semibold text-[#172033] dark:text-white">On-Demand Governed Exports</h2>
            <p className="text-[11px] text-[#718096]">Generate audited CSV, Excel (.xlsx), or PDF reports directly from ledger &amp; semantic records.</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {(['CSV', 'XLSX', 'PDF'] as const).map((fmt) => (
            <button
              key={fmt}
              type="button"
              disabled={exporting}
              onClick={() => void exportReport('PNL', fmt)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#E7ECF2] dark:border-white/10 px-3 py-1.5 font-medium text-[#172033] dark:text-slate-200 hover:border-[#0095D4] disabled:opacity-50"
            >
              <ArrowDownTrayIcon className="size-3.5" />
              Export P&amp;L ({fmt})
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Create Report Definition */}
        <form
          onSubmit={(e) => {
            e.preventDefault()
            createDef.mutate()
          }}
          className="lg:col-span-4 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3 h-fit"
        >
          <h3 className="text-sm font-semibold text-[#172033] dark:text-white">Save Report Definition</h3>
          <input
            required
            placeholder="Report name (e.g. Monthly Board P&L)"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-3 py-2 outline-none focus:border-[#0095D4]"
          />
          <div className="grid grid-cols-2 gap-2">
            <select
              value={form.report_type}
              onChange={(e) => setForm({ ...form, report_type: e.target.value })}
              className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2.5 py-2 outline-none"
            >
              {REPORT_TYPES.map((rt) => (
                <option key={rt.value} value={rt.value}>
                  {rt.label}
                </option>
              ))}
            </select>
            <select
              value={form.export_format}
              onChange={(e) => setForm({ ...form, export_format: e.target.value })}
              className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2.5 py-2 outline-none"
            >
              <option value="PDF">PDF</option>
              <option value="XLSX">Excel (.xlsx)</option>
              <option value="CSV">CSV</option>
            </select>
          </div>
          <input
            placeholder="Schedule cron (optional, e.g. 0 8 1 * *)"
            value={form.schedule_cron}
            onChange={(e) => setForm({ ...form, schedule_cron: e.target.value })}
            className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-3 py-2 outline-none focus:border-[#0095D4]"
          />
          <input
            placeholder="Recipients (comma-separated emails)"
            value={form.recipients}
            onChange={(e) => setForm({ ...form, recipients: e.target.value })}
            className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-3 py-2 outline-none focus:border-[#0095D4]"
          />
          <button
            type="submit"
            disabled={createDef.isPending}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-md bg-[#0095D4] hover:bg-[#007eb5] text-white px-3 py-2 font-medium disabled:opacity-50"
          >
            <PlusIcon className="size-3.5" />
            {createDef.isPending ? 'Saving...' : 'Save Report'}
          </button>
        </form>

        {/* Saved Definitions & Run History */}
        <div className="lg:col-span-8 space-y-4">
          <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3">
            <h3 className="text-sm font-semibold text-[#172033] dark:text-white">
              Saved Reports ({defsQ.data?.items?.length ?? 0})
            </h3>
            <DataTable
              columns={[
                { key: 'name', label: 'Name' },
                { key: 'type', label: 'Type' },
                { key: 'fmt', label: 'Format' },
                { key: 'sched', label: 'Schedule' },
                { key: 'act', label: 'Export' },
              ]}
              rows={(defsQ.data?.items ?? []).map((r: any) => ({
                name: <span key={r.id} className="font-medium text-[#172033] dark:text-white">{r.name}</span>,
                type: r.report_type,
                fmt: r.export_format,
                sched: r.schedule_cron || 'Manual',
                act: (
                  <button
                    type="button"
                    onClick={() => void exportReport(r.report_type, r.export_format)}
                    className="text-[#0095D4] font-medium hover:underline"
                  >
                    Run &amp; Download
                  </button>
                ),
              }))}
              emptyTitle="No report definitions saved yet."
            />
          </div>

          <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3">
            <h3 className="text-sm font-semibold text-[#172033] dark:text-white">
              Recent Export Runs ({runsQ.data?.items?.length ?? 0})
            </h3>
            <DataTable
              columns={[
                { key: 'type', label: 'Report' },
                { key: 'fmt', label: 'Format' },
                { key: 'status', label: 'Status' },
                { key: 'at', label: 'Generated' },
              ]}
              rows={(runsQ.data?.items ?? []).map((r: any) => ({
                type: <span key={r.id}>{r.report_type}</span>,
                fmt: r.export_format,
                status: <StatusIndicator status={r.status === 'COMPLETED' ? 'success' : 'neutral'} label={r.status} />,
                at: fmtDate(r.created_at),
              }))}
              emptyTitle="No export runs recorded yet."
            />
          </div>
        </div>
      </div>
    </div>
  )
}
