export type DataTab =
  | 'overview'
  | 'sources'
  | 'source-detail'
  | 'connectors'
  | 'ingestion'
  | 'datasets'
  | 'dataset-detail'
  | 'preparation'
  | 'transformations'
  | 'transformation-detail'
  | 'pipelines'
  | 'pipeline-detail'
  | 'pipeline-runs'
  | 'orchestration'
  | 'schedules'
  | 'refresh'
  | 'quality'
  | 'quality-rules'
  | 'quality-issues'
  | 'lineage'
  | 'monitoring'
  | 'activity'
  | 'settings'

export interface ConnectorItem {
  type: string
  name: string
  category?: string
  description?: string
  auth_methods?: string[]
  status?: string
}

export interface DataSourceItem {
  id: string
  name: string
  connector_type: string
  status?: string
  schedule_cron?: string | null
  last_synced_at?: string | null
  last_error?: string | null
  created_at?: string | null
}

export interface IngestionJobItem {
  id: string
  source_id?: string | null
  source_name?: string | null
  status: string
  records_processed?: number
  records_valid?: number
  records_duplicate?: number
  records_failed?: number
  error_message?: string | null
  started_at?: string | null
  finished_at?: string | null
  created_at?: string | null
}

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

export interface DatasetPreviewData {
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
  columns: Array<{ name: string; type: string }>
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

export interface LineageResponse {
  lineage_nodes: {
    datasets: number
    transformations: number
    semantic_metrics: number
    dashboards: number
  }
  disaster_recovery: {
    tenant_isolation: string
    immutable_raw_layer: boolean
    backup_strategy: string
    audit_trail: string
  }
}
