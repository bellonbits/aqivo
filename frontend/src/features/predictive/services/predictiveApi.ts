import { api } from '@/lib/api'
import type {
  DemandForecastResponse,
  ForecastMethod,
  ForecastResponse,
  MlModelItem,
  ModelPredictResponse,
  PredictionLogRecord,
  RiskAlertItem,
} from '../types'

const PRED_LOG_KEY = 'aqivo_predictive_runs_v1'

export const predictiveApi = {
  getForecast: (
    horizonMonths: number,
    scenario: 'base' | 'optimistic' | 'pessimistic',
    method: ForecastMethod = 'linear'
  ) =>
    api.get<ForecastResponse>('/analytics-intel/forecast', {
      horizon_months: horizonMonths,
      scenario,
      method,
    }),
  getRisks: () => api.get<{ items: RiskAlertItem[] }>('/analytics-intel/risks'),
  listModels: () => api.get<{ items: MlModelItem[] }>('/analytics-intel/models'),
  trainModel: (payload: {
    name: string
    model_type: 'REGRESSION' | 'TIME_SERIES' | 'CLASSIFICATION'
    dataset_id: string | null
    record_type?: string | null
  }) => api.post<MlModelItem>('/analytics-intel/models/train', payload),
  deployModel: (modelId: string) =>
    api.post<{ id: string; status: string; version: number }>(`/analytics-intel/models/${modelId}/deploy`, {}),
  predictModel: (modelId: string, horizonSteps: number) =>
    api.post<ModelPredictResponse>(`/analytics-intel/models/${modelId}/predict`, {
      horizon_steps: horizonSteps,
    }),
  listDatasets: () => api.get<{ items: Array<{ id: string; name: string; row_count: number }> }>('/analytics-bi/datasets'),
  runDemandForecast: (payload: {
    product_id?: string | null
    horizon_days: number
    lead_time_days: number
    safety_stock_days: number
  }) => api.post<DemandForecastResponse>('/analytics-intel/demand/forecast', payload),
  getCustomerPredictions: () => api.get<any>('/analytics-intel/customers/predictions'),
  getChurnPredictions: () => api.get<any>('/analytics-intel/churn/predictions'),
  getClvPredictions: () => api.get<any>('/analytics-intel/clv/predictions'),
  rollbackModel: (modelId: string) =>
    api.post<{ id: string; status: string; version: number }>(`/analytics-intel/models/${modelId}/rollback`, {}),
  listPredictions: () => api.get<{ items: any[] }>('/analytics-intel/predictions'),
  getMonitoringDrift: () => api.get<any>('/analytics-intel/monitoring/drift'),
  getModelExplainability: (modelId: string) =>
    api.get<any>(`/analytics-intel/models/${modelId}/explainability`),
}

export function loadPredictionLogs(): PredictionLogRecord[] {
  try {
    const raw = localStorage.getItem(PRED_LOG_KEY)
    return raw ? (JSON.parse(raw) as PredictionLogRecord[]) : []
  } catch {
    return []
  }
}

export function appendPredictionLog(res: ModelPredictResponse): PredictionLogRecord[] {
  const item: PredictionLogRecord = {
    id: `pred-${Date.now()}`,
    modelId: res.model_id,
    modelName: res.model_name,
    modelType: res.model_type,
    version: res.version,
    horizonSteps: res.predictions.length,
    firstPredictedValue: res.predictions[0]?.predicted_value ?? 0,
    createdAt: new Date().toISOString(),
    predictions: res.predictions,
  }
  const next = [item, ...loadPredictionLogs()].slice(0, 50)
  try {
    localStorage.setItem(PRED_LOG_KEY, JSON.stringify(next))
  } catch {
    /* ignore */
  }
  return next
}
