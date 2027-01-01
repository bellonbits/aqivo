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

export type ForecastMethod = 'linear' | 'arima' | 'sarima' | 'prophet' | 'holt_winters' | 'auto'

export interface ForecastPoint {
  period: string
  revenue: number
  revenue_low?: number
  revenue_high?: number
  expense: number
  net_cash_flow: number
  is_forecast: boolean
}

export interface ForecastModelInfo {
  model?: string
  order?: number[]
  seasonal_order?: number[]
  alpha?: number
  beta?: number
  gamma?: number
  changepoints?: number
  fourier_order?: number
  seasonal_period?: number | null
  selected_method?: string
  fallback_from?: string
  note?: string
  metrics?: {
    rmse?: number | null
    mae?: number | null
    mape?: number | null
  }
  candidates?: Array<{ method: string; rmse: number | null }>
}

export interface ForecastResponse {
  scenario: 'base' | 'optimistic' | 'pessimistic' | string
  method?: ForecastMethod | string
  method_label?: string
  model_info?: ForecastModelInfo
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

export interface DemandSkuItem {
  product_id: string
  name: string
  sku: string
  track_stock: boolean
  stock_qty: number | null
  historical_90d_units: number
  daily_demand_rate: number
  forecasted_demand_units: number
  forecast_low: number
  forecast_high: number
  days_of_cover: number | null
  reorder_point: number
  recommended_reorder_qty: number | null
  status: 'REORDER_NEEDED' | 'LOW_STOCK' | 'HEALTHY' | 'UNTRACKED_STOCK' | string
}

export interface DemandForecastResponse {
  summary: {
    products_evaluated: number
    total_historical_90d_units: number
    total_forecasted_units: number
    products_needing_reorder: number
    horizon_days: number
    lead_time_days: number
    safety_stock_days: number
  }
  daily_series: Array<{
    date: string
    historical_units: number | null
    forecast_units: number | null
  }>
  items: DemandSkuItem[]
}
