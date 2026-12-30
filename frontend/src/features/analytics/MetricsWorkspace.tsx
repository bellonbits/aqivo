import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Search, Plus, CheckCircle2, Eye } from 'lucide-react'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'
import {
  MetricCard,
  DataTable,
  StatusIndicator,
  ConfigurationDrawer,
} from '@/components/analytics/AnalyticsUI'

const METRIC_CATEGORIES = [
  'All',
  'Revenue',
  'Profitability',
  'Sales',
  'Customers',
  'Marketing',
  'Operations',
  'Finance',
  'Product performance',
  'Custom',
] as const

export default function MetricsWorkspace() {
  const qc = useQueryClient()
  const toast = useToast()

  const [search, setSearch] = useState('')
  const [category, setCategory] = useState<string>('All')
  const [selectedMetric, setSelectedMetric] = useState<any | null>(null)
  const [previewResult, setPreviewResult] = useState<string | null>(null)

  const [mForm, setMForm] = useState({
    name: '',
    metric_key: '',
    description: '',
    formula: 'SUM(amount_usd)',
    aggregation: 'SUM',
    unit: 'USD',
    category: 'Revenue',
  })

  const mQ = useQuery({ queryKey: ['bi-metrics'], queryFn: () => api.get<{ items: any[] }>('/analytics-bi/metrics') })

  const createMetric = useMutation({
    mutationFn: () =>
      api.post('/analytics-bi/metrics', {
        name: mForm.name,
        metric_key: mForm.metric_key,
        description: `[${mForm.category}] ${mForm.description}`.trim(),
        formula: mForm.formula,
        aggregation: mForm.aggregation,
        unit: mForm.unit,
      }),
    onSuccess: () => {
      toast.ok('Metric saved as draft')
      setMForm({ name: '', metric_key: '', description: '', formula: 'SUM(amount_usd)', aggregation: 'SUM', unit: 'USD', category: 'Revenue' })
      setPreviewResult(null)
      void qc.invalidateQueries({ queryKey: ['bi-metrics'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const approveMetric = useMutation({
    mutationFn: (id: string) => api.post(`/analytics-bi/metrics/${id}/approve`, {}),
    onSuccess: () => {
      toast.ok('Metric published as governed standard')
      void qc.invalidateQueries({ queryKey: ['bi-metrics'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const previewMut = useMutation({
    mutationFn: () => api.post<any>('/analytics-bi/queries/execute', { sql: `SELECT ${mForm.formula} AS val FROM tenant_records` }),
    onSuccess: (res) => {
      const val = res?.rows?.[0]?.val ?? 0
      setPreviewResult(`${Number(val).toLocaleString()} ${mForm.unit}`)
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const metrics = mQ.data?.items || []
  const approvedCount = metrics.filter((m) => m.approval_status === 'APPROVED').length
  const draftCount = metrics.length - approvedCount

  const filtered = useMemo(() => {
    return metrics.filter((m) => {
      const matchesCat = category === 'All' || String(m.description || '').toLowerCase().includes(`[${category.toLowerCase()}]`)
      const matchesQ = !search.trim() || `${m.name} ${m.metric_key} ${m.formula}`.toLowerCase().includes(search.toLowerCase())
      return matchesCat && matchesQ
    })
  }, [metrics, category, search])

  return (
    <div className="space-y-4 text-xs">
      {/* Metrics Overview */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard label="Total Metrics" value={metrics.length} comparison="Semantic catalog" />
        <MetricCard label="Published (Governed)" value={approvedCount} status="positive" comparison="Approved for AI & BI" />
        <MetricCard label="Draft / Pending Review" value={draftCount} status={draftCount > 0 ? 'neutral' : 'positive'} comparison="Awaiting sign-off" />
        <MetricCard label="Categories" value={9} comparison="Standardized domains" />
      </div>

      {/* Category Filter + Search */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1">
          {METRIC_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`rounded-md px-2.5 py-1 text-[11px] font-medium ${
                category === cat ? 'bg-[#0095D4] text-white' : 'bg-white dark:bg-[#101A2B] border border-[#E7ECF2] dark:border-white/10 text-[#718096]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
        <div className="relative">
          <Search className="size-3.5 text-[#718096] absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search metrics..."
            className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] pl-8 pr-3 py-1.5 w-48 outline-none"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Visual Metric Builder */}
        <form
          onSubmit={(e) => {
            e.preventDefault()
            createMetric.mutate()
          }}
          className="lg:col-span-4 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3 h-fit"
        >
          <h2 className="text-sm font-semibold">Visual Metric Builder</h2>
          <input
            placeholder="Metric name (e.g. Gross Revenue)"
            value={mForm.name}
            onChange={(e) => setMForm({ ...mForm, name: e.target.value })}
            className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2"
            required
          />
          <input
            placeholder="metric_key (snake_case)"
            value={mForm.metric_key}
            onChange={(e) => setMForm({ ...mForm, metric_key: e.target.value })}
            className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2 font-mono"
            required
          />
          <div className="grid grid-cols-2 gap-2">
            <select
              value={mForm.category}
              onChange={(e) => setMForm({ ...mForm, category: e.target.value })}
              className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-2.5 py-2"
            >
              {METRIC_CATEGORIES.filter((c) => c !== 'All').map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <select
              value={mForm.aggregation}
              onChange={(e) => setMForm({ ...mForm, aggregation: e.target.value, formula: `${e.target.value}(amount_usd)` })}
              className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#0B1220] px-2.5 py-2"
            >
              <option value="SUM">SUM</option>
              <option value="AVG">AVG</option>
              <option value="COUNT">COUNT</option>
              <option value="MIN">MIN</option>
              <option value="MAX">MAX</option>
            </select>
          </div>
          <input
            placeholder="SQL expression (e.g. SUM(amount_usd))"
            value={mForm.formula}
            onChange={(e) => setMForm({ ...mForm, formula: e.target.value })}
            className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2 font-mono"
            required
          />
          <input
            placeholder="Business definition..."
            value={mForm.description}
            onChange={(e) => setMForm({ ...mForm, description: e.target.value })}
            className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-transparent px-3 py-2"
          />
          {previewResult && (
            <div className="rounded bg-[#F7F9FC] dark:bg-[#0B1220] p-2.5 text-[11px] flex justify-between">
              <span className="text-[#718096]">Live Preview:</span>
              <span className="font-semibold text-[#0095D4]">{previewResult}</span>
            </div>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => previewMut.mutate()}
              className="flex-1 inline-flex items-center justify-center gap-1 rounded-md border border-[#E7ECF2] dark:border-white/10 py-2 font-medium"
            >
              <Eye className="size-3.5" /> Preview
            </button>
            <button type="submit" className="flex-1 inline-flex items-center justify-center gap-1 rounded-md bg-[#0095D4] text-white py-2 font-semibold">
              <Plus className="size-3.5" /> Save Draft
            </button>
          </div>
        </form>

        {/* Registry Table */}
        <div className="lg:col-span-8">
          <DataTable
            columns={[
              { key: 'name', label: 'Metric' },
              { key: 'formula', label: 'Formula' },
              { key: 'agg', label: 'Aggregation' },
              { key: 'status', label: 'Status' },
              { key: 'action', label: 'Action', align: 'right' },
            ]}
            rows={filtered.map((m) => ({
              name: (
                <button type="button" onClick={() => setSelectedMetric(m)} className="text-left hover:text-[#0095D4]">
                  <p className="font-semibold">{m.name}</p>
                  <p className="font-mono text-[10px] text-[#0095D4]">{m.metric_key}</p>
                </button>
              ),
              formula: <span className="font-mono text-[11px]">{m.formula}</span>,
              agg: <span className="font-mono text-[11px]">{m.aggregation || 'SUM'}</span>,
              status: <StatusIndicator status={m.approval_status === 'APPROVED' ? 'success' : 'warning'} label={m.approval_status} />,
              action:
                m.approval_status === 'APPROVED' ? (
                  <button type="button" onClick={() => setSelectedMetric(m)} className="text-[11px] text-[#0095D4] font-medium">
                    Details
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => approveMetric.mutate(m.id)}
                    className="inline-flex items-center gap-1 rounded bg-[#0095D4] text-white px-2.5 py-1 text-[11px] font-semibold"
                  >
                    <CheckCircle2 className="size-3" /> Publish
                  </button>
                ),
            }))}
            emptyTitle="No semantic metrics match"
            emptyDescription="Build a governed metric on the left to standardize KPI definitions."
          />
        </div>
      </div>

      {/* Metric Detail Drawer */}
      <ConfigurationDrawer
        open={Boolean(selectedMetric)}
        title={selectedMetric ? `Metric Definition — ${selectedMetric.name}` : 'Metric'}
        subtitle={selectedMetric?.metric_key}
        onClose={() => setSelectedMetric(null)}
      >
        {selectedMetric && (
          <div className="space-y-3 text-xs">
            <div>
              <p className="text-[11px] font-medium text-[#718096]">Business Definition</p>
              <p className="mt-0.5">{selectedMetric.description || 'Standardized tenant metric.'}</p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-[#718096]">Formula</p>
              <pre className="mt-1 rounded bg-[#F7F9FC] dark:bg-[#0B1220] p-2.5 font-mono text-[11px]">{selectedMetric.formula}</pre>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <p className="text-[11px] font-medium text-[#718096]">Aggregation</p>
                <p className="font-semibold mt-0.5">{selectedMetric.aggregation}</p>
              </div>
              <div>
                <p className="text-[11px] font-medium text-[#718096]">Unit</p>
                <p className="font-semibold mt-0.5">{selectedMetric.unit || 'USD'}</p>
              </div>
            </div>
            <div>
              <p className="text-[11px] font-medium text-[#718096]">Source Table</p>
              <p className="font-mono mt-0.5">tenant_records (ingested_records)</p>
            </div>
          </div>
        )}
      </ConfigurationDrawer>
    </div>
  )
}
