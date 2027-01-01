import { api } from '@/lib/api'
import type {
  AdvancedAnalyzeResponse,
  AdvancedSummaryResponse,
  AnalysisRunHistoryItem,
  AnalyticalWorkspaceItem,
  BiDatasetItem,
  DatasetPreviewResponse,
} from '../types'

const WS_STORAGE_KEY = 'aqivo_advanced_workspaces_v1'
const HIST_STORAGE_KEY = 'aqivo_advanced_history_v1'

export const advancedApi = {
  getSummary: (datasetId?: string | null, column?: string | null) =>
    api.get<AdvancedSummaryResponse>('/analytics-bi/advanced/summary', {
      ...(datasetId ? { dataset_id: datasetId } : {}),
      ...(column ? { column } : {}),
    }),
  listDatasets: () => api.get<{ items: BiDatasetItem[] }>('/analytics-bi/datasets'),
  profileDataset: (datasetId: string) =>
    api.post<{ id: string; row_count: number; quality_score: number; profile: Record<string, unknown> }>(
      `/analytics-bi/datasets/${datasetId}/profile`,
      {}
    ),
  previewDataset: (datasetId: string, limit = 50) =>
    api.get<DatasetPreviewResponse>(`/analytics-bi/datasets/${datasetId}/preview`, { limit }),
  runAnalyze: (payload: { dataset_id: string | null; record_type?: string | null; column?: string | null }) =>
    api.post<AdvancedAnalyzeResponse>('/analytics-bi/advanced/analyze', payload),
  runDistributions: (payload: { dataset_id: string | null; column?: string | null; bins?: number }) =>
    api.post<any>('/analytics-bi/advanced/distributions', payload),
  runCorrelation: (payload: { dataset_id: string | null; columns?: string[] | null; method?: 'pearson' | 'spearman' | 'kendall' }) =>
    api.post<any>('/analytics-bi/advanced/correlation', payload),
  runRegression: (payload: {
    dataset_id: string | null
    target_column?: string | null
    feature_columns?: string[] | null
    model_type: 'ols' | 'polynomial' | 'ridge' | 'lasso' | 'logistic'
    degree?: number
    alpha?: number
  }) => api.post<any>('/analytics-bi/advanced/regression', payload),
  runHypothesisTest: (payload: {
    dataset_id: string | null
    test_type: 'welch_t' | 'anova' | 'chi_square' | 'mann_whitney' | 'wilcoxon' | 'kruskal_wallis'
    value_column?: string | null
    group_column?: string | null
    second_group_column?: string | null
  }) => api.post<any>('/analytics-bi/advanced/hypothesis-test', payload),
  runAnomalies: (payload: {
    dataset_id: string | null
    column?: string | null
    method: 'zscore' | 'mad' | 'lof' | 'isolation' | 'seasonal'
    threshold?: number
  }) => api.post<any>('/analytics-bi/advanced/anomalies', payload),
}

export function loadLocalWorkspaces(): AnalyticalWorkspaceItem[] {
  try {
    const raw = localStorage.getItem(WS_STORAGE_KEY)
    return raw ? (JSON.parse(raw) as AnalyticalWorkspaceItem[]) : []
  } catch {
    return []
  }
}

export function saveLocalWorkspaces(items: AnalyticalWorkspaceItem[]) {
  try {
    localStorage.setItem(WS_STORAGE_KEY, JSON.stringify(items))
  } catch {
    /* ignore */
  }
}

export function loadLocalHistory(): AnalysisRunHistoryItem[] {
  try {
    const raw = localStorage.getItem(HIST_STORAGE_KEY)
    return raw ? (JSON.parse(raw) as AnalysisRunHistoryItem[]) : []
  } catch {
    return []
  }
}

export function appendLocalHistory(item: AnalysisRunHistoryItem) {
  const prev = loadLocalHistory()
  const next = [item, ...prev].slice(0, 50)
  try {
    localStorage.setItem(HIST_STORAGE_KEY, JSON.stringify(next))
  } catch {
    /* ignore */
  }
  return next
}
