import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import {
  RectangleStackIcon,
  ClockIcon,
  ExclamationTriangleIcon,
  LinkIcon,
  CircleStackIcon,
  BoltIcon,
  CheckCircleIcon,
} from '@heroicons/react/24/outline'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'

export function TemplatesPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const navigate = useNavigate()
  const [category, setCategory] = useState('All')

  const tplQ = useQuery({
    queryKey: ['fp-templates'],
    queryFn: () => api.get<{ items: any[] }>('/flowpilot/templates'),
  })

  const deployMut = useMutation({
    mutationFn: (tpl: any) =>
      api.post('/flowpilot/workflows', {
        name: tpl.name,
        trigger_type: tpl.trigger_type,
        requires_approval: tpl.requires_approval,
      }),
    onSuccess: (_res, tpl) => {
      toast.ok(`Deployed "${tpl.name}" to Workflows`)
      void qc.invalidateQueries({ queryKey: ['fp-workflows'] })
      navigate('/flowpilot/workflows')
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const items = tplQ.data?.items || []
  const categories = ['All', 'Finance', 'Customer Ops', 'Security']
  const filtered = category === 'All' ? items : items.filter((t) => t.category === category)

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">Workflow Templates</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Pre-built automation blueprints with human-in-the-loop approval gates.
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                category === cat
                  ? 'bg-slate-900 dark:bg-[#1d7afc] text-white'
                  : 'border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-50'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filtered.map((tpl) => (
          <div
            key={tpl.key}
            className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 flex flex-col justify-between space-y-4"
          >
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 dark:bg-white/10 px-2.5 py-0.5 text-[10px] font-semibold text-slate-700 dark:text-slate-200">
                  <RectangleStackIcon className="size-3" />
                  {tpl.category}
                </span>
                <span className="text-[10px] font-mono text-slate-400">{tpl.trigger_type}</span>
              </div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">{tpl.name}</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">{tpl.description}</p>
            </div>
            <button
              type="button"
              onClick={() => deployMut.mutate(tpl)}
              disabled={deployMut.isPending}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 dark:bg-[#1d7afc] px-3.5 py-2 text-xs font-semibold text-white hover:opacity-90 transition"
            >
              <BoltIcon className="size-3.5" />
              Use template
            </button>
          </div>
        ))}
      </div>
    </div>
  )
}

export function RunsLogsPage() {
  const wfQ = useQuery({ queryKey: ['fp-workflows'], queryFn: () => api.get<any>('/flowpilot/workflows') })
  const aiLogsQ = useQuery({ queryKey: ['fp-ai-logs'], queryFn: () => api.get<{ items: any[] }>('/flowpilot/ai/logs') })

  const executions: any[] = wfQ.data?.executions || []
  const aiLogs: any[] = aiLogsQ.data?.items || []

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">Runs &amp; Logs</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Real-time workflow executions and AI model telemetry (latency, cost, confidence, and schema validation).
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-3">
          <div className="flex items-center gap-2">
            <ClockIcon className="size-4 text-[#1d7afc]" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Workflow Executions ({executions.length})
            </h2>
          </div>
          <div className="space-y-2 text-xs max-h-[460px] overflow-y-auto">
            {executions.map((ex) => (
              <div
                key={ex.id}
                className="flex items-center justify-between rounded-xl border border-slate-100 dark:border-white/10 px-3.5 py-2.5"
              >
                <div>
                  <p className="font-semibold text-slate-800 dark:text-slate-100">
                    {ex.trigger_type} &rarr; {ex.entity_type}
                  </p>
                  <p className="text-[11px] text-slate-400">{ex.created_at}</p>
                </div>
                <span className="rounded-full bg-slate-100 dark:bg-white/10 px-2.5 py-0.5 text-[10px] font-semibold">
                  {ex.status}
                </span>
              </div>
            ))}
            {!executions.length && <p className="py-10 text-center text-xs text-slate-400">No workflow runs recorded yet.</p>}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            AI Execution Telemetry ({aiLogs.length})
          </h2>
          <div className="space-y-2 text-xs max-h-[460px] overflow-y-auto">
            {aiLogs.map((l) => (
              <div
                key={l.id}
                className="flex items-center justify-between rounded-xl border border-slate-100 dark:border-white/10 px-3.5 py-2.5"
              >
                <div>
                  <p className="font-semibold text-slate-800 dark:text-slate-100">
                    {l.task_type} · {l.provider}/{l.model_name}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    {l.latency_ms} ms · ${l.cost_usd} · {Math.round((l.confidence_score || 0) * 100)}% conf
                  </p>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                    l.validation_passed ? 'bg-emerald-500/15 text-emerald-600' : 'bg-rose-500/15 text-rose-600'
                  }`}
                >
                  {l.validation_passed ? 'VALID' : 'FAILED'}
                </span>
              </div>
            ))}
            {!aiLogs.length && <p className="py-10 text-center text-xs text-slate-400">No AI execution logs yet.</p>}
          </div>
        </div>
      </div>
    </div>
  )
}

export function ExceptionsPage() {
  const navigate = useNavigate()
  const excQ = useQuery({
    queryKey: ['fp-exceptions'],
    queryFn: () => api.get<{ items: any[] }>('/flowpilot/exceptions'),
  })

  const items = excQ.data?.items || []

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">Exceptions</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Flagged customer escalations, invoice PO discrepancies, duplicates, and failed workflow runs.
        </p>
      </div>

      <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] divide-y divide-slate-100 dark:divide-white/5">
        {items.map((item) => (
          <div
            key={item.id}
            onClick={() =>
              navigate(
                item.source === 'CUSTOMER_CASE'
                  ? '/flowpilot/customer-ops'
                  : item.source === 'SUPPLIER_INVOICE'
                    ? '/flowpilot/invoice-ops'
                    : '/flowpilot/runs'
              )
            }
            className="flex flex-wrap items-center justify-between gap-3 p-4 cursor-pointer hover:bg-slate-50/70 dark:hover:bg-white/5 transition text-xs"
          >
            <div className="flex items-start gap-3">
              <ExclamationTriangleIcon
                className={`size-4 shrink-0 mt-0.5 ${item.severity === 'HIGH' ? 'text-rose-500' : 'text-amber-500'}`}
              />
              <div>
                <p className="font-semibold text-slate-900 dark:text-white">{item.title}</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{item.detail}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-slate-100 dark:bg-white/10 px-2.5 py-0.5 text-[10px] font-semibold">
                {item.source}
              </span>
              <span className="rounded-full bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400 px-2.5 py-0.5 text-[10px] font-semibold">
                {item.status}
              </span>
            </div>
          </div>
        ))}
        {!items.length && (
          <div className="p-12 text-center text-xs text-slate-400">
            <CheckCircleIcon className="size-6 mx-auto mb-1.5 text-emerald-500" />
            No active exceptions — all workflows and reconciliations are clean.
          </div>
        )}
      </div>
    </div>
  )
}

export function ConnectorsPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const [intForm, setIntForm] = useState({ name: '', provider: 'GMAIL', category: 'INBOX', token: '' })
  const intQ = useQuery({ queryKey: ['fp-integrations'], queryFn: () => api.get<{ items: any[] }>('/flowpilot/integrations') })

  const addInt = useMutation({
    mutationFn: () =>
      api.post('/flowpilot/integrations', {
        name: intForm.name,
        provider: intForm.provider,
        category: intForm.category,
        credentials: intForm.token ? { token: intForm.token } : {},
      }),
    onSuccess: () => {
      toast.ok('Connector saved')
      setIntForm({ name: '', provider: 'GMAIL', category: 'INBOX', token: '' })
      void qc.invalidateQueries({ queryKey: ['fp-integrations'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">Connectors</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Connect email inboxes, e-commerce stores, accounting ledgers, and S3-compatible document storage.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            addInt.mutate()
          }}
          className="lg:col-span-5 rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-3 text-xs h-fit"
        >
          <div className="flex items-center gap-2">
            <LinkIcon className="size-4 text-[#1d7afc]" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Add Connector</h2>
          </div>
          <input
            placeholder="Connection label (e.g. Support Gmail)"
            value={intForm.name}
            onChange={(e) => setIntForm({ ...intForm, name: e.target.value })}
            className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2"
            required
          />
          <div className="grid grid-cols-2 gap-2">
            <select
              value={intForm.provider}
              onChange={(e) => setIntForm({ ...intForm, provider: e.target.value })}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080d1a] px-3 py-2"
            >
              <option value="GMAIL">Gmail API</option>
              <option value="OUTLOOK">Microsoft Graph</option>
              <option value="IMAP">IMAP</option>
              <option value="SHOPIFY">Shopify</option>
              <option value="WOOCOMMERCE">WooCommerce</option>
              <option value="ACCOUNTING">Accounting System</option>
              <option value="S3">S3 Object Storage</option>
            </select>
            <select
              value={intForm.category}
              onChange={(e) => setIntForm({ ...intForm, category: e.target.value })}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080d1a] px-3 py-2"
            >
              <option value="INBOX">Inbox</option>
              <option value="COMMERCE">Commerce</option>
              <option value="ACCOUNTING">Accounting</option>
              <option value="STORAGE">Storage</option>
            </select>
          </div>
          <input
            type="password"
            placeholder="API Key / OAuth Token (encrypted at rest)"
            value={intForm.token}
            onChange={(e) => setIntForm({ ...intForm, token: e.target.value })}
            className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-2"
          />
          <button
            type="submit"
            className="w-full rounded-xl bg-slate-900 dark:bg-[#1d7afc] text-white py-2 font-semibold"
          >
            Save Connector
          </button>
        </form>

        <div className="lg:col-span-7 rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-2.5 text-xs">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-2">
            Configured Connections ({intQ.data?.items?.length ?? 0})
          </h2>
          {(intQ.data?.items || []).map((i) => (
            <div
              key={i.id}
              className="flex items-center justify-between rounded-xl border border-slate-100 dark:border-white/10 px-4 py-3"
            >
              <div>
                <p className="font-semibold text-slate-900 dark:text-white">{i.name}</p>
                <p className="text-[11px] text-slate-400">
                  {i.provider} · {i.category}
                </p>
              </div>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                  i.status === 'CONNECTED'
                    ? 'bg-emerald-500/15 text-emerald-600'
                    : 'bg-amber-500/15 text-amber-600'
                }`}
              >
                {i.status}
              </span>
            </div>
          ))}
          {!intQ.data?.items?.length && (
            <p className="py-10 text-center text-slate-400">No connectors configured yet.</p>
          )}
        </div>
      </div>
    </div>
  )
}

