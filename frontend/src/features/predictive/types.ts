export type PredictiveTab =
  | 'overview'
  | 'forecasts'
  | 'revenue'
  | 'demand'
  | 'customers'
  | 'churn'
  | 'clv'
  | 'experiments'
  | 'models'
  | 'model-detail'
  | 'training'
  | 'evaluation'
  | 'deployments'
  | 'predictions'
  | 'monitoring'
  | 'scenarios'
  | 'explainability'

export interface MlModelItem {
  id: string
  name: string
  model_type: 'REGRESSION' | 'TIME_SERIES' | 'CLASSIFICATION' | string
  algorithm: string
  dataset_id?: string | null
  target_metric: string
  features: string[]
  metrics: Record<string, number>
  parameters: Record<string, number>
  version: number
  status: 'TRAINED' | 'DEPLOYED' | string
  created_at?: string | null
}

export interface ForecastPoint {
  period: string
  revenue: number
  revenue_low?: number
  revenue_high?: number
  expense: number
  net_cash_flow: number
  is_forecast: boolean
}

export interface ForecastResponse {
  scenario: 'base' | 'optimistic' | 'pessimistic' | string
  horizon_months: number
  history: ForecastPoint[]
  forecast: ForecastPoint[]
}

export interface PredictionStep {
  step: number
  predicted_value: number
  ci_lower?: number
  ci_upper?: number
  risk_threshold?: number
  risk_flag?: boolean
}

export interface ModelPredictResponse {
  model_id: string
  model_name: string
  model_type: string
  version: number
  status: string
  predictions: PredictionStep[]
}

export interface PredictionLogRecord {
  id: string
  modelId: string
  modelName: string
  modelType: string
  version: number
  horizonSteps: number
  firstPredictedValue: number
  createdAt: string
  predictions: PredictionStep[]
}

export interface RiskAlertItem {
  id?: string
  title?: string
  severity?: string
  category?: string
  description?: string
  evidence?: string
}
