import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Download, RefreshCw, Search, UserPlus } from 'lucide-react'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'
import { ReviewQueueDetailDrawer } from '@/components/flowpilot/ReviewQueueDetailDrawer'

const REVIEW_TABS = [
  { id: 'ALL', label: 'All Reviews' },
  { id: 'MY_REVIEWS', label: 'My Reviews' },
  { id: 'PENDING', label: 'Pending' },
  { id: 'APPROVED', label: 'Approved' },
  { id: 'REJECTED', label: 'Rejected' },
  { id: 'ESCALATED', label: 'Escalated' },
  { id: 'EXPIRED', label: 'Expired' },
] as const

export default function ApprovalsPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const [tab, setTab] = useState<string>('PENDING')
  const [search, setSearch] = useState('')
  const [entityType, setEntityType] = useState('ALL')
  const [priority, setPriority] = useState('ALL')
  const [riskLevel, setRiskLevel] = useState('ALL')
  const [days, setDays] = useState(90)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [checkedIds, setCheckedIds] = useState<string[]>([])
  const [bulkAssignee, setBulkAssignee] = useState('')

  const summaryQ = useQuery({
    queryKey: ['rq-summary'],
    queryFn: () => api.get<any>('/approvals/summary'),
  })

  const listQ = useQuery({
    queryKey: ['rq-list', tab, search, entityType, priority, riskLevel, days],
    queryFn: () => {
      const p = new URLSearchParams({
        tab,
        search,
        entity_type: entityType,
        priority,
        risk_level: riskLevel,
        days: String(days),
      })
      return api.get<{ total: number; items: any[] }>(`/approvals?${p.toString()}`)
    },
  })

  const reviewersQ = useQuery({
    queryKey: ['rq-reviewers'],
    queryFn: () => api.get<{ items: { id: string; name: string; email: string }[] }>('/approvals/reviewers'),
  })

  const bulkAssignMut = useMutation({
    mutationFn: () =>
      api.post('/approvals/bulk-assign', { review_ids: checkedIds, assigned_to_id: bulkAssignee }),
    onSuccess: (res: any) => {
      toast.ok(`Assigned ${res.updated} review(s)`)
      setCheckedIds([])
      void qc.invalidateQueries({ queryKey: ['rq-list'] })
      void qc.invalidateQueries({ queryKey: ['rq-summary'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const m = summaryQ.data?.metrics || {}
  const counts = summaryQ.data?.tab_counts || {}
  const items = listQ.data?.items || []
  const reviewers = reviewersQ.data?.items || []

  const toggleCheck = (id: string) => {
    setCheckedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  const exportCsv = () => {
    if (!items.length) return
    const rows = [
      'review_code,request_type,counterparty,amount_kes,confidence_pct,risk_level,priority,status,assigned_to',
      ...items.map(
        (r) =>
          `${r.review_code},"${r.request_type}","${r.counterparty}",${r.amount_kes ?? ''},${r.confidence_pct ?? ''},${r.risk_level},${r.priority},${r.status},"${r.assigned_to_name}"`
      ),
    ]
    const blob = new Blob([rows.join('\n')], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `aqivo-review-queue-${tab.toLowerCase()}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#172033] dark:text-white">Review Queue</h1>
          <p className="text-xs text-[#718096] dark:text-slate-400">
            Review AI-assisted decisions and approve business actions with full evidence traceability.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="relative">
            <Search className="size-3.5 text-[#718096] absolute left-2.5 top-2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search review ID, counterparty..."
              className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] pl-8 pr-3 py-1.5 w-56"
            />
          </div>
          <select
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] px-2.5 py-1.5"
          >
            <option value={7}>Last 7d</option>
            <option value={30}>Last 30d</option>
            <option value={90}>Last 90d</option>
          </select>
          <button
            type="button"
            onClick={() => {
              void summaryQ.refetch()
              void listQ.refetch()
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] px-3 py-1.5 font-medium"
          >
            <RefreshCw className={`size-3.5 ${listQ.isFetching ? 'animate-spin' : ''}`} /> Refresh
          </button>
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] px-3 py-1.5 font-medium"
          >
            <Download className="size-3.5" /> Export CSV
          </button>
        </div>
      </div>

      {/* Overview Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 text-xs">
        {[
          { label: 'Pending Reviews', value: m.pending_reviews ?? 0 },
          { label: 'Assigned to Me', value: m.assigned_to_me ?? 0 },
          { label: 'High Priority', value: m.high_priority_reviews ?? 0 },
          { label: 'Overdue Reviews', value: m.overdue_reviews ?? 0, warn: (m.overdue_reviews ?? 0) > 0 },
          { label: 'Approved Today', value: m.approved_today ?? 0 },
          { label: 'Rejected Today', value: m.rejected_today ?? 0 },
          {
            label: 'Avg Review Time',
            value: m.avg_review_minutes !== null && m.avg_review_minutes !== undefined ? `${m.avg_review_minutes}m` : 'N/A',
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

      {/* Primary Navigation Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto border-b border-[#E7ECF2] dark:border-white/10 pb-px text-xs">
        {REVIEW_TABS.map((t) => {
          const active = tab === t.id
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 font-medium transition ${
                active
                  ? 'border-[#0095D4] text-[#0095D4]'
                  : 'border-transparent text-[#718096] hover:text-[#172033] dark:hover:text-white'
              }`}
            >
              <span>{t.label}</span>
              <span className="rounded-full bg-slate-100 dark:bg-white/10 px-1.5 py-0.5 text-[10px]">
                {counts[t.id] ?? 0}
              </span>
            </button>
          )
        })}
      </div>

      {/* Filters & Safe Bulk Assignment Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={entityType}
            onChange={(e) => setEntityType(e.target.value)}
            className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] px-2.5 py-1.5"
          >
            <option value="ALL">All Types</option>
            <option value="CUSTOMER_CASE">Customer Ops</option>
            <option value="SUPPLIER_INVOICE">Invoice Ops</option>
          </select>
          <select
            value={priority}
            onChange={(e) => setPriority(e.target.value)}
            className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] px-2.5 py-1.5"
          >
            <option value="ALL">All Priorities</option>
            <option value="URGENT">Urgent</option>
            <option value="HIGH">High</option>
            <option value="MEDIUM">Medium</option>
            <option value="LOW">Low</option>
          </select>
          <select
            value={riskLevel}
            onChange={(e) => setRiskLevel(e.target.value)}
            className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] px-2.5 py-1.5"
          >
            <option value="ALL">All Risk Levels</option>
            <option value="HIGH">High Risk</option>
            <option value="MEDIUM">Medium Risk</option>
            <option value="LOW">Low Risk</option>
          </select>
        </div>

        {checkedIds.length > 0 && (
          <div className="flex items-center gap-2 rounded-lg border border-[#0095D4]/30 bg-[#0095D4]/5 px-3 py-1.5">
            <span className="font-medium">{checkedIds.length} selected</span>
            <select
              value={bulkAssignee}
              onChange={(e) => setBulkAssignee(e.target.value)}
              className="rounded border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-2 py-1"
            >
              <option value="">Assign to reviewer...</option>
              {reviewers.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!bulkAssignee || bulkAssignMut.isPending}
              onClick={() => bulkAssignMut.mutate()}
              className="inline-flex items-center gap-1 rounded bg-[#0095D4] text-white px-2.5 py-1 font-semibold disabled:opacity-50"
            >
              <UserPlus className="size-3" /> Bulk Assign
            </button>
          </div>
        )}
      </div>

      {/* Review Queue Table */}
      <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] overflow-x-auto text-xs">
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-[#E7ECF2] dark:border-white/10 text-[11px] text-[#718096]">
              <th className="py-2.5 pl-4 pr-2 w-8"></th>
              <th className="py-2.5 px-3">Review ID</th>
              <th className="py-2.5 px-3">Type</th>
              <th className="py-2.5 px-3">Customer / Supplier</th>
              <th className="py-2.5 px-3">AI Recommendation</th>
              <th className="py-2.5 px-3">Amount</th>
              <th className="py-2.5 px-3">Confidence</th>
              <th className="py-2.5 px-3">Risk / Priority</th>
              <th className="py-2.5 px-3">Reviewer</th>
              <th className="py-2.5 px-3">SLA</th>
              <th className="py-2.5 px-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E7ECF2] dark:divide-white/5">
            {items.map((r) => (
              <tr
                key={r.id}
                onClick={() => setSelectedId(r.id)}
                className="cursor-pointer hover:bg-slate-50 dark:hover:bg-white/5 transition"
              >
                <td className="py-2.5 pl-4 pr-2" onClick={(e) => e.stopPropagation()}>
                  <input
                    type="checkbox"
                    checked={checkedIds.includes(r.id)}
                    onChange={() => toggleCheck(r.id)}
                  />
                </td>
                <td className="py-2.5 px-3 font-mono font-semibold text-[#0095D4]">{r.review_code}</td>
                <td className="py-2.5 px-3">{r.request_type}</td>
                <td className="py-2.5 px-3 font-medium text-[#172033] dark:text-white">{r.counterparty}</td>
                <td className="py-2.5 px-3 text-[#718096] max-w-[220px] truncate">{r.ai_recommendation || r.reason}</td>
                <td className="py-2.5 px-3 font-mono">
                  {r.amount_kes !== null && r.amount_kes !== undefined
                    ? `${r.currency} ${Number(r.amount_kes).toLocaleString()}`
                    : '—'}
                </td>
                <td className="py-2.5 px-3">{r.confidence_pct !== null ? `${r.confidence_pct}%` : '—'}</td>
                <td className="py-2.5 px-3">
                  <span className="rounded bg-slate-100 dark:bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold">
                    {r.risk_level} · {r.priority}
                  </span>
                </td>
                <td className="py-2.5 px-3 text-[#718096]">{r.assigned_to_name}</td>
                <td className="py-2.5 px-3">
                  {r.is_overdue ? (
                    <span className="inline-flex items-center gap-1 text-rose-600 font-semibold">
                      <AlertTriangle className="size-3" /> Overdue
                    </span>
                  ) : r.sla_deadline ? (
                    <span className="text-[11px] text-[#718096]">{new Date(r.sla_deadline).toLocaleDateString()}</span>
                  ) : (
                    '—'
                  )}
                </td>
                <td className="py-2.5 px-3">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      r.status === 'APPROVED'
                        ? 'bg-emerald-500/15 text-emerald-600'
                        : r.status === 'REJECTED' || r.status === 'ESCALATED'
                        ? 'bg-rose-500/15 text-rose-600'
                        : 'bg-amber-500/15 text-amber-600'
                    }`}
                  >
                    {r.status}
                  </span>
                </td>
              </tr>
            ))}
            {items.length === 0 && !listQ.isLoading && (
              <tr>
                <td colSpan={11} className="py-12 text-center text-[#718096]">
                  No reviews match the selected filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <ReviewQueueDetailDrawer reviewId={selectedId} reviewers={reviewers} onClose={() => setSelectedId(null)} />
    </div>
  )
}