export function DataSourcesPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const [supForm, setSupForm] = useState({ name: '', tax_id: '', email: '' })

  const supQ = useQuery({ queryKey: ['fp-suppliers'], queryFn: () => api.get<{ items: any[] }>('/flowpilot/invoice-ops/suppliers') })
  const poQ = useQuery({ queryKey: ['fp-pos'], queryFn: () => api.get<{ items: any[] }>('/flowpilot/invoice-ops/purchase-orders') })
  const polQ = useQuery({ queryKey: ['fp-policies'], queryFn: () => api.get<{ items: any[] }>('/flowpilot/customer-ops/policies') })

  const addSup = useMutation({
    mutationFn: () => api.post('/flowpilot/invoice-ops/suppliers', supForm),
    onSuccess: () => {
      toast.ok('Supplier added to Data Sources')
      setSupForm({ name: '', tax_id: '', email: '' })
      void qc.invalidateQueries({ queryKey: ['fp-suppliers'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">Data Sources &amp; Knowledge</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Verified suppliers, purchase orders, and refund policies used as grounding sources for AI drafts.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 text-xs">
        <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-3">
          <div className="flex items-center gap-2">
            <CircleStackIcon className="size-4 text-[#1d7afc]" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Suppliers ({supQ.data?.items?.length ?? 0})
            </h2>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              addSup.mutate()
            }}
            className="space-y-2"
          >
            <input
              placeholder="Supplier name"
              value={supForm.name}
              onChange={(e) => setSupForm({ ...supForm, name: e.target.value })}
              className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-1.5"
              required
            />
            <input
              placeholder="Tax ID / VAT #"
              value={supForm.tax_id}
              onChange={(e) => setSupForm({ ...supForm, tax_id: e.target.value })}
              className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-transparent px-3 py-1.5"
            />
            <button type="submit" className="w-full rounded-xl bg-slate-900 dark:bg-[#1d7afc] text-white py-1.5 font-semibold">
              Add Supplier
            </button>
          </form>
          <div className="space-y-1.5 max-h-56 overflow-y-auto pt-1">
            {(supQ.data?.items || []).map((s) => (
              <div key={s.id} className="rounded-xl bg-slate-50 dark:bg-white/5 px-3 py-2">
                <p className="font-semibold text-slate-900 dark:text-white">{s.name}</p>
                <p className="text-[11px] text-slate-400">{s.tax_id || 'No tax ID'}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Purchase Orders ({poQ.data?.items?.length ?? 0})
          </h2>
          <div className="space-y-2 max-h-80 overflow-y-auto">
            {(poQ.data?.items || []).map((po) => (
              <div key={po.id} className="flex justify-between rounded-xl bg-slate-50 dark:bg-white/5 px-3 py-2.5">
                <div>
                  <p className="font-mono font-semibold text-slate-900 dark:text-white">{po.po_number}</p>
                  <p className="text-[11px] text-slate-400">{po.supplier_name}</p>
                </div>
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  {po.currency} {Number(po.total_amount || 0).toLocaleString()}
                </span>
              </div>
            ))}
            {!poQ.data?.items?.length && <p className="py-8 text-center text-slate-400">No purchase orders yet.</p>}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-[#11192e] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Policy Knowledge Base ({polQ.data?.items?.length ?? 0})
          </h2>
          <div className="space-y-2 max-h-80 overflow-y-auto">
            {(polQ.data?.items || []).map((p) => (
              <div key={p.id} className="rounded-xl bg-slate-50 dark:bg-white/5 px-3 py-2.5 space-y-1">
                <p className="font-semibold text-slate-900 dark:text-white">{p.name}</p>
                <p className="text-[11px] text-slate-400">
                  {p.return_window_days}d window · Max auto-refund ${p.max_auto_refund_amount}
                </p>
              </div>
            ))}
            {!polQ.data?.items?.length && <p className="py-8 text-center text-slate-400">No refund policies configured.</p>}
          </div>
        </div>
      </div>
    </div>
  )
}
