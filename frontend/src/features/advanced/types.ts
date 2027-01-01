export type AdvancedTab =
  | 'overview'
  | 'explore'
  | 'statistics'
  | 'distributions'
  | 'correlation'
  | 'regression'
  | 'hypothesis-testing'
  | 'time-series'
  | 'cohorts'
  | 'anomalies'
  | 'outliers'
  | 'comparisons'
  | 'workspaces'
  | 'history'

export interface BiDatasetItem {
  id: string
  name: string
  description?: string | null
  source_type?: string | null
  record_type_filter?: string | null
  row_count: number
  column_count: number
  quality_score: number
  profile?: Record<string, unknown>
  version?: number
  created_at?: string | null
}

export interface DatasetColumn {
  name: string
  type: 'datetime' | 'string' | 'decimal' | 'boolean' | string
}

export interface DatasetPreviewResponse {
  dataset: {
    id: string
    name: string
    description?: string | null
    record_type_filter?: string | null
    version?: number
    row_count: number
    quality_score: number
    updated_at?: string | null
  }
  columns: DatasetColumn[]
  rows: Array<Record<string, string | number | null>>
  quality: {
    total_rows: number
    valid_rows: number
    duplicate_rows: number
    invalid_rows: number
    completeness_pct: number
    validity_pct: number
    uniqueness_pct: number
  }
}

export interface AdvancedSummaryResponse {
  funnel: Array<{ stage: string; count: number; conversion_pct: number }>
  segments: Array<{ segment: string; revenue: number; share_pct: number }>
  cohorts: Array<{ cohort: string; records: number; retention_pct: number }>
  statistics: {
    column?: string | null
    available_columns?: string[]
    sample_size: number
    missing_count?: number
    mean: number
    std_dev: number
    min: number
    max: number
    reason?: string | null
    note: string
  }
  anomalies: Array<{
    id: string
    category: string
    record_type: string
    amount: number
    z_score: number
    severity: 'HIGH' | 'MEDIUM' | string
    occurred_at?: string | null
  }>
}

export interface AdvancedAnalyzeResponse {
  dataset_name: string
  column?: string | null
  available_columns?: string[]
  sample_size: number
  missing_count?: number
  reason?: string | null
  descriptive: {
    mean: number
    median: number
    std_dev: number
    variance: number
    min: number
    max: number
    p25: number
    p75: number
    p95: number
  }
  regression: {
    slope: number
    intercept: number
    r_squared: number
    rmse: number
    correlation_r: number
    trend: 'upward' | 'downward' | 'flat' | string
  }
  hypothesis_test: {
    group_a: string
    group_b: string
    group_a_mean?: number
    group_b_mean?: number
    group_a_n?: number
    group_b_n?: number
    t_stat: number
    significant_at_05: boolean
    note: string
  }
  time_series: Array<{
    date: string
    actual: number
    moving_avg_3: number
  }>
}

export interface AnalyticalWorkspaceItem {
  id: string
  name: string
  description: string
  datasetId: string
  datasetName: string
  method: AdvancedTab
  notes: string
  archived: boolean
  updatedAt: string
}

export interface AnalysisRunHistoryItem {
  id: string
  name: string
  analysisType: string
  datasetId: string
  datasetName: string
  status: 'COMPLETED' | 'FAILED'
  executedAt: string
  sampleSize: number
  summary: string
}
