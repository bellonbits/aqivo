import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useMutation, useQuery } from '@tanstack/react-query'
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts'
import {
  Archive,
  Bookmark,
  BookOpen,
  Check,
  Code2,
  Copy,
  Database,
  History,
  Lightbulb,
  Play,
  Plus,
  RefreshCw,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Trash2,
} from 'lucide-react'
import { useToast } from '@/hooks/useToast'
import { fmtDate } from '@/lib/format'
import ReportsWorkspace from '@/features/analytics/ReportsWorkspace'
import {
  PageHeader,
  MetricCard,
  ChartContainer,
  DataTable,
  StatusIndicator,
  EmptyState,
} from '@/components/analytics/AnalyticsUI'
import type {
  AiAnalystTab,
  AiTurn,
  KnowledgeNote,
  SavedAnalysisItem,
  SavedThread,
} from '@/features/ai-analyst/types'
import {
  aiAnalystApi,
  loadInsightStates,
  loadKnowledgeNotes,
  loadSavedAnalyses,
  loadThreads,
  saveInsightStates,
  saveKnowledgeNotes,
  saveSavedAnalyses,
  saveThreads,
} from '@/features/ai-analyst/services/aiAnalystApi'

const AI_TABS: Array<{ id: AiAnalystTab; label: string; path: string }> = [
  { id: 'home', label: 'Home', path: '/analytics-suite/ai-analyst' },
  { id: 'chat', label: 'Chat', path: '/analytics-suite/ai-analyst/chat' },
  { id: 'history', label: 'History', path: '/analytics-suite/ai-analyst/history' },
  { id: 'saved', label: 'Saved', path: '/analytics-suite/ai-analyst/saved' },
  { id: 'insights', label: 'Insights', path: '/analytics-suite/ai-analyst/insights' },
  { id: 'reports', label: 'Reports', path: '/analytics-suite/ai-analyst/reports' },
  { id: 'queries', label: 'Query Explorer', path: '/analytics-suite/ai-analyst/queries' },
  { id: 'knowledge', label: 'Knowledge', path: '/analytics-suite/ai-analyst/knowledge' },
  { id: 'settings', label: 'Settings', path: '/analytics-suite/ai-analyst/settings' },
]

function aiTabFromPath(pathname: string): AiAnalystTab {
  if (pathname.endsWith('/chat')) return 'chat'
  if (pathname.endsWith('/history')) return 'history'
  if (pathname.endsWith('/saved')) return 'saved'
  if (pathname.endsWith('/insights')) return 'insights'
  if (pathname.endsWith('/reports')) return 'reports'
  if (pathname.endsWith('/queries')) return 'queries'
  if (pathname.endsWith('/knowledge')) return 'knowledge'
  if (pathname.endsWith('/settings')) return 'settings'
  return 'home'
}

const SUGGESTED_GROUPS: Array<{ category: string; questions: string[] }> = [
  {
    category: 'Executive Intelligence',
    questions: [
      'Summarise our current revenue, expenses, and net margin.',
      'Which areas require management attention?',
    ],
  },
  {
    category: 'Financial Intelligence',
    questions: [
      'What is our total revenue, expenses, and net margin by category?',
      'Compare revenue vs expense performance across record types.',
    ],
  },
  {
    category: 'Commercial Intelligence',
    questions: [
      'Which categories generated the most revenue?',
      'Break down financial activity by category.',
    ],
  },
  {
    category: 'Predictive Intelligence',
    questions: [
      'What is our 6-month projected cash flow?',
      'What financial risks or anomalies were detected?',
    ],
  },
]

