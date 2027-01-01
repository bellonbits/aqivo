import { api } from '@/lib/api'
import type {
  BiDatasetItem,
  ConnectorItem,
  DataSourceItem,
  DatasetPreviewData,
  IngestionJobItem,
  LineageResponse,
} from '../types'

export const dataApi = {
  listConnectors: () => api.get<{ items: ConnectorItem[] }>('/ingestion/connectors'),
  listSources: () => api.get<{ items: DataSourceItem[] }>('/ingestion/sources'),
  testSource: (sourceId: string) =>
    api.post<{ ok: boolean; latency_ms?: number; detail?: string }>(`/ingestion/sources/${sourceId}/test`, {}),
  syncSource: (sourceId: string) => api.post<any>(`/ingestion/sources/${sourceId}/sync`, {}),
  getSourceSchema: (sourceId: string) =>
    api.get<{ columns: Array<{ column: string; inferred_type: string; sample?: string }> }>(
      `/ingestion/sources/${sourceId}/schema`
    ),
  deleteSource: (sourceId: string) => api.del(`/ingestion/sources/${sourceId}`),
  listJobs: () => api.get<{ items: IngestionJobItem[] }>('/ingestion/jobs'),
  deleteJob: (jobId: string, deleteRecords = true) =>
    api.del(`/ingestion/jobs/${jobId}?delete_records=${deleteRecords ? 'true' : 'false'}`),
  deleteRecord: (recordId: string) => api.del(`/ingestion/records/${recordId}`),
  clearRecords: (recordType?: string) =>
    api.del(`/ingestion/records${recordType ? `?record_type=${encodeURIComponent(recordType)}` : ''}`),
  listDatasets: () => api.get<{ items: BiDatasetItem[] }>('/analytics-bi/datasets'),
  createDataset: (payload: { name: string; description: string; record_type_filter: string | null }) =>
    api.post<BiDatasetItem>('/analytics-bi/datasets', payload),
  deleteDataset: (datasetId: string) => api.del(`/analytics-bi/datasets/${datasetId}`),
  previewDataset: (datasetId: string, limit = 50) =>
    api.get<DatasetPreviewData>(`/analytics-bi/datasets/${datasetId}/preview`, { limit }),
  profileDataset: (datasetId: string) =>
    api.post<{ id: string; row_count: number; quality_score: number; profile: Record<string, unknown> }>(
      `/analytics-bi/datasets/${datasetId}/profile`,
      {}
    ),
  refreshDataset: (datasetId: string) => api.post<any>(`/analytics-bi/datasets/${datasetId}/refresh`, {}),
  getDatasetIntelligence: (datasetId: string) =>
    api.get<any>(`/analytics-bi/datasets/${datasetId}/intelligence`),
  updateDatasetSchema: (
    datasetId: string,
    payload: { domains?: string[]; columns: Record<string, Record<string, unknown>> }
  ) => api.patch<any>(`/analytics-bi/datasets/${datasetId}/schema`, payload),
  queryDataset: (datasetId: string, payload: Record<string, unknown>) =>
    api.post<any>(`/analytics-bi/datasets/${datasetId}/query`, payload),
  getDatasetStatistics: (datasetId: string) =>
    api.get<any>(`/analytics-bi/datasets/${datasetId}/statistics`),
  askDatasetAi: (datasetId: string, question: string) =>
    api.post<any>(`/analytics-bi/datasets/${datasetId}/ask`, { question }),
  listFields: (params?: { dataset_id?: string; search?: string; data_type?: string; role?: string }) =>
    api.get<{ total: number; items: any[]; diagnostics: any[] }>('/analytics-bi/fields', params),
  transformDataset: (
    datasetId: string,
    payload: { name: string; operation: string; config?: Record<string, unknown> }
  ) => api.post<any>(`/analytics-bi/datasets/${datasetId}/transform`, payload),
  getLineageAndDr: () => api.get<LineageResponse>('/analytics-bi/enterprise/lineage-and-dr'),
  listAuditLogs: (limit = 40) => api.get<{ items: any[] }>('/org/audit-logs', { limit }),
}
