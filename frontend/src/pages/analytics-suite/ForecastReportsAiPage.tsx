import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts'
import { ArrowDownTrayIcon, ShieldExclamationIcon, SparklesIcon, PaperAirplaneIcon } from '@heroicons/react/24/outline'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'

export default function ForecastReportsAiPage() {
  const toast = useToast()
  const [scenario, setScenario] = useState<'base' | 'optimistic' | 'pessimistic'>('base')
  const [horizon, setHorizon] = useState(6)
  const [reportType, setReportType] = useState('PNL')
  const [exportFmt, setExportFmt] = useState('PDF')
  const [question, setQuestion] = useState('')
  const [aiReply, setAiReply] = useState<any>(null)

  const forecastQ = useQuery({
    queryKey: ['forecast', horizon, scenario],
    queryFn: () => api.get<any>('/analytics-intel/forecast', { horizon_months: horizon, scenario }),
  })
  const risksQ = useQuery({ queryKey: ['risks'], queryFn: () => api.get<{ items: any[] }>('/analytics-intel/risks') })

  const askAiMut = useMutation({
    mutationFn: (q: string) => api.post<any>('/analytics-intel/ai/ask', { question: q }),
    onSuccess: (data) => {
      setAiReply(data)
      setQuestion('')
    },
    onError: (e: Error) => toast.err(e.message),
  })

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

  const combinedSeries = [
    ...(forecastQ.data?.history || []),
    ...(forecastQ.data?.forecast || []),
  ]

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Forecasting, Reports &amp; AI Analyst</h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Multi-scenario cash flow projections, operational risk alerts, PDF/Excel/CSV exports, and AI financial intelligence.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(['base', 'optimistic', 'pessimistic'] as const).map((sc) => (
            <button
              key={sc}
              onClick={() => setScenario(sc)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold capitalize transition ${
                scenario === sc
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                  : 'bg-white dark:bg-[#111a2e] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-white/10'
              }`}
            >
              {sc}
            </button>
          ))}
          <select
            value={horizon}
            onChange={(e) => setHorizon(Number(e.target.value))}
            className="rounded-full bg-white dark:bg-[#111a2e] border border-slate-200 dark:border-white/10 px-3 py-1.5 text-xs font-semibold"
          >
            <option value={3}>3 months</option>
            <option value={6}>6 months</option>
            <option value={12}>12 months</option>
          </select>
        </div>
      </div>

      {/* Forecast Chart + Export Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 rounded-3xl bg-white dark:bg-[#111a2e] p-5 border border-slate-200/70 dark:border-white/10 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h2 className="text-sm font-bold">Revenue &amp; Expense Trajectory ({scenario})</h2>
            <p className="text-xs text-slate-500">
              Projected Net Cash Flow: <span className="font-bold text-slate-900 dark:text-white">{(forecastQ.data?.projected_net_cash_flow ?? 0).toLocaleString()}</span>
            </p>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={combinedSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Area type="monotone" dataKey="revenue" stroke="#ff6b35" fill="#ff6b35" fillOpacity={0.2} />
                <Area type="monotone" dataKey="expense" stroke="#0f172a" fill="#0f172a" fillOpacity={0.12} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Reporting Engine Export */}
        <div className="rounded-3xl bg-white dark:bg-[#111a2e] p-5 border border-slate-200/70 dark:border-white/10 shadow-sm space-y-4">
          <h2 className="text-sm font-bold">Reporting Engine</h2>
          <p className="text-xs text-slate-500">Generate board-ready statements and commercial reports in PDF, Excel (.xlsx), or CSV.</p>
          <div className="space-y-3">
            <select value={reportType} onChange={(e) => setReportType(e.target.value)} className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0e1629] px-3 py-2 text-xs font-medium">
              <option value="PNL">Profit &amp; Loss Statement</option>
              <option value="BALANCE_SHEET">Balance Sheet</option>
              <option value="CASH_FLOW">Cash Flow Statement</option>
              <option value="SALES">Sales Intelligence Report</option>
              <option value="EXPENSE">Expense Intelligence Report</option>
            </select>
            <select value={exportFmt} onChange={(e) => setExportFmt(e.target.value)} className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0e1629] px-3 py-2 text-xs font-medium">
              <option value="PDF">PDF Document (.pdf)</option>
              <option value="XLSX">Excel Workbook (.xlsx)</option>
              <option value="CSV">CSV Spreadsheet (.csv)</option>
            </select>
            <button onClick={() => void handleExport()} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 py-2.5 text-xs font-semibold">
              <ArrowDownTrayIcon className="h-4 w-4" /> Download Report
            </button>
          </div>

          <div className="pt-2 border-t border-slate-100 dark:border-white/10 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold">
              <ShieldExclamationIcon className="h-4 w-4 text-amber-500" /> Operational Risk Alerts
            </div>
            {(risksQ.data?.items || []).map((r) => (
              <div key={r.code} className="rounded-xl bg-amber-500/10 px-3 py-2 text-[11px]">
                <p className="font-bold">{r.title}</p>
                <p className="text-slate-500 dark:text-slate-300">{r.detail}</p>
              </div>
            ))}
            {!risksQ.data?.items?.length && <p className="text-[11px] text-slate-400">No active financial risk alerts.</p>}
          </div>
        </div>
      </div>

      {/* AI Financial Analyst */}
      <div className="rounded-3xl bg-white dark:bg-[#111a2e] p-5 border border-slate-200/70 dark:border-white/10 shadow-sm space-y-4">
        <div className="flex items-center gap-2 text-sm font-bold">
          <SparklesIcon className="h-5 w-5 text-[#0a74cc]" /> Aqivo AI Financial Analyst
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
            placeholder="Ask about cash flow, profit margins, expense anomalies, or 6-month revenue forecast..."
            className="flex-1 rounded-2xl border border-slate-200 dark:border-white/10 bg-transparent px-4 py-2.5 text-xs"
          />
          <button type="submit" disabled={askAiMut.isPending} className="inline-flex items-center gap-1.5 rounded-2xl bg-[#0a74cc] text-white px-5 py-2.5 text-xs font-semibold">
            <PaperAirplaneIcon className="h-4 w-4" /> Ask AI
          </button>
        </form>
        {aiReply && (
          <div className="rounded-2xl bg-slate-50 dark:bg-white/5 p-4 space-y-2 text-xs">
            <p className="text-slate-900 dark:text-white leading-relaxed font-medium">{aiReply.answer}</p>
            {aiReply.recommendations?.length > 0 && (
              <ul className="list-disc pl-5 text-slate-600 dark:text-slate-300 space-y-1">
                {aiReply.recommendations.map((rec: string, i: number) => <li key={i}>{rec}</li>)}
              </ul>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
