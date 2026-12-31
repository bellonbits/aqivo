import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Inbox,
  Mail,
  MessageSquarePlus,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  StickyNote,
  XCircle,
} from 'lucide-react'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'
import { ConfirmActionModal } from '@/components/automate/AutomateUI'

const CASE_TABS = [
  { id: 'INBOX', label: 'Inbox' },
  { id: 'ALL', label: 'All Cases' },
  { id: 'UNASSIGNED', label: 'Unassigned' },
  { id: 'MY_CASES', label: 'My Cases' },
  { id: 'AWAITING_APPROVAL', label: 'Pending Approval' },
  { id: 'ESCALATED', label: 'Escalated' },
  { id: 'RESOLVED', label: 'Resolved' },
] as const

export default function CustomerOpsPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const [tab, setTab] = useState<string>('INBOX')
  const [search, setSearch] = useState('')
  const [channel, setChannel] = useState('ALL')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [composerMode, setComposerMode] = useState<'reply' | 'note'>('reply')
  const [composerText, setComposerText] = useState('')
  const [tone, setTone] = useState<'Friendly' | 'Formal' | 'Concise'>('Friendly')
  const [confirmDecision, setConfirmDecision] = useState<'APPROVE' | 'REJECT' | 'ESCALATE' | 'REQUEST_INFO' | null>(null)
  const [showCreate, setShowCreate] = useState(false)
  const [form, setForm] = useState({ customer_name: '', customer_email: '', subject: '', body: '', source_channel: 'EMAIL' })

  const overviewQ = useQuery({
    queryKey: ['cops-overview'],
    queryFn: () => api.get<any>('/customer-ops/overview?days=30'),
  })

  const casesQ = useQuery({
    queryKey: ['cops-cases', tab, search, channel],
    queryFn: () => {
      const p = new URLSearchParams({ tab, search, channel })
      return api.get<{ total: number; items: any[] }>(`/customer-ops/cases?${p.toString()}`)
    },
  })

  const detailQ = useQuery({
    queryKey: ['cops-detail', selectedId],
    queryFn: () => api.get<any>(`/customer-ops/cases/${selectedId}`),
    enabled: Boolean(selectedId),
  })

  const execsQ = useQuery({
    queryKey: ['cops-execs', selectedId],
    queryFn: () => api.get<{ items: any[] }>(`/customer-ops/cases/${selectedId}/executions`),
    enabled: Boolean(selectedId),
  })

  const invalidateAll = () => {
    void qc.invalidateQueries({ queryKey: ['cops-overview'] })
    void qc.invalidateQueries({ queryKey: ['cops-cases'] })
    void qc.invalidateQueries({ queryKey: ['cops-detail', selectedId] })
    void qc.invalidateQueries({ queryKey: ['cops-execs', selectedId] })
  }

  const createMut = useMutation({
    mutationFn: () => api.post<any>('/customer-ops/cases', form),
    onSuccess: (res) => {
      toast.ok(`Case ${res.case_number} created (${res.status})`)
      setShowCreate(false)
      setForm({ customer_name: '', customer_email: '', subject: '', body: '', source_channel: 'EMAIL' })
      setSelectedId(res.id)
      invalidateAll()
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const draftMut = useMutation({
    mutationFn: () => api.post<{ draft: string }>(`/customer-ops/cases/${selectedId}/draft`, { tone }),
    onSuccess: (res) => {
      setComposerMode('reply')
      setComposerText(res.draft)
      toast.ok(`${tone} AI draft generated`)
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const sendMut = useMutation({
    mutationFn: () =>
      composerMode === 'note'
        ? api.post(`/customer-ops/cases/${selectedId}/notes`, { body: composerText })
        : api.post(`/customer-ops/cases/${selectedId}/messages`, { body: composerText }),
    onSuccess: () => {
      toast.ok(composerMode === 'note' ? 'Internal note added' : 'Reply sent')
      setComposerText('')
      invalidateAll()
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const decideMut = useMutation({
    mutationFn: (decision: string) =>
      api.post(`/flowpilot/customer-ops/cases/${selectedId}/decide`, {
        decision,
        reply_override: composerText || undefined,
      }),
    onSuccess: () => {
      toast.ok('Case decision recorded in audit log')
      setConfirmDecision(null)
      invalidateAll()
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const m = overviewQ.data?.metrics || {}
  const counts = overviewQ.data?.tab_counts || {}
  const cases = casesQ.data?.items || []
  const d = detailQ.data
  const activeCase = d?.case
  const messages = d?.messages || []
  const ai = d?.ai_intelligence || {}
  const injectionFlags: string[] = ai.injection_flags || []

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#172033] dark:text-white">Customer Ops</h1>
          <p className="text-xs text-[#718096] dark:text-slate-400">
            Manage customer requests, automate support operations, and oversee policy-controlled resolutions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="relative">
            <Search className="size-3.5 text-[#718096] absolute left-2.5 top-2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search case #, customer, subject..."
              className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] pl-8 pr-3 py-1.5 w-56"
            />
          </div>
          <select
            value={channel}
            onChange={(e) => setChannel(e.target.value)}
            className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] px-2.5 py-1.5"
          >
            <option value="ALL">All Channels</option>
            <option value="EMAIL">Email</option>
            <option value="GMAIL">Gmail</option>
            <option value="OUTLOOK">Outlook</option>
            <option value="MANUAL">Manual</option>
          </select>
          <button
            type="button"
            onClick={invalidateAll}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] px-3 py-1.5 font-medium"
          >
            <RefreshCw className={`size-3.5 ${casesQ.isFetching ? 'animate-spin' : ''}`} /> Refresh
          </button>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0095D4] text-white px-3.5 py-1.5 font-semibold hover:bg-[#007fb5]"
          >
            <Plus className="size-3.5" /> Create Case
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 text-xs">
        {[
          { label: 'Total Requests', value: m.total_requests ?? 0 },
          { label: 'New Requests', value: m.new_requests ?? 0 },
          { label: 'Open Cases', value: m.open_cases ?? 0 },
          { label: 'Unassigned', value: m.unassigned_cases ?? 0 },
          { label: 'Awaiting Approval', value: m.awaiting_approval ?? 0 },
          { label: 'Escalated', value: m.escalated_cases ?? 0, warn: (m.escalated_cases ?? 0) > 0 },
          {
            label: 'Avg Resolution',
            value: m.avg_resolution_minutes !== null && m.avg_resolution_minutes !== undefined ? `${m.avg_resolution_minutes}m` : 'N/A',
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

      {/* Three-Panel Unified Customer Inbox */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left Panel: Case Navigation */}
        <div className="lg:col-span-2 rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] p-2.5 space-y-1 text-xs h-fit">
          <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#718096]">Queues</p>
          {CASE_TABS.map((t) => {
            const active = tab === t.id
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTab(t.id)
                  setSelectedId(null)
                }}
                className={`w-full flex items-center justify-between rounded-lg px-2.5 py-2 font-medium transition ${
                  active ? 'bg-[#0095D4] text-white' : 'text-[#718096] hover:bg-slate-50 dark:hover:bg-white/5'
                }`}
              >
                <span className="truncate">{t.label}</span>
                <span className={`rounded-full px-1.5 py-0.5 text-[10px] ${active ? 'bg-white/20 text-white' : 'bg-slate-100 dark:bg-white/10'}`}>
                  {counts[t.id] ?? 0}
                </span>
              </button>
            )
          })}
        </div>

        {/* Center Panel: Conversation List */}
        <div className="lg:col-span-4 rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] p-3 space-y-2 max-h-[680px] overflow-y-auto text-xs">
          {cases.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                setSelectedId(c.id)
                setComposerText('')
              }}
              className={`w-full text-left rounded-xl border p-3 space-y-1.5 transition ${
                selectedId === c.id
                  ? 'border-[#0095D4] bg-[#0095D4]/5'
                  : 'border-[#E7ECF2] dark:border-white/10 hover:bg-slate-50 dark:hover:bg-white/5'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-semibold text-[#0095D4]">{c.case_number}</span>
                <div className="flex items-center gap-1.5">
                  {c.is_overdue && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-rose-600">
                      <Clock className="size-3" /> SLA
                    </span>
                  )}
                  <span className="rounded-full bg-slate-100 dark:bg-white/10 px-2 py-0.5 text-[10px] font-semibold">
                    {c.status}
                  </span>
                </div>
              </div>
              <p className="font-semibold text-[#172033] dark:text-white truncate">{c.subject}</p>
              <p className="text-[11px] text-[#718096] truncate">{c.customer_name} · {c.source_channel}</p>
              <p className="text-[11px] text-[#718096] line-clamp-1">{c.preview}</p>
            </button>
          ))}
          {cases.length === 0 && (
            <div className="py-16 text-center text-[#718096]">
              <Inbox className="size-7 mx-auto mb-2 opacity-40" />
              No cases in this queue.
            </div>
          )}
        </div>

        {/* Right Panel: Conversation Workspace */}
        <div className="lg:col-span-6 rounded-xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-4 text-xs">
          {!activeCase ? (
            <div className="py-24 text-center text-[#718096]">
              <Mail className="size-8 mx-auto mb-2 opacity-40" />
              Select a customer case to inspect verified order context, AI classification, and compose a reply.
            </div>
          ) : (
            <>
              {/* Case Header */}
              <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-[#E7ECF2] dark:border-white/10">
                <div>
                  <h2 className="text-sm font-semibold text-[#172033] dark:text-white">
                    {activeCase.case_number} · {activeCase.subject}
                  </h2>
                  <p className="text-[11px] text-[#718096]">
                    {activeCase.customer_name} ({activeCase.customer_email}) · {activeCase.priority} Priority
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setConfirmDecision('APPROVE')}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 text-white px-2.5 py-1 font-semibold"
                  >
                    <CheckCircle2 className="size-3.5" /> Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDecision('REJECT')}
                    className="inline-flex items-center gap-1 rounded-lg bg-rose-600 text-white px-2.5 py-1 font-semibold"
                  >
                    <XCircle className="size-3.5" /> Reject
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDecision('ESCALATE')}
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-300 text-amber-700 px-2.5 py-1 font-semibold"
                  >
                    <ShieldAlert className="size-3.5" /> Escalate
                  </button>
                </div>
              </div>

              {/* Prompt Injection Guard */}
              {injectionFlags.length > 0 && (
                <div className="rounded-lg border border-rose-200 dark:border-rose-500/30 bg-rose-50/70 dark:bg-rose-500/10 p-3 text-rose-700 dark:text-rose-300">
                  <p className="font-semibold flex items-center gap-1.5">
                    <AlertTriangle className="size-4" /> Prompt-Injection Guard Triggered
                  </p>
                  {injectionFlags.map((f, i) => (
                    <p key={i} className="text-[11px]">• {f}</p>
                  ))}
                </div>
              )}

              {/* Verified Context vs AI Intelligence */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 p-3 space-y-1">
                  <p className="text-[10px] font-semibold uppercase text-emerald-600">Verified Order &amp; Policy</p>
                  <p>Order: {d.order ? `${d.order.order_number} (${d.order.currency} ${d.order.total_amount})` : 'No order matched'}</p>
                  <p>Refund Requested: KSh {Number(activeCase.suggested_refund_amount || 0).toLocaleString()}</p>
                  <p>Policy: {d.policy?.name || 'Standard Refund Policy'}</p>
                </div>
                <div className="rounded-lg border border-[#0095D4]/20 bg-[#0095D4]/5 p-3 space-y-1">
                  <p className="text-[10px] font-semibold uppercase text-[#0095D4]">AI Intelligence (Non-Authoritative)</p>
                  <p>Category: <span className="font-mono">{ai.category}</span> ({ai.confidence_pct}% conf)</p>
                  <p>Suggested: <span className="font-mono">{ai.suggested_resolution}</span></p>
                  {ai.model_ref && <p className="text-[10px] text-[#718096]">Model: {ai.model_ref}</p>}
                </div>
              </div>

              {/* Conversation Thread */}
              <div className="space-y-2 max-h-52 overflow-y-auto">
                {messages.map((msg: any) => (
                  <div
                    key={msg.id}
                    className={`rounded-lg p-3 ${
                      msg.direction === 'INTERNAL_NOTE'
                        ? 'bg-amber-50/70 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20'
                        : msg.direction === 'OUTBOUND'
                        ? 'bg-[#0095D4]/10 border border-[#0095D4]/20'
                        : 'bg-slate-50 dark:bg-white/5 border border-[#E7ECF2] dark:border-white/10'
                    }`}
                  >
                    <div className="flex justify-between text-[10px] text-[#718096] mb-1">
                      <span className="font-semibold">{msg.direction} · {msg.sender}</span>
                      <span>{msg.sent_at ? new Date(msg.sent_at).toLocaleString() : ''}</span>
                    </div>
                    <p className="whitespace-pre-wrap text-[#172033] dark:text-white">{msg.body}</p>
                  </div>
                ))}
              </div>

              {/* Response Composer */}
              <div className="rounded-xl border border-[#E7ECF2] dark:border-white/10 p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setComposerMode('reply')}
                      className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-semibold ${
                        composerMode === 'reply' ? 'bg-[#0095D4] text-white' : 'text-[#718096]'
                      }`}
                    >
                      <MessageSquarePlus className="size-3.5" /> Customer Reply
                    </button>
                    <button
                      type="button"
                      onClick={() => setComposerMode('note')}
                      className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-semibold ${
                        composerMode === 'note' ? 'bg-amber-500 text-white' : 'text-[#718096]'
                      }`}
                    >
                      <StickyNote className="size-3.5" /> Internal Note
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <select
                      value={tone}
                      onChange={(e) => setTone(e.target.value as any)}
                      className="rounded border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-2 py-1 text-[11px]"
                    >
                      <option value="Friendly">Friendly</option>
                      <option value="Formal">Formal</option>
                      <option value="Concise">Concise</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => draftMut.mutate()}
                      disabled={draftMut.isPending}
                      className="inline-flex items-center gap-1 rounded border border-[#E7ECF2] dark:border-white/10 px-2.5 py-1 font-medium hover:bg-slate-50 dark:hover:bg-white/5"
                    >
                      <Sparkles className="size-3 text-[#0095D4]" /> AI Draft
                    </button>
                  </div>
                </div>

                <textarea
                  rows={3}
                  value={composerText}
                  onChange={(e) => setComposerText(e.target.value)}
                  placeholder={composerMode === 'note' ? 'Add private internal note (not visible to customer)...' : 'Write customer reply or generate AI draft...'}
                  className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] p-2.5"
                />

                <div className="flex items-center justify-between">
                  <span className="text-[10px] text-[#718096]">
                    Linked Workflow Runs: {(execsQ.data?.items || []).length}
                  </span>
                  <button
                    type="button"
                    disabled={!composerText.trim() || sendMut.isPending}
                    onClick={() => sendMut.mutate()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0095D4] text-white px-3.5 py-1.5 font-semibold disabled:opacity-50"
                  >
                    <Send className="size-3.5" /> {composerMode === 'note' ? 'Save Note' : 'Send Reply'}
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Create Case Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#11192e] p-6 space-y-4 text-xs">
            <h2 className="text-base font-semibold text-[#172033] dark:text-white">Create Customer Case</h2>
            <div className="space-y-2.5">
              <input
                value={form.customer_name}
                onChange={(e) => setForm({ ...form, customer_name: e.target.value })}
                placeholder="Customer name"
                className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-3 py-2"
              />
              <input
                value={form.customer_email}
                onChange={(e) => setForm({ ...form, customer_email: e.target.value })}
                placeholder="Customer email"
                className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-3 py-2"
              />
              <input
                value={form.subject}
                onChange={(e) => setForm({ ...form, subject: e.target.value })}
                placeholder="Subject"
                className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-3 py-2"
              />
              <textarea
                rows={4}
                value={form.body}
                onChange={(e) => setForm({ ...form, body: e.target.value })}
                placeholder="Customer message body..."
                className="w-full rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#080d1a] px-3 py-2"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowCreate(false)} className="rounded-lg border px-3 py-1.5">
                Cancel
              </button>
              <button
                type="button"
                disabled={createMut.isPending}
                onClick={() => createMut.mutate()}
                className="rounded-lg bg-[#0095D4] text-white px-4 py-1.5 font-semibold"
              >
                {createMut.isPending ? 'Creating...' : 'Create & Classify'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmActionModal
        open={Boolean(confirmDecision)}
        title={`Confirm ${confirmDecision || ''}`}
        description={`Authorize ${confirmDecision} decision for ${activeCase?.case_number || 'this case'}?`}
        confirmLabel={`Confirm ${confirmDecision || ''}`}
        onConfirm={() => {
          if (confirmDecision) decideMut.mutate(confirmDecision)
        }}
        onCancel={() => setConfirmDecision(null)}
      />
    </div>
  )
}
