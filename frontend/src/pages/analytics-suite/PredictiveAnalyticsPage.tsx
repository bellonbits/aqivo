import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts'
import {
  ArrowLeft,
  CheckCircle2,
  Cpu,
  FlaskConical,
  Play,
  RefreshCw,
  Rocket,
  ShieldAlert,
  Sliders,
  TrendingUp,
} from 'lucide-react'
import { useToast } from '@/hooks/useToast'
import { fmtDate } from '@/lib/format'
import {
  PageHeader,
  MetricCard,
  ChartContainer,
  DataTable,
  StatusIndicator,
  EmptyState,
} from '@/components/analytics/AnalyticsUI'
import type {
  ForecastMethod,
  MlModelItem,
  ModelPredictResponse,
  PredictionLogRecord,
  PredictiveTab,
} from '@/features/predictive/types'
import {
  appendPredictionLog,
  loadPredictionLogs,
  predictiveApi,
} from '@/features/predictive/services/predictiveApi'

const PRED_TABS: Array<{ id: PredictiveTab; label: string; path: string }> = [
  { id: 'overview', label: 'Overview', path: '/analytics-suite/forecast-ai' },
  { id: 'forecasts', label: 'Forecasting', path: '/analytics-suite/forecast-ai/forecasts' },
  { id: 'revenue', label: 'Revenue Forecast', path: '/analytics-suite/forecast-ai/revenue' },
  { id: 'demand', label: 'Demand', path: '/analytics-suite/forecast-ai/demand' },
  { id: 'customers', label: 'Customers', path: '/analytics-suite/forecast-ai/customers' },
  { id: 'churn', label: 'Churn', path: '/analytics-suite/forecast-ai/churn' },
  { id: 'clv', label: 'CLV', path: '/analytics-suite/forecast-ai/clv' },
  { id: 'experiments', label: 'Experiments', path: '/analytics-suite/forecast-ai/experiments' },
  { id: 'models', label: 'Models', path: '/analytics-suite/forecast-ai/models' },
  { id: 'training', label: 'Training', path: '/analytics-suite/forecast-ai/training' },
  { id: 'evaluation', label: 'Evaluation', path: '/analytics-suite/forecast-ai/evaluation' },
  { id: 'deployments', label: 'Deployments', path: '/analytics-suite/forecast-ai/deployments' },
  { id: 'predictions', label: 'Predictions', path: '/analytics-suite/forecast-ai/predictions' },
  { id: 'monitoring', label: 'Monitoring', path: '/analytics-suite/forecast-ai/monitoring' },
  { id: 'scenarios', label: 'Scenarios', path: '/analytics-suite/forecast-ai/scenarios' },
  { id: 'explainability', label: 'Explainability', path: '/analytics-suite/forecast-ai/explainability' },
]

function predTabFromPath(pathname: string): PredictiveTab {
  if (/\/forecast-ai\/models\/[^/]+$/.test(pathname)) return 'model-detail'
  if (pathname.endsWith('/forecasts')) return 'forecasts'
  if (pathname.endsWith('/revenue')) return 'revenue'
  if (pathname.endsWith('/demand')) return 'demand'
  if (pathname.endsWith('/customers')) return 'customers'
  if (pathname.endsWith('/churn')) return 'churn'
  if (pathname.endsWith('/clv')) return 'clv'
  if (pathname.endsWith('/experiments')) return 'experiments'
  if (pathname.endsWith('/models')) return 'models'
  if (pathname.endsWith('/training')) return 'training'
  if (pathname.endsWith('/evaluation')) return 'evaluation'
  if (pathname.endsWith('/deployments')) return 'deployments'
  if (pathname.endsWith('/predictions')) return 'predictions'
  if (pathname.endsWith('/monitoring')) return 'monitoring'
  if (pathname.endsWith('/scenarios')) return 'scenarios'
  if (pathname.endsWith('/explainability')) return 'explainability'
  return 'overview'
}

