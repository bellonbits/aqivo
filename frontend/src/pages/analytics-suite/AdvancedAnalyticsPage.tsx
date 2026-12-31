import { useMemo, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { ResponsiveContainer, BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts'
import { Filter, Users, BookmarkPlus, Activity } from 'lucide-react'
import { api } from '@/lib/api'
import { useToast } from '@/hooks/useToast'
import {
  PageHeader,
  MetricCard,
  ChartContainer,
  DataTable,
  StatusIndicator,
  EmptyState,
  DateRangePicker,
  SaveDialog,
  type DateRangePreset,
} from '@/components/analytics/AnalyticsUI'

export default function AdvancedAnalyticsPage() {
  const toast = useToast()
  const [tab, setTab] = useState<'funnels' | 'cohorts' | 'statistics'>('funnels')
  const [selectedDatasetId, setSelectedDatasetId] = useState<string>('')
  const [analysisResult, setAnalysisResult] = useState<any | null>(null)
  const [dateRange, setDateRange] = useState<DateRangePreset>('90D')
  const [cohortType, setCohortType] = useState<'RETENTION' | 'ACQUISITION' | 'BEHAVIORAL' | 'CUSTOM'>('RETENTION')
  const [segmentFilter, setSegmentFilter] = useState<string>('ALL')
  const [savedCohorts, setSavedCohorts] = useState<{ name: string; type: string }[]>([])
  const [saveCohortOpen, setSaveCohortOpen] = useState(false)

  const q = useQuery({
    queryKey: ['bi-advanced', dateRange],
    queryFn: () => api.get<any>('/analytics-bi/advanced/summary'),
  })
  const datasetsQ = useQuery({
    queryKey: ['bi-datasets', 'advanced'],
    queryFn: () => api.get<{ items: any[] }>('/analytics-bi/datasets'),
  })
  const analyzeMut = useMutation({
    mutationFn: () =>
      api.post<any>('/analytics-bi/advanced/analyze', {
        dataset_id: selectedDatasetId || null,
      }),
    onSuccess: (res) => {
      setAnalysisResult(res)
      toast.ok(`Statistical analysis completed (${res.sample_size} records)`)
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const d = q.data
  const stats = d?.statistics
  const funnelSteps = useMemo(() => {
    const raw = d?.funnel || []
    return raw.map((step: any, idx: number) => {
      const prev = idx === 0 ? step.count : raw[idx - 1].count
      const convPct = prev > 0 ? Math.round((step.count / prev) * 1000) / 10 : 0
      const dropOff = Math.max(0, prev - step.count)
      const dropPct = prev > 0 ? Math.round((dropOff / prev) * 1000) / 10 : 0
      return { ...step, convPct, dropOff, dropPct }
    })
  }, [d?.funnel])

  const segments = (d?.segments || []).filter((s: any) => (segmentFilter === 'ALL' ? true : s.segment === segmentFilter))
  const cohorts = d?.cohorts || []

  return (
    <div className="space-y-5">
      <PageHeader
        title="Funnels & Cohorts"
        description="Behavioral conversion funnels, drop-off analysis, time-based retention cohorts, and Z-score anomaly detection."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <DateRangePicker value={dateRange} onChange={setDateRange} />
            <div className="inline-flex rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-0.5 text-xs font-medium">
              <button
                type="button"
                onClick={() => setTab('funnels')}
                className={`inline-flex items-center gap-1.5 rounded px-3 py-1 ${
                  tab === 'funnels' ? 'bg-[#0095D4] text-white' : 'text-[#718096]'
                }`}
              >
                <Filter className="size-3.5" /> Funnel Analytics
              </button>
              <button
                type="button"
                onClick={() => setTab('cohorts')}
                className={`inline-flex items-center gap-1.5 rounded px-3 py-1 ${
                  tab === 'cohorts' ? 'bg-[#0095D4] text-white' : 'text-[#718096]'
                }`}
              >
                <Users className="size-3.5" /> Cohort Analytics
              </button>
              <button
                type="button"
                onClick={() => setTab('statistics')}
                className={`inline-flex items-center gap-1.5 rounded px-3 py-1 ${
                  tab === 'statistics' ? 'bg-[#0095D4] text-white' : 'text-[#718096]'
                }`}
              >
                <Activity className="size-3.5" /> Statistical &amp; Regression Lab
              </button>
            </div>
          </div>
        }
      />

      {/* Statistical Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard label="Sample Size" value={stats?.sample_size ?? 0} comparison="Validated records" />
        <MetricCard label="Mean Value" value={`$${(stats?.mean ?? 0).toLocaleString()}`} comparison={`StdDev $${stats?.std_dev ?? 0}`} />
        <MetricCard label="Range (Min / Max)" value={`$${stats?.min ?? 0} / $${stats?.max ?? 0}`} comparison="Observed spread" />
        <MetricCard
          label="Detected Anomalies (|Z| >= 2)"
          value={d?.anomalies?.length ?? 0}
          status={(d?.anomalies?.length ?? 0) > 0 ? 'negative' : 'positive'}
          comparison="Statistical outliers"
        />
      </div>

      {tab === 'funnels' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[#172033] dark:text-white">Funnel Step Breakdown</span>
            <select
              value={segmentFilter}
              onChange={(e) => setSegmentFilter(e.target.value)}
              className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2.5 py-1.5"
            >
              <option value="ALL">All Segments</option>
              {(d?.segments || []).map((s: any) => (
                <option key={s.segment} value={s.segment}>{s.segment}</option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <ChartContainer title="Conversion & Quality Funnel" subtitle="Stage-by-stage progression across ingested records">
              {funnelSteps.length && stats?.sample_size > 0 ? (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={funnelSteps} layout="vertical" margin={{ left: 24 }}>
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="rgba(148,163,184,0.2)" />
                      <XAxis type="number" tick={{ fontSize: 11, fill: '#718096' }} />
                      <YAxis dataKey="stage" type="category" width={140} tick={{ fontSize: 11, fill: '#718096' }} />
                      <Tooltip />
                      <Bar dataKey="count" name="Records" fill="#0095D4" radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <EmptyState title="No funnel data yet" description="Ingest records in Data sources to compute conversion stages." />
              )}
            </ChartContainer>

            <ChartContainer title="Step Conversion & Drop-Off" subtitle="Entering, progressing, and drop-off percentages">
              <DataTable
                columns={[
                  { key: 'stage', label: 'Step' },
                  { key: 'count', label: 'Entering', align: 'right' },
                  { key: 'conv', label: 'Conversion %', align: 'right' },
                  { key: 'drop', label: 'Drop-Off', align: 'right' },
                ]}
                rows={funnelSteps.map((s: any) => ({
                  stage: <span className="font-medium">{s.stage}</span>,
                  count: s.count,
                  conv: <StatusIndicator status={s.convPct >= 75 ? 'success' : 'warning'} label={`${s.convPct}%`} />,
                  drop: <span className="text-rose-500 font-mono text-[11px]">{s.dropOff} ({s.dropPct}%)</span>,
                }))}
                emptyTitle="No funnel stages yet"
              />
            </ChartContainer>
          </div>

          <ChartContainer title="Segment Attribution" subtitle="Revenue contribution by segment">
            <DataTable
              columns={[
                { key: 'segment', label: 'Segment' },
                { key: 'revenue', label: 'Revenue', align: 'right' },
                { key: 'share', label: 'Share %', align: 'right' },
              ]}
              rows={segments.map((s: any) => ({
                segment: <span className="font-semibold">{s.segment}</span>,
                revenue: `$${s.revenue.toLocaleString()}`,
                share: `${s.share_pct}%`,
              }))}
              emptyTitle="No revenue segments yet"
            />
          </ChartContainer>
        </div>
      )}

      {tab === 'cohorts' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap gap-1.5">
              {(['RETENTION', 'ACQUISITION', 'BEHAVIORAL', 'CUSTOM'] as const).map((ct) => (
                <button
                  key={ct}
                  type="button"
                  onClick={() => setCohortType(ct)}
                  className={`rounded-md px-2.5 py-1.5 font-medium ${
                    cohortType === ct
                      ? 'bg-[#0095D4] text-white'
                      : 'border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] text-[#718096]'
                  }`}
                >
                  {ct}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setSaveCohortOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-3 py-1.5 font-medium"
            >
              <BookmarkPlus className="size-3.5 text-[#0095D4]" /> Save Cohort Definition
            </button>
          </div>

          {savedCohorts.length > 0 && (
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              <span className="text-[#718096]">Saved definitions:</span>
              {savedCohorts.map((sc, i) => (
                <span key={i} className="rounded bg-[#00BFFF]/12 text-[#0095D4] px-2 py-0.5 font-medium">
                  {sc.name} ({sc.type})
                </span>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <ChartContainer title={`Monthly ${cohortType.toLowerCase()} Cohort Retention`} subtitle="Retention heatmap & activity trend">
              {cohorts.length > 0 && (
                <div className="h-44 w-full mb-2">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={cohorts}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.2)" />
                      <XAxis dataKey="cohort" tick={{ fontSize: 10, fill: '#718096' }} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: '#718096' }} />
                      <Tooltip />
                      <Line type="monotone" dataKey="retention_pct" name="Retention %" stroke="#00BFFF" strokeWidth={2.5} dot={{ r: 3 }} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
              <DataTable
                columns={[
                  { key: 'cohort', label: 'Cohort Month' },
                  { key: 'records', label: 'Cohort Size', align: 'right' },
                  { key: 'retention', label: 'Retention %', align: 'right' },
                ]}
                rows={cohorts.map((c: any) => ({
                  cohort: <span className="font-mono">{c.cohort}</span>,
                  records: c.records,
                  retention: <StatusIndicator status={c.retention_pct >= 70 ? 'success' : 'warning'} label={`${c.retention_pct}%`} />,
                }))}
                emptyTitle="No cohort history yet"
              />
            </ChartContainer>

            <ChartContainer title="Z-Score Anomaly Detection" subtitle={stats?.note || 'Correlation does not imply causation'}>
              <DataTable
                columns={[
                  { key: 'category', label: 'Category' },
                  { key: 'amount', label: 'Amount', align: 'right' },
                  { key: 'z', label: 'Z-Score', align: 'right' },
                  { key: 'severity', label: 'Severity', align: 'right' },
                ]}
                rows={(d?.anomalies || []).map((a: any) => ({
                  category: `${a.category} (${a.record_type})`,
                  amount: `$${a.amount.toLocaleString()}`,
                  z: <span className="font-mono">{a.z_score}</span>,
                  severity: <StatusIndicator status={a.severity === 'HIGH' ? 'failure' : 'warning'} label={a.severity} />,
                }))}
                emptyTitle="No statistical anomalies detected"
                emptyDescription="All validated records fall within 2 standard deviations of the mean."
              />
            </ChartContainer>
          </div>
        </div>
      )}

      {tab === 'statistics' && (
        <div className="space-y-4 text-xs">
          <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#172033] dark:text-white">
                Reproducible Statistical, Regression &amp; Hypothesis Lab
              </h2>
              <p className="text-[11px] text-[#718096]">
                Run descriptive percentiles, OLS linear regression, Pearson correlation, Welch&apos;s t-test, and 3-period moving averages.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={selectedDatasetId}
                onChange={(e) => setSelectedDatasetId(e.target.value)}
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-3 py-1.5"
              >
                <option value="">All Validated Tenant Records</option>
                {(datasetsQ.data?.items || []).map((ds: any) => (
                  <option key={ds.id} value={ds.id}>
                    {ds.name} ({ds.row_count} rows)
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={analyzeMut.isPending}
                onClick={() => analyzeMut.mutate()}
                className="rounded-md bg-[#0095D4] hover:bg-[#007eb5] text-white px-4 py-1.5 font-semibold disabled:opacity-50"
              >
                {analyzeMut.isPending ? 'Analyzing...' : 'Run Statistical Analysis'}
              </button>
            </div>
          </div>

          {analysisResult && (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <MetricCard
                  label="Median &amp; IQR"
                  value={`$${analysisResult.descriptive.median}`}
                  comparison={`P25 $${analysisResult.descriptive.p25} · P75 $${analysisResult.descriptive.p75} · P95 $${analysisResult.descriptive.p95}`}
                />
                <MetricCard
                  label="OLS Regression (R²)"
                  value={String(analysisResult.regression.r_squared)}
                  comparison={`Slope ${analysisResult.regression.slope} · RMSE ${analysisResult.regression.rmse} · r = ${analysisResult.regression.correlation_r}`}
                />
                <MetricCard
                  label="Welch's t-Test"
                  value={`t = ${analysisResult.hypothesis_test.t_stat}`}
                  comparison={`${analysisResult.hypothesis_test.group_a} vs ${analysisResult.hypothesis_test.group_b}`}
                  status={analysisResult.hypothesis_test.significant_at_05 ? 'positive' : 'neutral'}
                />
                <MetricCard
                  label="Significance (α = 0.05)"
                  value={analysisResult.hypothesis_test.significant_at_05 ? 'SIGNIFICANT' : 'NOT SIGNIFICANT'}
                  comparison={`nA=${analysisResult.hypothesis_test.group_a_n ?? 0}, nB=${analysisResult.hypothesis_test.group_b_n ?? 0}`}
                />
              </div>

              <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-4 py-2.5 text-[11px] text-[#718096]">
                {analysisResult.hypothesis_test.note}
              </div>

              <ChartContainer title="Time-Series Actual vs 3-Period Moving Average" subtitle={analysisResult.dataset_name}>
                <div className="h-[240px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={analysisResult.time_series}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E7ECF2" />
                      <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#718096' }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 11, fill: '#718096' }} axisLine={false} tickLine={false} />
                      <Tooltip />
                      <Line type="monotone" dataKey="actual" name="Actual" stroke="#00BFFF" strokeWidth={2} dot={false} />
                      <Line type="monotone" dataKey="moving_avg_3" name="3-Period SMA" stroke="#172033" strokeWidth={2} dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </ChartContainer>
            </>
          )}
        </div>
      )}

      <SaveDialog
        open={saveCohortOpen}
        title="Save Cohort Definition"
        placeholder="e.g. Q4 Active Revenue Cohort"
        onSave={(name) => {
          setSavedCohorts((prev) => [...prev, { name, type: cohortType }])
          setSaveCohortOpen(false)
          toast.ok(`Saved cohort "${name}"`)
        }}
        onClose={() => setSaveCohortOpen(false)}
      />
    </div>
  )
}
