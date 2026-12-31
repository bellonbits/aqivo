import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AreaChart, Area, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts'
import {
  Sparkles,
  Send,
  Plus,
  MessageSquare,
  Download,
  ShieldAlert,
  Database,
  Code2,
  TrendingUp,
  Cpu,
} from 'lucide-react'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'
import {
  PageHeader,
  MetricCard,
  ChartContainer,
  DataTable,
  StatusIndicator,
} from '@/components/analytics/AnalyticsUI'

interface AiTurn {
  id: string
  question: string
  timestamp: string
  answer: string
  factual_observation?: string
  recommendations?: string[]
  governed_metrics_used?: string[]
  query_trace?: { source_table: string; records_evaluated: number; deterministic: boolean }
  executed_sql?: string
  latency_ms?: number
  chart_rows?: any[]
}

interface SavedThread {
  id: string
  title: string
  turns: AiTurn[]
}

const SUGGESTED_QUESTIONS = [
  'What is our total revenue, expenses, and net margin by category?',
  'Which expense categories drove recent changes?',
  'What is our 6-month projected cash flow?',
  'Compare revenue vs expense performance across record types.',
]

const STORAGE_KEY = 'aqivo_ai_analyst_threads_v1'

export default function ForecastReportsAiPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const [activeTab, setActiveTab] = useState<'analyst' | 'forecast' | 'models'>('analyst')
  const [modelForm, setModelForm] = useState({ name: '', model_type: 'REGRESSION', dataset_id: '' })
  const [predResult, setPredResult] = useState<any | null>(null)
  const [scenario, setScenario] = useState<'base' | 'optimistic' | 'pessimistic'>('base')
  const [horizon, setHorizon] = useState(6)
  const [reportType, setReportType] = useState('PNL')
  const [exportFmt, setExportFmt] = useState('PDF')

  const [provider, setProvider] = useState('Aqivo Deterministic + LLM')
  const [selectedDataset, setSelectedDataset] = useState('tenant_records')
  const [question, setQuestion] = useState('')
  const [threads, setThreads] = useState<SavedThread[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      return raw ? JSON.parse(raw) : [{ id: 'default', title: 'Executive Analysis', turns: [] }]
    } catch {
      return [{ id: 'default', title: 'Executive Analysis', turns: [] }]
    }
  })
  const [activeThreadId, setActiveThreadId] = useState<string>(() => threads[0]?.id || 'default')

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(threads))
    } catch {
      /* ignore storage quota */
    }
  }, [threads])

  const dsQ = useQuery({ queryKey: ['bi-datasets', 'ai'], queryFn: () => api.get<{ items: any[] }>('/analytics-bi/datasets') })
  const mQ = useQuery({ queryKey: ['bi-metrics', 'ai'], queryFn: () => api.get<{ items: any[] }>('/analytics-bi/metrics') })
  const forecastQ = useQuery({
    queryKey: ['forecast', horizon, scenario],
    queryFn: () => api.get<any>('/analytics-intel/forecast', { horizon_months: horizon, scenario }),
  })
  const modelsQ = useQuery({
    queryKey: ['ml-models'],
    queryFn: () => api.get<{ items: any[] }>('/analytics-intel/models'),
  })
  const trainModelMut = useMutation({
    mutationFn: () =>
      api.post('/analytics-intel/models/train', {
        name: modelForm.name,
        model_type: modelForm.model_type,
        dataset_id: modelForm.dataset_id || null,
      }),
    onSuccess: () => {
      toast.ok('Model trained & evaluated on 80/20 time-ordered split')
      setModelForm({ name: '', model_type: 'REGRESSION', dataset_id: '' })
      void qc.invalidateQueries({ queryKey: ['ml-models'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })
  const deployModelMut = useMutation({
    mutationFn: (id: string) => api.post(`/analytics-intel/models/${id}/deploy`, {}),
    onSuccess: () => {
      toast.ok('Model promoted to DEPLOYED')
      void qc.invalidateQueries({ queryKey: ['ml-models'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })
  const predictModelMut = useMutation({
    mutationFn: (id: string) => api.post<any>(`/analytics-intel/models/${id}/predict`, { horizon_steps: 6 }),
    onSuccess: (res) => {
      setPredResult(res)
      toast.ok(`Generated ${res.predictions.length} predictions`)
    },
    onError: (e: Error) => toast.err(e.message),
  })
  const risksQ = useQuery({ queryKey: ['risks'], queryFn: () => api.get<{ items: any[] }>('/analytics-intel/risks') })

  const activeThread = threads.find((t) => t.id === activeThreadId) || threads[0]

  const askAiMut = useMutation({
    mutationFn: async (q: string) => {
      const t0 = performance.now()
      const sqlToRun = q.toLowerCase().includes('record type')
        ? 'SELECT record_type AS label, SUM(amount_usd) AS value FROM tenant_records GROUP BY record_type ORDER BY value DESC'
        : 'SELECT category AS label, SUM(amount_usd) AS value FROM tenant_records GROUP BY category ORDER BY value DESC'

      const [semanticRes, analystRes, sqlRes] = await Promise.allSettled([
        api.post<any>('/analytics-bi/ai/ask-semantic', { question: q }),
        api.post<any>('/analytics-intel/ai/ask', { question: q }),
        api.post<any>('/analytics-bi/queries/execute', { sql: sqlToRun }),
      ])

      const sem = semanticRes.status === 'fulfilled' ? semanticRes.value : {}
      const ana = analystRes.status === 'fulfilled' ? analystRes.value : {}
      const sqlData = sqlRes.status === 'fulfilled' ? sqlRes.value : null
      const elapsed = Math.round(performance.now() - t0)

      const turn: AiTurn = {
        id: String(Date.now()),
        question: q,
        timestamp: new Date().toLocaleTimeString(),
        answer: ana.answer || sem.factual_observation || 'No response generated.',
        factual_observation: sem.factual_observation,
        recommendations: ana.recommendations || [],
        governed_metrics_used: sem.governed_metrics_used || [],
        query_trace: sem.query_trace,
        executed_sql: sqlToRun,
        latency_ms: sqlData?.duration_ms ?? elapsed,
        chart_rows: (sqlData?.rows || []).map((r: any) => ({
          label: String(r.label || 'Other'),
          value: Number(r.value) || 0,
        })),
      }
      return turn
    },
    onSuccess: (turn) => {
      setThreads((prev) =>
        prev.map((t) =>
          t.id === activeThreadId
            ? { ...t, title: t.turns.length === 0 ? turn.question.slice(0, 32) : t.title, turns: [...t.turns, turn] }
            : t
        )
      )
      setQuestion('')
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const createNewThread = () => {
    const id = `thread_${Date.now()}`
    setThreads((prev) => [{ id, title: 'New Investigation', turns: [] }, ...prev])
    setActiveThreadId(id)
  }

  const exportTurnJson = (turn: AiTurn) => {
    const blob = new Blob([JSON.stringify(turn, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `aqivo-ai-insight-${turn.id}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  const handleExport = async () => {
    try {
      const token = localStorage.getItem('aqivo_token') || localStorage.getItem('token') || ''
      const res = await fetch('/api/v1/analytics-intel/reports/export', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        credentials: 'include',
        body: JSON.stringify({ report_type: reportType, export_format: exportFmt }),
      })
      if (!res.ok) throw new Error('Export failed')
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `aqivo_${reportType.toLowerCase()}.${exportFmt.toLowerCase()}`
      a.click()
      URL.revokeObjectURL(url)
      toast.ok(`Exported ${reportType} as ${exportFmt}`)
    } catch (e: any) {
      toast.err(e.message || 'Export failed')
    }
  }

  const combinedSeries = [...(forecastQ.data?.history || []), ...(forecastQ.data?.forecast || [])]
  const projectedNet = forecastQ.data?.projected_net_cash_flow ?? 0
  const risks = risksQ.data?.items || []

  return (
    <div className="space-y-5">
      <PageHeader
        title="AI Analyst & Decision Intelligence"
        description="Context-aware analytical assistant grounded in governed metrics, deterministic SQL execution, and multi-scenario forecasting."
        actions={
          <div className="inline-flex rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-0.5 text-xs font-medium">
            <button
              type="button"
              onClick={() => setActiveTab('analyst')}
              className={`inline-flex items-center gap-1.5 rounded px-3 py-1 ${
                activeTab === 'analyst' ? 'bg-[#0095D4] text-white' : 'text-[#718096]'
              }`}
            >
              <Sparkles className="size-3.5" /> AI Analyst
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('forecast')}
              className={`inline-flex items-center gap-1.5 rounded px-3 py-1 ${
                activeTab === 'forecast' ? 'bg-[#0095D4] text-white' : 'text-[#718096]'
              }`}
            >
              <TrendingUp className="size-3.5" /> Forecasting &amp; Reports
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('models')}
              className={`inline-flex items-center gap-1.5 rounded px-3 py-1 ${
                activeTab === 'models' ? 'bg-[#0095D4] text-white' : 'text-[#718096]'
              }`}
            >
              <Cpu className="size-3.5" /> Predictive ML Models
            </button>
          </div>
        }
      />

      {activeTab === 'analyst' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
          {/* LEFT CONVERSATION & CONTEXT SIDEBAR */}
          <div className="lg:col-span-3 rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-3.5 space-y-4 h-fit">
            <button
              type="button"
              onClick={createNewThread}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-md bg-[#0095D4] hover:bg-[#007eb5] text-white py-2 font-medium"
            >
              <Plus className="size-3.5" /> New Analysis Thread
            </button>

            <div className="space-y-1.5">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#718096]">Conversations</p>
              <div className="space-y-1 max-h-44 overflow-y-auto">
                {threads.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveThreadId(t.id)}
                    className={`flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left ${
                      t.id === activeThreadId
                        ? 'bg-[#00BFFF]/12 text-[#0095D4] font-semibold'
                        : 'text-[#718096] hover:bg-[#F7F9FC] dark:hover:bg-white/5'
                    }`}
                  >
                    <MessageSquare className="size-3.5 shrink-0" />
                    <span className="truncate">{t.title}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2 border-t border-[#E7ECF2] dark:border-white/10 pt-3">
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#718096]">
                Dataset Context
              </label>
              <select
                value={selectedDataset}
                onChange={(e) => setSelectedDataset(e.target.value)}
                className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2.5 py-1.5"
              >
                <option value="tenant_records">tenant_records (Verified)</option>
                {(dsQ.data?.items || []).map((d) => (
                  <option key={d.id} value={d.name}>{d.name} ({d.row_count} rows)</option>
                ))}
              </select>

              <label className="block text-[10px] font-semibold uppercase tracking-wider text-[#718096] pt-1">
                AI Provider
              </label>
              <select
                value={provider}
                onChange={(e) => setProvider(e.target.value)}
                className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2.5 py-1.5"
              >
                <option>Aqivo Deterministic + LLM</option>
                <option>Groq Llama-3.3-70B</option>
                <option>OpenAI GPT-4o</option>
                <option>Anthropic Claude 3.5</option>
              </select>

              <p className="text-[10px] text-[#718096] pt-1">
                Governed Metrics Loaded: <span className="font-semibold">{(mQ.data?.items || []).length}</span>
              </p>
            </div>
          </div>

          {/* MAIN CONVERSATIONAL ANALYTICS WORKSPACE */}
          <div className="lg:col-span-9 space-y-4">
            <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Database className="size-4 text-[#0095D4]" />
                  <span className="font-semibold text-sm">{activeThread?.title || 'AI Analyst'}</span>
                </div>
                <StatusIndicator status="success" label={`${provider} · Grounded`} />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {SUGGESTED_QUESTIONS.map((sq) => (
                  <button
                    key={sq}
                    type="button"
                    onClick={() => askAiMut.mutate(sq)}
                    className="rounded border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-2.5 py-1 text-[11px] text-[#718096] hover:border-[#0095D4] hover:text-[#172033] dark:hover:text-white"
                  >
                    {sq}
                  </button>
                ))}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  if (question.trim()) askAiMut.mutate(question.trim())
                }}
                className="flex gap-2"
              >
                <input
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder={`Ask a question about ${selectedDataset}...`}
                  className="flex-1 rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-3.5 py-2 outline-none focus:border-[#0095D4]"
                />
                <button
                  type="submit"
                  disabled={askAiMut.isPending}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#0095D4] hover:bg-[#007eb5] text-white px-4 py-2 font-medium disabled:opacity-50"
                >
                  <Send className="size-3.5" />
                  {askAiMut.isPending ? 'Querying...' : 'Ask'}
                </button>
              </form>
            </div>

            {/* Turns */}
            <div className="space-y-4">
              {(activeThread?.turns || []).map((turn) => (
                <div key={turn.id} className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2 border-b border-[#E7ECF2] dark:border-white/10 pb-2">
                    <p className="font-semibold text-sm text-[#172033] dark:text-white">{turn.question}</p>
                    <div className="flex items-center gap-2 text-[11px] text-[#718096]">
                      <span>{turn.latency_ms ?? 0} ms</span>
                      <button
                        type="button"
                        onClick={() => exportTurnJson(turn)}
                        className="inline-flex items-center gap-1 rounded border border-[#E7ECF2] dark:border-white/10 px-2 py-0.5 hover:text-[#172033] dark:hover:text-white"
                      >
                        <Download className="size-3" /> Export
                      </button>
                    </div>
                  </div>

                  {/* Observed vs Recommendation */}
                  <div className="space-y-2">
                    <span className="inline-block text-[10px] font-semibold uppercase tracking-wider text-[#0095D4]">
                      Observed Result
                    </span>
                    <p className="text-[#172033] dark:text-slate-200 leading-relaxed">{turn.answer}</p>
                    {turn.factual_observation && turn.factual_observation !== turn.answer && (
                      <p className="text-[11px] text-[#718096]">{turn.factual_observation}</p>
                    )}
                  </div>

                  {/* Generated Chart + Data Preview */}
                  {turn.chart_rows && turn.chart_rows.length > 0 && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                      <div className="h-44 rounded-md border border-[#E7ECF2] dark:border-white/10 p-2">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={turn.chart_rows.slice(0, 6)}>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.2)" />
                            <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#718096' }} />
                            <YAxis tick={{ fontSize: 10, fill: '#718096' }} />
                            <Tooltip />
                            <Bar dataKey="value" fill="#00BFFF" radius={[3, 3, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                      <DataTable
                        columns={[
                          { key: 'label', label: 'Group' },
                          { key: 'value', label: 'Value (USD)', align: 'right' },
                        ]}
                        rows={turn.chart_rows.slice(0, 5).map((r) => ({
                          label: r.label,
                          value: <span className="font-semibold tabular-nums">{r.value.toLocaleString()}</span>,
                        }))}
                      />
                    </div>
                  )}

                  {/* Recommendations */}
                  {turn.recommendations && turn.recommendations.length > 0 && (
                    <div className="rounded-md bg-[#F7F9FC] dark:bg-[#0B1220] border border-[#E7ECF2] dark:border-white/10 p-3 space-y-1">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-amber-600">
                        AI Recommendations
                      </span>
                      <ul className="list-disc pl-5 text-[#718096] dark:text-slate-300 space-y-0.5">
                        {turn.recommendations.map((rec, i) => (
                          <li key={i}>{rec}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Query Inspection Panel */}
                  <div className="rounded-md bg-[#F7F9FC] dark:bg-[#0B1220] border border-[#E7ECF2] dark:border-white/10 p-2.5 space-y-1 font-mono text-[10px] text-[#718096]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 font-semibold text-[#172033] dark:text-slate-300">
                        <Code2 className="size-3 text-[#0095D4]" /> Query Inspection &amp; Evidence
                      </span>
                      <span>
                        Source: {turn.query_trace?.source_table || 'tenant_records'} &middot; Records: {turn.query_trace?.records_evaluated ?? 0}
                      </span>
                    </div>
                    {turn.executed_sql && <p className="truncate">{turn.executed_sql}</p>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'forecast' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-0.5 text-[11px] font-medium">
              {(['base', 'optimistic', 'pessimistic'] as const).map((sc) => (
                <button
                  key={sc}
                  type="button"
                  onClick={() => setScenario(sc)}
                  className={`px-2.5 py-1 rounded capitalize ${
                    scenario === sc ? 'bg-[#0095D4] text-white' : 'text-[#718096]'
                  }`}
                >
                  {sc}
                </button>
              ))}
            </div>
            <select
              value={horizon}
              onChange={(e) => setHorizon(Number(e.target.value))}
              className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2.5 py-1.5 text-xs font-medium outline-none"
            >
              <option value={3}>3 months</option>
              <option value={6}>6 months</option>
              <option value={12}>12 months</option>
            </select>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <MetricCard
              label="Projected Net Cash Flow"
              value={projectedNet.toLocaleString()}
              comparison={`${horizon}-month ${scenario} scenario`}
              status={projectedNet >= 0 ? 'positive' : 'negative'}
            />
            <MetricCard label="Historical Periods" value={(forecastQ.data?.history || []).length} comparison="Verified actuals" />
            <MetricCard label="Forecast Horizon" value={`${horizon} mo`} comparison="Linear trend & seasonality" />
            <MetricCard
              label="Operational Risk Alerts"
              value={risks.length}
              status={risks.length > 0 ? 'negative' : 'positive'}
              comparison={risks.length > 0 ? 'Requires review' : 'No active alerts'}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-8">
              <ChartContainer title={`Revenue & Expense Trajectory (${scenario})`} subtitle="Historical actuals + forecast">
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={combinedSeries} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                      <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#718096' }} />
                      <YAxis tick={{ fontSize: 11, fill: '#718096' }} />
                      <Tooltip />
                      <Area type="monotone" dataKey="revenue" name="Revenue" stroke="#00BFFF" fill="#00BFFF" fillOpacity={0.18} strokeWidth={2} />
                      <Area type="monotone" dataKey="expense" name="Expenses" stroke="#172033" fill="#172033" fillOpacity={0.12} strokeWidth={2} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </ChartContainer>
            </div>

            <div className="lg:col-span-4 space-y-4">
              <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3 text-xs">
                <h2 className="text-sm font-semibold">Reporting Engine</h2>
                <select
                  value={reportType}
                  onChange={(e) => setReportType(e.target.value)}
                  className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-3 py-2"
                >
                  <option value="PNL">Profit &amp; Loss Statement</option>
                  <option value="BALANCE_SHEET">Balance Sheet</option>
                  <option value="CASH_FLOW">Cash Flow Statement</option>
                  <option value="SALES">Sales Intelligence Report</option>
                  <option value="EXPENSE">Expense Intelligence Report</option>
                </select>
                <select
                  value={exportFmt}
                  onChange={(e) => setExportFmt(e.target.value)}
                  className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-3 py-2"
                >
                  <option value="PDF">PDF Document (.pdf)</option>
                  <option value="XLSX">Excel Workbook (.xlsx)</option>
                  <option value="CSV">CSV Spreadsheet (.csv)</option>
                </select>
                <button
                  type="button"
                  onClick={() => void handleExport()}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-[#172033] dark:bg-white text-white dark:text-[#172033] py-2 font-medium"
                >
                  <Download className="size-3.5" /> Download Report
                </button>
              </div>

              <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    <ShieldAlert className="size-4 text-amber-500" /> Risk Alerts
                  </span>
                  <StatusIndicator status={risks.length > 0 ? 'warning' : 'success'} label={risks.length > 0 ? `${risks.length} active` : 'Clear'} />
                </div>
                {risks.map((r) => (
                  <div key={r.code} className="rounded-md border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 px-3 py-2 text-[11px]">
                    <p className="font-semibold">{r.title}</p>
                    <p className="text-[#718096] dark:text-slate-300">{r.detail}</p>
                  </div>
                ))}
                {risks.length === 0 && <p className="text-[11px] text-[#718096]">No active financial risk alerts.</p>}
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'models' && (
        <div className="space-y-4 text-xs">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              trainModelMut.mutate()
            }}
            className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 grid grid-cols-1 md:grid-cols-4 gap-2.5"
          >
            <input
              required
              placeholder="Model name (e.g. Revenue OLS v1)"
              value={modelForm.name}
              onChange={(e) => setModelForm({ ...modelForm, name: e.target.value })}
              className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-white/5 px-3 py-2"
            />
            <select
              value={modelForm.model_type}
              onChange={(e) => setModelForm({ ...modelForm, model_type: e.target.value })}
              className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-3 py-2"
            >
              <option value="REGRESSION">Regression (OLS Linear)</option>
              <option value="TIME_SERIES">Time-Series Trend</option>
              <option value="CLASSIFICATION">Risk Classification (Z-Score)</option>
            </select>
            <select
              value={modelForm.dataset_id}
              onChange={(e) => setModelForm({ ...modelForm, dataset_id: e.target.value })}
              className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-3 py-2"
            >
              <option value="">All Validated Tenant Records</option>
              {(dsQ.data?.items || []).map((ds: any) => (
                <option key={ds.id} value={ds.id}>
                  {ds.name} ({ds.row_count} rows)
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={trainModelMut.isPending}
              className="rounded-md bg-[#0095D4] hover:bg-[#007eb5] text-white px-4 py-2 font-semibold disabled:opacity-50"
            >
              {trainModelMut.isPending ? 'Training...' : 'Train & Evaluate Model'}
            </button>
          </form>

          <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3">
            <h3 className="text-sm font-semibold text-[#172033] dark:text-white">
              Model Registry &amp; Evaluation Comparison ({modelsQ.data?.items?.length ?? 0})
            </h3>
            <DataTable
              columns={[
                { key: 'name', label: 'Model' },
                { key: 'type', label: 'Type / Algorithm' },
                { key: 'metrics', label: 'Evaluation Metrics' },
                { key: 'status', label: 'Status' },
                { key: 'actions', label: 'Actions' },
              ]}
              rows={(modelsQ.data?.items ?? []).map((m: any) => ({
                name: (
                  <span key={m.id} className="font-semibold text-[#172033] dark:text-white">
                    {m.name} (v{m.version})
                  </span>
                ),
                type: `${m.model_type} · ${m.algorithm}`,
                metrics:
                  m.model_type === 'CLASSIFICATION'
                    ? `Acc ${m.metrics?.accuracy ?? 0} · F1 ${m.metrics?.f1_score ?? 0}`
                    : `RMSE ${m.metrics?.rmse ?? 0} · MAE ${m.metrics?.mae ?? 0} · R² ${m.metrics?.r_squared ?? 0}`,
                status: <StatusIndicator status={m.status === 'DEPLOYED' ? 'success' : 'neutral'} label={m.status} />,
                actions: (
                  <div className="flex items-center gap-2">
                    {m.status !== 'DEPLOYED' && (
                      <button
                        type="button"
                        onClick={() => deployModelMut.mutate(m.id)}
                        className="text-[#0095D4] font-medium hover:underline"
                      >
                        Deploy
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => predictModelMut.mutate(m.id)}
                      className="text-[#172033] dark:text-slate-200 font-medium hover:underline"
                    >
                      Predict
                    </button>
                  </div>
                ),
              }))}
              emptyTitle="No trained models yet — train one above on your ingested records"
            />
          </div>

          {predResult && (
            <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3">
              <h3 className="text-sm font-semibold text-[#172033] dark:text-white">
                Predictions: {predResult.model_name} (v{predResult.version})
              </h3>
              <div className="grid grid-cols-2 md:grid-cols-6 gap-2.5">
                {predResult.predictions.map((p: any) => (
                  <div key={p.step} className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] p-2.5">
                    <p className="text-[10px] text-[#718096]">Step +{p.step}</p>
                    <p className="font-semibold text-[#172033] dark:text-white">{p.predicted_value}</p>
                    {p.ci_lower !== undefined && (
                      <p className="text-[10px] text-[#718096]">
                        CI: [{p.ci_lower}, {p.ci_upper}]
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