export default function AiAnalystPage() {
  const toast = useToast()
  const loc = useLocation()
  const navigate = useNavigate()
  const [tab, setTab] = useState<AiAnalystTab>(() => aiTabFromPath(loc.pathname))

  useEffect(() => {
    setTab(aiTabFromPath(loc.pathname))
  }, [loc.pathname])

  const [threads, setThreads] = useState<SavedThread[]>(() => loadThreads())
  const [activeThreadId, setActiveThreadId] = useState<string>(() => threads[0]?.id || 'default')
  const [question, setQuestion] = useState('')
  const [historySearch, setHistorySearch] = useState('')
  const [savedAnalyses, setSavedAnalyses] = useState<SavedAnalysisItem[]>(() => loadSavedAnalyses())
  const [insightStates, setInsightStates] = useState<Record<string, string>>(() => loadInsightStates())
  const [knowledgeNotes, setKnowledgeNotes] = useState<KnowledgeNote[]>(() => loadKnowledgeNotes())
  const [noteForm, setNoteForm] = useState({ category: 'Metric Definition', term: '', definition: '' })
  const [sqlInput, setSqlInput] = useState(
    'SELECT category, record_type, SUM(amount_usd) AS total_amount FROM tenant_records GROUP BY category, record_type ORDER BY total_amount DESC'
  )
  const [sqlSaveName, setSqlSaveName] = useState('')
  const [sqlResult, setSqlResult] = useState<{
    columns: string[]
    rows: Array<Record<string, unknown>>
    row_count: number
    duration_ms: number
  } | null>(null)

  useEffect(() => {
    saveThreads(threads)
  }, [threads])

  const dsQ = useQuery({ queryKey: ['ai-datasets'], queryFn: () => aiAnalystApi.listDatasets() })
  const metricsQ = useQuery({ queryKey: ['ai-metrics'], queryFn: () => aiAnalystApi.listMetrics() })
  const queriesQ = useQuery({ queryKey: ['ai-saved-queries'], queryFn: () => aiAnalystApi.listSavedQueries() })
  const overviewQ = useQuery({ queryKey: ['ai-exec-overview'], queryFn: () => aiAnalystApi.getExecutiveOverview(30) })

  const activeThread = useMemo(
    () => threads.find((t) => t.id === activeThreadId) || threads[0],
    [threads, activeThreadId]
  )

  const askMut = useMutation({
    mutationFn: async (q: string) => {
      const t0 = performance.now()
      const sqlToRun = q.toLowerCase().includes('record type')
        ? 'SELECT record_type AS label, SUM(amount_usd) AS value FROM tenant_records GROUP BY record_type ORDER BY value DESC'
        : 'SELECT category AS label, SUM(amount_usd) AS value FROM tenant_records GROUP BY category ORDER BY value DESC'

      const [semanticRes, analystRes, sqlRes] = await Promise.allSettled([
        aiAnalystApi.askSemantic(q),
        aiAnalystApi.askFinancial(q),
        aiAnalystApi.executeSql(sqlToRun),
      ])

      const sem = semanticRes.status === 'fulfilled' ? semanticRes.value : {}
      const ana = analystRes.status === 'fulfilled' ? analystRes.value : {}
      const sqlData = sqlRes.status === 'fulfilled' ? sqlRes.value : null
      const elapsed = Math.round(performance.now() - t0)

      const turn: AiTurn = {
        id: `turn-${Date.now()}`,
        question: q,
        timestamp: new Date().toISOString(),
        answer: ana.answer || sem.factual_observation || 'Unable to generate a grounded response from the backend.',
        factual_observation: sem.factual_observation,
        recommendations: ana.recommendations || sem.recommendations || [],
        governed_metrics_used: sem.governed_metrics_used || [],
        query_trace: sem.query_trace,
        executed_sql: sem.executed_sql || sqlToRun,
        latency_ms: sem.latency_ms ?? sqlData?.duration_ms ?? elapsed,
        chart_rows:
          Array.isArray(sem.chart_rows) && sem.chart_rows.length > 0
            ? sem.chart_rows.map((r: any) => ({
                label: String(r.category || r.label || 'Other'),
                value: Number(r.revenue || r.expenses || r.value || 0),
              }))
            : (sqlData?.rows || []).map((r) => ({
                label: String(r.label || 'Other'),
                value: Number(r.value) || 0,
              })),
        feedback: null,
        error: semanticRes.status === 'rejected' && analystRes.status === 'rejected' ? 'Backend AI endpoints failed' : null,
      }
      return turn
    },
    onSuccess: (turn) => {
      setThreads((prev) =>
        prev.map((t) =>
          t.id === activeThreadId
            ? {
                ...t,
                title: t.turns.length === 0 ? turn.question.slice(0, 42) : t.title,
                updatedAt: new Date().toISOString(),
                turns: [...t.turns, turn],
              }
            : t
        )
      )
      setQuestion('')
      if (tab === 'home') {
        setTab('chat')
        navigate('/analytics-suite/ai-analyst/chat')
      }
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const sqlMut = useMutation({
    mutationFn: () => aiAnalystApi.executeSql(sqlInput, sqlSaveName.trim() || undefined),
    onSuccess: (res) => {
      setSqlResult(res)
      if (sqlSaveName.trim()) {
        setSqlSaveName('')
        queriesQ.refetch()
      }
      toast.ok(`Executed query (${res.row_count} rows in ${res.duration_ms}ms)`)
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const createNewThread = () => {
    const id = `thread-${Date.now()}`
    const next: SavedThread = {
      id,
      title: 'New Investigation',
      archived: false,
      updatedAt: new Date().toISOString(),
      turns: [],
    }
    setThreads((prev) => [next, ...prev])
    setActiveThreadId(id)
    setTab('chat')
    navigate('/analytics-suite/ai-analyst/chat')
  }

  const saveTurnAsAnalysis = (turn: AiTurn) => {
    const item: SavedAnalysisItem = {
      id: `saved-${Date.now()}`,
      name: turn.question.slice(0, 60),
      itemType: 'CONVERSATION_TURN',
      questionOrSql: turn.question,
      snapshotSummary: turn.factual_observation || turn.answer.slice(0, 140),
      createdAt: new Date().toISOString(),
    }
    const next = [item, ...savedAnalyses]
    setSavedAnalyses(next)
    saveSavedAnalyses(next)
    toast.ok('Analysis saved')
  }

  const setTurnFeedback = (turnId: string, fb: 'up' | 'down') => {
    setThreads((prev) =>
      prev.map((t) =>
        t.id === activeThreadId
          ? { ...t, turns: t.turns.map((x) => (x.id === turnId ? { ...x, feedback: fb } : x)) }
          : t
      )
    )
  }

  const addKnowledgeNote = () => {
    if (!noteForm.term.trim() || !noteForm.definition.trim()) {
      toast.err('Term and definition are required')
      return
    }
    const item: KnowledgeNote = {
      id: `kn-${Date.now()}`,
      category: noteForm.category,
      term: noteForm.term.trim(),
      definition: noteForm.definition.trim(),
      updatedAt: new Date().toISOString(),
    }
    const next = [item, ...knowledgeNotes]
    setKnowledgeNotes(next)
    saveKnowledgeNotes(next)
    setNoteForm({ category: 'Metric Definition', term: '', definition: '' })
    toast.ok('Business term added')
  }

  const insights = overviewQ.data?.insights || []
  const datasets = dsQ.data?.items || []
  const metrics = metricsQ.data?.items || []

  const submitQuestion = (qText?: string) => {
    const q = (qText ?? question).trim()
    if (!q || askMut.isPending) return
    askMut.mutate(q)
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="AI Analyst"
        description="Conversational business intelligence grounded in governed metrics, authorized datasets, and read-only SQL traces."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={createNewThread}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#0095D4] hover:bg-[#007eb5] text-white px-3 py-1.5 text-xs font-semibold"
            >
              <Plus className="size-3.5" /> New Conversation
            </button>
          </div>
        }
      />

      {/* Route-synced AI Analyst Sub-Navigation */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-[#E7ECF2] dark:border-white/10 pb-2">
        {AI_TABS.map((t) => {
          const active = tab === t.id
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id)
                navigate(t.path)
              }}
              className={`shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? 'bg-[#00BFFF]/15 text-[#0095D4] dark:text-[#02CCFE]'
                  : 'text-[#718096] hover:text-[#172033] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/5'
              }`}
            >
              {t.label}
            </button>
          )
        })}
      </div>

      {/* 1. AI ANALYST HOME */}
      {tab === 'home' && (
        <div className="space-y-5">
          <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="size-5 text-[#0095D4]" />
                <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Ask Aqivo AI Analyst</h2>
              </div>
              <StatusIndicator status="success" label="Grounded in Verified Tenant Data" />
            </div>
            <div className="flex gap-2">
              <input
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && submitQuestion()}
                placeholder="Ask a question about revenue, expenses, categories, or cash flow..."
                className="flex-1 rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-3 py-2 text-xs outline-none"
              />
              <button
                type="button"
                disabled={!question.trim() || askMut.isPending}
                onClick={() => submitQuestion()}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#0095D4] hover:bg-[#007eb5] text-white px-4 py-2 text-xs font-semibold disabled:opacity-50"
              >
                <Send className="size-3.5" />
                {askMut.isPending ? 'Analyzing...' : 'Ask'}
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
              {SUGGESTED_GROUPS.map((grp) => (
                <div key={grp.category} className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] p-3 space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#0095D4]">{grp.category}</div>
                  <div className="space-y-1.5">
                    {grp.questions.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => submitQuestion(q)}
                        className="block w-full text-left text-xs text-[#172033] dark:text-white hover:text-[#0095D4] transition-colors"
                      >
                        → {q}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <MetricCard label="Authorized Datasets" value={datasets.length} comparison="Available for querying" />
            <MetricCard label="Governed Metrics" value={metrics.length} comparison="Approved semantic definitions" />
            <MetricCard label="Conversations" value={threads.filter((t) => !t.archived).length} comparison={`${savedAnalyses.length} saved analyses`} />
            <MetricCard label="Active Insights" value={insights.length} comparison="Observed business signals" />
          </div>
        </div>
      )}

      {/* 2. CONVERSATIONAL ANALYTICS */}
      {tab === 'chat' && (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
          <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#172033] dark:text-white">Threads</span>
              <button type="button" onClick={createNewThread} className="text-[11px] text-[#0095D4] hover:underline">
                + New
              </button>
            </div>
            <div className="space-y-1 max-h-[520px] overflow-y-auto">
              {threads.filter((t) => !t.archived).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveThreadId(t.id)}
                  className={`w-full text-left rounded-md px-2.5 py-2 text-xs transition-colors ${
                    t.id === activeThreadId
                      ? 'bg-[#00BFFF]/15 text-[#0095D4] font-medium'
                      : 'text-[#718096] hover:bg-black/5 dark:hover:bg-white/5'
                  }`}
                >
                  <div className="truncate">{t.title}</div>
                  <div className="text-[10px] opacity-75">{t.turns.length} turns</div>
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-3 space-y-4">
            <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-4 min-h-[420px]">
              {activeThread?.turns.length ? (
                activeThread.turns.map((turn) => (
                  <div key={turn.id} className="space-y-3 border-b border-[#E7ECF2] dark:border-white/10 pb-4 last:border-b-0">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#172033] dark:text-white">{turn.question}</span>
                      <span className="text-[10px] text-[#718096]">{fmtDate(turn.timestamp)}</span>
                    </div>

                    <div className="rounded-md bg-[#F7F9FC] dark:bg-[#0B1220] p-3 text-xs text-[#172033] dark:text-white space-y-2">
                      <p>{turn.answer}</p>
                      {turn.factual_observation && turn.factual_observation !== turn.answer && (
                        <p className="text-[#0095D4] font-medium">{turn.factual_observation}</p>
                      )}
                      {turn.query_trace && (
                        <div className="text-[10px] text-[#718096] font-mono">
                          Source: {turn.query_trace.source_table} · {turn.query_trace.records_evaluated} verified records · {turn.latency_ms ?? 0}ms
                          {turn.governed_metrics_used?.length ? ` · Metrics: ${turn.governed_metrics_used.join(', ')}` : ''}
                        </div>
                      )}
                    </div>

                    {turn.chart_rows && turn.chart_rows.length > 0 && (
                      <div className="h-48">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={turn.chart_rows.slice(0, 8)}>
                            <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                            <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#718096' }} />
                            <YAxis
                              width={56}
                              tick={{ fontSize: 10, fill: '#718096' }}
                              tickFormatter={(v: number) =>
                                Math.abs(v) >= 1_000_000
                                  ? `${(v / 1_000_000).toFixed(1)}M`
                                  : Math.abs(v) >= 1_000
                                    ? `${(v / 1_000).toFixed(0)}K`
                                    : String(v)
                              }
                            />
                            <Tooltip formatter={(v: any) => Number(v).toLocaleString()} />
                            <Bar dataKey="value" name="Amount" fill="#00BFFF" radius={[4, 4, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    )}

                    {turn.executed_sql && (
                      <div className="rounded bg-[#0B1220] text-[#02CCFE] p-2.5 font-mono text-[11px] overflow-x-auto">
                        {turn.executed_sql}
                      </div>
                    )}

                    {turn.recommendations && turn.recommendations.length > 0 && (
                      <ul className="list-disc pl-4 text-[11px] text-[#718096] space-y-0.5">
                        {turn.recommendations.map((rec, i) => (
                          <li key={i}>{rec}</li>
                        ))}
                      </ul>
                    )}

                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#718096]">
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(turn.answer)
                          toast.ok('Copied response')
                        }}
                        className="inline-flex items-center gap-1 hover:text-[#172033] dark:hover:text-white"
                      >
                        <Copy className="size-3" /> Copy
                      </button>
                      <button
                        type="button"
                        onClick={() => saveTurnAsAnalysis(turn)}
                        className="inline-flex items-center gap-1 hover:text-[#0095D4]"
                      >
                        <Bookmark className="size-3" /> Save Analysis
                      </button>
                      <button
                        type="button"
                        onClick={() => submitQuestion(turn.question)}
                        className="inline-flex items-center gap-1 hover:text-[#0095D4]"
                      >
                        <RefreshCw className="size-3" /> Retry
                      </button>
                      <button
                        type="button"
                        onClick={() => setTurnFeedback(turn.id, 'up')}
                        className={`inline-flex items-center gap-1 ${turn.feedback === 'up' ? 'text-emerald-600' : ''}`}
                      >
                        <ThumbsUp className="size-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setTurnFeedback(turn.id, 'down')}
                        className={`inline-flex items-center gap-1 ${turn.feedback === 'down' ? 'text-rose-500' : ''}`}
                      >
                        <ThumbsDown className="size-3" />
                      </button>
                    </div>
                  </div>
                ))
              ) : (
                <EmptyState
                  title="Start an analytical conversation"
                  description="Ask a business question below. Responses are grounded in verified tenant records and governed metrics."
                />
              )}
            </div>

            <div className="flex gap-2">
              <input
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && submitQuestion()}
                placeholder="Ask follow-up question..."
                className="flex-1 rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-3 py-2 text-xs outline-none"
              />
              <button
                type="button"
                disabled={!question.trim() || askMut.isPending}
                onClick={() => submitQuestion()}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#0095D4] hover:bg-[#007eb5] text-white px-4 py-2 text-xs font-semibold disabled:opacity-50"
              >
                <Send className="size-3.5" />
                {askMut.isPending ? 'Thinking...' : 'Send'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3. CONVERSATION HISTORY */}
      {tab === 'history' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#172033] dark:text-white flex items-center gap-1.5">
              <History className="size-4 text-[#0095D4]" /> Conversation History
            </h2>
            <input
              value={historySearch}
              onChange={(e) => setHistorySearch(e.target.value)}
              placeholder="Search conversations..."
              className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-3 py-1.5 text-xs outline-none w-56"
            />
          </div>
          <DataTable
            columns={[
              { key: 'title', label: 'Conversation' },
              { key: 'turns', label: 'Turns', align: 'right' },
              { key: 'status', label: 'Status' },
              { key: 'updated', label: 'Last Activity', align: 'right' },
              { key: 'actions', label: 'Actions', align: 'right' },
            ]}
            rows={threads
              .filter((t) => !historySearch.trim() || t.title.toLowerCase().includes(historySearch.toLowerCase()))
              .map((t) => ({
                title: <span className="font-medium">{t.title}</span>,
                turns: t.turns.length,
                status: <StatusIndicator status={t.archived ? 'neutral' : 'success'} label={t.archived ? 'Archived' : 'Active'} />,
                updated: <span className="text-[#718096]">{fmtDate(t.updatedAt)}</span>,
                actions: (
                  <div className="inline-flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveThreadId(t.id)
                        setTab('chat')
                        navigate('/analytics-suite/ai-analyst/chat')
                      }}
                      className="text-[#0095D4] hover:underline font-medium"
                    >
                      Open
                    </button>
                    <button
                      type="button"
                      onClick={() => setThreads((prev) => prev.map((x) => (x.id === t.id ? { ...x, archived: !x.archived } : x)))}
                      className="text-[#718096]"
                    >
                      <Archive className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setThreads((prev) => prev.filter((x) => x.id !== t.id))}
                      className="text-rose-500"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                ),
              }))}
          />
        </div>
      )}

      {/* 4. SAVED ANALYSES */}
      {tab === 'saved' && (
        <DataTable
          columns={[
            { key: 'name', label: 'Saved Analysis' },
            { key: 'type', label: 'Type' },
            { key: 'summary', label: 'Snapshot Result' },
            { key: 'date', label: 'Saved At', align: 'right' },
            { key: 'action', label: 'Actions', align: 'right' },
          ]}
          rows={savedAnalyses.map((s) => ({
            name: <span className="font-medium">{s.name}</span>,
            type: <StatusIndicator status="neutral" label={s.itemType} />,
            summary: <span className="text-[#718096] text-[11px]">{s.snapshotSummary}</span>,
            date: <span className="text-[#718096]">{fmtDate(s.createdAt)}</span>,
            action: (
              <div className="inline-flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => submitQuestion(s.questionOrSql)}
                  className="text-[#0095D4] hover:underline font-medium"
                >
                  Re-run
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = savedAnalyses.filter((x) => x.id !== s.id)
                    setSavedAnalyses(next)
                    saveSavedAnalyses(next)
                  }}
                  className="text-rose-500"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            ),
          }))}
          emptyTitle="No saved analyses yet"
          emptyDescription="Save any AI Analyst response from Chat to revisit or re-run it against fresh data."
        />
      )}

      {/* 5. AI BUSINESS INSIGHTS */}
      {tab === 'insights' && (
        <div className="space-y-4">
          {insights.length > 0 ? (
            insights.map((ins: any) => {
              const st = insightStates[ins.id] || 'NEW'
              return (
                <div key={ins.id} className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Lightbulb className="size-4 text-[#0095D4]" />
                      <span className="font-semibold text-[#172033] dark:text-white">{ins.title}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusIndicator status={ins.severity === 'warning' ? 'warning' : 'neutral'} label={ins.type || 'OBSERVATION'} />
                      <StatusIndicator status={st === 'SAVED' ? 'success' : 'neutral'} label={st} />
                    </div>
                  </div>
                  <p className="text-[#718096]">Evidence: {ins.evidence}</p>
                  <p className="text-[#172033] dark:text-white">Suggested Action: {ins.suggested_action}</p>
                  <div className="flex items-center gap-3 pt-1">
                    {(['REVIEWED', 'SAVED', 'DISMISSED'] as const).map((nextSt) => (
                      <button
                        key={nextSt}
                        type="button"
                        onClick={() => {
                          const next = { ...insightStates, [ins.id]: nextSt }
                          setInsightStates(next)
                          saveInsightStates(next)
                        }}
                        className="text-[11px] text-[#0095D4] hover:underline font-medium"
                      >
                        Mark {nextSt}
                      </button>
                    ))}
                  </div>
                </div>
              )
            })
          ) : (
            <EmptyState title="No active insights" description="Sync or ingest business records to generate evidence-grounded observations." />
          )}
        </div>
      )}

      {/* 6. AI REPORT GENERATION */}
      {tab === 'reports' && <ReportsWorkspace />}

      {/* 7. AI QUERY EXPLORER */}
      {tab === 'queries' && (
        <div className="space-y-4">
          <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#172033] dark:text-white flex items-center gap-1.5">
                <Code2 className="size-4 text-[#0095D4]" /> Governed Read-Only SQL Explorer
              </h2>
              <StatusIndicator status="success" label="Tenant CTE Isolated · SELECT Only" />
            </div>
            <textarea
              rows={3}
              value={sqlInput}
              onChange={(e) => setSqlInput(e.target.value)}
              className="w-full rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#0B1220] text-[#02CCFE] p-3 font-mono text-xs outline-none"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <input
                value={sqlSaveName}
                onChange={(e) => setSqlSaveName(e.target.value)}
                placeholder="Optional: save query name..."
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-3 py-1.5 text-xs outline-none w-56"
              />
              <button
                type="button"
                disabled={sqlMut.isPending}
                onClick={() => sqlMut.mutate()}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#0095D4] hover:bg-[#007eb5] text-white px-4 py-1.5 font-semibold disabled:opacity-50"
              >
                <Play className="size-3.5" />
                {sqlMut.isPending ? 'Executing...' : 'Execute Query'}
              </button>
            </div>
          </div>

          {sqlResult && (
            <ChartContainer title="Query Results" subtitle={`${sqlResult.row_count} rows · ${sqlResult.duration_ms}ms`}>
              <DataTable
                columns={sqlResult.columns.map((c) => ({ key: c, label: c }))}
                rows={sqlResult.rows.map((r) => {
                  const out: Record<string, string> = {}
                  for (const c of sqlResult.columns) out[c] = String(r[c] ?? '')
                  return out
                })}
              />
            </ChartContainer>
          )}

          <ChartContainer title="Saved Tenant Queries" subtitle="Persisted in /analytics-bi/queries">
            <DataTable
              columns={[
                { key: 'name', label: 'Name' },
                { key: 'sql', label: 'SQL' },
                { key: 'action', label: 'Load', align: 'right' },
              ]}
              rows={(queriesQ.data?.items || []).map((q) => ({
                name: <span className="font-medium">{q.name}</span>,
                sql: <span className="font-mono text-[11px] text-[#718096]">{q.sql_text.slice(0, 80)}</span>,
                action: (
                  <button type="button" onClick={() => setSqlInput(q.sql_text)} className="text-[#0095D4] hover:underline font-medium">
                    Load
                  </button>
                ),
              }))}
              emptyTitle="No saved queries yet"
            />
          </ChartContainer>
        </div>
      )}

      {/* 8. BUSINESS KNOWLEDGE CONTEXT */}
      {tab === 'knowledge' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <ChartContainer title="Governed Semantic Metrics" subtitle="Authoritative definitions prioritized by AI Analyst">
              <DataTable
                columns={[
                  { key: 'name', label: 'Metric' },
                  { key: 'key', label: 'Key' },
                  { key: 'status', label: 'Status', align: 'right' },
                ]}
                rows={metrics.map((m) => ({
                  name: <span className="font-medium">{m.name}</span>,
                  key: <span className="font-mono text-[11px]">{m.metric_key}</span>,
                  status: <StatusIndicator status={m.approval_status === 'APPROVED' ? 'success' : 'neutral'} label={m.approval_status} />,
                }))}
                emptyTitle="No semantic metrics defined"
              />
            </ChartContainer>

            <ChartContainer title="Authorized Datasets" subtitle="Tenant-isolated data sources">
              <DataTable
                columns={[
                  { key: 'name', label: 'Dataset' },
                  { key: 'rows', label: 'Rows', align: 'right' },
                  { key: 'quality', label: 'Quality', align: 'right' },
                ]}
                rows={datasets.map((d) => ({
                  name: (
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <Database className="size-3.5 text-[#0095D4]" /> {d.name}
                    </span>
                  ),
                  rows: d.row_count.toLocaleString(),
                  quality: `${d.quality_score}%`,
                }))}
                emptyTitle="No authorized datasets"
              />
            </ChartContainer>
          </div>

          <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#172033] dark:text-white flex items-center gap-1.5">
                <BookOpen className="size-4 text-[#0095D4]" /> Business Glossary &amp; Context Notes (Browser-Local)
              </h2>
              <StatusIndicator status="neutral" label="Non-Authoritative Context" />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
              <input
                value={noteForm.term}
                onChange={(e) => setNoteForm((f) => ({ ...f, term: e.target.value }))}
                placeholder="Term (e.g. Net Revenue)"
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-3 py-1.5 outline-none"
              />
              <input
                value={noteForm.definition}
                onChange={(e) => setNoteForm((f) => ({ ...f, definition: e.target.value }))}
                placeholder="Business definition..."
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-3 py-1.5 outline-none"
              />
              <button
                type="button"
                onClick={addKnowledgeNote}
                className="rounded-md bg-[#0095D4] hover:bg-[#007eb5] text-white px-4 py-1.5 font-semibold"
              >
                Add Term
              </button>
            </div>
            {knowledgeNotes.length > 0 && (
              <DataTable
                columns={[
                  { key: 'term', label: 'Term' },
                  { key: 'def', label: 'Definition' },
                  { key: 'del', label: 'Remove', align: 'right' },
                ]}
                rows={knowledgeNotes.map((n) => ({
                  term: <span className="font-medium">{n.term}</span>,
                  def: <span className="text-[#718096]">{n.definition}</span>,
                  del: (
                    <button
                      type="button"
                      onClick={() => {
                        const next = knowledgeNotes.filter((x) => x.id !== n.id)
                        setKnowledgeNotes(next)
                        saveKnowledgeNotes(next)
                      }}
                      className="text-rose-500"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  ),
                }))}
              />
            )}
          </div>
        </div>
      )}

      {/* 9. AI ANALYST SETTINGS */}
      {tab === 'settings' && (
        <div className="space-y-4">
          <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#172033] dark:text-white flex items-center gap-1.5">
                <Settings className="size-4 text-[#0095D4]" /> AI Governance &amp; Security Controls
              </h2>
              <StatusIndicator status="success" label="Enforced Server-Side" />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {[
                'Tenant-scoped CTE isolation (business_id enforced on every query)',
                'Read-only SELECT validation (DDL/DML & multi-statement queries blocked)',
                'Maximum 200 rows returned per browser SQL execution',
                'Provider API keys and LLM credentials remain strictly server-side',
              ].map((rule) => (
                <div key={rule} className="flex items-center gap-2 rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] p-3">
                  <ShieldCheck className="size-4 text-emerald-600 shrink-0" />
                  <span>{rule}</span>
                </div>
              ))}
            </div>
            <div className="flex items-center gap-2 text-[11px] text-[#718096] pt-1">
              <Check className="size-3.5 text-[#0095D4]" />
              <span>AI provider routing, token metering, and streaming configuration are managed by backend platform settings (see Usage &amp; Billing for metered consumption).</span>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
