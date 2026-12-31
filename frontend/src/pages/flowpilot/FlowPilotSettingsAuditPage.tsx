import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { DocumentTextIcon } from '@heroicons/react/24/outline'
import { api } from '@/lib/api'
import { ApprovalDrawer } from '@/components/automate/AutomateUI'

export { default as FlowPilotSettingsPage } from './FlowPilotAiConfigPage'

export function FlowPilotAuditPage() {
  const [search, setSearch] = useState('')
  const [selectedAudit, setSelectedAudit] = useState<any | null>(null)
  const logsQ = useQuery({ queryKey: ['fp-audit'], queryFn: () => api.get<{ items: any[] }>('/flowpilot/audit-logs') })
  const items = (logsQ.data?.items || []).filter((a) =>
    search.trim() ? `${a.action} ${a.resource_type} ${a.resource_id}`.toLowerCase().includes(search.toLowerCase()) : true
  )

  const exportCsv = () => {
    if (!items.length) return
    const csv = ['action,resource_type,resource_id,created_at', ...items.map((a) => `${a.action},${a.resource_type},${a.resource_id},${a.created_at}`)].join('\n')
    const blob = new Blob([csv], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const el = document.createElement('a')
    el.href = url
    el.download = 'aqivo-automate-audit-logs.csv'
    el.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">Audit Log</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Append-only audit trail across customer cases, invoice reconciliations, and human approvals.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter action or resource..."
            className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11192e] px-3 py-1.5 outline-none"
          />
          <button
            type="button"
            onClick={exportCsv}
            className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11192e] px-3 py-1.5 font-medium"
          >
            Export CSV
          </button>
        </div>
      </div>
      <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-100 dark:border-white/10 text-[11px] font-medium text-slate-400">
              <th className="py-2.5">Action</th>
              <th className="py-2.5">Resource</th>
              <th className="py-2.5 text-right">Timestamp</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-white/5">
            {items.map((a) => (
              <tr
                key={a.id}
                onClick={() => setSelectedAudit(a)}
                className="cursor-pointer hover:bg-slate-50/70 dark:hover:bg-white/5"
              >
                <td className="py-3 font-mono font-semibold text-slate-900 dark:text-white">{a.action}</td>
                <td className="py-3 text-slate-600 dark:text-slate-300">
                  {a.resource_type} · {a.resource_id}
                </td>
                <td className="py-3 text-right text-slate-400">{a.created_at}</td>
              </tr>
            ))}
            {!items.length && (
              <tr>
                <td colSpan={3} className="py-10 text-center text-xs text-slate-400">
                  <DocumentTextIcon className="size-6 mx-auto mb-1 text-slate-300" />
                  No audit events recorded yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <ApprovalDrawer
        open={Boolean(selectedAudit)}
        title={selectedAudit ? `Audit Event — ${selectedAudit.action}` : 'Audit Event'}
        subtitle={selectedAudit?.created_at}
        onClose={() => setSelectedAudit(null)}
      >
        {selectedAudit && (
          <div className="space-y-3 text-xs">
            <div>
              <p className="text-[11px] text-slate-400">Resource</p>
              <p className="font-mono font-semibold mt-0.5">{selectedAudit.resource_type} · {selectedAudit.resource_id || '—'}</p>
            </div>
            <div>
              <p className="text-[11px] text-slate-400">Actor User ID</p>
              <p className="font-mono mt-0.5">{selectedAudit.user_id || 'System'}</p>
            </div>
            <div>
              <p className="text-[11px] text-slate-400">Event Metadata</p>
              <pre className="mt-1 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 p-3 font-mono text-[11px] overflow-x-auto">
                {JSON.stringify(selectedAudit.meta || {}, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </ApprovalDrawer>
    </div>
  )
}