export default function PredictiveAnalyticsPage() {
  const qc = useQueryClient()
  const toast = useToast()
  const loc = useLocation()
  const navigate = useNavigate()
  const { modelId } = useParams<{ modelId?: string }>()

  const [tab, setTab] = useState<PredictiveTab>(() => predTabFromPath(loc.pathname))
  useEffect(() => {
    setTab(predTabFromPath(loc.pathname))
  }, [loc.pathname])

  const [horizon, setHorizon] = useState(6)
  const [scenario, setScenario] = useState<'base' | 'optimistic' | 'pessimistic'>('base')
  const [method, setMethod] = useState<ForecastMethod>('linear')
  const [trainForm, setTrainForm] = useState<{
    name: string
    model_type: 'REGRESSION' | 'TIME_SERIES' | 'CLASSIFICATION'
    dataset_id: string
  }>({ name: '', model_type: 'REGRESSION', dataset_id: '' })

  const [selectedModelId, setSelectedModelId] = useState<string>('')
  const [predictSteps, setPredictSteps] = useState(6)
  const [predResult, setPredResult] = useState<ModelPredictResponse | null>(null)
  const [predLogs, setPredLogs] = useState<PredictionLogRecord[]>(() => loadPredictionLogs())
  const [predSearch, setPredSearch] = useState('')
  const [modelStatusFilter, setModelStatusFilter] = useState<'ALL' | 'TRAINED' | 'DEPLOYED'>('ALL')
  const [demandCfg, setDemandCfg] = useState({ horizon_days: 30, lead_time_days: 7, safety_stock_days: 3 })

  const forecastQ = useQuery({
    queryKey: ['pred-forecast', horizon, scenario, method],
    queryFn: () => predictiveApi.getForecast(horizon, scenario, method),
  })
  const baseScenarioQ = useQuery({
    queryKey: ['pred-forecast-compare', horizon, 'base', method],
    queryFn: () => predictiveApi.getForecast(horizon, 'base', method),
    enabled: tab === 'scenarios',
  })
  const optScenarioQ = useQuery({
    queryKey: ['pred-forecast-compare', horizon, 'optimistic', method],
    queryFn: () => predictiveApi.getForecast(horizon, 'optimistic', method),
    enabled: tab === 'scenarios',
  })
  const pessScenarioQ = useQuery({
    queryKey: ['pred-forecast-compare', horizon, 'pessimistic', method],
    queryFn: () => predictiveApi.getForecast(horizon, 'pessimistic', method),
    enabled: tab === 'scenarios',
  })
  const modelsQ = useQuery({
    queryKey: ['ml-models'],
    queryFn: () => predictiveApi.listModels(),
  })
  const risksQ = useQuery({
    queryKey: ['pred-risks'],
    queryFn: () => predictiveApi.getRisks(),
  })
  const datasetsQ = useQuery({
    queryKey: ['bi-datasets', 'predictive'],
    queryFn: () => predictiveApi.listDatasets(),
  })
  const demandQ = useQuery({
    queryKey: ['pred-demand-forecast', demandCfg],
    queryFn: () => predictiveApi.runDemandForecast(demandCfg),
    enabled: tab === 'demand',
  })
  const custPredQ = useQuery({
    queryKey: ['pred-customers'],
    queryFn: () => predictiveApi.getCustomerPredictions(),
    enabled: tab === 'customers',
  })
  const churnPredQ = useQuery({
    queryKey: ['pred-churn'],
    queryFn: () => predictiveApi.getChurnPredictions(),
    enabled: tab === 'churn',
  })
  const clvPredQ = useQuery({
    queryKey: ['pred-clv'],
    queryFn: () => predictiveApi.getClvPredictions(),
    enabled: tab === 'clv',
  })
  const persistedPredsQ = useQuery({
    queryKey: ['pred-logs-db'],
    queryFn: () => predictiveApi.listPredictions(),
    enabled: tab === 'predictions' || tab === 'monitoring',
  })
  const driftQ = useQuery({
    queryKey: ['pred-monitoring-drift'],
    queryFn: () => predictiveApi.getMonitoringDrift(),
    enabled: tab === 'monitoring',
  })
  const rollbackMut = useMutation({
    mutationFn: (id: string) => predictiveApi.rollbackModel(id),
    onSuccess: () => {
      toast.ok('Model rolled back to TRAINED')
      void qc.invalidateQueries({ queryKey: ['ml-models'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const trainMut = useMutation({
    mutationFn: () =>
      predictiveApi.trainModel({
        name: trainForm.name.trim(),
        model_type: trainForm.model_type,
        dataset_id: trainForm.dataset_id || null,
      }),
    onSuccess: (res) => {
      toast.ok(`Model "${res.name}" trained & evaluated on chronological 80/20 split`)
      setTrainForm({ name: '', model_type: 'REGRESSION', dataset_id: '' })
      void qc.invalidateQueries({ queryKey: ['ml-models'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const deployMut = useMutation({
    mutationFn: (id: string) => predictiveApi.deployModel(id),
    onSuccess: () => {
      toast.ok('Model promoted to DEPLOYED')
      void qc.invalidateQueries({ queryKey: ['ml-models'] })
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const predictMut = useMutation({
    mutationFn: ({ id, steps }: { id: string; steps: number }) => predictiveApi.predictModel(id, steps),
    onSuccess: (res) => {
      setPredResult(res)
      setPredLogs(appendPredictionLog(res))
      toast.ok(`Generated ${res.predictions.length} predictions`)
    },
    onError: (e: Error) => toast.err(e.message),
  })

  const models = useMemo(() => modelsQ.data?.items || [], [modelsQ.data?.items])
  const deployedModels = useMemo(() => models.filter((m) => m.status === 'DEPLOYED'), [models])
  const risks = risksQ.data?.items || []
  const datasets = datasetsQ.data?.items || []

  const activeModel: MlModelItem | undefined = useMemo(() => {
    if (modelId) return models.find((m) => m.id === modelId)
    if (selectedModelId) return models.find((m) => m.id === selectedModelId)
    return models[0]
  }, [models, modelId, selectedModelId])

  const explainabilityQ = useQuery({
    queryKey: ['pred-explainability', activeModel?.id],
    queryFn: () => predictiveApi.getModelExplainability(activeModel!.id),
    enabled: tab === 'explainability' && Boolean(activeModel?.id),
  })

  const filteredModels = useMemo(() => {
    if (modelStatusFilter === 'ALL') return models
    return models.filter((m) => m.status === modelStatusFilter)
  }, [models, modelStatusFilter])

  const combinedForecastSeries = useMemo(() => {
    const hist = (forecastQ.data?.history || []).map((p) => ({
      period: p.period,
      historicalRevenue: p.revenue,
      predictedRevenue: null as number | null,
      revenueLow: null as number | null,
      revenueHigh: null as number | null,
      netCashFlow: p.net_cash_flow,
      isForecast: false,
    }))
    const fcast = (forecastQ.data?.forecast || []).map((p) => ({
      period: p.period,
      historicalRevenue: null as number | null,
      predictedRevenue: p.revenue,
      revenueLow: p.revenue_low ?? null,
      revenueHigh: p.revenue_high ?? null,
      netCashFlow: p.net_cash_flow,
      isForecast: true,
    }))
    return [...hist, ...fcast]
  }, [forecastQ.data])

  const filteredPredLogs = useMemo(() => {
    if (!predSearch.trim()) return predLogs
    const q = predSearch.toLowerCase()
    return predLogs.filter(
      (p) =>
        p.modelName.toLowerCase().includes(q) ||
        p.modelType.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q)
    )
  }, [predLogs, predSearch])

  return (
    <div className="space-y-5">
      <PageHeader
        title="Predictive Analytics & ML"
        description="Time-series forecasting, model training, registry lifecycle, evaluation, deployments, predictions, and scenario analysis."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value as ForecastMethod)}
              aria-label="Forecasting Method"
              className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2.5 py-1.5 text-xs font-medium outline-none"
            >
              <option value="linear">Linear Trend (OLS)</option>
              <option value="arima">ARIMA</option>
              <option value="sarima">SARIMA (Seasonal)</option>
              <option value="prophet">Prophet (Fourier)</option>
              <option value="holt_winters">Holt-Winters</option>
              <option value="auto">Auto (Best Fit)</option>
            </select>
            <select
              value={scenario}
              onChange={(e) => setScenario(e.target.value as 'base' | 'optimistic' | 'pessimistic')}
              className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2.5 py-1.5 text-xs font-medium outline-none"
            >
              <option value="base">Base Scenario</option>
              <option value="optimistic">Optimistic (+15%)</option>
              <option value="pessimistic">Pessimistic (-15%)</option>
            </select>
            <select
              value={horizon}
              onChange={(e) => setHorizon(Number(e.target.value))}
              className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2.5 py-1.5 text-xs font-medium outline-none"
            >
              <option value={3}>3 Months</option>
              <option value={6}>6 Months</option>
              <option value={12}>12 Months</option>
              <option value={24}>24 Months</option>
            </select>
            <button
              type="button"
              onClick={() => {
                forecastQ.refetch()
                modelsQ.refetch()
                risksQ.refetch()
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-2.5 py-1.5 text-xs font-medium hover:bg-[#F7F9FC] dark:hover:bg-white/5"
            >
              <RefreshCw className={`size-3.5 ${modelsQ.isFetching ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        }
      />

      {/* Route-synced Predictive Sub-Navigation */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-[#E7ECF2] dark:border-white/10 pb-2">
        {PRED_TABS.map((t) => {
          const active = tab === t.id || (tab === 'model-detail' && t.id === 'models')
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

      {/* 1. OVERVIEW */}
      {tab === 'overview' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <MetricCard label="Registered Models" value={models.length} comparison={`${deployedModels.length} deployed`} />
            <MetricCard label="Deployed Models" value={deployedModels.length} comparison="Serving predictions" status={deployedModels.length > 0 ? 'positive' : 'neutral'} />
            <MetricCard label="Forecast Horizon" value={`${horizon} mo`} comparison={`Scenario: ${scenario}`} />
            <MetricCard label="Risk & Monitoring Alerts" value={risks.length} comparison="Observed risk signals" status={risks.length > 0 ? 'negative' : 'positive'} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <ChartContainer title="Historical vs Predicted Revenue" subtitle="Observed actuals separated from linear forecast">
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={combinedForecastSeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                    <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#718096' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#718096' }} />
                    <Tooltip />
                    <Area type="monotone" dataKey="historicalRevenue" name="Historical Actual" stroke="#172033" fill="#172033" fillOpacity={0.12} strokeWidth={2} />
                    <Area type="monotone" dataKey="predictedRevenue" name="Forecasted Revenue" stroke="#00BFFF" fill="#00BFFF" fillOpacity={0.2} strokeWidth={2} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </ChartContainer>

            <ChartContainer title="Recent Registered Models" subtitle="Chronological 80/20 validated models">
              <DataTable
                columns={[
                  { key: 'name', label: 'Model' },
                  { key: 'algo', label: 'Algorithm' },
                  { key: 'status', label: 'Status', align: 'right' },
                ]}
                rows={models.slice(0, 6).map((m) => ({
                  name: (
                    <button
                      type="button"
                      onClick={() => navigate(`/analytics-suite/forecast-ai/models/${m.id}`)}
                      className="font-medium text-[#0095D4] hover:underline text-left"
                    >
                      {m.name} (v{m.version})
                    </button>
                  ),
                  algo: <span className="font-mono text-[11px]">{m.algorithm}</span>,
                  status: <StatusIndicator status={m.status === 'DEPLOYED' ? 'success' : 'neutral'} label={m.status} />,
                }))}
                emptyTitle="No trained models yet"
                emptyDescription="Train your first model in the Training tab."
              />
            </ChartContainer>
          </div>
        </div>
      )}

      {/* 2. FORECASTING WORKSPACE & 3. REVENUE FORECASTING */}
      {(tab === 'forecasts' || tab === 'revenue') && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <MetricCard label="Historical Periods" value={forecastQ.data?.history?.length ?? 0} comparison="Recognized monthly actuals" />
            <MetricCard
              label="Forecast Horizon"
              value={`${horizon} months`}
              comparison={`Method: ${forecastQ.data?.model_info?.model ?? forecastQ.data?.method_label ?? method} (${scenario})`}
            />
            <MetricCard
              label="Next Month Projection"
              value={(forecastQ.data?.forecast?.[0]?.revenue ?? 0).toLocaleString()}
              comparison={`CI: ${(forecastQ.data?.forecast?.[0]?.revenue_low ?? 0).toLocaleString()} – ${(forecastQ.data?.forecast?.[0]?.revenue_high ?? 0).toLocaleString()}`}
            />
            <MetricCard
              label="Next Month Net Cash Flow"
              value={(forecastQ.data?.forecast?.[0]?.net_cash_flow ?? 0).toLocaleString()}
              comparison="Projected revenue minus expense"
            />
          </div>

          <ChartContainer
            title={tab === 'revenue' ? 'Recognized Historical Revenue vs Predicted Revenue' : 'Forecast Trajectory & Prediction Bounds'}
            subtitle="Historical observations are strictly separated from model-projected future values"
          >
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={combinedForecastSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                  <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#718096' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#718096' }} />
                  <Tooltip />
                  <Line type="monotone" dataKey="historicalRevenue" name="Historical Actual" stroke="#172033" strokeWidth={2} />
                  <Line type="monotone" dataKey="predictedRevenue" name="Forecast" stroke="#00BFFF" strokeWidth={2} strokeDasharray="4 4" />
                  <Line type="monotone" dataKey="revenueHigh" name="Upper Bound" stroke="#02CCFE" strokeWidth={1} dot={false} />
                  <Line type="monotone" dataKey="revenueLow" name="Lower Bound" stroke="#718096" strokeWidth={1} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </ChartContainer>

          <DataTable
            columns={[
              { key: 'period', label: 'Period' },
              { key: 'type', label: 'Observation Type' },
              { key: 'revenue', label: 'Revenue', align: 'right' },
              { key: 'bounds', label: 'Prediction Interval', align: 'right' },
              { key: 'net', label: 'Net Cash Flow', align: 'right' },
            ]}
            rows={(forecastQ.data?.forecast || []).map((f) => ({
              period: <span className="font-mono">{f.period}</span>,
              type: <StatusIndicator status="neutral" label="Forecast" />,
              revenue: <span className="font-semibold tabular-nums">{f.revenue.toLocaleString()}</span>,
              bounds: <span className="text-[#718096] tabular-nums">{(f.revenue_low ?? 0).toLocaleString()} – {(f.revenue_high ?? 0).toLocaleString()}</span>,
              net: <span className="tabular-nums">{f.net_cash_flow.toLocaleString()}</span>,
            }))}
            emptyTitle="No forecast generated"
          />

          {forecastQ.data?.model_info && (
            <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 text-xs space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-semibold text-[#172033] dark:text-white">
                  Model Diagnostics — {forecastQ.data.model_info.model || forecastQ.data.method_label}
                </div>
                {forecastQ.data.model_info.metrics && (
                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#718096] tabular-nums">
                    {forecastQ.data.model_info.metrics.rmse != null && (
                      <span>RMSE: <strong className="text-[#172033] dark:text-white">{forecastQ.data.model_info.metrics.rmse.toLocaleString()}</strong></span>
                    )}
                    {forecastQ.data.model_info.metrics.mae != null && (
                      <span>MAE: <strong className="text-[#172033] dark:text-white">{forecastQ.data.model_info.metrics.mae.toLocaleString()}</strong></span>
                    )}
                    {forecastQ.data.model_info.metrics.mape != null && (
                      <span>MAPE: <strong className="text-[#172033] dark:text-white">{forecastQ.data.model_info.metrics.mape}%</strong></span>
                    )}
                  </div>
                )}
              </div>
              {forecastQ.data.model_info.note && (
                <div className="text-[11px] text-[#718096]">{forecastQ.data.model_info.note}</div>
              )}
              {forecastQ.data.model_info.candidates && forecastQ.data.model_info.candidates.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] text-[#718096]">
                  <span>Auto-selection RMSE comparison:</span>
                  {forecastQ.data.model_info.candidates.map((c) => (
                    <span
                      key={c.method}
                      className={`rounded px-2 py-0.5 border ${
                        c.method === forecastQ.data?.model_info?.selected_method
                          ? 'border-[#00BFFF]/50 bg-[#00BFFF]/10 text-[#0095D4] dark:text-[#02CCFE] font-medium'
                          : 'border-[#E7ECF2] dark:border-white/10'
                      }`}
                    >
                      {c.method}: {c.rmse != null ? c.rmse.toLocaleString() : 'N/A'}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 4. DEMAND & INVENTORY REPLENISHMENT */}
      {tab === 'demand' && (
        <div className="space-y-5">
          <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div>
              <div className="font-semibold text-[#172033] dark:text-white">SKU Demand &amp; Replenishment Parameters</div>
              <div className="text-[11px] text-[#718096]">
                Computed from 90-day non-cancelled order items and tracked product stock via POST /analytics-intel/demand/forecast.
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1.5 text-[#718096]">
                Horizon:
                <select
                  value={demandCfg.horizon_days}
                  onChange={(e) => setDemandCfg((c) => ({ ...c, horizon_days: Number(e.target.value) }))}
                  className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2.5 py-1 text-[#172033] dark:text-white"
                >
                  <option value={14}>14 days</option>
                  <option value={30}>30 days</option>
                  <option value={60}>60 days</option>
                  <option value={90}>90 days</option>
                </select>
              </label>
              <label className="flex items-center gap-1.5 text-[#718096]">
                Lead time (d):
                <input
                  type="number"
                  min={1}
                  max={90}
                  value={demandCfg.lead_time_days}
                  onChange={(e) => setDemandCfg((c) => ({ ...c, lead_time_days: Math.max(1, Number(e.target.value) || 7) }))}
                  className="w-16 rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2 py-1 text-[#172033] dark:text-white"
                />
              </label>
              <label className="flex items-center gap-1.5 text-[#718096]">
                Safety (d):
                <input
                  type="number"
                  min={0}
                  max={60}
                  value={demandCfg.safety_stock_days}
                  onChange={(e) => setDemandCfg((c) => ({ ...c, safety_stock_days: Math.max(0, Number(e.target.value) || 0) }))}
                  className="w-16 rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2 py-1 text-[#172033] dark:text-white"
                />
              </label>
              <button
                type="button"
                onClick={() => demandQ.refetch()}
                className="rounded-md bg-[#0095D4] hover:bg-[#007eb5] text-white px-3 py-1.5 font-semibold"
              >
                {demandQ.isFetching ? 'Computing...' : 'Forecast Demand'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <MetricCard
              label="Active SKUs Evaluated"
              value={demandQ.data?.summary?.products_evaluated ?? 0}
              comparison={`Lead time ${demandCfg.lead_time_days}d + ${demandCfg.safety_stock_days}d safety`}
            />
            <MetricCard
              label="Historical 90d Units"
              value={(demandQ.data?.summary?.total_historical_90d_units ?? 0).toLocaleString()}
              comparison="Observed order item volume"
            />
            <MetricCard
              label={`Forecasted Units (${demandCfg.horizon_days}d)`}
              value={(demandQ.data?.summary?.total_forecasted_units ?? 0).toLocaleString()}
              comparison="Projected order demand"
            />
            <MetricCard
              label="SKUs Needing Reorder"
              value={demandQ.data?.summary?.products_needing_reorder ?? 0}
              comparison="Tracked stock below reorder point"
              status={(demandQ.data?.summary?.products_needing_reorder ?? 0) > 0 ? 'negative' : 'positive'}
            />
          </div>

          <ChartContainer title="Daily Unit Demand (Historical 30d vs Forecast)" subtitle="Aggregated SKU order volume">
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={demandQ.data?.daily_series || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#718096' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#718096' }} />
                  <Tooltip />
                  <Line type="monotone" dataKey="historical_units" name="Historical Units" stroke="#172033" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="forecast_units" name="Forecasted Units/Day" stroke="#00BFFF" strokeWidth={2} strokeDasharray="4 4" dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </ChartContainer>

          <DataTable
            columns={[
              { key: 'name', label: 'Product / SKU' },
              { key: 'stock', label: 'Stock On Hand', align: 'right' },
              { key: 'hist', label: '90d Units', align: 'right' },
              { key: 'rate', label: 'Daily Rate', align: 'right' },
              { key: 'proj', label: `${demandCfg.horizon_days}d Forecast`, align: 'right' },
              { key: 'cover', label: 'Days Cover', align: 'right' },
              { key: 'reorder', label: 'Reorder Qty', align: 'right' },
              { key: 'status', label: 'Status', align: 'right' },
            ]}
            rows={(demandQ.data?.items || []).map((item) => ({
              name: (
                <div>
                  <div className="font-medium">{item.name}</div>
                  <div className="text-[10px] font-mono text-[#718096]">{item.sku}</div>
                </div>
              ),
              stock: item.track_stock ? (
                <span className="font-semibold tabular-nums">{item.stock_qty ?? 0}</span>
              ) : (
                <span className="text-[#718096]">Untracked</span>
              ),
              hist: <span className="tabular-nums">{item.historical_90d_units.toLocaleString()}</span>,
              rate: <span className="tabular-nums">{item.daily_demand_rate}/d</span>,
              proj: (
                <span className="tabular-nums">
                  {item.forecasted_demand_units} ({item.forecast_low}–{item.forecast_high})
                </span>
              ),
              cover: item.days_of_cover !== null ? `${item.days_of_cover}d` : '—',
              reorder:
                item.recommended_reorder_qty !== null ? (
                  <span className="font-semibold tabular-nums text-[#0095D4]">{item.recommended_reorder_qty}</span>
                ) : (
                  '—'
                ),
              status: (
                <StatusIndicator
                  status={
                    item.status === 'REORDER_NEEDED' || item.status === 'LOW_STOCK'
                      ? 'warning'
                      : item.status === 'HEALTHY'
                        ? 'success'
                        : 'neutral'
                  }
                  label={item.status}
                />
              ),
            }))}
            emptyTitle="No active products found"
            emptyDescription="Add products and orders in your storefront or inventory to compute SKU demand forecasts."
          />
        </div>
      )}
      {tab === 'customers' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
            <MetricCard label="Customers Evaluated" value={custPredQ.data?.summary?.customers_evaluated ?? 0} comparison="CRM + Order history" />
            <MetricCard label="High Repeat Propensity" value={custPredQ.data?.summary?.high_propensity_count ?? 0} status="positive" />
            <MetricCard label="Avg Propensity Score" value={String(custPredQ.data?.summary?.avg_propensity ?? 0)} comparison={custPredQ.data?.methodology || 'RFM propensity'} />
          </div>
          <DataTable
            columns={[
              { key: 'name', label: 'Customer' },
              { key: 'source', label: 'Source' },
              { key: 'orders', label: 'Orders', align: 'right' },
              { key: 'spend', label: 'Historical Spend', align: 'right' },
              { key: 'score', label: 'Propensity', align: 'right' },
              { key: 'seg', label: 'Segment', align: 'right' },
            ]}
            rows={(custPredQ.data?.items || []).map((c: any) => ({
              name: <span className="font-medium">{c.customer_name}</span>,
              source: <span className="text-[#718096]">{c.acquisition_source}</span>,
              orders: c.order_count,
              spend: <span className="tabular-nums">{Number(c.historical_spend || 0).toLocaleString()}</span>,
              score: <span className="font-mono font-semibold">{c.repeat_propensity}</span>,
              seg: <StatusIndicator status={c.predicted_segment === 'HIGH_PROPENSITY' ? 'success' : 'neutral'} label={c.predicted_segment} />,
            }))}
            emptyTitle="No customer records found"
          />
        </div>
      )}
      {tab === 'churn' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <MetricCard label="Customers Evaluated" value={churnPredQ.data?.summary?.customers_evaluated ?? 0} />
            <MetricCard label="High Churn Risk" value={churnPredQ.data?.summary?.high_risk_count ?? 0} status={(churnPredQ.data?.summary?.high_risk_count ?? 0) > 0 ? 'negative' : 'positive'} />
            <MetricCard label="Medium Risk" value={churnPredQ.data?.summary?.medium_risk_count ?? 0} />
            <MetricCard label="Avg Churn Probability" value={String(churnPredQ.data?.summary?.avg_churn_probability ?? 0)} comparison="Estimate, not guarantee" />
          </div>
          <DataTable
            columns={[
              { key: 'name', label: 'Customer' },
              { key: 'channel', label: 'Channel' },
              { key: 'inactive', label: 'Days Inactive', align: 'right' },
              { key: 'prob', label: 'Churn Prob.', align: 'right' },
              { key: 'factors', label: 'Contributing Factors' },
              { key: 'risk', label: 'Risk Tier', align: 'right' },
            ]}
            rows={(churnPredQ.data?.items || []).map((c: any) => ({
              name: <span className="font-medium">{c.customer_name}</span>,
              channel: <span className="text-[#718096]">{c.channel}</span>,
              inactive: `${c.days_inactive}d`,
              prob: <span className="font-mono font-semibold">{c.churn_probability}</span>,
              factors: <span className="text-[#718096] text-xs">{c.contributing_factors}</span>,
              risk: <StatusIndicator status={c.risk_tier === 'HIGH' ? 'failure' : c.risk_tier === 'MEDIUM' ? 'warning' : 'success'} label={c.risk_tier} />,
            }))}
            emptyTitle="No customer churn scores available"
          />
        </div>
      )}
      {tab === 'clv' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <MetricCard label="Customers Evaluated" value={clvPredQ.data?.summary?.customers_evaluated ?? 0} />
            <MetricCard label={`Historical Value (${clvPredQ.data?.currency || 'KES'})`} value={Number(clvPredQ.data?.summary?.total_historical_value ?? 0).toLocaleString()} comparison="Observed spend" />
            <MetricCard label={`Projected 12m CLV (${clvPredQ.data?.currency || 'KES'})`} value={Number(clvPredQ.data?.summary?.total_predicted_12m_clv ?? 0).toLocaleString()} comparison="Model-projected future value" />
            <MetricCard label="Avg 12m CLV" value={Number(clvPredQ.data?.summary?.avg_predicted_12m_clv ?? 0).toLocaleString()} />
          </div>
          <DataTable
            columns={[
              { key: 'name', label: 'Customer' },
              { key: 'orders', label: 'Orders', align: 'right' },
              { key: 'aov', label: 'AOV', align: 'right' },
              { key: 'hist', label: 'Historical Value', align: 'right' },
              { key: 'clv', label: 'Predicted 12m CLV', align: 'right' },
            ]}
            rows={(clvPredQ.data?.items || []).map((c: any) => ({
              name: <span className="font-medium">{c.customer_name}</span>,
              orders: c.order_count,
              aov: Number(c.avg_order_value || 0).toLocaleString(),
              hist: <span className="tabular-nums">{Number(c.historical_value || 0).toLocaleString()}</span>,
              clv: <span className="font-semibold tabular-nums text-[#0095D4]">{Number(c.predicted_12m_clv || 0).toLocaleString()}</span>,
            }))}
            emptyTitle="No CLV predictions available"
          />
        </div>
      )}

      {/* 8. ML EXPERIMENTS & 11. MODEL TRAINING */}
      {(tab === 'experiments' || tab === 'training') && (
        <div className="space-y-5">
          <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#172033] dark:text-white flex items-center gap-1.5">
                <FlaskConical className="size-4 text-[#0095D4]" /> Train &amp; Evaluate Model (Chronological 80/20 Split)
              </h2>
              <StatusIndicator status="neutral" label="Server-Side Training" />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <input
                value={trainForm.name}
                onChange={(e) => setTrainForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="Model name (e.g. Q4 Revenue OLS)"
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-3 py-1.5 outline-none"
              />
              <select
                value={trainForm.model_type}
                onChange={(e) => setTrainForm((f) => ({ ...f, model_type: e.target.value as 'REGRESSION' | 'TIME_SERIES' | 'CLASSIFICATION' }))}
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-3 py-1.5 outline-none"
              >
                <option value="REGRESSION">OLS Linear Regression</option>
                <option value="TIME_SERIES">Linear Trend Time-Series</option>
                <option value="CLASSIFICATION">Z-Score Risk Classifier</option>
              </select>
              <select
                value={trainForm.dataset_id}
                onChange={(e) => setTrainForm((f) => ({ ...f, dataset_id: e.target.value }))}
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-3 py-1.5 outline-none"
              >
                <option value="">All Validated Tenant Records</option>
                {datasets.map((ds) => (
                  <option key={ds.id} value={ds.id}>
                    {ds.name} ({ds.row_count} rows)
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!trainForm.name.trim() || trainMut.isPending}
                onClick={() => trainMut.mutate()}
                className="inline-flex items-center justify-center gap-1.5 rounded-md bg-[#0095D4] hover:bg-[#007eb5] text-white px-4 py-1.5 font-semibold disabled:opacity-50"
              >
                <Play className="size-3.5" />
                {trainMut.isPending ? 'Training...' : 'Start Training'}
              </button>
            </div>
            <p className="text-[11px] text-[#718096]">
              Target: <code className="font-mono">amount</code> · Features: <code className="font-mono">time_index, record_type, category</code> · Split: strict chronological 80% train / 20% validation to prevent data leakage.
            </p>
          </div>

          <DataTable
            columns={[
              { key: 'name', label: 'Run / Model' },
              { key: 'type', label: 'Task' },
              { key: 'algo', label: 'Algorithm' },
              { key: 'metrics', label: 'Validation Metrics' },
              { key: 'status', label: 'Status', align: 'right' },
            ]}
            rows={models.map((m) => ({
              name: (
                <button
                  type="button"
                  onClick={() => navigate(`/analytics-suite/forecast-ai/models/${m.id}`)}
                  className="font-medium text-[#0095D4] hover:underline"
                >
                  {m.name} (v{m.version})
                </button>
              ),
              type: <span className="font-mono text-[11px]">{m.model_type}</span>,
              algo: <span className="font-mono text-[11px]">{m.algorithm}</span>,
              metrics: (
                <span className="font-mono text-[11px] text-[#718096]">
                  {m.model_type === 'CLASSIFICATION'
                    ? `acc=${m.metrics?.accuracy ?? '—'}, f1=${m.metrics?.f1_score ?? '—'}`
                    : `R²=${m.metrics?.r_squared ?? '—'}, RMSE=${m.metrics?.rmse ?? '—'}, MAE=${m.metrics?.mae ?? '—'}`}
                </span>
              ),
              status: <StatusIndicator status={m.status === 'DEPLOYED' ? 'success' : 'neutral'} label={m.status} />,
            }))}
            emptyTitle="No training runs recorded yet"
          />
        </div>
      )}

      {/* 9. MODEL REGISTRY */}
      {tab === 'models' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[#172033] dark:text-white flex items-center gap-1.5">
              <Cpu className="size-4 text-[#0095D4]" /> Model Registry ({filteredModels.length})
            </h2>
            <div className="flex items-center gap-1.5 text-xs">
              {(['ALL', 'TRAINED', 'DEPLOYED'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setModelStatusFilter(st)}
                  className={`rounded-md px-2.5 py-1 font-medium ${
                    modelStatusFilter === st ? 'bg-[#0095D4] text-white' : 'bg-white dark:bg-[#101A2B] border border-[#E7ECF2] dark:border-white/10 text-[#718096]'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          <DataTable
            columns={[
              { key: 'name', label: 'Model' },
              { key: 'algo', label: 'Algorithm' },
              { key: 'version', label: 'Version' },
              { key: 'status', label: 'Lifecycle Status' },
              { key: 'created', label: 'Created' },
              { key: 'actions', label: 'Actions', align: 'right' },
            ]}
            rows={filteredModels.map((m) => ({
              name: (
                <button
                  type="button"
                  onClick={() => navigate(`/analytics-suite/forecast-ai/models/${m.id}`)}
                  className="font-medium text-[#0095D4] hover:underline"
                >
                  {m.name}
                </button>
              ),
              algo: <span className="font-mono text-[11px]">{m.algorithm}</span>,
              version: <span className="font-mono">v{m.version}</span>,
              status: <StatusIndicator status={m.status === 'DEPLOYED' ? 'success' : 'neutral'} label={m.status} />,
              created: <span className="text-[#718096]">{m.created_at ? fmtDate(m.created_at) : '—'}</span>,
              actions: (
                <div className="inline-flex items-center gap-2">
                  {m.status !== 'DEPLOYED' && (
                    <button
                      type="button"
                      disabled={deployMut.isPending}
                      onClick={() => deployMut.mutate(m.id)}
                      className="text-[#0095D4] hover:underline font-medium"
                    >
                      Deploy
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={predictMut.isPending}
                    onClick={() => predictMut.mutate({ id: m.id, steps: predictSteps })}
                    className="text-emerald-600 hover:underline font-medium"
                  >
                    Predict
                  </button>
                </div>
              ),
            }))}
            emptyTitle="No models in registry"
          />
        </div>
      )}

      {/* 10. MODEL DETAILS */}
      {tab === 'model-detail' && (
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => navigate('/analytics-suite/forecast-ai/models')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0095D4] hover:underline"
          >
            <ArrowLeft className="size-3.5" /> Back to Model Registry
          </button>

          {activeModel ? (
            <div className="space-y-4">
              <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-[#172033] dark:text-white">
                    {activeModel.name} <span className="text-xs font-mono text-[#718096]">v{activeModel.version}</span>
                  </h2>
                  <p className="text-xs text-[#718096]">
                    {activeModel.model_type} · {activeModel.algorithm} · Target: {activeModel.target_metric}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusIndicator status={activeModel.status === 'DEPLOYED' ? 'success' : 'neutral'} label={activeModel.status} />
                  {activeModel.status !== 'DEPLOYED' && (
                    <button
                      type="button"
                      onClick={() => deployMut.mutate(activeModel.id)}
                      className="rounded-md bg-[#0095D4] text-white px-3 py-1.5 text-xs font-semibold"
                    >
                      Promote to DEPLOYED
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => predictMut.mutate({ id: activeModel.id, steps: predictSteps })}
                    className="rounded-md border border-[#E7ECF2] dark:border-white/10 px-3 py-1.5 text-xs font-semibold hover:bg-[#F7F9FC] dark:hover:bg-white/5"
                  >
                    Run Prediction ({predictSteps} steps)
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <ChartContainer title="Validation Metrics (20% Holdout)" subtitle="Evaluated on chronological out-of-sample split">
                  <DataTable
                    columns={[
                      { key: 'metric', label: 'Metric' },
                      { key: 'value', label: 'Value', align: 'right' },
                    ]}
                    rows={Object.entries(activeModel.metrics || {}).map(([k, v]) => ({
                      metric: <span className="font-mono text-xs">{k}</span>,
                      value: <span className="font-semibold tabular-nums">{String(v)}</span>,
                    }))}
                  />
                </ChartContainer>

                <ChartContainer title="Learned Parameters & Features" subtitle={`Features: ${(activeModel.features || []).join(', ')}`}>
                  <DataTable
                    columns={[
                      { key: 'param', label: 'Parameter' },
                      { key: 'value', label: 'Value', align: 'right' },
                    ]}
                    rows={Object.entries(activeModel.parameters || {}).map(([k, v]) => ({
                      param: <span className="font-mono text-xs">{k}</span>,
                      value: <span className="font-semibold tabular-nums">{String(v)}</span>,
                    }))}
                  />
                </ChartContainer>
              </div>
            </div>
          ) : (
            <EmptyState title="Model not found" description="Select a registered model from the Model Registry." />
          )}
        </div>
      )}

      {/* 12. MODEL EVALUATION */}
      {tab === 'evaluation' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[#172033] dark:text-white flex items-center gap-1.5">
              <CheckCircle2 className="size-4 text-[#0095D4]" /> Validation Metrics Across Registered Models
            </h2>
            <select
              value={activeModel?.id || ''}
              onChange={(e) => setSelectedModelId(e.target.value)}
              className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-3 py-1.5 text-xs outline-none"
            >
              {models.map((m) => (
                <option key={m.id} value={m.id}>{m.name} ({m.algorithm})</option>
              ))}
            </select>
          </div>

          {activeModel ? (
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
              {Object.entries(activeModel.metrics || {}).map(([k, v]) => (
                <MetricCard key={k} label={k.toUpperCase()} value={String(v)} comparison={`${activeModel.algorithm} (80/20 holdout)`} />
              ))}
            </div>
          ) : (
            <EmptyState title="No evaluated models" description="Train a model first to inspect holdout validation metrics." />
          )}
        </div>
      )}

      {/* 13. MODEL DEPLOYMENTS */}
      {tab === 'deployments' && (
        <div className="space-y-4">
          <DataTable
            columns={[
              { key: 'name', label: 'Model' },
              { key: 'version', label: 'Version' },
              { key: 'algo', label: 'Algorithm' },
              { key: 'status', label: 'Deployment State' },
              { key: 'action', label: 'Action', align: 'right' },
            ]}
            rows={models.map((m) => ({
              name: <span className="font-medium">{m.name}</span>,
              version: <span className="font-mono">v{m.version}</span>,
              algo: <span className="font-mono text-[11px]">{m.algorithm}</span>,
              status: <StatusIndicator status={m.status === 'DEPLOYED' ? 'success' : 'neutral'} label={m.status} />,
              action:
                m.status === 'DEPLOYED' ? (
                  <div className="inline-flex items-center gap-3">
                    <span className="text-[11px] text-emerald-600 font-medium inline-flex items-center gap-1">
                      <Rocket className="size-3.5" /> Active
                    </span>
                    <button
                      type="button"
                      disabled={rollbackMut.isPending}
                      onClick={() => rollbackMut.mutate(m.id)}
                      className="text-rose-500 hover:underline font-medium"
                    >
                      Rollback
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={deployMut.isPending}
                    onClick={() => deployMut.mutate(m.id)}
                    className="text-[#0095D4] hover:underline font-medium"
                  >
                    Promote to DEPLOYED
                  </button>
                ),
            }))}
            emptyTitle="No models available for deployment"
          />
        </div>
      )}

      {/* 14. PREDICTION MANAGEMENT */}
      {tab === 'predictions' && (
        <div className="space-y-4">
          <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="font-semibold text-[#172033] dark:text-white">Generate New Prediction</div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={activeModel?.id || ''}
                onChange={(e) => setSelectedModelId(e.target.value)}
                className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-3 py-1.5"
              >
                {models.map((m) => (
                  <option key={m.id} value={m.id}>{m.name} (v{m.version})</option>
                ))}
              </select>
              <input
                type="number"
                min={1}
                max={24}
                value={predictSteps}
                onChange={(e) => setPredictSteps(Number(e.target.value) || 6)}
                className="w-20 rounded-md border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-2.5 py-1.5"
              />
              <button
                type="button"
                disabled={!activeModel || predictMut.isPending}
                onClick={() => activeModel && predictMut.mutate({ id: activeModel.id, steps: predictSteps })}
                className="rounded-md bg-[#0095D4] hover:bg-[#007eb5] text-white px-4 py-1.5 font-semibold disabled:opacity-50"
              >
                {predictMut.isPending ? 'Predicting...' : 'Run Prediction'}
              </button>
            </div>
          </div>

          {predResult && (
            <ChartContainer title={`Latest Prediction Output: ${predResult.model_name}`} subtitle={`Model v${predResult.version} · ${predResult.predictions.length} steps`}>
              <DataTable
                columns={[
                  { key: 'step', label: 'Step' },
                  { key: 'val', label: 'Predicted Value', align: 'right' },
                  { key: 'ci', label: '95% Interval / Threshold', align: 'right' },
                ]}
                rows={predResult.predictions.map((p) => ({
                  step: <span className="font-mono">+{p.step}</span>,
                  val: <span className="font-semibold tabular-nums">{p.predicted_value.toLocaleString()}</span>,
                  ci:
                    p.ci_lower !== undefined
                      ? `${p.ci_lower.toLocaleString()} – ${(p.ci_upper ?? 0).toLocaleString()}`
                      : `Threshold ${p.risk_threshold ?? 0} (${p.risk_flag ? 'HIGH RISK' : 'NORMAL'})`,
                }))}
              />
            </ChartContainer>
          )}

          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#172033] dark:text-white">Prediction Request Log</h2>
            <input
              value={predSearch}
              onChange={(e) => setPredSearch(e.target.value)}
              placeholder="Search predictions..."
              className="rounded-md border border-[#E7ECF2] dark:border-white/10 bg-white dark:bg-[#101A2B] px-3 py-1.5 text-xs outline-none w-52"
            />
          </div>

          <DataTable
            columns={[
              { key: 'model', label: 'Model' },
              { key: 'type', label: 'Type' },
              { key: 'steps', label: 'Horizon', align: 'right' },
              { key: 'val', label: 'Step +1 Output', align: 'right' },
              { key: 'date', label: 'Timestamp', align: 'right' },
            ]}
            rows={[
              ...(persistedPredsQ.data?.items || []).map((l: any) => ({
                model: <span className="font-medium">{l.model_name} (v{l.version})</span>,
                type: <span className="font-mono text-[11px]">{l.model_type}</span>,
                steps: `${l.horizon_steps} steps`,
                val: <span className="font-semibold tabular-nums">{Number(l.first_predicted_value || 0).toLocaleString()}</span>,
                date: <span className="text-[#718096]">{l.created_at ? fmtDate(l.created_at) : '—'}</span>,
              })),
              ...filteredPredLogs
                .filter((l) => !(persistedPredsQ.data?.items || []).some((p: any) => p.model_id === l.modelId && p.horizon_steps === l.horizonSteps))
                .map((l) => ({
                  model: <span className="font-medium">{l.modelName} (v{l.version})</span>,
                  type: <span className="font-mono text-[11px]">{l.modelType}</span>,
                  steps: `${l.horizonSteps} steps`,
                  val: <span className="font-semibold tabular-nums">{l.firstPredictedValue.toLocaleString()}</span>,
                  date: <span className="text-[#718096]">{fmtDate(l.createdAt)}</span>,
                })),
            ]}
            emptyTitle="No predictions logged yet"
          />
        </div>
      )}

      {/* 15. MODEL MONITORING */}
      {tab === 'monitoring' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <MetricCard label="Deployed Models" value={deployedModels.length} comparison="Active serving models" />
            <MetricCard label="Prediction Requests" value={(persistedPredsQ.data?.items || []).length || predLogs.length} comparison="Audited prediction runs" />
            <MetricCard label="Risk Alerts" value={risks.length} comparison="From /analytics-intel/risks" status={risks.length > 0 ? 'negative' : 'positive'} />
            <MetricCard
              label="Feature Drift Status"
              value={driftQ.data?.drift_status || 'STABLE'}
              comparison={`Z-shift ${driftQ.data?.mean_shift_z ?? 0} (30d vs 60d)`}
              status={driftQ.data?.drift_status === 'DRIFT_DETECTED' ? 'negative' : 'positive'}
            />
          </div>

          <DataTable
            columns={[
              { key: 'title', label: 'Alert / Signal' },
              { key: 'category', label: 'Category' },
              { key: 'evidence', label: 'Evidence' },
              { key: 'severity', label: 'Severity', align: 'right' },
            ]}
            rows={risks.map((r) => ({
              title: (
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <ShieldAlert className="size-3.5 text-amber-500" /> {r.title || r.description || 'Risk Alert'}
                </span>
              ),
              category: <span className="text-[#718096]">{r.category || 'Operational'}</span>,
              evidence: <span className="text-[#718096] text-[11px]">{r.evidence || '—'}</span>,
              severity: <StatusIndicator status={r.severity === 'high' ? 'failure' : 'warning'} label={String(r.severity || 'INFO').toUpperCase()} />,
            }))}
            emptyTitle="No active risk alerts"
          />

          <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-4 py-3 text-xs text-[#718096]">
            {driftQ.data?.note || 'Data drift compares recent 30-day input distributions against the prior 60-day baseline.'}
          </div>
        </div>
      )}

      {/* 16. SCENARIO ANALYSIS */}
      {tab === 'scenarios' && (
        <div className="space-y-4">
          <div className="rounded-lg border border-[#E7ECF2] dark:border-white/10 bg-[#F7F9FC] dark:bg-[#0B1220] px-4 py-3 text-xs text-[#718096] flex items-center gap-2">
            <Sliders className="size-4 text-[#0095D4]" />
            <span>
              Scenario results are model-based estimates from <code className="font-mono">/analytics-intel/forecast</code> (Base 1.0x, Optimistic +15% rev / -5% exp, Pessimistic -15% rev / +10% exp), not guaranteed outcomes.
            </span>
          </div>

          <ChartContainer title={`Scenario Comparison (${horizon}-Month Revenue Projection)`} subtitle="Optimistic vs Base vs Pessimistic">
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={(baseScenarioQ.data?.forecast || []).map((b, i) => ({
                    period: b.period,
                    base: b.revenue,
                    optimistic: optScenarioQ.data?.forecast?.[i]?.revenue ?? b.revenue,
                    pessimistic: pessScenarioQ.data?.forecast?.[i]?.revenue ?? b.revenue,
                  }))}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                  <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#718096' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#718096' }} />
                  <Tooltip />
                  <Bar dataKey="pessimistic" name="Pessimistic" fill="#718096" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="base" name="Base" fill="#0095D4" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="optimistic" name="Optimistic" fill="#00BFFF" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartContainer>
        </div>
      )}

      {/* 17. MODEL EXPLAINABILITY */}
      {tab === 'explainability' && (
        <div className="space-y-4">
          {activeModel ? (
            <>
              <ChartContainer
                title={`Model Coefficients & Parameters: ${activeModel.name}`}
                subtitle="Linear model parameters do not prove causation"
              >
                <DataTable
                  columns={[
                    { key: 'param', label: 'Parameter / Feature' },
                    { key: 'val', label: 'Value', align: 'right' },
                  ]}
                  rows={Object.entries(activeModel.parameters || {}).map(([k, v]) => ({
                    param: (
                      <span className="inline-flex items-center gap-1.5 font-mono text-xs">
                        <TrendingUp className="size-3.5 text-[#0095D4]" /> {k}
                      </span>
                    ),
                    val: <span className="font-semibold tabular-nums">{String(v)}</span>,
                  }))}
                />
              </ChartContainer>

              <ChartContainer
                title="Feature & Category Contributions"
                subtitle={explainabilityQ.data?.limitations || 'Observed category mean deltas from /models/{id}/explainability'}
              >
                <DataTable
                  columns={[
                    { key: 'feature', label: 'Feature' },
                    { key: 'count', label: 'Samples', align: 'right' },
                    { key: 'mean', label: 'Category Mean', align: 'right' },
                    { key: 'delta', label: 'Delta vs Global Mean', align: 'right' },
                  ]}
                  rows={(explainabilityQ.data?.feature_contributions || []).map((f: any) => ({
                    feature: <span className="font-mono text-xs">{f.feature}</span>,
                    count: f.sample_count,
                    mean: Number(f.mean_value || 0).toLocaleString(),
                    delta: (
                      <span className={`font-semibold tabular-nums ${f.delta_from_global_mean >= 0 ? 'text-emerald-600' : 'text-rose-500'}`}>
                        {f.delta_from_global_mean >= 0 ? '+' : ''}{Number(f.delta_from_global_mean || 0).toLocaleString()}
                      </span>
                    ),
                  }))}
                  emptyTitle="No feature contributions computed yet"
                />
              </ChartContainer>
            </>
          ) : (
            <EmptyState title="No model selected" description="Train a model to inspect its learned coefficients and feature contributions." />
          )}
        </div>
      )}
    </div>
  )
}
